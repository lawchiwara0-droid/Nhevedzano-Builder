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
  ListOrdered,
  LogOut,
  Menu,
  PlayCircle,
  Plus,
  Settings,
  Sparkles,
  Upload,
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
  dashboard: 'Home',
  wizard: 'Step-by-Step Programme Guide',
  calendar: 'Full Calendar',
  conflicts: 'Possible Date Clashes',
  national: 'National Programme',
  rh: 'Rangano Huru Programme',
  congregation: 'Congregation Programme',
  notifications: 'Notices & Updates',
  reports: 'Print & Downloads',
  admin: 'Administration',
  demo: 'Practice Demo',
  guide: 'Help',
  leagues: 'Sungano & Leagues',
  nhevedzano: 'Annual Nhevedzano',
  import: 'Upload Documents',
  assistant: 'AI Programme Assistant',
};

interface NavItemConfig {
  key: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
  badgeTone?: 'warn' | 'gold';
}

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

  const isMember = profile.role === 'member';
  const showAdmin = profile.role === 'national_admin' || profile.role === 'rh_admin';

  // Familiar primary navigation labels requested for easy church use
  const primaryNav: NavItemConfig[] = [
    { key: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { key: 'assistant', label: 'AI Programme Assistant', icon: Sparkles },
    { key: 'national', label: 'National Programme', icon: Flag },
    { key: 'rh', label: 'Rangano Huru Programme', icon: Users },
    { key: 'leagues', label: 'Sungano & Leagues', icon: Layers },
    ...(!isMember || profile.congregationId
      ? [{ key: 'congregation' as NavSection, label: 'Congregation Programme', icon: Building2 }]
      : []),
    ...(!isMember
      ? [
          { key: 'import' as NavSection, label: 'Upload Documents', icon: Upload },
          {
            key: 'conflicts' as NavSection,
            label: 'Date Clashes',
            icon: AlertTriangle,
            badge: unresolvedConflicts > 0 ? unresolvedConflicts : undefined,
            badgeTone: 'warn' as const,
          },
        ]
      : []),
    { key: 'nhevedzano', label: 'Annual Nhevedzano', icon: ListOrdered },
    { key: 'guide', label: 'Help', icon: BookOpen },
  ];

  const secondaryNav: NavItemConfig[] = [
    { key: 'calendar', label: 'Full Calendar', icon: Calendar },
    {
      key: 'notifications',
      label: 'Notices & Updates',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
      badgeTone: 'gold',
    },
    { key: 'reports', label: 'Print & Downloads', icon: BarChart3 },
    { key: 'demo', label: 'Practice Demo', icon: PlayCircle },
  ];

  const handleNav = (key: NavSection) => {
    onSelectSection(key);
    setMobileOpen(false);
  };

  const renderNavItem = (item: NavItemConfig) => {
    const Icon = item.icon;
    const active = activeSection === item.key;
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => handleNav(item.key)}
        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
          active
            ? 'bg-white/14 text-white'
            : 'text-white/80 hover:text-white hover:bg-white/8'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-gold' : 'text-white/65'}`}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span
            className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded font-semibold shrink-0 ${
              item.badgeTone === 'warn'
                ? 'bg-amber-500/30 text-amber-100'
                : 'bg-gold/30 text-amber-100'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-navy text-white">
      <div className="px-5 py-5 border-b border-white/10">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left w-full cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-gold/20 border border-gold/40 flex items-center justify-center text-gold shrink-0">
            <Landmark className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-serif text-base font-semibold tracking-tight truncate">
              {settings?.orgName || 'RCI Church Planner'}
            </div>
            <div className="text-xs text-white/70 tabular-nums">
              {settings?.programmeYear || 2027} Annual Programme
            </div>
          </div>
        </button>
      </div>

      <nav aria-label="Main menu" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div className="space-y-1">
          {primaryNav.map(renderNavItem)}
        </div>

        <div className="pt-4 border-t border-white/10 space-y-1">
          <div className="px-3 pb-1 text-xs font-medium text-white/55">
            More tools
          </div>
          {secondaryNav.map(renderNavItem)}
        </div>

        {showAdmin && (
          <div className="pt-4 border-t border-white/10 space-y-1">
            <div className="px-3 pb-1 text-xs font-medium text-white/55">
              Setup &amp; settings
            </div>
            {renderNavItem({ key: 'admin', label: 'Administration', icon: Settings })}
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-semibold text-white truncate">
            {profile.displayName}
          </div>
          {profile.email && (
            <div className="text-[11px] font-mono text-white/65 truncate">
              {profile.email}
            </div>
          )}
          <div className="text-xs font-semibold text-gold truncate pt-0.5">
            {ROLE_LABELS[profile.role]}
          </div>
          {scopeLabel && (
            <div className="text-xs text-white/75 truncate">
              {scopeLabel}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-white/90 bg-white/10 hover:bg-white/18 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="screen-only hidden lg:block w-68 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="screen-only fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-76 max-w-[85vw] h-full shadow-2xl relative">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 z-10 p-2 text-white/85 hover:text-white rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close menu backdrop"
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
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-ink-muted hover:text-ink rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-base font-semibold text-ink truncate">
                {SECTION_TITLES[activeSection]}
              </div>
              <div className="hidden sm:block text-xs text-ink-muted truncate">
                {ROLE_LABELS[profile.role]}
                {scopeLabel ? ` · ${scopeLabel}` : ''}
                {profile.email ? ` · ${profile.email}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectSection('guide')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Help</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSection('notifications')}
              aria-label="Open notices and updates"
              className="relative p-2.5 text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-lg transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-gold" />
              )}
            </button>

            {!isMember && onQuickAdd && (
              <button
                type="button"
                onClick={onQuickAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Add Activity</span>
                <span className="sm:hidden">Add</span>
              </button>
            )}
          </div>
        </header>

        <main className="screen-only flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1200px] w-full mx-auto">
          {children}
        </main>
        <AppFooter />
      </div>
    </div>
  );
}
