import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Lock,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  AlternativeDateSuggestion,
  Congregation,
  EnrichedConflict,
  FLEXIBILITY_LABELS,
  LEVEL_LABELS,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import {
  canManageLevel,
  flexibilityBadgeClasses,
  formatDateRange,
  formatTimestamp,
  levelBadgeClasses,
} from '../utils/programmeUtils';
import { ConfirmDialog } from './ConfirmDialog';

interface ConflictsViewProps {
  profile: UserProfile;
  conflicts: EnrichedConflict[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  busyKey: string | null;
  onApproveReschedule: (
    conflict: EnrichedConflict,
    suggestion: AlternativeDateSuggestion,
    note: string
  ) => Promise<void>;
  onRejectSuggestion: (conflict: EnrichedConflict, note: string) => Promise<void>;
}

const KIND_LABELS: Record<EnrichedConflict['kind'], string> = {
  national_rh: 'National vs Rangano Huru date claim',
  rh_congregation: 'Rangano Huru vs Congregation date claim',
  national_congregation: 'National vs Congregation date claim',
  same_org: 'Overlapping events within same organisation',
};

export function ConflictsView({
  profile,
  conflicts,
  ranganoHuru,
  congregations,
  busyKey,
  onApproveReschedule,
  onRejectSuggestion,
}: ConflictsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'unresolved' | 'resolved' | 'all'>('unresolved');
  const [kindFilter, setKindFilter] = useState<'all' | EnrichedConflict['kind']>('all');
  const [notesByKey, setNotesByKey] = useState<Record<string, string>>({});
  const [pendingFixedConfirm, setPendingFixedConfirm] = useState<{
    conflict: EnrichedConflict;
    suggestion: AlternativeDateSuggestion;
  } | null>(null);

  const rhMap = useMemo(() => new Map(ranganoHuru.map((r) => [r.id, r.name])), [ranganoHuru]);
  const congMap = useMemo(() => new Map(congregations.map((c) => [c.id, c.name])), [congregations]);

  const counts = useMemo(() => {
    const unresolved = conflicts.filter((c) => !c.resolution).length;
    const approved = conflicts.filter((c) => c.resolution?.status === 'approved').length;
    const rejected = conflicts.filter((c) => c.resolution?.status === 'rejected').length;
    return { total: conflicts.length, unresolved, approved, rejected };
  }, [conflicts]);

  const filtered = useMemo(() => {
    return conflicts.filter((c) => {
      if (statusFilter === 'unresolved' && c.resolution) return false;
      if (statusFilter === 'resolved' && !c.resolution) return false;
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false;
      return true;
    });
  }, [conflicts, statusFilter, kindFilter]);

  const handleApproveClick = (
    conflict: EnrichedConflict,
    suggestion: AlternativeDateSuggestion
  ) => {
    if (conflict.affectedEvent.flexibility === 'fixed') {
      setPendingFixedConfirm({ conflict, suggestion });
      return;
    }
    void onApproveReschedule(conflict, suggestion, notesByKey[conflict.id] || '');
  };

  return (
    <div className="space-y-6">
      <header className="pb-5 border-b border-line">
        <p className="text-xs font-medium text-gold-deep uppercase tracking-[0.12em]">
          Intelligent Programme Scheduling
        </p>
        <h1 className="mt-1.5 font-serif text-3xl font-semibold text-ink tracking-tight">
          Conflict & Scheduling Dashboard
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted max-w-3xl">
          Dynamically re-evaluates lower-level programmes whenever National or Rangano Huru
          dates are claimed or changed. Alternative dates are ranked by weekday rhythm,
          duration, and buffer clearance. Events are never relocated without administrator approval.
        </p>
      </header>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Active conflicts</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-ink tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Pending review</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-amber-warn tabular-nums">
            {counts.unresolved}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Approved moves</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-cong tabular-nums">
            {counts.approved}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Retained / rejected</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-ink-muted tabular-nums">
            {counts.rejected}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg">
          {(
            [
              { key: 'unresolved', label: `Pending (${counts.unresolved})` },
              { key: 'resolved', label: `Resolved (${counts.approved + counts.rejected})` },
              { key: 'all', label: `All (${counts.total})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
          aria-label="Filter conflict type"
          className="px-3 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
        >
          <option value="all">All conflict types</option>
          <option value="national_rh">National vs Rangano Huru</option>
          <option value="rh_congregation">Rangano Huru vs Congregation</option>
          <option value="national_congregation">National vs Congregation</option>
          <option value="same_org">Same-organisation overlap</option>
        </select>
      </div>

      {/* Conflict List */}
      {filtered.length > 0 ? (
        <div className="space-y-4">
          {filtered.map((conflict) => {
            const { affectedEvent, blockingEvent, suggestions, resolution } = conflict;
            const affectedScopeName =
              affectedEvent.level === 'congregation'
                ? congMap.get(affectedEvent.congregationId) || 'Local Congregation'
                : affectedEvent.level === 'rh'
                  ? rhMap.get(affectedEvent.rhId) || 'Rangano Huru'
                  : 'RCI National';
            const canDecide = canManageLevel(
              profile,
              affectedEvent.level,
              affectedEvent.rhId,
              affectedEvent.congregationId
            );
            const isFixed = affectedEvent.flexibility === 'fixed';
            const isBusy = busyKey === conflict.id;

            return (
              <article
                key={conflict.id}
                className="bg-surface border border-line rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 pb-4 border-b border-line">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded ${
                          conflict.severity === 'high'
                            ? 'bg-crimson-tint text-crimson border border-red-200'
                            : 'bg-amber-tint text-amber-warn border border-gold-border'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        <span>{KIND_LABELS[conflict.kind]}</span>
                      </span>
                      <span className="text-xs text-ink-muted">
                        Affected: <strong className="text-ink">{affectedScopeName}</strong>
                      </span>
                    </div>
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {affectedEvent.title}
                    </h3>
                  </div>

                  <div className="shrink-0">
                    {resolution ? (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg ${
                          resolution.status === 'approved'
                            ? 'bg-cong-tint text-cong'
                            : 'bg-surface-subtle text-ink-muted'
                        }`}
                      >
                        {resolution.status === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {resolution.status === 'approved'
                            ? 'Reschedule approved'
                            : 'Kept original date'}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-tint text-amber-warn border border-gold-border">
                        Awaiting approval
                      </span>
                    )}
                  </div>
                </div>

                {/* Conflicting Events Side-by-Side */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg bg-canvas/70 border border-line">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(affectedEvent.level)}`}
                      >
                        {LEVEL_LABELS[affectedEvent.level]} · Affected
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded ${flexibilityBadgeClasses(affectedEvent.flexibility)}`}
                      >
                        {isFixed && <Lock className="w-3 h-3" aria-hidden="true" />}
                        <span>{FLEXIBILITY_LABELS[affectedEvent.flexibility || 'preferred']}</span>
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-ink">
                      {affectedEvent.title}
                    </div>
                    <div className="mt-1 text-xs font-mono text-ink-muted tabular-nums">
                      Original date: {formatDateRange(affectedEvent.startDate, affectedEvent.endDate)} · {conflict.durationDays} {conflict.durationDays === 1 ? 'day' : 'days'}
                    </div>
                    {isFixed && (
                      <p className="mt-2 text-[11px] text-crimson font-medium">
                        Marked Fixed — cannot be rescheduled without explicit authorisation.
                      </p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg bg-canvas/70 border border-line">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(blockingEvent.level)}`}
                      >
                        {LEVEL_LABELS[blockingEvent.level]} · Claiming date
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded ${flexibilityBadgeClasses(blockingEvent.flexibility)}`}
                      >
                        {FLEXIBILITY_LABELS[blockingEvent.flexibility || 'fixed']}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-ink">
                      {blockingEvent.title}
                    </div>
                    <div className="mt-1 text-xs font-mono text-ink-muted tabular-nums">
                      Claimed date: {formatDateRange(blockingEvent.startDate, blockingEvent.endDate)}
                    </div>
                    <p className="mt-2 text-[11px] text-ink-muted">
                      Reason: {conflict.message}
                    </p>
                  </div>
                </div>

                {/* Ranked Suggestions & Resolution Controls */}
                {resolution ? (
                  <div className="p-3.5 rounded-lg bg-surface-subtle text-xs text-ink-muted flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <strong className="text-ink">Decision note:</strong> {resolution.note}
                    </div>
                    <div className="font-mono shrink-0">
                      {resolution.resolvedByName} · {formatTimestamp(resolution.createdAt)}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                      <Sparkles className="w-3.5 h-3.5 text-gold-deep" aria-hidden="true" />
                      <span>Ranked alternative dates (conflict-free across National, R/H & congregation)</span>
                    </div>

                    {suggestions.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {suggestions.map((alt, idx) => (
                          <div
                            key={alt.startDate}
                            className="p-3 rounded-lg border border-line hover:border-navy/40 bg-surface flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-gold-deep">
                                  #{idx + 1}
                                </span>
                                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                                  {formatDateRange(alt.startDate, alt.endDate)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-ink-muted">
                                {alt.reason}
                              </div>
                            </div>

                            {canDecide && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApproveClick(conflict, alt)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isFixed ? 'Authorise' : 'Approve'}</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-ink-muted">
                        No completely open window found within ±84 days preserving the full {conflict.durationDays}-day duration. Consider editing the event manually or adjusting duration.
                      </p>
                    )}

                    {canDecide && (
                      <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={notesByKey[conflict.id] || ''}
                          onChange={(e) =>
                            setNotesByKey((prev) => ({
                              ...prev,
                              [conflict.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional decision note (included in programme change history)"
                          className="flex-1 px-3 py-2 text-xs text-ink bg-canvas/60 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void onRejectSuggestion(
                              conflict,
                              notesByKey[conflict.id] || ''
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reject & keep original date</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-surface border border-line rounded-xl px-6 py-14 text-center">
          <CheckCircle2 className="w-8 h-8 text-cong mx-auto" aria-hidden="true" />
          <h3 className="mt-3 font-serif text-xl font-semibold text-ink">
            {conflicts.length === 0
              ? 'No scheduling conflicts detected'
              : 'No conflicts match this filter'}
          </h3>
          <p className="mt-1.5 text-sm text-ink-muted max-w-md mx-auto">
            {conflicts.length === 0
              ? 'All active National, Rangano Huru, and Congregational events are currently free of overlapping dates.'
              : 'Switch the status or type filter to review other conflicts.'}
          </p>
        </div>
      )}

      <ConfirmDialog
        open={pendingFixedConfirm !== null}
        title="Authorise rescheduling a Fixed event?"
        description={
          pendingFixedConfirm
            ? `"${pendingFixedConfirm.conflict.affectedEvent.title}" is marked as Fixed and normally cannot be rescheduled without explicit authorisation. Do you authorise moving it from ${formatDateRange(
                pendingFixedConfirm.conflict.affectedEvent.startDate,
                pendingFixedConfirm.conflict.affectedEvent.endDate
              )} to ${formatDateRange(
                pendingFixedConfirm.suggestion.startDate,
                pendingFixedConfirm.suggestion.endDate
              )}?`
            : ''
        }
        confirmLabel="Authorise & reschedule"
        destructive
        onConfirm={() => {
          if (!pendingFixedConfirm) return;
          const { conflict, suggestion } = pendingFixedConfirm;
          setPendingFixedConfirm(null);
          void onApproveReschedule(conflict, suggestion, notesByKey[conflict.id] || 'Explicitly authorised fixed-event reschedule.');
        }}
        onCancel={() => setPendingFixedConfirm(null)}
      />
    </div>
  );
}
