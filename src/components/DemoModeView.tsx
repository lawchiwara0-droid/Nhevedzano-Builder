import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  AlternativeDateSuggestion,
  ConflictResolution,
  FLEXIBILITY_LABELS,
  FULL_MONTH_NAMES,
  LEVEL_LABELS,
  ProgrammeEvent,
} from '../types/programme';
import {
  formatDateRange,
  isDateRangeOverlap,
  levelChipClasses,
  sortEvents,
} from '../utils/programmeUtils';
import { buildEnrichedConflicts } from '../utils/schedulingEngine';
import { ConfirmDialog } from './ConfirmDialog';

interface DemoModeViewProps {
  onExit?: () => void;
  exitLabel?: string;
}

interface DemoChangeLog {
  id: string;
  eventTitle: string;
  organisation: string;
  originalDate: string;
  newDate: string;
  reason: string;
  recordedAt: string;
}

const DEMO_RH_ID = 'demo_rh_sample';
const DEMO_CONG_ID = 'demo_danda_sample';

function createInitialDemoEvents(): ProgrammeEvent[] {
  const base = {
    description: 'Demonstration SAMPLE DATA event for interactive scheduling walkthrough.',
    organisingBody: '',
    responsiblePerson: '',
    category: 'Leadership & Training',
    targetParticipants: '',
    preparationRequirements: '',
    notes: '',
    venue: 'Sample Venue',
    startTime: '09:00',
    endTime: '16:00',
    status: 'Published' as const,
    parentEventId: '',
    parentEventLevel: '' as const,
    parentEventTitle: '',
    isInherited: false,
    version: 1,
    createdByUid: 'demo_user',
    updatedByUid: 'demo_user',
  };

  return [
    {
      ...base,
      id: 'demo_rh_leadership',
      title: 'Leadership Conference',
      level: 'rh',
      rhId: DEMO_RH_ID,
      congregationId: '',
      organisingBody: 'Demo Rangano Huru (SAMPLE DATA)',
      category: 'Conference / Convention',
      startDate: '2027-03-15',
      endDate: '2027-03-15',
      flexibility: 'fixed',
    },
    {
      ...base,
      id: 'demo_rh_youth_conv',
      title: 'Regional Youth Convention',
      level: 'rh',
      rhId: DEMO_RH_ID,
      congregationId: '',
      organisingBody: 'Demo Rangano Huru (SAMPLE DATA)',
      category: 'Youth & Students',
      startDate: '2027-04-10',
      endDate: '2027-04-10',
      flexibility: 'fixed',
    },
    {
      ...base,
      id: 'demo_danda_youth',
      title: 'Youth Fellowship',
      level: 'congregation',
      rhId: DEMO_RH_ID,
      congregationId: DEMO_CONG_ID,
      organisingBody: 'Danda Congregation (SAMPLE DATA)',
      category: 'Youth & Students',
      startDate: '2027-03-15',
      endDate: '2027-03-15',
      flexibility: 'flexible',
    },
    {
      ...base,
      id: 'demo_danda_women',
      title: "Women's Conference",
      level: 'congregation',
      rhId: DEMO_RH_ID,
      congregationId: DEMO_CONG_ID,
      organisingBody: 'Danda Congregation (SAMPLE DATA)',
      category: 'Women (Madzimai)',
      startDate: '2027-03-22',
      endDate: '2027-03-22',
      flexibility: 'preferred',
    },
    {
      ...base,
      id: 'demo_danda_children',
      title: "Children's Day",
      level: 'congregation',
      rhId: DEMO_RH_ID,
      congregationId: DEMO_CONG_ID,
      organisingBody: 'Danda Congregation (SAMPLE DATA)',
      category: 'Sunday School',
      startDate: '2027-03-28',
      endDate: '2027-03-28',
      flexibility: 'preferred',
    },
  ];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const WORKFLOW_STEPS = [
  { id: 1, label: 'Calendars loaded' },
  { id: 2, label: '15 Mar claimed' },
  { id: 3, label: 'Conflict detected' },
  { id: 4, label: 'Alternatives ranked' },
  { id: 5, label: 'Confirm reschedule' },
  { id: 6, label: 'Updated & logged' },
];

export function DemoModeView({ onExit, exitLabel = 'Back to Workspace' }: DemoModeViewProps) {
  const [events, setEvents] = useState<ProgrammeEvent[]>(() => createInitialDemoEvents());
  const [resolutions, setResolutions] = useState<ConflictResolution[]>([]);
  const [changeLogs, setChangeLogs] = useState<DemoChangeLog[]>([]);
  const [demoMonthIdx, setDemoMonthIdx] = useState<2 | 3>(2); // 2 = March, 3 = April 2027
  const [demoStep, setDemoStep] = useState<number>(1);
  const [demoRunning, setDemoRunning] = useState(false);

  // New Rangano Huru Event form
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState('2027-03-22');
  const [newEndDate, setNewEndDate] = useState('2027-03-22');
  const [newNote, setNewNote] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Pending confirmation before relocating an event
  const [pendingMove, setPendingMove] = useState<{
    conflictKey: string;
    affectedEvent: ProgrammeEvent;
    blockingEvent: ProgrammeEvent;
    suggestion: AlternativeDateSuggestion;
    reason: string;
  } | null>(null);

  const [selectedAlternativeByConflict, setSelectedAlternativeByConflict] = useState<
    Record<string, AlternativeDateSuggestion>
  >({});

  const conflicts = useMemo(
    () => buildEnrichedConflicts(events, resolutions, 2027),
    [events, resolutions]
  );

  const unresolvedConflicts = useMemo(
    () => conflicts.filter((c) => !c.resolution),
    [conflicts]
  );

  const rhEvents = useMemo(
    () => sortEvents(events.filter((e) => e.level === 'rh')),
    [events]
  );
  const dandaEvents = useMemo(
    () => sortEvents(events.filter((e) => e.level === 'congregation')),
    [events]
  );

  const monthDays = useMemo(() => {
    const first = new Date(2027, demoMonthIdx, 1);
    const startWeekday = first.getDay();
    const totalDays = new Date(2027, demoMonthIdx + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        day: d,
        iso: `2027-${String(demoMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [demoMonthIdx]);

  const handleResetDemo = () => {
    setEvents(createInitialDemoEvents());
    setResolutions([]);
    setChangeLogs([]);
    setSelectedAlternativeByConflict({});
    setPendingMove(null);
    setDemoMonthIdx(2);
    setDemoStep(1);
    setDemoRunning(false);
    setShowAddForm(false);
  };

  const handleRunSchedulingDemo = () => {
    // Reset cleanly to the canonical 15 March conflict scenario, then step visibly through detection -> alternatives -> confirm dialog
    const fresh = createInitialDemoEvents();
    setEvents(fresh);
    setResolutions([]);
    setChangeLogs([]);
    setSelectedAlternativeByConflict({});
    setDemoMonthIdx(2);
    setDemoRunning(true);
    setDemoStep(2);

    window.setTimeout(() => {
      setDemoStep(3);
    }, 350);

    window.setTimeout(() => {
      setDemoStep(4);
      const computed = buildEnrichedConflicts(fresh, [], 2027);
      const targetConflict = computed.find(
        (c) => c.affectedEvent.id === 'demo_danda_youth'
      );
      if (targetConflict && targetConflict.suggestions[0]) {
        setSelectedAlternativeByConflict({
          [targetConflict.id]: targetConflict.suggestions[0],
        });
        setDemoStep(5);
        setDemoRunning(false);
        setPendingMove({
          conflictKey: targetConflict.id,
          affectedEvent: targetConflict.affectedEvent,
          blockingEvent: targetConflict.blockingEvent,
          suggestion: targetConflict.suggestions[0],
          reason: `Conflict with Rangano Huru "${targetConflict.blockingEvent.title}" on 15 March 2027.`,
        });
      } else {
        setDemoRunning(false);
      }
    }, 900);
  };

  const handleCreateRhEvent = (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;
    const end = newEndDate && newEndDate >= newDate ? newEndDate : newDate;
    const newEvt: ProgrammeEvent = {
      id: `demo_rh_${Date.now().toString(36)}`,
      title: newTitle.trim(),
      description: newNote.trim() || 'Added during interactive demonstration (SAMPLE DATA).',
      level: 'rh',
      rhId: DEMO_RH_ID,
      congregationId: '',
      organisingBody: 'Demo Rangano Huru (SAMPLE DATA)',
      responsiblePerson: '',
      category: 'Rangano Huru Meeting',
      targetParticipants: 'Member Congregations',
      preparationRequirements: '',
      notes: '',
      venue: 'Sample Regional Venue',
      startDate: newDate,
      endDate: end,
      startTime: '09:00',
      endTime: '16:00',
      status: 'Published',
      flexibility: 'fixed',
      parentEventId: '',
      parentEventLevel: '',
      parentEventTitle: '',
      isInherited: false,
      version: 1,
      createdByUid: 'demo_user',
      updatedByUid: 'demo_user',
    };
    setEvents((prev) => [...prev, newEvt]);
    const monthNum = Number(newDate.slice(5, 7)) - 1;
    if (monthNum === 2 || monthNum === 3) {
      setDemoMonthIdx(monthNum);
    }
    setDemoStep(3);
    setNewTitle('');
    setNewNote('');
    setShowAddForm(false);
  };

  const handleConfirmMove = () => {
    if (!pendingMove) return;
    const { conflictKey, affectedEvent, blockingEvent, suggestion, reason } = pendingMove;

    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === affectedEvent.id
          ? {
              ...evt,
              startDate: suggestion.startDate,
              endDate: suggestion.endDate,
              version: evt.version + 1,
            }
          : evt
      )
    );

    const newResolution: ConflictResolution = {
      id: `demo_res_${Date.now().toString(36)}`,
      conflictKey,
      affectedEventId: affectedEvent.id,
      blockingEventId: blockingEvent.id,
      affectedLevel: affectedEvent.level,
      rhId: affectedEvent.rhId,
      congregationId: affectedEvent.congregationId,
      status: 'approved',
      originalStartDate: affectedEvent.startDate,
      originalEndDate: affectedEvent.endDate,
      chosenStartDate: suggestion.startDate,
      chosenEndDate: suggestion.endDate,
      note: reason,
      resolvedByUid: 'demo_user',
      resolvedByName: 'Demo Administrator',
    };
    setResolutions((prev) => [...prev, newResolution]);

    setChangeLogs((prev) => [
      {
        id: `demo_log_${Date.now().toString(36)}`,
        eventTitle: affectedEvent.title,
        organisation:
          affectedEvent.level === 'congregation'
            ? 'Danda Congregation'
            : 'Demo Rangano Huru',
        originalDate: formatDateRange(affectedEvent.startDate, affectedEvent.endDate),
        newDate: formatDateRange(suggestion.startDate, suggestion.endDate),
        reason,
        recordedAt: new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      },
      ...prev,
    ]);

    setPendingMove(null);
    setDemoStep(6);
  };

  return (
    <div className="space-y-6">
      {/* Persistent SAMPLE DATA Isolation Banner */}
      <div className="bg-gold-tint border-2 border-gold rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase rounded bg-navy text-gold">
              SAMPLE DATA · DEMO MODE
            </span>
            <span className="text-xs font-medium text-navy">
              Isolated sandbox — never saved to official Cloud Firestore programmes
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
            Danda Congregation & Rangano Huru Scheduling Demo
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted">
            Interactive demonstration showing how Rangano Huru date claims detect Danda Congregation conflicts, rank conflict-free alternatives, require explicit confirmation, update both calendars immediately, and record an audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exitLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Rangano Huru event</span>
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Demo</span>
          </button>
          <button
            type="button"
            disabled={demoRunning}
            onClick={handleRunSchedulingDemo}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
            <span>{demoRunning ? 'Running...' : 'Run Scheduling Demo'}</span>
          </button>
        </div>
      </div>

      {/* Interactive Workflow Progress Strip */}
      <div className="bg-surface border border-line rounded-xl px-4 py-3 overflow-x-auto">
        <div className="flex items-center justify-between gap-2 min-w-max">
          {WORKFLOW_STEPS.map((st) => {
            const done = demoStep > st.id;
            const active = demoStep === st.id;
            return (
              <div
                key={st.id}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium ${
                  active
                    ? 'bg-navy text-white'
                    : done
                      ? 'bg-cong-tint text-cong'
                      : 'text-ink-subtle'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold">
                  {st.id}.
                </span>
                <span>{st.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create New Rangano Huru Event Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateRhEvent}
          className="bg-surface border border-navy/25 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div className="lg:col-span-2">
            <label htmlFor="demo-rh-title" className="block text-xs font-medium text-ink-muted mb-1">
              New Rangano Huru event (SAMPLE DATA)
            </label>
            <input
              id="demo-rh-title"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Special Synod Briefing"
              className="w-full px-3 py-2 text-sm bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
              required
            />
          </div>
          <div>
            <label htmlFor="demo-rh-start" className="block text-xs font-medium text-ink-muted mb-1">
              Start date (try 15, 22, or 28 Mar)
            </label>
            <input
              id="demo-rh-start"
              type="date"
              value={newDate}
              min="2027-01-01"
              max="2027-12-31"
              onChange={(e) => {
                setNewDate(e.target.value);
                if (!newEndDate || newEndDate < e.target.value) setNewEndDate(e.target.value);
              }}
              className="w-full px-3 py-2 text-sm bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
              required
            />
          </div>
          <div>
            <label htmlFor="demo-rh-end" className="block text-xs font-medium text-ink-muted mb-1">
              End date
            </label>
            <input
              id="demo-rh-end"
              type="date"
              value={newEndDate}
              min={newDate}
              max="2027-12-31"
              onChange={(e) => setNewEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
          >
            Reserve date
          </button>
        </form>
      )}

      {/* Visible Conflict Notification Banner */}
      {unresolvedConflicts.length > 0 ? (
        <div
          role="alert"
          className="bg-amber-tint border-2 border-amber-warn/50 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-warn shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-amber-warn">
                Conflict notification: {unresolvedConflicts.length}{' '}
                {unresolvedConflicts.length === 1 ? 'clash' : 'clashes'} detected between Rangano Huru and Danda Congregation
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Select an alternative conflict-free date below. No event moves until you explicitly confirm the reschedule.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {unresolvedConflicts.map((c) => {
              const selectedAlt =
                selectedAlternativeByConflict[c.id] || c.suggestions[0] || null;
              return (
                <div
                  key={c.id}
                  className="bg-surface border border-gold-border rounded-lg p-4 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                    <div className="text-sm text-ink">
                      <strong>{c.affectedEvent.title}</strong>{' '}
                      <span className="text-xs text-ink-muted">
                        (Danda Congregation · {formatDateRange(c.affectedEvent.startDate, c.affectedEvent.endDate)})
                      </span>{' '}
                      clashes with{' '}
                      <strong className="text-gold-deep">{c.blockingEvent.title}</strong>{' '}
                      <span className="text-xs text-ink-muted">
                        (Rangano Huru · {formatDateRange(c.blockingEvent.startDate, c.blockingEvent.endDate)})
                      </span>
                    </div>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-surface-subtle text-ink-muted shrink-0">
                      {FLEXIBILITY_LABELS[c.affectedEvent.flexibility]}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-navy mb-2">
                      <Sparkles className="w-3.5 h-3.5 text-gold-deep" aria-hidden="true" />
                      <span>Choose a conflict-free alternative date:</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {c.suggestions.map((alt, idx) => {
                        const isPicked = selectedAlt?.startDate === alt.startDate;
                        return (
                          <button
                            key={alt.startDate}
                            type="button"
                            onClick={() => {
                              setSelectedAlternativeByConflict((prev) => ({
                                ...prev,
                                [c.id]: alt,
                              }));
                              setDemoStep(5);
                            }}
                            className={`p-2.5 text-left rounded-lg border transition-colors cursor-pointer ${
                              isPicked
                                ? 'border-navy bg-navy-tint'
                                : 'border-line hover:border-navy/40 bg-surface'
                            }`}
                          >
                            <div className="text-[11px] font-mono font-semibold text-navy tabular-nums">
                              #{idx + 1} · {formatDateRange(alt.startDate, alt.endDate)}
                            </div>
                            <div className="text-[10px] text-ink-muted mt-0.5">
                              {alt.reason}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedAlt && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingMove({
                            conflictKey: c.id,
                            affectedEvent: c.affectedEvent,
                            blockingEvent: c.blockingEvent,
                            suggestion: selectedAlt,
                            reason: `Conflict with Rangano Huru "${c.blockingEvent.title}" on ${formatDateRange(c.blockingEvent.startDate, c.blockingEvent.endDate)}.`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                        <span>
                          Move to {formatDateRange(selectedAlt.startDate, selectedAlt.endDate)} (confirm)
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-cong-tint border border-cong-border rounded-xl p-4 flex items-center gap-2.5 text-sm text-cong">
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>
            <strong>No active conflicts.</strong> Both Rangano Huru and Danda Congregation demonstration calendars are conflict-free. Try creating a new Rangano Huru event on 22 or 28 March 2027 to test another clash!
          </span>
        </div>
      )}

      {/* Dual Side-by-Side Organisation Calendars */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-surface border border-line rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gold-deep">
                SAMPLE DATA · Upper tier
              </span>
              <h2 className="font-serif text-xl font-semibold text-ink">
                Demo Rangano Huru Calendar
              </h2>
            </div>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              {rhEvents.length} events
            </span>
          </div>
          <ul className="mt-2 divide-y divide-line">
            {rhEvents.map((e) => (
              <li key={e.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{e.title}</div>
                  <div className="text-xs text-ink-muted">{e.category} · {FLEXIBILITY_LABELS[e.flexibility]}</div>
                </div>
                <span className={`px-2.5 py-1 text-xs font-mono font-semibold rounded shrink-0 tabular-nums ${levelChipClasses('rh')}`}>
                  {formatDateRange(e.startDate, e.endDate)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-surface border border-line rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-cong">
                SAMPLE DATA · Local congregation
              </span>
              <h2 className="font-serif text-xl font-semibold text-ink">
                Danda Congregation Calendar
              </h2>
            </div>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              {dandaEvents.length} events
            </span>
          </div>
          <ul className="mt-2 divide-y divide-line">
            {dandaEvents.map((e) => {
              const hasClash = unresolvedConflicts.some((c) => c.affectedEvent.id === e.id);
              return (
                <li key={e.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink flex items-center gap-1.5">
                      {hasClash && (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-warn shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{e.title}</span>
                    </div>
                    <div className="text-xs text-ink-muted">{e.category} · {FLEXIBILITY_LABELS[e.flexibility]}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded shrink-0 tabular-nums ${
                      hasClash
                        ? 'bg-crimson-tint text-crimson border border-red-200'
                        : levelChipClasses('congregation')
                    }`}
                  >
                    {formatDateRange(e.startDate, e.endDate)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Combined Visual Monthly Grid (March / April 2027) */}
      <section className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-navy" aria-hidden="true" />
            <h2 className="font-serif text-lg font-semibold text-ink">
              Combined Schedule Grid — {FULL_MONTH_NAMES[demoMonthIdx]} 2027 (SAMPLE DATA)
            </h2>
          </div>
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg">
            <button
              type="button"
              onClick={() => setDemoMonthIdx(2)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                demoMonthIdx === 2 ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
              }`}
            >
              March 2027
            </button>
            <button
              type="button"
              onClick={() => setDemoMonthIdx(3)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                demoMonthIdx === 3 ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
              }`}
            >
              April 2027
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 bg-surface-subtle/70 border-b border-line">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-2 text-center text-[11px] font-semibold text-ink-muted uppercase">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-line">
          {monthDays.map((cell, idx) => {
            const dayEvts = cell.iso
              ? events.filter((e) =>
                  isDateRangeOverlap(cell.iso as string, cell.iso as string, e.startDate, e.endDate)
                )
              : [];
            const dayClash = dayEvts.length > 1;
            return (
              <div
                key={idx}
                className={`min-h-[82px] sm:min-h-[96px] p-1.5 ${
                  cell.day === null
                    ? 'bg-canvas/50'
                    : dayClash
                      ? 'bg-amber-tint/70'
                      : 'bg-surface'
                }`}
              >
                {cell.day !== null && (
                  <>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                        {cell.day}
                      </span>
                      {dayClash && (
                        <AlertTriangle className="w-3 h-3 text-amber-warn" aria-label="Date conflict" />
                      )}
                    </div>
                    <div className="space-y-1">
                      {dayEvts.map((e) => (
                        <div
                          key={e.id}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium truncate ${levelChipClasses(e.level)}`}
                          title={`${LEVEL_LABELS[e.level]}: ${e.title}`}
                        >
                          {e.title}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Change Record Log (Original Date -> New Date -> Reason) */}
      <section className="bg-surface border border-line rounded-xl p-5">
        <div className="flex items-center gap-2 pb-3 border-b border-line">
          <ClipboardList className="w-4 h-4 text-navy" aria-hidden="true" />
          <h2 className="font-serif text-lg font-semibold text-ink">
            Demo Schedule Change Record ({changeLogs.length})
          </h2>
        </div>

        {changeLogs.length > 0 ? (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="text-[11px] font-semibold uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="py-2 pr-4">Event & Organisation</th>
                  <th className="py-2 pr-4">Original Date</th>
                  <th className="py-2 pr-4">New Date</th>
                  <th className="py-2 pr-4">Reason for Change</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {changeLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4">
                      <div className="font-semibold text-ink">{log.eventTitle}</div>
                      <div className="text-ink-muted">{log.organisation}</div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-crimson tabular-nums whitespace-nowrap">
                      {log.originalDate}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-cong font-semibold tabular-nums whitespace-nowrap">
                      {log.newDate}
                    </td>
                    <td className="py-2.5 pr-4 text-ink-muted">{log.reason}</td>
                    <td className="py-2.5 font-mono text-ink-subtle whitespace-nowrap">
                      {log.recordedAt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-xs text-ink-muted text-center">
            No reschedules confirmed yet. Click <strong>Run Scheduling Demo</strong> above to step through moving Danda Youth Fellowship off 15 March 2027.
          </p>
        )}
      </section>

      <ConfirmDialog
        open={pendingMove !== null}
        title="Confirm Event Reschedule (DEMO)"
        description={
          pendingMove
            ? `Move "${pendingMove.affectedEvent.title}" (Danda Congregation) from ${formatDateRange(
                pendingMove.affectedEvent.startDate,
                pendingMove.affectedEvent.endDate
              )} to ${formatDateRange(
                pendingMove.suggestion.startDate,
                pendingMove.suggestion.endDate
              )}?\n\nReason: ${pendingMove.reason} This updates ONLY the isolated SAMPLE DATA calendar.`
            : ''
        }
        confirmLabel="Confirm & move event"
        onConfirm={handleConfirmMove}
        onCancel={() => setPendingMove(null)}
      />
    </div>
  );
}
