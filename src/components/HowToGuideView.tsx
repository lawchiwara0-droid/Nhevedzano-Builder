import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Flag,
  History,
  Info,
  Lock,
  PlayCircle,
  Plus,
  Printer,
  Search,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { NavSection, UserRole } from '../types/programme';

interface HowToGuideViewProps {
  isAuthenticated: boolean;
  userRole?: UserRole;
  onNavigate: (section: NavSection) => void;
  onStartTour: () => void;
  onExit?: () => void;
  exitLabel?: string;
}

interface GuideSectionMeta {
  id: string;
  number: string;
  title: string;
  summary: string;
  keywords: string;
}

const GUIDE_SECTIONS: GuideSectionMeta[] = [
  {
    id: 'getting-started',
    number: '01',
    title: 'Getting Started',
    summary: 'Dashboard layout, organisational hierarchy, role assignment, and visibility rules.',
    keywords:
      'dashboard overview hierarchy national rangano huru congregation role assignment viewer visibility sign in google',
  },
  {
    id: 'national-programme',
    number: '02',
    title: 'Working with the National Master Programme',
    summary: 'Entering official national dates, publishing snapshots, and how lower levels access them.',
    keywords:
      'national master programme add event publish snapshot version incorporate official dates lock read only',
  },
  {
    id: 'rangano-huru-programme',
    number: '03',
    title: 'Creating a Rangano Huru Programme',
    summary: 'Reviewing national commitments, adding regional events, reserving dates, and publishing.',
    keywords:
      'rangano huru regional programme incorporate national reserve dates conflict preview publish member congregations',
  },
  {
    id: 'congregational-programme',
    number: '04',
    title: 'Creating a Congregational Programme',
    summary: 'Starting a local programme, editing events, setting flexibility, and publishing.',
    keywords:
      'congregation local programme create edit cancel fixed preferred flexible incorporate save publish',
  },
  {
    id: 'intelligent-scheduling',
    number: '05',
    title: 'Intelligent Scheduling',
    summary: 'Step-by-step conflict detection using the Danda Congregation 15 March 2027 example.',
    keywords:
      'intelligent scheduling conflict detection danda congregation 15 march 2027 leadership conference youth fellowship alternative dates approval never automatic demo',
  },
  {
    id: 'managing-conflicts',
    number: '06',
    title: 'Managing Conflicts',
    summary: 'Available, reserved, and conflicting dates, flexibility settings, and resolution tracking.',
    keywords:
      'managing conflicts available reserved conflicting dates fixed preferred flexible approve authorise reject keep pending resolved',
  },
  {
    id: 'reports-distribution',
    number: '07',
    title: 'Reports and Programme Distribution',
    summary: 'Printing, saving PDFs, exporting CSV and .ics calendars, sharing links, and report types.',
    keywords:
      'reports print pdf export csv ics calendar google outlook apple share link monthly summary upcoming change history footer lawson chiwara',
  },
  {
    id: 'roles-permissions',
    number: '08',
    title: 'User Roles and Permissions',
    summary: 'Responsibilities and database-enforced access across all four user roles.',
    keywords:
      'roles permissions national administrator rangano huru administrator congregation administrator general member viewer rbac security',
  },
  {
    id: 'data-management',
    number: '09',
    title: 'Data Management',
    summary: 'Cloud Firestore synchronisation, exports, backup status, and immutable version history.',
    keywords:
      'data management cloud firestore sync synchronisation backup export restore csv ics version history audit log immutable',
  },
  {
    id: 'leagues-sungano',
    number: '10',
    title: 'National Leagues & Sungano Registry',
    summary: 'All seven official church organisations, independent hierarchies, unit contacts, linked events, and Coverage Dashboard.',
    keywords:
      'leagues sungano varume madzimai vakomana vasikana chiedza chenyika christian couples league sunday school children ministries coverage dashboard hierarchy units contacts',
  },
  {
    id: 'import-centre',
    number: '11',
    title: 'Import Centre & Nhevedzano Builder',
    summary: 'Uploading PDF/Word/Excel/CSV/TXT files, OCR extraction, duplicate resolution, Import History, and chronological Nhevedzano view.',
    keywords:
      'import centre upload pdf docx word excel xlsx xls csv txt ocr scanned duplicate detection preview review history nhevedzano builder public holidays school terms',
  },
  {
    id: 'navigation-tabs',
    number: '12',
    title: 'Complete Navigation Tab Guide',
    summary: 'Every sidebar tab explained in order, including its purpose and who can view or edit it.',
    keywords:
      'tabs navigation menu sidebar dashboard master calendar conflict dashboard national programme rangano huru congregations leagues sungano nhevedzano builder import centre notifications reports exports scheduling demo how to use administration',
  },
  {
    id: 'first-admin-setup',
    number: '13',
    title: 'First-Time Administrator Setup',
    summary: 'Step-by-step launch checklist for the initial National Administrator from sign-in to the first Nhevedzano.',
    keywords:
      'first administrator owner setup launch register rangano huru sungano congregations assign roles import national programme build first nhevedzano',
  },
];

function Callout({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn';
  title: string;
  children: React.ReactNode;
}) {
  const styles =
    tone === 'warn'
      ? 'bg-amber-tint border-gold-border text-amber-warn'
      : 'bg-navy-tint/65 border-line-strong text-navy';
  return (
    <div className={`rounded-lg border p-4 text-xs sm:text-sm leading-relaxed ${styles}`}>
      <div className="flex items-start gap-2.5">
        {tone === 'warn' ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <div className="font-semibold">{title}</div>
          <div className="mt-1 text-ink">{children}</div>
        </div>
      </div>
    </div>
  );
}

function StepList({ items }: { items: Array<{ heading: string; detail: string }> }) {
  return (
    <ol className="space-y-3">
      {items.map((item, idx) => (
        <li key={idx} className="flex items-start gap-3">
          <span className="w-6 h-6 rounded-md bg-navy-tint text-navy font-mono text-xs font-semibold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
            {idx + 1}
          </span>
          <div className="min-w-0 text-sm leading-relaxed">
            <span className="font-semibold text-ink">{item.heading}:</span>{' '}
            <span className="text-ink-muted">{item.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowToGuideView({
  isAuthenticated,
  userRole,
  onNavigate,
  onStartTour,
  onExit,
  exitLabel,
}: HowToGuideViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(['getting-started', 'intelligent-scheduling'])
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleSections = useMemo(() => {
    if (!normalizedQuery) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(normalizedQuery) ||
        s.summary.toLowerCase().includes(normalizedQuery) ||
        s.keywords.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const toggleSection = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(new Set(GUIDE_SECTIONS.map((s) => s.id)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  const jumpToSection = (id: string) => {
    setExpandedIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const renderSectionLink = (
    target: NavSection,
    label: string,
    alwaysAvailable = false
  ) => {
    const enabled = isAuthenticated || alwaysAvailable;
    if (!enabled) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign in with Google to open {label}</span>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onNavigate(target)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg transition-colors whitespace-nowrap cursor-pointer"
      >
        <span>{label}</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    );
  };

  const renderBody = (id: string) => {
    switch (id) {
      case 'getting-started':
        return (
          <div className="space-y-5">
            {/* Hierarchy Visual Diagram */}
            <div className="rounded-lg border border-line bg-canvas/60 p-4 sm:p-5">
              <div className="text-xs font-semibold text-ink mb-3">
                Organisational Authority Structure
              </div>
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                <div className="flex-1 rounded-lg bg-navy text-white p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Level 1 · RCI National</span>
                  </div>
                  <p className="mt-1 text-xs text-white/80">
                    Sets and publishes the official 2027 Master Programme. Cannot be altered by lower levels.
                  </p>
                </div>
                <div className="flex justify-center text-ink-subtle shrink-0">
                  <ArrowRight className="w-4 h-4 hidden md:block" aria-hidden="true" />
                  <ArrowDown className="w-4 h-4 md:hidden" aria-hidden="true" />
                </div>
                <div className="flex-1 rounded-lg bg-gold-tint border border-gold-border p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold-deep">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Level 2 · Rangano Huru</span>
                  </div>
                  <p className="mt-1 text-xs text-ink">
                    Incorporates National dates, adds regional events, and publishes to member congregations.
                  </p>
                </div>
                <div className="flex justify-center text-ink-subtle shrink-0">
                  <ArrowRight className="w-4 h-4 hidden md:block" aria-hidden="true" />
                  <ArrowDown className="w-4 h-4 md:hidden" aria-hidden="true" />
                </div>
                <div className="flex-1 rounded-lg bg-cong-tint border border-cong-border p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cong">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Level 3 · Congregation</span>
                  </div>
                  <p className="mt-1 text-xs text-ink">
                    Aligns local activities with National and Rangano Huru dates while managing local planning.
                  </p>
                </div>
              </div>
            </div>

            <StepList
              items={[
                {
                  heading: 'Sign in with Google',
                  detail:
                    'Use the Continue with Google button on the sign-in screen. Your account connects securely to Cloud Firestore.',
                },
                {
                  heading: 'Understand your Dashboard',
                  detail:
                    'The Dashboard displays live counts for National, Rangano Huru, Congregational, and pending conflict items, alongside upcoming events, important announcements, and recent programme changes (for administrators).',
                },
                {
                  heading: 'Check your assigned organisational role',
                  detail:
                    'For security, every new account starts as General Member / Viewer. Users cannot self-select administrative roles; a National Administrator assigns your role and Rangano Huru or Congregation scope inside Administration.',
                },
                {
                  heading: 'Understand programme visibility',
                  detail:
                    'Everyone sees published National dates. Rangano Huru and Congregation administrators see their own unit programmes and related upper-level dates. National Administrators can view all organisational levels.',
                },
              ]}
            />

            <Callout tone="info" title="New to the app? Practise first without signing in">
              Use the <strong>Scheduling Demo</strong> to test conflict detection and rescheduling using isolated sample data before working on live church records.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('dashboard', 'Open Dashboard')}
              {renderSectionLink('calendar', 'Open Master Calendar')}
              {userRole === 'national_admin' && renderSectionLink('admin', 'Open Administration')}
            </div>
          </div>
        );

      case 'national-programme':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Open National Programme',
                  detail:
                    'Select National Programme from the sidebar (or tap the menu icon on mobile). Only National Administrators can add, edit, cancel, or publish events here.',
                },
                {
                  heading: 'Enter official 2027 dates',
                  detail:
                    'Click Add event and fill in the title, start and end dates, optional start and end times, venue, organising body, responsible person, category, target participants, preparation requirements, notes, status, and flexibility.',
                },
                {
                  heading: 'Publish the Master Programme',
                  detail:
                    'Click Publish programme, add a brief publication summary (for example: "Approved 2027 Synod dates released"), and click Confirm & publish. This increments the master version number, archives an immutable snapshot, and notifies lower levels.',
                },
                {
                  heading: 'How lower levels access National dates',
                  detail:
                    'Published National events appear read-only in the Master Calendar and inside the "Available published upper-level events to incorporate" panel for Rangano Huru and Congregation administrators.',
                },
              ]}
            />

            <Callout tone="info" title="Practical example">
              When National Leadership publishes the <strong>Annual General Synod</strong> with flexibility set to <strong>Fixed</strong>, every Rangano Huru and Congregation sees it on the Master Calendar and receives a notification—but cannot edit or delete the national entry.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('national', 'Open National Programme')}
            </div>
          </div>
        );

      case 'rangano-huru-programme':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Review National commitments first',
                  detail:
                    'Open Rangano Huru from the sidebar. The panel at the top lists published National events you have not yet adopted. Click Incorporate to create a linked copy in your regional programme with your own local notes.',
                },
                {
                  heading: 'Create Rangano Huru events',
                  detail:
                    'Click Add event to schedule regional conventions, leadership meetings, or training dates. Assign your Rangano Huru unit and choose whether the event date is Fixed, Preferred date, or Flexible.',
                },
                {
                  heading: 'Check for overlapping dates before saving',
                  detail:
                    'While filling out the event form, the scheduler checks your chosen dates against existing National, Rangano Huru, and Congregational entries. Any clash is shown immediately before you save.',
                },
                {
                  heading: 'Publish to member congregations',
                  detail:
                    'Once regional dates are ready, click Publish programme and confirm. Member congregations receive an update notification and can immediately incorporate your published dates into their local calendars.',
                },
              ]}
            />

            <Callout tone="warn" title="Authority safeguard">
              Incorporating a National event creates an independent linked copy in your Rangano Huru programme. Editing your local copy notes never modifies the National Master Programme.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('rh', 'Open Rangano Huru Programme')}
            </div>
          </div>
        );

      case 'congregational-programme':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Start your local programme',
                  detail:
                    'Open Congregations from the sidebar. Your assigned Rangano Huru and Congregation are selected automatically for Congregation Administrators.',
                },
                {
                  heading: 'Incorporate National and Rangano Huru dates',
                  detail:
                    'Review the "Available published upper-level events to incorporate" panel and click Incorporate on applicable dates so they sit cleanly inside your local schedule.',
                },
                {
                  heading: 'Add and edit local activities',
                  detail:
                    'Click Add event to plan fellowship gatherings, conferences, youth days, or outreach. Click any row in the event table to open its details, edit it, or mark it Cancelled (which preserves history rather than erasing the record).',
                },
                {
                  heading: 'Set scheduling flexibility on every event',
                  detail:
                    'Mark non-negotiable events as Fixed, preferred dates that may shift as Preferred date, and easily movable events as Flexible.',
                },
                {
                  heading: 'Save and publish the local programme',
                  detail:
                    'Events save directly to Cloud Firestore when you submit the form. When your annual plan is approved, click Publish programme to archive a version snapshot and share the direct view link with congregation members.',
                },
              ]}
            />

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('congregation', 'Open Congregations Programme')}
            </div>
          </div>
        );

      case 'intelligent-scheduling':
        return (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              The Intelligent Programme Scheduling engine continuously compares events across National, Rangano Huru, and Congregation calendars whenever dates are created, edited, or published.
            </p>

            {/* Practical Conflict Workflow Illustration */}
            <div className="rounded-lg border border-line bg-canvas/60 p-4 sm:p-5 space-y-4">
              <div className="text-xs font-semibold text-ink">
                Practical Example: Danda Congregation vs Rangano Huru (15 March 2027)
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-surface border border-line p-3.5 space-y-1.5">
                  <div className="font-mono font-semibold text-amber-warn">Step A · Conflict detected</div>
                  <div className="font-semibold text-ink">15 March 2027 overlap</div>
                  <p className="text-ink-muted leading-relaxed">
                    Rangano Huru claims <strong>15 March</strong> for its <strong>Leadership Conference</strong>. Danda Congregation already scheduled <strong>Youth Fellowship</strong> on the same date.
                  </p>
                </div>

                <div className="rounded-lg bg-surface border border-line p-3.5 space-y-1.5">
                  <div className="font-mono font-semibold text-navy">Step B · Alternatives ranked</div>
                  <div className="font-semibold text-ink">Conflict-free dates searched</div>
                  <p className="text-ink-muted leading-relaxed">
                    The engine checks within <strong>±84 days</strong>, excludes dates occupied by National, Rangano Huru, or Danda events (such as 22 Mar, 28 Mar, and 10 Apr), preserves duration, and ranks options by weekday and spacing.
                  </p>
                </div>

                <div className="rounded-lg bg-surface border border-line p-3.5 space-y-1.5">
                  <div className="font-mono font-semibold text-cong">Step C · Approved &amp; recorded</div>
                  <div className="font-semibold text-ink">Explicit confirmation required</div>
                  <p className="text-ink-muted leading-relaxed">
                    The administrator selects a ranked date and confirms the move. Both the calendar and change log update immediately with the original date, new date, and reason.
                  </p>
                </div>
              </div>
            </div>

            <StepList
              items={[
                {
                  heading: 'See why the conflict occurred',
                  detail:
                    'Each conflict card places the affected event and the claiming upper-level event side by side, showing dates, duration, flexibility level, and the exact reason they overlap.',
                },
                {
                  heading: 'Review ranked alternative dates',
                  detail:
                    'Suggested dates are guaranteed free of clashes across National, Rangano Huru, and the affected congregation while matching the event duration.',
                },
                {
                  heading: 'Approve a suggested date (or keep the original)',
                  detail:
                    'Click Approve (or Authorise for Fixed events) next to your preferred alternative, or add a note and click Reject & keep original date to retain the current date.',
                },
                {
                  heading: 'Audit record is saved automatically',
                  detail:
                    'Every approval or rejection records the original date, chosen date, decision note, administrator name, and timestamp inside Conflict Resolution history and Programme Change History.',
                },
              ]}
            />

            <Callout tone="warn" title="Never moved automatically">
              The application <strong>never</strong> relocates an event automatically without administrator approval. Local administrative control is always respected.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('demo', 'Try Interactive Scheduling Demo', true)}
              {renderSectionLink('conflicts', 'Open Conflict Dashboard')}
            </div>
          </div>
        );

      case 'managing-conflicts':
        return (
          <div className="space-y-5">
            {/* Visual Legend of Date States */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-surface border border-line p-3.5">
                <div className="font-semibold text-cong">Available date</div>
                <p className="mt-1 text-ink-muted leading-relaxed">
                  No National, Rangano Huru, or conflicting local events occupy the date. Safe to propose for new activities or rescheduling.
                </p>
              </div>
              <div className="rounded-lg bg-navy-tint border border-line-strong p-3.5">
                <div className="font-semibold text-navy">Reserved date</div>
                <p className="mt-1 text-ink-muted leading-relaxed">
                  Claimed by a published National or Rangano Huru commitment (shown in Navy or Gold on the Master Calendar).
                </p>
              </div>
              <div className="rounded-lg bg-amber-tint border border-gold-border p-3.5">
                <div className="font-semibold text-amber-warn">Conflicting date</div>
                <p className="mt-1 text-ink-muted leading-relaxed">
                  Two or more active events overlap. Marked with a warning triangle on calendars, tables, and the Conflict Dashboard.
                </p>
              </div>
            </div>

            {/* Flexibility Comparison Table */}
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-surface-subtle text-[11px] font-semibold text-ink-muted border-b border-line">
                  <tr>
                    <th className="py-2.5 px-4">Flexibility</th>
                    <th className="py-2.5 px-4">Meaning</th>
                    <th className="py-2.5 px-4">Conflict behaviour</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-crimson whitespace-nowrap">Fixed</td>
                    <td className="py-2.5 px-4 text-ink-muted">Cannot be rescheduled without explicit authorisation.</td>
                    <td className="py-2.5 px-4 text-ink-muted">Displays a lock notice and requires an extra confirmation prompt before moving.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-gold-deep whitespace-nowrap">Preferred date</td>
                    <td className="py-2.5 px-4 text-ink-muted">Preferred, but negotiable if a higher-level conflict arises.</td>
                    <td className="py-2.5 px-4 text-ink-muted">Flagged for review with ranked alternatives; admin approves or retains date.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-cong whitespace-nowrap">Flexible</td>
                    <td className="py-2.5 px-4 text-ink-muted">May be considered for alternative dates when conflicts occur.</td>
                    <td className="py-2.5 px-4 text-ink-muted">Prioritised first for rescheduling when overlapping a higher-level commitment.</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <StepList
              items={[
                {
                  heading: 'Filter outstanding conflicts',
                  detail:
                    'On the Conflict Dashboard, use the Pending, Resolved, and All tabs plus the conflict type selector (National vs Rangano Huru, Rangano Huru vs Congregation, National vs Congregation, or Same-organisation overlap).',
                },
                {
                  heading: 'Review decision records',
                  detail:
                    'Switch to the Resolved tab to verify previously approved moves and retained original dates along with who made each decision.',
                },
              ]}
            />

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('conflicts', 'Open Conflict Dashboard')}
            </div>
          </div>
        );

      case 'reports-distribution':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Generate a report',
                  detail:
                    'Open Reports & Exports and choose from: National annual report, Rangano Huru report, Congregational report, Monthly summary, Upcoming activities, or Programme change report (administrators only). Filter by Rangano Huru or Congregation when needed.',
                },
                {
                  heading: 'Print programmes or save as PDF',
                  detail:
                    'Click Print / PDF. Your browser opens a clean A4 print-optimised report sheet. Choose your printer for paper copies, or choose "Save as PDF" as the destination to download a PDF file.',
                },
                {
                  heading: 'Export calendar data (.ics)',
                  detail:
                    'On event-based reports, click Export .ics to download a standard calendar file compatible with Google Calendar, Apple Calendar, and Microsoft Outlook.',
                },
                {
                  heading: 'Export spreadsheets (CSV)',
                  detail:
                    'Click Export CSV on any report type—including Monthly summary and Change history—to open and archive records in Excel or Google Sheets.',
                },
                {
                  heading: 'Share published programmes',
                  detail:
                    'Inside National Programme, Rangano Huru, or Congregations, click Share link to copy a direct link to that programme view. Recipients sign in with Google to view published dates according to their permissions.',
                },
              ]}
            />

            <Callout tone="info" title="Printed attribution">
              Every printed programme and saved PDF automatically includes the permanent attribution footer <strong>&copy; 2026 | By Lawson Chiwara</strong>.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('reports', 'Open Reports & Exports')}
            </div>
          </div>
        );

      case 'roles-permissions':
        return (
          <div className="space-y-5">
            <p className="text-sm text-ink-muted leading-relaxed">
              Permissions are enforced in Cloud Firestore security rules—not only in the interface—so unauthorised edits are blocked at the database layer.
            </p>

            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-surface-subtle text-[11px] font-semibold text-ink-muted border-b border-line">
                  <tr>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Key Responsibilities &amp; Permissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  <tr>
                    <td className="py-3 px-4 font-semibold text-navy align-top whitespace-nowrap">
                      National Administrator
                    </td>
                    <td className="py-3 px-4 text-ink-muted leading-relaxed">
                      Creates, edits, cancels, and publishes the National Master Programme; views all Rangano Huru and Congregation programmes; configures organisation settings, units, and user roles; posts national announcements; views all reports and change histories.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-gold-deep align-top whitespace-nowrap">
                      Rangano Huru Administrator
                    </td>
                    <td className="py-3 px-4 text-ink-muted leading-relaxed">
                      Views the National Master Programme; manages and publishes their Rangano Huru annual programme; incorporates National dates; adds member congregations within their unit; reviews conflicts and member congregation programmes; posts R/H announcements.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-cong align-top whitespace-nowrap">
                      Congregation Administrator
                    </td>
                    <td className="py-3 px-4 text-ink-muted leading-relaxed">
                      Views published National and parent Rangano Huru dates; creates, edits, cancels, and publishes their local congregation programme; sets event flexibility; approves or rejects suggested conflict moves for their congregation; posts local announcements.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-ink align-top whitespace-nowrap">
                      General Member / Viewer
                    </td>
                    <td className="py-3 px-4 text-ink-muted leading-relaxed">
                      Default role for new accounts. Views published programmes, browses the Master Calendar, reads notifications and announcements, and prints or exports reports (except Change History). Cannot create, edit, cancel, or publish events.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Shield className="w-4 h-4 text-navy shrink-0" aria-hidden="true" />
              <span>Need a role update? Contact your National Administrator to update your scope in Administration.</span>
            </div>
          </div>
        );

      case 'data-management':
        return (
          <div className="space-y-5">
            {/* Simple Sync & Version Snapshot Diagram */}
            <div className="rounded-lg border border-line bg-canvas/60 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4 text-xs">
              <div className="flex items-center gap-2.5 flex-1">
                <Cloud className="w-5 h-5 text-navy shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-ink">Cloud Firestore Storage</div>
                  <div className="text-ink-muted">All official events, settings, announcements, and conflict decisions sync directly to the cloud.</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-ink-subtle hidden sm:block shrink-0" aria-hidden="true" />
              <div className="flex items-center gap-2.5 flex-1">
                <History className="w-5 h-5 text-gold-deep shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-ink">Immutable Version Snapshots</div>
                  <div className="text-ink-muted">Every published programme saves a read-only numbered version you can inspect anytime.</div>
                </div>
              </div>
            </div>

            <StepList
              items={[
                {
                  heading: 'Cloud synchronisation',
                  detail:
                    'When signed in, every saved event, role update, announcement, and conflict resolution is written directly to Cloud Firestore. Refreshing the workspace loads the latest authorised records for your role.',
                },
                {
                  heading: 'Exporting offline copies',
                  detail:
                    'Use Reports & Exports to download CSV spreadsheets, .ics calendar files, or print-ready PDFs for offline distribution and archival copies.',
                },
                {
                  heading: 'Viewing programme version history',
                  detail:
                    'Open National Programme, Rangano Huru, or Congregations and click Versions to browse every previously published snapshot, including publication summary, event count, author, timestamp, and archived event list.',
                },
              ]}
            />

            <Callout tone="warn" title="Current backup and restore capability">
              Automated one-click JSON backup and in-app restore are <strong>not currently implemented</strong> in this version. To keep external records, export CSV, .ics, or PDF files regularly from <strong>Reports &amp; Exports</strong>. Live records are protected inside Cloud Firestore with immutable audit logs and published version snapshots.
            </Callout>

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('reports', 'Open Reports & Exports')}
            </div>
          </div>
        );

      case 'leagues-sungano':
        return (
          <div className="space-y-5">
            <div className="rounded-lg border border-line bg-canvas/60 p-4 text-xs sm:text-sm space-y-2">
              <div className="font-semibold text-ink">
                Official RCI National Leagues &amp; Organisations (7)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-ink-muted">
                <span>1. Sungano yeVarume</span>
                <span>2. Sungano yeMadzimai</span>
                <span>3. Sungano yeVakomana</span>
                <span>4. Sungano yeVasikana</span>
                <span>5. Chiedza Chenyika</span>
                <span>6. Christian Couples League</span>
                <span className="font-medium text-ink">
                  7. Sunday School (Children&apos;s Ministries)
                </span>
              </div>
            </div>

            <StepList
              items={[
                {
                  heading: 'Initialise & configure independent hierarchies',
                  detail:
                    'National Administrators can click Initialise 7 official leagues once to save them to Cloud Firestore, then configure each organisation’s hierarchy independently (for example, National → Rangano Huru → Sungano → Congregations, or National → Rangano Huru → Congregations) with its own custom local unit label and national leadership contacts.',
                },
                {
                  heading: 'Manage Rangano Huru, Sungano, and local units',
                  detail:
                    'Open the Units tab inside any selected organisation to record representation, leaders, phone/email contacts, and local programme planning status.',
                },
                {
                  heading: 'Link programme events to a league',
                  detail:
                    'When creating or editing any National, Rangano Huru, or Congregational event, choose an optional National league / organisation and Sungano / local unit. Linked events appear inside that organisation’s Programme tab and export directly to CSV or .ics.',
                },
                {
                  heading: 'Monitor readiness in the Coverage Dashboard',
                  detail:
                    'Switch to the Coverage Dashboard tab to track received programmes, submitted programmes, completed planning percentages, organisations not yet covered, outstanding activities, and unresolved scheduling conflicts across Rangano Huru.',
                },
              ]}
            />

            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('leagues', 'Open Leagues & Sungano Registry')}
            </div>
          </div>
        );

      case 'import-centre':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Choose organisational classification & upload files',
                  detail:
                    'Open Import Centre, select whether the document belongs to National, Rangano Huru, Sungano / League, Congregation, Public Holidays, or School Terms, then upload up to 5 PDF, Word (.docx), Excel (.xlsx/.xls), CSV, TXT, or scanned image files.',
                },
                {
                  heading: 'Extract & review before importing',
                  detail:
                    'Click Extract information to parse dates, event titles, venues, responsible organisations, public holidays, and school terms (preserving Shona names verbatim). Review the editable table, fix any flagged entries, and resolve possible duplicates by skipping, updating, or importing separately.',
                },
                {
                  heading: 'Approve as drafts — never auto-published',
                  detail:
                    'Imported records enter your programme as Proposed or Pending approval, create immutable audit logs, and update league coverage receipt automatically where applicable.',
                },
                {
                  heading: 'Inspect chronologically in Nhevedzano Builder',
                  detail:
                    'Click View in Nhevedzano after importing to review all events in chronological order with multiple events on the same date preserved, inline conflict warnings, and CSV/.ics/Print exports.',
                },
              ]}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {renderSectionLink('import', 'Open Import Centre')}
              {renderSectionLink('nhevedzano', 'Open Nhevedzano Builder')}
            </div>
          </div>
        );

      case 'navigation-tabs':
        return (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted leading-relaxed">
              The sidebar gives quick access to every tool in the planner. On mobile phones and tablets, tap the menu button in the top-left corner to open the same list.
            </p>
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-surface-subtle text-[11px] font-semibold text-ink-muted border-b border-line">
                  <tr>
                    <th className="py-2.5 px-4 whitespace-nowrap">Tab</th>
                    <th className="py-2.5 px-4">Purpose</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {[
                    {
                      tab: 'Home',
                      purpose: 'Your welcoming starting point with six clear buttons to upload documents, view programmes, manage church groups, or create your Nhevedzano.',
                      access: 'All signed-in users',
                    },
                    {
                      tab: 'AI Programme Assistant',
                      purpose: 'Your digital church programme secretary. Ask in ordinary words to draft your Rangano Huru or Congregation programme, find open dates, check date clashes, or open your Nhevedzano — nothing is saved or published without your approval.',
                      access: 'All signed-in users (saving drafts: Administrators only)',
                    },
                    {
                      tab: 'National Programme',
                      purpose: 'Official RCI National dates, sharing links, and saved copies.',
                      access: 'Read all; edit National Admin only',
                    },
                    {
                      tab: 'Rangano Huru Programme',
                      purpose: 'Regional annual activities, adding National dates, and sharing with member congregations.',
                      access: 'Edit National & assigned R/H Admin',
                    },
                    {
                      tab: 'Sungano & Leagues',
                      purpose: "The 7 church organisations (including Sunday School (Children's Ministries)), their leaders, local groups, activities, and progress.",
                      access: 'View all; edit within your group',
                    },
                    {
                      tab: 'Congregation Programme',
                      purpose: 'Local church activities planned alongside National and Rangano Huru dates.',
                      access: 'Edit National & assigned Congregation Admin',
                    },
                    {
                      tab: 'Upload Documents',
                      purpose: 'Upload PDF, Word, Excel, CSV, text, or clear photos so you can check and add activities without typing everything by hand.',
                      access: 'Administrators only',
                    },
                    {
                      tab: 'Date Clashes',
                      purpose: 'Shows activities sharing the same date, explains that this is not always a problem, and offers free dates if you want to move one.',
                      access: 'Administrators only',
                    },
                    {
                      tab: 'Annual Nhevedzano',
                      purpose: 'Combines National, Rangano Huru, Sungano, and Congregation programmes into one clear schedule to preview, print, or save as PDF.',
                      access: 'All signed-in users',
                    },
                    {
                      tab: 'Help',
                      purpose: 'This easy-to-follow guide with beginner steps and full reference instructions.',
                      access: 'Everyone (even before signing in)',
                    },
                    {
                      tab: 'Full Calendar (More tools)',
                      purpose: 'Month-by-month and full-year calendar view of all church activities.',
                      access: 'All signed-in users',
                    },
                    {
                      tab: 'Notices & Updates (More tools)',
                      purpose: 'Messages when church programmes are shared or updated, plus official notices.',
                      access: 'Read all; post administrators',
                    },
                    {
                      tab: 'Print & Downloads (More tools)',
                      purpose: 'Print-ready handouts, PDF downloads, Excel (CSV) files, and phone calendar files.',
                      access: 'All signed-in users',
                    },
                    {
                      tab: 'Practice Demo (More tools)',
                      purpose: 'Try moving dates safely using sample data from Danda Congregation.',
                      access: 'Everyone (even before signing in)',
                    },
                    {
                      tab: 'Administration',
                      purpose: 'Set up church details, Rangano Huru units, congregations, and leader permissions.',
                      access: 'National Admin (full); R/H Admin (congregations)',
                    },
                  ].map((row) => (
                    <tr key={row.tab}>
                      <td className="py-2.5 px-4 font-semibold text-navy whitespace-nowrap align-top">
                        {row.tab}
                      </td>
                      <td className="py-2.5 px-4 text-ink-muted leading-relaxed">
                        {row.purpose}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink whitespace-nowrap align-top">
                        {row.access}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'first-admin-setup':
        return (
          <div className="space-y-5">
            <StepList
              items={[
                {
                  heading: 'Sign in with the owner Google account',
                  detail:
                    'Click Continue with Google using the verified owner email configured for National Administrator access. Ordinary users always start as General Member / Viewer and cannot elevate themselves.',
                },
                {
                  heading: 'Save organisation details',
                  detail:
                    'Open Administration, review the Initial Administrator Readiness Checklist, enter the official organisation name, national leadership body, programme year (2027), motto, and contact email, then click Save configuration.',
                },
                {
                  heading: 'Register Rangano Huru units',
                  detail:
                    'In Administration under Rangano Huru units, add each regional unit with its name, optional code, and leader name.',
                },
                {
                  heading: 'Initialise the 7 Leagues & Sungano',
                  detail:
                    "Open Leagues & Sungano and click Initialise 7 official leagues once to store Sungano yeVarume, Sungano yeMadzimai, Sungano yeVakomana, Sungano yeVasikana, Chiedza Chenyika, Christian Couples League, and Sunday School (Children's Ministries). Then adjust each league's hierarchy and record its local units.",
                },
                {
                  heading: 'Register member congregations',
                  detail:
                    'Return to Administration and add each local congregation under its parent Rangano Huru unit.',
                },
                {
                  heading: 'Assign administrators',
                  detail:
                    'Ask each regional or local leader to sign in once with Google. They will appear in Administration under User role & permission management. Choose their role (Rangano Huru Administrator, Congregation Administrator, or additional National Administrator), select their assigned unit, and click Save.',
                },
                {
                  heading: 'Import the National Programme',
                  detail:
                    'Open Import Centre, select National (or Public Holidays / School Terms), upload your official documents, review the extracted table carefully, fix any flagged entries or duplicates, and import approved items as drafts.',
                },
                {
                  heading: 'Build and print the first Nhevedzano',
                  detail:
                    'Open Nhevedzano Builder to inspect all dates chronologically (multiple events on the same date stay together), resolve any warnings in Conflict Dashboard, publish official versions from National Programme, and export CSV, .ics, or Print / PDF.',
                },
              ]}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {userRole === 'national_admin' && renderSectionLink('admin', 'Open Administration')}
              {renderSectionLink('leagues', 'Open Leagues & Sungano')}
              {renderSectionLink('import', 'Open Import Centre')}
              {renderSectionLink('nhevedzano', 'Open Nhevedzano Builder')}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-gold tracking-[0.08em] uppercase">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Help &amp; Simple Guides</span>
            </div>
            <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
              Help
            </h1>
            <p className="mt-2 text-sm sm:text-base text-white/85 leading-relaxed">
              Easy step-by-step instructions written in plain English so anyone in the church can plan activities, upload documents, and prepare the annual Nhevedzano.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onStartTour}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-navy bg-gold hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Compass className="w-4 h-4" aria-hidden="true" />
              <span>Take a Quick Tour</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('demo')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
              <span>Try Practice Demo</span>
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-white/85 hover:text-white border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{exitLabel || 'Back'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Six Quick Beginner Topics */}
      <section aria-labelledby="quick-help-heading" className="space-y-4">
        <div>
          <h2 id="quick-help-heading" className="font-serif text-xl sm:text-2xl font-semibold text-ink">
            Quick Beginner Guides
          </h2>
          <p className="text-sm text-ink-muted mt-0.5">
            Tap any topic below to jump straight to the steps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              icon: Compass,
              title: 'How to get started',
              steps: [
                'Sign in with Google and look at your Home screen.',
                'Tap the 6-step guide button to walk through planning.',
                'Everyone can see published church dates safely.',
              ],
              target: 'getting-started',
            },
            {
              icon: Upload,
              title: 'How to upload a programme',
              steps: [
                'Open Upload Documents and tap Upload File.',
                'Pick a PDF, Word, Excel, or clear phone photo.',
                'Check the dates we read before adding them.',
              ],
              target: 'import-centre',
            },
            {
              icon: Plus,
              title: 'How to add activities',
              steps: [
                'Open your Rangano Huru or Congregation programme.',
                'Tap Add Activity and fill in the name, date, and place.',
                'Save it anytime — you can edit it later.',
              ],
              target: 'congregational-programme',
            },
            {
              icon: AlertTriangle,
              title: 'How to resolve date clashes',
              steps: [
                'Open Date Clashes to see activities sharing a date.',
                'Different groups can still meet on the same day.',
                'Pick a suggested free date only if you want to move it.',
              ],
              target: 'managing-conflicts',
            },
            {
              icon: Calendar,
              title: 'How to create a Nhevedzano',
              steps: [
                'Open Annual Nhevedzano from the menu.',
                'Tap GENERATE MY NHEVEDZANO to combine dates.',
                'Review the full year month by month.',
              ],
              target: 'import-centre',
            },
            {
              icon: Printer,
              title: 'How to print and share programmes',
              steps: [
                'Tap Print / Save PDF on your Nhevedzano.',
                'Choose your printer or "Save as PDF".',
                'Use Share link inside a programme to send it to members.',
              ],
              target: 'reports-distribution',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                onClick={() => jumpToSection(card.target)}
                className="text-left bg-surface border border-line hover:border-navy/40 rounded-xl p-5 space-y-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-navy-tint text-navy flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-ink leading-snug">
                    {card.title}
                  </h3>
                </div>
                <ol className="space-y-1.5 text-sm text-ink-muted list-decimal pl-5">
                  {card.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Controls */}
      <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search the guide (e.g. conflict, 15 March, PDF, Fixed, roles, versions)..."
              aria-label="Search How to Use This App guide"
              className="w-full pl-9 pr-9 py-2.5 text-sm text-ink bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear guide search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={expandAll}
              className="px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg whitespace-nowrap cursor-pointer"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg whitespace-nowrap cursor-pointer"
            >
              Collapse all
            </button>
          </div>
        </div>

        {/* Quick Contents Index */}
        {!normalizedQuery && (
          <div className="flex flex-wrap gap-2 pt-3 border-t border-line">
            {GUIDE_SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => jumpToSection(s.id)}
                className="px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-navy bg-canvas hover:bg-navy-tint rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <span className="font-mono text-[11px] text-gold-deep mr-1.5 tabular-nums">
                  {s.number}
                </span>
                <span>{s.title}</span>
              </button>
            ))}
          </div>
        )}

        {normalizedQuery && (
          <div className="text-xs text-ink-muted tabular-nums">
            Showing {visibleSections.length} of {GUIDE_SECTIONS.length} guide sections for &ldquo;{searchQuery.trim()}&rdquo;
          </div>
        )}
      </div>

      {/* Expandable Guide Sections */}
      <div className="space-y-3">
        {visibleSections.length > 0 ? (
          visibleSections.map((section) => {
            const isOpen = Boolean(normalizedQuery) || expandedIds.has(section.id);
            return (
              <section
                key={section.id}
                id={`guide-${section.id}`}
                className="bg-surface border border-line rounded-xl overflow-hidden scroll-mt-20"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`guide-body-${section.id}`}
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-canvas/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-gold-deep tabular-nums shrink-0">
                        {section.number}.
                      </span>
                      <h2 className="font-serif text-lg sm:text-xl font-semibold text-ink">
                        {section.title}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs sm:text-sm text-ink-muted pl-7">
                      {section.summary}
                    </p>
                  </div>
                  <span className="text-ink-subtle shrink-0">
                    {isOpen ? (
                      <ChevronUp className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-5 h-5" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div
                    id={`guide-body-${section.id}`}
                    className="px-5 sm:px-6 pb-6 pt-4 border-t border-line"
                  >
                    {renderBody(section.id)}
                  </div>
                )}
              </section>
            );
          })
        ) : (
          <div className="bg-surface border border-line rounded-xl px-6 py-12 text-center space-y-2">
            <Calendar className="w-7 h-7 text-ink-subtle mx-auto" aria-hidden="true" />
            <h3 className="font-serif text-lg font-semibold text-ink">
              No matching guide sections
            </h3>
            <p className="text-sm text-ink-muted">
              Try searching for terms like &ldquo;conflict&rdquo;, &ldquo;publish&rdquo;, &ldquo;PDF&rdquo;, &ldquo;Fixed&rdquo;, or &ldquo;roles&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
