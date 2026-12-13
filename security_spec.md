# BharatiRetail Procurement ERP — Security Specification (Phase 0)

## 1. Data Invariants
1. **Tenant & Identity Isolation**: Every ERP record belongs to `orgId == 'bharati-retail'`. Every write requires a verified Firebase Auth user (`request.auth.token.email_verified == true`) with an active ERP profile or Super Admin privilege.
2. **No Self-Assigned Privilege Escalation**: Regular users creating `/users/{uid}` may only register with `role == 'PURCHASE_EXEC'` and cannot modify `role` on update. Only Super Admins (`isAdmin()`) may promote roles or manage `/admins/{uid}` and `/erpUsers/{empId}`.
3. **PII Isolation**: `/users/{uid}` and `/erpUsers/{empId}` contain emails/mobile numbers and are strictly restricted (`isOwner(uid) || isAdmin()` for `/users`; `isAdmin()` only for `/erpUsers`).
4. **Master Gate Relational Integrity**: `/purchaseOrders/{poId}/approvalHistory/{historyId}` requires the parent `/purchaseOrders/{poId}` to exist, records `approverUid == request.auth.uid`, and is strictly immutable (`allow update, delete: if false`).
5. **Terminal State Locking**: Once a Purchase Order reaches `CANCELLED` or `REJECTED`, non-admin users cannot mutate it. Once a Vendor Invoice reaches `PAID`, non-admin users cannot alter billing or payment status.
6. **Temporal Integrity**: All `createdAt`, `updatedAt`, and `actedAt` fields must equal `request.time` on write, and `createdAt` is immutable on update.
7. **Audit Immutability**: `/auditLogs/{logId}` and `/payments/{paymentId}` are append-only (`allow update, delete: if false` for audit logs).
8. **Bounded Payloads**: Every string enforces a `.size()` limit, every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and every embedded array (`items`, `attachmentNames`, `matchDiscrepancies`, `productCategories`) is strictly bounded (<= 50 / <= 10 / <= 30 / <= 20).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: `POST /users/{uid}` with `{ role: "SUPER_ADMIN" }` by non-admin user.
2. **Role Tampering Update**: `PATCH /users/{uid}` modifying `role` from `PURCHASE_EXEC` to `PURCHASE_MANAGER` by owner.
3. **Email Spoofing**: Request claiming admin email with `email_verified: false`.
4. **Shadow Field Injection**: `POST /purchaseOrders/{id}` including undeclared ghost field `{ isVerified: true }`.
5. **PII Cross-Read**: `GET /users/{otherUid}` or `GET /erpUsers/{empId}` by a non-admin user.
6. **Orphaned Approval History**: `POST /purchaseOrders/nonexistent-po/approvalHistory/h1`.
7. **Timestamp Forgery**: `POST /purchaseOrders/{id}` with client-fabricated `createdAt` != `request.time`.
8. **ID Poisoning**: `POST /vendors/{200-char-invalid-id!@#}` violating `isValidId()`.
9. **Terminal State Bypass**: Non-admin updating a `CANCELLED` PO back to `APPROVED`.
10. **Audit Log Deletion**: `DELETE /auditLogs/{logId}` attempting to erase history.
11. **Unscoped List Query**: `LIST /notifications` without filtering `userId == request.auth.uid` by a non-admin.
12. **Array / Payload Exhaustion**: `POST /purchaseOrders/{id}` with 60 line items (> 50 cap) or 2KB `remarks` (> 500 chars).
