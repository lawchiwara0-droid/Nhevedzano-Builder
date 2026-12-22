import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  Compass,
  Flag,
  Layers,
  LayoutDashboard,
  PlayCircle,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { NavSection } from '../types/programme';

interface GuidedTourModalProps {
  open: boolean;
  isAuthenticated: boolean;
  canAccessAdmin: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}

interface TourStep {
  key: string;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  section: NavSection;
  sectionLabel: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  availableLoggedOut?: boolean;
}

const TOUR_STEPS: TourStep[] = [
  {
    key: 'dashboard',
    title: 'Welcome to Your Home Screen',
    subtitle: 'Simple buttons to start planning',
    description:
      'Your Home screen gives you six clear buttons for everyday church planning, a gentle reminder if any dates are shared, and a look at what is coming up next.',
    highlights: [
      'Tap Start Step-by-Step Guide to prepare your programme in 6 easy steps.',
      'Only options you have permission to use are shown.',
      'Tap Help anytime in the menu if you get stuck.',
    ],
    section: 'dashboard',
    sectionLabel: 'Open Home',
    icon: LayoutDashboard,
  },
  {
    key: 'calendar',
    title: 'Explore the Master Calendar 2027',
    subtitle: 'Monthly, Annual, and List views',
    description:
      'Switch between Monthly, Annual (12-month overview), and List views to inspect every scheduled activity in one place. Filter by level, status, or search by event title, venue, or coordinator.',
    highlights: [
      'Colour-coded labels distinguish National (Navy), Rangano Huru (Gold), and Congregation (Teal).',
      'Warning triangles flag overlapping dates so you can review them early.',
      'Select any event to view full details, venue, times, and flexibility setting.',
    ],
    section: 'calendar',
    sectionLabel: 'Open Master Calendar',
    icon: Calendar,
  },
  {
    key: 'hierarchy',
    title: 'Manage Programmes by Authority Level',
    subtitle: 'National → Rangano Huru → Congregations',
    description:
      'Each level has its own dedicated workspace: National Programme, Rangano Huru, and Congregations. Lower levels can view and incorporate upper-level published dates without ever overwriting them.',
    highlights: [
      'Click "Incorporate" on a published upper-level event to create a linked copy.',
      'Use "Publish programme" to release an immutable numbered version snapshot.',
      'Click "Versions" to inspect historical published snapshots at any time.',
    ],
    section: 'national',
    sectionLabel: 'Open National Programme',
    icon: Flag,
  },
  {
    key: 'leagues',
    title: 'National Leagues & Sungano Registry',
    subtitle: 'Seven official organisations with independent structures',
    description:
      'Manage Sungano yeVarume, Sungano yeMadzimai, Sungano yeVakomana, Sungano yeVasikana, Chiedza Chenyika, Christian Couples League, and Sunday School (Children’s Ministries) alongside live Rangano Huru coverage tracking.',
    highlights: [
      'Configure each organisation’s administrative hierarchy independently.',
      'Track leadership contacts, local units, and linked events with CSV/.ics export.',
      'Monitor received, submitted, and completed planning coverage in one dashboard.',
    ],
    section: 'leagues',
    sectionLabel: 'Open Leagues & Sungano',
    icon: Layers,
  },
  {
    key: 'import',
    title: 'Upload Documents & Annual Nhevedzano',
    subtitle: 'Bring in existing files and build your yearly schedule',
    description:
      'Already have a church programme saved on your phone or computer? Upload it under Upload Documents, check the dates we read, and combine everything inside Annual Nhevedzano.',
    highlights: [
      'Shona names are kept exactly as written in your document.',
      'Uploaded files are never published until you check and approve them.',
      'Tap GENERATE MY NHEVEDZANO to preview, print, or save a PDF.',
    ],
    section: 'import',
    sectionLabel: 'Open Upload Documents',
    icon: Upload,
  },
  {
    key: 'conflicts',
    title: 'Checking Possible Date Clashes',
    subtitle: 'Nothing is ever moved automatically',
    description:
      'When two church events fall on the same day, Date Clashes lets you review them and see free dates nearby. Two events on the same day are not always a problem if different groups are attending.',
    highlights: [
      'Keep your original date whenever both activities can run side by side.',
      'Pick a suggested free date only if your leaders agree to move it.',
      'Fixed-date events always ask for an extra confirmation.',
    ],
    section: 'conflicts',
    sectionLabel: 'Open Date Clashes',
    icon: AlertTriangle,
  },
  {
    key: 'demo',
    title: 'Practise Safely in Scheduling Demo',
    subtitle: 'Interactive sample data sandbox',
    description:
      'Try the full conflict workflow using the isolated Danda Congregation and Rangano Huru sample scenario. Reserve 15 March 2027, review ranked alternatives, confirm a move, and reset anytime.',
    highlights: [
      'All demo data is clearly labelled SAMPLE DATA and kept out of Cloud Firestore.',
      'Click "Run Scheduling Demo" inside the sandbox for a guided walkthrough.',
      'Available even before signing in so teams can train together.',
    ],
    section: 'demo',
    sectionLabel: 'Launch Scheduling Demo',
    icon: PlayCircle,
    availableLoggedOut: true,
  },
  {
    key: 'reports',
    title: 'Reports, Exports & Programme Sharing',
    subtitle: 'Print / PDF, CSV, .ics calendar, and direct links',
    description:
      'Generate National, Rangano Huru, Congregational, Monthly Summary, Upcoming Activities, and Change History reports. Download spreadsheets, calendar files, or print-ready A4 PDFs.',
    highlights: [
      'Export CSV for spreadsheet editing or offline archival copies.',
      'Export .ics to import events into Google, Apple, or Outlook calendars.',
      'Use Print / PDF to print or save clean A4 handouts with permanent attribution.',
    ],
    section: 'reports',
    sectionLabel: 'Open Reports & Exports',
    icon: BarChart3,
  },
  {
    key: 'notifications',
    title: 'Notifications & Announcements',
    subtitle: 'Keep units informed when schedules change',
    description:
      'Publishing or updating upper-level events creates notifications for affected levels. Administrators can also post normal or important announcements scoped to their level.',
    highlights: [
      'Track unread programme change alerts using the sidebar badge.',
      'Post important notices so they appear directly on the Dashboard.',
      'Mark individual notifications or all notifications as read.',
    ],
    section: 'notifications',
    sectionLabel: 'Open Notifications',
    icon: Bell,
  },
  {
    key: 'admin',
    title: 'Setup & Role Administration',
    subtitle: 'Structure units and enforce permissions',
    description:
      'National Administrators configure organisation details, Rangano Huru units, member congregations, and assign user roles. Rangano Huru Administrators can manage member congregations in their own unit.',
    highlights: [
      'New users sign in as General Member / Viewer until promoted.',
      'Roles and organisational scopes are enforced at the database security level.',
      'The app footer attribution is hardcoded and cannot be removed in settings.',
    ],
    section: 'admin',
    sectionLabel: 'Open Administration',
    icon: Settings,
    adminOnly: true,
  },
];

export function GuidedTourModal({
  open,
  isAuthenticated,
  canAccessAdmin,
  onClose,
  onNavigate,
}: GuidedTourModalProps) {
  const steps = TOUR_STEPS.filter((s) => !s.adminOnly || canAccessAdmin || !isAuthenticated);
  const [stepIndex, setStepIndex] = useState(0);

  if (!open) return null;

  const safeIndex = Math.min(stepIndex, steps.length - 1);
  const step = steps[safeIndex];
  const Icon = step.icon;
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const canOpenTarget = isAuthenticated || Boolean(step.availableLoggedOut);

  const handleClose = () => {
    setStepIndex(0);
    onClose();
  };

  const handleJump = () => {
    setStepIndex(0);
    onClose();
    onNavigate(step.section);
  };

  return (
    <div
      className="screen-only fixed inset-0 z-50 bg-ink/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-tour-title"
    >
      <div className="animate-modal-in w-full max-w-xl bg-surface border border-line rounded-xl shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="bg-navy text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-5 h-5 text-gold shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-gold tabular-nums">
                Guided Tour · Step {safeIndex + 1} of {steps.length}
              </div>
              <div className="text-sm font-semibold truncate">
                RCI Annual Programme Planner
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close guided tour"
            className="p-1.5 text-white/75 hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress strip */}
        <div className="h-1 w-full bg-surface-subtle">
          <div
            className="h-full bg-gold transition-transform origin-left duration-200"
            style={{ transform: `scaleX(${(safeIndex + 1) / steps.length})` }}
          />
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-navy-tint text-navy flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="guided-tour-title"
                className="font-serif text-xl sm:text-2xl font-semibold text-ink leading-tight"
              >
                {step.title}
              </h2>
              <p className="mt-1 text-xs font-medium text-gold-deep">
                {step.subtitle}
              </p>
            </div>
          </div>

          <p className="text-sm text-ink-muted leading-relaxed">
            {step.description}
          </p>

          <ul className="space-y-2 border-t border-b border-line py-4">
            {step.highlights.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-ink">
                <span className="font-mono text-xs font-semibold text-gold-deep tabular-nums mt-0.5 shrink-0">
                  {idx + 1}.
                </span>
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle disabled:opacity-40 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
              {canOpenTarget ? (
                <button
                  type="button"
                  onClick={handleJump}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <span>{step.sectionLabel}</span>
                </button>
              ) : (
                <span className="text-[11px] text-ink-subtle">
                  Sign in with Google to open this section
                </span>
              )}
            </div>

            {isLast ? (
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap cursor-pointer"
              >
                <span>Finish tour</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap cursor-pointer"
              >
                <span>Next step</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
