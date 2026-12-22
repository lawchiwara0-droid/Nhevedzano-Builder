import {
  AlternativeDateSuggestion,
  ConflictItem,
  ConflictResolution,
  EnrichedConflict,
  ProgrammeEvent,
} from '../types/programme';
import { detectConflicts, isDateRangeOverlap } from './programmeUtils';

function parseIso(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

function formatIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, delta: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + delta);
  return formatIso(d);
}

export function getDurationDays(startDate: string, endDate?: string): number {
  const s = parseIso(startDate);
  const e = parseIso(endDate || startDate);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

function spansWeekend(startDate: string, endDate: string): boolean {
  const days = getDurationDays(startDate, endDate);
  for (let i = 0; i < Math.min(days, 14); i++) {
    const dow = parseIso(addDays(startDate, i)).getDay();
    if (dow === 0 || dow === 6) return true;
  }
  return false;
}

const LEVEL_WEIGHT = {
  national: 3,
  rh: 2,
  congregation: 1,
} as const;

const FLEX_WEIGHT = {
  fixed: 3,
  preferred: 2,
  flexible: 1,
} as const;

/**
 * Determines which event is higher priority (blocking) vs which lower-level
 * or more flexible event should be reviewed for alternative dates.
 */
function orderConflictPair(
  a: ProgrammeEvent,
  b: ProgrammeEvent
): { blockingEvent: ProgrammeEvent; affectedEvent: ProgrammeEvent } {
  if (LEVEL_WEIGHT[a.level] !== LEVEL_WEIGHT[b.level]) {
    return LEVEL_WEIGHT[a.level] > LEVEL_WEIGHT[b.level]
      ? { blockingEvent: a, affectedEvent: b }
      : { blockingEvent: b, affectedEvent: a };
  }
  // Same level: respect fixed > preferred > flexible
  const aFlex = FLEX_WEIGHT[a.flexibility || 'preferred'];
  const bFlex = FLEX_WEIGHT[b.flexibility || 'preferred'];
  if (aFlex !== bFlex) {
    return aFlex > bFlex
      ? { blockingEvent: a, affectedEvent: b }
      : { blockingEvent: b, affectedEvent: a };
  }
  // Tie-break: earlier created/startDate holds priority
  return a.startDate <= b.startDate
    ? { blockingEvent: a, affectedEvent: b }
    : { blockingEvent: b, affectedEvent: a };
}

export function buildConflictKey(
  affectedEvent: ProgrammeEvent,
  blockingEvent: ProgrammeEvent
): string {
  return `${affectedEvent.id}__${blockingEvent.id}__${affectedEvent.startDate}__${blockingEvent.startDate}`;
}

/**
 * Searches 2027 (within +/- 84 days of original start date) for non-overlapping
 * alternative date windows preserving event duration, strictly excluding:
 *   - All National commitments
 *   - Applicable Rangano Huru commitments
 *   - Existing commitments of the same organisation
 */
export function findAlternativeDates(
  affectedEvent: ProgrammeEvent,
  allEvents: ProgrammeEvent[],
  programmeYear = 2027,
  maxSuggestions = 4
): AlternativeDateSuggestion[] {
  const durationDays = getDurationDays(affectedEvent.startDate, affectedEvent.endDate);
  const origStart = parseIso(affectedEvent.startDate);
  const origWeekday = origStart.getDay();
  const origMonth = origStart.getMonth();
  const origWeekend = spansWeekend(
    affectedEvent.startDate,
    affectedEvent.endDate || affectedEvent.startDate
  );

  // Build exclusion pool: National + relevant RH + same org (excluding self and cancelled)
  const blockedEvents = allEvents.filter((e) => {
    if (e.id === affectedEvent.id) return false;
    if (e.status === 'Cancelled') return false;
    if (e.level === 'national') return true;
    if (e.level === 'rh') {
      return affectedEvent.level === 'national'
        ? false
        : e.rhId === affectedEvent.rhId || affectedEvent.level === 'rh';
    }
    // Congregation commitments block only that congregation
    return (
      affectedEvent.level === 'congregation' &&
      e.congregationId === affectedEvent.congregationId
    );
  });

  const yearStart = `${programmeYear}-01-01`;
  const yearEnd = `${programmeYear}-12-31`;

  const candidates: AlternativeDateSuggestion[] = [];
  const seenStarts = new Set<string>();

  // Probe outward from +/-1 day to +/-84 days
  for (let offset = 1; offset <= 84; offset++) {
    for (const sign of [1, -1]) {
      const delta = offset * sign;
      const candStart = addDays(affectedEvent.startDate, delta);
      const candEnd = addDays(candStart, durationDays - 1);

      if (candStart < yearStart || candEnd > yearEnd) continue;
      if (seenStarts.has(candStart)) continue;

      const overlapsBlocked = blockedEvents.some((b) =>
        isDateRangeOverlap(candStart, candEnd, b.startDate, b.endDate || b.startDate)
      );
      if (overlapsBlocked) continue;

      seenStarts.add(candStart);

      const candDateObj = parseIso(candStart);
      const sameWeekday = candDateObj.getDay() === origWeekday;
      const sameMonth = candDateObj.getMonth() === origMonth;
      const weekendPreserved = origWeekend ? spansWeekend(candStart, candEnd) : true;

      // Calculate buffer clearance around upper-level commitments
      const bufferStart = addDays(candStart, -2);
      const bufferEnd = addDays(candEnd, 2);
      const hasUpperBuffer = !blockedEvents.some(
        (b) =>
          (b.level === 'national' || b.level === 'rh') &&
          isDateRangeOverlap(bufferStart, bufferEnd, b.startDate, b.endDate || b.startDate)
      );

      let score = 100;
      if (sameWeekday) score += 28;
      if (weekendPreserved && origWeekend) score += 18;
      if (sameMonth) score += 14;
      if (hasUpperBuffer) score += 10;
      // Slight preference for later dates over earlier dates at equal distance
      score -= Math.round(offset * 0.85);
      if (delta < 0) score -= 2;

      const reasons: string[] = [];
      if (sameWeekday) {
        const wd = candDateObj.toLocaleDateString('en-GB', { weekday: 'long' });
        reasons.push(`Same weekday (${wd})`);
      } else if (weekendPreserved && origWeekend) {
        reasons.push('Preserves weekend');
      }
      reasons.push(
        delta > 0
          ? `${delta} ${delta === 1 ? 'day' : 'days'} later`
          : `${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'day' : 'days'} earlier`
      );
      if (hasUpperBuffer) {
        reasons.push('Clear buffer');
      }

      candidates.push({
        startDate: candStart,
        endDate: candEnd,
        score: Math.max(10, Math.min(99, score)),
        dayDelta: delta,
        reason: reasons.join(' · '),
        sameWeekday,
        sameMonth,
        weekendPreserved,
      });
    }
  }

  // Sort by highest score, then deduplicate to avoid offering 4 adjacent days in the same week
  candidates.sort((a, b) => b.score - a.score);

  const picked: AlternativeDateSuggestion[] = [];
  for (const cand of candidates) {
    if (picked.length >= maxSuggestions) break;
    // Prefer suggestions spaced at least 3 days apart when same-weekday exists
    const tooClose = picked.some((p) => {
      const diff = Math.abs(
        Math.round((parseIso(p.startDate).getTime() - parseIso(cand.startDate).getTime()) / (1000 * 60 * 60 * 24))
      );
      return diff < 3;
    });
    if (!tooClose) picked.push(cand);
  }

  // Backfill if strict spacing yielded fewer than requested
  if (picked.length < maxSuggestions) {
    for (const cand of candidates) {
      if (picked.length >= maxSuggestions) break;
      if (!picked.some((p) => p.startDate === cand.startDate)) {
        picked.push(cand);
      }
    }
  }

  return picked;
}

/**
 * Re-evaluates all programmes dynamically and pairs each conflict with ranked
 * alternative dates and any recorded administrator resolution (approved/rejected).
 */
export function buildEnrichedConflicts(
  allEvents: ProgrammeEvent[],
  resolutions: ConflictResolution[],
  programmeYear = 2027
): EnrichedConflict[] {
  const rawConflicts: ConflictItem[] = detectConflicts(allEvents);

  const latestResByKey = new Map<string, ConflictResolution>();
  resolutions.forEach((res) => {
    latestResByKey.set(res.conflictKey, res);
  });

  const enriched: EnrichedConflict[] = rawConflicts.map((item) => {
    const { blockingEvent, affectedEvent } = orderConflictPair(item.eventA, item.eventB);
    const key = buildConflictKey(affectedEvent, blockingEvent);
    const durationDays = getDurationDays(affectedEvent.startDate, affectedEvent.endDate);
    const suggestions = findAlternativeDates(affectedEvent, allEvents, programmeYear, 4);
    const resolution = latestResByKey.get(key) || null;

    return {
      ...item,
      id: key,
      affectedEvent,
      blockingEvent,
      durationDays,
      suggestions,
      resolution,
    };
  });

  // Sort: unresolved high severity first, then medium, then resolved
  return enriched.sort((a, b) => {
    const aUnres = a.resolution === null ? 0 : 1;
    const bUnres = b.resolution === null ? 0 : 1;
    if (aUnres !== bUnres) return aUnres - bUnres;
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return a.affectedEvent.startDate.localeCompare(b.affectedEvent.startDate);
  });
}
