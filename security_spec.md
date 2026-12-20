# Security Specification — Bhagwati AR & Cash Management

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every unmapped path denies all reads and writes.
2. **Verified Identity**: All reads/writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Self-Privilege Escalation**: Non-admin users creating `/appUsers/{uid}` MUST set `userId == request.auth.uid`, `emailOrUsername == request.auth.token.email`, `role == 'VIEWER'`, and `status == 'PENDING'`. Only the bootstrapped verified owner (`rotexguide@gmail.com`) may initialize as `ADMIN` / `ACTIVE`.
4. **PII Isolation**: `/appUsers/{userId}` can only be read by its own owner (`userId == request.auth.uid`) or an `ADMIN`. `list` on `/appUsers` is strictly `ADMIN` only.
5. **Active Team Gate**: Reading `daySheets`, `arRecords`, `followups`, `collections`, and `settings` requires `isActiveUser()` (either bootstrapped admin or `/appUsers/{uid}.status == 'ACTIVE'`). `PENDING` or `BLOCKED` users get zero business data.
6. **Role-Based Writes**: Only `ADMIN` or `EDITOR` (`ACTIVE`) may create/update `daySheets`, `arRecords`, create `followups`, or create `collections`. Only `ADMIN` may delete `daySheets`, `arRecords`, `followups`, `collections`, update `settings`, or manage `/appUsers`.
7. **Immutable Audit Trail**: `auditLogs` can only be appended by active users with `actorUid == request.auth.uid` and `timestamp == request.time`, readable only by `ADMIN`, and never updated or deleted.
8. **Strict Key & Size Bounds**: Every `create` uses `hasAll()` + `hasOnly()`; every `update` wraps `isValid[Entity]()` and checks `affectedKeys().hasOnly()`. All strings have max length limits; `daySheets.rows` is bounded (`<= 200`); all IDs match `^[a-zA-Z0-9_\-]+$`.
9. **Temporal Integrity**: `createdAt` / `updatedAt` / `timestamp` must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (All Must Fail with `PERMISSION_DENIED`)
1. Unauthenticated read on `/daySheets/2026-12-07`.
2. Unverified email claim spoofing `rotexguide@gmail.com` with `email_verified: false`.
3. Self-registering user setting `role: 'ADMIN', status: 'ACTIVE'` on `/appUsers/{uid}`.
4. `VIEWER` creating a new `/daySheets/2026-12-19` document.
5. `PENDING` user listing `/arRecords`.
6. `BLOCKED` user creating a `/collections/COL-1` receipt.
7. Non-admin reading another user's `/appUsers/{otherUid}` profile (PII leak).
8. `EDITOR` attempting to delete `/daySheets/2026-12-07`.
9. Ghost/shadow field injection `{ ..., isHack: true }` on `/arRecords/{arId}`.
10. Spoofed `updatedByUid` (different from `request.auth.uid`) on `/daySheets/2026-12-19`.
11. Client-forged timestamp `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
12. `EDITOR` reading or deleting `/auditLogs/{logId}`.
