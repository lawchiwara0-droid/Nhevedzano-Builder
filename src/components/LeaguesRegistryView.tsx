import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Flag,
  Layers,
  Mail,
  Network,
  Phone,
  Plus,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Congregation,
  EnrichedConflict,
  LEAGUE_PROGRAMME_STATUS_LABELS,
  LEAGUE_STRUCTURE_TYPES,
  LEAGUE_UNIT_TYPE_LABELS,
  League,
  LeagueCoverage,
  LeagueProgrammeStatus,
  LeagueStructureType,
  LeagueUnit,
  LeagueUnitType,
  LEVEL_LABELS,
  OFFICIAL_LEAGUES,
  ProgrammeEvent,
  ProgrammeLevel,
  RanganoHuru,
  STRUCTURE_TYPE_LABELS,
  UserProfile,
} from '../types/programme';
import {
  exportEventsToCsv,
  exportEventsToIcs,
  formatDateRange,
  levelBadgeClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';

interface LeaguesRegistryViewProps {
  profile: UserProfile;
  year: number;
  leagues: League[];
  leagueUnits: LeagueUnit[];
  leagueCoverage: LeagueCoverage[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  events: ProgrammeEvent[];
  conflicts: EnrichedConflict[];
  initialTab?: 'registry' | 'coverage';
  onInitialiseLeagues: () => Promise<void>;
  onSaveLeague: (
    league: Omit<League, 'updatedAt' | 'updatedByUid' | 'isPersisted'>
  ) => Promise<void>;
  onCreateLeagueUnit: (
    input: Omit<LeagueUnit, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateLeagueUnit: (
    unit: LeagueUnit,
    updates: Partial<
      Pick<
        LeagueUnit,
        | 'name'
        | 'leaderName'
        | 'contactPhone'
        | 'contactEmail'
        | 'contactNote'
        | 'programmeStatus'
        | 'status'
      >
    >
  ) => Promise<void>;
  onDeleteLeagueUnit: (id: string) => Promise<void>;
  onSaveCoverage: (input: {
    leagueId: string;
    rhId: string;
    programmeYear: number;
    receivedProgramme: boolean;
    submittedProgramme: boolean;
    completedPlanning: boolean;
    notes: string;
  }) => Promise<void>;
  onCreateLeagueEvent: (league: League, level?: ProgrammeLevel) => void;
  onSelectEvent: (event: ProgrammeEvent) => void;
}

export function LeaguesRegistryView({
  profile,
  year,
  leagues,
  leagueUnits,
  leagueCoverage,
  ranganoHuru,
  congregations,
  events,
  conflicts,
  initialTab = 'registry',
  onInitialiseLeagues,
  onSaveLeague,
  onCreateLeagueUnit,
  onUpdateLeagueUnit,
  onDeleteLeagueUnit,
  onSaveCoverage,
  onCreateLeagueEvent,
  onSelectEvent,
}: LeaguesRegistryViewProps) {
  const isNational = profile.role === 'national_admin';
  const isRh = profile.role === 'rh_admin';
  const isCong = profile.role === 'congregation_admin';
  const canViewCoverage = isNational || isRh || isCong;

  const [mainTab, setMainTab] = useState<'registry' | 'coverage'>(initialTab);
  const [subTab, setSubTab] = useState<'structure' | 'units' | 'events'>('structure');
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>(OFFICIAL_LEAGUES[0].id);
  const [coverageRhFilter, setCoverageRhFilter] = useState<string>(isNational ? '' : profile.rhId || '');
  const [initialising, setInitialising] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingCovKey, setSavingCovKey] = useState<string | null>(null);

  // Merge persisted leagues with canonical 7 official definitions so exact names are always shown
  const effectiveLeagues = useMemo<League[]>(() => {
    const map = new Map(leagues.map((l) => [l.id, l]));
    return OFFICIAL_LEAGUES.map((def) => {
      const existing = map.get(def.id);
      if (existing) {
        return { ...existing, isPersisted: true };
      }
      return {
        ...def,
        nationalLeaderName: '',
        nationalContactEmail: '',
        nationalContactPhone: '',
        nationalCurrentVersion: 0,
        nationalPublishedAt: '',
        status: 'active',
        isPersisted: false,
      };
    });
  }, [leagues]);

  const unpersistedCount = useMemo(
    () => effectiveLeagues.filter((l) => !l.isPersisted).length,
    [effectiveLeagues]
  );

  const selectedLeague = useMemo(
    () => effectiveLeagues.find((l) => l.id === selectedLeagueId) || effectiveLeagues[0],
    [effectiveLeagues, selectedLeagueId]
  );

  // Structure configuration draft state
  const [structureDraft, setStructureDraft] = useState<{
    structureType: LeagueStructureType;
    usesRanganoHuru: boolean;
    usesSungano: boolean;
    sunganoLabel: string;
    description: string;
    nationalLeaderName: string;
    nationalContactEmail: string;
    nationalContactPhone: string;
    status: 'active' | 'archived';
  }>({
    structureType: selectedLeague.structureType,
    usesRanganoHuru: selectedLeague.usesRanganoHuru,
    usesSungano: selectedLeague.usesSungano,
    sunganoLabel: selectedLeague.sunganoLabel,
    description: selectedLeague.description || '',
    nationalLeaderName: selectedLeague.nationalLeaderName || '',
    nationalContactEmail: selectedLeague.nationalContactEmail || '',
    nationalContactPhone: selectedLeague.nationalContactPhone || '',
    status: selectedLeague.status,
  });

  useEffect(() => {
    setStructureDraft({
      structureType: selectedLeague.structureType,
      usesRanganoHuru: selectedLeague.usesRanganoHuru,
      usesSungano: selectedLeague.usesSungano,
      sunganoLabel: selectedLeague.sunganoLabel,
      description: selectedLeague.description || '',
      nationalLeaderName: selectedLeague.nationalLeaderName || '',
      nationalContactEmail: selectedLeague.nationalContactEmail || '',
      nationalContactPhone: selectedLeague.nationalContactPhone || '',
      status: selectedLeague.status,
    });
  }, [selectedLeague]);

  // Add unit form state
  const [unitType, setUnitType] = useState<LeagueUnitType>('sungano');
  const [unitName, setUnitName] = useState('');
  const [unitRhId, setUnitRhId] = useState(profile.rhId || ranganoHuru[0]?.id || '');
  const [unitCongId, setUnitCongId] = useState(profile.congregationId || '');
  const [unitLeader, setUnitLeader] = useState('');
  const [unitPhone, setUnitPhone] = useState('');
  const [unitEmail, setUnitEmail] = useState('');
  const [unitNote, setUnitNote] = useState('');
  const [unitStatus, setUnitStatus] = useState<LeagueProgrammeStatus>('not_received');
  const [savingUnit, setSavingUnit] = useState(false);

  // Coverage notes draft
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!unitRhId && ranganoHuru.length > 0) {
      setUnitRhId(profile.rhId || ranganoHuru[0].id);
    }
  }, [ranganoHuru, profile.rhId, unitRhId]);

  useEffect(() => {
    if (!selectedLeague.usesSungano && unitType === 'sungano') {
      setUnitType(selectedLeague.usesRanganoHuru ? 'rh_rep' : 'congregation_rep');
    } else if (!selectedLeague.usesRanganoHuru && unitType === 'rh_rep') {
      setUnitType('congregation_rep');
    }
  }, [selectedLeague, unitType]);

  const rhMap = useMemo(() => new Map(ranganoHuru.map((r) => [r.id, r.name])), [ranganoHuru]);
  const congMap = useMemo(() => new Map(congregations.map((c) => [c.id, c.name])), [congregations]);

  const unresolvedConflicts = useMemo(
    () => conflicts.filter((c) => !c.resolution),
    [conflicts]
  );

  const selectedLeagueUnits = useMemo(
    () => leagueUnits.filter((u) => u.leagueId === selectedLeague.id),
    [leagueUnits, selectedLeague.id]
  );

  const selectedLeagueEvents = useMemo(
    () => sortEvents(events.filter((e) => e.leagueId === selectedLeague.id)),
    [events, selectedLeague.id]
  );

  // Coverage Dashboard calculations
  const activeRhs = useMemo(
    () => ranganoHuru.filter((r) => r.status === 'active'),
    [ranganoHuru]
  );

  const coverageRhs = useMemo(() => {
    if (isNational) {
      return coverageRhFilter
        ? activeRhs.filter((r) => r.id === coverageRhFilter)
        : activeRhs;
    }
    return profile.rhId ? activeRhs.filter((r) => r.id === profile.rhId) : [];
  }, [isNational, activeRhs, coverageRhFilter, profile.rhId]);

  const coverageMap = useMemo(() => {
    const m = new Map<string, LeagueCoverage>();
    leagueCoverage
      .filter((c) => c.programmeYear === year)
      .forEach((c) => m.set(`${c.leagueId}__${c.rhId}`, c));
    return m;
  }, [leagueCoverage, year]);

  const coverageRows = useMemo(() => {
    const rows: Array<{
      key: string;
      league: League;
      rh: RanganoHuru;
      record: LeagueCoverage | null;
      received: boolean;
      submitted: boolean;
      completed: boolean;
      totalEvents: number;
      outstandingEvents: number;
      conflictCount: number;
      unitCount: number;
      canEdit: boolean;
    }> = [];

    coverageRhs.forEach((rh) => {
      effectiveLeagues.forEach((league) => {
        if (!league.usesRanganoHuru && league.structureType === 'national_only') return;
        const key = `${league.id}__${rh.id}`;
        const record = coverageMap.get(key) || null;
        const scopedEvents = events.filter(
          (e) =>
            e.leagueId === league.id &&
            e.status !== 'Cancelled' &&
            (e.rhId === rh.id || e.level === 'national')
        );
        const outstandingEvents = scopedEvents.filter(
          (e) => e.status === 'Proposed' || e.status === 'Pending approval' || e.status === 'Approved'
        ).length;
        const conflictCount = unresolvedConflicts.filter(
          (c) =>
            (c.eventA.leagueId === league.id || c.eventB.leagueId === league.id) &&
            (c.eventA.rhId === rh.id || c.eventB.rhId === rh.id || c.affectedEvent.rhId === rh.id)
        ).length;
        const unitCount = leagueUnits.filter(
          (u) => u.leagueId === league.id && u.rhId === rh.id && u.status === 'active'
        ).length;

        rows.push({
          key,
          league,
          rh,
          record,
          received: Boolean(record?.receivedProgramme),
          submitted: Boolean(record?.submittedProgramme),
          completed: Boolean(record?.completedPlanning),
          totalEvents: scopedEvents.length,
          outstandingEvents,
          conflictCount,
          unitCount,
          canEdit: isNational || (isRh && profile.rhId === rh.id),
        });
      });
    });

    return rows;
  }, [
    coverageRhs,
    effectiveLeagues,
    coverageMap,
    events,
    unresolvedConflicts,
    leagueUnits,
    isNational,
    isRh,
    profile.rhId,
  ]);

  const coverageStats = useMemo(() => {
    const total = coverageRows.length;
    if (!total) {
      return { total: 0, receivedPct: 0, submittedPct: 0, completedPct: 0, notCoveredCount: 0, conflictsTotal: 0 };
    }
    const received = coverageRows.filter((r) => r.received).length;
    const submitted = coverageRows.filter((r) => r.submitted).length;
    const completed = coverageRows.filter((r) => r.completed).length;
    const notCoveredCount = coverageRows.filter((r) => !r.received && !r.submitted && !r.completed).length;
    const conflictsTotal = coverageRows.reduce((sum, r) => sum + r.conflictCount, 0);
    return {
      total,
      receivedPct: Math.round((received / total) * 100),
      submittedPct: Math.round((submitted / total) * 100),
      completedPct: Math.round((completed / total) * 100),
      notCoveredCount,
      conflictsTotal,
    };
  }, [coverageRows]);

  const notCoveredRows = useMemo(
    () => coverageRows.filter((r) => !r.completed),
    [coverageRows]
  );

  const handleInitLeagues = async () => {
    setInitialising(true);
    try {
      await onInitialiseLeagues();
    } finally {
      setInitialising(false);
    }
  };

  const handleStructurePreset = (nextType: LeagueStructureType) => {
    setStructureDraft((prev) => ({
      ...prev,
      structureType: nextType,
      usesRanganoHuru: nextType === 'national_rh_sungano_cong' || nextType === 'national_rh_cong',
      usesSungano: nextType === 'national_rh_sungano_cong',
    }));
  };

  const handleSaveLeagueConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await onSaveLeague({
        id: selectedLeague.id,
        name: selectedLeague.name,
        description: structureDraft.description,
        structureType: structureDraft.structureType,
        usesRanganoHuru: structureDraft.usesRanganoHuru,
        usesSungano: structureDraft.usesSungano,
        sunganoLabel: structureDraft.sunganoLabel || 'Sungano',
        nationalLeaderName: structureDraft.nationalLeaderName,
        nationalContactEmail: structureDraft.nationalContactEmail,
        nationalContactPhone: structureDraft.nationalContactPhone,
        nationalCurrentVersion: selectedLeague.nationalCurrentVersion || 0,
        nationalPublishedAt: selectedLeague.nationalPublishedAt || '',
        status: structureDraft.status,
        displayOrder: selectedLeague.displayOrder,
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddUnit = async (e: FormEvent) => {
    e.preventDefault();
    if (!unitName.trim()) return;
    const effectiveRh = isNational ? unitRhId : profile.rhId;
    const effectiveCong =
      unitType === 'rh_rep' ? '' : isCong ? profile.congregationId : unitCongId;
    if (!effectiveRh && !effectiveCong) return;
    setSavingUnit(true);
    try {
      await onCreateLeagueUnit({
        leagueId: selectedLeague.id,
        unitType,
        name: unitName,
        rhId: effectiveRh,
        congregationId: effectiveCong,
        leaderName: unitLeader,
        contactPhone: unitPhone,
        contactEmail: unitEmail,
        contactNote: unitNote,
        programmeStatus: unitStatus,
        status: 'active',
      });
      setUnitName('');
      setUnitLeader('');
      setUnitPhone('');
      setUnitEmail('');
      setUnitNote('');
      setUnitStatus('not_received');
    } finally {
      setSavingUnit(false);
    }
  };

  const handleToggleCoverage = async (
    row: (typeof coverageRows)[number],
    patch: Partial<{ receivedProgramme: boolean; submittedProgramme: boolean; completedPlanning: boolean; notes: string }>
  ) => {
    setSavingCovKey(row.key);
    try {
      await onSaveCoverage({
        leagueId: row.league.id,
        rhId: row.rh.id,
        programmeYear: year,
        receivedProgramme: patch.receivedProgramme ?? row.received,
        submittedProgramme: patch.submittedProgramme ?? row.submitted,
        completedPlanning: patch.completedPlanning ?? row.completed,
        notes: patch.notes ?? noteDrafts[row.key] ?? row.record?.notes ?? '',
      });
    } finally {
      setSavingCovKey(null);
    }
  };

  const canAddUnit =
    selectedLeague.structureType !== 'national_only' &&
    (isNational || (isRh && Boolean(profile.rhId)) || (isCong && Boolean(profile.congregationId)));

  const canCreateEvent = isNational || isRh || isCong;
  const inputClass =
    'w-full px-3 py-2 text-xs sm:text-sm text-ink bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy';
  const labelClass = 'block text-xs font-medium text-ink-muted mb-1';

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="pb-5 border-b border-line flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-gold-deep uppercase tracking-[0.12em]">
            National League &amp; Sungano Registry · {year}
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold text-ink tracking-tight">
            Leagues &amp; Church Organisations
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
            Manage all seven official organisations under{' '}
            <strong className="text-ink">
              National → Rangano Huru → Sungano / Leagues → Congregations
            </strong>
            . Each organisation’s hierarchy can be configured independently by National Administrators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isNational && unpersistedCount > 0 && (
            <button
              type="button"
              disabled={initialising}
              onClick={() => void handleInitLeagues()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy bg-gold hover:bg-amber-400 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {initialising
                  ? 'Initialising...'
                  : `Initialise ${unpersistedCount} official ${unpersistedCount === 1 ? 'league' : 'leagues'}`}
              </span>
            </button>
          )}
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg">
            <button
              type="button"
              onClick={() => setMainTab('registry')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                mainTab === 'registry'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Registry &amp; Structure
            </button>
            {canViewCoverage && (
              <button
                type="button"
                onClick={() => setMainTab('coverage')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  mainTab === 'coverage'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Coverage Dashboard
              </button>
            )}
          </div>
        </div>
      </header>

      {isNational && unpersistedCount > 0 && (
        <div className="bg-gold-tint border border-gold-border rounded-xl p-4 text-xs sm:text-sm text-navy leading-relaxed">
          <strong className="font-semibold">Cloud Firestore setup:</strong>{' '}
          All seven official organisations are displayed below. Click{' '}
          <strong>Initialise {unpersistedCount} official leagues</strong> above to save their registry records to Cloud Firestore before tracking coverage or assigning custom hierarchies.
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: REGISTRY & STRUCTURE                                           */}
      {/* ===================================================================== */}
      {mainTab === 'registry' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* 7 Official Organisations Selector */}
          <aside className="lg:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-ink-muted px-1 pb-1">
              Official organisations (7)
            </div>
            {effectiveLeagues.map((league) => {
              const active = league.id === selectedLeague.id;
              const eventCount = events.filter(
                (e) => e.leagueId === league.id && e.status !== 'Cancelled'
              ).length;
              const unitCount = leagueUnits.filter(
                (u) => u.leagueId === league.id && u.status === 'active'
              ).length;
              const clashCount = unresolvedConflicts.filter(
                (c) => c.eventA.leagueId === league.id || c.eventB.leagueId === league.id
              ).length;

              return (
                <button
                  key={league.id}
                  type="button"
                  onClick={() => setSelectedLeagueId(league.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-navy text-white border-navy'
                      : 'bg-surface border-line hover:border-navy/40 text-ink'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-serif text-base font-semibold leading-snug">
                      {league.name}
                    </div>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-gold' : 'text-ink-subtle'
                      }`}
                    >
                      {league.displayOrder}/7
                    </span>
                  </div>
                  <div
                    className={`mt-1 text-[11px] leading-snug ${
                      active ? 'text-white/75' : 'text-ink-muted'
                    }`}
                  >
                    {STRUCTURE_TYPE_LABELS[league.structureType]}
                  </div>
                  <div
                    className={`mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums ${
                      active ? 'text-white/80' : 'text-ink-subtle'
                    }`}
                  >
                    <span>{eventCount} events</span>
                    <span>· {unitCount} units</span>
                    {clashCount > 0 && (
                      <span className={active ? 'text-amber-300 font-semibold' : 'text-amber-warn font-semibold'}>
                        · {clashCount} conflict{clashCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Selected Organisation Detail Panel */}
          <section className="lg:col-span-8 bg-surface border border-line rounded-xl overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-line space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <div className="text-xs text-ink-muted">
                    Organisation {selectedLeague.displayOrder} of 7
                    {!selectedLeague.isPersisted && ' · Default template (unsaved)'}
                  </div>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">
                    {selectedLeague.name}
                  </h2>
                  {selectedLeague.description && (
                    <p className="mt-1 text-sm text-ink-muted leading-relaxed">
                      {selectedLeague.description}
                    </p>
                  )}
                </div>

                {canCreateEvent && (
                  <button
                    type="button"
                    onClick={() => onCreateLeagueEvent(selectedLeague)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add event</span>
                  </button>
                )}
              </div>

              {/* Dynamic Hierarchy Diagram */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-navy text-white font-medium">
                  <Flag className="w-3 h-3 text-gold" aria-hidden="true" />
                  National
                </span>
                {selectedLeague.usesRanganoHuru && (
                  <>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gold-tint border border-gold-border text-gold-deep font-medium">
                      <Users className="w-3 h-3" aria-hidden="true" />
                      Rangano Huru
                    </span>
                  </>
                )}
                {selectedLeague.usesSungano && (
                  <>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-navy-tint border border-line-strong text-navy font-medium">
                      <Layers className="w-3 h-3" aria-hidden="true" />
                      {selectedLeague.sunganoLabel || 'Sungano'}
                    </span>
                  </>
                )}
                {selectedLeague.structureType !== 'national_only' && (
                  <>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cong-tint border border-cong-border text-cong font-medium">
                      <Building2 className="w-3 h-3" aria-hidden="true" />
                      Congregations
                    </span>
                  </>
                )}
              </div>

              {/* Sub Tabs */}
              <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg w-fit">
                {(
                  [
                    { key: 'structure', label: 'Hierarchy & Leadership' },
                    { key: 'units', label: `Units (${selectedLeagueUnits.length})` },
                    { key: 'events', label: `Programme (${selectedLeagueEvents.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSubTab(t.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                      subTab === t.key
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {/* SUB-TAB: HIERARCHY & LEADERSHIP */}
              {subTab === 'structure' && (
                <div className="space-y-6">
                  {isNational ? (
                    <form onSubmit={(e) => void handleSaveLeagueConfig(e)} className="space-y-4">
                      <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                        <Network className="w-4 h-4" aria-hidden="true" />
                        <span>Configure independent hierarchy &amp; national leadership</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <label htmlFor="lg-struct" className={labelClass}>
                            Administrative structure model
                          </label>
                          <select
                            id="lg-struct"
                            value={structureDraft.structureType}
                            onChange={(e) =>
                              handleStructurePreset(e.target.value as LeagueStructureType)
                            }
                            className={inputClass}
                          >
                            {LEAGUE_STRUCTURE_TYPES.map((st) => (
                              <option key={st} value={st}>
                                {STRUCTURE_TYPE_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-5 sm:col-span-2 py-1">
                          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={structureDraft.usesRanganoHuru}
                              onChange={(e) =>
                                setStructureDraft((p) => ({
                                  ...p,
                                  usesRanganoHuru: e.target.checked,
                                }))
                              }
                              className="rounded border-line-strong text-navy focus:ring-navy"
                            />
                            <span>Uses Rangano Huru representation</span>
                          </label>
                          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={structureDraft.usesSungano}
                              onChange={(e) =>
                                setStructureDraft((p) => ({
                                  ...p,
                                  usesSungano: e.target.checked,
                                }))
                              }
                              className="rounded border-line-strong text-navy focus:ring-navy"
                            />
                            <span>Uses Sungano / local chapters</span>
                          </label>
                        </div>

                        <div>
                          <label htmlFor="lg-slabel" className={labelClass}>
                            Local structure label (e.g. Sungano, Branch, Class)
                          </label>
                          <input
                            id="lg-slabel"
                            type="text"
                            value={structureDraft.sunganoLabel}
                            onChange={(e) =>
                              setStructureDraft((p) => ({ ...p, sunganoLabel: e.target.value }))
                            }
                            placeholder="Sungano"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label htmlFor="lg-status" className={labelClass}>
                            Registry status
                          </label>
                          <select
                            id="lg-status"
                            value={structureDraft.status}
                            onChange={(e) =>
                              setStructureDraft((p) => ({
                                ...p,
                                status: e.target.value as 'active' | 'archived',
                              }))
                            }
                            className={inputClass}
                          >
                            <option value="active">Active</option>
                            <option value="archived">Archived</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="lg-desc" className={labelClass}>
                            Organisation mandate / description
                          </label>
                          <textarea
                            id="lg-desc"
                            rows={2}
                            value={structureDraft.description}
                            onChange={(e) =>
                              setStructureDraft((p) => ({ ...p, description: e.target.value }))
                            }
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label htmlFor="lg-leader" className={labelClass}>
                            National leader / chairperson
                          </label>
                          <input
                            id="lg-leader"
                            type="text"
                            value={structureDraft.nationalLeaderName}
                            onChange={(e) =>
                              setStructureDraft((p) => ({
                                ...p,
                                nationalLeaderName: e.target.value,
                              }))
                            }
                            placeholder="Leader full name"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label htmlFor="lg-phone" className={labelClass}>
                            National contact phone
                          </label>
                          <input
                            id="lg-phone"
                            type="text"
                            value={structureDraft.nationalContactPhone}
                            onChange={(e) =>
                              setStructureDraft((p) => ({
                                ...p,
                                nationalContactPhone: e.target.value,
                              }))
                            }
                            placeholder="Optional phone number"
                            className={inputClass}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="lg-email" className={labelClass}>
                            National contact email
                          </label>
                          <input
                            id="lg-email"
                            type="email"
                            value={structureDraft.nationalContactEmail}
                            onChange={(e) =>
                              setStructureDraft((p) => ({
                                ...p,
                                nationalContactEmail: e.target.value,
                              }))
                            }
                            placeholder="Optional contact email"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-2 border-t border-line">
                        <button
                          type="submit"
                          disabled={savingConfig}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{savingConfig ? 'Saving...' : 'Save configuration'}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-ink-muted">Configured hierarchy</dt>
                        <dd className="font-medium text-ink mt-0.5">
                          {STRUCTURE_TYPE_LABELS[selectedLeague.structureType]}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">National leader</dt>
                        <dd className="font-medium text-ink mt-0.5">
                          {selectedLeague.nationalLeaderName || 'Not yet recorded'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">Contact phone</dt>
                        <dd className="text-ink mt-0.5">
                          {selectedLeague.nationalContactPhone || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">Contact email</dt>
                        <dd className="text-ink mt-0.5">
                          {selectedLeague.nationalContactEmail || '—'}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>
              )}

              {/* SUB-TAB: UNITS & REPRESENTATION */}
              {subTab === 'units' && (
                <div className="space-y-6">
                  {canAddUnit ? (
                    <form
                      onSubmit={(e) => void handleAddUnit(e)}
                      className="rounded-xl bg-canvas/60 border border-line p-4 space-y-3"
                    >
                      <div className="text-xs font-semibold text-navy">
                        Register representation / {selectedLeague.sunganoLabel || 'Sungano'} record
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="lu-type" className={labelClass}>Representation level</label>
                          <select
                            id="lu-type"
                            value={unitType}
                            onChange={(e) => setUnitType(e.target.value as LeagueUnitType)}
                            className={inputClass}
                          >
                            {selectedLeague.usesRanganoHuru && !isCong && (
                              <option value="rh_rep">{LEAGUE_UNIT_TYPE_LABELS.rh_rep}</option>
                            )}
                            {selectedLeague.usesSungano && (
                              <option value="sungano">{selectedLeague.sunganoLabel || 'Sungano'}</option>
                            )}
                            <option value="congregation_rep">
                              {LEAGUE_UNIT_TYPE_LABELS.congregation_rep}
                            </option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="lu-name" className={labelClass}>Unit / group name *</label>
                          <input
                            id="lu-name"
                            type="text"
                            value={unitName}
                            onChange={(e) => setUnitName(e.target.value)}
                            placeholder={`e.g. Central ${selectedLeague.sunganoLabel || 'Unit'}`}
                            className={inputClass}
                            required
                          />
                        </div>
                        <div>
                          <label htmlFor="lu-rh" className={labelClass}>Rangano Huru</label>
                          <select
                            id="lu-rh"
                            value={isNational ? unitRhId : profile.rhId}
                            disabled={!isNational}
                            onChange={(e) => {
                              setUnitRhId(e.target.value);
                              setUnitCongId('');
                            }}
                            className={`${inputClass} disabled:opacity-65`}
                          >
                            <option value="">Select Rangano Huru</option>
                            {ranganoHuru.map((r) => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                          </select>
                        </div>
                        {unitType !== 'rh_rep' && (
                          <div>
                            <label htmlFor="lu-cong" className={labelClass}>Congregation</label>
                            <select
                              id="lu-cong"
                              value={isCong ? profile.congregationId : unitCongId}
                              disabled={isCong}
                              onChange={(e) => setUnitCongId(e.target.value)}
                              className={`${inputClass} disabled:opacity-65`}
                            >
                              <option value="">Select congregation (optional)</option>
                              {congregations
                                .filter((c) => !unitRhId || c.rhId === (isNational ? unitRhId : profile.rhId))
                                .map((c) => (
                                  <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label htmlFor="lu-leader" className={labelClass}>Leader / contact person</label>
                          <input
                            id="lu-leader"
                            type="text"
                            value={unitLeader}
                            onChange={(e) => setUnitLeader(e.target.value)}
                            placeholder="Leader name"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="lu-phone" className={labelClass}>Phone number</label>
                          <input
                            id="lu-phone"
                            type="text"
                            value={unitPhone}
                            onChange={(e) => setUnitPhone(e.target.value)}
                            placeholder="Optional phone"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="lu-email" className={labelClass}>Email</label>
                          <input
                            id="lu-email"
                            type="email"
                            value={unitEmail}
                            onChange={(e) => setUnitEmail(e.target.value)}
                            placeholder="Optional email"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="lu-pstatus" className={labelClass}>Annual programme status</label>
                          <select
                            id="lu-pstatus"
                            value={unitStatus}
                            onChange={(e) => setUnitStatus(e.target.value as LeagueProgrammeStatus)}
                            className={inputClass}
                          >
                            {(Object.keys(LEAGUE_PROGRAMME_STATUS_LABELS) as LeagueProgrammeStatus[]).map((k) => (
                              <option key={k} value={k}>{LEAGUE_PROGRAMME_STATUS_LABELS[k]}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingUnit || (!ranganoHuru.length && !congregations.length)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{savingUnit ? 'Adding...' : 'Add record'}</span>
                        </button>
                      </div>
                    </form>
                  ) : selectedLeague.structureType === 'national_only' ? (
                    <p className="text-xs text-ink-muted">
                      This organisation is currently configured as <strong>National administration only</strong>. Change the structure under Hierarchy &amp; Leadership if regional or local units are needed.
                    </p>
                  ) : null}

                  {selectedLeagueUnits.length > 0 ? (
                    <ul className="divide-y divide-line border-t border-line">
                      {selectedLeagueUnits.map((unit) => {
                        const canEditUnit =
                          isNational ||
                          (isRh && unit.rhId === profile.rhId) ||
                          (isCong && unit.congregationId === profile.congregationId);
                        const canDeleteUnit = isNational || (isRh && unit.rhId === profile.rhId);
                        return (
                          <li key={unit.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-navy">
                                  {unit.unitType === 'sungano'
                                    ? selectedLeague.sunganoLabel || 'Sungano'
                                    : LEAGUE_UNIT_TYPE_LABELS[unit.unitType]}
                                </span>
                                <span className="text-ink-subtle">·</span>
                                <span className="text-ink-muted">
                                  {rhMap.get(unit.rhId) || 'Regional'}
                                  {unit.congregationId && congMap.get(unit.congregationId)
                                    ? ` / ${congMap.get(unit.congregationId)}`
                                    : ''}
                                </span>
                              </div>
                              <div className="text-sm font-semibold text-ink">{unit.name}</div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                                {unit.leaderName && <span>Leader: {unit.leaderName}</span>}
                                {unit.contactPhone && (
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="w-3 h-3" aria-hidden="true" />
                                    {unit.contactPhone}
                                  </span>
                                )}
                                {unit.contactEmail && (
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="w-3 h-3" aria-hidden="true" />
                                    {unit.contactEmail}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <select
                                value={unit.programmeStatus}
                                disabled={!canEditUnit}
                                onChange={(e) =>
                                  void onUpdateLeagueUnit(unit, {
                                    programmeStatus: e.target.value as LeagueProgrammeStatus,
                                  })
                                }
                                aria-label={`Programme status for ${unit.name}`}
                                className="px-2.5 py-1.5 text-xs bg-surface border border-line-strong rounded-lg disabled:opacity-60"
                              >
                                {(Object.keys(LEAGUE_PROGRAMME_STATUS_LABELS) as LeagueProgrammeStatus[]).map((k) => (
                                  <option key={k} value={k}>
                                    {LEAGUE_PROGRAMME_STATUS_LABELS[k]}
                                  </option>
                                ))}
                              </select>
                              {canDeleteUnit && (
                                <button
                                  type="button"
                                  onClick={() => void onDeleteLeagueUnit(unit.id)}
                                  aria-label={`Remove ${unit.name}`}
                                  className="p-1.5 text-ink-subtle hover:text-crimson rounded cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="py-6 text-center text-sm text-ink-muted">
                      No Rangano Huru, {selectedLeague.sunganoLabel || 'Sungano'}, or congregational representation records added for {selectedLeague.name} yet.
                    </p>
                  )}
                </div>
              )}

              {/* SUB-TAB: LEAGUE PROGRAMME & EVENTS */}
              {subTab === 'events' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-ink-muted">
                      Showing {selectedLeagueEvents.length} {year} programme{' '}
                      {selectedLeagueEvents.length === 1 ? 'event' : 'events'} linked to{' '}
                      <strong className="text-ink">{selectedLeague.name}</strong>.
                    </div>
                    {selectedLeagueEvents.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            exportEventsToCsv(
                              selectedLeagueEvents,
                              `${selectedLeague.id}-${year}.csv`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportEventsToIcs(
                              selectedLeagueEvents,
                              `${selectedLeague.name} ${year}`,
                              `${selectedLeague.id}-${year}.ics`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>.ics</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedLeagueEvents.length > 0 ? (
                    <ul className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                      {selectedLeagueEvents.map((evt) => {
                        const hasClash = unresolvedConflicts.some(
                          (c) => c.eventA.id === evt.id || c.eventB.id === evt.id
                        );
                        return (
                          <li key={evt.id}>
                            <button
                              type="button"
                              onClick={() => onSelectEvent(evt)}
                              className="w-full px-4 py-3 text-left hover:bg-canvas/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 cursor-pointer"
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
                                  {hasClash && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-warn">
                                      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                      Conflict
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-sm font-semibold text-ink">
                                  {evt.title}
                                </div>
                                <div className="text-xs text-ink-muted">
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
                    <div className="py-10 text-center space-y-2 border border-dashed border-line-strong rounded-xl">
                      <Download className="w-6 h-6 text-ink-subtle mx-auto" aria-hidden="true" />
                      <p className="text-sm text-ink-muted">
                        No {year} events linked to {selectedLeague.name} yet.
                      </p>
                      {canCreateEvent && (
                        <button
                          type="button"
                          onClick={() => onCreateLeagueEvent(selectedLeague)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add first {selectedLeague.name} event</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: COVERAGE DASHBOARD                                             */}
      {/* ===================================================================== */}
      {mainTab === 'coverage' && canViewCoverage && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Planning completed</div>
              <div className="mt-1 font-serif text-3xl font-semibold text-cong tabular-nums">
                {coverageStats.completedPct}%
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                {coverageRows.filter((r) => r.completed).length} of {coverageStats.total} records
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Programmes received</div>
              <div className="mt-1 font-serif text-3xl font-semibold text-navy tabular-nums">
                {coverageStats.receivedPct}%
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                {coverageRows.filter((r) => r.received).length} received
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Programmes submitted</div>
              <div className="mt-1 font-serif text-3xl font-semibold text-gold-deep tabular-nums">
                {coverageStats.submittedPct}%
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                {coverageRows.filter((r) => r.submitted).length} submitted
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Not yet covered</div>
              <div className="mt-1 font-serif text-3xl font-semibold text-amber-warn tabular-nums">
                {coverageStats.notCoveredCount}
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                {coverageStats.conflictsTotal} unresolved conflicts
              </div>
            </div>
          </section>

          {/* Filter & Status Warning */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            {isNational ? (
              <div className="flex items-center gap-2">
                <label htmlFor="cov-rh-filter" className="text-xs font-medium text-ink-muted">
                  Rangano Huru:
                </label>
                <select
                  id="cov-rh-filter"
                  value={coverageRhFilter}
                  onChange={(e) => setCoverageRhFilter(e.target.value)}
                  className="px-3 py-2 text-xs bg-surface border border-line-strong rounded-lg"
                >
                  <option value="">All active Rangano Huru ({activeRhs.length})</option>
                  {activeRhs.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="text-sm font-medium text-ink">
                Coverage view for {rhMap.get(profile.rhId) || 'your Rangano Huru'}
              </div>
            )}

            {notCoveredRows.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-warn">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {notCoveredRows.length} organisation slot{notCoveredRows.length === 1 ? '' : 's'} still pending completed planning
                </span>
              </span>
            )}
          </div>

          {coverageRows.length > 0 ? (
            <div className="bg-surface border border-line rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted border-b border-line">
                    <tr>
                      <th className="py-3 px-4">Organisation</th>
                      <th className="py-3 px-4">Rangano Huru</th>
                      <th className="py-3 px-3 text-center">Received</th>
                      <th className="py-3 px-3 text-center">Submitted</th>
                      <th className="py-3 px-3 text-center">Completed</th>
                      <th className="py-3 px-3 text-right">Events</th>
                      <th className="py-3 px-3 text-right">Outstanding</th>
                      <th className="py-3 px-3 text-right">Conflicts</th>
                      <th className="py-3 px-4">Status / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {coverageRows.map((row) => {
                      const isBusy = savingCovKey === row.key;
                      const noteVal = noteDrafts[row.key] ?? row.record?.notes ?? '';
                      return (
                        <tr
                          key={row.key}
                          className={
                            row.completed
                              ? 'bg-cong-tint/25'
                              : !row.received && !row.submitted
                                ? 'bg-amber-tint/30'
                                : 'hover:bg-canvas/40'
                          }
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-ink">{row.league.name}</div>
                            <div className="text-[11px] text-ink-muted tabular-nums">
                              {row.unitCount} active {row.unitCount === 1 ? 'unit' : 'units'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-ink-muted whitespace-nowrap">
                            {row.rh.name}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={row.received}
                              disabled={!row.canEdit || isBusy}
                              onChange={(e) =>
                                void handleToggleCoverage(row, {
                                  receivedProgramme: e.target.checked,
                                })
                              }
                              aria-label={`${row.league.name} received in ${row.rh.name}`}
                              className="w-4 h-4 rounded border-line-strong text-navy focus:ring-navy cursor-pointer disabled:opacity-50"
                            />
                          </td>
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={row.submitted}
                              disabled={!row.canEdit || isBusy}
                              onChange={(e) =>
                                void handleToggleCoverage(row, {
                                  submittedProgramme: e.target.checked,
                                })
                              }
                              aria-label={`${row.league.name} submitted in ${row.rh.name}`}
                              className="w-4 h-4 rounded border-line-strong text-gold-deep focus:ring-gold cursor-pointer disabled:opacity-50"
                            />
                          </td>
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={row.completed}
                              disabled={!row.canEdit || isBusy}
                              onChange={(e) =>
                                void handleToggleCoverage(row, {
                                  completedPlanning: e.target.checked,
                                })
                              }
                              aria-label={`${row.league.name} completed planning in ${row.rh.name}`}
                              className="w-4 h-4 rounded border-line-strong text-cong focus:ring-cong cursor-pointer disabled:opacity-50"
                            />
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                            {row.totalEvents}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-muted">
                            {row.outstandingEvents}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {row.conflictCount > 0 ? (
                              <span className="font-semibold text-amber-warn">
                                {row.conflictCount}
                              </span>
                            ) : (
                              <span className="text-ink-subtle">0</span>
                            )}
                          </td>
                          <td className="py-3 px-4 min-w-[200px]">
                            {row.canEdit ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={noteVal}
                                  onChange={(e) =>
                                    setNoteDrafts((p) => ({ ...p, [row.key]: e.target.value }))
                                  }
                                  placeholder="Follow-up note..."
                                  className="flex-1 min-w-0 px-2 py-1 text-xs bg-surface border border-line-strong rounded-md focus:outline-none focus:border-navy"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleToggleCoverage(row, { notes: noteVal })
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-md cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">
                                {row.completed ? (
                                  <span className="inline-flex items-center gap-1 text-cong font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    Covered
                                  </span>
                                ) : (
                                  noteVal || 'Pending'
                                )}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-surface border border-line rounded-xl px-6 py-12 text-center space-y-2">
              <Users className="w-7 h-7 text-ink-subtle mx-auto" aria-hidden="true" />
              <h3 className="font-serif text-lg font-semibold text-ink">
                No Rangano Huru units configured yet
              </h3>
              <p className="text-sm text-ink-muted max-w-md mx-auto">
                Add at least one Rangano Huru unit in Administration to monitor league coverage percentages, submissions, and outstanding activities.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
