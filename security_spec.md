# Security Specification — Résidence 40

## 1. Data Invariants
1. **Default-Deny & Verified Identity**: Every rule checks `isSignedIn()` with `request.auth.token.email_verified == true` for reads/writes.
2. **RBAC Admin Authority**: Only the bootstrapped syndic (`mounirathdz@gmail.com` verified) or documents in `/admins/{uid}` satisfy `isAdmin()`. Users cannot self-assign `role: "syndic"`.
3. **PII Isolation**: `/users/{uid}` and `/units/{unitId}` are strictly readable only by the owning resident or `isAdmin()`. Residents never read other neighbors' names, emails, or phone numbers.
4. **Transparency Without PII**: `/treasury/summary`, `/campaigns`, and `/expenses` (explicitly marked `visibility == "public"`) expose only condo-level totals and expense descriptions.
5. **Payment Integrity**: Residents may only declare payments with `status == "pending_validation"`, `payerUid == request.auth.uid`, empty `receiptNumber`, and for their own assigned unit (`get(/units/{unitId}).data.ownerUid == request.auth.uid`). Only `isAdmin()` can validate payments or issue receipt numbers.
6. **Immutable Audit Trail**: `/auditLogs/{logId}` accepts `create` only from `isAdmin()` with `createdAt == request.time`, and forbids all `update` and `delete`.
7. **Strict Timestamps & Size Bounds**: Every string field enforces `.size()`, every ID matches `^[a-zA-Z0-9_\\-]+$`, and timestamps match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (all MUST yield PERMISSION_DENIED)
1. **Privilege Escalation on Profile Create**: Resident creates `/users/{uid}` with `role: "syndic"`.
2. **Role Tampering on Profile Update**: Resident updates `/users/{uid}` changing `role` from `"voisin"` to `"syndic"`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) claims `email: "mounirathdz@gmail.com"` to read `/auditLogs`.
4. **Cross-Neighbor PII Scrape**: Resident executes `list` on `/units` expecting all 40 neighbors' phone numbers.
5. **Forged Validated Payment**: Resident creates `/payments/{id}` with `status: "validated"` and `receiptNumber: "REC-999"`.
6. **Other-Lot Payment Injection**: Resident assigned to `unit_03` creates `/payments/{id}` targeting `unit_04`.
7. **Shadow Field Injection**: Client adds `{ isVerified: true }` on `/expenses/{id}` or `/payments/{id}`.
8. **ID Poisoning**: Client writes document with 200-char ID or invalid characters `../../etc`.
9. **Audit Log Deletion / Tampering**: Even `isAdmin()` tries to `update` or `delete` `/auditLogs/{id}`.
10. **Unauthorized Expense Creation**: Resident creates a fake expense in `/expenses/{id}`.
11. **Timestamp Forgery**: Client creates `/payments/{id}` with past `createdAt` instead of `serverTimestamp()`.
12. **Status Forgery**: Resident modifies `/unitStatuses/{id}` to mark `status: "paid"` and `amountPaid: 50000`.
