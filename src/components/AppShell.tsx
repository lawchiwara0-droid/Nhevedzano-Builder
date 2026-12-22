import { ReactNode, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Flag,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AppFooter } from './AppFooter';
import {
  NavSection,
  OrganizationSettings,
  ROLE_LABELS,
  UserProfile,
} from '../types/programme';

interface AppShellProps {
  profile: UserProfile;
  settings: OrganizationSettings | null;
  activeSection: NavSection;
  unreadNotifications: number;
  unresolvedConflicts: number;
  scopeLabel: string;
  onSelectSection: (section: NavSection) => void;
  onSignOut: () => void;
  onQuickAdd?: () => void;
  children: ReactNode;
}

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  calendar: 'Master Calendar 2027',
  conflicts: 'Conflict & Scheduling Engine',
  national: 'National Master Programme',
  rh: 'Rangano Huru Programme',
  congregation: 'Congregation Programme',
  notifications: 'Notifications & Announcements',
  reports: 'Reports & Exports',
  admin: 'Setup & Administration',
  demo: 'Interactive Scheduling Demo',
  guide: 'How to Use This App',
  leagues: 'Leagues & Sungano Registry',
};

export function AppShell({
  profile,
  settings,
  activeSection,
  unreadNotifications,
  unresolvedConflicts,
  scopeLabel,
  onSelectSection,
  onSignOut,
  onQuickAdd,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const canManageAny = profile.role !== 'member';
  const showAdmin = profile.role === 'national_admin' || profile.role === 'rh_admin';

  const navItems: Array<{
    key: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeTone?: 'warn' | 'gold';
  }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'calendar', label: 'Master Calendar', icon: Calendar },
    {
      key: 'conflicts',
      label: 'Conflict Dashboard',
      icon: AlertTriangle,
      badge: unresolvedConflicts > 0 ? unresolvedConflicts : undefined,
      badgeTone: 'warn',
    },
    { key: 'national', label: 'National Programme', icon: Flag },
    { key: 'rh', label: 'Rangano Huru', icon: Users },
    { key: 'congregation', label: 'Congregations', icon: Building2 },
    { key: 'leagues', label: 'Leagues & Sungano', icon: Layers },
    {
      key: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
      badgeTone: 'gold',
    },
    { key: 'reports', label: 'Reports & Exports', icon: BarChart3 },
    { key: 'demo', label: 'Scheduling Demo', icon: PlayCircle },
    { key: 'guide', label: 'How to Use This App', icon: BookOpen },
    ...(showAdmin
      ? [{ key: 'admin' as NavSection, label: 'Administration', icon: Settings }]
      : []),
  ];

  const handleNav = (key: NavSection) => {
    onSelectSection(key);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-navy text-white">
      <div className="px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gold/20 border border-gold/40 flex items-center justify-center text-gold shrink-0">
            <Landmark className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-serif text-base font-semibold tracking-tight truncate">
              {settings?.orgName || 'RCI Programme'}
            </div>
            <div className="text-[11px] text-white/65 font-mono tabular-nums">
              Annual Planner · {settings?.programmeYear || 2027}
            </div>
          </div>
        </div>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNav(item.key)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white/12 text-white border border-white/15'
                  : 'text-white/75 hover:text-white hover:bg-white/8 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-gold' : 'text-white/60'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                    item.badgeTone === 'warn'
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-gold/25 text-amber-100'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate">
            {profile.displayName}
          </div>
          <div className="text-[11px] text-gold truncate mt-0.5">
            {ROLE_LABELS[profile.role]}
          </div>
          {scopeLabel && (
            <div className="text-[11px] text-white/60 truncate mt-0.5">
              {scopeLabel}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white/85 bg-white/8 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="screen-only hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="screen-only fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-72 max-w-[82vw] h-full shadow-2xl relative">
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 z-10 p-1.5 text-white/80 hover:text-white rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-ink/45 cursor-default"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="screen-only sticky top-0 z-30 h-16 bg-surface border-b border-line px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-ink-muted hover:text-ink rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-semibold text-ink truncate">
                {SECTION_TITLES[activeSection]}
              </div>
              <div className="hidden sm:block text-xs text-ink-muted truncate">
                {settings?.nationalBodyName || settings?.orgName || 'Programme Management System'} ·{' '}
                {ROLE_LABELS[profile.role]}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectSection('notifications')}
              aria-label="Open notifications"
              className="relative p-2 text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-lg transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-gold" />
              )}
            </button>

            {canManageAny && onQuickAdd && (
              <button
                type="button"
                onClick={onQuickAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-navy hover:bg-navy-deep rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Add event</span>
                <span className="sm:hidden">Add</span>
              </button>
            )}
          </div>
        </header>

        <main className="screen-only flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
        <AppFooter />
      </div>
    </div>
  );
}
