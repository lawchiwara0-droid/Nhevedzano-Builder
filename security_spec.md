# Security Specification — RCI Congregational Annual Programme Planner 2027

## 1. Data Invariants
1. **Hierarchy Integrity**: National events (`level == 'national'`) can only be created, modified, or deleted by a verified `national_admin`. Lower levels (`rh_admin`, `congregation_admin`, `member`) can never overwrite or alter upper-level programmes.
2. **Rangano Huru Scope**: An `rh_admin` may only manage events with `level == 'rh'` and `rhId == ownRhId`, and may create/update congregations under `ownRhId`.
3. **Congregation Scope**: A `congregation_admin` may only manage events with `level == 'congregation'` and `congregationId == ownCongregationId`, linked to their `ownRhId`.
4. **Role Self-Assignment Prevention**: New users creating their `users/{uid}` document can only assign `role: 'member'` (except the verified bootstrapped National Administrator email). Users cannot modify `role`, `rhId`, or `congregationId` on their own profile.
5. **PII Isolation**: User email addresses are stored exclusively in `userPrivate/{uid}`, readable only by the owner or a verified `national_admin`.
6. **Immutability**: `auditLogs` and `programmeVersions` (and their `items`) cannot be modified or deleted by non-admins (auditLogs cannot be modified or deleted by anyone). `createdByUid` and `createdAt` on events are immutable.
7. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.
8. **Terminal State Locking**: Once an event reaches `Completed` or `Cancelled`, only `national_admin` may reopen or alter it.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Elevation**: `POST /users/attacker` with `{ role: "national_admin" }` → Denied.
2. **Role Tampering**: `PATCH /users/rhUser` changing `role` from `"rh_admin"` to `"national_admin"` → Denied.
3. **Email Spoof**: Request with `email == "daddysash5@gmail.com"` and `email_verified == false` → Denied.
4. **Cross-Level Overwrite**: `congregation_admin` updating a `level == "national"` event → Denied.
5. **Cross-RH Tampering**: `rh_admin` for `rh_a` creating an event with `rhId: "rh_b"` → Denied.
6. **Shadow Ghost Field**: `POST /events/e1` with valid fields plus `isAdminOverride: true` → Denied (`hasOnly`).
7. **ID Poisoning**: `POST /events/{1500-char-junk}` → Denied (`isValidId`).
8. **Oversized String DoW**: `POST /events/e1` with `description` length `50000` → Denied (`.size() <= 2000`).
9. **Client Timestamp Forgery**: `POST /events/e1` with `createdAt: 2020-01-01` → Denied (`== request.time`).
10. **PII Scraping**: Signed-in `member` listing `/userPrivate` → Denied.
11. **Immutable Log Tampering**: `congregation_admin` deleting or updating `/auditLogs/log1` → Denied.
12. **Draft Event Leakage**: `member` reading an `events` doc where `status == "Proposed"` → Denied.
