# MediNexa — Enterprise Security & Multi-Tenant Hardening Record

> **Branch:** `startup/production-hardening`  
> **Date:** 2026-12-11  
> **Verification:** `454 / 454` tests passed across `143` suites (`0` failed, `0` skipped); `nest build` Exit `0`.

---

## 1. Permission Matrix (Deny-by-Default RBAC + Tenant Isolation)

| Role | Clinical PHI (`EHR`, `PatientPortal`, `Prescriptions`, `Attachments`) | Facility Governance (`Admin`, `2FA Unlock`, `Staff`) | Platform Governance (`SuperAdmin`, `Subscriptions`) | Telemedicine WebRTC Room |
|------|---------------------------------------------------------------------|------------------------------------------------------|-----------------------------------------------------|--------------------------|
| `PATIENT` / `GUARDIAN` | Self-owned records only (`patient.userId === user.id`) | Denied (`403`) | Denied (`403`) | Assigned session only |
| `DOCTOR` / `NURSE` / Clinical Staff | Own assigned facility & linked care relationships only | Denied (`403`) | Denied (`403`) | Assigned session only |
| `HOSPITAL_ADMIN` | Facility-scoped (with role permission) | Own `facilityId` only; cannot modify `MEDINEXA_ADMIN` | Denied (`403`) | Facility-scoped if explicitly permitted |
| `MEDINEXA_ADMIN` / `SUPER_ADMIN` | **Denied (`403`)** unless endpoint explicitly lists role **AND** `X-Operational-Reason` (>=10 chars) is provided & audited | Cross-facility governance where `@Roles` permits | Full platform governance | Only if explicitly authorized |

---

## 2. Threat Model & Mitigations Implemented

| Threat | Vector | Mitigation Implemented | Verification |
|--------|--------|------------------------|--------------|
| **XSS / Token Theft** | Long-lived JWT in `localStorage` | Short-lived (`15m`) access token + `HttpOnly; SameSite=Lax; Secure` cookies (`medinexa_access_token`, `medinexa_refresh_token`) + tightened CSP (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`). | `auth.controller.ts`, `jwt.strategy.ts`, `next.config.js` |
| **CSRF on Cookie Auth** | Cross-origin state-changing requests | Double-submit CSRF token (`medinexa_csrf` cookie + `X-CSRF-Token` header) enforced in `main.ts` for cookie-authenticated mutations. | `main.ts`, `api-client.ts` |
| **Refresh Token Replay** | Stolen refresh token re-use | `RefreshTokenService` hashes tokens (SHA-256), rotates on use, and revokes the entire token family on replay. | `enterprise-security-hardening.spec.ts` Test 5 |
| **Privileged Account Takeover** | Admin login without MFA | Mandatory TOTP MFA enforcement for `MEDINEXA_ADMIN`, `SUPER_ADMIN`, `HOSPITAL_ADMIN`, `ADMIN` in production / `ENFORCE_PRIVILEGED_MFA=true`. | `auth.service.ts` |
| **Blanket Super-Admin PHI Access / BFLA** | `RolesGuard` returning `true` for all `MEDINEXA_ADMIN` calls | Removed blanket bypass in `RolesGuard`; added `X-Operational-Reason` gate for clinical PHI prefixes in `HospitalTenantGuard`. | `enterprise-security-hardening.spec.ts` Tests 2 & 3 |
| **Cross-Tenant IDOR / BOLA** | Hospital A accessing Hospital B patients/2FA/files/rooms | Scoped `PatientPortalService`, `AttachmentService`, `AuthService` 2FA admin methods, and `BedGateway` rooms by `facilityId` and care links. | `phase1-security-hardening.spec.ts`, `enterprise-security-hardening.spec.ts` |
| **WebSocket Cross-Tenant Leakage** | Unauthenticated sockets or global `role_*` rooms | Disconnected unauthenticated sockets; removed global `role_*` rooms; enforced `facility_${facilityId}` & `role_${facilityId}_${role}` scoping. | `enterprise-security-hardening.spec.ts` Test 7 |
| **Production Demo Leakage** | `DEMO_MODE=true` or public demo switcher in prod | `render.yaml` `DEMO_MODE="false"`; `validateProductionEnvironment()` fails closed if `DEMO_MODE=true`; `PortalDemoAccountsHub` hidden in prod. | `enterprise-security-hardening.spec.ts` Test 1 |

---

## 3. Migration & Rollout Notes

- **Zero Breaking Schema Changes:** All Phase 1 security hardening uses existing `users`, `user_refresh_tokens`, `audit_events`, and `manager_permissions` tables; no destructive migrations required.
- **Required Production Environment Variables:**
  - `JWT_SECRET` (>= 32 chars, non-default — startup fails closed if missing/weak).
  - `DATABASE_URL` & `DIRECT_URL` (required for Prisma runtime and `prisma validate`).
  - `DEMO_MODE="false"` (startup fails closed if `"true"` in production).
  - `ENFORCE_PRIVILEGED_MFA="true"` (automatically enforced when `NODE_ENV=production`; ensure all admin accounts have enrolled TOTP before cutover).

---

## 4. Remaining Blockers

1. **Live Database & Redis Verification:** Isolated in-memory relational harnesses verified all 454 tests; live PostgreSQL (Neon) and Redis cluster integration tests require staging environment connectivity.
2. **Legacy `localStorage` Dual-Read Transition:** `api-client.ts` retains `localStorage` Bearer fallback alongside `HttpOnly` cookies for backwards compatibility with existing frontend pages; full removal of `localStorage` tokens is scheduled once all fetch call sites use `apiFetch` with `credentials: 'include'`.
3. **Remaining `P0`/`P1` Roadmap Items:** `AUD-004` semver-major dependency upgrades (`Next 14→16`, `NestJS 10→12`), `AUD-007` persisted Razorpay pendingOrders/webhook idempotency, `AUD-008` ML service auth/CORS, `AUD-012` GitHub Actions CI/CD.
