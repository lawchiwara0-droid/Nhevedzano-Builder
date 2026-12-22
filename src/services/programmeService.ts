import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError } from '../firebase';
import {
  Announcement,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  Congregation,
  ConflictResolution,
  EventDraftInput,
  ExtractedEventDraft,
  ImportBatch,
  ImportBatchItem,
  ImportBatchStatus,
  ImportSourceClassification,
  League,
  LeagueCoverage,
  LeagueUnit,
  NotificationRecord,
  OFFICIAL_LEAGUES,
  OperationType,
  OrganizationSettings,
  ProgrammeEvent,
  ProgrammeLevel,
  ProgrammeVersion,
  ProgrammeVersionItem,
  RanganoHuru,
  SchedulingFlexibility,
  UserProfile,
  UserRole,
} from '../types/programme';
import { makeSafeId } from '../utils/programmeUtils';

const ORG_SETTINGS_DOC = doc(db, 'settings', 'organization');

function mapDocList<T>(snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }): T[] {
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
}

// -----------------------------------------------------------------------------
// Authentication & User Management
// -----------------------------------------------------------------------------
export function isVerifiedOwnerEmail(user: User | null | undefined): boolean {
  if (!user || !user.emailVerified) return false;
  return (user.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'userPrivate', uid);

  // If Google reports emailVerified=false on a cached session, reload once before evaluating bootstrap
  if (!user.emailVerified) {
    try {
      await user.reload();
    } catch {
      // Ignore transient reload failures and proceed with current auth state
    }
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 160);
  const emailLower = (user.email || '').trim().toLowerCase();
  const isOwnerEmail = emailLower === BOOTSTRAPPED_ADMIN_EMAIL;
  const isBootstrap = Boolean(user.emailVerified && isOwnerEmail);

  try {
    // Ensure fresh token claims for the verified owner before privileged writes
    if (isBootstrap) {
      try {
        await user.getIdToken(true);
      } catch {
        // Proceed with cached token if refresh fails transiently
      }
    }

    const snap = await getDoc(userRef);
    let profile: UserProfile;

    if (!snap.exists()) {
      const initialRole: UserRole = isBootstrap ? 'national_admin' : 'member';
      await setDoc(userRef, {
        uid,
        displayName,
        role: initialRole,
        rhId: '',
        congregationId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        uid,
        displayName,
        role: initialRole,
        rhId: '',
        congregationId: '',
        email: user.email || '',
      };
    } else {
      const d = snap.data() as UserProfile;
      let effectiveRole: UserRole = d.role || 'member';
      let effectiveRhId = d.rhId || '';
      let effectiveCongId = d.congregationId || '';

      // Permanently promote existing owner document if it was previously saved as member or scoped role
      if (isBootstrap && d.role !== 'national_admin') {
        await updateDoc(userRef, {
          role: 'national_admin',
          rhId: '',
          congregationId: '',
          updatedAt: serverTimestamp(),
        });
        effectiveRole = 'national_admin';
        effectiveRhId = '';
        effectiveCongId = '';
      }

      profile = {
        uid: d.uid || uid,
        displayName: d.displayName || displayName,
        role: effectiveRole,
        rhId: effectiveRhId,
        congregationId: effectiveCongId,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        email: user.email || '',
      };
    }

    if (user.email && user.emailVerified) {
      await setDoc(privateRef, {
        uid,
        email: user.email.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    }

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  try {
    const [usersSnap, privSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'userPrivate'), limit(200))),
    ]);
    const emailMap = new Map<string, string>();
    privSnap.docs.forEach((d) => {
      const data = d.data();
      if (typeof data.email === 'string') {
        emailMap.set(d.id, data.email);
      }
    });
    return usersSnap.docs.map((d) => {
      const data = d.data() as UserProfile;
      return {
        ...data,
        uid: d.id,
        email: emailMap.get(d.id) || '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserRole(
  actor: UserProfile,
  targetUid: string,
  updates: { role: UserRole; rhId: string; congregationId: string; displayName: string }
): Promise<void> {
  const path = `users/${targetUid}`;
  const cleanRhId =
    updates.role === 'rh_admin' || updates.role === 'congregation_admin'
      ? updates.rhId
      : '';
  const cleanCongId =
    updates.role === 'congregation_admin' ? updates.congregationId : '';
  const logId = makeSafeId('log');
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'users', targetUid), {
      role: updates.role,
      rhId: cleanRhId,
      congregationId: cleanCongId,
      displayName: updates.displayName.slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      level: 'national',
      rhId: '',
      congregationId: '',
      eventId: targetUid,
      eventTitle: `Role: ${updates.displayName.trim().slice(0, 160) || targetUid}`,
      action: 'updated',
      summary: `Updated role for ${updates.displayName.trim().slice(0, 120) || targetUid} to ${updates.role}.`,
      previousStatus: '',
      newStatus: updates.role,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Organisation Settings
// -----------------------------------------------------------------------------
export async function getOrganizationSettings(): Promise<OrganizationSettings | null> {
  try {
    const snap = await getDoc(ORG_SETTINGS_DOC);
    if (!snap.exists()) return null;
    return snap.data() as OrganizationSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/organization');
  }
}

export async function saveOrganizationSettings(
  actorUid: string,
  settings: Omit<OrganizationSettings, 'updatedAt' | 'updatedByUid'>
): Promise<void> {
  try {
    await setDoc(ORG_SETTINGS_DOC, {
      orgName: settings.orgName.trim().slice(0, 160),
      nationalBodyName: (settings.nationalBodyName || '').trim().slice(0, 160),
      programmeYear: settings.programmeYear,
      motto: (settings.motto || '').trim().slice(0, 300),
      contactEmail: (settings.contactEmail || '').trim().slice(0, 160),
      allowPublicLinks: Boolean(settings.allowPublicLinks),
      setupCompleted: Boolean(settings.setupCompleted),
      currentNationalVersion: settings.currentNationalVersion,
      nationalPublishedAt: settings.nationalPublishedAt || '',
      updatedAt: serverTimestamp(),
      updatedByUid: actorUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/organization');
  }
}

// -----------------------------------------------------------------------------
// Rangano Huru Units
// -----------------------------------------------------------------------------
export async function listRanganoHuru(profile: UserProfile): Promise<RanganoHuru[]> {
  try {
    const q =
      profile.role === 'national_admin'
        ? query(collection(db, 'ranganoHuru'), limit(150))
        : query(collection(db, 'ranganoHuru'), where('status', '==', 'active'), limit(150));
    const snap = await getDocs(q);
    return mapDocList<RanganoHuru>(snap).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ranganoHuru');
  }
}

export async function createRanganoHuru(
  actorUid: string,
  input: { name: string; code?: string; region?: string; leaderName?: string; contactNote?: string }
): Promise<string> {
  const id = makeSafeId('rh');
  try {
    await setDoc(doc(db, 'ranganoHuru', id), {
      name: input.name.trim().slice(0, 160),
      code: (input.code || '').trim().slice(0, 40),
      region: (input.region || '').trim().slice(0, 120),
      leaderName: (input.leaderName || '').trim().slice(0, 160),
      contactNote: (input.contactNote || '').trim().slice(0, 300),
      status: 'active',
      currentVersion: 0,
      publishedAt: '',
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `ranganoHuru/${id}`);
  }
}

export async function updateRanganoHuru(
  id: string,
  updates: Partial<Pick<RanganoHuru, 'name' | 'code' | 'region' | 'leaderName' | 'contactNote' | 'status'>>,
  isNational: boolean
): Promise<void> {
  const path = `ranganoHuru/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.leaderName !== undefined) payload.leaderName = updates.leaderName.trim().slice(0, 160);
    if (updates.contactNote !== undefined) payload.contactNote = updates.contactNote.trim().slice(0, 300);
    if (isNational) {
      if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 160);
      if (updates.code !== undefined) payload.code = updates.code.trim().slice(0, 40);
      if (updates.region !== undefined) payload.region = updates.region.trim().slice(0, 120);
      if (updates.status !== undefined) payload.status = updates.status;
    }
    await updateDoc(doc(db, 'ranganoHuru', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRanganoHuru(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'ranganoHuru', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ranganoHuru/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Member Congregations
// -----------------------------------------------------------------------------
export async function listCongregations(profile: UserProfile): Promise<Congregation[]> {
  try {
    const q =
      profile.role === 'national_admin'
        ? query(collection(db, 'congregations'), limit(300))
        : query(collection(db, 'congregations'), where('status', '==', 'active'), limit(300));
    const snap = await getDocs(q);
    return mapDocList<Congregation>(snap).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'congregations');
  }
}

export async function createCongregation(
  actorUid: string,
  input: { name: string; rhId: string; code?: string; address?: string; pastorName?: string }
): Promise<string> {
  const id = makeSafeId('cong');
  try {
    await setDoc(doc(db, 'congregations', id), {
      name: input.name.trim().slice(0, 160),
      code: (input.code || '').trim().slice(0, 40),
      rhId: input.rhId,
      address: (input.address || '').trim().slice(0, 300),
      pastorName: (input.pastorName || '').trim().slice(0, 160),
      status: 'active',
      currentVersion: 0,
      publishedAt: '',
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `congregations/${id}`);
  }
}

export async function updateCongregation(
  id: string,
  updates: Partial<Pick<Congregation, 'name' | 'code' | 'address' | 'pastorName' | 'status'>>,
  canEditStructural: boolean
): Promise<void> {
  const path = `congregations/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.address !== undefined) payload.address = updates.address.trim().slice(0, 300);
    if (updates.pastorName !== undefined) payload.pastorName = updates.pastorName.trim().slice(0, 160);
    if (canEditStructural) {
      if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 160);
      if (updates.code !== undefined) payload.code = updates.code.trim().slice(0, 40);
      if (updates.status !== undefined) payload.status = updates.status;
    }
    await updateDoc(doc(db, 'congregations', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCongregation(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'congregations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `congregations/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Programme Events (Role-Scoped Reads & Atomic Audit + Notification Writes)
// -----------------------------------------------------------------------------
export async function loadScopedEvents(profile: UserProfile): Promise<ProgrammeEvent[]> {
  try {
    const eventsRef = collection(db, 'events');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(eventsRef, limit(400)));
      return mapDocList<ProgrammeEvent>(snap);
    }

    if (profile.role === 'rh_admin') {
      const queries = [
        getDocs(query(eventsRef, where('level', '==', 'national'), limit(200))),
      ];
      if (profile.rhId) {
        queries.push(getDocs(query(eventsRef, where('rhId', '==', profile.rhId), limit(250))));
      }
      const snaps = await Promise.all(queries);
      const dedup = new Map<string, ProgrammeEvent>();
      snaps.forEach((s) => {
        mapDocList<ProgrammeEvent>(s).forEach((e) => dedup.set(e.id, e));
      });
      return Array.from(dedup.values());
    }

    if (profile.role === 'congregation_admin') {
      const visibleUpper = ['Published', 'Completed', 'Cancelled'];
      const queries = [
        getDocs(
          query(
            eventsRef,
            where('level', '==', 'national'),
            where('status', 'in', visibleUpper),
            limit(200)
          )
        ),
      ];
      if (profile.rhId) {
        queries.push(
          getDocs(
            query(
              eventsRef,
              where('level', '==', 'rh'),
              where('rhId', '==', profile.rhId),
              where('status', 'in', visibleUpper),
              limit(200)
            )
          )
        );
      }
      if (profile.congregationId) {
        queries.push(
          getDocs(
            query(
              eventsRef,
              where('level', '==', 'congregation'),
              where('congregationId', '==', profile.congregationId),
              limit(200)
            )
          )
        );
      }
      const snaps = await Promise.all(queries);
      const dedup = new Map<string, ProgrammeEvent>();
      snaps.forEach((s) => {
        mapDocList<ProgrammeEvent>(s).forEach((e) => dedup.set(e.id, e));
      });
      return Array.from(dedup.values());
    }

    // General Member / Viewer: strictly Published or Completed programmes
    const snap = await getDocs(
      query(eventsRef, where('status', 'in', ['Published', 'Completed']), limit(400))
    );
    return mapDocList<ProgrammeEvent>(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'events');
  }
}

export async function createProgrammeEvent(
  actor: UserProfile,
  draft: EventDraftInput,
  action: 'created' | 'inherited' | 'imported' = 'created'
): Promise<string> {
  const id = makeSafeId('evt');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  try {
    batch.set(doc(db, 'events', id), {
      title: draft.title.trim().slice(0, 200),
      description: draft.description.trim().slice(0, 2000),
      level: draft.level,
      rhId: draft.level === 'national' ? '' : draft.rhId,
      congregationId: draft.level === 'congregation' ? draft.congregationId : '',
      organisingBody: draft.organisingBody.trim().slice(0, 200),
      responsiblePerson: draft.responsiblePerson.trim().slice(0, 200),
      category: draft.category.trim().slice(0, 100),
      targetParticipants: draft.targetParticipants.trim().slice(0, 200),
      preparationRequirements: draft.preparationRequirements.trim().slice(0, 1000),
      notes: draft.notes.trim().slice(0, 1500),
      venue: draft.venue.trim().slice(0, 250),
      startDate: draft.startDate,
      endDate: draft.endDate || draft.startDate,
      startTime: (draft.startTime || '').slice(0, 10),
      endTime: (draft.endTime || '').slice(0, 10),
      status: draft.status,
      flexibility: draft.flexibility || 'preferred',
      parentEventId: draft.parentEventId || '',
      parentEventLevel: draft.parentEventLevel || '',
      parentEventTitle: (draft.parentEventTitle || '').slice(0, 200),
      isInherited: Boolean(draft.isInherited),
      leagueId: (draft.leagueId || '').slice(0, 128),
      leagueName: (draft.leagueName || '').slice(0, 160),
      leagueUnitId: (draft.leagueUnitId || '').slice(0, 128),
      sourceType: draft.sourceType || 'manual',
      sourceLabel: (draft.sourceLabel || '').slice(0, 160),
      importBatchId: (draft.importBatchId || '').slice(0, 128),
      version: 1,
      createdByUid: actor.uid,
      updatedByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'auditLogs', logId), {
      level: draft.level,
      rhId: draft.level === 'national' ? '' : draft.rhId,
      congregationId: draft.level === 'congregation' ? draft.congregationId : '',
      eventId: id,
      eventTitle: draft.title.trim().slice(0, 200),
      action,
      summary:
        action === 'inherited'
          ? `Incorporated "${draft.title.trim()}" from ${draft.parentEventLevel === 'national' ? 'National' : 'Rangano Huru'} programme.`
          : `Added "${draft.title.trim()}" (${draft.startDate}) with status ${draft.status}.`,
      previousStatus: '',
      newStatus: draft.status,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    // Notify lower levels immediately if National or R/H publishes a new event
    if (draft.status === 'Published' && draft.level !== 'congregation') {
      const notifId = makeSafeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        sourceLevel: draft.level,
        targetScope: draft.level === 'national' ? 'all' : 'congregation',
        targetRhId: draft.level === 'national' ? '' : draft.rhId,
        targetCongregationId: '',
        eventId: id,
        eventTitle: draft.title.trim().slice(0, 200),
        changeType: 'created',
        message: `${draft.level === 'national' ? 'National' : 'Rangano Huru'} published new event "${draft.title.trim()}" scheduled for ${draft.startDate}.`,
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `events/${id}`);
  }
}

export async function updateProgrammeEvent(
  actor: UserProfile,
  existingEvent: ProgrammeEvent,
  draft: EventDraftInput
): Promise<void> {
  const logId = makeSafeId('log');
  const batch = writeBatch(db);
  const nextStatus = draft.status;
  const action: AuditLog['action'] =
    nextStatus === 'Cancelled' && existingEvent.status !== 'Cancelled'
      ? 'cancelled'
      : nextStatus === 'Published' && existingEvent.status !== 'Published'
        ? 'published'
        : 'updated';

  try {
    batch.update(doc(db, 'events', existingEvent.id), {
      title: draft.title.trim().slice(0, 200),
      description: draft.description.trim().slice(0, 2000),
      organisingBody: draft.organisingBody.trim().slice(0, 200),
      responsiblePerson: draft.responsiblePerson.trim().slice(0, 200),
      category: draft.category.trim().slice(0, 100),
      targetParticipants: draft.targetParticipants.trim().slice(0, 200),
      preparationRequirements: draft.preparationRequirements.trim().slice(0, 1000),
      notes: draft.notes.trim().slice(0, 1500),
      venue: draft.venue.trim().slice(0, 250),
      startDate: draft.startDate,
      endDate: draft.endDate || draft.startDate,
      startTime: (draft.startTime || '').slice(0, 10),
      endTime: (draft.endTime || '').slice(0, 10),
      status: nextStatus,
      flexibility: draft.flexibility || existingEvent.flexibility || 'preferred',
      parentEventId: draft.parentEventId || '',
      parentEventLevel: draft.parentEventLevel || '',
      parentEventTitle: (draft.parentEventTitle || '').slice(0, 200),
      leagueId: (draft.leagueId || '').slice(0, 128),
      leagueName: (draft.leagueName || '').slice(0, 160),
      leagueUnitId: (draft.leagueUnitId || '').slice(0, 128),
      sourceType: draft.sourceType || existingEvent.sourceType || 'manual',
      sourceLabel: (draft.sourceLabel ?? existingEvent.sourceLabel ?? '').slice(0, 160),
      importBatchId: (draft.importBatchId ?? existingEvent.importBatchId ?? '').slice(0, 128),
      version: (existingEvent.version || 1) + 1,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'auditLogs', logId), {
      level: existingEvent.level,
      rhId: existingEvent.rhId,
      congregationId: existingEvent.congregationId,
      eventId: existingEvent.id,
      eventTitle: draft.title.trim().slice(0, 200),
      action,
      summary:
        action === 'cancelled'
          ? `Cancelled "${draft.title.trim()}" (${draft.startDate}).`
          : action === 'published'
            ? `Published "${draft.title.trim()}" (${draft.startDate}).`
            : `Updated "${draft.title.trim()}" (v${(existingEvent.version || 1) + 1}, ${draft.startDate}).`,
      previousStatus: existingEvent.status,
      newStatus: nextStatus,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    if (
      existingEvent.level !== 'congregation' &&
      (existingEvent.status === 'Published' || nextStatus === 'Published')
    ) {
      const notifId = makeSafeId('ntf');
      const changeType: NotificationRecord['changeType'] =
        action === 'cancelled'
          ? 'cancelled'
          : action === 'published'
            ? 'published'
            : 'updated';
      batch.set(doc(db, 'notifications', notifId), {
        sourceLevel: existingEvent.level,
        targetScope: existingEvent.level === 'national' ? 'all' : 'congregation',
        targetRhId: existingEvent.level === 'national' ? '' : existingEvent.rhId,
        targetCongregationId: '',
        eventId: existingEvent.id,
        eventTitle: draft.title.trim().slice(0, 200),
        changeType,
        message: `${existingEvent.level === 'national' ? 'National' : 'Rangano Huru'} ${changeType} "${draft.title.trim()}" (${draft.startDate}). Review lower-level schedules for conflicts.`,
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `events/${existingEvent.id}`);
  }
}

export async function deleteProgrammeEvent(event: ProgrammeEvent): Promise<void> {
  try {
    await deleteDoc(doc(db, 'events', event.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${event.id}`);
  }
}

// -----------------------------------------------------------------------------
// Programme Publication & Historical Versioning
// -----------------------------------------------------------------------------
export async function publishProgrammeSnapshot(params: {
  actor: UserProfile;
  level: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  scopeName: string;
  nextVersionNumber: number;
  events: ProgrammeEvent[];
  summary: string;
}): Promise<string> {
  const { actor, level, rhId, congregationId, scopeName, nextVersionNumber, events, summary } =
    params;
  const versionId = makeSafeId('ver');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  try {
    // 1. Version metadata doc
    batch.set(doc(db, 'programmeVersions', versionId), {
      level,
      rhId: level === 'national' ? '' : rhId,
      congregationId: level === 'congregation' ? congregationId : '',
      scopeName: scopeName.slice(0, 200),
      versionNumber: nextVersionNumber,
      summary: summary.trim().slice(0, 500) || `Published ${scopeName} programme v${nextVersionNumber}.`,
      eventCount: events.length,
      publishedByUid: actor.uid,
      publishedByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
    });

    // 2. Mark draft/approved events in this scope as Published
    const toPublish = events.filter(
      (e) => e.status === 'Proposed' || e.status === 'Pending approval' || e.status === 'Approved'
    );
    toPublish.slice(0, 120).forEach((evt) => {
      batch.update(doc(db, 'events', evt.id), {
        status: 'Published',
        version: (evt.version || 1) + 1,
        updatedByUid: actor.uid,
        updatedAt: serverTimestamp(),
      });
    });

    // 3. Snapshot items subcollection (bounded to stay safely inside batch limits)
    events.slice(0, 150).forEach((evt, index) => {
      const itemRef = doc(db, 'programmeVersions', versionId, 'items', `item_${index + 1}`);
      batch.set(itemRef, {
        title: evt.title.slice(0, 200),
        startDate: evt.startDate.slice(0, 10),
        endDate: (evt.endDate || evt.startDate).slice(0, 10),
        venue: (evt.venue || '').slice(0, 250),
        category: (evt.category || '').slice(0, 100),
        status: toPublish.some((p) => p.id === evt.id) ? 'Published' : evt.status,
      });
    });

    // 4. Update parent version counter
    if (level === 'national') {
      batch.update(ORG_SETTINGS_DOC, {
        currentNationalVersion: nextVersionNumber,
        nationalPublishedAt: nowIso,
        updatedAt: serverTimestamp(),
        updatedByUid: actor.uid,
      });
    } else if (level === 'rh' && rhId) {
      batch.update(doc(db, 'ranganoHuru', rhId), {
        currentVersion: nextVersionNumber,
        publishedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    } else if (level === 'congregation' && congregationId) {
      batch.update(doc(db, 'congregations', congregationId), {
        currentVersion: nextVersionNumber,
        publishedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Audit log
    batch.set(doc(db, 'auditLogs', logId), {
      level,
      rhId: level === 'national' ? '' : rhId,
      congregationId: level === 'congregation' ? congregationId : '',
      eventId: versionId,
      eventTitle: `${scopeName} v${nextVersionNumber}`,
      action: 'published',
      summary: summary.trim().slice(0, 500) || `Published programme v${nextVersionNumber} with ${events.length} events.`,
      previousStatus: `v${nextVersionNumber - 1}`,
      newStatus: `v${nextVersionNumber}`,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    // 6. Cross-level notification
    const notifId = makeSafeId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      sourceLevel: level,
      targetScope: level === 'national' ? 'all' : level === 'rh' ? 'congregation' : 'congregation',
      targetRhId: level === 'national' ? '' : rhId,
      targetCongregationId: level === 'congregation' ? congregationId : '',
      eventId: versionId,
      eventTitle: `${scopeName} v${nextVersionNumber}`,
      changeType: 'published',
      message: `${scopeName} published programme version ${nextVersionNumber} (${events.length} events).`,
      createdByUid: actor.uid,
      createdByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return versionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `programmeVersions/${versionId}`);
  }
}

export async function listProgrammeVersions(
  profile: UserProfile,
  level: ProgrammeLevel,
  rhId = '',
  congregationId = ''
): Promise<ProgrammeVersion[]> {
  try {
    const colRef = collection(db, 'programmeVersions');
    let q;
    if (level === 'national') {
      q = query(colRef, where('level', '==', 'national'), limit(30));
    } else if (level === 'rh') {
      const scopeRh = rhId || profile.rhId;
      if (profile.role === 'national_admin' && !scopeRh) {
        q = query(colRef, where('level', '==', 'rh'), limit(50));
      } else {
        if (!scopeRh) return [];
        q = query(colRef, where('level', '==', 'rh'), where('rhId', '==', scopeRh), limit(30));
      }
    } else {
      const scopeCong = congregationId || profile.congregationId;
      if (profile.role === 'national_admin' && !scopeCong) {
        q = query(colRef, where('level', '==', 'congregation'), limit(50));
      } else if (profile.role === 'rh_admin' && !scopeCong && profile.rhId) {
        q = query(colRef, where('level', '==', 'congregation'), where('rhId', '==', profile.rhId), limit(50));
      } else {
        if (!scopeCong) return [];
        q = query(
          colRef,
          where('level', '==', 'congregation'),
          where('congregationId', '==', scopeCong),
          limit(30)
        );
      }
    }
    const snap = await getDocs(q);
    return mapDocList<ProgrammeVersion>(snap).sort((a, b) => b.versionNumber - a.versionNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'programmeVersions');
  }
}

export async function listVersionItems(versionId: string): Promise<ProgrammeVersionItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'programmeVersions', versionId, 'items'), limit(200))
    );
    return mapDocList<ProgrammeVersionItem>(snap).sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `programmeVersions/${versionId}/items`);
  }
}

// -----------------------------------------------------------------------------
// Announcements
// -----------------------------------------------------------------------------
export async function loadScopedAnnouncements(profile: UserProfile): Promise<Announcement[]> {
  try {
    const colRef = collection(db, 'announcements');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(100)));
      return mapDocList<Announcement>(snap);
    }

    const queries = [getDocs(query(colRef, where('level', '==', 'national'), limit(50)))];
    if (profile.rhId) {
      queries.push(
        getDocs(query(colRef, where('level', '==', 'rh'), where('rhId', '==', profile.rhId), limit(50)))
      );
      if (profile.role === 'rh_admin') {
        queries.push(
          getDocs(
            query(
              colRef,
              where('level', '==', 'congregation'),
              where('rhId', '==', profile.rhId),
              limit(50)
            )
          )
        );
      }
    }
    if (profile.congregationId) {
      queries.push(
        getDocs(
          query(
            colRef,
            where('level', '==', 'congregation'),
            where('congregationId', '==', profile.congregationId),
            limit(50)
          )
        )
      );
    }
    const snaps = await Promise.all(queries);
    const dedup = new Map<string, Announcement>();
    snaps.forEach((s) => {
      mapDocList<Announcement>(s).forEach((a) => dedup.set(a.id, a));
    });
    return Array.from(dedup.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export async function createAnnouncement(
  actor: UserProfile,
  input: {
    title: string;
    body: string;
    level: ProgrammeLevel;
    rhId: string;
    congregationId: string;
    priority: 'normal' | 'important';
  }
): Promise<string> {
  const id = makeSafeId('ann');
  try {
    await setDoc(doc(db, 'announcements', id), {
      title: input.title.trim().slice(0, 200),
      body: input.body.trim().slice(0, 2000),
      level: input.level,
      rhId: input.level === 'national' ? '' : input.rhId,
      congregationId: input.level === 'congregation' ? input.congregationId : '',
      priority: input.priority,
      createdByUid: actor.uid,
      createdByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Notifications & Read Markers
// -----------------------------------------------------------------------------
export async function loadScopedNotifications(profile: UserProfile): Promise<NotificationRecord[]> {
  try {
    const colRef = collection(db, 'notifications');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(100)));
      return mapDocList<NotificationRecord>(snap);
    }

    const queries = [getDocs(query(colRef, where('targetScope', '==', 'all'), limit(50)))];
    if (profile.role === 'rh_admin') {
      queries.push(getDocs(query(colRef, where('targetScope', '==', 'rh'), limit(50))));
      if (profile.rhId) {
        queries.push(
          getDocs(
            query(
              colRef,
              where('targetScope', '==', 'congregation'),
              where('targetRhId', '==', profile.rhId),
              limit(50)
            )
          )
        );
      }
    } else if (profile.role === 'congregation_admin' && profile.rhId) {
      queries.push(
        getDocs(
          query(
            colRef,
            where('targetScope', '==', 'congregation'),
            where('targetRhId', '==', profile.rhId),
            limit(50)
          )
        )
      );
    }

    const snaps = await Promise.all(queries);
    const dedup = new Map<string, NotificationRecord>();
    snaps.forEach((s) => {
      mapDocList<NotificationRecord>(s).forEach((n) => dedup.set(n.id, n));
    });
    return Array.from(dedup.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function loadReadNotificationIds(uid: string): Promise<Set<string>> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'readNotifications'), limit(300))
    );
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/readNotifications`);
  }
}

export async function markNotificationRead(uid: string, notificationId: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'readNotifications', notificationId), {
      notificationId,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${uid}/readNotifications/${notificationId}`
    );
  }
}

export async function markAllNotificationsRead(
  uid: string,
  ids: string[]
): Promise<void> {
  if (!ids.length) return;
  const batch = writeBatch(db);
  ids.slice(0, 100).forEach((nid) => {
    batch.set(doc(db, 'users', uid, 'readNotifications', nid), {
      notificationId: nid,
      readAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/readNotifications`);
  }
}

// -----------------------------------------------------------------------------
// Audit Logs (Programme Change History)
// -----------------------------------------------------------------------------
export async function loadScopedAuditLogs(profile: UserProfile): Promise<AuditLog[]> {
  if (profile.role === 'member') return [];
  try {
    const colRef = collection(db, 'auditLogs');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(150)));
      return mapDocList<AuditLog>(snap);
    }
    const queries = [getDocs(query(colRef, where('level', '==', 'national'), limit(60)))];
    if (profile.rhId) {
      queries.push(getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(80))));
    }
    if (profile.role === 'congregation_admin' && profile.congregationId) {
      queries.push(
        getDocs(query(colRef, where('congregationId', '==', profile.congregationId), limit(80)))
      );
    }
    const snaps = await Promise.all(queries);
    const dedup = new Map<string, AuditLog>();
    snaps.forEach((s) => {
      mapDocList<AuditLog>(s).forEach((l) => dedup.set(l.id, l));
    });
    return Array.from(dedup.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

// -----------------------------------------------------------------------------
// Intelligent Scheduling Conflict Resolutions
// -----------------------------------------------------------------------------
export async function loadScopedConflictResolutions(
  profile: UserProfile
): Promise<ConflictResolution[]> {
  if (profile.role === 'member') return [];
  try {
    const colRef = collection(db, 'conflictResolutions');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(200)));
      return mapDocList<ConflictResolution>(snap);
    }
    const queries = [];
    if (profile.role === 'rh_admin') {
      queries.push(getDocs(query(colRef, where('affectedLevel', '==', 'national'), limit(50))));
      if (profile.rhId) {
        queries.push(getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(100))));
      }
    } else if (profile.role === 'congregation_admin') {
      if (profile.rhId) {
        queries.push(getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(80))));
      }
      if (profile.congregationId) {
        queries.push(
          getDocs(query(colRef, where('congregationId', '==', profile.congregationId), limit(80)))
        );
      }
    }
    if (!queries.length) return [];
    const snaps = await Promise.all(queries);
    const dedup = new Map<string, ConflictResolution>();
    snaps.forEach((s) => {
      mapDocList<ConflictResolution>(s).forEach((r) => dedup.set(r.id, r));
    });
    return Array.from(dedup.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'conflictResolutions');
  }
}

export async function approveConflictReschedule(params: {
  actor: UserProfile;
  conflictKey: string;
  affectedEvent: ProgrammeEvent;
  blockingEvent: ProgrammeEvent;
  newStartDate: string;
  newEndDate: string;
  note: string;
}): Promise<void> {
  const { actor, conflictKey, affectedEvent, blockingEvent, newStartDate, newEndDate, note } =
    params;
  const resId = makeSafeId('res');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  try {
    // 1. Move only the approved affected event
    batch.update(doc(db, 'events', affectedEvent.id), {
      startDate: newStartDate,
      endDate: newEndDate || newStartDate,
      version: (affectedEvent.version || 1) + 1,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    // 2. Record resolution decision
    batch.set(doc(db, 'conflictResolutions', resId), {
      conflictKey: conflictKey.slice(0, 200),
      affectedEventId: affectedEvent.id,
      blockingEventId: blockingEvent.id,
      affectedLevel: affectedEvent.level,
      rhId: affectedEvent.rhId,
      congregationId: affectedEvent.congregationId,
      status: 'approved',
      originalStartDate: affectedEvent.startDate,
      originalEndDate: affectedEvent.endDate || affectedEvent.startDate,
      chosenStartDate: newStartDate,
      chosenEndDate: newEndDate || newStartDate,
      note: note.trim().slice(0, 500) || `Approved reschedule to avoid conflict with "${blockingEvent.title}".`,
      resolvedByUid: actor.uid,
      resolvedByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
    });

    // 3. Immutable audit trail
    batch.set(doc(db, 'auditLogs', logId), {
      level: affectedEvent.level,
      rhId: affectedEvent.rhId,
      congregationId: affectedEvent.congregationId,
      eventId: affectedEvent.id,
      eventTitle: affectedEvent.title.slice(0, 200),
      action: 'updated',
      summary: `Approved reschedule from ${affectedEvent.startDate} to ${newStartDate} to resolve conflict with "${blockingEvent.title}".`,
      previousStatus: affectedEvent.status,
      newStatus: affectedEvent.status,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conflictResolutions/${resId}`);
  }
}

export async function rejectConflictSuggestion(params: {
  actor: UserProfile;
  conflictKey: string;
  affectedEvent: ProgrammeEvent;
  blockingEvent: ProgrammeEvent;
  note: string;
}): Promise<void> {
  const { actor, conflictKey, affectedEvent, blockingEvent, note } = params;
  const resId = makeSafeId('res');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  try {
    batch.set(doc(db, 'conflictResolutions', resId), {
      conflictKey: conflictKey.slice(0, 200),
      affectedEventId: affectedEvent.id,
      blockingEventId: blockingEvent.id,
      affectedLevel: affectedEvent.level,
      rhId: affectedEvent.rhId,
      congregationId: affectedEvent.congregationId,
      status: 'rejected',
      originalStartDate: affectedEvent.startDate,
      originalEndDate: affectedEvent.endDate || affectedEvent.startDate,
      chosenStartDate: '',
      chosenEndDate: '',
      note: note.trim().slice(0, 500) || `Retained original date (${affectedEvent.startDate}) despite overlap with "${blockingEvent.title}".`,
      resolvedByUid: actor.uid,
      resolvedByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'auditLogs', logId), {
      level: affectedEvent.level,
      rhId: affectedEvent.rhId,
      congregationId: affectedEvent.congregationId,
      eventId: affectedEvent.id,
      eventTitle: affectedEvent.title.slice(0, 200),
      action: 'updated',
      summary: `Rejected suggested reschedule and kept "${affectedEvent.title}" on ${affectedEvent.startDate}.`,
      previousStatus: affectedEvent.status,
      newStatus: affectedEvent.status,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 160),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conflictResolutions/${resId}`);
  }
}

// -----------------------------------------------------------------------------
// National Leagues, Sungano Structures & Coverage Monitoring
// -----------------------------------------------------------------------------
export async function listLeagues(profile: UserProfile): Promise<League[]> {
  try {
    const q =
      profile.role === 'national_admin'
        ? query(collection(db, 'leagues'), limit(50))
        : query(collection(db, 'leagues'), where('status', '==', 'active'), limit(50));
    const snap = await getDocs(q);
    return mapDocList<League>(snap)
      .map((l) => ({ ...l, isPersisted: true }))
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leagues');
  }
}

export async function initialiseOfficialLeagues(
  actorUid: string,
  existingIds: Set<string>
): Promise<number> {
  const missing = OFFICIAL_LEAGUES.filter((l) => !existingIds.has(l.id));
  if (!missing.length) return 0;
  const batch = writeBatch(db);
  missing.forEach((l) => {
    batch.set(doc(db, 'leagues', l.id), {
      name: l.name.slice(0, 160),
      description: l.description.slice(0, 500),
      structureType: l.structureType,
      usesRanganoHuru: l.usesRanganoHuru,
      usesSungano: l.usesSungano,
      sunganoLabel: l.sunganoLabel.slice(0, 80),
      nationalLeaderName: '',
      nationalContactEmail: '',
      nationalContactPhone: '',
      nationalCurrentVersion: 0,
      nationalPublishedAt: '',
      status: 'active',
      displayOrder: l.displayOrder,
      updatedByUid: actorUid,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'leagues');
  }
}

export async function saveLeague(
  actorUid: string,
  league: Omit<League, 'updatedAt' | 'updatedByUid' | 'isPersisted'>
): Promise<void> {
  const path = `leagues/${league.id}`;
  try {
    await setDoc(doc(db, 'leagues', league.id), {
      name: league.name.trim().slice(0, 160),
      description: (league.description || '').trim().slice(0, 500),
      structureType: league.structureType,
      usesRanganoHuru: Boolean(league.usesRanganoHuru),
      usesSungano: Boolean(league.usesSungano),
      sunganoLabel: (league.sunganoLabel || 'Sungano').trim().slice(0, 80),
      nationalLeaderName: (league.nationalLeaderName || '').trim().slice(0, 160),
      nationalContactEmail: (league.nationalContactEmail || '').trim().slice(0, 160),
      nationalContactPhone: (league.nationalContactPhone || '').trim().slice(0, 60),
      nationalCurrentVersion: league.nationalCurrentVersion || 0,
      nationalPublishedAt: (league.nationalPublishedAt || '').slice(0, 40),
      status: league.status || 'active',
      displayOrder: league.displayOrder ?? 1,
      updatedByUid: actorUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listLeagueUnits(profile: UserProfile): Promise<LeagueUnit[]> {
  try {
    const colRef = collection(db, 'leagueUnits');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(400)));
      return mapDocList<LeagueUnit>(snap).sort((a, b) => a.name.localeCompare(b.name));
    }
    if (profile.role === 'rh_admin' && profile.rhId) {
      const snap = await getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(300)));
      return mapDocList<LeagueUnit>(snap).sort((a, b) => a.name.localeCompare(b.name));
    }
    if (profile.role === 'congregation_admin' && profile.rhId) {
      const snap = await getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(300)));
      return mapDocList<LeagueUnit>(snap).sort((a, b) => a.name.localeCompare(b.name));
    }
    const snap = await getDocs(query(colRef, where('status', '==', 'active'), limit(300)));
    return mapDocList<LeagueUnit>(snap).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leagueUnits');
  }
}

export async function createLeagueUnit(
  actorUid: string,
  input: Omit<LeagueUnit, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('lunit');
  try {
    await setDoc(doc(db, 'leagueUnits', id), {
      leagueId: input.leagueId,
      unitType: input.unitType,
      name: input.name.trim().slice(0, 160),
      rhId: input.rhId || '',
      congregationId: input.congregationId || '',
      leaderName: (input.leaderName || '').trim().slice(0, 160),
      contactPhone: (input.contactPhone || '').trim().slice(0, 60),
      contactEmail: (input.contactEmail || '').trim().slice(0, 160),
      contactNote: (input.contactNote || '').trim().slice(0, 300),
      programmeStatus: input.programmeStatus || 'not_received',
      status: input.status || 'active',
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `leagueUnits/${id}`);
  }
}

export async function updateLeagueUnit(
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
): Promise<void> {
  const path = `leagueUnits/${unit.id}`;
  try {
    await updateDoc(doc(db, 'leagueUnits', unit.id), {
      ...(updates.name !== undefined ? { name: updates.name.trim().slice(0, 160) } : {}),
      ...(updates.leaderName !== undefined ? { leaderName: updates.leaderName.trim().slice(0, 160) } : {}),
      ...(updates.contactPhone !== undefined ? { contactPhone: updates.contactPhone.trim().slice(0, 60) } : {}),
      ...(updates.contactEmail !== undefined ? { contactEmail: updates.contactEmail.trim().slice(0, 160) } : {}),
      ...(updates.contactNote !== undefined ? { contactNote: updates.contactNote.trim().slice(0, 300) } : {}),
      ...(updates.programmeStatus !== undefined ? { programmeStatus: updates.programmeStatus } : {}),
      ...(updates.status !== undefined ? { status: updates.status } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLeagueUnit(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leagueUnits', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `leagueUnits/${id}`);
  }
}

export async function listLeagueCoverage(profile: UserProfile): Promise<LeagueCoverage[]> {
  if (profile.role === 'member') return [];
  try {
    const colRef = collection(db, 'leagueCoverage');
    if (profile.role === 'national_admin') {
      const snap = await getDocs(query(colRef, limit(400)));
      return mapDocList<LeagueCoverage>(snap);
    }
    if (!profile.rhId) return [];
    const snap = await getDocs(query(colRef, where('rhId', '==', profile.rhId), limit(150)));
    return mapDocList<LeagueCoverage>(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leagueCoverage');
  }
}

export async function saveLeagueCoverage(
  actor: UserProfile,
  input: {
    leagueId: string;
    rhId: string;
    programmeYear: number;
    receivedProgramme: boolean;
    submittedProgramme: boolean;
    completedPlanning: boolean;
    notes: string;
  }
): Promise<string> {
  const id = `${input.leagueId}__${input.rhId}__${input.programmeYear}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  try {
    await setDoc(doc(db, 'leagueCoverage', id), {
      leagueId: input.leagueId,
      rhId: input.rhId,
      programmeYear: input.programmeYear,
      receivedProgramme: Boolean(input.receivedProgramme),
      submittedProgramme: Boolean(input.submittedProgramme),
      completedPlanning: Boolean(input.completedPlanning),
      notes: (input.notes || '').trim().slice(0, 500),
      updatedByUid: actor.uid,
      updatedByName: actor.displayName.slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leagueCoverage/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Import Centre (Batches, Review Items, Commit Approved Imports & Downloads)
// -----------------------------------------------------------------------------
export async function listImportBatches(profile: UserProfile): Promise<ImportBatch[]> {
  if (profile.role === 'member') return [];
  try {
    const colRef = collection(db, 'importBatches');
    let q;
    if (profile.role === 'national_admin') {
      q = query(colRef, limit(100));
    } else if (profile.role === 'rh_admin' && profile.rhId) {
      q = query(colRef, where('rhId', '==', profile.rhId), limit(100));
    } else if (profile.role === 'congregation_admin' && profile.congregationId) {
      q = query(colRef, where('congregationId', '==', profile.congregationId), limit(100));
    } else {
      q = query(colRef, where('uploadedByUid', '==', profile.uid), limit(50));
    }
    const snap = await getDocs(q);
    return mapDocList<ImportBatch>(snap).sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number })?.seconds || 0;
      const tb = (b.createdAt as { seconds?: number })?.seconds || 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'importBatches');
  }
}

export async function loadImportBatchItems(batchId: string): Promise<ImportBatchItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'importBatches', batchId, 'items'), limit(250))
    );
    return mapDocList<ImportBatchItem>(snap).sort((a, b) =>
      (a.startDate || '9999-99-99').localeCompare(b.startDate || '9999-99-99')
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `importBatches/${batchId}/items`);
  }
}

export async function createImportBatchWithItems(
  actor: UserProfile,
  meta: {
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
    documentNotes: string;
    rows: ExtractedEventDraft[];
  }
): Promise<string> {
  const batchId = makeSafeId('imp');
  const needsReviewCount = meta.rows.filter(
    (r) => r.flags.length > 0 || r.confidence === 'low' || r.duplicateScore > 0
  ).length;

  try {
    await setDoc(doc(db, 'importBatches', batchId), {
      originalFilename: meta.originalFilename.slice(0, 255),
      fileId: meta.fileId.slice(0, 128),
      mimeType: meta.mimeType.slice(0, 120),
      sizeBytes: Math.max(0, Math.min(20000000, Math.round(meta.sizeBytes || 0))),
      extractionMethod: meta.extractionMethod,
      sourceClassification: meta.sourceClassification,
      sourceOrganisation: (meta.sourceOrganisation || '').slice(0, 160),
      targetLevel: meta.targetLevel,
      rhId: meta.targetLevel === 'national' ? '' : meta.rhId,
      congregationId: meta.targetLevel === 'congregation' ? meta.congregationId : '',
      leagueId: (meta.leagueId || '').slice(0, 128),
      programmeYear: meta.programmeYear,
      totalExtracted: meta.rows.length,
      approvedCount: 0,
      rejectedCount: 0,
      needsReviewCount,
      skippedDuplicatesCount: 0,
      updatedExistingCount: 0,
      documentNotes: (meta.documentNotes || '').slice(0, 500),
      status: meta.rows.length > 0 ? 'in_review' : 'extracted',
      uploadedByUid: actor.uid,
      uploadedByName: actor.displayName.slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Save extracted items in bounded write batches (keep well under Firestore 500 ops limit)
    for (let i = 0; i < meta.rows.length; i += 200) {
      const slice = meta.rows.slice(i, i + 200);
      const wb = writeBatch(db);
      slice.forEach((row) => {
        const itemId = makeSafeId('impi');
        wb.set(doc(db, 'importBatches', batchId, 'items', itemId), {
          title: row.title.slice(0, 200),
          description: row.description.slice(0, 2000),
          startDate: row.startDate.slice(0, 10),
          endDate: row.endDate.slice(0, 10),
          startTime: row.startTime.slice(0, 10),
          endTime: row.endTime.slice(0, 10),
          venue: row.venue.slice(0, 250),
          responsibleOrganisation: row.responsibleOrganisation.slice(0, 200),
          category: row.category.slice(0, 100),
          sourceLabel: row.sourceLabel.slice(0, 160),
          sourceType: row.sourceType,
          confidence: row.confidence,
          flags: row.flags.join('; ').slice(0, 500),
          reviewStatus: row.reviewStatus,
          duplicateAction: row.duplicateAction,
          matchedEventId: row.matchedEventId.slice(0, 128),
          importedEventId: '',
          rawExcerpt: row.rawExcerpt.slice(0, 500),
        });
      });
      await wb.commit();
    }

    return batchId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `importBatches/${batchId}`);
  }
}

export async function commitApprovedImports(params: {
  actor: UserProfile;
  batchId: string;
  originalFilename: string;
  sourceClassification: ImportSourceClassification;
  targetLevel: ProgrammeLevel;
  rhId: string;
  congregationId: string;
  leagueId: string;
  programmeYear: number;
  defaultFlexibility: SchedulingFlexibility;
  rows: ExtractedEventDraft[];
  existingEvents: ProgrammeEvent[];
  initialEventStatus: 'Proposed' | 'Pending approval';
}): Promise<{
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  rejectedCount: number;
}> {
  const {
    actor,
    batchId,
    originalFilename,
    sourceClassification,
    targetLevel,
    rhId,
    congregationId,
    leagueId,
    programmeYear,
    defaultFlexibility,
    rows,
    existingEvents,
    initialEventStatus,
  } = params;

  const existingMap = new Map(existingEvents.map((e) => [e.id, e]));
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let rejectedCount = 0;
  const touchedLeagueIds = new Set<string>();
  if (leagueId) touchedLeagueIds.add(leagueId);

  try {
    // Load existing subcollection items so we can mirror final review states
    const itemSnap = await getDocs(
      query(collection(db, 'importBatches', batchId, 'items'), limit(250))
    );
    const existingItemIds = itemSnap.docs.map((d) => d.id);

    const effectiveRhId = targetLevel === 'national' ? '' : rhId;
    const effectiveCongId = targetLevel === 'congregation' ? congregationId : '';

    // Process approved rows one-by-one or in small atomic batches (never auto-publish!)
    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx];
      const itemId = existingItemIds[idx] || makeSafeId('impi');
      const itemRef = doc(db, 'importBatches', batchId, 'items', itemId);

      if (row.reviewStatus === 'rejected') {
        rejectedCount++;
        await setDoc(itemRef, {
          title: row.title.slice(0, 200),
          description: row.description.slice(0, 2000),
          startDate: row.startDate.slice(0, 10),
          endDate: row.endDate.slice(0, 10),
          startTime: row.startTime.slice(0, 10),
          endTime: row.endTime.slice(0, 10),
          venue: row.venue.slice(0, 250),
          responsibleOrganisation: row.responsibleOrganisation.slice(0, 200),
          category: row.category.slice(0, 100),
          sourceLabel: row.sourceLabel.slice(0, 160),
          sourceType: row.sourceType,
          confidence: row.confidence,
          flags: row.flags.join('; ').slice(0, 500),
          reviewStatus: 'rejected',
          duplicateAction: row.duplicateAction,
          matchedEventId: row.matchedEventId.slice(0, 128),
          importedEventId: '',
          rawExcerpt: row.rawExcerpt.slice(0, 500),
        });
        continue;
      }

      if (!row.selected || row.duplicateAction === 'skip' || row.reviewStatus === 'skipped') {
        if (row.duplicateAction === 'skip') skippedCount++;
        await setDoc(itemRef, {
          title: row.title.slice(0, 200),
          description: row.description.slice(0, 2000),
          startDate: row.startDate.slice(0, 10),
          endDate: row.endDate.slice(0, 10),
          startTime: row.startTime.slice(0, 10),
          endTime: row.endTime.slice(0, 10),
          venue: row.venue.slice(0, 250),
          responsibleOrganisation: row.responsibleOrganisation.slice(0, 200),
          category: row.category.slice(0, 100),
          sourceLabel: row.sourceLabel.slice(0, 160),
          sourceType: row.sourceType,
          confidence: row.confidence,
          flags: row.flags.join('; ').slice(0, 500),
          reviewStatus: row.duplicateAction === 'skip' ? 'skipped' : 'pending',
          duplicateAction: row.duplicateAction,
          matchedEventId: row.matchedEventId.slice(0, 128),
          importedEventId: '',
          rawExcerpt: row.rawExcerpt.slice(0, 500),
        });
        continue;
      }

      const rowLeagueId = (row.leagueId || leagueId || '').slice(0, 128);
      const rowLeagueName = (row.leagueName || '').slice(0, 160);
      if (rowLeagueId) touchedLeagueIds.add(rowLeagueId);

      // Update existing record only when user explicitly selected 'update'
      if (row.duplicateAction === 'update' && row.matchedEventId) {
        const target = existingMap.get(row.matchedEventId);
        const canUpdateTarget =
          target &&
          (actor.role === 'national_admin' ||
            (target.level === 'rh' && actor.role === 'rh_admin' && target.rhId === actor.rhId) ||
            (target.level === 'congregation' &&
              actor.role === 'rh_admin' &&
              target.rhId === actor.rhId) ||
            (target.level === 'congregation' &&
              actor.role === 'congregation_admin' &&
              target.congregationId === actor.congregationId)) &&
          !(actor.role !== 'national_admin' && (target.status === 'Completed' || target.status === 'Cancelled'));

        if (target && canUpdateTarget) {
          const wb = writeBatch(db);
          wb.update(doc(db, 'events', target.id), {
            title: row.title.trim().slice(0, 200),
            description: (row.description || target.description || '').trim().slice(0, 2000),
            organisingBody: (row.responsibleOrganisation || target.organisingBody || '')
              .trim()
              .slice(0, 200),
            category: (row.category || target.category || 'Other').trim().slice(0, 100),
            venue: (row.venue || target.venue || '').trim().slice(0, 250),
            startDate: row.startDate,
            endDate: row.endDate && row.endDate >= row.startDate ? row.endDate : row.startDate,
            startTime: (row.startTime || target.startTime || '').slice(0, 10),
            endTime: (row.endTime || target.endTime || '').slice(0, 10),
            leagueId: rowLeagueId || target.leagueId || '',
            leagueName: rowLeagueName || target.leagueName || '',
            sourceType: row.sourceType || sourceClassification,
            sourceLabel: (row.sourceLabel || originalFilename).slice(0, 160),
            importBatchId: batchId,
            version: (target.version || 1) + 1,
            updatedByUid: actor.uid,
            updatedAt: serverTimestamp(),
          });
          wb.set(doc(db, 'auditLogs', makeSafeId('log')), {
            level: target.level,
            rhId: target.rhId,
            congregationId: target.congregationId,
            eventId: target.id,
            eventTitle: row.title.trim().slice(0, 200),
            action: 'imported',
            summary: `Updated existing event "${row.title.trim()}" via Import Centre (${originalFilename}).`,
            previousStatus: target.status,
            newStatus: target.status,
            actorUid: actor.uid,
            actorName: actor.displayName.slice(0, 160),
            actorRole: actor.role,
            createdAt: serverTimestamp(),
          });
          wb.set(itemRef, {
            title: row.title.slice(0, 200),
            description: row.description.slice(0, 2000),
            startDate: row.startDate.slice(0, 10),
            endDate: row.endDate.slice(0, 10),
            startTime: row.startTime.slice(0, 10),
            endTime: row.endTime.slice(0, 10),
            venue: row.venue.slice(0, 250),
            responsibleOrganisation: row.responsibleOrganisation.slice(0, 200),
            category: row.category.slice(0, 100),
            sourceLabel: row.sourceLabel.slice(0, 160),
            sourceType: row.sourceType,
            confidence: row.confidence,
            flags: row.flags.join('; ').slice(0, 500),
            reviewStatus: 'approved',
            duplicateAction: 'update',
            matchedEventId: target.id,
            importedEventId: target.id,
            rawExcerpt: row.rawExcerpt.slice(0, 500),
          });
          await wb.commit();
          updatedCount++;
          continue;
        }
      }

      // Create new non-published event (strictly Proposed or Pending approval)
      const evtId = makeSafeId('evt');
      const wb = writeBatch(db);
      const flexibility: SchedulingFlexibility =
        row.isPublicHoliday || row.isSchoolTerm ? 'fixed' : defaultFlexibility;

      wb.set(doc(db, 'events', evtId), {
        title: row.title.trim().slice(0, 200),
        description: row.description.trim().slice(0, 2000),
        level: targetLevel,
        rhId: effectiveRhId,
        congregationId: effectiveCongId,
        organisingBody: row.responsibleOrganisation.trim().slice(0, 200),
        responsiblePerson: '',
        category: row.isPublicHoliday || row.isSchoolTerm
          ? 'Community & Special Day'
          : (row.category || 'Other').trim().slice(0, 100),
        targetParticipants: '',
        preparationRequirements: '',
        notes: row.rawExcerpt ? `Imported from ${originalFilename}. Excerpt: ${row.rawExcerpt}`.slice(0, 1500) : `Imported from ${originalFilename}.`.slice(0, 1500),
        venue: row.venue.trim().slice(0, 250),
        startDate: row.startDate,
        endDate: row.endDate && row.endDate >= row.startDate ? row.endDate : row.startDate,
        startTime: (row.startTime || '').slice(0, 10),
        endTime: (row.endTime || '').slice(0, 10),
        status: initialEventStatus,
        flexibility,
        parentEventId: '',
        parentEventLevel: '',
        parentEventTitle: '',
        isInherited: false,
        leagueId: rowLeagueId,
        leagueName: rowLeagueName,
        leagueUnitId: '',
        sourceType: row.isPublicHoliday
          ? 'public_holiday'
          : row.isSchoolTerm
            ? 'school_term'
            : row.sourceType || sourceClassification,
        sourceLabel: (row.sourceLabel || originalFilename).slice(0, 160),
        importBatchId: batchId,
        version: 1,
        createdByUid: actor.uid,
        updatedByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      wb.set(doc(db, 'auditLogs', makeSafeId('log')), {
        level: targetLevel,
        rhId: effectiveRhId,
        congregationId: effectiveCongId,
        eventId: evtId,
        eventTitle: row.title.trim().slice(0, 200),
        action: 'imported',
        summary: `Imported "${row.title.trim()}" (${row.startDate}) from ${originalFilename} as ${initialEventStatus}.`,
        previousStatus: '',
        newStatus: initialEventStatus,
        actorUid: actor.uid,
        actorName: actor.displayName.slice(0, 160),
        actorRole: actor.role,
        createdAt: serverTimestamp(),
      });

      wb.set(itemRef, {
        title: row.title.slice(0, 200),
        description: row.description.slice(0, 2000),
        startDate: row.startDate.slice(0, 10),
        endDate: row.endDate.slice(0, 10),
        startTime: row.startTime.slice(0, 10),
        endTime: row.endTime.slice(0, 10),
        venue: row.venue.slice(0, 250),
        responsibleOrganisation: row.responsibleOrganisation.slice(0, 200),
        category: row.category.slice(0, 100),
        sourceLabel: row.sourceLabel.slice(0, 160),
        sourceType: row.sourceType,
        confidence: row.confidence,
        flags: row.flags.join('; ').slice(0, 500),
        reviewStatus: 'approved',
        duplicateAction: row.duplicateAction === 'none' ? 'none' : 'create_new',
        matchedEventId: row.matchedEventId.slice(0, 128),
        importedEventId: evtId,
        rawExcerpt: row.rawExcerpt.slice(0, 500),
      });

      await wb.commit();
      createdCount++;
    }

    // Automatically mark league programme as received in coverage when RH scope is known
    if (effectiveRhId && (actor.role === 'national_admin' || actor.role === 'rh_admin')) {
      for (const lid of touchedLeagueIds) {
        if (!lid) continue;
        const covId = `${lid}__${effectiveRhId}__${programmeYear}`.replace(/[^a-zA-Z0-9_-]/g, '_');
        const covRef = doc(db, 'leagueCoverage', covId);
        const existingCov = await getDoc(covRef);
        if (existingCov.exists()) {
          await updateDoc(covRef, {
            receivedProgramme: true,
            updatedByUid: actor.uid,
            updatedByName: actor.displayName.slice(0, 160),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(covRef, {
            leagueId: lid,
            rhId: effectiveRhId,
            programmeYear,
            receivedProgramme: true,
            submittedProgramme: false,
            completedPlanning: false,
            notes: `Updated automatically after import of ${originalFilename}.`.slice(0, 500),
            updatedByUid: actor.uid,
            updatedByName: actor.displayName.slice(0, 160),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    const totalApproved = createdCount + updatedCount;
    const finalStatus: ImportBatchStatus =
      totalApproved === 0 && rejectedCount === rows.length && rows.length > 0
        ? 'rejected'
        : totalApproved > 0 && totalApproved + rejectedCount + skippedCount >= rows.length
          ? 'imported'
          : totalApproved > 0
            ? 'partially_imported'
            : 'in_review';

    await updateDoc(doc(db, 'importBatches', batchId), {
      approvedCount: totalApproved,
      rejectedCount,
      needsReviewCount: Math.max(0, rows.length - totalApproved - rejectedCount - skippedCount),
      skippedDuplicatesCount: skippedCount,
      updatedExistingCount: updatedCount,
      status: finalStatus,
      updatedAt: serverTimestamp(),
    });

    return { createdCount, updatedCount, skippedCount, rejectedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `importBatches/${batchId}`);
  }
}

export async function downloadImportReferenceFile(
  fileId: string,
  originalFilename: string
): Promise<void> {
  const user = auth?.currentUser;
  if (!user) throw new Error('You must be signed in to download reference files.');
  const token = await user.getIdToken();
  const resp = await fetch(`/api/import/files/${encodeURIComponent(fileId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    let msg = 'Could not download original reference file.';
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = originalFilename || 'reference-document';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


