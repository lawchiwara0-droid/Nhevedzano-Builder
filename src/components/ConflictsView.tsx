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
  national_rh: 'Same date as a National activity',
  rh_congregation: 'Same date as a Rangano Huru activity',
  national_congregation: 'Same date as a National activity',
  same_org: 'Two activities in your group on the same date',
};

const SIMPLE_FLEX_LABEL: Record<string, string> = {
  fixed: 'Fixed date (hard to move)',
  preferred: 'Preferred date (can discuss)',
  flexible: 'Flexible date (easy to move)',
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
      <header className="pb-5 border-b border-line space-y-3">
        <p className="text-xs font-semibold text-gold-deep uppercase tracking-[0.08em]">
          Checking Your Dates
        </p>
        <h1 className="font-serif text-3xl font-semibold text-ink tracking-tight">
          Possible Date Clashes
        </h1>
        <p className="text-sm sm:text-base text-ink-muted max-w-3xl leading-relaxed">
          For example: <em>&ldquo;Your congregation has scheduled an event on a date already reserved for a Rangano Huru activity.&rdquo;</em> Nothing is ever moved automatically — you always decide what happens.
        </p>
        <div className="rounded-lg bg-navy-tint/60 border border-line-strong px-4 py-3 text-sm text-ink max-w-3xl leading-relaxed">
          <strong>Good to know:</strong> Two events on the same date are <strong>not necessarily a problem</strong> if they involve different participants or groups. Keep your original date whenever both activities can run side by side.
        </div>
      </header>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Total shared dates</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-ink tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Needs your decision</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-amber-warn tabular-nums">
            {counts.unresolved}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Moved to new date</div>
          <div className="mt-1 font-serif text-3xl font-semibold text-cong tabular-nums">
            {counts.approved}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Kept original date</div>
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
              { key: 'unresolved', label: `Needs decision (${counts.unresolved})` },
              { key: 'resolved', label: `Decided (${counts.approved + counts.rejected})` },
              { key: 'all', label: `All (${counts.total})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
          aria-label="Filter clash type"
          className="px-3 py-2 text-xs sm:text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
        >
          <option value="all">All shared dates</option>
          <option value="national_rh">National &amp; Rangano Huru</option>
          <option value="rh_congregation">Rangano Huru &amp; Congregation</option>
          <option value="national_congregation">National &amp; Congregation</option>
          <option value="same_org">Same church group</option>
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
                            ? 'Moved to new date'
                            : 'Kept original date'}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-tint text-amber-warn border border-gold-border">
                        Needs your decision
                      </span>
                    )}
                  </div>
                </div>

                {/* Conflicting Events Side-by-Side */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg bg-canvas/70 border border-line">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(affectedEvent.level)}`}
                      >
                        Your activity · {LEVEL_LABELS[affectedEvent.level]}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded ${flexibilityBadgeClasses(affectedEvent.flexibility)}`}
                      >
                        {isFixed && <Lock className="w-3 h-3" aria-hidden="true" />}
                        <span>{SIMPLE_FLEX_LABEL[affectedEvent.flexibility || 'preferred'] || FLEXIBILITY_LABELS[affectedEvent.flexibility || 'preferred']}</span>
                      </span>
                    </div>
                    <div className="mt-2 text-sm sm:text-base font-semibold text-ink">
                      {affectedEvent.title}
                    </div>
                    <div className="mt-1 text-xs font-mono text-ink-muted tabular-nums">
                      Current date: {formatDateRange(affectedEvent.startDate, affectedEvent.endDate)} · {conflict.durationDays} {conflict.durationDays === 1 ? 'day' : 'days'}
                    </div>
                    {isFixed && (
                      <p className="mt-2 text-xs text-crimson font-medium">
                        This activity is marked as Fixed. We will ask you to confirm again before moving it.
                      </p>
                    )}
                  </div>

                  <div className="p-4 rounded-lg bg-canvas/70 border border-line">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(blockingEvent.level)}`}
                      >
                        Already reserved · {LEVEL_LABELS[blockingEvent.level]}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded ${flexibilityBadgeClasses(blockingEvent.flexibility)}`}
                      >
                        {SIMPLE_FLEX_LABEL[blockingEvent.flexibility || 'fixed'] || FLEXIBILITY_LABELS[blockingEvent.flexibility || 'fixed']}
                      </span>
                    </div>
                    <div className="mt-2 text-sm sm:text-base font-semibold text-ink">
                      {blockingEvent.title}
                    </div>
                    <div className="mt-1 text-xs font-mono text-ink-muted tabular-nums">
                      Reserved date: {formatDateRange(blockingEvent.startDate, blockingEvent.endDate)}
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">
                      {conflict.message}
                    </p>
                  </div>
                </div>

                {/* Ranked Suggestions & Resolution Controls */}
                {resolution ? (
                  <div className="p-3.5 rounded-lg bg-surface-subtle text-xs text-ink-muted flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <strong className="text-ink">Note saved:</strong> {resolution.note}
                    </div>
                    <div className="font-mono shrink-0">
                      {resolution.resolvedByName} · {formatTimestamp(resolution.createdAt)}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-navy">
                      <Sparkles className="w-4 h-4 text-gold-deep" aria-hidden="true" />
                      <span>Suggested free dates (no clashes with other church events)</span>
                    </div>

                    {suggestions.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {suggestions.map((alt, idx) => (
                          <div
                            key={alt.startDate}
                            className="p-3.5 rounded-lg border border-line hover:border-navy/40 bg-surface flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-gold-deep">
                                  Option {idx + 1}
                                </span>
                                <span className="font-mono text-xs sm:text-sm font-semibold text-ink tabular-nums">
                                  {formatDateRange(alt.startDate, alt.endDate)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs text-ink-muted">
                                {alt.reason}
                              </div>
                            </div>

                            {canDecide && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApproveClick(conflict, alt)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isFixed ? 'Confirm move' : 'Move to this date'}</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs sm:text-sm text-ink-muted">
                        We could not find an open {conflict.durationDays}-day date nearby. You can keep the original date or open the activity to pick another date manually.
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
                          placeholder="Optional short note (for example: Different groups are attending)"
                          className="flex-1 px-3 py-2.5 text-xs sm:text-sm text-ink bg-canvas/60 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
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
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Keep my original date</span>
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
              ? 'No date clashes found'
              : 'No shared dates match this filter'}
          </h3>
          <p className="mt-1.5 text-sm text-ink-muted max-w-md mx-auto">
            {conflicts.length === 0
              ? 'All current National, Rangano Huru, and Congregation activities are on clear dates.'
              : 'Switch the filter above to view other decided or pending dates.'}
          </p>
        </div>
      )}

      <ConfirmDialog
        open={pendingFixedConfirm !== null}
        title="Move this fixed-date activity?"
        description={
          pendingFixedConfirm
            ? `"${pendingFixedConfirm.conflict.affectedEvent.title}" is marked as a fixed date. Are you sure you want to move it from ${formatDateRange(
                pendingFixedConfirm.conflict.affectedEvent.startDate,
                pendingFixedConfirm.conflict.affectedEvent.endDate
              )} to ${formatDateRange(
                pendingFixedConfirm.suggestion.startDate,
                pendingFixedConfirm.suggestion.endDate
              )}?`
            : ''
        }
        confirmLabel="Yes, move activity"
        destructive
        onConfirm={() => {
          if (!pendingFixedConfirm) return;
          const { conflict, suggestion } = pendingFixedConfirm;
          setPendingFixedConfirm(null);
          void onApproveReschedule(conflict, suggestion, notesByKey[conflict.id] || 'Confirmed move of fixed-date activity.');
        }}
        onCancel={() => setPendingFixedConfirm(null)}
      />
    </div>
  );
}
