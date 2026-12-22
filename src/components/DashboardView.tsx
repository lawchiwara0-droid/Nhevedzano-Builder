import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  Compass,
  Flag,
  Layers,
  ListOrdered,
  Megaphone,
  Settings,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import {
  Announcement,
  Congregation,
  EnrichedConflict,
  LEVEL_LABELS,
  NavSection,
  OrganizationSettings,
  ProgrammeEvent,
  RanganoHuru,
  UserProfile,
} from '../types/programme';
import { formatDateRange, sortEvents } from '../utils/programmeUtils';

interface DashboardViewProps {
  profile: UserProfile;
  settings: OrganizationSettings | null;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  conflicts: EnrichedConflict[];
  announcements: Announcement[];
  onNavigate: (section: NavSection) => void;
  onSelectEvent: (event: ProgrammeEvent) => void;
}

interface HomeActionCard {
  key: string;
  title: string;
  description: string;
  buttonLabel: string;
  target: NavSection;
  icon: typeof Upload;
  tone: 'navy' | 'gold' | 'cong' | 'neutral';
  show: boolean;
}

export function DashboardView({
  profile,
  settings,
  events,
  ranganoHuru,
  congregations,
  conflicts,
  announcements,
  onNavigate,
  onSelectEvent,
}: DashboardViewProps) {
  const year = settings?.programmeYear || 2027;
  const isMember = profile.role === 'member';
  const isNational = profile.role === 'national_admin';
  const isRh = profile.role === 'rh_admin';
  const isCong = profile.role === 'congregation_admin';

  const activeEvents = useMemo(
    () => events.filter((e) => e.status !== 'Cancelled'),
    [events]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingEvents = useMemo(() => {
    const sorted = sortEvents(activeEvents);
    const future = sorted.filter((e) => (e.endDate || e.startDate) >= todayIso);
    return (future.length ? future : sorted).slice(0, 5);
  }, [activeEvents, todayIso]);

  const unresolvedConflicts = useMemo(
    () => conflicts.filter((c) => !c.resolution),
    [conflicts]
  );

  const recentAnnouncements = useMemo(
    () =>
      [...announcements]
        .sort(
          (a, b) =>
            (a.priority === 'important' ? -1 : 1) - (b.priority === 'important' ? -1 : 1)
        )
        .slice(0, 3),
    [announcements]
  );

  const assignedLabel = useMemo(() => {
    const rhName = ranganoHuru.find((r) => r.id === profile.rhId)?.name;
    const cgName = congregations.find((c) => c.id === profile.congregationId)?.name;
    if (isNational) return 'National Administrator · All organisational levels';
    if (isRh) {
      return rhName
        ? `Rangano Huru Administrator · ${rhName}`
        : 'Rangano Huru Administrator · No region assigned yet';
    }
    if (isCong) {
      return cgName
        ? `Congregation Administrator · ${cgName}${rhName ? ` (${rhName})` : ''}`
        : 'Congregation Administrator · No congregation assigned yet';
    }
    return 'General Member / Viewer · Read-only access';
  }, [isNational, isRh, isCong, ranganoHuru, congregations, profile.rhId, profile.congregationId]);

  // Show only actions relevant to the signed-in user's permissions
  const allHomeActions: HomeActionCard[] = [
    {
      key: 'upload',
      title: 'Upload an Existing Programme',
      description:
        'Already have a church programme saved on your phone or computer? Upload it and we will help read it.',
      buttonLabel: 'Upload File',
      target: 'import',
      icon: Upload,
      tone: 'gold',
      show: !isMember,
    },
    {
      key: 'national',
      title: 'View the National Programme',
      description:
        'See the official national church dates for the year so your plans stay in harmony.',
      buttonLabel: isNational ? 'Manage National Dates' : 'View National Dates',
      target: 'national',
      icon: Flag,
      tone: 'navy',
      show: true,
    },
    {
      key: 'rh',
      title: isNational || isRh ? 'Manage Rangano Huru Programme' : 'View Rangano Huru Programme',
      description:
        isNational || isRh
          ? 'Plan regional activities, include national dates, and share the programme with congregations.'
          : 'Check regional Rangano Huru dates planned for your area.',
      buttonLabel: isNational || isRh ? 'Open Rangano Huru' : 'View Dates',
      target: 'rh',
      icon: Users,
      tone: 'gold',
      show: true,
    },
    {
      key: 'congregation',
      title: 'Manage Congregation Programme',
      description:
        'Add local church activities, mark important dates, and share your annual calendar with members.',
      buttonLabel: 'Open Congregation',
      target: 'congregation',
      icon: Building2,
      tone: 'cong',
      show: !isMember,
    },
    {
      key: 'leagues',
      title: isMember ? 'View Sungano & Leagues' : 'Manage Church Organisations',
      description:
        "See and coordinate Sungano yeVarume, yeMadzimai, yeVakomana, yeVasikana, Chiedza Chenyika, Christian Couples League, and Sunday School (Children's Ministries).",
      buttonLabel: isMember ? 'View Organisations' : 'Manage Organisations',
      target: 'leagues',
      icon: Layers,
      tone: 'neutral',
      show: true,
    },
    {
      key: 'nhevedzano',
      title: 'Create Annual Nhevedzano',
      description:
        'Bring together applicable National, Rangano Huru, Sungano, and Congregation activities into one clear schedule you can print.',
      buttonLabel: 'Create Nhevedzano',
      target: 'nhevedzano',
      icon: ListOrdered,
      tone: 'navy',
      show: true,
    },
  ];
  const homeActions = allHomeActions.filter((a) => a.show);

  const needsSetup = isNational && !settings?.setupCompleted;

  return (
    <div className="space-y-8">
      {/* Welcoming Home Banner */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-10">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-gold font-medium">
            <span>Welcome, {profile.displayName}</span>
            <span aria-hidden="true">·</span>
            <span>{assignedLabel}</span>
            {profile.email && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-white/80 font-normal">{profile.email}</span>
              </>
            )}
          </div>
          <h1 className="mt-2 font-serif text-2xl sm:text-4xl font-semibold tracking-tight leading-tight text-balance">
            WELCOME TO THE {year} CHURCH PROGRAMME PLANNER
          </h1>
          <p className="mt-3 text-base sm:text-lg text-white/85 leading-relaxed max-w-2xl">
            Plan church activities, coordinate programmes and prepare your congregation&apos;s annual Nhevedzano.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm sm:text-base font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>AI Programme Assistant</span>
            </button>
            {!isMember && (
              <button
                type="button"
                onClick={() => onNavigate('wizard')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm sm:text-base font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Start Step-by-Step Guide</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('nhevedzano')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm sm:text-base font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ListOrdered className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>View Annual Nhevedzano</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="inline-flex items-center gap-2 px-4 py-3 text-sm sm:text-base font-medium text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Help</span>
            </button>
          </div>
        </div>
      </section>

      {/* First-Time Setup Guide (National Admin Only) */}
      {needsSetup && (
        <section className="bg-gold-tint border border-gold-border rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-gold-deep uppercase tracking-wide">
                First-time setup
              </div>
              <h2 className="font-serif text-xl font-semibold text-navy">
                You are signed in as the National Administrator
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                Complete these quick steps whenever you are ready to prepare your {year} church programme and first Nhevedzano.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span>Open Administration</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="text-left bg-surface border border-gold-border/70 hover:border-navy rounded-lg p-3.5 transition-colors cursor-pointer"
            >
              <div className="font-semibold text-navy">1. Church details &amp; regions</div>
              <p className="text-xs text-ink-muted mt-1">
                Save your church name, Rangano Huru regions, congregations, and leaders.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="text-left bg-surface border border-gold-border/70 hover:border-navy rounded-lg p-3.5 transition-colors cursor-pointer"
            >
              <div className="font-semibold text-navy">2. Upload existing programme</div>
              <p className="text-xs text-ink-muted mt-1">
                Upload PDF, Word, Excel, CSV, text, or photo files and review before saving.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('nhevedzano')}
              className="text-left bg-surface border border-gold-border/70 hover:border-navy rounded-lg p-3.5 transition-colors cursor-pointer"
            >
              <div className="font-semibold text-navy">3. Create Annual Nhevedzano</div>
              <p className="text-xs text-ink-muted mt-1">
                Preview, print, save PDF, or share your combined {year} schedule.
              </p>
            </button>
          </div>
        </section>
      )}

      {/* Gentle Date Clash Reminder (Admins Only) */}
      {!isMember && unresolvedConflicts.length > 0 && (
        <div className="bg-amber-tint border border-gold-border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-warn shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm leading-relaxed">
              <div className="font-semibold text-ink text-base">
                {unresolvedConflicts.length} possible date{' '}
                {unresolvedConflicts.length === 1 ? 'clash needs' : 'clashes need'} a quick look
              </div>
              <p className="text-ink-muted mt-0.5">
                Two events on the same day are not always a problem, especially if they involve different groups. Review them when you are ready.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('conflicts')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-navy bg-surface border border-gold-border hover:bg-gold-tint rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Check Date Clashes</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Primary Action Cards */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            What would you like to do today?
          </h2>
          <p className="text-sm text-ink-muted mt-1">
            Choose an option below to get started. You can return to Home anytime.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {homeActions.map((action) => {
            const Icon = action.icon;
            const iconBoxStyle =
              action.tone === 'navy'
                ? 'bg-navy-tint text-navy'
                : action.tone === 'gold'
                  ? 'bg-gold-tint text-gold-deep'
                  : action.tone === 'cong'
                    ? 'bg-cong-tint text-cong'
                    : 'bg-surface-subtle text-ink';
            return (
              <div
                key={action.key}
                className="bg-surface border border-line rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className={`w-11 h-11 rounded-lg flex items-center justify-center ${iconBoxStyle}`}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-ink leading-snug">
                    {action.title}
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {action.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(action.target)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{action.buttonLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Calm Upcoming Activities & Church Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-surface border border-line rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-line">
            <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
              <Calendar className="w-5 h-5 text-navy" aria-hidden="true" />
              <span>Coming up next</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="text-sm font-medium text-navy hover:underline whitespace-nowrap cursor-pointer"
            >
              See full calendar
            </button>
          </div>
          {upcomingEvents.length > 0 ? (
            <ul className="divide-y divide-line">
              {upcomingEvents.map((evt) => (
                <li key={evt.id}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(evt)}
                    className="w-full py-3.5 text-left hover:bg-canvas/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-ink">{evt.title}</div>
                    <div className="mt-1 text-xs sm:text-sm text-ink-muted tabular-nums">
                      {formatDateRange(evt.startDate, evt.endDate)}
                      <span aria-hidden="true"> · </span>
                      {LEVEL_LABELS[evt.level]}
                      {evt.venue ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          {evt.venue}
                        </>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-ink-muted max-w-sm mx-auto leading-relaxed">
                No church activities have been added yet. When you add or upload activities for {year}, the next upcoming ones will appear here.
              </p>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-surface border border-line rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-line">
            <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-gold-deep" aria-hidden="true" />
              <span>Church notices</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-sm font-medium text-navy hover:underline whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>
          {recentAnnouncements.length > 0 ? (
            <ul className="divide-y divide-line">
              {recentAnnouncements.map((ann) => (
                <li key={ann.id} className="py-3.5 space-y-1">
                  <div className="text-sm font-semibold text-ink">
                    {ann.title}
                    {ann.priority === 'important' && (
                      <span className="text-xs font-medium text-crimson"> · Important</span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed line-clamp-2">
                    {ann.body}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-10 text-sm text-ink-muted text-center">
              There are no new notices right now.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
