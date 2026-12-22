export type UserRole = 'national_admin' | 'rh_admin' | 'congregation_admin' | 'member';

export type ProgrammeLevel = 'national' | 'rh' | 'congregation';

export type NavSection =
  | 'dashboard'
  | 'calendar'
  | 'conflicts'
  | 'national'
  | 'rh'
  | 'congregation'
  | 'notifications'
  | 'reports'
  | 'admin'
  | 'demo'
  | 'guide'
  | 'leagues'
  | 'import'
  | 'nhevedzano'
  | 'wizard'
  | 'assistant';

export const SCHEDULING_FLEXIBILITIES = ['fixed', 'preferred', 'flexible'] as const;

export type SchedulingFlexibility = (typeof SCHEDULING_FLEXIBILITIES)[number];

export const FLEXIBILITY_LABELS: Record<SchedulingFlexibility, string> = {
  fixed: 'Fixed',
  preferred: 'Preferred date',
  flexible: 'Flexible',
};

export const FLEXIBILITY_DESCRIPTIONS: Record<SchedulingFlexibility, string> = {
  fixed: 'Cannot be rescheduled without explicit authorisation.',
  preferred: 'Preferred date, but negotiable if a higher-level conflict arises.',
  flexible: 'May be considered for alternative dates when conflicts occur.',
};

export const EVENT_STATUSES = [
  'Proposed',
  'Pending approval',
  'Approved',
  'Published',
  'Completed',
  'Cancelled',
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_CATEGORIES = [
  'Worship & Prayer',
  'Conference / Convention',
  'Synod & Governance',
  'Rangano Huru Meeting',
  'Leadership & Training',
  'Women (Madzimai)',
  'Men (Varume)',
  'Youth & Students',
  'Sunday School',
  'Music & Festival',
  'Evangelism & Outreach',
  'Fundraising',
  'Retreat / Family',
  'Ordination & Licensing',
  'Community & Special Day',
  'Other',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  national_admin: 'National Administrator',
  rh_admin: 'Rangano Huru Administrator',
  congregation_admin: 'Congregation Administrator',
  member: 'General Member / Viewer',
};

export const LEVEL_LABELS: Record<ProgrammeLevel, string> = {
  national: 'RCI National',
  rh: 'Rangano Huru',
  congregation: 'Congregation',
};

export const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'daddysash5@gmail.com';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface OrganizationSettings {
  orgName: string;
  nationalBodyName?: string;
  programmeYear: number;
  motto?: string;
  contactEmail?: string;
  allowPublicLinks: boolean;
  setupCompleted: boolean;
  currentNationalVersion: number;
  nationalPublishedAt?: string;
  updatedAt?: unknown;
  updatedByUid: string;
}

export interface RanganoHuru {
  id: string;
  name: string;
  code?: string;
  region?: string;
  leaderName?: string;
  contactNote?: string;
  status: 'active' | 'archived';
  currentVersion: number;
  publishedAt?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Congregation {
  id: string;
  name: string;
  code?: string;
  rhId: string;
  address?: string;
  pastorName?: string;
  status: 'active' | 'archived';
  currentVersion: number;
  publishedAt?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  rhId: string;
  congregationId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  email?: string; // Loaded only for owner/national_admin from userPrivate
}

export interface ProgrammeEvent {
  id: string;
  title: string;
  description: string;
  level: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  organisingBody: string;
  responsiblePerson: string;
  category: string;
  targetParticipants: string;
  preparationRequirements: string;
  notes: string;
  venue: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  status: EventStatus;
  flexibility: SchedulingFlexibility;
  parentEventId: string;
  parentEventLevel: '' | 'national' | 'rh';
  parentEventTitle: string;
  isInherited: boolean;
  leagueId?: string;
  leagueName?: string;
  leagueUnitId?: string;
  sourceType?: EventSourceType;
  sourceLabel?: string;
  importBatchId?: string;
  version: number;
  createdByUid: string;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProgrammeVersion {
  id: string;
  level: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  scopeName: string;
  versionNumber: number;
  summary: string;
  eventCount: number;
  publishedByUid: string;
  publishedByName: string;
  createdAt?: unknown;
}

export interface ProgrammeVersionItem {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  venue: string;
  category: string;
  status: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  level: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  priority: 'normal' | 'important';
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  sourceLevel: ProgrammeLevel;
  targetScope: 'all' | 'rh' | 'congregation';
  targetRhId: string;
  targetCongregationId: string;
  eventId: string;
  eventTitle: string;
  changeType: 'published' | 'created' | 'updated' | 'cancelled';
  message: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  level: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  eventId: string;
  eventTitle: string;
  action: 'created' | 'updated' | 'cancelled' | 'published' | 'inherited' | 'imported';
  summary: string;
  previousStatus: string;
  newStatus: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  createdAt?: unknown;
}

export interface ConflictItem {
  id: string;
  eventA: ProgrammeEvent;
  eventB: ProgrammeEvent;
  kind: 'national_rh' | 'rh_congregation' | 'national_congregation' | 'same_org';
  severity: 'high' | 'medium';
  message: string;
}

export interface ConflictResolution {
  id: string;
  conflictKey: string;
  affectedEventId: string;
  blockingEventId: string;
  affectedLevel: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  status: 'approved' | 'rejected';
  originalStartDate: string;
  originalEndDate: string;
  chosenStartDate: string;
  chosenEndDate: string;
  note: string;
  resolvedByUid: string;
  resolvedByName: string;
  createdAt?: unknown;
}

export interface AlternativeDateSuggestion {
  startDate: string;
  endDate: string;
  score: number;
  dayDelta: number;
  reason: string;
  sameWeekday: boolean;
  sameMonth: boolean;
  weekendPreserved: boolean;
}

export interface EnrichedConflict extends ConflictItem {
  /** The lower-level (or more flexible) event recommended for review */
  affectedEvent: ProgrammeEvent;
  /** The higher-level (or fixed) event claiming the date */
  blockingEvent: ProgrammeEvent;
  durationDays: number;
  suggestions: AlternativeDateSuggestion[];
  resolution: ConflictResolution | null;
}

export type ReportType =
  | 'national'
  | 'rh'
  | 'congregation'
  | 'monthly'
  | 'upcoming'
  | 'nhevedzano'
  | 'changes';

export type EventDraftInput = Omit<
  ProgrammeEvent,
  'id' | 'version' | 'createdByUid' | 'updatedByUid' | 'createdAt' | 'updatedAt'
>;

// -----------------------------------------------------------------------------
// National Leagues & Sungano Registry
// -----------------------------------------------------------------------------
export const LEAGUE_STRUCTURE_TYPES = [
  'national_rh_sungano_cong',
  'national_rh_cong',
  'national_cong',
  'national_only',
] as const;

export type LeagueStructureType = (typeof LEAGUE_STRUCTURE_TYPES)[number];

export const STRUCTURE_TYPE_LABELS: Record<LeagueStructureType, string> = {
  national_rh_sungano_cong: 'National → Rangano Huru → Sungano / Local → Congregations',
  national_rh_cong: 'National → Rangano Huru → Congregations',
  national_cong: 'National → Congregations (direct)',
  national_only: 'National administration only',
};

export type LeagueUnitType = 'rh_rep' | 'sungano' | 'congregation_rep';

export const LEAGUE_UNIT_TYPE_LABELS: Record<LeagueUnitType, string> = {
  rh_rep: 'Rangano Huru representation',
  sungano: 'Sungano / local structure',
  congregation_rep: 'Congregational representation',
};

export type LeagueProgrammeStatus = 'not_received' | 'received' | 'submitted' | 'completed';

export const LEAGUE_PROGRAMME_STATUS_LABELS: Record<LeagueProgrammeStatus, string> = {
  not_received: 'Not yet received',
  received: 'Programme received',
  submitted: 'Programme submitted',
  completed: 'Planning completed',
};

export interface League {
  id: string;
  name: string;
  description?: string;
  structureType: LeagueStructureType;
  usesRanganoHuru: boolean;
  usesSungano: boolean;
  sunganoLabel: string;
  nationalLeaderName?: string;
  nationalContactEmail?: string;
  nationalContactPhone?: string;
  nationalCurrentVersion: number;
  nationalPublishedAt?: string;
  status: 'active' | 'archived';
  displayOrder: number;
  updatedByUid?: string;
  updatedAt?: unknown;
  /** True when the record exists only as an uninitialised default template */
  isPersisted?: boolean;
}

export interface LeagueUnit {
  id: string;
  leagueId: string;
  unitType: LeagueUnitType;
  name: string;
  rhId: string;
  congregationId: string;
  leaderName?: string;
  contactPhone?: string;
  contactEmail?: string;
  contactNote?: string;
  programmeStatus: LeagueProgrammeStatus;
  status: 'active' | 'archived';
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeagueCoverage {
  id: string;
  leagueId: string;
  rhId: string;
  programmeYear: number;
  receivedProgramme: boolean;
  submittedProgramme: boolean;
  completedPlanning: boolean;
  notes: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt?: unknown;
}

/**
 * The seven official RCI National Leagues and Church Organisations.
 * Note: "Sunday School (Children's Ministries)" must always use this exact display name.
 */
export const OFFICIAL_LEAGUES: Array<{
  id: string;
  name: string;
  description: string;
  structureType: LeagueStructureType;
  usesRanganoHuru: boolean;
  usesSungano: boolean;
  sunganoLabel: string;
  displayOrder: number;
}> = [
  {
    id: 'sungano-yevarume',
    name: 'Sungano yeVarume',
    description: 'Men’s fellowship and ministry league across national, regional, and local church life.',
    structureType: 'national_rh_sungano_cong',
    usesRanganoHuru: true,
    usesSungano: true,
    sunganoLabel: 'Sungano',
    displayOrder: 1,
  },
  {
    id: 'sungano-yemadzimai',
    name: 'Sungano yeMadzimai',
    description: 'Women’s fellowship and ministry league across national, regional, and local church life.',
    structureType: 'national_rh_sungano_cong',
    usesRanganoHuru: true,
    usesSungano: true,
    sunganoLabel: 'Sungano',
    displayOrder: 2,
  },
  {
    id: 'sungano-yevakomana',
    name: 'Sungano yeVakomana',
    description: 'Young men’s ministry league coordinating discipleship, fellowship, and conventions.',
    structureType: 'national_rh_sungano_cong',
    usesRanganoHuru: true,
    usesSungano: true,
    sunganoLabel: 'Sungano',
    displayOrder: 3,
  },
  {
    id: 'sungano-yevasikana',
    name: 'Sungano yeVasikana',
    description: 'Young women’s ministry league coordinating fellowship, leadership, and training.',
    structureType: 'national_rh_sungano_cong',
    usesRanganoHuru: true,
    usesSungano: true,
    sunganoLabel: 'Sungano',
    displayOrder: 4,
  },
  {
    id: 'chiedza-chenyika',
    name: 'Chiedza Chenyika',
    description: 'Evangelism, witness, and outreach organisation serving congregations and communities.',
    structureType: 'national_rh_sungano_cong',
    usesRanganoHuru: true,
    usesSungano: true,
    sunganoLabel: 'Branch / Sungano',
    displayOrder: 5,
  },
  {
    id: 'christian-couples-league',
    name: 'Christian Couples League',
    description: 'Marriage and family ministry supporting Christian households across the church.',
    structureType: 'national_rh_cong',
    usesRanganoHuru: true,
    usesSungano: false,
    sunganoLabel: 'Local Chapter',
    displayOrder: 6,
  },
  {
    id: 'sunday-school-childrens-ministries',
    name: "Sunday School (Children's Ministries)",
    description: 'Children’s Christian education, youth discipleship, and Sunday teaching ministry.',
    structureType: 'national_rh_cong',
    usesRanganoHuru: true,
    usesSungano: false,
    sunganoLabel: 'Class / Ministry Group',
    displayOrder: 7,
  },
];

// -----------------------------------------------------------------------------
// Import Centre & Document Extraction
// -----------------------------------------------------------------------------
export type EventSourceType =
  | 'manual'
  | 'national'
  | 'rh'
  | 'league'
  | 'congregation'
  | 'public_holiday'
  | 'school_term';

export const IMPORT_SOURCE_CLASSIFICATIONS = [
  'national',
  'rh',
  'league',
  'congregation',
  'public_holiday',
  'school_term',
] as const;

export type ImportSourceClassification = (typeof IMPORT_SOURCE_CLASSIFICATIONS)[number];

export const IMPORT_SOURCE_LABELS: Record<ImportSourceClassification, string> = {
  national: 'National',
  rh: 'Rangano Huru',
  league: 'Sungano / League',
  congregation: 'Congregation',
  public_holiday: 'Public Holidays',
  school_term: 'School Terms',
};

export const EVENT_SOURCE_LABELS: Record<EventSourceType, string> = {
  manual: 'Direct entry',
  national: 'National',
  rh: 'Rangano Huru',
  league: 'Sungano / League',
  congregation: 'Congregation',
  public_holiday: 'Public Holiday',
  school_term: 'School Term',
};

export type ImportDuplicateAction = 'none' | 'skip' | 'update' | 'create_new';
export type ImportReviewStatus = 'pending' | 'approved' | 'rejected' | 'skipped';
export type ImportBatchStatus =
  | 'extracted'
  | 'in_review'
  | 'partially_imported'
  | 'imported'
  | 'rejected';

export interface ImportBatch {
  id: string;
  originalFilename: string;
  fileId: string;
  mimeType: string;
  sizeBytes: number;
  extractionMethod: 'ocr_multimodal' | 'structured_text';
  sourceClassification: ImportSourceClassification;
  sourceOrganisation: string;
  targetLevel: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  leagueId: string;
  programmeYear: number;
  totalExtracted: number;
  approvedCount: number;
  rejectedCount: number;
  needsReviewCount: number;
  skippedDuplicatesCount: number;
  updatedExistingCount: number;
  documentNotes: string;
  status: ImportBatchStatus;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ImportBatchItem {
  id: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  responsibleOrganisation: string;
  category: string;
  sourceLabel: string;
  sourceType: EventSourceType;
  confidence: 'high' | 'medium' | 'low';
  flags: string;
  reviewStatus: ImportReviewStatus;
  duplicateAction: ImportDuplicateAction;
  matchedEventId: string;
  importedEventId: string;
  rawExcerpt: string;
}

export interface ExtractedEventDraft {
  tempId: string;
  selected: boolean;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  responsibleOrganisation: string;
  category: string;
  isPublicHoliday: boolean;
  isSchoolTerm: boolean;
  sourceType: EventSourceType;
  sourceLabel: string;
  confidence: 'high' | 'medium' | 'low';
  flags: string[];
  rawExcerpt: string;
  reviewStatus: ImportReviewStatus;
  duplicateAction: ImportDuplicateAction;
  matchedEventId: string;
  matchedEventTitle: string;
  duplicateScore: number;
  duplicateReason: string;
  importedEventId: string;
  leagueId: string;
  leagueName: string;
}

export interface ServerExtractResultItem {
  ok: boolean;
  fileId?: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  extractionMethod?: 'ocr_multimodal' | 'structured_text';
  detectedYear?: number;
  detectedSourceOrganisation?: string;
  detectedLevel?: '' | ProgrammeLevel;
  documentNotes?: string;
  events?: Array<{
    title: string;
    description: string;
    startDate: string;
    endDate: string;
    startTime: string;
    endTime: string;
    venue: string;
    responsibleOrganisation: string;
    category: string;
    isPublicHoliday: boolean;
    isSchoolTerm: boolean;
    confidence: 'high' | 'medium' | 'low';
    flags: string[];
    rawExcerpt: string;
  }>;
  error?: string;
}

// -----------------------------------------------------------------------------
// AI Programme Assistant (Gemini-powered)
// -----------------------------------------------------------------------------
export type AssistantIntent =
  | 'general'
  | 'build_programme'
  | 'find_dates'
  | 'check_clashes'
  | 'generate_nhevedzano'
  | 'import_guide';

export type AssistantSourceKind =
  | 'inherited_national'
  | 'inherited_rh'
  | 'league'
  | 'holiday_term'
  | 'existing_local'
  | 'suggested_local';

export interface AssistantSuggestedDate {
  title: string;
  startDate: string;
  endDate: string;
  reason: string;
  avoidedEvents: string[];
  venue?: string;
  category?: string;
}

export interface AssistantProposedItem {
  tempId: string;
  selected: boolean;
  title: string;
  startDate: string;
  endDate: string;
  venue: string;
  category: string;
  responsibleOrganisation: string;
  sourceKind: AssistantSourceKind;
  parentEventId: string;
  parentEventLevel: '' | 'national' | 'rh';
  flexibility: SchedulingFlexibility;
  applicability: 'recommended' | 'optional_check';
  rationale: string;
  warnings: string[];
  isDateOfficial: boolean;
}

export interface AssistantResponse {
  reply: string;
  intent: AssistantIntent;
  suggestedDates: AssistantSuggestedDate[];
  proposedItems: AssistantProposedItem[];
  clashSummary: string[];
  quickAction?: 'import' | 'conflicts' | 'nhevedzano' | 'wizard' | 'national' | 'rh' | 'congregation' | '';
  disclaimer?: string;
}

export interface AssistantChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  response?: AssistantResponse;
}



