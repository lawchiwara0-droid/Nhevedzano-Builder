import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  List,
  Search,
  X,
} from 'lucide-react';
import {
  ConflictItem,
  EVENT_STATUSES,
  FULL_MONTH_NAMES,
  LEVEL_LABELS,
  MONTH_NAMES,
  ProgrammeEvent,
  ProgrammeLevel,
} from '../types/programme';
import {
  eventSpansMonth,
  formatDateRange,
  isDateRangeOverlap,
  levelBadgeClasses,
  levelChipClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';

interface CalendarViewProps {
  year: number;
  events: ProgrammeEvent[];
  conflicts: ConflictItem[];
  onSelectEvent: (event: ProgrammeEvent) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarView({
  year,
  events,
  conflicts,
  onSelectEvent,
}: CalendarViewProps) {
  const [viewMode, setViewMode] = useState<'month' | 'annual' | 'list'>('month');
  const [monthIdx, setMonthIdx] = useState(0);
  const [levelFilter, setLevelFilter] = useState<'all' | ProgrammeLevel>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');

  const conflictEventIds = useMemo(() => {
    const s = new Set<string>();
    conflicts.forEach((c) => {
      s.add(c.eventA.id);
      s.add(c.eventB.id);
    });
    return s;
  }, [conflicts]);

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortEvents(
      events.filter((e) => {
        if (levelFilter !== 'all' && e.level !== levelFilter) return false;
        if (statusFilter !== 'all' && e.status !== statusFilter) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.venue.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.responsiblePerson.toLowerCase().includes(q)
        );
      })
    );
  }, [events, levelFilter, statusFilter, query]);

  const monthCells = useMemo(() => {
    const first = new Date(year, monthIdx, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null; events: ProgrammeEvent[] }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, day: null, events: [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvents = filteredEvents.filter((e) =>
        isDateRangeOverlap(iso, iso, e.startDate, e.endDate || e.startDate)
      );
      cells.push({ iso, day: d, events: dayEvents });
    }
    return cells;
  }, [year, monthIdx, filteredEvents]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg">
            {(
              [
                { key: 'month', label: 'Monthly' },
                { key: 'annual', label: 'Annual' },
                { key: 'list', label: 'List' },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setViewMode(m.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewMode === m.key
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {m.key === 'list' ? (
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[11px] text-ink-muted pl-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-navy text-white font-medium">
              National
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gold text-white font-medium">
              Rangano Huru
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cong text-white font-medium">
              Congregation
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-52">
            <Search
              className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search calendar..."
              aria-label="Search calendar events"
              className="w-full pl-8 pr-7 py-1.5 text-xs text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as 'all' | ProgrammeLevel)}
            aria-label="Filter by level"
            className="px-2.5 py-1.5 text-xs text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
          >
            <option value="all">All levels</option>
            <option value="national">National</option>
            <option value="rh">Rangano Huru</option>
            <option value="congregation">Congregation</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-2.5 py-1.5 text-xs text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
          >
            <option value="all">All statuses</option>
            {EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* MONTHLY VIEW */}
      {viewMode === 'month' && (
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonthIdx((m) => (m === 0 ? 11 : m - 1))}
              aria-label="Previous month"
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="font-serif text-xl font-semibold text-ink">
              {FULL_MONTH_NAMES[monthIdx]} {year}
            </h2>
            <button
              type="button"
              onClick={() => setMonthIdx((m) => (m === 11 ? 0 : m + 1))}
              aria-label="Next month"
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-7 bg-surface-subtle/70 border-b border-line">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="py-2 text-center text-[11px] font-semibold text-ink-muted uppercase tracking-wider"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-line">
            {monthCells.map((cell, idx) => (
              <div
                key={idx}
                className={`min-h-[96px] sm:min-h-[112px] p-1.5 sm:p-2 ${
                  cell.day === null ? 'bg-canvas/50' : 'bg-surface'
                }`}
              >
                {cell.day !== null && (
                  <>
                    <div className="text-[11px] font-mono font-medium text-ink-muted tabular-nums mb-1">
                      {cell.day}
                    </div>
                    <div className="space-y-1">
                      {cell.events.slice(0, 3).map((evt) => {
                        const hasConflict = conflictEventIds.has(evt.id);
                        return (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => onSelectEvent(evt)}
                            className={`w-full text-left px-1.5 py-1 rounded text-[10px] sm:text-[11px] leading-tight truncate flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-85 ${levelChipClasses(evt.level)} ${
                              evt.status === 'Cancelled' ? 'line-through opacity-60' : ''
                            }`}
                            title={`${evt.title} (${LEVEL_LABELS[evt.level]} · ${evt.status})`}
                          >
                            {hasConflict && (
                              <AlertTriangle
                                className="w-3 h-3 text-amber-warn shrink-0"
                                aria-label="Conflict warning"
                              />
                            )}
                            <span className="truncate font-medium">{evt.title}</span>
                          </button>
                        );
                      })}
                      {cell.events.length > 3 && (
                        <div className="text-[10px] text-ink-subtle font-medium pl-1">
                          +{cell.events.length - 3} more
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ANNUAL 12-MONTH VIEW */}
      {viewMode === 'annual' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {MONTH_NAMES.map((label, idx) => {
            const monthEvents = filteredEvents.filter((e) => eventSpansMonth(e, year, idx));
            const hasMonthConflict = monthEvents.some((e) => conflictEventIds.has(e.id));
            return (
              <div
                key={label}
                className="bg-surface border border-line rounded-xl p-4 flex flex-col"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setMonthIdx(idx);
                      setViewMode('month');
                    }}
                    className="font-serif text-lg font-semibold text-ink hover:text-navy cursor-pointer flex items-center gap-1.5"
                  >
                    <span>{FULL_MONTH_NAMES[idx]}</span>
                    {hasMonthConflict && (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-warn" aria-hidden="true" />
                    )}
                  </button>
                  <span className="text-xs font-mono text-ink-muted tabular-nums">
                    {monthEvents.length}
                  </span>
                </div>

                {monthEvents.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {monthEvents.slice(0, 5).map((evt) => (
                      <li key={evt.id}>
                        <button
                          type="button"
                          onClick={() => onSelectEvent(evt)}
                          className={`w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center justify-between gap-2 cursor-pointer hover:opacity-85 ${levelChipClasses(evt.level)}`}
                        >
                          <span className="truncate font-medium">{evt.title}</span>
                          <span className="font-mono text-[10px] shrink-0 tabular-nums">
                            {evt.startDate.slice(8, 10)}
                          </span>
                        </button>
                      </li>
                    ))}
                    {monthEvents.length > 5 && (
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            setMonthIdx(idx);
                            setViewMode('month');
                          }}
                          className="text-[11px] font-medium text-navy hover:underline pl-1 cursor-pointer"
                        >
                          View all {monthEvents.length} events
                        </button>
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="py-6 text-xs text-ink-subtle text-center">
                    No scheduled events
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* LIST VIEW */}
      {viewMode === 'list' && (
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          {filteredEvents.length > 0 ? (
            <ul className="divide-y divide-line">
              {filteredEvents.map((evt) => {
                const hasConflict = conflictEventIds.has(evt.id);
                return (
                  <li key={evt.id}>
                    <button
                      type="button"
                      onClick={() => onSelectEvent(evt)}
                      className="w-full px-5 py-3.5 text-left hover:bg-canvas/50 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(evt.level)}`}
                          >
                            {LEVEL_LABELS[evt.level]}
                          </span>
                          <span className={`text-xs font-medium ${statusTextColor(evt.status)}`}>
                            {evt.status}
                          </span>
                          {hasConflict && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-warn">
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              Conflict
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-sm font-semibold text-ink">
                          {evt.title}
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted">
                          {evt.venue || 'Venue unspecified'}
                          {evt.responsiblePerson ? ` · ${evt.responsiblePerson}` : ''}
                        </div>
                      </div>
                      <div className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                        {formatDateRange(evt.startDate, evt.endDate)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-6 py-12 text-center text-sm text-ink-muted">
              No calendar events match the selected filters.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
