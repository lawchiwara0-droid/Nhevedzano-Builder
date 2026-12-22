import { useEffect } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Download,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  Congregation,
  ConflictItem,
  EVENT_SOURCE_LABELS,
  FLEXIBILITY_LABELS,
  LEVEL_LABELS,
  ProgrammeEvent,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import {
  canManageLevel,
  exportEventsToIcs,
  flexibilityBadgeClasses,
  formatDateRange,
  formatTimestamp,
  levelBadgeClasses,
  statusTextColor,
} from '../utils/programmeUtils';

interface EventDetailModalProps {
  event: ProgrammeEvent | null;
  profile: UserProfile;
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  conflicts: ConflictItem[];
  onClose: () => void;
  onEdit: (event: ProgrammeEvent) => void;
  onCancelEvent: (event: ProgrammeEvent) => void;
  onDeleteEvent: (event: ProgrammeEvent) => void;
  onIncorporate?: (event: ProgrammeEvent) => void;
}

export function EventDetailModal({
  event,
  profile,
  ranganoHuru,
  congregations,
  conflicts,
  onClose,
  onEdit,
  onCancelEvent,
  onDeleteEvent,
  onIncorporate,
}: EventDetailModalProps) {
  useEffect(() => {
    if (!event) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [event, onClose]);

  if (!event) return null;

  const canEditThis =
    canManageLevel(profile, event.level, event.rhId, event.congregationId) &&
    (profile.role === 'national_admin' ||
      !['Completed', 'Cancelled'].includes(event.status));

  const canDeleteThis =
    canManageLevel(profile, event.level, event.rhId, event.congregationId) &&
    (profile.role === 'national_admin' ||
      !['Published', 'Completed'].includes(event.status));

  const canIncorporate =
    onIncorporate &&
    event.status !== 'Cancelled' &&
    ((profile.role === 'rh_admin' && event.level === 'national') ||
      (profile.role === 'congregation_admin' &&
        (event.level === 'national' || event.level === 'rh')));

  const rhName = ranganoHuru.find((r) => r.id === event.rhId)?.name;
  const congName = congregations.find((c) => c.id === event.congregationId)?.name;

  const relatedConflicts = conflicts.filter(
    (c) => c.eventA.id === event.id || c.eventB.id === event.id
  );

  return (
    <div
      className="screen-only fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-2xl bg-surface border border-line rounded-xl shadow-2xl my-auto">
        <div className="px-6 py-5 border-b border-line flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(event.level)}`}
              >
                {LEVEL_LABELS[event.level]}
              </span>
              <span className={`text-xs font-semibold ${statusTextColor(event.status)}`}>
                {event.status}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-medium rounded ${flexibilityBadgeClasses(event.flexibility)}`}
              >
                {FLEXIBILITY_LABELS[event.flexibility || 'preferred']}
              </span>
              {event.isInherited && (
                <span className="text-xs text-ink-muted">· Incorporated</span>
              )}
            </div>
            <h2
              id="event-detail-title"
              className="mt-2 font-serif text-2xl font-semibold text-ink"
            >
              {event.title}
            </h2>
            <p className="mt-1 text-xs text-ink-muted font-mono tabular-nums">
              {formatDateRange(event.startDate, event.endDate)}
              {(event.startTime || event.endTime) &&
                ` · ${event.startTime || ''}${event.endTime ? `–${event.endTime}` : ''}`}
              {` · v${event.version || 1}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event details"
            className="p-1.5 text-ink-muted hover:text-ink rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[68vh] overflow-y-auto">
          {relatedConflicts.length > 0 && (
            <div className="p-3.5 rounded-lg bg-amber-tint border border-gold-border text-xs text-amber-warn space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Scheduling conflict warnings</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {relatedConflicts.map((c) => (
                  <li key={c.id}>{c.message}</li>
                ))}
              </ul>
            </div>
          )}

          {event.description && (
            <div>
              <div className="text-xs font-medium text-ink-muted mb-1">Description</div>
              <p className="text-sm text-ink leading-relaxed">{event.description}</p>
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm border-t border-line pt-4">
            {rhName && (
              <div>
                <dt className="text-xs text-ink-muted">Rangano Huru</dt>
                <dd className="font-medium text-ink mt-0.5">{rhName}</dd>
              </div>
            )}
            {congName && (
              <div>
                <dt className="text-xs text-ink-muted">Congregation</dt>
                <dd className="font-medium text-ink mt-0.5">{congName}</dd>
              </div>
            )}
            {event.leagueName && (
              <div>
                <dt className="text-xs text-ink-muted">League / organisation</dt>
                <dd className="font-medium text-navy mt-0.5">{event.leagueName}</dd>
              </div>
            )}
            {event.sourceType && event.sourceType !== 'manual' && (
              <div>
                <dt className="text-xs text-ink-muted">Source classification</dt>
                <dd className="font-medium text-ink mt-0.5">
                  {EVENT_SOURCE_LABELS[event.sourceType]}
                  {event.sourceLabel ? ` · ${event.sourceLabel}` : ''}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-ink-muted">Venue</dt>
              <dd className="text-ink mt-0.5">{event.venue || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Category</dt>
              <dd className="text-ink mt-0.5">{event.category || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Organising body</dt>
              <dd className="text-ink mt-0.5">{event.organisingBody || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Responsible person</dt>
              <dd className="text-ink mt-0.5">{event.responsiblePerson || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Target participants</dt>
              <dd className="text-ink mt-0.5">{event.targetParticipants || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Last updated</dt>
              <dd className="text-ink mt-0.5 text-xs font-mono">
                {formatTimestamp(event.updatedAt)}
              </dd>
            </div>
          </dl>

          {event.parentEventTitle && (
            <div className="pt-3 border-t border-line text-xs text-ink-muted">
              Linked to upper-level event:{' '}
              <span className="font-semibold text-navy">{event.parentEventTitle}</span>
            </div>
          )}

          {event.preparationRequirements && (
            <div className="pt-3 border-t border-line">
              <div className="text-xs font-medium text-ink-muted mb-1">
                Preparation requirements
              </div>
              <p className="text-sm text-ink leading-relaxed">
                {event.preparationRequirements}
              </p>
            </div>
          )}

          {event.notes && (
            <div className="pt-3 border-t border-line">
              <div className="text-xs font-medium text-ink-muted mb-1">Additional notes</div>
              <p className="text-sm text-ink leading-relaxed">{event.notes}</p>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-2 bg-canvas/40 rounded-b-xl">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportEventsToIcs(
                  [event],
                  event.title,
                  `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export .ics</span>
            </button>
            {canIncorporate && (
              <button
                type="button"
                onClick={() => onIncorporate(event)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gold-deep bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Incorporate into my programme</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditThis && (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(event)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
                {event.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => onCancelEvent(event)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-warn bg-amber-tint border border-gold-border hover:bg-amber-100 rounded-lg cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancel event</span>
                  </button>
                )}
              </>
            )}
            {canDeleteThis && (
              <button
                type="button"
                onClick={() => onDeleteEvent(event)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-crimson bg-surface border border-red-200 hover:bg-crimson-tint rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
