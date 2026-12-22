import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  Flag,
  Layers,
  Megaphone,
  Settings,
  Users,
  Building2,
} from 'lucide-react';
import {
  Announcement,
  AuditLog,
  Congregation,
  EnrichedConflict,
  LEVEL_LABELS,
  LeagueCoverage,
  NavSection,
  OFFICIAL_LEAGUES,
  OrganizationSettings,
  ProgrammeEvent,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import {
  formatDateRange,
  formatTimestamp,
  levelBadgeClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';

interface DashboardViewProps {
  profile: UserProfile;
  settings: OrganizationSettings | null;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  leagueCoverage?: LeagueCoverage[];
  conflicts: EnrichedConflict[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  onNavigate: (section: NavSection) => void;
  onSelectEvent: (event: ProgrammeEvent) => void;
}

export function DashboardView({
  profile,
  settings,
  events,
  ranganoHuru,
  congregations,
  leagueCoverage = [],
  conflicts,
  announcements,
  auditLogs,
  onNavigate,
  onSelectEvent,
}: DashboardViewProps) {
  const year = settings?.programmeYear || 2027;
  const activeEvents = useMemo(
    () => events.filter((e) => e.status !== 'Cancelled'),
    [events]
  );

  const nationalEvents = useMemo(
    () => sortEvents(activeEvents.filter((e) => e.level === 'national')),
    [activeEvents]
  );
  const rhEvents = useMemo(
    () => sortEvents(activeEvents.filter((e) => e.level === 'rh')),
    [activeEvents]
  );
  const congEvents = useMemo(
    () => sortEvents(activeEvents.filter((e) => e.level === 'congregation')),
    [activeEvents]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingAll = useMemo(() => {
    const future = sortEvents(activeEvents).filter((e) => (e.endDate || e.startDate) >= todayIso);
    return (future.length ? future : sortEvents(activeEvents)).slice(0, 6);
  }, [activeEvents, todayIso]);

  const unresolvedConflicts = useMemo(
    () => conflicts.filter((c) => !c.resolution),
    [conflicts]
  );

  const importantAnnouncements = useMemo(
    () =>
      [...announcements]
        .sort((a, b) => (a.priority === 'important' ? -1 : 1) - (b.priority === 'important' ? -1 : 1))
        .slice(0, 4),
    [announcements]
  );

  const recentUpdates = useMemo(() => auditLogs.slice(0, 5), [auditLogs]);

  const needsSetup = profile.role === 'national_admin' && !settings?.setupCompleted;

  return (
    <div className="space-y-7">
      {/* Header Banner */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-gold">
            {settings?.nationalBodyName || 'Annual Programme Management'} · {year}
          </p>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
            {settings?.orgName || 'RCI Programme Planner'}
          </h1>
          <p className="mt-2 text-sm text-white/75 leading-relaxed">
            {settings?.motto ||
              'National leadership establishes the framework, Rangano Huru coordinates regional programmes, and congregations organise local activities within that structure.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Calendar className="w-4 h-4" aria-hidden="true" />
            <span>Open {year} calendar</span>
          </button>
          {needsSetup && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span>Complete initial setup</span>
            </button>
          )}
        </div>
      </section>

      {/* Initial Setup Banner for National Admin */}
      {needsSetup && (
        <div className="bg-gold-tint border border-gold-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm text-navy">
            <strong className="font-semibold">Initial configuration required:</strong> Set your
            organisation name, Rangano Huru units, member congregations, and administrator roles
            before publishing the {year} programme.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Setup Wizard</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Active Conflict Alert Banner */}
      {unresolvedConflicts.length > 0 && (
        <div className="bg-amber-tint border border-gold-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5 text-amber-warn">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <strong className="font-semibold">
                {unresolvedConflicts.length} unresolved scheduling{' '}
                {unresolvedConflicts.length === 1 ? 'conflict' : 'conflicts'} detected.
              </strong>{' '}
              Review ranked conflict-free alternative dates before confirming schedules.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('conflicts')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Conflict Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('national')}
          className="bg-surface border border-line hover:border-navy/40 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">National events</span>
            <Flag className="w-4 h-4 text-navy" aria-hidden="true" />
          </div>
          <div className="mt-2 font-serif text-3xl font-semibold text-navy tabular-nums">
            {nationalEvents.length}
          </div>
          <div className="mt-1 text-xs text-ink-subtle tabular-nums">
            Master v{settings?.currentNationalVersion || 0}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rh')}
          className="bg-surface border border-line hover:border-gold/60 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">Rangano Huru events</span>
            <Users className="w-4 h-4 text-gold-deep" aria-hidden="true" />
          </div>
          <div className="mt-2 font-serif text-3xl font-semibold text-gold-deep tabular-nums">
            {rhEvents.length}
          </div>
          <div className="mt-1 text-xs text-ink-subtle tabular-nums">
            Across {ranganoHuru.length} {ranganoHuru.length === 1 ? 'unit' : 'units'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('congregation')}
          className="bg-surface border border-line hover:border-cong/50 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">Congregational events</span>
            <Building2 className="w-4 h-4 text-cong" aria-hidden="true" />
          </div>
          <div className="mt-2 font-serif text-3xl font-semibold text-cong tabular-nums">
            {congEvents.length}
          </div>
          <div className="mt-1 text-xs text-ink-subtle tabular-nums">
            {congregations.length} member {congregations.length === 1 ? 'congregation' : 'congregations'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('conflicts')}
          className="bg-surface border border-line hover:border-amber-warn/40 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">Pending conflicts</span>
            <AlertTriangle className="w-4 h-4 text-amber-warn" aria-hidden="true" />
          </div>
          <div className="mt-2 font-serif text-3xl font-semibold text-ink tabular-nums">
            {unresolvedConflicts.length}
          </div>
          <div className="mt-1 text-xs text-ink-subtle tabular-nums">
            {conflicts.length} total detected
          </div>
        </button>
      </section>

      {/* Main Split: Upcoming Events + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h2 className="font-serif text-xl font-semibold text-ink">
              Upcoming events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="text-xs font-medium text-navy hover:underline cursor-pointer"
            >
              View full calendar
            </button>
          </div>
          {upcomingAll.length > 0 ? (
            <ul className="divide-y divide-line">
              {upcomingAll.map((evt) => (
                <li key={evt.id}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(evt)}
                    className="w-full py-3.5 flex items-start justify-between gap-4 text-left hover:bg-canvas/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(evt.level)}`}
                        >
                          {LEVEL_LABELS[evt.level]}
                        </span>
                        <span className={`text-[11px] font-medium ${statusTextColor(evt.status)}`}>
                          {evt.status}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-ink truncate">
                        {evt.title}
                      </div>
                      <div className="mt-0.5 text-xs text-ink-muted font-mono tabular-nums">
                        {formatDateRange(evt.startDate, evt.endDate)}
                        {evt.venue && <span className="font-sans"> · {evt.venue}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-10 text-sm text-ink-muted text-center">
              No programme events have been added yet. Administrators can enter approved {year} dates inside the National, Rangano Huru, or Congregation sections.
            </p>
          )}
        </section>

        <section className="lg:col-span-5 bg-surface border border-line rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-gold-deep" aria-hidden="true" />
              <span>Important announcements</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-medium text-navy hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {importantAnnouncements.length > 0 ? (
            <ul className="divide-y divide-line">
              {importantAnnouncements.map((ann) => (
                <li key={ann.id} className="py-3.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(ann.level)}`}
                    >
                      {LEVEL_LABELS[ann.level]}
                    </span>
                    {ann.priority === 'important' && (
                      <span className="text-[11px] font-semibold text-crimson">
                        Important
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-ink">{ann.title}</div>
                  <p className="mt-0.5 text-xs text-ink-muted line-clamp-2 leading-relaxed">
                    {ann.body}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-10 text-sm text-ink-muted text-center">
              No announcements posted yet.
            </p>
          )}
        </section>
      </div>

      {/* Upcoming Breakdown by Level */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(
          [
            {
              title: 'Upcoming National',
              items: nationalEvents.slice(0, 3),
              section: 'national' as NavSection,
              accent: 'text-navy',
              empty: 'No national events entered yet.',
            },
            {
              title: 'Upcoming Rangano Huru',
              items: rhEvents.slice(0, 3),
              section: 'rh' as NavSection,
              accent: 'text-gold-deep',
              empty: 'No Rangano Huru events entered yet.',
            },
            {
              title: 'Upcoming Congregational',
              items: congEvents.slice(0, 3),
              section: 'congregation' as NavSection,
              accent: 'text-cong',
              empty: 'No congregation events entered yet.',
            },
          ] as const
        ).map((col) => (
          <div key={col.title} className="bg-surface border border-line rounded-xl p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-line">
              <h3 className={`text-sm font-semibold ${col.accent}`}>{col.title}</h3>
              <button
                type="button"
                onClick={() => onNavigate(col.section)}
                className="text-xs text-ink-muted hover:text-navy cursor-pointer"
              >
                Open
              </button>
            </div>
            {col.items.length > 0 ? (
              <ul className="mt-2 divide-y divide-line">
                {col.items.map((evt) => (
                  <li key={evt.id}>
                    <button
                      type="button"
                      onClick={() => onSelectEvent(evt)}
                      className="w-full py-2.5 text-left hover:text-navy cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-ink truncate">
                        {evt.title}
                      </div>
                      <div className="text-[11px] font-mono text-ink-muted tabular-nums mt-0.5">
                        {formatDateRange(evt.startDate, evt.endDate)}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-xs text-ink-muted">{col.empty}</p>
            )}
          </div>
        ))}
      </section>

      {/* National Leagues & Sungano Registry Summary */}
      <section className="bg-surface border border-line rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-navy" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-ink">
              National Leagues &amp; Sungano ({OFFICIAL_LEAGUES.length})
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
            {OFFICIAL_LEAGUES.map((l) => l.name).join(' · ')}
          </p>
          {profile.role !== 'member' && (
            <div className="text-xs font-mono text-ink-subtle tabular-nums">
              {leagueCoverage.filter((c) => c.programmeYear === year && c.completedPlanning).length} completed coverage records for {year}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onNavigate('leagues')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Open Registry &amp; Coverage</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Recently Updated Programmes (Audit Trail Snapshot) */}
      {profile.role !== 'member' && (
        <section className="bg-surface border border-line rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
              <Bell className="w-4 h-4 text-navy" aria-hidden="true" />
              <span>Recently updated programmes</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-navy hover:underline cursor-pointer"
            >
              Change history report
            </button>
          </div>
          {recentUpdates.length > 0 ? (
            <ul className="divide-y divide-line">
              {recentUpdates.map((log) => (
                <li
                  key={log.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{log.actorName}</span>{' '}
                    <span className="text-ink-muted">{log.summary}</span>
                  </div>
                  <div className="font-mono text-ink-subtle shrink-0 whitespace-nowrap">
                    {formatTimestamp(log.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-sm text-ink-muted">
              No programme changes recorded yet.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
