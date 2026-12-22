import {
  DATE_PATTERN,
  EventSourceType,
  ExtractedEventDraft,
  ImportSourceClassification,
  OFFICIAL_LEAGUES,
  ProgrammeEvent,
  ProgrammeLevel,
  SchedulingFlexibility,
  UserProfile,
} from '../types/programme';

function normalizeText(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/['’`"“”.,:;()[\]/\\\-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: string): Set<string> {
  const norm = normalizeText(value);
  if (!norm) return new Set();
  const stop = new Set(['the', 'and', 'of', 'for', 'in', 'at', 'to', 'on', 'a', 'an', 'rci']);
  return new Set(
    norm
      .split(' ')
      .filter((t) => t.length >= 2 && !stop.has(t))
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  a.forEach((t) => {
    if (b.has(t)) intersection++;
  });
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateMatch {
  matchedEventId: string;
  matchedEventTitle: string;
  duplicateScore: number;
  duplicateReason: string;
}

export function detectDuplicateForRow(
  row: Pick<ExtractedEventDraft, 'title' | 'startDate' | 'endDate' | 'venue' | 'responsibleOrganisation'>,
  existingEvents: ProgrammeEvent[]
): DuplicateMatch {
  const normTitle = normalizeText(row.title);
  if (!normTitle && !row.startDate) {
    return { matchedEventId: '', matchedEventTitle: '', duplicateScore: 0, duplicateReason: '' };
  }

  const titleTokens = tokenize(row.title);
  const orgTokens = tokenize(row.responsibleOrganisation);
  const venueTokens = tokenize(row.venue);

  let best: DuplicateMatch = {
    matchedEventId: '',
    matchedEventTitle: '',
    duplicateScore: 0,
    duplicateReason: '',
  };

  for (const evt of existingEvents) {
    if (evt.status === 'Cancelled') continue;
    const evtNormTitle = normalizeText(evt.title);
    const evtTitleTokens = tokenize(evt.title);
    const evtOrgTokens = tokenize(`${evt.organisingBody} ${evt.leagueName || ''}`);
    const evtVenueTokens = tokenize(evt.venue);

    let score = 0;
    const reasons: string[] = [];

    if (normTitle && evtNormTitle && normTitle === evtNormTitle) {
      score += 55;
      reasons.push('Same event name');
    } else {
      const titleSim = jaccardSimilarity(titleTokens, evtTitleTokens);
      if (titleSim >= 0.7) {
        score += 45;
        reasons.push('Very similar event name');
      } else if (titleSim >= 0.45) {
        score += 28;
        reasons.push('Similar event name');
      }
    }

    if (row.startDate && evt.startDate === row.startDate) {
      score += 30;
      reasons.push('Exact date match');
    } else if (row.startDate && evt.startDate) {
      const rEnd = row.endDate && row.endDate >= row.startDate ? row.endDate : row.startDate;
      if (row.startDate <= evt.endDate && rEnd >= evt.startDate) {
        score += 18;
        reasons.push('Overlapping dates');
      }
    }

    const orgSim = jaccardSimilarity(orgTokens, evtOrgTokens);
    if (orgSim >= 0.5 && orgTokens.size > 0) {
      score += 10;
      reasons.push('Same organisation');
    }

    const venueSim = jaccardSimilarity(venueTokens, evtVenueTokens);
    if (venueSim >= 0.5 && venueTokens.size > 0) {
      score += 10;
      reasons.push('Same venue');
    }

    // Require meaningful overlap so unrelated events sharing a single date are not flagged as duplicates
    const isLikelyDuplicate =
      score >= 60 ||
      (normTitle && evtNormTitle === normTitle && row.startDate === evt.startDate) ||
      (score >= 52 && reasons.includes('Same venue') && reasons.includes('Exact date match'));

    if (isLikelyDuplicate && score > best.duplicateScore) {
      best = {
        matchedEventId: evt.id,
        matchedEventTitle: evt.title,
        duplicateScore: Math.min(100, score),
        duplicateReason: reasons.join(' · '),
      };
    }
  }

  return best;
}

export function matchLeagueByOrgText(orgText: string): { leagueId: string; leagueName: string } {
  const norm = normalizeText(orgText);
  if (!norm) return { leagueId: '', leagueName: '' };

  for (const league of OFFICIAL_LEAGUES) {
    const lNorm = normalizeText(league.name);
    if (norm.includes(lNorm) || lNorm.includes(norm)) {
      return { leagueId: league.id, leagueName: league.name };
    }
  }

  const aliases: Array<{ id: string; terms: string[] }> = [
    { id: 'sungano-yevarume', terms: ['varume', 'men s league', 'mens fellowship', 'sungano yevarume'] },
    { id: 'sungano-yemadzimai', terms: ['madzimai', 'women s league', 'womens fellowship', 'sungano yemadzimai'] },
    { id: 'sungano-yevakomana', terms: ['vakomana', 'young men', 'sungano yevakomana'] },
    { id: 'sungano-yevasikana', terms: ['vasikana', 'young women', 'sungano yevasikana'] },
    { id: 'chiedza-chenyika', terms: ['chiedza chenyika', 'chiedza'] },
    { id: 'christian-couples-league', terms: ['christian couples', 'couples league', 'ccl'] },
    { id: 'sunday-school-childrens-ministries', terms: ['sunday school', 'children s ministries', 'childrens ministries'] },
  ];

  for (const a of aliases) {
    if (a.terms.some((t) => norm.includes(t))) {
      const found = OFFICIAL_LEAGUES.find((l) => l.id === a.id);
      if (found) return { leagueId: found.id, leagueName: found.name };
    }
  }

  return { leagueId: '', leagueName: '' };
}

export function computeRowFlags(row: ExtractedEventDraft, programmeYear: number): string[] {
  const set = new Set<string>(
    row.flags.filter(
      (f) =>
        ![
          'Missing event title',
          'Missing date',
          'Invalid date format',
          'End date before start date',
          'Missing venue',
          'Missing organisation',
          'Different year',
        ].includes(f)
    )
  );
  if (!row.title.trim()) set.add('Missing event title');
  if (!row.startDate.trim()) {
    set.add('Missing date');
  } else if (!DATE_PATTERN.test(row.startDate.trim())) {
    set.add('Invalid date format');
  } else if (!row.startDate.startsWith(`${programmeYear}-`)) {
    set.add('Different year');
  }
  if (row.startDate && row.endDate && row.endDate < row.startDate) {
    set.add('End date before start date');
  }
  if (!row.venue.trim()) set.add('Missing venue');
  if (!row.responsibleOrganisation.trim()) set.add('Missing organisation');
  return Array.from(set);
}

export function isRowImportReady(row: ExtractedEventDraft): boolean {
  return (
    row.title.trim().length > 0 &&
    DATE_PATTERN.test(row.startDate.trim()) &&
    (!row.endDate || (DATE_PATTERN.test(row.endDate.trim()) && row.endDate >= row.startDate))
  );
}

export function allowedSourceClassificationsForRole(
  profile: UserProfile
): ImportSourceClassification[] {
  if (profile.role === 'national_admin') {
    return ['national', 'rh', 'league', 'congregation', 'public_holiday', 'school_term'];
  }
  if (profile.role === 'rh_admin') {
    return ['rh', 'league', 'congregation'];
  }
  if (profile.role === 'congregation_admin') {
    return ['congregation', 'league'];
  }
  return [];
}

export function resolveImportTarget(
  classification: ImportSourceClassification,
  profile: UserProfile,
  selectedRhId: string,
  selectedCongId: string
): {
  targetLevel: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  sourceType: EventSourceType;
  defaultFlexibility: SchedulingFlexibility;
} {
  if (classification === 'public_holiday') {
    return {
      targetLevel: 'national',
      rhId: '',
      congregationId: '',
      sourceType: 'public_holiday',
      defaultFlexibility: 'fixed',
    };
  }
  if (classification === 'school_term') {
    return {
      targetLevel: 'national',
      rhId: '',
      congregationId: '',
      sourceType: 'school_term',
      defaultFlexibility: 'fixed',
    };
  }
  if (classification === 'national') {
    return {
      targetLevel: 'national',
      rhId: '',
      congregationId: '',
      sourceType: 'national',
      defaultFlexibility: 'fixed',
    };
  }
  if (classification === 'rh') {
    return {
      targetLevel: 'rh',
      rhId: profile.role === 'rh_admin' ? profile.rhId : selectedRhId,
      congregationId: '',
      sourceType: 'rh',
      defaultFlexibility: 'preferred',
    };
  }
  if (classification === 'congregation') {
    return {
      targetLevel: 'congregation',
      rhId: profile.role === 'national_admin' ? selectedRhId : profile.rhId,
      congregationId:
        profile.role === 'congregation_admin' ? profile.congregationId : selectedCongId,
      sourceType: 'congregation',
      defaultFlexibility: 'flexible',
    };
  }
  // League classification inherits the user's highest permitted level
  if (profile.role === 'national_admin') {
    return {
      targetLevel: 'national',
      rhId: '',
      congregationId: '',
      sourceType: 'league',
      defaultFlexibility: 'preferred',
    };
  }
  if (profile.role === 'rh_admin') {
    return {
      targetLevel: 'rh',
      rhId: profile.rhId,
      congregationId: '',
      sourceType: 'league',
      defaultFlexibility: 'preferred',
    };
  }
  return {
    targetLevel: 'congregation',
    rhId: profile.rhId,
    congregationId: profile.congregationId,
    sourceType: 'league',
    defaultFlexibility: 'flexible',
  };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function eventSourceBadgeClasses(sourceType?: EventSourceType): string {
  switch (sourceType) {
    case 'public_holiday':
      return 'bg-crimson-tint text-crimson border border-red-200';
    case 'school_term':
      return 'bg-navy-tint text-navy border border-line-strong';
    case 'league':
      return 'bg-gold-tint text-gold-deep border border-gold-border';
    case 'national':
      return 'bg-navy text-white';
    case 'rh':
      return 'bg-gold-tint text-gold-deep border border-gold-border';
    case 'congregation':
      return 'bg-cong-tint text-cong border border-cong-border';
    default:
      return 'bg-surface-subtle text-ink-muted border border-line';
  }
}
