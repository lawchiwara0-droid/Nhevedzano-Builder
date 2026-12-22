import {
  ConflictItem,
  DATE_PATTERN,
  EventDraftInput,
  LEVEL_LABELS,
  ProgrammeEvent,
  ProgrammeLevel,
  UserProfile,
} from '../types/programme';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatDisplayDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateRange(start: string, end: string): string {
  if (!start) return '—';
  if (!end || end === start) return formatDisplayDate(start);
  return `${formatDisplayDate(start)} – ${formatDisplayDate(end)}`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime())
      ? ts
      : d.toLocaleString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    const toDateFn = (ts as { toDate?: () => Date }).toDate;
    if (typeof toDateFn === 'function') {
      const d = toDateFn();
      return d.toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  return '—';
}

export function isDateRangeOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  const endA = aEnd || aStart;
  const endB = bEnd || bStart;
  return aStart <= endB && bStart <= endA;
}

export function eventSpansMonth(
  evt: ProgrammeEvent,
  year: number,
  monthIdx: number
): boolean {
  const m = String(monthIdx + 1).padStart(2, '0');
  const firstDay = `${year}-${m}-01`;
  const lastDate = new Date(year, monthIdx + 1, 0).getDate();
  const lastDay = `${year}-${m}-${String(lastDate).padStart(2, '0')}`;
  return isDateRangeOverlap(evt.startDate, evt.endDate || evt.startDate, firstDay, lastDay);
}

export function detectConflicts(events: ProgrammeEvent[]): ConflictItem[] {
  const active = events.filter((e) => e.status !== 'Cancelled');
  const conflicts: ConflictItem[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (!isDateRangeOverlap(a.startDate, a.endDate, b.startDate, b.endDate)) {
        continue;
      }

      // Skip direct parent-child inherited pairings intentionally aligned to the same date
      if (a.parentEventId === b.id || b.parentEventId === a.id) {
        continue;
      }

      // National vs Rangano Huru
      if (
        (a.level === 'national' && b.level === 'rh') ||
        (a.level === 'rh' && b.level === 'national')
      ) {
        const nat = a.level === 'national' ? a : b;
        const rh = a.level === 'rh' ? a : b;
        conflicts.push({
          id: `${a.id}__${b.id}`,
          eventA: nat,
          eventB: rh,
          kind: 'national_rh',
          severity: 'high',
          message: `Rangano Huru event "${rh.title}" overlaps with National event "${nat.title}".`,
        });
        continue;
      }

      // Rangano Huru vs Congregation (same R/H)
      if (
        ((a.level === 'rh' && b.level === 'congregation') ||
          (a.level === 'congregation' && b.level === 'rh')) &&
        a.rhId === b.rhId
      ) {
        const rh = a.level === 'rh' ? a : b;
        const cong = a.level === 'congregation' ? a : b;
        conflicts.push({
          id: `${a.id}__${b.id}`,
          eventA: rh,
          eventB: cong,
          kind: 'rh_congregation',
          severity: 'high',
          message: `Congregation event "${cong.title}" overlaps with Rangano Huru event "${rh.title}".`,
        });
        continue;
      }

      // National vs Congregation
      if (
        (a.level === 'national' && b.level === 'congregation') ||
        (a.level === 'congregation' && b.level === 'national')
      ) {
        const nat = a.level === 'national' ? a : b;
        const cong = a.level === 'congregation' ? a : b;
        conflicts.push({
          id: `${a.id}__${b.id}`,
          eventA: nat,
          eventB: cong,
          kind: 'national_congregation',
          severity: 'high',
          message: `Congregation event "${cong.title}" overlaps with National event "${nat.title}".`,
        });
        continue;
      }

      // Same organisation overlap
      const sameOrg =
        a.level === b.level &&
        (a.level === 'national' ||
          (a.level === 'rh' && a.rhId === b.rhId) ||
          (a.level === 'congregation' && a.congregationId === b.congregationId));

      if (sameOrg) {
        conflicts.push({
          id: `${a.id}__${b.id}`,
          eventA: a,
          eventB: b,
          kind: 'same_org',
          severity: 'medium',
          message: `Two ${LEVEL_LABELS[a.level]} events overlap: "${a.title}" and "${b.title}".`,
        });
      }
    }
  }

  return conflicts;
}

export function getConflictsForDraft(
  draft: {
    id?: string;
    level: ProgrammeLevel;
    rhId: string;
    congregationId: string;
    startDate: string;
    endDate: string;
    parentEventId?: string;
    status: string;
  },
  existingEvents: ProgrammeEvent[]
): ConflictItem[] {
  if (!draft.startDate || draft.status === 'Cancelled') return [];
  const temp: ProgrammeEvent = {
    id: draft.id || '__draft__',
    title: 'This event',
    description: '',
    level: draft.level,
    rhId: draft.rhId,
    congregationId: draft.congregationId,
    organisingBody: '',
    responsiblePerson: '',
    category: '',
    targetParticipants: '',
    preparationRequirements: '',
    notes: '',
    venue: '',
    startDate: draft.startDate,
    endDate: draft.endDate || draft.startDate,
    startTime: '',
    endTime: '',
    status: 'Proposed',
    flexibility: 'preferred',
    parentEventId: draft.parentEventId || '',
    parentEventLevel: '',
    parentEventTitle: '',
    isInherited: false,
    version: 1,
    createdByUid: '',
    updatedByUid: '',
  };
  const filtered = existingEvents.filter((e) => e.id !== draft.id);
  return detectConflicts([...filtered, temp]).filter(
    (c) => c.eventA.id === temp.id || c.eventB.id === temp.id
  );
}

export function validateEventDraft(draft: EventDraftInput): string | null {
  if (!draft.title.trim()) return 'Event title is required.';
  if (draft.title.length > 200) return 'Event title must be 200 characters or fewer.';
  if (!DATE_PATTERN.test(draft.startDate)) return 'Select a valid start date (YYYY-MM-DD).';
  const end = draft.endDate || draft.startDate;
  if (!DATE_PATTERN.test(end)) return 'Select a valid end date (YYYY-MM-DD).';
  if (end < draft.startDate) return 'End date cannot precede start date.';
  if (draft.level === 'rh' && !draft.rhId) return 'Select a Rangano Huru unit for this event.';
  if (draft.level === 'congregation' && (!draft.rhId || !draft.congregationId)) {
    return 'Select both a Rangano Huru and Congregation for this event.';
  }
  if (draft.description.length > 2000) return 'Description must be 2000 characters or fewer.';
  if (draft.preparationRequirements.length > 1000) {
    return 'Preparation requirements must be 1000 characters or fewer.';
  }
  if (draft.notes.length > 1500) return 'Notes must be 1500 characters or fewer.';
  return null;
}

export function canManageLevel(
  profile: UserProfile | null,
  level: ProgrammeLevel,
  rhId = '',
  congregationId = ''
): boolean {
  if (!profile) return false;
  if (profile.role === 'national_admin') return true;
  if (profile.role === 'rh_admin' && level === 'rh') {
    return Boolean(profile.rhId) && (!rhId || profile.rhId === rhId);
  }
  if (profile.role === 'congregation_admin' && level === 'congregation') {
    return (
      Boolean(profile.congregationId) &&
      (!congregationId || profile.congregationId === congregationId)
    );
  }
  return false;
}

export function levelBadgeClasses(level: ProgrammeLevel): string {
  switch (level) {
    case 'national':
      return 'bg-navy text-white';
    case 'rh':
      return 'bg-gold text-white';
    case 'congregation':
      return 'bg-cong text-white';
  }
}

export function levelChipClasses(level: ProgrammeLevel): string {
  switch (level) {
    case 'national':
      return 'bg-navy-tint text-navy border border-navy/20';
    case 'rh':
      return 'bg-gold-tint text-gold-deep border border-gold-border';
    case 'congregation':
      return 'bg-cong-tint text-cong border border-cong-border';
  }
}

export function levelTextColor(level: ProgrammeLevel): string {
  switch (level) {
    case 'national':
      return 'text-navy';
    case 'rh':
      return 'text-gold-deep';
    case 'congregation':
      return 'text-cong';
  }
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'Published':
    case 'Completed':
      return 'text-cong';
    case 'Approved':
      return 'text-navy';
    case 'Pending approval':
      return 'text-gold-deep';
    case 'Cancelled':
      return 'text-crimson';
    default:
      return 'text-ink-muted';
  }
}

export function flexibilityBadgeClasses(flex?: string): string {
  switch (flex) {
    case 'fixed':
      return 'bg-crimson-tint text-crimson border border-red-200';
    case 'flexible':
      return 'bg-cong-tint text-cong border border-cong-border';
    default:
      return 'bg-gold-tint text-gold-deep border border-gold-border';
  }
}

export function sortEvents(events: ProgrammeEvent[]): ProgrammeEvent[] {
  return [...events].sort((a, b) => {
    const cmp = a.startDate.localeCompare(b.startDate);
    if (cmp !== 0) return cmp;
    return (a.startTime || '').localeCompare(b.startTime || '');
  });
}

function escapeCsvCell(value: string | number | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportEventsToCsv(
  events: ProgrammeEvent[],
  filename: string
): void {
  const headers = [
    'Level',
    'Title',
    'Start Date',
    'End Date',
    'Start Time',
    'End Time',
    'Venue',
    'Category',
    'Organising Body',
    'Responsible Person',
    'Target Participants',
    'Preparation Requirements',
    'Status',
    'Parent / Related Event',
    'Description',
    'Notes',
  ];
  const rows = sortEvents(events).map((e) => [
    LEVEL_LABELS[e.level],
    e.title,
    e.startDate,
    e.endDate,
    e.startTime,
    e.endTime,
    e.venue,
    e.category,
    e.organisingBody,
    e.responsiblePerson,
    e.targetParticipants,
    e.preparationRequirements,
    e.status,
    e.parentEventTitle,
    e.description,
    e.notes,
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(','))
    .join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(isoDate: string, addDays = 0): string {
  const d = new Date(`${isoDate}T12:00:00`);
  if (addDays) d.setDate(d.getDate() + addDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function exportEventsToIcs(
  events: ProgrammeEvent[],
  calendarName: string,
  filename: string
): void {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RCI Programme Planner//EN',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'CALSCALE:GREGORIAN',
  ];

  sortEvents(events).forEach((e) => {
    const dtStart = e.startTime
      ? `${toIcsDate(e.startDate)}T${e.startTime.replace(':', '')}00`
      : toIcsDate(e.startDate);
    const dtEnd = e.endTime
      ? `${toIcsDate(e.endDate || e.startDate)}T${e.endTime.replace(':', '')}00`
      : toIcsDate(e.endDate || e.startDate, 1);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${e.id}@rci-programme-2027`);
    lines.push(e.startTime ? `DTSTART:${dtStart}` : `DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(e.endTime ? `DTEND:${dtEnd}` : `DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(`[${LEVEL_LABELS[e.level]}] ${e.title}`)}`);
    if (e.venue) lines.push(`LOCATION:${escapeIcsText(e.venue)}`);
    const descParts = [
      e.description,
      e.responsiblePerson ? `Responsible: ${e.responsiblePerson}` : '',
      e.preparationRequirements ? `Preparation: ${e.preparationRequirements}` : '',
      `Status: ${e.status}`,
    ].filter(Boolean);
    if (descParts.length) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    }
    if (e.status === 'Cancelled') {
      lines.push('STATUS:CANCELLED');
    } else if (e.status === 'Published' || e.status === 'Approved' || e.status === 'Completed') {
      lines.push('STATUS:CONFIRMED');
    } else {
      lines.push('STATUS:TENTATIVE');
    }
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
