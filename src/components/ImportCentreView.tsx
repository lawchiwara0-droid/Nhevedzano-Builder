import { ChangeEvent, DragEvent, Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { auth, parseReadableError } from '../firebase';
import {
  commitApprovedImports,
  createImportBatchWithItems,
  downloadImportReferenceFile,
  loadImportBatchItems,
} from '../services/programmeService';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  Congregation,
  EVENT_CATEGORIES,
  EVENT_SOURCE_LABELS,
  ExtractedEventDraft,
  IMPORT_SOURCE_LABELS,
  ImportBatch,
  ImportBatchItem,
  ImportDuplicateAction,
  ImportSourceClassification,
  League,
  LEVEL_LABELS,
  OFFICIAL_LEAGUES,
  ProgrammeEvent,
  ROLE_LABELS,
  RanganoHuru,
  ServerExtractResultItem,
  UserProfile,
} from '../types/programme';
import {
  allowedSourceClassificationsForRole,
  computeRowFlags,
  detectDuplicateForRow,
  eventSourceBadgeClasses,
  formatBytes,
  isRowImportReady,
  matchLeagueByOrgText,
  resolveImportTarget,
} from '../utils/importUtils';
import { ConfirmDialog } from './ConfirmDialog';

interface ImportCentreViewProps {
  profile: UserProfile;
  programmeYear: number;
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  leagues: League[];
  existingEvents: ProgrammeEvent[];
  importBatches: ImportBatch[];
  onRefresh: () => Promise<void>;
  onNavigateToNhevedzano: () => void;
  onNavigateToConflicts: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  onRefreshAccess?: () => Promise<void>;
  onSwitchAccount?: () => Promise<void>;
  refreshingAccess?: boolean;
}

interface ActiveReviewBatch {
  batchId: string;
  fileId: string;
  originalFilename: string;
  extractionMethod: 'ocr_multimodal' | 'structured_text';
  documentNotes: string;
  detectedYear: number;
  detectedSourceOrganisation: string;
  sourceClassification: ImportSourceClassification;
  targetLevel: 'national' | 'rh' | 'congregation';
  rhId: string;
  congregationId: string;
  leagueId: string;
  defaultFlexibility: 'fixed' | 'preferred' | 'flexible';
  rows: ExtractedEventDraft[];
}

const ACCEPTED_TYPES = '.pdf,.docx,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp';

const STATUS_STYLES: Record<ImportBatch['status'], string> = {
  extracted: 'bg-surface-subtle text-ink-muted',
  in_review: 'bg-amber-tint text-amber-warn border border-gold-border',
  partially_imported: 'bg-gold-tint text-gold-deep border border-gold-border',
  imported: 'bg-cong-tint text-cong border border-cong-border',
  rejected: 'bg-crimson-tint text-crimson border border-red-200',
};

function humanizeFlag(flag: string): string {
  const lower = flag.toLowerCase();
  if (lower.includes('missing date')) return 'Date is missing — please pick a date';
  if (lower.includes('missing title') || lower.includes('missing event')) {
    return 'Activity name is missing — please type it';
  }
  if (lower.includes('missing venue')) return 'Place is blank — you can add it';
  if (lower.includes('missing org')) return 'No church group named — you can add it';
  if (lower.includes('uncertain date') || lower.includes('ambiguous')) {
    return 'Date was hard to read — please double check';
  }
  if (lower.includes('inferred') && lower.includes('year')) {
    return 'Year was taken from the document — please check';
  }
  if (lower.includes('different year') || lower.includes('outside')) {
    return 'Date is in a different year — please check';
  }
  if (lower.includes('low confidence')) {
    return 'Hard to read in the file — please check carefully';
  }
  return flag;
}

function humanizeBatchStatus(status: ImportBatch['status']): string {
  if (status === 'extracted') return 'Ready to check';
  if (status === 'in_review') return 'Being checked';
  if (status === 'partially_imported') return 'Partly added';
  if (status === 'imported') return 'Added as draft';
  if (status === 'rejected') return 'Not added';
  return status;
}

export function ImportCentreView({
  profile,
  programmeYear,
  ranganoHuru,
  congregations,
  leagues,
  existingEvents,
  importBatches,
  onRefresh,
  onNavigateToNhevedzano,
  onNavigateToConflicts,
  onToast,
  onRefreshAccess,
  onSwitchAccount,
  refreshingAccess,
}: ImportCentreViewProps) {
  const allowedClassifications = useMemo(
    () => allowedSourceClassificationsForRole(profile),
    [profile]
  );

  const [activeTab, setActiveTab] = useState<'upload' | 'history'>('upload');
  const [classification, setClassification] = useState<ImportSourceClassification>(
    allowedClassifications[0] || 'congregation'
  );
  const [selectedRhId, setSelectedRhId] = useState(
    profile.rhId || ranganoHuru[0]?.id || ''
  );
  const [selectedCongId, setSelectedCongId] = useState(
    profile.congregationId ||
      congregations.find((c) => c.rhId === (profile.rhId || ranganoHuru[0]?.id))?.id ||
      ''
  );
  const [selectedLeagueId, setSelectedLeagueId] = useState('');
  const [initialEventStatus, setInitialEventStatus] = useState<'Proposed' | 'Pending approval'>(
    'Proposed'
  );

  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractErrors, setExtractErrors] = useState<Array<{ filename: string; error: string }>>(
    []
  );
  const [reviewBatches, setReviewBatches] = useState<ActiveReviewBatch[]>([]);
  const [activeBatchIdx, setActiveBatchIdx] = useState(0);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [confirmCommitOpen, setConfirmCommitOpen] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [lastImportSummary, setLastImportSummary] = useState<{
    filename: string;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    rejectedCount: number;
  } | null>(null);

  const [inspectedBatch, setInspectedBatch] = useState<ImportBatch | null>(null);
  const [inspectedItems, setInspectedItems] = useState<ImportBatchItem[]>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveLeagues = useMemo(() => {
    const map = new Map<string, string>();
    OFFICIAL_LEAGUES.forEach((l) => map.set(l.id, l.name));
    leagues.forEach((l) => map.set(l.id, l.name));
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [leagues]);

  const filteredCongs = useMemo(
    () => congregations.filter((c) => !selectedRhId || c.rhId === selectedRhId),
    [congregations, selectedRhId]
  );

  useEffect(() => {
    if (allowedClassifications.length > 0 && !allowedClassifications.includes(classification)) {
      setClassification(allowedClassifications[0]);
    }
  }, [allowedClassifications, classification]);

  useEffect(() => {
    if (profile.role === 'rh_admin' && profile.rhId && selectedRhId !== profile.rhId) {
      setSelectedRhId(profile.rhId);
    }
    if (profile.role === 'congregation_admin') {
      if (profile.rhId && selectedRhId !== profile.rhId) setSelectedRhId(profile.rhId);
      if (profile.congregationId && selectedCongId !== profile.congregationId) {
        setSelectedCongId(profile.congregationId);
      }
    }
  }, [profile.role, profile.rhId, profile.congregationId, selectedRhId, selectedCongId]);

  const currentRhName = ranganoHuru.find((r) => r.id === profile.rhId)?.name || '';
  const currentCongName = congregations.find((c) => c.id === profile.congregationId)?.name || '';
  const organisationDisplay =
    profile.role === 'national_admin'
      ? 'All organisational levels (National)'
      : profile.role === 'rh_admin'
        ? currentRhName || 'No Rangano Huru assigned yet'
        : profile.role === 'congregation_admin'
          ? currentCongName && currentRhName
            ? `${currentCongName} · ${currentRhName}`
            : currentCongName || currentRhName || 'No Congregation assigned yet'
          : 'Read-only access (no organisation assigned)';

  const isMember = profile.role === 'member';
  const isUnassignedRh = profile.role === 'rh_admin' && !profile.rhId;
  const isUnassignedCong =
    profile.role === 'congregation_admin' && (!profile.rhId || !profile.congregationId);
  const signedInEmail = profile.email || auth?.currentUser?.email || '';
  const emailMatchesOwner = signedInEmail.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
  const emailVerified = Boolean(auth?.currentUser?.emailVerified);

  if (isMember || isUnassignedRh || isUnassignedCong) {
    const heading = isUnassignedRh
      ? 'Your Rangano Huru region is not assigned yet'
      : isUnassignedCong
        ? 'Your Congregation is not assigned yet'
        : emailMatchesOwner && !emailVerified
          ? 'Please verify your owner email address'
          : 'Uploading requires leader access';

    const reasonText = isUnassignedRh
      ? 'You are signed in as a Rangano Huru Administrator, but your account has not been linked to a specific Rangano Huru region yet.'
      : isUnassignedCong
        ? 'You are signed in as a Congregation Administrator, but your account has not been linked to a specific Congregation yet.'
        : emailMatchesOwner && !emailVerified
          ? 'You are signed in with the application owner email address, but Google has not marked it as verified in this session yet.'
          : 'Your current account has read-only access. You can still view published programmes, browse the Full Calendar, and open the Annual Nhevedzano.';

    const whoGrantsAccess = isMember && emailMatchesOwner && emailVerified
      ? 'Your owner account is verified. Tap "Check Access Again" below to finish activating National Administrator access.'
      : 'Only the National Administrator can grant upload permission or assign your Rangano Huru / Congregation inside Administration.';

    return (
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 max-w-2xl mx-auto space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-gold-tint text-gold-deep flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-semibold text-ink">{heading}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">{reasonText}</p>
          </div>
        </div>

        <div className="rounded-lg bg-canvas border border-line p-4 space-y-2 text-xs sm:text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-ink-muted">Signed in as:</span>
            <span className="font-semibold text-ink">{profile.displayName}</span>
          </div>
          {signedInEmail && (
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-ink-muted">Email account:</span>
              <span className="font-mono text-xs text-ink">{signedInEmail}</span>
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-ink-muted">Current role:</span>
            <span className="font-semibold text-navy">{ROLE_LABELS[profile.role]}</span>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-ink-muted">Organisation:</span>
            <span className="font-medium text-ink">{organisationDisplay}</span>
          </div>
        </div>

        <div className="rounded-lg bg-navy-tint/60 border border-line-strong p-4 text-xs sm:text-sm text-ink leading-relaxed">
          <strong className="text-navy">Who can grant access:</strong> {whoGrantsAccess}
          {!emailMatchesOwner && (
            <p className="mt-1.5 text-ink-muted">
              Are you the application owner? Switch to the verified owner Google account ({BOOTSTRAPPED_ADMIN_EMAIL}) to open full administrator access.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {onRefreshAccess && (
            <button
              type="button"
              disabled={refreshingAccess}
              onClick={() => void onRefreshAccess()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshingAccess ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshingAccess ? 'Checking access...' : 'Check Access Again'}</span>
            </button>
          )}
          {onSwitchAccount && (
            <button
              type="button"
              onClick={() => void onSwitchAccount()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Switch Google Account</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNavigateToNhevedzano}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-navy hover:underline cursor-pointer"
          >
            <span>View Annual Nhevedzano</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const activeBatch = reviewBatches[activeBatchIdx] || null;

  const handleFilesSelected = (list: FileList | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    setQueuedFiles((prev) => {
      const merged = [...prev];
      incoming.forEach((f) => {
        if (merged.length < 5 && !merged.some((x) => x.name === f.name && x.size === f.size)) {
          merged.push(f);
        }
      });
      return merged;
    });
    setExtractErrors([]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  const handleExtract = async () => {
    if (!queuedFiles.length) return;

    const target = resolveImportTarget(classification, profile, selectedRhId, selectedCongId);
    if (target.targetLevel === 'rh' && !target.rhId) {
      onToast('Select a Rangano Huru unit before uploading.', 'error');
      return;
    }
    if (target.targetLevel === 'congregation' && (!target.rhId || !target.congregationId)) {
      onToast('Select a Rangano Huru and Congregation before uploading.', 'error');
      return;
    }

    setExtracting(true);
    setExtractErrors([]);
    setLastImportSummary(null);

    try {
      const user = auth?.currentUser;
      if (!user) throw new Error('Please sign in again before uploading files.');
      const token = await user.getIdToken();

      const formData = new FormData();
      queuedFiles.forEach((f) => formData.append('files', f));
      formData.append('programmeYear', String(programmeYear));
      formData.append('sourceClassification', classification);

      const resp = await fetch('/api/import/extract', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const payload = (await resp.json()) as {
        error?: string;
        results?: ServerExtractResultItem[];
      };

      if (!payload.results) {
        throw new Error(payload.error || 'Document extraction failed.');
      }

      const errs: Array<{ filename: string; error: string }> = [];
      const newReviewBatches: ActiveReviewBatch[] = [];

      for (const item of payload.results) {
        if (!item.ok) {
          errs.push({
            filename: item.originalFilename,
            error: item.error || 'Could not process this file.',
          });
          continue;
        }

        const rawEvents = item.events || [];
        const rows: ExtractedEventDraft[] = rawEvents.map((ev, idx) => {
          const matchedLeague = matchLeagueByOrgText(ev.responsibleOrganisation);
          const chosenLeagueId = selectedLeagueId || matchedLeague.leagueId;
          const chosenLeagueName =
            effectiveLeagues.find((l) => l.id === chosenLeagueId)?.name ||
            matchedLeague.leagueName ||
            '';
          const sourceType = ev.isPublicHoliday
            ? 'public_holiday'
            : ev.isSchoolTerm
              ? 'school_term'
              : target.sourceType;

          const baseRow: ExtractedEventDraft = {
            tempId: `row_${Date.now()}_${idx}`,
            selected: true,
            title: ev.title,
            description: ev.description,
            startDate: ev.startDate,
            endDate: ev.endDate || ev.startDate,
            startTime: ev.startTime,
            endTime: ev.endTime,
            venue: ev.venue,
            responsibleOrganisation:
              ev.responsibleOrganisation ||
              item.detectedSourceOrganisation ||
              chosenLeagueName ||
              '',
            category:
              ev.isPublicHoliday || ev.isSchoolTerm
                ? 'Community & Special Day'
                : ev.category || 'Other',
            isPublicHoliday: ev.isPublicHoliday,
            isSchoolTerm: ev.isSchoolTerm,
            sourceType,
            sourceLabel: item.originalFilename,
            confidence: ev.confidence,
            flags: ev.flags || [],
            rawExcerpt: ev.rawExcerpt || '',
            reviewStatus: 'pending',
            duplicateAction: 'none',
            matchedEventId: '',
            matchedEventTitle: '',
            duplicateScore: 0,
            duplicateReason: '',
            importedEventId: '',
            leagueId: chosenLeagueId,
            leagueName: chosenLeagueName,
          };

          const dup = detectDuplicateForRow(baseRow, existingEvents);
          const flags = computeRowFlags(baseRow, programmeYear);
          const ready = isRowImportReady(baseRow);

          return {
            ...baseRow,
            flags,
            selected: ready && dup.duplicateScore === 0,
            matchedEventId: dup.matchedEventId,
            matchedEventTitle: dup.matchedEventTitle,
            duplicateScore: dup.duplicateScore,
            duplicateReason: dup.duplicateReason,
            duplicateAction: dup.duplicateScore > 0 ? 'skip' : 'none',
          };
        });

        const batchId = await createImportBatchWithItems(profile, {
          originalFilename: item.originalFilename,
          fileId: item.fileId || '',
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          extractionMethod: item.extractionMethod || 'structured_text',
          sourceClassification: classification,
          sourceOrganisation:
            item.detectedSourceOrganisation ||
            effectiveLeagues.find((l) => l.id === selectedLeagueId)?.name ||
            IMPORT_SOURCE_LABELS[classification],
          targetLevel: target.targetLevel,
          rhId: target.rhId,
          congregationId: target.congregationId,
          leagueId: selectedLeagueId,
          programmeYear: item.detectedYear && item.detectedYear >= 2026 ? item.detectedYear : programmeYear,
          documentNotes: item.documentNotes || '',
          rows,
        });

        newReviewBatches.push({
          batchId,
          fileId: item.fileId || '',
          originalFilename: item.originalFilename,
          extractionMethod: item.extractionMethod || 'structured_text',
          documentNotes: item.documentNotes || '',
          detectedYear: item.detectedYear || 0,
          detectedSourceOrganisation: item.detectedSourceOrganisation || '',
          sourceClassification: classification,
          targetLevel: target.targetLevel,
          rhId: target.rhId,
          congregationId: target.congregationId,
          leagueId: selectedLeagueId,
          defaultFlexibility: target.defaultFlexibility,
          rows,
        });
      }

      setExtractErrors(errs);
      if (newReviewBatches.length > 0) {
        setReviewBatches((prev) => [...newReviewBatches, ...prev]);
        setActiveBatchIdx(0);
        setQueuedFiles([]);
        onToast(
          `We read ${newReviewBatches.reduce((sum, b) => sum + b.rows.length, 0)} activities. Please check them below before adding them to your programme.`
        );
        await onRefresh();
      } else if (errs.length > 0) {
        onToast(errs[0].error, 'error');
      }
    } catch (err) {
      onToast(parseReadableError(err), 'error');
    } finally {
      setExtracting(false);
    }
  };

  const updateRow = (tempId: string, patch: Partial<ExtractedEventDraft>) => {
    setReviewBatches((prev) =>
      prev.map((batch, bIdx) => {
        if (bIdx !== activeBatchIdx) return batch;
        return {
          ...batch,
          rows: batch.rows.map((r) => {
            if (r.tempId !== tempId) return r;
            const merged = { ...r, ...patch };
            const dup =
              patch.title !== undefined ||
              patch.startDate !== undefined ||
              patch.venue !== undefined ||
              patch.responsibleOrganisation !== undefined
                ? detectDuplicateForRow(merged, existingEvents)
                : {
                    matchedEventId: merged.matchedEventId,
                    matchedEventTitle: merged.matchedEventTitle,
                    duplicateScore: merged.duplicateScore,
                    duplicateReason: merged.duplicateReason,
                  };
            const flags = computeRowFlags(merged, programmeYear);
            const nextDupAction: ImportDuplicateAction =
              patch.duplicateAction !== undefined
                ? patch.duplicateAction
                : dup.duplicateScore > 0 && merged.duplicateAction === 'none'
                  ? 'skip'
                  : dup.duplicateScore === 0
                    ? 'none'
                    : merged.duplicateAction;
            return {
              ...merged,
              flags,
              matchedEventId: dup.matchedEventId,
              matchedEventTitle: dup.matchedEventTitle,
              duplicateScore: dup.duplicateScore,
              duplicateReason: dup.duplicateReason,
              duplicateAction: nextDupAction,
            };
          }),
        };
      })
    );
  };

  const bulkAction = (mode: 'select_ready' | 'skip_duplicates' | 'exclude_incomplete' | 'clear') => {
    if (!activeBatch) return;
    setReviewBatches((prev) =>
      prev.map((batch, bIdx) => {
        if (bIdx !== activeBatchIdx) return batch;
        return {
          ...batch,
          rows: batch.rows.map((r) => {
            if (r.reviewStatus === 'rejected') return r;
            if (mode === 'select_ready') {
              const ready = isRowImportReady(r);
              return { ...r, selected: ready && r.duplicateAction !== 'skip' };
            }
            if (mode === 'skip_duplicates' && r.duplicateScore > 0) {
              return { ...r, duplicateAction: 'skip', selected: false };
            }
            if (mode === 'exclude_incomplete' && !isRowImportReady(r)) {
              return { ...r, selected: false };
            }
            if (mode === 'clear') {
              return { ...r, selected: false };
            }
            return r;
          }),
        };
      })
    );
  };

  const handleCommitBatch = async () => {
    if (!activeBatch) return;
    const readyToImport = activeBatch.rows.filter(
      (r) => r.selected && r.reviewStatus !== 'rejected' && r.duplicateAction !== 'skip'
    );
    const invalidSelected = readyToImport.filter((r) => !isRowImportReady(r));
    if (invalidSelected.length > 0) {
      setConfirmCommitOpen(false);
      onToast(
        `${invalidSelected.length} selected row(s) are missing a valid date or title. Please correct or deselect them first.`,
        'error'
      );
      return;
    }

    setCommitting(true);
    try {
      const summary = await commitApprovedImports({
        actor: profile,
        batchId: activeBatch.batchId,
        originalFilename: activeBatch.originalFilename,
        sourceClassification: activeBatch.sourceClassification,
        targetLevel: activeBatch.targetLevel,
        rhId: activeBatch.rhId,
        congregationId: activeBatch.congregationId,
        leagueId: activeBatch.leagueId,
        programmeYear,
        defaultFlexibility: activeBatch.defaultFlexibility,
        rows: activeBatch.rows,
        existingEvents,
        initialEventStatus,
      });

      setLastImportSummary({
        filename: activeBatch.originalFilename,
        ...summary,
      });
      setReviewBatches((prev) => prev.filter((_, idx) => idx !== activeBatchIdx));
      setActiveBatchIdx(0);
      setConfirmCommitOpen(false);
      await onRefresh();
      onToast(
        `Added ${summary.createdCount} new and updated ${summary.updatedCount} existing activities as drafts. Nothing is published yet.`
      );
    } catch (err) {
      onToast(parseReadableError(err), 'error');
    } finally {
      setCommitting(false);
    }
  };

  const handleInspectHistoryBatch = async (batch: ImportBatch) => {
    setInspectedBatch(batch);
    setLoadingInspect(true);
    try {
      const items = await loadImportBatchItems(batch.id);
      setInspectedItems(items);
    } catch (err) {
      onToast(parseReadableError(err), 'error');
    } finally {
      setLoadingInspect(false);
    }
  };

  const handleDownloadRef = async (fileId: string, filename: string) => {
    try {
      await downloadImportReferenceFile(fileId, filename);
    } catch (err) {
      onToast(parseReadableError(err), 'error');
    }
  };

  const selectedCount = activeBatch
    ? activeBatch.rows.filter(
        (r) => r.selected && r.reviewStatus !== 'rejected' && r.duplicateAction !== 'skip'
      ).length
    : 0;
  const dupCount = activeBatch
    ? activeBatch.rows.filter((r) => r.duplicateScore > 0 && r.reviewStatus !== 'rejected').length
    : 0;
  const flaggedCount = activeBatch
    ? activeBatch.rows.filter(
        (r) => (!isRowImportReady(r) || r.confidence === 'low') && r.reviewStatus !== 'rejected'
      ).length
    : 0;
  const rejectedRowCount = activeBatch
    ? activeBatch.rows.filter((r) => r.reviewStatus === 'rejected').length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header & Simple Steps */}
      <section className="bg-navy text-white rounded-xl p-6 sm:p-7 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-gold tracking-[0.08em] uppercase">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload Documents</span>
            </div>
            <h1 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold tracking-tight">
              Upload a Church Programme
            </h1>
            <p className="mt-2 text-sm sm:text-base text-white/85 leading-relaxed">
              Do you already have a church programme saved on your phone or computer? Upload it here.
            </p>
            <p className="mt-1 text-xs sm:text-sm text-white/70">
              We accept PDF, Word, Excel, CSV, text files, or clear photos. Nothing is published until you check and approve it.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'upload'
                  ? 'bg-gold text-navy'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Upload a File
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-gold text-navy'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <History className="w-4 h-4" aria-hidden="true" />
              <span>Past Uploads ({importBatches.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/12 text-xs font-medium text-white/80">
          {[
            '1. Upload File',
            '2. We Read Your Document',
            '3. Check & Fix Details',
            '4. Add to Your Programme',
          ].map((step, i) => (
            <span key={step} className="inline-flex items-center gap-2.5">
              <span className={i === 3 ? 'text-gold font-semibold' : ''}>{step}</span>
              {i < 3 && <ArrowRight className="w-3.5 h-3.5 text-white/40" aria-hidden="true" />}
            </span>
          ))}
        </div>
      </section>

      {lastImportSummary && activeTab === 'upload' && (
        <div className="bg-cong-tint border border-cong-border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-cong shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-ink">
                Done! We added your activities from &ldquo;{lastImportSummary.filename}&rdquo;
              </h2>
              <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
                {lastImportSummary.createdCount} new added · {lastImportSummary.updatedCount} updated · {lastImportSummary.skippedCount} skipped · {lastImportSummary.rejectedCount} left out. They are saved as drafts until you are ready to submit your programme.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateToNhevedzano}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
              <span>View Annual Nhevedzano</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNavigateToConflicts}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg whitespace-nowrap cursor-pointer"
            >
              Check Date Clashes
            </button>
          </div>
        </div>
      )}

      {activeTab === 'upload' ? (
        <>
          {/* Classification & Upload Panel */}
          <section className="bg-surface border border-line rounded-xl p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Whose programme is this?
                </label>
                <select
                  value={classification}
                  onChange={(e) => setClassification(e.target.value as ImportSourceClassification)}
                  className="w-full px-3 py-2.5 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
                >
                  {allowedClassifications.map((key) => (
                    <option key={key} value={key}>
                      {IMPORT_SOURCE_LABELS[key]}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-ink-subtle mt-1">
                  Tells us which church level this file belongs to.
                </p>
              </div>

              {(classification === 'rh' || classification === 'congregation') && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Rangano Huru
                  </label>
                  <select
                    value={selectedRhId}
                    disabled={profile.role !== 'national_admin'}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedRhId(next);
                      setSelectedCongId(
                        congregations.find((c) => c.rhId === next)?.id || ''
                      );
                    }}
                    className="w-full px-3 py-2 text-sm text-ink bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted focus:outline-none focus:border-navy"
                  >
                    <option value="">Select Rangano Huru</option>
                    {ranganoHuru.map((rh) => (
                      <option key={rh.id} value={rh.id}>
                        {rh.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {classification === 'congregation' && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Congregation
                  </label>
                  <select
                    value={selectedCongId}
                    disabled={profile.role === 'congregation_admin'}
                    onChange={(e) => setSelectedCongId(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-ink bg-surface border border-line-strong rounded-lg disabled:bg-surface-subtle disabled:text-ink-muted focus:outline-none focus:border-navy"
                  >
                    <option value="">Select Congregation</option>
                    {filteredCongs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Sungano / League {classification === 'league' ? '(recommended)' : '(optional)'}
                </label>
                <select
                  value={selectedLeagueId}
                  onChange={(e) => setSelectedLeagueId(e.target.value)}
                  className="w-full px-3 py-2 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
                >
                  <option value="">Auto-detect per event</option>
                  {effectiveLeagues.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Save activities as
                </label>
                <select
                  value={initialEventStatus}
                  onChange={(e) =>
                    setInitialEventStatus(e.target.value as 'Proposed' | 'Pending approval')
                  }
                  className="w-full px-3 py-2.5 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:outline-none focus:border-navy"
                >
                  <option value="Proposed">Draft (not yet shared)</option>
                  <option value="Pending approval">Waiting for leader approval</option>
                </select>
                <p className="text-[11px] text-ink-subtle mt-1">
                  Uploaded dates are never published automatically.
                </p>
              </div>
            </div>

            {/* Drag and Drop Area */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-6 sm:p-8 text-center transition-colors ${
                dragActive
                  ? 'border-navy bg-navy-tint/50'
                  : 'border-line-strong bg-canvas/50 hover:bg-canvas'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_TYPES}
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <Upload className="w-9 h-9 text-navy mx-auto" aria-hidden="true" />
              <div className="mt-2 font-serif text-xl font-semibold text-ink">
                Choose your programme file
              </div>
              <p className="mt-1 text-sm text-ink-muted max-w-xl mx-auto">
                Tap the button below to pick a PDF, Word, Excel, CSV, text file, or clear photo from your phone or computer. (Up to 5 files at a time.)
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2.5 px-7 py-3.5 text-base font-semibold text-white bg-navy hover:bg-navy-deep rounded-xl cursor-pointer"
              >
                <Upload className="w-5 h-5 text-gold" aria-hidden="true" />
                <span>Upload File</span>
              </button>
            </div>

            {queuedFiles.length > 0 && (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-ink">
                  Ready to extract ({queuedFiles.length} file{queuedFiles.length === 1 ? '' : 's'})
                </div>
                <div className="divide-y divide-line border border-line rounded-lg bg-surface">
                  {queuedFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-navy shrink-0" aria-hidden="true" />
                        <span className="font-medium text-ink truncate">{f.name}</span>
                        <span className="text-xs text-ink-subtle font-mono shrink-0">
                          {formatBytes(f.size)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${f.name}`}
                        className="p-1 text-ink-subtle hover:text-crimson cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => void handleExtract()}
                    className="inline-flex items-center gap-2.5 px-6 py-3 text-sm sm:text-base font-semibold text-navy bg-gold hover:bg-amber-400 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {extracting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Reading your document, please wait...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>Read My Document</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {extractErrors.length > 0 && (
              <div className="bg-crimson-tint border border-red-200 rounded-lg p-4 space-y-1.5">
                <div className="text-xs font-semibold text-crimson">
                  Some files could not be processed:
                </div>
                {extractErrors.map((er, i) => (
                  <div key={i} className="text-xs text-ink">
                    <strong>{er.filename}:</strong> {er.error}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Editable Review Workspace */}
          {activeBatch && (
            <section className="bg-surface border border-line rounded-xl overflow-hidden">
              {/* Batch Selector if multiple files */}
              {reviewBatches.length > 1 && (
                <div className="px-5 py-3 bg-canvas border-b border-line flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-ink-muted mr-1">
                    Uploaded batches:
                  </span>
                  {reviewBatches.map((b, idx) => (
                    <button
                      key={b.batchId}
                      type="button"
                      onClick={() => setActiveBatchIdx(idx)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        idx === activeBatchIdx
                          ? 'bg-navy text-white border-navy'
                          : 'bg-surface text-ink border-line-strong hover:bg-surface-subtle'
                      }`}
                    >
                      {b.originalFilename} ({b.rows.length})
                    </button>
                  ))}
                </div>
              )}

              {/* Batch Header & Summary Strip */}
              <div className="p-5 border-b border-line space-y-4">
                <div className="rounded-lg bg-navy-tint/60 border border-line-strong px-4 py-3 text-sm font-medium text-navy">
                  We have read your document. Please check the information below before adding it to your programme.
                </div>
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Check: {activeBatch.originalFilename}
                      </h2>
                      <span className="text-xs font-medium text-ink-muted">
                        · {IMPORT_SOURCE_LABELS[activeBatch.sourceClassification]}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-muted">
                      {activeBatch.detectedSourceOrganisation && (
                        <>From: <strong>{activeBatch.detectedSourceOrganisation}</strong> · </>
                      )}
                      {activeBatch.detectedYear > 0 && (
                        <>Year: <strong>{activeBatch.detectedYear}</strong> · </>
                      )}
                      Shona names are kept exactly as written. Nothing is saved until you click the button to add them.
                    </p>
                    {activeBatch.documentNotes && (
                      <div className="text-xs text-amber-warn bg-amber-tint border border-gold-border rounded-md px-3 py-1.5 mt-1.5 inline-block">
                        Note: {activeBatch.documentNotes}
                      </div>
                    )}
                  </div>

                  {activeBatch.fileId && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadRef(activeBatch.fileId, activeBatch.originalFilename)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-navy bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open original file</span>
                    </button>
                  )}
                </div>

                {/* Counters & Bulk Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-line">
                  <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm tabular-nums">
                    <span className="text-ink">
                      <strong>{activeBatch.rows.length}</strong> found
                    </span>
                    <span className="text-cong">
                      <strong>{selectedCount}</strong> ready to add
                    </span>
                    <span className="text-amber-warn">
                      <strong>{dupCount}</strong> look similar
                    </span>
                    <span className="text-crimson">
                      <strong>{flaggedCount}</strong> need checking
                    </span>
                    <span className="text-ink-subtle">
                      <strong>{rejectedRowCount}</strong> left out
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => bulkAction('select_ready')}
                      className="px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-md cursor-pointer"
                    >
                      Tick all ready
                    </button>
                    <button
                      type="button"
                      onClick={() => bulkAction('skip_duplicates')}
                      className="px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-md cursor-pointer"
                    >
                      Skip similar ones
                    </button>
                    <button
                      type="button"
                      onClick={() => bulkAction('exclude_incomplete')}
                      className="px-3 py-2 text-xs font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-md cursor-pointer"
                    >
                      Untick incomplete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCommitOpen(true)}
                      disabled={committing || (selectedCount === 0 && rejectedRowCount === 0)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-45 rounded-md cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>
                        Add {selectedCount} {selectedCount === 1 ? 'Activity' : 'Activities'} to Programme
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Editable Preview Table (Desktop) & Card List (Mobile) */}
              {activeBatch.rows.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink-muted">
                  No programme events were detected in this file. Verify the original document or try a clearer scan.
                </div>
              ) : (
                <>
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-canvas border-b border-line text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                          <th className="py-3 px-3 w-10">Inc.</th>
                          <th className="py-3 px-3 min-w-[155px]">Date</th>
                          <th className="py-3 px-3 min-w-[230px]">Event</th>
                          <th className="py-3 px-3 min-w-[190px]">Responsible Organisation</th>
                          <th className="py-3 px-3 min-w-[160px]">Venue</th>
                          <th className="py-3 px-3 min-w-[130px]">Source</th>
                          <th className="py-3 px-3 min-w-[190px]">Status / Duplicate</th>
                          <th className="py-3 px-3 w-20 text-right">Row</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {activeBatch.rows.map((row) => {
                          const rejected = row.reviewStatus === 'rejected';
                          const ready = isRowImportReady(row);
                          const isExpanded = expandedRowId === row.tempId;
                          return (
                            <Fragment key={row.tempId}>
                              <tr
                                className={
                                  rejected
                                    ? 'bg-canvas/60 opacity-55'
                                    : row.duplicateScore > 0
                                      ? 'bg-amber-tint/45'
                                      : !ready
                                        ? 'bg-crimson-tint/40'
                                        : 'bg-surface hover:bg-canvas/30'
                                }
                              >
                                <td className="py-3 px-3 align-top">
                                  <input
                                    type="checkbox"
                                    disabled={rejected}
                                    checked={row.selected && !rejected && row.duplicateAction !== 'skip'}
                                    onChange={(e) =>
                                      updateRow(row.tempId, {
                                        selected: e.target.checked,
                                        duplicateAction:
                                          e.target.checked && row.duplicateAction === 'skip'
                                            ? 'create_new'
                                            : row.duplicateAction,
                                      })
                                    }
                                    aria-label={`Select ${row.title || 'event'}`}
                                    className="mt-1.5 accent-navy cursor-pointer"
                                  />
                                </td>
                                <td className="py-3 px-3 align-top space-y-1.5">
                                  <input
                                    type="date"
                                    disabled={rejected}
                                    value={row.startDate}
                                    onChange={(e) =>
                                      updateRow(row.tempId, {
                                        startDate: e.target.value,
                                        endDate:
                                          !row.endDate || row.endDate < e.target.value
                                            ? e.target.value
                                            : row.endDate,
                                      })
                                    }
                                    className={`w-full px-2 py-1 border rounded bg-surface text-xs font-mono ${
                                      !row.startDate
                                        ? 'border-crimson bg-crimson-tint/40'
                                        : 'border-line-strong'
                                    }`}
                                  />
                                  <input
                                    type="date"
                                    disabled={rejected}
                                    value={row.endDate}
                                    onChange={(e) =>
                                      updateRow(row.tempId, { endDate: e.target.value })
                                    }
                                    aria-label="End date"
                                    className="w-full px-2 py-1 border border-line rounded bg-surface text-[11px] font-mono text-ink-muted"
                                  />
                                </td>
                                <td className="py-3 px-3 align-top space-y-1.5">
                                  <input
                                    type="text"
                                    disabled={rejected}
                                    value={row.title}
                                    placeholder="Event title required"
                                    onChange={(e) =>
                                      updateRow(row.tempId, { title: e.target.value })
                                    }
                                    className={`w-full px-2 py-1 border rounded bg-surface text-xs font-medium text-ink ${
                                      !row.title.trim()
                                        ? 'border-crimson bg-crimson-tint/40'
                                        : 'border-line-strong'
                                    }`}
                                  />
                                  <select
                                    disabled={rejected}
                                    value={row.category}
                                    onChange={(e) =>
                                      updateRow(row.tempId, { category: e.target.value })
                                    }
                                    className="w-full px-2 py-1 border border-line rounded bg-surface text-[11px] text-ink-muted"
                                  >
                                    {EVENT_CATEGORIES.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3 align-top space-y-1.5">
                                  <input
                                    type="text"
                                    disabled={rejected}
                                    value={row.responsibleOrganisation}
                                    placeholder="Organisation / Sungano"
                                    onChange={(e) =>
                                      updateRow(row.tempId, {
                                        responsibleOrganisation: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 border border-line-strong rounded bg-surface text-xs"
                                  />
                                  <select
                                    disabled={rejected}
                                    value={row.leagueId}
                                    onChange={(e) => {
                                      const lid = e.target.value;
                                      const lname =
                                        effectiveLeagues.find((l) => l.id === lid)?.name || '';
                                      updateRow(row.tempId, {
                                        leagueId: lid,
                                        leagueName: lname,
                                      });
                                    }}
                                    className="w-full px-2 py-1 border border-line rounded bg-surface text-[11px] text-ink-muted"
                                  >
                                    <option value="">No linked league</option>
                                    {effectiveLeagues.map((l) => (
                                      <option key={l.id} value={l.id}>
                                        {l.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3 align-top">
                                  <input
                                    type="text"
                                    disabled={rejected}
                                    value={row.venue}
                                    placeholder="Venue (optional)"
                                    onChange={(e) =>
                                      updateRow(row.tempId, { venue: e.target.value })
                                    }
                                    className="w-full px-2 py-1 border border-line-strong rounded bg-surface text-xs"
                                  />
                                </td>
                                <td className="py-3 px-3 align-top space-y-1">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${eventSourceBadgeClasses(
                                      row.sourceType
                                    )}`}
                                  >
                                    {EVENT_SOURCE_LABELS[row.sourceType]}
                                  </span>
                                  <div className="text-[11px] text-ink-subtle truncate max-w-[125px]">
                                    {row.sourceLabel}
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top space-y-1.5">
                                  {rejected ? (
                                    <span className="inline-block text-[11px] font-semibold text-crimson">
                                      Left out
                                    </span>
                                  ) : row.duplicateScore > 0 ? (
                                    <div className="space-y-1">
                                      <div className="text-[11px] font-semibold text-amber-warn flex items-center gap-1">
                                        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        <span>Looks similar to an event you already have</span>
                                      </div>
                                      <div className="text-[10px] text-ink-muted leading-snug">
                                        Matches &ldquo;{row.matchedEventTitle}&rdquo;
                                      </div>
                                      <select
                                        value={row.duplicateAction}
                                        onChange={(e) => {
                                          const act = e.target.value as ImportDuplicateAction;
                                          updateRow(row.tempId, {
                                            duplicateAction: act,
                                            selected: act !== 'skip',
                                          });
                                        }}
                                        className="w-full px-2 py-1 border border-gold-border bg-surface rounded text-[11px]"
                                      >
                                        <option value="skip">Skip this one</option>
                                        <option value="update">Update the existing event</option>
                                        <option value="create_new">Keep both as separate events</option>
                                      </select>
                                    </div>
                                  ) : ready ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cong">
                                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                      <span>Ready to add</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-crimson">
                                      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                      <span>Needs checking</span>
                                    </span>
                                  )}

                                  {row.flags.length > 0 && !rejected && (
                                    <ul className="space-y-0.5 pt-0.5 text-[10px] text-ink-muted leading-snug">
                                      {row.flags.map((f) => (
                                        <li key={f}>• {humanizeFlag(f)}</li>
                                      ))}
                                    </ul>
                                  )}
                                </td>
                                <td className="py-3 px-3 align-top text-right whitespace-nowrap space-x-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedRowId(isExpanded ? null : row.tempId)
                                    }
                                    title="Details & source excerpt"
                                    className="p-1.5 text-ink-muted hover:text-navy rounded cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRow(row.tempId, {
                                        reviewStatus: rejected ? 'pending' : 'rejected',
                                        selected: rejected ? isRowImportReady(row) : false,
                                      })
                                    }
                                    title={rejected ? 'Restore entry' : 'Exclude entry'}
                                    className="p-1.5 text-ink-muted hover:text-crimson rounded cursor-pointer"
                                  >
                                    {rejected ? (
                                      <Check className="w-4 h-4" />
                                    ) : (
                                      <X className="w-4 h-4" />
                                    )}
                                  </button>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr key={`${row.tempId}-exp`} className="bg-canvas/70">
                                  <td colSpan={8} className="px-6 py-3 space-y-2 text-xs">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                      <div>
                                        <label className="block font-semibold text-ink-muted mb-1">
                                          Description
                                        </label>
                                        <textarea
                                          rows={2}
                                          value={row.description}
                                          onChange={(e) =>
                                            updateRow(row.tempId, { description: e.target.value })
                                          }
                                          className="w-full px-2.5 py-1.5 border border-line-strong rounded bg-surface text-xs"
                                        />
                                      </div>
                                      <div>
                                        <div className="font-semibold text-ink-muted mb-1">
                                          Source document excerpt
                                        </div>
                                        <div className="p-2 rounded border border-line bg-surface text-ink-muted italic">
                                          {row.rawExcerpt || 'No verbatim excerpt captured.'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card Layout */}
                  <div className="lg:hidden divide-y divide-line">
                    {activeBatch.rows.map((row) => {
                      const rejected = row.reviewStatus === 'rejected';
                      const ready = isRowImportReady(row);
                      return (
                        <div
                          key={row.tempId}
                          className={`p-4 space-y-3 ${
                            rejected
                              ? 'bg-canvas/60 opacity-60'
                              : row.duplicateScore > 0
                                ? 'bg-amber-tint/40'
                                : !ready
                                  ? 'bg-crimson-tint/35'
                                  : 'bg-surface'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-center gap-2 text-xs font-semibold text-ink">
                              <input
                                type="checkbox"
                                disabled={rejected}
                                checked={row.selected && !rejected && row.duplicateAction !== 'skip'}
                                onChange={(e) =>
                                  updateRow(row.tempId, {
                                    selected: e.target.checked,
                                    duplicateAction:
                                      e.target.checked && row.duplicateAction === 'skip'
                                        ? 'create_new'
                                        : row.duplicateAction,
                                  })
                                }
                                className="accent-navy"
                              />
                              <span>Include</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.tempId, {
                                  reviewStatus: rejected ? 'pending' : 'rejected',
                                  selected: rejected ? isRowImportReady(row) : false,
                                })
                              }
                              className="text-xs font-medium text-crimson cursor-pointer"
                            >
                              {rejected ? 'Restore' : 'Exclude'}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                                Start date
                              </label>
                              <input
                                type="date"
                                disabled={rejected}
                                value={row.startDate}
                                onChange={(e) =>
                                  updateRow(row.tempId, {
                                    startDate: e.target.value,
                                    endDate:
                                      !row.endDate || row.endDate < e.target.value
                                        ? e.target.value
                                        : row.endDate,
                                  })
                                }
                                className="w-full px-2 py-1.5 border border-line-strong rounded text-xs font-mono bg-surface"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                                End date
                              </label>
                              <input
                                type="date"
                                disabled={rejected}
                                value={row.endDate}
                                onChange={(e) =>
                                  updateRow(row.tempId, { endDate: e.target.value })
                                }
                                className="w-full px-2 py-1.5 border border-line rounded text-xs font-mono bg-surface"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                              Event name
                            </label>
                            <input
                              type="text"
                              disabled={rejected}
                              value={row.title}
                              onChange={(e) => updateRow(row.tempId, { title: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-line-strong rounded text-xs font-medium bg-surface"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                                Responsible organisation
                              </label>
                              <input
                                type="text"
                                disabled={rejected}
                                value={row.responsibleOrganisation}
                                onChange={(e) =>
                                  updateRow(row.tempId, {
                                    responsibleOrganisation: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 border border-line-strong rounded text-xs bg-surface"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                                Venue
                              </label>
                              <input
                                type="text"
                                disabled={rejected}
                                value={row.venue}
                                onChange={(e) => updateRow(row.tempId, { venue: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-line-strong rounded text-xs bg-surface"
                              />
                            </div>
                          </div>

                          {row.duplicateScore > 0 && !rejected && (
                            <div className="bg-surface border border-gold-border rounded-lg p-2.5 space-y-1.5 text-xs">
                              <div className="font-semibold text-amber-warn">
                                Looks similar to an event you already have: {row.matchedEventTitle}
                              </div>
                              <select
                                value={row.duplicateAction}
                                onChange={(e) => {
                                  const act = e.target.value as ImportDuplicateAction;
                                  updateRow(row.tempId, {
                                    duplicateAction: act,
                                    selected: act !== 'skip',
                                  });
                                }}
                                className="w-full px-2 py-1.5 border border-line-strong rounded bg-surface text-xs"
                              >
                                <option value="skip">Skip this one</option>
                                <option value="update">Update the existing event</option>
                                <option value="create_new">Keep both as separate events</option>
                              </select>
                            </div>
                          )}

                          {row.flags.length > 0 && !rejected && (
                            <ul className="space-y-0.5 text-xs text-ink-muted leading-snug">
                              {row.flags.map((f) => (
                                <li key={f}>• {humanizeFlag(f)}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}
        </>
      ) : (
        /* Import History Tab */
        <section className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="p-5 border-b border-line flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">Import History</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Audit trail of uploaded documents, review counts, and preserved reference files.
              </p>
            </div>
          </div>

          {importBatches.length === 0 ? (
            <div className="p-12 text-center space-y-2 text-ink-muted">
              <History className="w-7 h-7 mx-auto text-ink-subtle" aria-hidden="true" />
              <div className="text-sm font-medium text-ink">No imports recorded yet</div>
              <p className="text-xs">
                Upload a programme file in the Upload &amp; Review tab to start tracking imports here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas border-b border-line text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    <th className="py-3 px-4">Filename</th>
                    <th className="py-3 px-4">Uploaded</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Extracted</th>
                    <th className="py-3 px-4 text-right">Approved</th>
                    <th className="py-3 px-4 text-right">Rejected</th>
                    <th className="py-3 px-4 text-right">Review</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {importBatches.map((b) => {
                    const ts = (b.createdAt as { seconds?: number })?.seconds;
                    const dateText = ts ? new Date(ts * 1000).toLocaleDateString() : '—';
                    return (
                      <tr key={b.id} className="hover:bg-canvas/40">
                        <td className="py-3 px-4 font-medium text-ink">
                          <div className="truncate max-w-[220px]">{b.originalFilename}</div>
                          <div className="text-[10px] text-ink-subtle font-mono">
                            {formatBytes(b.sizeBytes)} · {b.programmeYear}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-ink-muted whitespace-nowrap">
                          <div>{dateText}</div>
                          <div className="text-[11px] text-ink-subtle">{b.uploadedByName}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-ink">
                            {IMPORT_SOURCE_LABELS[b.sourceClassification]}
                          </div>
                          <div className="text-[11px] text-ink-subtle truncate max-w-[160px]">
                            {b.sourceOrganisation}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{b.totalExtracted}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cong">
                          {b.approvedCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-crimson">
                          {b.rejectedCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-warn">
                          {b.needsReviewCount}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                              STATUS_STYLES[b.status]
                            }`}
                          >
                            {humanizeBatchStatus(b.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => void handleInspectHistoryBatch(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-navy border border-line-strong rounded hover:bg-surface-subtle cursor-pointer"
                          >
                            <Eye className="w-3 h-3" aria-hidden="true" />
                            <span>Inspect</span>
                          </button>
                          {b.fileId && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadRef(b.fileId, b.originalFilename)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-ink-muted border border-line rounded hover:bg-surface-subtle cursor-pointer"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                              <span>File</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {inspectedBatch && (
            <div className="border-t border-line bg-canvas/50 p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Inspected import: {inspectedBatch.originalFilename}
                  </h3>
                  <p className="text-xs text-ink-muted">
                    {inspectedBatch.totalExtracted} extracted rows archived in Cloud Firestore
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedBatch(null)}
                  className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="Close inspection panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {loadingInspect ? (
                <div className="py-6 flex items-center gap-2 text-xs text-ink-muted">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Loading archived rows...</span>
                </div>
              ) : (
                <div className="overflow-x-auto bg-surface border border-line rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-canvas text-[11px] text-ink-muted">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Event</th>
                        <th className="py-2 px-3">Organisation</th>
                        <th className="py-2 px-3">Venue</th>
                        <th className="py-2 px-3">Review</th>
                        <th className="py-2 px-3">Duplicate Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {inspectedItems.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-mono whitespace-nowrap">
                            {it.startDate || '—'}
                          </td>
                          <td className="py-2 px-3 font-medium text-ink">
                            {it.title || '—'}
                          </td>
                          <td className="py-2 px-3 text-ink-muted">
                            {it.responsibleOrganisation || '—'}
                          </td>
                          <td className="py-2 px-3 text-ink-muted">{it.venue || '—'}</td>
                          <td className="py-2 px-3 capitalize">{it.reviewStatus}</td>
                          <td className="py-2 px-3 capitalize text-ink-muted">
                            {it.duplicateAction.replace('_', ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmCommitOpen}
        title="Add these activities to your programme?"
        description={
          activeBatch
            ? `${selectedCount} activities from "${activeBatch.originalFilename}" will be saved as drafts so you can check or edit them anytime. Nothing is published automatically.`
            : ''
        }
        confirmLabel={committing ? 'Adding...' : 'Yes, add them'}
        onConfirm={() => void handleCommitBatch()}
        onCancel={() => setConfirmCommitOpen(false)}
      />
    </div>
  );
}
