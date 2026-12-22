import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  History,
  Lock,
  Plus,
  Search,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {
  Congregation,
  ConflictItem,
  EVENT_STATUSES,
  FLEXIBILITY_LABELS,
  LEVEL_LABELS,
  ProgrammeEvent,
  ProgrammeLevel,
  ProgrammeVersion,
  ProgrammeVersionItem,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import {
  canManageLevel,
  flexibilityBadgeClasses,
  formatDateRange,
  formatTimestamp,
  levelBadgeClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';
import { listVersionItems } from '../services/programmeService';

interface LevelProgrammeViewProps {
  level: ProgrammeLevel;
  profile: UserProfile;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  conflicts: ConflictItem[];
  versions: ProgrammeVersion[];
  currentVersionNumber: number;
  publishing: boolean;
  onCreateEvent: (level: ProgrammeLevel, rhId?: string, congId?: string) => void;
  onSelectEvent: (event: ProgrammeEvent) => void;
  onIncorporateEvent: (upperEvent: ProgrammeEvent, targetLevel: ProgrammeLevel) => void;
  onPublishProgramme: (
    level: ProgrammeLevel,
    rhId: string,
    congregationId: string,
    scopeName: string,
    summary: string
  ) => Promise<void>;
  onShareLink: (url: string) => void;
}

export function LevelProgrammeView({
  level,
  profile,
  events,
  ranganoHuru,
  congregations,
  conflicts,
  versions,
  currentVersionNumber,
  publishing,
  onCreateEvent,
  onSelectEvent,
  onIncorporateEvent,
  onPublishProgramme,
  onShareLink,
}: LevelProgrammeViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [flexFilter, setFlexFilter] = useState('all');
  const [selectedRhId, setSelectedRhId] = useState<string>(profile.rhId || '');
  const [selectedCongId, setSelectedCongId] = useState<string>(profile.congregationId || '');
  const [publishSummary, setPublishSummary] = useState('');
  const [showPublishBar, setShowPublishBar] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [activeVersion, setActiveVersion] = useState<ProgrammeVersion | null>(null);
  const [activeVersionItems, setActiveVersionItems] = useState<ProgrammeVersionItem[]>([]);
  const [loadingVersionItems, setLoadingVersionItems] = useState(false);

  const canWrite = canManageLevel(profile, level, selectedRhId, selectedCongId);
  const conflictEventIds = useMemo(() => {
    const s = new Set<string>();
    conflicts.forEach((c) => {
      s.add(c.eventA.id);
      s.add(c.eventB.id);
    });
    return s;
  }, [conflicts]);

  const scopedEvents = useMemo(() => {
    return sortEvents(
      events.filter((e) => {
        if (e.level !== level) return false;
        if (level === 'rh' && selectedRhId && e.rhId !== selectedRhId) return false;
        if (level === 'congregation') {
          if (selectedRhId && e.rhId !== selectedRhId) return false;
          if (selectedCongId && e.congregationId !== selectedCongId) return false;
        }
        return true;
      })
    );
  }, [events, level, selectedRhId, selectedCongId]);

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedEvents.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (flexFilter !== 'all' && (e.flexibility || 'preferred') !== flexFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.venue.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.responsiblePerson.toLowerCase().includes(q)
      );
    });
  }, [scopedEvents, query, statusFilter, flexFilter]);

  // Programme inheritance pool: published upper-level events NOT yet adopted in this scope
  const inheritableEvents = useMemo(() => {
    if (level === 'national' || !canWrite) return [];
    const adoptedParentIds = new Set(
      scopedEvents.map((e) => e.parentEventId).filter(Boolean)
    );
    return sortEvents(
      events.filter((e) => {
        if (e.status === 'Cancelled' || adoptedParentIds.has(e.id)) return false;
        if (level === 'rh') {
          return e.level === 'national' && e.status === 'Published';
        }
        return (
          e.status === 'Published' &&
          (e.level === 'national' ||
            (e.level === 'rh' && (!selectedRhId || e.rhId === selectedRhId)))
        );
      })
    );
  }, [events, level, canWrite, scopedEvents, selectedRhId]);

  const scopedVersions = useMemo(() => {
    return versions.filter((v) => {
      if (v.level !== level) return false;
      if (level === 'rh' && selectedRhId && v.rhId !== selectedRhId) return false;
      if (level === 'congregation' && selectedCongId && v.congregationId !== selectedCongId) {
        return false;
      }
      return true;
    });
  }, [versions, level, selectedRhId, selectedCongId]);

  const scopeName = useMemo(() => {
    if (level === 'national') return 'RCI National Master Programme';
    if (level === 'rh') {
      return ranganoHuru.find((r) => r.id === selectedRhId)?.name || 'Rangano Huru';
    }
    return (
      congregations.find((c) => c.id === selectedCongId)?.name || 'Local Congregation'
    );
  }, [level, selectedRhId, selectedCongId, ranganoHuru, congregations]);

  const handleOpenVersion = async (ver: ProgrammeVersion) => {
    setActiveVersion(ver);
    setLoadingVersionItems(true);
    try {
      const items = await listVersionItems(ver.id);
      setActiveVersionItems(items);
    } finally {
      setLoadingVersionItems(false);
    }
  };

  const handlePublish = async () => {
    await onPublishProgramme(
      level,
      level === 'national' ? '' : selectedRhId,
      level === 'congregation' ? selectedCongId : '',
      scopeName,
      publishSummary
    );
    setPublishSummary('');
    setShowPublishBar(false);
  };

  const canPublishNow =
    canWrite &&
    scopedEvents.length > 0 &&
    (level === 'national' || (level === 'rh' && Boolean(selectedRhId)) || (level === 'congregation' && Boolean(selectedCongId)));

  const shareUrl = `${window.location.origin}${window.location.pathname}?view=${level}`;

  return (
    <div className="space-y-6">
      <header className="pb-5 border-b border-line flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2 py-0.5 text-[11px] font-semibold rounded ${levelBadgeClasses(level)}`}>
              {LEVEL_LABELS[level]}
            </span>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              v{currentVersionNumber} · {scopedEvents.length} events
            </span>
            {!canWrite && (
              <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Read-only for your role
              </span>
            )}
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-ink tracking-tight">
            {level === 'national'
              ? 'National Master Programme'
              : level === 'rh'
                ? 'Rangano Huru Programme'
                : 'Congregation Annual Programme'}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            {level === 'national'
              ? 'Official 2027 national reference framework. Lower organisational levels cannot alter or overwrite these dates.'
              : level === 'rh'
                ? 'Regional annual programme incorporating national dates and distributed to member congregations.'
                : 'Local annual programme planned in accordance with the published Rangano Huru programme.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onShareLink(shareUrl)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Share link</span>
          </button>
          <button
            type="button"
            onClick={() => setShowVersions((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
          >
            <History className="w-4 h-4" aria-hidden="true" />
            <span>Saved copies ({scopedVersions.length})</span>
          </button>
          {canPublishNow && (
            <button
              type="button"
              onClick={() => setShowPublishBar((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Submit &amp; Share</span>
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => onCreateEvent(level, selectedRhId, selectedCongId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Activity</span>
            </button>
          )}
        </div>
      </header>

      {/* Scope Selectors for RH & Congregation */}
      {(level === 'rh' || level === 'congregation') && (
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="scope-rh" className="block text-[11px] font-medium text-ink-muted mb-1">
              Rangano Huru
            </label>
            <select
              id="scope-rh"
              value={selectedRhId}
              disabled={profile.role === 'rh_admin' || profile.role === 'congregation_admin'}
              onChange={(e) => {
                setSelectedRhId(e.target.value);
                setSelectedCongId('');
              }}
              className="px-3 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg disabled:opacity-70"
            >
              <option value="">All Rangano Huru units</option>
              {ranganoHuru.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          {level === 'congregation' && (
            <div>
              <label htmlFor="scope-cong" className="block text-[11px] font-medium text-ink-muted mb-1">
                Congregation
              </label>
              <select
                id="scope-cong"
                value={selectedCongId}
                disabled={profile.role === 'congregation_admin'}
                onChange={(e) => setSelectedCongId(e.target.value)}
                className="px-3 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg disabled:opacity-70"
              >
                <option value="">All congregations</option>
                {congregations
                  .filter((c) => !selectedRhId || c.rhId === selectedRhId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Publish Version Bar */}
      {showPublishBar && canPublishNow && (
        <div className="bg-gold-tint border border-gold-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label htmlFor="pub-summary" className="block text-xs font-semibold text-navy mb-1">
              Publication summary for {scopeName} (creates immutable version snapshot & notifies lower levels)
            </label>
            <input
              id="pub-summary"
              type="text"
              value={publishSummary}
              onChange={(e) => setPublishSummary(e.target.value)}
              placeholder="e.g. Approved 2027 annual dates released for planning"
              className="w-full px-3 py-2 text-sm text-ink bg-surface border border-gold-border rounded-lg focus:outline-none focus:border-navy"
            />
          </div>
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublish()}
            className="px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {publishing ? 'Publishing...' : 'Confirm & publish'}
          </button>
        </div>
      )}

      {/* Version History Drawer */}
      {showVersions && (
        <section className="bg-surface border border-line rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-semibold text-ink">
              Historical programme versions
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowVersions(false);
                setActiveVersion(null);
              }}
              className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              aria-label="Close version history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {scopedVersions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {scopedVersions.map((ver) => (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => void handleOpenVersion(ver)}
                  className={`p-3.5 text-left rounded-lg border transition-colors cursor-pointer ${
                    activeVersion?.id === ver.id
                      ? 'border-navy bg-navy-tint/60'
                      : 'border-line hover:border-navy/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-navy">
                      Version {ver.versionNumber}
                    </span>
                    <span className="text-[11px] font-mono text-ink-subtle tabular-nums">
                      {ver.eventCount} events
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-ink">{ver.summary}</div>
                  <div className="mt-1 text-[11px] text-ink-muted">
                    Published by {ver.publishedByName} · {formatTimestamp(ver.createdAt)}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              No published programme snapshots archived yet.
            </p>
          )}

          {activeVersion && (
            <div className="pt-3 border-t border-line">
              <div className="text-xs font-semibold text-ink mb-2">
                Snapshot contents — Version {activeVersion.versionNumber}
              </div>
              {loadingVersionItems ? (
                <p className="text-xs text-ink-muted">Loading snapshot...</p>
              ) : (
                <ul className="divide-y divide-line max-h-56 overflow-y-auto text-xs">
                  {activeVersionItems.map((it) => (
                    <li key={it.id} className="py-1.5 flex justify-between gap-4">
                      <span className="font-medium text-ink truncate">{it.title}</span>
                      <span className="font-mono text-ink-muted shrink-0">
                        {formatDateRange(it.startDate, it.endDate)} · {it.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* Programme Inheritance Panel */}
      {inheritableEvents.length > 0 && (
        <section className="bg-navy-tint/60 border border-navy/20 rounded-xl p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-navy">
              Dates shared by higher church programmes that you can add
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
              Adding an activity copies it into your programme so you can keep your own notes without changing the upper-level programme.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {inheritableEvents.slice(0, 6).map((evt) => (
              <div
                key={evt.id}
                className="bg-surface border border-line rounded-lg p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    {LEVEL_LABELS[evt.level]} · {formatDateRange(evt.startDate, evt.endDate)}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-ink truncate mt-0.5">
                    {evt.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onIncorporateEvent(evt, level)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add to My Programme</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search
            className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search events, venue, or coordinator..."
            className="w-full pl-9 pr-8 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="px-3 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg"
        >
          <option value="all">All statuses</option>
          {EVENT_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={flexFilter}
          onChange={(e) => setFlexFilter(e.target.value)}
          aria-label="Filter by flexibility"
          className="px-3 py-2 text-xs text-ink bg-surface border border-line-strong rounded-lg"
        >
          <option value="all">All flexibility types</option>
          <option value="fixed">Fixed</option>
          <option value="preferred">Preferred date</option>
          <option value="flexible">Flexible</option>
        </select>
      </div>

      {/* Event Table / Cards */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        {filteredEvents.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-subtle/70 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Venue</th>
                  <th className="py-3 px-4">Flexibility</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredEvents.map((evt) => {
                  const hasConflict = conflictEventIds.has(evt.id);
                  return (
                    <tr
                      key={evt.id}
                      onClick={() => onSelectEvent(evt)}
                      className="hover:bg-canvas/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink flex items-center gap-1.5">
                          {hasConflict && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-warn shrink-0" aria-label="Conflict warning" />
                          )}
                          <span className={evt.status === 'Cancelled' ? 'line-through text-ink-muted' : ''}>
                            {evt.title}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted mt-0.5">
                          {evt.category}
                          {evt.parentEventTitle ? ` · Linked: ${evt.parentEventTitle}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                        {formatDateRange(evt.startDate, evt.endDate)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted">
                        {evt.venue || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap ${flexibilityBadgeClasses(evt.flexibility)}`}
                        >
                          {FLEXIBILITY_LABELS[evt.flexibility || 'preferred']}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`text-xs font-semibold whitespace-nowrap ${statusTextColor(evt.status)}`}>
                          {evt.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <h3 className="font-serif text-lg font-semibold text-ink">
              No {LEVEL_LABELS[level]} events recorded yet
            </h3>
            <p className="mt-1.5 text-sm text-ink-muted max-w-md mx-auto">
              {canWrite
                ? 'Add official approved dates for 2027 to begin managing this programme.'
                : 'No published events are available for this programme level yet.'}
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() => onCreateEvent(level, selectedRhId, selectedCongId)}
                className="mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add First Activity</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
