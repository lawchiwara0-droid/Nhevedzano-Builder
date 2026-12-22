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
import { db, handleFirestoreError } from '../firebase';
import {
  Announcement,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  Congregation,
  ConflictResolution,
  EventDraftInput,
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
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'userPrivate', uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 160);
  const isBootstrap =
    user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  try {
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
      profile = {
        uid: d.uid || uid,
        displayName: d.displayName || displayName,
        role: isBootstrap ? 'national_admin' : d.role,
        rhId: d.rhId || '',
        congregationId: d.congregationId || '',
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
  targetUid: string,
  updates: { role: UserRole; rhId: string; congregationId: string; displayName: string }
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: updates.role,
      rhId: updates.role === 'national_admin' || updates.role === 'member' ? updates.rhId : updates.rhId,
      congregationId: updates.role === 'congregation_admin' ? updates.congregationId : updates.congregationId,
      displayName: updates.displayName.slice(0, 160),
      updatedAt: serverTimestamp(),
    });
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
  action: 'created' | 'inherited' = 'created'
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

