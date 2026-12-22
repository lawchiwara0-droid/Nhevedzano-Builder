import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ListOrdered,
  Printer,
  Search,
  Share2,
  Upload,
} from 'lucide-react';
import {
  EnrichedConflict,
  EVENT_SOURCE_LABELS,
  EventSourceType,
  FULL_MONTH_NAMES,
  LEVEL_LABELS,
  OFFICIAL_LEAGUES,
  ProgrammeEvent,
  ProgrammeLevel,
} from '../types/programme';
import { eventSourceBadgeClasses } from '../utils/importUtils';
import {
  exportEventsToCsv,
  exportEventsToIcs,
  formatDateRange,
  levelBadgeClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';
import { PastorQuickBuilder } from './PastorQuickBuilder';

interface NhevedzanoBuilderViewProps {
  year: number;
  events: ProgrammeEvent[];
  conflicts: EnrichedConflict[];
  canImport: boolean;
  onSelectEvent: (event: ProgrammeEvent) => void;
  onNavigateToImport: () => void;
  onNavigateToConflicts: () => void;
  onPrint: () => void;
  onShareLink?: (url: string) => void;
}

export function NhevedzanoBuilderView({
  year,
  events,
  conflicts,
  canImport,
  onSelectEvent,
  onNavigateToImport,
  onNavigateToConflicts,
  onPrint,
  onShareLink,
}: NhevedzanoBuilderViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | ProgrammeLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | EventSourceType>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [generatedNotice, setGeneratedNotice] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  const handleGenerate = () => {
    setGeneratedNotice(true);
    window.setTimeout(() => {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const conflictMap = useMemo(() => {
    const map = new Map<string, EnrichedConflict[]>();
    conflicts
      .filter((c) => !c.resolution)
      .forEach((c) => {
        const listA = map.get(c.eventA.id) || [];
        listA.push(c);
        map.set(c.eventA.id, listA);
        const listB = map.get(c.eventB.id) || [];
        listB.push(c);
        map.set(c.eventB.id, listB);
      });
    return map;
  }, [conflicts]);

  const filteredSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = events.filter((evt) => {
      if (evt.status === 'Cancelled') return false;
      if (year && !evt.startDate.startsWith(`${year}-`)) return false;
      if (levelFilter !== 'all' && evt.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && (evt.sourceType || 'manual') !== sourceFilter) return false;
      if (statusFilter !== 'all' && evt.status !== statusFilter) return false;
      if (leagueFilter !== 'all' && evt.leagueId !== leagueFilter) return false;
      if (monthFilter !== 'all') {
        const m = evt.startDate.slice(5, 7);
        if (m !== monthFilter) return false;
      }
      if (q) {
        const hay = `${evt.title} ${evt.venue} ${evt.organisingBody} ${evt.leagueName || ''} ${evt.sourceLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortEvents(filtered);
  }, [events, year, levelFilter, sourceFilter, statusFilter, leagueFilter, monthFilter, searchQuery]);

  // Group chronologically by month, preserving multiple events on the exact same date
  const monthGroups = useMemo(() => {
    const groups = new Map<
      string,
      { monthIndex: number; label: string; dates: Map<string, ProgrammeEvent[]> }
    >();

    for (const evt of filteredSorted) {
      const mStr = evt.startDate.slice(5, 7);
      const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
      if (!groups.has(mStr)) {
        groups.set(mStr, {
          monthIndex: mIdx,
          label: `${FULL_MONTH_NAMES[mIdx]} ${year}`,
          dates: new Map(),
        });
      }
      const g = groups.get(mStr)!;
      const dateList = g.dates.get(evt.startDate) || [];
      dateList.push(evt);
      g.dates.set(evt.startDate, dateList);
    }

    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, val]) => ({
        key,
        ...val,
        dateEntries: Array.from(val.dates.entries()).sort(([dA], [dB]) => dA.localeCompare(dB)),
      }));
  }, [filteredSorted, year]);

  const importedCount = useMemo(
    () => filteredSorted.filter((e) => Boolean(e.importBatchId)).length,
    [filteredSorted]
  );

  const conflictingEventCount = useMemo(
    () => filteredSorted.filter((e) => (conflictMap.get(e.id)?.length || 0) > 0).length,
    [filteredSorted, conflictMap]
  );

  const sharedDateCount = useMemo(() => {
    const counts = new Map<string, number>();
    filteredSorted.forEach((e) => counts.set(e.startDate, (counts.get(e.startDate) || 0) + 1));
    return Array.from(counts.values()).filter((n) => n > 1).length;
  }, [filteredSorted]);

  return (
    <div className="space-y-6">
      <PastorQuickBuilder year={year} events={events} />
      {/* Header */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-8 space-y-5">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-gold tracking-[0.08em] uppercase">
            <ListOrdered className="w-4 h-4" aria-hidden="true" />
            <span>Annual Nhevedzano · {year}</span>
          </div>
          <h1 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold tracking-tight">
            Create Your Annual Nhevedzano
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/85 leading-relaxed">
            This combines the applicable National, Rangano Huru, Sungano and Congregation programmes into one annual schedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm sm:text-base font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <ListOrdered className="w-4 h-4" aria-hidden="true" />
            <span>GENERATE MY NHEVEDZANO</span>
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold text-white bg-white/12 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportEventsToCsv(filteredSorted, `rci-nhevedzano-${year}.csv`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            <span>Excel (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportEventsToIcs(
                filteredSorted,
                `RCI Nhevedzano ${year}`,
                `rci-nhevedzano-${year}.ics`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Phone Calendar</span>
          </button>
          {onShareLink && (
            <button
              type="button"
              onClick={() =>
                onShareLink(`${window.location.origin}${window.location.pathname}?view=nhevedzano`)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>Share Link</span>
            </button>
          )}
          {canImport && (
            <button
              type="button"
              onClick={onNavigateToImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload Documents</span>
            </button>
          )}
        </div>
      </section>

      {generatedNotice && (
        <div className="bg-cong-tint border border-cong-border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-cong shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm text-ink">
              <strong>Your {year} Nhevedzano is ready below</strong> ({filteredSorted.length} activities). You can print it or save it as a PDF to share with your church.
            </div>
          </div>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print or Save PDF</span>
          </button>
        </div>
      )}

      {/* Simple Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Total activities</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-ink tabular-nums">
            {filteredSorted.length}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">From uploaded files</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-navy tabular-nums">
            {importedCount}
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs text-ink-muted">Shared dates</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-gold-deep tabular-nums">
            {sharedDateCount}
          </div>
        </div>
        <button
          type="button"
          onClick={onNavigateToConflicts}
          className="bg-surface border border-line hover:border-gold-border rounded-xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-amber-warn flex items-center justify-between gap-1">
            <span>Possible clashes</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div className="mt-1 font-serif text-2xl font-semibold text-amber-warn tabular-nums">
            {conflictingEventCount}
          </div>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search
            className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search event, venue, Sungano, source..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-line-strong rounded-lg bg-surface focus:outline-none focus:border-navy"
          />
        </div>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="px-2.5 py-2 text-xs border border-line-strong rounded-lg bg-surface"
        >
          <option value="all">All months</option>
          {FULL_MONTH_NAMES.map((m, idx) => (
            <option key={m} value={String(idx + 1).padStart(2, '0')}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as 'all' | ProgrammeLevel)}
          className="px-2.5 py-2 text-xs border border-line-strong rounded-lg bg-surface"
        >
          <option value="all">All levels</option>
          <option value="national">RCI National</option>
          <option value="rh">Rangano Huru</option>
          <option value="congregation">Congregation</option>
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | EventSourceType)}
          className="px-2.5 py-2 text-xs border border-line-strong rounded-lg bg-surface"
        >
          <option value="all">All sources</option>
          {Object.entries(EVENT_SOURCE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={leagueFilter}
          onChange={(e) => setLeagueFilter(e.target.value)}
          className="px-2.5 py-2 text-xs border border-line-strong rounded-lg bg-surface"
        >
          <option value="all">All leagues</option>
          {OFFICIAL_LEAGUES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-2 text-xs border border-line-strong rounded-lg bg-surface sm:col-span-2 lg:col-span-2"
        >
          <option value="all">All statuses (excluding Cancelled)</option>
          <option value="Proposed">Proposed</option>
          <option value="Pending approval">Pending approval</option>
          <option value="Approved">Approved</option>
          <option value="Published">Published</option>
          <option value="Completed">Completed</option>
        </select>
      </div>

      {/* Chronological Timeline grouped by Month and Date */}
      <div ref={previewRef} className="scroll-mt-20">
      {monthGroups.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-12 text-center space-y-2">
          <Calendar className="w-7 h-7 text-ink-subtle mx-auto" aria-hidden="true" />
          <div className="text-base font-semibold text-ink">No activities found for {year} yet</div>
          <p className="text-sm text-ink-muted">
            Change your filters above, add activities in your programme, or upload a document.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {monthGroups.map((group) => (
            <section
              key={group.key}
              className="bg-surface border border-line rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-canvas border-b border-line flex items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-ink">
                  {group.label}
                </h2>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  {group.dateEntries.reduce((sum, [, list]) => sum + list.length, 0)} event(s)
                </span>
              </div>

              <div className="divide-y divide-line">
                {group.dateEntries.map(([dateStr, dayEvents]) => (
                  <div
                    key={dateStr}
                    className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-3 p-4 sm:px-5"
                  >
                    <div className="space-y-1">
                      <div className="font-mono text-xs font-semibold text-navy tabular-nums">
                        {dateStr}
                      </div>
                      {dayEvents.length > 1 && (
                        <div className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gold-tint text-gold-deep border border-gold-border">
                          {dayEvents.length} events on date
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {dayEvents.map((evt) => {
                        const evtConflicts = conflictMap.get(evt.id) || [];
                        return (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => onSelectEvent(evt)}
                            className={`w-full text-left rounded-lg border p-3.5 transition-colors hover:bg-canvas/60 cursor-pointer ${
                              evtConflicts.length > 0
                                ? 'border-gold-border bg-amber-tint/30'
                                : 'border-line bg-surface'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-ink">
                                    {evt.title}
                                  </span>
                                  <span
                                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${levelBadgeClasses(
                                      evt.level
                                    )}`}
                                  >
                                    {LEVEL_LABELS[evt.level]}
                                  </span>
                                  {evt.sourceType && evt.sourceType !== 'manual' && (
                                    <span
                                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${eventSourceBadgeClasses(
                                        evt.sourceType
                                      )}`}
                                    >
                                      {EVENT_SOURCE_LABELS[evt.sourceType]}
                                    </span>
                                  )}
                                  {evt.importBatchId && (
                                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-subtle text-ink-muted border border-line">
                                      Imported
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                  <span>{formatDateRange(evt.startDate, evt.endDate)}</span>
                                  {evt.organisingBody && <span>· {evt.organisingBody}</span>}
                                  {evt.venue && <span>· {evt.venue}</span>}
                                  {evt.leagueName && <span>· {evt.leagueName}</span>}
                                </div>
                              </div>

                              <span
                                className={`text-xs font-semibold whitespace-nowrap ${statusTextColor(
                                  evt.status
                                )}`}
                              >
                                {evt.status}
                              </span>
                            </div>

                            {evtConflicts.length > 0 && (
                              <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-warn">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  Shares this date with {evtConflicts.length} other activit
                                  {evtConflicts.length === 1 ? 'y' : 'ies'} — tap Date Clashes if you want to check
                                </span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
