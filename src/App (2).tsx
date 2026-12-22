import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Check, Loader2, X } from 'lucide-react';
import { AdminSetupView } from './components/AdminSetupView';
import { AIProgrammeAssistantView } from './components/AIProgrammeAssistantView';
import { AppFooter } from './components/AppFooter';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { CalendarView } from './components/CalendarView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ConflictsView } from './components/ConflictsView';
import { DashboardView } from './components/DashboardView';
import { DemoModeView } from './components/DemoModeView';
import { EventDetailModal } from './components/EventDetailModal';
import { EventFormModal } from './components/EventFormModal';
import { GuidedProgrammeWizardView } from './components/GuidedProgrammeWizardView';
import { GuidedTourModal } from './components/GuidedTourModal';
import { HowToGuideView } from './components/HowToGuideView';
import { ImportCentreView } from './components/ImportCentreView';
import { LeaguesRegistryView } from './components/LeaguesRegistryView';
import { LevelProgrammeView } from './components/LevelProgrammeView';
import { NhevedzanoBuilderView } from './components/NhevedzanoBuilderView';
import { SimpleHome } from './components/SimpleHome';
import { NotificationsView } from './components/NotificationsView';
import { PrintReportSheet } from './components/PrintReportSheet';
import { ReportsView } from './components/ReportsView';
import {
  auth,
  isFirebaseConfigured,
  parseReadableError,
  signOutUser,
  testConnection,
} from './firebase';
import {
  approveConflictReschedule,
  createAnnouncement,
  createCongregation,
  createLeagueUnit,
  createProgrammeEvent,
  createRanganoHuru,
  deleteAnnouncement,
  deleteCongregation,
  deleteLeagueUnit,
  deleteProgrammeEvent,
  deleteRanganoHuru,
  ensureUserProfile,
  getOrganizationSettings,
  initialiseOfficialLeagues,
  listAllUsers,
  listCongregations,
  listImportBatches,
  listLeagueCoverage,
  listLeagueUnits,
  listLeagues,
  listProgrammeVersions,
  listRanganoHuru,
  loadReadNotificationIds,
  loadScopedAnnouncements,
  loadScopedAuditLogs,
  loadScopedConflictResolutions,
  loadScopedEvents,
  loadScopedNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  publishProgrammeSnapshot,
  rejectConflictSuggestion,
  saveLeague,
  saveLeagueCoverage,
  saveOrganizationSettings,
  updateLeagueUnit,
  updateProgrammeEvent,
  updateUserRole,
} from './services/programmeService';
import {
  AlternativeDateSuggestion,
  Announcement,
  AssistantProposedItem,
  AuditLog,
  Congregation,
  ConflictResolution,
  EnrichedConflict,
  EventDraftInput,
  EventSourceType,
  ImportBatch,
  League,
  LeagueCoverage,
  LeagueUnit,
  NavSection,
  NotificationRecord,
  OrganizationSettings,
  ProgrammeEvent,
  ProgrammeLevel,
  ProgrammeVersion,
  RanganoHuru,
  ReportType,
  UserProfile,
  UserRole,
} from './types/programme';
import { buildEnrichedConflicts } from './utils/schedulingEngine';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

export default function App() {
  const [connectionStatus, setConnectionStatus] = useState<
    'checking' | 'online' | 'offline' | 'unconfigured'
  >(isFirebaseConfigured ? 'checking' : 'unconfigured');
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authSetupError, setAuthSetupError] = useState<string>('');
  const [refreshingAccess, setRefreshingAccess] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [settings, setSettings] = useState<OrganizationSettings | null>(null);
  const [ranganoHuru, setRanganoHuru] = useState<RanganoHuru[]>([]);
  const [congregations, setCongregations] = useState<Congregation[]>([]);
  const [events, setEvents] = useState<ProgrammeEvent[]>([]);
  const [versions, setVersions] = useState<ProgrammeVersion[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(new Set());
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [resolutions, setResolutions] = useState<ConflictResolution[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [leagueUnits, setLeagueUnits] = useState<LeagueUnit[]>([]);
  const [leagueCoverage, setLeagueCoverage] = useState<LeagueCoverage[]>([]);
  const [importBatches, setImportBatches] = useState<ImportBatch[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const [activeSection, setActiveSection] = useState<NavSection>(() => {
    const param = new URLSearchParams(window.location.search).get('view');
    if (
      param === 'national' ||
      param === 'rh' ||
      param === 'congregation' ||
      param === 'calendar' ||
      param === 'leagues' ||
      param === 'import' ||
      param === 'nhevedzano' ||
      param === 'wizard' ||
      param === 'assistant'
    ) {
      return param;
    }
    return 'dashboard';
  });

  const [toast, setToast] = useState<ToastState | null>(null);
  const [standaloneDemo, setStandaloneDemo] = useState(false);
  const [standaloneGuide, setStandaloneGuide] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [busyConflictKey, setBusyConflictKey] = useState<string | null>(null);
  const [printReportType, setPrintReportType] = useState<ReportType>('national');

  const [selectedEvent, setSelectedEvent] = useState<ProgrammeEvent | null>(null);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    level: ProgrammeLevel;
    existing: ProgrammeEvent | null;
    prefill: Partial<EventDraftInput> | null;
  }>({
    open: false,
    mode: 'create',
    level: 'congregation',
    existing: null,
    prefill: null,
  });

  const [pendingDelete, setPendingDelete] = useState<ProgrammeEvent | null>(null);
  const [pendingCancel, setPendingCancel] = useState<ProgrammeEvent | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Startup connection validation
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    void testConnection().then((status) => setConnectionStatus(status));
  }, []);

  // Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setProfile(null);
        setAuthSetupError('');
        setAuthReady(true);
        return;
      }
      setLoadingWorkspace(true);
      setAuthSetupError('');
      try {
        const userProf = await ensureUserProfile(user);
        setProfile(userProf);
      } catch (err) {
        const msg = parseReadableError(err);
        setAuthSetupError(msg);
        showToast(msg, 'error');
      } finally {
        setAuthReady(true);
        setLoadingWorkspace(false);
      }
    });
    return unsub;
  }, [showToast]);

  const refreshWorkspace = useCallback(
    async (prof: UserProfile) => {
      setLoadingWorkspace(true);
      try {
        const [
          orgSet,
          rhList,
          congList,
          evList,
          annList,
          notifList,
          readIds,
          logsList,
          resList,
          natVers,
          rhVers,
          cgVers,
          leagueList,
          leagueUnitList,
          leagueCovList,
          importBatchList,
        ] = await Promise.all([
          getOrganizationSettings(),
          listRanganoHuru(prof),
          listCongregations(prof),
          loadScopedEvents(prof),
          loadScopedAnnouncements(prof),
          loadScopedNotifications(prof),
          loadReadNotificationIds(prof.uid),
          loadScopedAuditLogs(prof),
          loadScopedConflictResolutions(prof),
          listProgrammeVersions(prof, 'national'),
          listProgrammeVersions(prof, 'rh'),
          listProgrammeVersions(prof, 'congregation'),
          listLeagues(prof),
          listLeagueUnits(prof),
          listLeagueCoverage(prof),
          listImportBatches(prof),
        ]);

        setSettings(orgSet);
        setRanganoHuru(rhList);
        setCongregations(congList);
        setEvents(evList);
        setAnnouncements(annList);
        setNotifications(notifList);
        setReadNotifIds(readIds);
        setAuditLogs(logsList);
        setResolutions(resList);
        setVersions([...natVers, ...rhVers, ...cgVers]);
        setLeagues(leagueList);
        setLeagueUnits(leagueUnitList);
        setLeagueCoverage(leagueCovList);
        setImportBatches(importBatchList);

        if (prof.role === 'national_admin') {
          const users = await listAllUsers();
          setAllUsers(users);
        } else {
          setAllUsers([]);
        }
      } catch (err) {
        showToast(parseReadableError(err), 'error');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (profile) {
      void refreshWorkspace(profile);
    }
  }, [profile, refreshWorkspace]);

  const programmeYear = settings?.programmeYear || 2027;
  const [showFullApp, setShowFullApp] = useState(false);

  // Dynamic conflict evaluation re-runs automatically whenever any event or resolution updates
  const enrichedConflicts = useMemo(
    () => buildEnrichedConflicts(events, resolutions, programmeYear),
    [events, resolutions, programmeYear]
  );

  const unresolvedConflictCount = useMemo(
    () => enrichedConflicts.filter((c) => !c.resolution).length,
    [enrichedConflicts]
  );

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !readNotifIds.has(n.id)).length,
    [notifications, readNotifIds]
  );

  const scopeLabel = useMemo(() => {
    if (!profile) return '';
    if (profile.role === 'national_admin') return 'All organisational levels (National)';
    const rhName = ranganoHuru.find((r) => r.id === profile.rhId)?.name;
    const cgName = congregations.find((c) => c.id === profile.congregationId)?.name;
    if (profile.role === 'rh_admin') {
      return rhName || 'No Rangano Huru assigned yet';
    }
    if (profile.role === 'congregation_admin') {
      if (cgName && rhName) return `${cgName} · ${rhName}`;
      return cgName || rhName || 'No Congregation assigned yet';
    }
    if (cgName && rhName) return `${cgName} · ${rhName}`;
    return cgName || rhName || 'Read-only access';
  }, [profile, ranganoHuru, congregations]);

  const handleRefreshAccess = useCallback(async () => {
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      showToast('Please sign in again with your Google account.', 'error');
      return;
    }
    setRefreshingAccess(true);
    setAuthSetupError('');
    try {
      await currentUser.reload();
      await currentUser.getIdToken(true);
      const refreshed = await ensureUserProfile(currentUser);
      setProfile(refreshed);
      await refreshWorkspace(refreshed);
      showToast(
        refreshed.role === 'national_admin'
          ? 'National Administrator access confirmed.'
          : `Access refreshed. Current role: ${refreshed.role.replace(/_/g, ' ')}.`
      );
    } catch (err) {
      const msg = parseReadableError(err);
      setAuthSetupError(msg);
      showToast(msg, 'error');
    } finally {
      setRefreshingAccess(false);
    }
  }, [refreshWorkspace, showToast]);

  const handleSwitchAccount = useCallback(async () => {
    try {
      await signOutUser();
      setProfile(null);
      setAuthSetupError('');
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    }
  }, [showToast]);

  const openCreateModal = (level?: ProgrammeLevel, rhId?: string, congId?: string) => {
    if (!profile || profile.role === 'member') return;
    const defaultLevel: ProgrammeLevel =
      level ||
      (profile.role === 'national_admin'
        ? 'national'
        : profile.role === 'rh_admin'
          ? 'rh'
          : 'congregation');
    setFormState({
      open: true,
      mode: 'create',
      level: defaultLevel,
      existing: null,
      prefill: {
        rhId: rhId || profile.rhId || '',
        congregationId: congId || profile.congregationId || '',
      },
    });
  };

  const openIncorporateModal = (upperEvent: ProgrammeEvent, targetLevel: ProgrammeLevel) => {
    if (!profile) return;
    setSelectedEvent(null);
    setFormState({
      open: true,
      mode: 'create',
      level: targetLevel,
      existing: null,
      prefill: {
        title: upperEvent.title,
        description: upperEvent.description,
        startDate: upperEvent.startDate,
        endDate: upperEvent.endDate,
        startTime: upperEvent.startTime,
        endTime: upperEvent.endTime,
        venue: upperEvent.venue,
        category: upperEvent.category,
        targetParticipants: upperEvent.targetParticipants,
        preparationRequirements: upperEvent.preparationRequirements,
        notes: `Incorporated from ${upperEvent.level === 'national' ? 'National Master Programme' : 'Rangano Huru programme'}.`,
        status: 'Proposed',
        flexibility: 'fixed',
        parentEventId: upperEvent.id,
        parentEventLevel: upperEvent.level as 'national' | 'rh',
        parentEventTitle: upperEvent.title,
        isInherited: true,
        rhId: profile.rhId || '',
        congregationId: profile.congregationId || '',
      },
    });
  };

  const handleSaveEvent = async (
    draft: EventDraftInput,
    existing?: ProgrammeEvent | null
  ) => {
    if (!profile) return;
    setSavingEvent(true);
    try {
      if (existing) {
        await updateProgrammeEvent(profile, existing, draft);
        showToast('Event updated and conflict engine refreshed.');
      } else {
        await createProgrammeEvent(
          profile,
          draft,
          draft.isInherited ? 'inherited' : 'created'
        );
        showToast(
          draft.isInherited
            ? 'Upper-level event incorporated into your programme.'
            : 'Event created and saved to Cloud Firestore.'
        );
      }
      setFormState((prev) => ({ ...prev, open: false }));
      setSelectedEvent(null);
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    } finally {
      setSavingEvent(false);
    }
  };

  const handleSaveProposedEvents = async (
    items: AssistantProposedItem[],
    targetLevel: ProgrammeLevel,
    rhId: string,
    congregationId: string
  ) => {
    if (!profile || profile.role === 'member') return;
    if (!items.length) return;

    const mapSourceType = (kind: AssistantProposedItem['sourceKind']): EventSourceType => {
      switch (kind) {
        case 'inherited_national':
          return 'national';
        case 'inherited_rh':
          return 'rh';
        case 'league':
          return 'league';
        case 'holiday_term':
          return 'public_holiday';
        default:
          return 'manual';
      }
    };

    const scopeFallback =
      targetLevel === 'national'
        ? 'RCI National'
        : targetLevel === 'rh'
          ? ranganoHuru.find((r) => r.id === rhId)?.name || 'Rangano Huru'
          : congregations.find((c) => c.id === congregationId)?.name || 'Congregation';

    let savedCount = 0;
    let firstError = '';

    for (const item of items) {
      const startDate = item.startDate.trim();
      if (!item.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) continue;
      const endDate =
        item.endDate && /^\d{4}-\d{2}-\d{2}$/.test(item.endDate) && item.endDate >= startDate
          ? item.endDate
          : startDate;
      const isInherited = Boolean(item.parentEventId);

      const draft: EventDraftInput = {
        title: item.title.trim(),
        description: '',
        level: targetLevel,
        rhId: targetLevel === 'national' ? '' : rhId,
        congregationId: targetLevel === 'congregation' ? congregationId : '',
        organisingBody: item.responsibleOrganisation?.trim() || scopeFallback,
        responsiblePerson: '',
        category: item.category || 'Other',
        targetParticipants: '',
        preparationRequirements: '',
        notes: item.rationale || '',
        venue: item.venue?.trim() || '',
        startDate,
        endDate,
        startTime: '',
        endTime: '',
        status: 'Proposed',
        flexibility: item.flexibility || 'preferred',
        parentEventId: item.parentEventId || '',
        parentEventLevel: item.parentEventLevel || '',
        parentEventTitle: isInherited ? item.title.trim() : '',
        isInherited,
        sourceType: mapSourceType(item.sourceKind),
        sourceLabel: item.isDateOfficial
          ? 'AI Assistant (from official record)'
          : 'AI Assistant (suggested date)',
      };

      try {
        await createProgrammeEvent(profile, draft, isInherited ? 'inherited' : 'created');
        savedCount += 1;
      } catch (err) {
        if (!firstError) firstError = parseReadableError(err);
      }
    }

    if (savedCount > 0) {
      showToast(
        `Saved ${savedCount} approved ${savedCount === 1 ? 'activity' : 'activities'} as draft${savedCount === 1 ? '' : 's'}. Review and publish when ready.`
      );
      await refreshWorkspace(profile);
    }
    if (firstError) {
      showToast(firstError, 'error');
    }
  };

  const handleConfirmCancelEvent = async () => {
    if (!profile || !pendingCancel) return;
    try {
      await updateProgrammeEvent(profile, pendingCancel, {
        ...pendingCancel,
        status: 'Cancelled',
      });
      setPendingCancel(null);
      setSelectedEvent(null);
      showToast('Event cancelled and lower levels notified.');
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    }
  };

  const handleConfirmDeleteEvent = async () => {
    if (!profile || !pendingDelete) return;
    try {
      await deleteProgrammeEvent(pendingDelete);
      setPendingDelete(null);
      setSelectedEvent(null);
      showToast('Event deleted.');
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    }
  };

  const handlePublishProgramme = async (
    level: ProgrammeLevel,
    rhId: string,
    congregationId: string,
    scopeName: string,
    summary: string
  ) => {
    if (!profile) return;
    setPublishing(true);
    try {
      const targetEvents = events.filter((e) => {
        if (e.level !== level) return false;
        if (level === 'rh') return e.rhId === rhId;
        if (level === 'congregation') return e.congregationId === congregationId;
        return true;
      });
      const currentVer =
        level === 'national'
          ? settings?.currentNationalVersion || 0
          : level === 'rh'
            ? ranganoHuru.find((r) => r.id === rhId)?.currentVersion || 0
            : congregations.find((c) => c.id === congregationId)?.currentVersion || 0;

      if (level === 'national' && !settings) {
        await saveOrganizationSettings(profile.uid, {
          orgName: 'Reformed Church International',
          nationalBodyName: 'National Leadership',
          programmeYear: 2027,
          allowPublicLinks: true,
          setupCompleted: false,
          currentNationalVersion: 0,
          nationalPublishedAt: '',
        });
      }

      await publishProgrammeSnapshot({
        actor: profile,
        level,
        rhId,
        congregationId,
        scopeName,
        nextVersionNumber: currentVer + 1,
        events: targetEvents,
        summary,
      });
      showToast(`Published ${scopeName} version ${currentVer + 1}.`);
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleApproveReschedule = async (
    conflict: EnrichedConflict,
    suggestion: AlternativeDateSuggestion,
    note: string
  ) => {
    if (!profile) return;
    setBusyConflictKey(conflict.id);
    try {
      await approveConflictReschedule({
        actor: profile,
        conflictKey: conflict.id,
        affectedEvent: conflict.affectedEvent,
        blockingEvent: conflict.blockingEvent,
        newStartDate: suggestion.startDate,
        newEndDate: suggestion.endDate,
        note,
      });
      showToast('Reschedule approved and event moved cleanly.');
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    } finally {
      setBusyConflictKey(null);
    }
  };

  const handleRejectSuggestion = async (conflict: EnrichedConflict, note: string) => {
    if (!profile) return;
    setBusyConflictKey(conflict.id);
    try {
      await rejectConflictSuggestion({
        actor: profile,
        conflictKey: conflict.id,
        affectedEvent: conflict.affectedEvent,
        blockingEvent: conflict.blockingEvent,
        note,
      });
      showToast('Decision recorded. Event kept on original date.');
      await refreshWorkspace(profile);
    } catch (err) {
      showToast(parseReadableError(err), 'error');
    } finally {
      setBusyConflictKey(null);
    }
  };

  const handleShareLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Shareable programme link copied to clipboard.');
    } catch {
      showToast('Could not copy link automatically. Copy it from the address bar.', 'error');
    }
  };

  const handlePrintReport = (type: ReportType) => {
    setPrintReportType(type);
    window.setTimeout(() => window.print(), 120);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col">
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-navy animate-spin" aria-label="Loading application" />
        </div>
        <AppFooter />
      </div>
    );
  }

  if (!isFirebaseConfigured || !profile) {
    if (standaloneDemo) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col">
          <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
            <DemoModeView
              exitLabel="Back to Sign In"
              onExit={() => setStandaloneDemo(false)}
            />
          </div>
          <AppFooter />
        </div>
      );
    }
    if (standaloneGuide) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col">
          <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
            <HowToGuideView
              isAuthenticated={false}
              onNavigate={(sec) => {
                if (sec === 'demo') {
                  setStandaloneGuide(false);
                  setStandaloneDemo(true);
                }
              }}
              onStartTour={() => setTourOpen(true)}
              exitLabel="Back to Sign In"
              onExit={() => setStandaloneGuide(false)}
            />
          </div>
          <AppFooter />
          <GuidedTourModal
            open={tourOpen}
            isAuthenticated={false}
            canAccessAdmin={false}
            onClose={() => setTourOpen(false)}
            onNavigate={(sec) => {
              if (sec === 'demo') {
                setStandaloneGuide(false);
                setStandaloneDemo(true);
              }
            }}
          />
        </div>
      );
    }
    if (authSetupError && auth?.currentUser) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col">
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-lg w-full bg-surface border border-line rounded-xl p-7 sm:p-8 space-y-5 shadow-xs">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gold-deep uppercase tracking-wide">
                  Account Setup Check
                </p>
                <h1 className="font-serif text-2xl font-semibold text-ink">
                  Could not finish loading your account role
                </h1>
                <p className="text-sm text-ink-muted leading-relaxed">
                  You signed in as <span className="font-mono text-xs text-ink">{auth.currentUser.email || 'Google user'}</span>, but saving your profile encountered a permission or connection issue.
                </p>
              </div>
              <div className="rounded-lg bg-crimson-tint border border-red-200 p-3.5 text-xs text-crimson leading-relaxed">
                {authSetupError}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={refreshingAccess}
                  onClick={() => void handleRefreshAccess()}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {refreshingAccess ? 'Checking...' : 'Retry Access Check'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchAccount()}
                  className="px-4 py-2.5 text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
                >
                  Switch Google Account
                </button>
              </div>
            </div>
          </div>
          <AppFooter />
        </div>
      );
    }
    return (
      <AuthGate
        connectionStatus={connectionStatus}
        onOpenDemo={() => setStandaloneDemo(true)}
        onOpenGuide={() => setStandaloneGuide(true)}
      />
    );
  }

  // One simple screen first; the full app stays behind "More".
  if (!showFullApp && profile.role !== 'rh_admin') {
    return (
      <SimpleHome
        role={profile.role}
        year={programmeYear}
        events={events}
        onOpen={(section) => {
          setActiveSection(section);
          setShowFullApp(true);
        }}
        onApprove={() =>
          handlePublishProgramme('national', '', '', 'National', `${programmeYear} dates approved`)
        }
        onSignOut={() => void signOutUser()}
      />
    );
  }

  return (
    <>
      {profile.role !== 'rh_admin' && (
        <button
          type="button"
          className="screen-only fixed bottom-4 right-4 z-40 rounded-full bg-navy px-5 py-3 font-semibold text-white shadow-lg"
          onClick={() => setShowFullApp(false)}
        >
          ⌂ Simple home
        </button>
      )}
      <AppShell
        profile={profile}
        settings={settings}
        activeSection={activeSection}
        unreadNotifications={unreadNotifCount}
        unresolvedConflicts={unresolvedConflictCount}
        scopeLabel={scopeLabel}
        onSelectSection={setActiveSection}
        onSignOut={() => void signOutUser()}
        onQuickAdd={profile.role !== 'member' ? () => openCreateModal() : undefined}
      >
        {loadingWorkspace && events.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-ink-muted">
            <Loader2 className="w-6 h-6 text-navy animate-spin" aria-hidden="true" />
            <span className="text-sm">Synchronising with Cloud Firestore...</span>
          </div>
        ) : (
          <>
            {activeSection === 'dashboard' && (
              <DashboardView
                profile={profile}
                settings={settings}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                announcements={announcements}
                onNavigate={setActiveSection}
                onSelectEvent={setSelectedEvent}
              />
            )}

            {activeSection === 'assistant' && (
              <AIProgrammeAssistantView
                profile={profile}
                year={programmeYear}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                onSaveProposedEvents={handleSaveProposedEvents}
                onNavigate={setActiveSection}
                onToast={showToast}
              />
            )}

            {activeSection === 'wizard' && profile.role !== 'member' && (
              <GuidedProgrammeWizardView
                profile={profile}
                year={programmeYear}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                publishing={publishing}
                onCreateEvent={openCreateModal}
                onIncorporateEvent={openIncorporateModal}
                onSelectEvent={setSelectedEvent}
                onPublishProgramme={handlePublishProgramme}
                onNavigate={setActiveSection}
                onToast={showToast}
              />
            )}

            {activeSection === 'wizard' && profile.role === 'member' && (
              <DashboardView
                profile={profile}
                settings={settings}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                announcements={announcements}
                onNavigate={setActiveSection}
                onSelectEvent={setSelectedEvent}
              />
            )}

            {activeSection === 'calendar' && (
              <CalendarView
                year={programmeYear}
                events={events}
                conflicts={enrichedConflicts}
                onSelectEvent={setSelectedEvent}
              />
            )}

            {activeSection === 'conflicts' && (
              <ConflictsView
                profile={profile}
                conflicts={enrichedConflicts}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                busyKey={busyConflictKey}
                onApproveReschedule={handleApproveReschedule}
                onRejectSuggestion={handleRejectSuggestion}
              />
            )}

            {activeSection === 'national' && (
              <LevelProgrammeView
                level="national"
                profile={profile}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                versions={versions}
                currentVersionNumber={settings?.currentNationalVersion || 0}
                publishing={publishing}
                onCreateEvent={openCreateModal}
                onSelectEvent={setSelectedEvent}
                onIncorporateEvent={openIncorporateModal}
                onPublishProgramme={handlePublishProgramme}
                onShareLink={(url) => void handleShareLink(url)}
              />
            )}

            {activeSection === 'rh' && (
              <LevelProgrammeView
                level="rh"
                profile={profile}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                versions={versions}
                currentVersionNumber={
                  ranganoHuru.find((r) => r.id === profile.rhId)?.currentVersion || 0
                }
                publishing={publishing}
                onCreateEvent={openCreateModal}
                onSelectEvent={setSelectedEvent}
                onIncorporateEvent={openIncorporateModal}
                onPublishProgramme={handlePublishProgramme}
                onShareLink={(url) => void handleShareLink(url)}
              />
            )}

            {activeSection === 'congregation' && (
              <LevelProgrammeView
                level="congregation"
                profile={profile}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                conflicts={enrichedConflicts}
                versions={versions}
                currentVersionNumber={
                  congregations.find((c) => c.id === profile.congregationId)?.currentVersion || 0
                }
                publishing={publishing}
                onCreateEvent={openCreateModal}
                onSelectEvent={setSelectedEvent}
                onIncorporateEvent={openIncorporateModal}
                onPublishProgramme={handlePublishProgramme}
                onShareLink={(url) => void handleShareLink(url)}
              />
            )}

            {activeSection === 'leagues' && (
              <LeaguesRegistryView
                profile={profile}
                year={programmeYear}
                leagues={leagues}
                leagueUnits={leagueUnits}
                leagueCoverage={leagueCoverage}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                events={events}
                conflicts={enrichedConflicts}
                onInitialiseLeagues={async () => {
                  try {
                    const count = await initialiseOfficialLeagues(
                      profile.uid,
                      new Set(leagues.map((l) => l.id))
                    );
                    showToast(
                      count > 0
                        ? `Initialised ${count} official league ${count === 1 ? 'record' : 'records'}.`
                        : 'All 7 official leagues are already initialised.'
                    );
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onSaveLeague={async (league) => {
                  try {
                    await saveLeague(profile.uid, league);
                    showToast(`${league.name} hierarchy and leadership saved.`);
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onCreateLeagueUnit={async (input) => {
                  try {
                    await createLeagueUnit(profile.uid, input);
                    showToast('League unit saved.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onUpdateLeagueUnit={async (unit, updates) => {
                  try {
                    await updateLeagueUnit(unit, updates);
                    showToast('League unit updated.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onDeleteLeagueUnit={async (id) => {
                  try {
                    await deleteLeagueUnit(id);
                    showToast('League unit removed.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onSaveCoverage={async (input) => {
                  try {
                    await saveLeagueCoverage(profile, input);
                    showToast('Coverage tracking updated.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onCreateLeagueEvent={(league, level) => {
                  if (profile.role === 'member') return;
                  const targetLevel: ProgrammeLevel =
                    level ||
                    (profile.role === 'national_admin'
                      ? 'national'
                      : profile.role === 'rh_admin'
                        ? 'rh'
                        : 'congregation');
                  setFormState({
                    open: true,
                    mode: 'create',
                    level: targetLevel,
                    existing: null,
                    prefill: {
                      rhId: targetLevel === 'national' ? '' : profile.rhId || '',
                      congregationId:
                        targetLevel === 'congregation' ? profile.congregationId || '' : '',
                      leagueId: league.id,
                      leagueName: league.name,
                      organisingBody: league.name,
                    },
                  });
                }}
                onSelectEvent={setSelectedEvent}
              />
            )}

            {activeSection === 'nhevedzano' && (
              <NhevedzanoBuilderView
                year={programmeYear}
                events={events}
                conflicts={enrichedConflicts}
                canImport={profile.role !== 'member'}
                onSelectEvent={setSelectedEvent}
                onNavigateToImport={() => setActiveSection('import')}
                onNavigateToConflicts={() => setActiveSection('conflicts')}
                onPrint={() => handlePrintReport('nhevedzano')}
                onShareLink={(url) => void handleShareLink(url)}
              />
            )}

            {activeSection === 'import' && (
              <ImportCentreView
                profile={profile}
                programmeYear={programmeYear}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                leagues={leagues}
                existingEvents={events}
                importBatches={importBatches}
                onRefresh={() => refreshWorkspace(profile)}
                onNavigateToNhevedzano={() => setActiveSection('nhevedzano')}
                onNavigateToConflicts={() => setActiveSection('conflicts')}
                onToast={showToast}
                onRefreshAccess={handleRefreshAccess}
                onSwitchAccount={handleSwitchAccount}
                refreshingAccess={refreshingAccess}
              />
            )}

            {activeSection === 'notifications' && (
              <NotificationsView
                profile={profile}
                notifications={notifications}
                readIds={readNotifIds}
                announcements={announcements}
                onMarkRead={async (nid) => {
                  try {
                    await markNotificationRead(profile.uid, nid);
                    setReadNotifIds((prev) => new Set(prev).add(nid));
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onMarkAllRead={async () => {
                  const unread = notifications.filter((n) => !readNotifIds.has(n.id)).map((n) => n.id);
                  try {
                    await markAllNotificationsRead(profile.uid, unread);
                    setReadNotifIds((prev) => {
                      const next = new Set(prev);
                      unread.forEach((id) => next.add(id));
                      return next;
                    });
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onCreateAnnouncement={async (input) => {
                  try {
                    await createAnnouncement(profile, input);
                    showToast('Announcement posted.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onDeleteAnnouncement={async (id) => {
                  try {
                    await deleteAnnouncement(id);
                    showToast('Announcement deleted.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
              />
            )}

            {activeSection === 'reports' && (
              <ReportsView
                year={programmeYear}
                profile={profile}
                events={events}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                auditLogs={auditLogs}
                onPrintReport={handlePrintReport}
              />
            )}

            {activeSection === 'demo' && (
              <DemoModeView
                exitLabel="Back to Home"
                onExit={() => setActiveSection('dashboard')}
              />
            )}

            {activeSection === 'guide' && (
              <HowToGuideView
                isAuthenticated
                userRole={profile.role}
                onNavigate={setActiveSection}
                onStartTour={() => setTourOpen(true)}
              />
            )}

            {activeSection === 'admin' && (
              <AdminSetupView
                profile={profile}
                settings={settings}
                ranganoHuru={ranganoHuru}
                congregations={congregations}
                leagues={leagues}
                eventsCount={events.length}
                allUsers={allUsers}
                onNavigate={setActiveSection}
                onSaveSettings={async (next) => {
                  try {
                    await saveOrganizationSettings(profile.uid, next);
                    showToast('Organisation settings saved.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onCreateRh={async (input) => {
                  try {
                    await createRanganoHuru(profile.uid, input);
                    showToast('Rangano Huru unit added.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onDeleteRh={async (id) => {
                  try {
                    await deleteRanganoHuru(id);
                    showToast('Rangano Huru unit removed.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onCreateCongregation={async (input) => {
                  try {
                    await createCongregation(profile.uid, input);
                    showToast('Member congregation added.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onDeleteCongregation={async (id) => {
                  try {
                    await deleteCongregation(id);
                    showToast('Congregation removed.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
                onUpdateUserRole={async (uid, updates: { role: UserRole; rhId: string; congregationId: string; displayName: string }) => {
                  try {
                    await updateUserRole(profile, uid, updates);
                    showToast('User permissions updated.');
                    await refreshWorkspace(profile);
                  } catch (err) {
                    showToast(parseReadableError(err), 'error');
                  }
                }}
              />
            )}
          </>
        )}
      </AppShell>

      <PrintReportSheet
        settings={settings}
        reportType={printReportType}
        events={events}
        ranganoHuru={ranganoHuru}
        congregations={congregations}
        auditLogs={auditLogs}
      />

      <EventFormModal
        open={formState.open}
        mode={formState.mode}
        profile={profile}
        initialLevel={formState.level}
        existingEvent={formState.existing}
        prefill={formState.prefill}
        ranganoHuru={ranganoHuru}
        congregations={congregations}
        leagues={leagues}
        leagueUnits={leagueUnits}
        allEvents={events}
        programmeYear={programmeYear}
        saving={savingEvent}
        onSave={(draft, existing) => void handleSaveEvent(draft, existing)}
        onClose={() => setFormState((prev) => ({ ...prev, open: false }))}
      />

      <EventDetailModal
        event={selectedEvent}
        profile={profile}
        ranganoHuru={ranganoHuru}
        congregations={congregations}
        conflicts={enrichedConflicts}
        onClose={() => setSelectedEvent(null)}
        onEdit={(evt) => {
          setSelectedEvent(null);
          setFormState({
            open: true,
            mode: 'edit',
            level: evt.level,
            existing: evt,
            prefill: null,
          });
        }}
        onCancelEvent={(evt) => setPendingCancel(evt)}
        onDeleteEvent={(evt) => setPendingDelete(evt)}
        onIncorporate={(evt) =>
          openIncorporateModal(
            evt,
            profile.role === 'rh_admin' ? 'rh' : 'congregation'
          )
        }
      />

      <ConfirmDialog
        open={pendingCancel !== null}
        title="Cancel programme event?"
        description={
          pendingCancel
            ? `Marking "${pendingCancel.title}" as Cancelled preserves historical records and notifies affected lower levels.`
            : ''
        }
        confirmLabel="Cancel event"
        destructive
        onConfirm={() => void handleConfirmCancelEvent()}
        onCancel={() => setPendingCancel(null)}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete draft event?"
        description={
          pendingDelete
            ? `This will permanently delete "${pendingDelete.title}" from Cloud Firestore.`
            : ''
        }
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => void handleConfirmDeleteEvent()}
        onCancel={() => setPendingDelete(null)}
      />

      <GuidedTourModal
        open={tourOpen}
        isAuthenticated
        canAccessAdmin={profile.role === 'national_admin' || profile.role === 'rh_admin'}
        onClose={() => setTourOpen(false)}
        onNavigate={setActiveSection}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="screen-only fixed bottom-5 right-5 z-50 animate-toast-in"
        >
          <div
            className={`inline-flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium rounded-lg shadow-lg ${
              toast.tone === 'error'
                ? 'bg-crimson text-white'
                : 'bg-navy text-white'
            }`}
          >
            {toast.tone === 'success' && (
              <Check className="w-4 h-4 text-gold shrink-0" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="ml-1 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
