import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Sparkles, X } from 'lucide-react';
import {
  Congregation,
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  EventDraftInput,
  EventStatus,
  FLEXIBILITY_DESCRIPTIONS,
  FLEXIBILITY_LABELS,
  LEVEL_LABELS,
  League,
  LeagueUnit,
  OFFICIAL_LEAGUES,
  ProgrammeEvent,
  ProgrammeLevel,
  RanganoHuru,
  SCHEDULING_FLEXIBILITIES,
  SchedulingFlexibility,
  UserProfile,
} from '../types/programme';
import {
  canManageLevel,
  formatDateRange,
  getConflictsForDraft,
  validateEventDraft,
} from '../utils/programmeUtils';
import { findAlternativeDates } from '../utils/schedulingEngine';

interface EventFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  profile: UserProfile;
  initialLevel: ProgrammeLevel;
  existingEvent?: ProgrammeEvent | null;
  prefill?: Partial<EventDraftInput> | null;
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  leagues?: League[];
  leagueUnits?: LeagueUnit[];
  allEvents: ProgrammeEvent[];
  programmeYear: number;
  saving: boolean;
  onSave: (draft: EventDraftInput, existingEvent?: ProgrammeEvent | null) => void;
  onClose: () => void;
}

export function EventFormModal({
  open,
  mode,
  profile,
  initialLevel,
  existingEvent,
  prefill,
  ranganoHuru,
  congregations,
  leagues = [],
  leagueUnits = [],
  allEvents,
  programmeYear,
  saving,
  onSave,
  onClose,
}: EventFormModalProps) {
  const [level, setLevel] = useState<ProgrammeLevel>(initialLevel);
  const [rhId, setRhId] = useState('');
  const [congregationId, setCongregationId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [venue, setVenue] = useState('');
  const [organisingBody, setOrganisingBody] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [category, setCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [targetParticipants, setTargetParticipants] = useState('');
  const [preparationRequirements, setPreparationRequirements] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<EventStatus>('Proposed');
  const [flexibility, setFlexibility] = useState<SchedulingFlexibility>('preferred');
  const [parentEventId, setParentEventId] = useState('');
  const [isInherited, setIsInherited] = useState(false);
  const [leagueId, setLeagueId] = useState('');
  const [leagueUnitId, setLeagueUnitId] = useState('');
  const [error, setError] = useState('');

  const allowedLevels = useMemo<ProgrammeLevel[]>(() => {
    const list: ProgrammeLevel[] = [];
    if (canManageLevel(profile, 'national')) list.push('national');
    if (canManageLevel(profile, 'rh')) list.push('rh');
    if (canManageLevel(profile, 'congregation')) list.push('congregation');
    return list;
  }, [profile]);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (mode === 'edit' && existingEvent) {
      setLevel(existingEvent.level);
      setRhId(existingEvent.rhId);
      setCongregationId(existingEvent.congregationId);
      setTitle(existingEvent.title);
      setDescription(existingEvent.description);
      setStartDate(existingEvent.startDate);
      setEndDate(existingEvent.endDate);
      setStartTime(existingEvent.startTime);
      setEndTime(existingEvent.endTime);
      setVenue(existingEvent.venue);
      setOrganisingBody(existingEvent.organisingBody);
      setResponsiblePerson(existingEvent.responsiblePerson);
      setCategory(existingEvent.category || EVENT_CATEGORIES[0]);
      setTargetParticipants(existingEvent.targetParticipants);
      setPreparationRequirements(existingEvent.preparationRequirements);
      setNotes(existingEvent.notes);
      setStatus(existingEvent.status);
      setFlexibility(existingEvent.flexibility || 'preferred');
      setParentEventId(existingEvent.parentEventId);
      setIsInherited(existingEvent.isInherited);
      setLeagueId(existingEvent.leagueId || '');
      setLeagueUnitId(existingEvent.leagueUnitId || '');
    } else {
      const targetLevel = allowedLevels.includes(initialLevel)
        ? initialLevel
        : allowedLevels[0] || 'congregation';
      setLevel(targetLevel);
      const defaultRh =
        prefill?.rhId ||
        profile.rhId ||
        (ranganoHuru[0]?.id ?? '');
      const defaultCong =
        prefill?.congregationId ||
        profile.congregationId ||
        (congregations.find((c) => c.rhId === defaultRh)?.id ?? '');
      setRhId(targetLevel === 'national' ? '' : defaultRh);
      setCongregationId(targetLevel === 'congregation' ? defaultCong : '');
      setTitle(prefill?.title || '');
      setDescription(prefill?.description || '');
      setStartDate(prefill?.startDate || '');
      setEndDate(prefill?.endDate || prefill?.startDate || '');
      setStartTime(prefill?.startTime || '');
      setEndTime(prefill?.endTime || '');
      setVenue(prefill?.venue || '');
      setOrganisingBody(prefill?.organisingBody || '');
      setResponsiblePerson(prefill?.responsiblePerson || '');
      setCategory(prefill?.category || EVENT_CATEGORIES[0]);
      setTargetParticipants(prefill?.targetParticipants || '');
      setPreparationRequirements(prefill?.preparationRequirements || '');
      setNotes(prefill?.notes || '');
      setStatus(prefill?.status || 'Proposed');
      setFlexibility(prefill?.flexibility || (targetLevel === 'national' ? 'fixed' : 'preferred'));
      setParentEventId(prefill?.parentEventId || '');
      setIsInherited(Boolean(prefill?.isInherited));
      setLeagueId(prefill?.leagueId || '');
      setLeagueUnitId(prefill?.leagueUnitId || '');
    }
  }, [open, mode, existingEvent, initialLevel, prefill, profile, ranganoHuru, congregations, allowedLevels]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const filteredCongs = useMemo(
    () => congregations.filter((c) => c.rhId === rhId),
    [congregations, rhId]
  );

  const leagueOptions = useMemo(() => {
    const map = new Map(leagues.map((l) => [l.id, l.name]));
    return OFFICIAL_LEAGUES.map((def) => ({
      id: def.id,
      name: map.get(def.id) || def.name,
    }));
  }, [leagues]);

  const matchingLeagueUnits = useMemo(
    () =>
      leagueUnits.filter(
        (u) =>
          u.leagueId === leagueId &&
          u.status === 'active' &&
          (!rhId || u.rhId === rhId)
      ),
    [leagueUnits, leagueId, rhId]
  );

  const eligibleParents = useMemo(() => {
    if (level === 'national') return [];
    if (level === 'rh') {
      return allEvents.filter((e) => e.level === 'national' && e.status !== 'Cancelled');
    }
    return allEvents.filter(
      (e) =>
        e.status !== 'Cancelled' &&
        (e.level === 'national' || (e.level === 'rh' && (!rhId || e.rhId === rhId)))
    );
  }, [level, allEvents, rhId]);

  const liveConflicts = useMemo(
    () =>
      getConflictsForDraft(
        {
          id: existingEvent?.id,
          level,
          rhId: level === 'national' ? '' : rhId,
          congregationId: level === 'congregation' ? congregationId : '',
          startDate,
          endDate: endDate || startDate,
          parentEventId,
          status,
        },
        allEvents
      ),
    [existingEvent?.id, level, rhId, congregationId, startDate, endDate, parentEventId, status, allEvents]
  );

  const altSuggestions = useMemo(() => {
    if (!liveConflicts.length || !startDate) return [];
    return findAlternativeDates(
      {
        id: existingEvent?.id || '__draft__',
        title: title || 'Draft event',
        description: '',
        level,
        rhId: level === 'national' ? '' : rhId,
        congregationId: level === 'congregation' ? congregationId : '',
        organisingBody: '',
        responsiblePerson: '',
        category,
        targetParticipants: '',
        preparationRequirements: '',
        notes: '',
        venue,
        startDate,
        endDate: endDate || startDate,
        startTime,
        endTime,
        status,
        flexibility,
        parentEventId,
        parentEventLevel: '',
        parentEventTitle: '',
        isInherited,
        version: 1,
        createdByUid: '',
        updatedByUid: '',
      },
      allEvents,
      programmeYear,
      3
    );
  }, [liveConflicts.length, startDate, endDate, existingEvent?.id, title, level, rhId, congregationId, category, venue, startTime, endTime, status, flexibility, parentEventId, isInherited, allEvents, programmeYear]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const selectedParent = eligibleParents.find((p) => p.id === parentEventId);
    const draft: EventDraftInput = {
      title,
      description,
      level,
      rhId: level === 'national' ? '' : rhId,
      congregationId: level === 'congregation' ? congregationId : '',
      organisingBody,
      responsiblePerson,
      category,
      targetParticipants,
      preparationRequirements,
      notes,
      venue,
      startDate,
      endDate: endDate || startDate,
      startTime,
      endTime,
      status,
      flexibility,
      parentEventId: selectedParent ? selectedParent.id : '',
      parentEventLevel: selectedParent ? (selectedParent.level as 'national' | 'rh') : '',
      parentEventTitle: selectedParent ? selectedParent.title : '',
      isInherited,
      leagueId,
      leagueName: leagueOptions.find((l) => l.id === leagueId)?.name || '',
      leagueUnitId: leagueId ? leagueUnitId : '',
    };

    const validationError = validateEventDraft(draft);
    if (validationError) {
      setError(validationError);
      return;
    }

    onSave(draft, existingEvent);
  };

  const inputClass =
    'w-full px-3 py-2 text-sm text-ink bg-canvas/50 border border-line-strong rounded-lg placeholder:text-ink-subtle focus:outline-none focus:bg-surface focus:border-navy focus:ring-1 focus:ring-navy transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-muted mb-1';

  return (
    <div
      className="screen-only fixed inset-0 z-50 flex items-start justify-center p-4 bg-ink/45 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-form-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-3xl bg-surface border border-line rounded-xl shadow-2xl my-6">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-line">
          <div>
            <h2 id="event-form-title" className="font-serif text-2xl font-semibold text-ink">
              {mode === 'edit' ? `Edit ${LEVEL_LABELS[level]} event` : 'Create programme event'}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Complete the details below. Date conflicts are checked automatically without blocking authorized planning.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close form"
            className="p-1.5 text-ink-muted hover:text-ink rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          {/* Level & Organisational Scope */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ev-level" className={labelClass}>Organisational level</label>
              <select
                id="ev-level"
                value={level}
                disabled={mode === 'edit' || allowedLevels.length <= 1}
                onChange={(e) => {
                  const next = e.target.value as ProgrammeLevel;
                  setLevel(next);
                  if (next === 'national') {
                    setRhId('');
                    setCongregationId('');
                    setFlexibility('fixed');
                  } else if (next === 'rh') {
                    setRhId(profile.rhId || ranganoHuru[0]?.id || '');
                    setCongregationId('');
                    setFlexibility('preferred');
                  } else {
                    const targetRh = profile.rhId || ranganoHuru[0]?.id || '';
                    setRhId(targetRh);
                    setCongregationId(
                      profile.congregationId ||
                        congregations.find((c) => c.rhId === targetRh)?.id ||
                        ''
                    );
                    setFlexibility('flexible');
                  }
                }}
                className={`${inputClass} disabled:opacity-60`}
              >
                {allowedLevels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>

            {level !== 'national' && (
              <div>
                <label htmlFor="ev-rh" className={labelClass}>Rangano Huru</label>
                <select
                  id="ev-rh"
                  value={rhId}
                  disabled={mode === 'edit' || profile.role !== 'national_admin'}
                  onChange={(e) => {
                    const nextRh = e.target.value;
                    setRhId(nextRh);
                    setCongregationId(
                      congregations.find((c) => c.rhId === nextRh)?.id || ''
                    );
                  }}
                  className={`${inputClass} disabled:opacity-60`}
                >
                  <option value="">Select Rangano Huru</option>
                  {ranganoHuru.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {level === 'congregation' && (
              <div>
                <label htmlFor="ev-cong" className={labelClass}>Congregation</label>
                <select
                  id="ev-cong"
                  value={congregationId}
                  disabled={mode === 'edit' || profile.role === 'congregation_admin'}
                  onChange={(e) => setCongregationId(e.target.value)}
                  className={`${inputClass} disabled:opacity-60`}
                >
                  <option value="">Select congregation</option>
                  {filteredCongs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="ev-title" className={labelClass}>Event title *</label>
              <input
                id="ev-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter official programme event title"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-category" className={labelClass}>Event category</label>
              <select
                id="ev-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {EVENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Dates & Times */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="ev-start" className={labelClass}>Start date *</label>
              <input
                id="ev-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (!endDate || endDate < val) setEndDate(val);
                  if (error) setError('');
                }}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-end" className={labelClass}>End date</label>
              <input
                id="ev-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-stime" className={labelClass}>Start time</label>
              <input
                id="ev-stime"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-etime" className={labelClass}>End time</label>
              <input
                id="ev-etime"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Scheduling Flexibility & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ev-flex" className={labelClass}>
                Scheduling flexibility
              </label>
              <select
                id="ev-flex"
                value={flexibility}
                onChange={(e) => setFlexibility(e.target.value as SchedulingFlexibility)}
                className={inputClass}
              >
                {SCHEDULING_FLEXIBILITIES.map((f) => (
                  <option key={f} value={f}>
                    {FLEXIBILITY_LABELS[f]}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-ink-subtle">
                {FLEXIBILITY_DESCRIPTIONS[flexibility]}
              </p>
            </div>
            <div>
              <label htmlFor="ev-status" className={labelClass}>Event status</label>
              <select
                id="ev-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
                className={inputClass}
              >
                {EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Conflict Warnings & Smart Alternative Date Suggestions */}
          {liveConflicts.length > 0 && (
            <div className="rounded-xl bg-amber-tint border border-gold-border p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-warn">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs leading-relaxed">
                  <strong className="font-semibold">
                    {liveConflicts.length} scheduling{' '}
                    {liveConflicts.length === 1 ? 'conflict' : 'conflicts'} detected:
                  </strong>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {liveConflicts.slice(0, 3).map((c) => {
                      const other = c.eventA.id === (existingEvent?.id || '__draft__') ? c.eventB : c.eventA;
                      return (
                        <li key={c.id}>
                          Overlaps {LEVEL_LABELS[other.level]} event <strong>{other.title}</strong> ({formatDateRange(other.startDate, other.endDate)})
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              {altSuggestions.length > 0 && (
                <div className="pt-2.5 border-t border-gold-border/70">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-navy mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-gold-deep" aria-hidden="true" />
                    <span>Available conflict-free alternatives (click to apply):</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {altSuggestions.map((alt) => (
                      <button
                        key={alt.startDate}
                        type="button"
                        onClick={() => {
                          setStartDate(alt.startDate);
                          setEndDate(alt.endDate);
                        }}
                        className="px-2.5 py-1.5 text-left rounded-lg bg-surface border border-gold-border hover:border-navy text-[11px] transition-colors cursor-pointer"
                      >
                        <div className="font-mono font-semibold text-ink tabular-nums">
                          {formatDateRange(alt.startDate, alt.endDate)}
                        </div>
                        <div className="text-ink-muted">{alt.reason}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Venue & Responsibilities */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ev-venue" className={labelClass}>Venue</label>
              <input
                id="ev-venue"
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Sanctuary, hall, or centre"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-body" className={labelClass}>Organising body</label>
              <input
                id="ev-body"
                type="text"
                value={organisingBody}
                onChange={(e) => setOrganisingBody(e.target.value)}
                placeholder="Committee or guild"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-resp" className={labelClass}>Responsible person</label>
              <input
                id="ev-resp"
                type="text"
                value={responsiblePerson}
                onChange={(e) => setResponsiblePerson(e.target.value)}
                placeholder="Coordinator / leader name"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ev-participants" className={labelClass}>Target participants</label>
              <input
                id="ev-participants"
                type="text"
                value={targetParticipants}
                onChange={(e) => setTargetParticipants(e.target.value)}
                placeholder="e.g. All members, elders, youth"
                className={inputClass}
              />
            </div>
            {level !== 'national' && (
              <div>
                <label htmlFor="ev-parent" className={labelClass}>Parent or related upper-level event</label>
                <select
                  id="ev-parent"
                  value={parentEventId}
                  onChange={(e) => setParentEventId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">None (independent event)</option>
                  {eligibleParents.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{LEVEL_LABELS[p.level]}] {p.title} ({p.startDate})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Optional National League / Sungano Association */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ev-league" className={labelClass}>
                National league / organisation (optional)
              </label>
              <select
                id="ev-league"
                value={leagueId}
                onChange={(e) => {
                  setLeagueId(e.target.value);
                  setLeagueUnitId('');
                }}
                className={inputClass}
              >
                <option value="">General church programme</option>
                {leagueOptions.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            {leagueId && matchingLeagueUnits.length > 0 && (
              <div>
                <label htmlFor="ev-lunit" className={labelClass}>
                  Sungano / local unit (optional)
                </label>
                <select
                  id="ev-lunit"
                  value={leagueUnitId}
                  onChange={(e) => setLeagueUnitId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">All units in scope</option>
                  {matchingLeagueUnits.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="ev-desc" className={labelClass}>Description</label>
            <textarea
              id="ev-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose and overview of the event"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ev-prep" className={labelClass}>Preparation requirements</label>
              <textarea
                id="ev-prep"
                rows={2}
                value={preparationRequirements}
                onChange={(e) => setPreparationRequirements(e.target.value)}
                placeholder="Logistics, delegates, materials, registration"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ev-notes" className={labelClass}>Additional notes</label>
              <textarea
                id="ev-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Internal reminders or guidance"
                className={inputClass}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-crimson">
              {error}
            </p>
          )}

          <div className="pt-4 border-t border-line flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : mode === 'edit'
                  ? 'Save changes'
                  : 'Create event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
