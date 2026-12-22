import { FormEvent, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ListOrdered,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { auth, parseReadableError } from '../firebase';
import {
  AssistantChatTurn,
  AssistantProposedItem,
  AssistantResponse,
  AssistantSourceKind,
  AssistantSuggestedDate,
  Congregation,
  NavSection,
  ProgrammeEvent,
  ProgrammeLevel,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import { formatDateRange } from '../utils/programmeUtils';

interface AIProgrammeAssistantViewProps {
  profile: UserProfile;
  year: number;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  onSaveProposedEvents: (
    items: AssistantProposedItem[],
    targetLevel: ProgrammeLevel,
    rhId: string,
    congregationId: string
  ) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

const SOURCE_KIND_LABELS: Record<AssistantSourceKind, string> = {
  inherited_national: 'From National',
  inherited_rh: 'From Rangano Huru',
  league: 'Sungano / League',
  holiday_term: 'Holiday / School Term',
  existing_local: 'Already in Programme',
  suggested_local: 'Suggested Date',
};

const QUICK_ACTION_LABELS: Record<string, string> = {
  import: 'Open Upload Documents',
  conflicts: 'Open Date Clashes',
  nhevedzano: 'GENERATE MY NHEVEDZANO',
  wizard: 'Open 6-Step Guide',
  national: 'Open National Programme',
  rh: 'Open Rangano Huru Programme',
  congregation: 'Open Congregation Programme',
};

function buildCompactEvents(events: ProgrammeEvent[], year: number) {
  return events
    .filter((e) => e.status !== 'Cancelled' && (!year || e.startDate.startsWith(`${year}-`)))
    .slice(0, 260)
    .map((e) => ({
      id: e.id,
      title: e.title,
      level: e.level,
      rhId: e.rhId,
      congregationId: e.congregationId,
      startDate: e.startDate,
      endDate: e.endDate,
      venue: e.venue,
      category: e.category,
      status: e.status,
      flexibility: e.flexibility,
      organisingBody: e.organisingBody,
      leagueName: e.leagueName || '',
      sourceType: e.sourceType || 'manual',
    }));
}

export function AIProgrammeAssistantView({
  profile,
  year,
  events,
  ranganoHuru,
  congregations,
  onSaveProposedEvents,
  onNavigate,
  onToast,
}: AIProgrammeAssistantViewProps) {
  const isMember = profile.role === 'member';
  const isNational = profile.role === 'national_admin';
  const isRh = profile.role === 'rh_admin';
  const isCong = profile.role === 'congregation_admin';

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [savingSuggestionKey, setSavingSuggestionKey] = useState<string | null>(null);
  const [approvedSuggestionKeys, setApprovedSuggestionKeys] = useState<Set<string>>(new Set());

  const [builderMode, setBuilderMode] = useState<'none' | 'rh' | 'congregation'>('none');
  const [builderRhId, setBuilderRhId] = useState(profile.rhId || ranganoHuru[0]?.id || '');
  const [builderCongId, setBuilderCongId] = useState(
    profile.congregationId ||
      congregations.find((c) => c.rhId === (profile.rhId || ranganoHuru[0]?.id))?.id ||
      ''
  );
  const [localPriorities, setLocalPriorities] = useState('');
  const [draftPlan, setDraftPlan] = useState<{
    targetLevel: ProgrammeLevel;
    rhId: string;
    congregationId: string;
    scopeName: string;
    reply: string;
    clashSummary: string[];
    items: AssistantProposedItem[];
  } | null>(null);

  const [messages, setMessages] = useState<AssistantChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: 'Ready',
      text: isMember
        ? `Hello ${profile.displayName || 'friend'}! I am your digital church programme secretary. Ask me about upcoming ${year} church dates, check for shared dates, or help prepare your annual Nhevedzano.`
        : `Hello ${profile.displayName || 'friend'}! I am your digital church programme secretary. Tell me what you need in ordinary words — or tap one of the big buttons above to build your ${year} programme, upload a document, check date clashes, or create your annual Nhevedzano.`,
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const planRef = useRef<HTMLDivElement>(null);

  const filteredCongs = useMemo(
    () => congregations.filter((c) => !builderRhId || c.rhId === builderRhId),
    [congregations, builderRhId]
  );

  const currentScopeName = useMemo(() => {
    if (isNational) return 'RCI National';
    const rh = ranganoHuru.find((r) => r.id === profile.rhId)?.name;
    const cg = congregations.find((c) => c.id === profile.congregationId)?.name;
    return cg || rh || 'Your church';
  }, [isNational, ranganoHuru, congregations, profile.rhId, profile.congregationId]);

  const getToken = async () => {
    const user = auth?.currentUser;
    if (!user) throw new Error('Please sign in again before using the AI Programme Assistant.');
    return user.getIdToken();
  };

  const scrollChatBottom = () => {
    window.setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
  };

  const sendChatMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || busy) return;

    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userTurn: AssistantChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: nowLabel,
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);
    scrollChatBottom();

    try {
      const token = await getToken();
      const resp = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: trimmed,
          programmeYear: year,
          userRole: profile.role,
          scopeName: currentScopeName,
          events: buildCompactEvents(events, year),
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const payload = (await resp.json()) as AssistantResponse & { error?: string };
      if (!resp.ok || payload.error) {
        throw new Error(payload.error || 'Could not reach the AI Programme Assistant.');
      }

      const assistantTurn: AssistantChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: payload.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        response: payload,
      };
      setMessages((prev) => [...prev, assistantTurn]);
      scrollChatBottom();
    } catch (err) {
      const msg = parseReadableError(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: `Sorry, I could not finish that request: ${msg}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      onToast(msg, 'error');
      scrollChatBottom();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendChatMessage(input);
  };

  const handleOpenBuilder = (mode: 'rh' | 'congregation') => {
    setBuilderMode(mode);
    setDraftPlan(null);
    if (profile.rhId) setBuilderRhId(profile.rhId);
    if (profile.congregationId) setBuilderCongId(profile.congregationId);
  };

  const handleBuildProgramme = async () => {
    if (builderMode === 'none' || busy) return;
    if (builderMode === 'rh' && !builderRhId) {
      onToast('Please choose a Rangano Huru first.', 'error');
      return;
    }
    if (builderMode === 'congregation' && (!builderRhId || !builderCongId)) {
      onToast('Please choose a Rangano Huru and Congregation first.', 'error');
      return;
    }

    const scopeLabel =
      builderMode === 'rh'
        ? ranganoHuru.find((r) => r.id === builderRhId)?.name || 'Rangano Huru'
        : congregations.find((c) => c.id === builderCongId)?.name || 'Local Congregation';

    setBusy(true);
    try {
      const token = await getToken();
      const resp = await fetch('/api/assistant/build-programme', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetLevel: builderMode,
          programmeYear: year,
          scopeName: scopeLabel,
          localPriorities,
          userRole: profile.role,
          events: buildCompactEvents(events, year),
        }),
      });
      const payload = (await resp.json()) as AssistantResponse & { error?: string };
      if (!resp.ok || payload.error) {
        throw new Error(payload.error || 'Could not build your proposed programme.');
      }
      setDraftPlan({
        targetLevel: builderMode,
        rhId: builderRhId,
        congregationId: builderMode === 'congregation' ? builderCongId : '',
        scopeName: scopeLabel,
        reply: payload.reply,
        clashSummary: payload.clashSummary || [],
        items: payload.proposedItems || [],
      });
      window.setTimeout(() => {
        planRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      onToast(parseReadableError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateDraftItem = (tempId: string, patch: Partial<AssistantProposedItem>) => {
    setDraftPlan((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)),
          }
        : null
    );
  };

  const handleApproveDraftPlan = async () => {
    if (!draftPlan) return;
    const selected = draftPlan.items.filter((i) => i.selected && i.title.trim() && i.startDate);
    if (!selected.length) {
      onToast('Tick at least one activity with a valid date before saving.', 'error');
      return;
    }
    setSavingBatch(true);
    try {
      await onSaveProposedEvents(
        selected,
        draftPlan.targetLevel,
        draftPlan.rhId,
        draftPlan.congregationId
      );
      setDraftPlan(null);
      setBuilderMode('none');
      setLocalPriorities('');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleApproveSuggestedDate = async (key: string, suggestion: AssistantSuggestedDate) => {
    if (isMember) return;
    const targetLevel: ProgrammeLevel = isNational
      ? 'national'
      : isRh
        ? 'rh'
        : 'congregation';
    const targetRhId = targetLevel === 'national' ? '' : profile.rhId || '';
    const targetCongId = targetLevel === 'congregation' ? profile.congregationId || '' : '';

    if (targetLevel === 'rh' && !targetRhId) {
      onToast('Ask your National Administrator to assign your Rangano Huru before saving.', 'error');
      return;
    }
    if (targetLevel === 'congregation' && (!targetRhId || !targetCongId)) {
      onToast('Ask your National Administrator to assign your Congregation before saving.', 'error');
      return;
    }

    setSavingSuggestionKey(key);
    try {
      await onSaveProposedEvents(
        [
          {
            tempId: key,
            selected: true,
            title: suggestion.title,
            startDate: suggestion.startDate,
            endDate: suggestion.endDate || suggestion.startDate,
            venue: suggestion.venue || '',
            category: suggestion.category || 'Other',
            responsibleOrganisation: currentScopeName,
            sourceKind: 'suggested_local',
            parentEventId: '',
            parentEventLevel: '',
            flexibility: 'preferred',
            applicability: 'recommended',
            rationale: suggestion.reason,
            warnings: [],
            isDateOfficial: false,
          },
        ],
        targetLevel,
        targetRhId,
        targetCongId
      );
      setApprovedSuggestionKeys((prev) => new Set(prev).add(key));
    } finally {
      setSavingSuggestionKey(null);
    }
  };

  const examplePrompts = isMember
    ? [
        `What activities are coming up in ${year}?`,
        'Check our programme for date clashes.',
        'Generate our annual Nhevedzano.',
        'How do I print our congregation calendar?',
      ]
    : [
        'We want to hold our youth conference in September. Avoid dates when our Rangano Huru has major activities.',
        `Build our ${year} congregation programme.`,
        'Check our programme for date clashes.',
        'Generate our annual Nhevedzano.',
      ];

  const selectedPlanCount = draftPlan
    ? draftPlan.items.filter((i) => i.selected && i.title.trim() && i.startDate).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-8 space-y-5">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-gold tracking-[0.08em] uppercase">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Digital Church Programme Secretary</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight">
            AI Programme Assistant
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/85 leading-relaxed">
            Tell me what you need in ordinary words. I can read uploaded church documents, find open dates, check for possible date clashes, draft your annual programme, and prepare your Nhevedzano.
          </p>
        </div>

        {/* Big Clear Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {(isCong || isNational) && (
            <button
              type="button"
              onClick={() => handleOpenBuilder('congregation')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Building2 className="w-4 h-4" aria-hidden="true" />
              <span>BUILD MY CONGREGATION PROGRAMME</span>
            </button>
          )}
          {(isRh || isNational) && (
            <button
              type="button"
              onClick={() => handleOpenBuilder('rh')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4 text-gold" aria-hidden="true" />
              <span>BUILD RANGANO HURU PROGRAMME</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('nhevedzano')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-white/12 hover:bg-white/22 border border-white/20 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <ListOrdered className="w-4 h-4" aria-hidden="true" />
            <span>GENERATE MY NHEVEDZANO</span>
          </button>
          {!isMember && (
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload &amp; Read Document</span>
            </button>
          )}
        </div>
      </section>

      {/* Human Control & Accuracy Guarantee */}
      <div className="bg-surface border border-line rounded-xl px-5 py-3.5 flex items-start gap-3 text-xs sm:text-sm text-ink-muted">
        <ShieldCheck className="w-5 h-5 text-cong shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="text-ink">You stay in control:</strong> This assistant never invents official church dates and never saves, moves, or publishes any activity without your approval. Original Shona names are always kept as written.
        </p>
      </div>

      {/* Guided AI Programme Builder Panel */}
      {builderMode !== 'none' && !isMember && (
        <section
          ref={planRef}
          className="bg-surface border border-gold-border rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-gold-deep uppercase tracking-wide">
                {builderMode === 'rh'
                  ? 'Rangano Huru Programme Builder'
                  : 'Congregation Programme Builder'}
              </p>
              <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-ink">
                {builderMode === 'rh'
                  ? `Draft Your ${year} Rangano Huru Programme`
                  : `Draft Your ${year} Congregation Programme`}
              </h2>
              <p className="mt-1 text-sm text-ink-muted max-w-2xl">
                I will check approved National dates, applicable Rangano Huru activities, Sungano / League entries, existing local dates, public holidays, and school terms — then prepare a draft for you to check and edit.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setBuilderMode('none');
                setDraftPlan(null);
              }}
              aria-label="Close programme builder"
              className="p-1.5 text-ink-subtle hover:text-ink rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-ink mb-1.5">
                Rangano Huru
              </label>
              <select
                value={builderRhId}
                disabled={!isNational}
                onChange={(e) => {
                  const next = e.target.value;
                  setBuilderRhId(next);
                  setBuilderCongId(congregations.find((c) => c.rhId === next)?.id || '');
                }}
                className="w-full px-3.5 py-2.5 text-sm bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted"
              >
                <option value="">Choose Rangano Huru</option>
                {ranganoHuru.map((rh) => (
                  <option key={rh.id} value={rh.id}>
                    {rh.name}
                  </option>
                ))}
              </select>
            </div>

            {builderMode === 'congregation' && (
              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  Congregation
                </label>
                <select
                  value={builderCongId}
                  disabled={isCong}
                  onChange={(e) => setBuilderCongId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted"
                >
                  <option value="">Choose Congregation</option>
                  {filteredCongs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="ai-local-priorities"
              className="block text-sm font-semibold text-ink mb-1.5"
            >
              Local activities you would like to include (optional)
            </label>
            <textarea
              id="ai-local-priorities"
              rows={3}
              value={localPriorities}
              onChange={(e) => setLocalPriorities(e.target.value)}
              placeholder="Example: Youth conference in September, Women's fellowship in May, Harvest Thanksgiving in June, Sunday School fun day in August."
              className="w-full px-3.5 py-2.5 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBuildProgramme()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Preparing your draft programme...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-gold" aria-hidden="true" />
                  <span>Create Draft Programme</span>
                </>
              )}
            </button>
            <span className="text-xs text-ink-muted">
              Saved only after you review, untick anything not needed, and click approve.
            </span>
          </div>

          {/* Generated Draft Review Table */}
          {draftPlan && (
            <div className="pt-5 border-t border-line space-y-4">
              <div className="rounded-lg bg-navy-tint/60 border border-line-strong p-4 text-sm text-ink leading-relaxed">
                {draftPlan.reply}
              </div>

              {draftPlan.clashSummary.length > 0 && (
                <div className="rounded-lg bg-amber-tint border border-gold-border p-4 space-y-1.5 text-xs sm:text-sm text-ink">
                  <div className="font-semibold text-amber-warn flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Shared dates to check</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-ink-muted">
                    {draftPlan.clashSummary.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}

              {draftPlan.items.length === 0 ? (
                <div className="rounded-lg bg-canvas border border-line p-5 text-sm text-ink-muted">
                  No official higher-level dates are stored yet to build from. Upload the National or Rangano Huru programme first under <strong>Upload Documents</strong>, or type local activities above and try again.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-ink">
                      Proposed draft for {draftPlan.scopeName} ({draftPlan.items.length} items · {selectedPlanCount} ticked)
                    </div>
                    <button
                      type="button"
                      disabled={savingBatch || selectedPlanCount === 0}
                      onClick={() => void handleApproveDraftPlan()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-navy bg-gold hover:bg-amber-400 disabled:opacity-45 rounded-lg cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {savingBatch
                          ? 'Saving drafts...'
                          : `Approve & Save ${selectedPlanCount} as Drafts`}
                      </span>
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-line rounded-xl">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead className="bg-canvas border-b border-line text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        <tr>
                          <th className="py-3 px-3 w-12">Use?</th>
                          <th className="py-3 px-3 min-w-[155px]">Date</th>
                          <th className="py-3 px-3 min-w-[220px]">Activity</th>
                          <th className="py-3 px-3 min-w-[150px]">Place</th>
                          <th className="py-3 px-3 min-w-[175px]">Source &amp; Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-surface">
                        {draftPlan.items.map((item) => (
                          <tr
                            key={item.tempId}
                            className={
                              item.applicability === 'optional_check' && !item.selected
                                ? 'bg-canvas/50'
                                : 'hover:bg-canvas/30'
                            }
                          >
                            <td className="py-3 px-3 align-top">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={(e) =>
                                  updateDraftItem(item.tempId, { selected: e.target.checked })
                                }
                                aria-label={`Include ${item.title}`}
                                className="mt-2 accent-navy w-4 h-4 cursor-pointer"
                              />
                            </td>
                            <td className="py-3 px-3 align-top space-y-1">
                              <input
                                type="date"
                                value={item.startDate}
                                onChange={(e) =>
                                  updateDraftItem(item.tempId, {
                                    startDate: e.target.value,
                                    endDate:
                                      !item.endDate || item.endDate < e.target.value
                                        ? e.target.value
                                        : item.endDate,
                                  })
                                }
                                className="w-full px-2 py-1.5 border border-line-strong rounded bg-surface text-xs font-mono"
                              />
                              <div className="text-[11px] text-ink-subtle">
                                {item.isDateOfficial ? 'Official record' : 'Suggested date'}
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top space-y-1">
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) =>
                                  updateDraftItem(item.tempId, { title: e.target.value })
                                }
                                className="w-full px-2 py-1.5 border border-line-strong rounded bg-surface text-xs sm:text-sm font-medium text-ink"
                              />
                              {item.rationale && (
                                <p className="text-[11px] text-ink-muted leading-snug">
                                  {item.rationale}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <input
                                type="text"
                                value={item.venue}
                                placeholder="Optional"
                                onChange={(e) =>
                                  updateDraftItem(item.tempId, { venue: e.target.value })
                                }
                                className="w-full px-2 py-1.5 border border-line-strong rounded bg-surface text-xs"
                              />
                            </td>
                            <td className="py-3 px-3 align-top space-y-1 text-xs">
                              <div className="font-semibold text-navy">
                                {SOURCE_KIND_LABELS[item.sourceKind]}
                              </div>
                              {item.applicability === 'optional_check' && (
                                <div className="text-[11px] text-gold-deep font-medium">
                                  Check if this applies to your church
                                </div>
                              )}
                              {item.warnings.map((w, idx) => (
                                <div
                                  key={idx}
                                  className="text-[11px] text-amber-warn flex items-start gap-1"
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                                  <span>{w}</span>
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Conversational AI Secretary */}
      <section className="bg-surface border border-line rounded-xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-line bg-canvas/50">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-ink">
            Ask Your Programme Secretary
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Try tapping an example below or write your own request in plain English.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {examplePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => void sendChatMessage(prompt)}
                className="text-left px-3 py-1.5 text-xs font-medium text-navy bg-surface border border-line-strong hover:bg-navy-tint/60 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Message List */}
        <div className="p-5 space-y-5 max-h-[540px] overflow-y-auto">
          {messages.map((turn) => (
            <div
              key={turn.id}
              className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-xl p-4 space-y-3 ${
                  turn.role === 'user'
                    ? 'bg-navy text-white'
                    : 'bg-canvas border border-line text-ink'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] opacity-75">
                  <span className="font-semibold">
                    {turn.role === 'user' ? 'You' : 'AI Programme Assistant'}
                  </span>
                  <span>{turn.timestamp}</span>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{turn.text}</p>

                {/* Clash Notes */}
                {turn.response?.clashSummary && turn.response.clashSummary.length > 0 && (
                  <div className="rounded-lg bg-amber-tint border border-gold-border p-3 text-xs text-ink space-y-1">
                    <div className="font-semibold text-amber-warn flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Possible shared dates found</span>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-ink-muted">
                      {turn.response.clashSummary.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Suggested Open Dates */}
                {turn.response?.suggestedDates && turn.response.suggestedDates.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-semibold text-navy flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Suggested dates (choose one to add as a draft)</span>
                    </div>
                    <div className="space-y-2">
                      {turn.response.suggestedDates.map((sd, idx) => {
                        const sKey = `${turn.id}_sd_${idx}`;
                        const isApproved = approvedSuggestionKeys.has(sKey);
                        const isSaving = savingSuggestionKey === sKey;
                        return (
                          <div
                            key={sKey}
                            className="bg-surface border border-line rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-sm font-semibold text-ink">
                                {sd.title} ·{' '}
                                <span className="font-mono text-navy tabular-nums">
                                  {formatDateRange(sd.startDate, sd.endDate)}
                                </span>
                              </div>
                              <p className="text-xs text-ink-muted leading-snug">{sd.reason}</p>
                              {sd.avoidedEvents.length > 0 && (
                                <p className="text-[11px] text-ink-subtle">
                                  Avoided: {sd.avoidedEvents.join(' · ')}
                                </p>
                              )}
                            </div>

                            {!isMember && (
                              <button
                                type="button"
                                disabled={isApproved || isSaving}
                                onClick={() => void handleApproveSuggestedDate(sKey, sd)}
                                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                                  isApproved
                                    ? 'bg-cong-tint text-cong cursor-default'
                                    : 'bg-navy text-white hover:bg-navy-deep disabled:opacity-50'
                                }`}
                              >
                                {isApproved ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Saved as draft</span>
                                  </>
                                ) : isSaving ? (
                                  <span>Saving...</span>
                                ) : (
                                  <>
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Approve &amp; Add</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Contextual Next Step Button */}
                {turn.response?.quickAction && QUICK_ACTION_LABELS[turn.response.quickAction] && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (turn.response?.quickAction === 'congregation' && !isMember) {
                          handleOpenBuilder('congregation');
                        } else if (turn.response?.quickAction === 'rh' && !isMember) {
                          handleOpenBuilder('rh');
                        } else if (turn.response?.quickAction) {
                          onNavigate(turn.response.quickAction as NavSection);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg cursor-pointer"
                    >
                      <span>{QUICK_ACTION_LABELS[turn.response.quickAction]}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {turn.response?.disclaimer && (
                  <p className="text-[11px] text-ink-subtle pt-1 border-t border-line/70">
                    {turn.response.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}

          {busy && builderMode === 'none' && (
            <div className="flex justify-start">
              <div className="bg-canvas border border-line rounded-xl px-4 py-3 inline-flex items-center gap-2.5 text-sm text-ink-muted">
                <Loader2 className="w-4 h-4 text-navy animate-spin" aria-hidden="true" />
                <span>Checking your programme, please wait...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-line bg-surface flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
            placeholder="Write your request in plain English (for example: Find a free weekend in September for our youth conference)..."
            aria-label="Write your request to the AI Programme Assistant"
            className="flex-1 px-4 py-3 text-sm text-ink bg-canvas/60 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-45 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4 text-gold" aria-hidden="true" />
            <span>Ask Assistant</span>
          </button>
        </form>
      </section>
    </div>
  );
}
