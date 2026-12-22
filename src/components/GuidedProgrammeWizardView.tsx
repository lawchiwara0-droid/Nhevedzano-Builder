import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  CalendarPlus,
  Check,
  CheckCircle2,
  ListOrdered,
  Plus,
  Send,
  Upload,
  Users,
} from 'lucide-react';
import {
  Congregation,
  EnrichedConflict,
  LEVEL_LABELS,
  NavSection,
  ProgrammeEvent,
  ProgrammeLevel,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import {
  canManageLevel,
  formatDateRange,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';

interface GuidedProgrammeWizardViewProps {
  profile: UserProfile;
  year: number;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  conflicts: EnrichedConflict[];
  publishing: boolean;
  onCreateEvent: (level: ProgrammeLevel, rhId?: string, congId?: string) => void;
  onIncorporateEvent: (upperEvent: ProgrammeEvent, targetLevel: ProgrammeLevel) => void;
  onSelectEvent: (event: ProgrammeEvent) => void;
  onPublishProgramme: (
    level: ProgrammeLevel,
    rhId: string,
    congregationId: string,
    scopeName: string,
    summary: string
  ) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

interface WizardDraftState {
  currentStep: number;
  selectedLevel: ProgrammeLevel;
  selectedRhId: string;
  selectedCongId: string;
  summaryNote: string;
  savedAt?: string;
}

const STEPS = [
  { num: 1, short: 'Organisation', title: 'Select your organisation' },
  { num: 2, short: 'Higher Dates', title: 'View or upload programmes from higher church structures' },
  { num: 3, short: 'Activities', title: "Add your organisation's activities" },
  { num: 4, short: 'Date Clashes', title: 'Review possible date clashes' },
  { num: 5, short: 'Submit', title: 'Confirm and submit your programme' },
  { num: 6, short: 'Nhevedzano', title: 'Generate your annual Nhevedzano' },
] as const;

export function GuidedProgrammeWizardView({
  profile,
  year,
  events,
  ranganoHuru,
  congregations,
  conflicts,
  publishing,
  onCreateEvent,
  onIncorporateEvent,
  onSelectEvent,
  onPublishProgramme,
  onNavigate,
  onToast,
}: GuidedProgrammeWizardViewProps) {
  const storageKey = `rci_wizard_${profile.uid}_${year}`;

  const defaultLevel: ProgrammeLevel =
    profile.role === 'national_admin'
      ? 'national'
      : profile.role === 'rh_admin'
        ? 'rh'
        : 'congregation';

  const loadInitialState = (): WizardDraftState => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WizardDraftState>;
        const safeStep =
          typeof parsed.currentStep === 'number' &&
          parsed.currentStep >= 1 &&
          parsed.currentStep <= 6
            ? parsed.currentStep
            : 1;
        const allowedLevel: ProgrammeLevel =
          profile.role === 'national_admin' &&
          (parsed.selectedLevel === 'national' ||
            parsed.selectedLevel === 'rh' ||
            parsed.selectedLevel === 'congregation')
            ? parsed.selectedLevel
            : defaultLevel;
        return {
          currentStep: safeStep,
          selectedLevel: allowedLevel,
          selectedRhId:
            profile.role === 'national_admin'
              ? parsed.selectedRhId || ''
              : profile.rhId || '',
          selectedCongId:
            profile.role === 'congregation_admin'
              ? profile.congregationId || ''
              : parsed.selectedCongId || '',
          summaryNote: parsed.summaryNote || '',
          savedAt: parsed.savedAt,
        };
      }
    } catch {
      // Ignore storage read errors and fall back to defaults
    }
    return {
      currentStep: 1,
      selectedLevel: defaultLevel,
      selectedRhId: profile.rhId || '',
      selectedCongId: profile.congregationId || '',
      summaryNote: '',
    };
  };

  const [wizard, setWizard] = useState<WizardDraftState>(loadInitialState);
  const [submittedSuccessfully, setSubmittedSuccessfully] = useState(false);

  // Keep UI step progress saved automatically per user so they can safely leave and return
  useEffect(() => {
    try {
      const next: WizardDraftState = { ...wizard };
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
  }, [storageKey, wizard]);

  const activeStep = wizard.currentStep;
  const selectedLevel = wizard.selectedLevel;
  const selectedRhId = wizard.selectedRhId;
  const selectedCongId = wizard.selectedCongId;

  const canWrite = canManageLevel(profile, selectedLevel, selectedRhId, selectedCongId);

  const scopeName = useMemo(() => {
    if (selectedLevel === 'national') return `RCI National ${year} Programme`;
    if (selectedLevel === 'rh') {
      return ranganoHuru.find((r) => r.id === selectedRhId)?.name || 'Rangano Huru';
    }
    return (
      congregations.find((c) => c.id === selectedCongId)?.name || 'Local Congregation'
    );
  }, [selectedLevel, selectedRhId, selectedCongId, ranganoHuru, congregations, year]);

  const scopedEvents = useMemo(() => {
    return sortEvents(
      events.filter((e) => {
        if (e.level !== selectedLevel) return false;
        if (selectedLevel === 'rh' && selectedRhId && e.rhId !== selectedRhId) return false;
        if (selectedLevel === 'congregation') {
          if (selectedRhId && e.rhId !== selectedRhId) return false;
          if (selectedCongId && e.congregationId !== selectedCongId) return false;
        }
        return true;
      })
    );
  }, [events, selectedLevel, selectedRhId, selectedCongId]);

  const higherLevelEventsToInclude = useMemo(() => {
    if (selectedLevel === 'national' || !canWrite) return [];
    const adoptedIds = new Set(scopedEvents.map((e) => e.parentEventId).filter(Boolean));
    return sortEvents(
      events.filter((e) => {
        if (e.status !== 'Published' || adoptedIds.has(e.id)) return false;
        if (selectedLevel === 'rh') return e.level === 'national';
        return (
          e.level === 'national' ||
          (e.level === 'rh' && (!selectedRhId || e.rhId === selectedRhId))
        );
      })
    );
  }, [events, selectedLevel, selectedRhId, scopedEvents, canWrite]);

  const orgConflicts = useMemo(() => {
    const myIds = new Set(scopedEvents.map((e) => e.id));
    return conflicts.filter(
      (c) => !c.resolution && (myIds.has(c.eventA.id) || myIds.has(c.eventB.id))
    );
  }, [conflicts, scopedEvents]);

  const orgReady =
    selectedLevel === 'national' ||
    (selectedLevel === 'rh' && Boolean(selectedRhId)) ||
    (selectedLevel === 'congregation' && Boolean(selectedRhId) && Boolean(selectedCongId));

  const saveAndContinueLater = () => {
    const savedAt = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: WizardDraftState = { ...wizard, savedAt };
    setWizard(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
    onToast('Your progress is saved. You can continue anytime from Home.');
    onNavigate('dashboard');
  };

  const goToStep = (stepNum: number) => {
    const clamped = Math.max(1, Math.min(6, stepNum));
    setWizard((prev) => ({ ...prev, currentStep: clamped }));
  };

  const handleSubmitProgramme = async () => {
    if (!orgReady || scopedEvents.length === 0) return;
    await onPublishProgramme(
      selectedLevel,
      selectedLevel === 'national' ? '' : selectedRhId,
      selectedLevel === 'congregation' ? selectedCongId : '',
      scopeName,
      wizard.summaryNote.trim() || `${year} annual programme submitted`
    );
    setSubmittedSuccessfully(true);
    goToStep(6);
  };

  const filteredCongs = useMemo(
    () => congregations.filter((c) => !selectedRhId || c.rhId === selectedRhId),
    [congregations, selectedRhId]
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Friendly Header */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs font-semibold text-gold-deep uppercase tracking-[0.08em]">
            Step-by-Step Guide · Step {activeStep} of 6
          </p>
          <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
            Prepare Your {year} Church Programme
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Follow these six simple steps at your own pace. You can save and come back anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={saveAndContinueLater}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
        >
          <BookmarkCheck className="w-4 h-4 text-cong" aria-hidden="true" />
          <span>Save &amp; Continue Later</span>
        </button>
      </section>

      {/* Progress Stepper */}
      <nav aria-label="Programme preparation steps" className="bg-surface border border-line rounded-xl p-3 sm:p-4">
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {STEPS.map((s) => {
            const isCurrent = activeStep === s.num;
            const isDone = activeStep > s.num || (s.num === 5 && submittedSuccessfully);
            return (
              <li key={s.num}>
                <button
                  type="button"
                  onClick={() => goToStep(s.num)}
                  className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-navy text-white'
                      : isDone
                        ? 'bg-cong-tint text-cong hover:bg-cong-tint/80'
                        : 'bg-canvas text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums ${
                      isCurrent
                        ? 'bg-gold text-navy'
                        : isDone
                          ? 'bg-cong text-white'
                          : 'bg-surface border border-line-strong text-ink-muted'
                    }`}
                  >
                    {isDone && !isCurrent ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      s.num
                    )}
                  </span>
                  <span className="text-xs font-semibold leading-tight truncate">
                    {s.short}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Active Step Body */}
      <section className="bg-surface border border-line rounded-xl p-5 sm:p-8 space-y-6">
        <div>
          <div className="text-xs font-semibold text-gold-deep uppercase tracking-wide">
            Step {activeStep}
          </div>
          <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-ink">
            {STEPS[activeStep - 1].title}
          </h2>
        </div>

        {/* STEP 1 */}
        {activeStep === 1 && (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              Choose which church programme you are working on today. Your account automatically shows the church groups you are allowed to manage.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  Church level
                </label>
                <select
                  value={selectedLevel}
                  disabled={profile.role !== 'national_admin'}
                  onChange={(e) => {
                    const nextLevel = e.target.value as ProgrammeLevel;
                    setWizard((prev) => ({
                      ...prev,
                      selectedLevel: nextLevel,
                      selectedRhId:
                        nextLevel === 'national'
                          ? ''
                          : prev.selectedRhId || ranganoHuru[0]?.id || '',
                      selectedCongId: nextLevel === 'congregation' ? prev.selectedCongId : '',
                    }));
                  }}
                  className="w-full px-3.5 py-3 text-sm text-ink bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted"
                >
                  <option value="national">National Programme</option>
                  <option value="rh">Rangano Huru Programme</option>
                  <option value="congregation">Congregation Programme</option>
                </select>
              </div>

              {(selectedLevel === 'rh' || selectedLevel === 'congregation') && (
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    Rangano Huru
                  </label>
                  <select
                    value={selectedRhId}
                    disabled={profile.role !== 'national_admin'}
                    onChange={(e) =>
                      setWizard((prev) => ({
                        ...prev,
                        selectedRhId: e.target.value,
                        selectedCongId: '',
                      }))
                    }
                    className="w-full px-3.5 py-3 text-sm text-ink bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted"
                  >
                    <option value="">Choose a Rangano Huru</option>
                    {ranganoHuru.map((rh) => (
                      <option key={rh.id} value={rh.id}>
                        {rh.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedLevel === 'congregation' && (
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    Congregation
                  </label>
                  <select
                    value={selectedCongId}
                    disabled={profile.role === 'congregation_admin'}
                    onChange={(e) =>
                      setWizard((prev) => ({ ...prev, selectedCongId: e.target.value }))
                    }
                    className="w-full px-3.5 py-3 text-sm text-ink bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted"
                  >
                    <option value="">Choose a Congregation</option>
                    {filteredCongs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {!orgReady && (
              <div className="rounded-lg bg-amber-tint border border-gold-border p-4 text-sm text-amber-warn">
                Please pick your Rangano Huru or Congregation above before continuing. If your church group is not listed yet, ask your National Administrator to add it under <strong>Administration</strong>.
              </div>
            )}

            <div className="rounded-lg bg-canvas border border-line p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-navy shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm">
                  <div className="font-semibold text-ink">Planning for a Sungano or League?</div>
                  <div className="text-ink-muted">
                    You can link activities to Sungano yeVarume, Sungano yeMadzimai, youth groups, Chiedza Chenyika, Christian Couples League, or Sunday School (Children&apos;s Ministries).
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leagues')}
                className="px-4 py-2 text-xs font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
              >
                Open Sungano &amp; Leagues
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 */}
        {activeStep === 2 && (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              Do you already have a programme saved on your phone or computer? Upload it here and we will read the dates for you. You can also include official dates already shared by higher church levels.
            </p>

            <div className="rounded-xl border border-line bg-canvas/60 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  Have a document or photo of your programme?
                </h3>
                <p className="text-sm text-ink-muted mt-0.5">
                  Upload PDF, Word, Excel, CSV, text, or a clear phone photo. You will check everything before it is saved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('import')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload File</span>
              </button>
            </div>

            {selectedLevel === 'national' ? (
              <div className="rounded-lg bg-navy-tint/60 border border-line-strong p-4 text-sm text-ink">
                You are working on the <strong>National Programme</strong>, which is the top-level church calendar. You do not need to pull dates from a higher level — go to Step 3 when you are ready to add activities.
              </div>
            ) : higherLevelEventsToInclude.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-ink">
                  Dates from higher church programmes you can add to {scopeName} ({higherLevelEventsToInclude.length})
                </h3>
                <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                  {higherLevelEventsToInclude.slice(0, 8).map((evt) => (
                    <div
                      key={evt.id}
                      className="p-4 bg-surface flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">{evt.title}</div>
                        <div className="text-xs text-ink-muted mt-0.5">
                          {LEVEL_LABELS[evt.level]} · {formatDateRange(evt.startDate, evt.endDate)}
                          {evt.venue ? ` · ${evt.venue}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onIncorporateEvent(evt, selectedLevel)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                        <span>Add to My Programme</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-cong-tint border border-cong-border p-4 text-sm text-ink flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-cong shrink-0" aria-hidden="true" />
                <span>There are no new higher-level dates waiting to be added right now.</span>
              </div>
            )}
          </div>
        )}

        {/* STEP 3 */}
        {activeStep === 3 && (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              Add every activity your group plans to hold in {year} for <strong>{scopeName}</strong>. Tap any activity below to read or change its details.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {canWrite && orgReady && (
                <button
                  type="button"
                  onClick={() => onCreateEvent(selectedLevel, selectedRhId, selectedCongId)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Activity</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('import')}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload a Document Instead</span>
              </button>
            </div>

            {scopedEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-canvas/50 p-8 text-center">
                <p className="text-sm font-semibold text-ink">
                  No activities added for {scopeName} yet.
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  Click <strong>Add Activity</strong> above to enter your first date, or upload an existing document.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink-muted">
                  Activities saved so far ({scopedEvents.length})
                </div>
                <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                  {scopedEvents.map((evt) => (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => onSelectEvent(evt)}
                      className="w-full text-left p-4 bg-surface hover:bg-canvas/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {evt.title}
                        </div>
                        <div className="text-xs text-ink-muted mt-0.5">
                          {formatDateRange(evt.startDate, evt.endDate)}
                          {evt.venue ? ` · ${evt.venue}` : ''}
                        </div>
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${statusTextColor(evt.status)}`}>
                        {evt.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 4 */}
        {activeStep === 4 && (
          <div className="space-y-5">
            <div className="rounded-lg bg-navy-tint/60 border border-line-strong p-4 text-sm text-ink leading-relaxed">
              <strong>Please note:</strong> Having two church events on the same date is <strong>not necessarily a problem</strong> if they are for different groups or participants. Only move an event if your leaders agree it needs a new date.
            </div>

            {orgConflicts.length === 0 ? (
              <div className="rounded-xl bg-cong-tint border border-cong-border p-6 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-cong shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-ink">
                    No possible date clashes found
                  </h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    None of your activities for {scopeName} share a date with a higher-level church programme right now. You are ready to continue to Step 5.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-amber-tint border border-gold-border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-warn shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="text-base font-semibold text-ink">
                        {orgConflicts.length} possible date {orgConflicts.length === 1 ? 'clash' : 'clashes'} to review
                      </h3>
                      <p className="text-sm text-ink-muted mt-0.5">
                        You can keep the original date or pick a suggested free date. Nothing is ever moved automatically.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('conflicts')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span>Review Date Clashes</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                  {orgConflicts.slice(0, 5).map((c) => (
                    <div key={c.id} className="p-4 bg-surface space-y-1">
                      <div className="text-sm font-semibold text-ink">
                        {c.affectedEvent.title}
                      </div>
                      <div className="text-xs text-ink-muted">
                        Shares {formatDateRange(c.affectedEvent.startDate, c.affectedEvent.endDate)} with{' '}
                        <strong>{c.blockingEvent.title}</strong> ({LEVEL_LABELS[c.blockingEvent.level]})
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 5 */}
        {activeStep === 5 && (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              Look over the quick summary below. When you are happy with your dates, confirm and submit your programme so it is saved officially and shared with your church.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl bg-canvas border border-line p-4">
                <div className="text-xs text-ink-muted">Organisation</div>
                <div className="mt-1 text-base font-semibold text-ink">{scopeName}</div>
              </div>
              <div className="rounded-xl bg-canvas border border-line p-4">
                <div className="text-xs text-ink-muted">Activities included</div>
                <div className="mt-1 font-serif text-2xl font-semibold text-ink tabular-nums">
                  {scopedEvents.length}
                </div>
              </div>
              <div className="rounded-xl bg-canvas border border-line p-4">
                <div className="text-xs text-ink-muted">Clashes still open</div>
                <div className="mt-1 font-serif text-2xl font-semibold text-ink tabular-nums">
                  {orgConflicts.length}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="wizard-summary"
                className="block text-sm font-semibold text-ink mb-1.5"
              >
                Short note (optional)
              </label>
              <input
                id="wizard-summary"
                type="text"
                value={wizard.summaryNote}
                onChange={(e) =>
                  setWizard((prev) => ({ ...prev, summaryNote: e.target.value }))
                }
                placeholder={`Example: Approved ${year} programme agreed by committee`}
                className="w-full px-3.5 py-3 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
              />
            </div>

            {scopedEvents.length === 0 ? (
              <div className="rounded-lg bg-amber-tint border border-gold-border p-4 text-sm text-amber-warn">
                You have not added any activities yet. Go back to <strong>Step 3</strong> to add at least one activity before submitting.
              </div>
            ) : (
              <button
                type="button"
                disabled={publishing || !canWrite || !orgReady}
                onClick={() => void handleSubmitProgramme()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-navy bg-gold hover:bg-amber-400 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{publishing ? 'Submitting...' : 'Confirm & Submit Programme'}</span>
              </button>
            )}
          </div>
        )}

        {/* STEP 6 */}
        {activeStep === 6 && (
          <div className="space-y-6">
            <div className="rounded-xl bg-cong-tint border border-cong-border p-6 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-cong shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-semibold text-ink">
                  You are ready to create your Annual Nhevedzano
                </h3>
                <p className="mt-1 text-sm text-ink-muted leading-relaxed">
                  This combines the applicable National, Rangano Huru, Sungano and Congregation programmes into one clear annual schedule you can view, print, or save as a PDF.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('nhevedzano')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
              >
                <ListOrdered className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>GENERATE MY NHEVEDZANO</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
              >
                <span>Back to Home</span>
              </button>
            </div>
          </div>
        )}

        {/* Step Navigation Footer */}
        <div className="pt-5 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={activeStep === 1}
            onClick={() => goToStep(activeStep - 1)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-ink bg-surface border border-line-strong hover:bg-surface-subtle disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back</span>
          </button>

          {activeStep < 6 && (
            <button
              type="button"
              disabled={activeStep === 1 && !orgReady}
              onClick={() => goToStep(activeStep + 1)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-45 rounded-lg cursor-pointer"
            >
              <span>Next Step</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
