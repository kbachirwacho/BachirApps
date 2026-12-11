# Security Specification — Broiler Cycle & FX Ledger

## 1. Data Invariants
1. Every `Batch` belongs to a single verified `ownerId` matching `request.auth.uid`, with `request.auth.token.email_verified == true`.
2. Every `DailyLog`, `SaleRecord`, `CostRecord`, and `AdvisoryReport` lives under `/batches/{batchId}/...` and cannot exist without an existing parent `Batch` whose `ownerId == request.auth.uid`.
3. `USD` and `ZiG` are enforced as mutually exclusive `currency` enums (`'USD'` or `'ZiG'`) on every sale and cost record.
4. `ownerId`, `batchId`, and `createdAt` are immutable once created (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
5. `createdAt` and `updatedAt` are validated against `request.time`.
6. Closed batches (`existing().status == 'closed'`) lock financial and daily logs against unauthorized mutation unless reopening is explicitly performed on the parent batch by its owner.
7. List queries (`allow list`) enforce `resource.data.ownerId == request.auth.uid` on the server rules side, never relying on client-side filters alone.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated batch read (`auth == null`) -> `PERMISSION_DENIED`.
2. Unverified email account (`email_verified == false`) attempting batch create -> `PERMISSION_DENIED`.
3. Identity spoofing (`ownerId` set to another UID on batch create) -> `PERMISSION_DENIED`.
4. Ghost/shadow field injection (`isAdmin: true` or `extraField: 1`) on batch create -> `PERMISSION_DENIED`.
5. Path variable ID poisoning (1.5KB or invalid char doc ID in `/batches/{batchId}`) -> `PERMISSION_DENIED`.
6. Cross-tenant subcollection write (User B creating a `DailyLog` inside User A's batch) -> `PERMISSION_DENIED`.
7. Orphaned subcollection write (creating a `SaleRecord` under a non-existent `batchId`) -> `PERMISSION_DENIED`.
8. Currency enum bypass (`currency: "EUR"` or `"MERGED"` on `SaleRecord`) -> `PERMISSION_DENIED`.
9. Client timestamp spoofing (`createdAt` backdated instead of `request.time`) -> `PERMISSION_DENIED`.
10. Immutable field mutation (`ownerId` or `createdAt` altered during `update`) -> `PERMISSION_DENIED`.
11. Unbounded string / DoW payload (`notes` > maxLength on `DailyLog`) -> `PERMISSION_DENIED`.
12. Blanket query scraping (`list` on `/batches` without `where('ownerId', '==', uid)`) -> `PERMISSION_DENIED`.
