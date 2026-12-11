# MediNexa — Master Independent Technical & Product Audit

> **Audit Mode:** Read-Only Independent Verification  
> **Branch:** `startup/production-hardening` (Base: `main` @ `15596e4`)  
> **Date:** 2026-12-11  
> **Scope:** 1,029 tracked files across `apps/api`, `apps/web`, `packages/*`, `database`, `services/ml-forecasting`, `docs`, and deployment manifests.

---

## 1. Executive Summary & Launch Decision

### **LAUNCH DECISION: NO-GO (Blocked)**

MediNexa has strong foundational building blocks—including a 62-module NestJS API, 440 passing unit/harness tests, TOTP MFA, refresh token rotation, magic-byte file validation, Razorpay HMAC verification, and HIPAA-style cache headers—**but it is NOT ready for commercial production launch** due to **5 P0 (Critical)** and **7 P1 (High)** defects verified directly in source code and configuration:

1. **Production Demo Mode Enabled in Deployment Manifest (`P0`):** `render.yaml:66-67` sets `DEMO_MODE: "true"` alongside `NODE_ENV: production`, which weakens production isolation in `AuthService` and `PatientPortalService`.
2. **Cross-Tenant / Unscoped Patient Lookup (`P0`):** `PatientPortalService.resolvePatientId()` (`apps/api/src/patient-portal/patient-portal.service.ts:70-86`) allows staff/admin to resolve any `requestedPatientId` without verifying hospital facility ownership or care relationship, and falls back to `firstPatient` when `DEMO_MODE === 'true'`.
3. **Clinical Copilot Hardcoded Template & Cross-Doctor Fallback (`P0`):** `ClinicalCopilotService` (`apps/api/src/clinical-copilot/clinical-copilot.service.ts:47-89`) falls back to `findFirst()` doctor/facility when missing and returns a static hardcoded template string (`[SOAP NOTE]...`) rather than verified clinical AI output.
4. **Hardcoded Fallback Secrets & Unscoped Upload Ownership (`P0`):** `hospital-tenant.guard.ts:13`, `bed.gateway.ts:92`, `auth.module.ts:27,32`, and `jwt.strategy.ts:18,25` duplicate a hardcoded dev JWT fallback string; `AttachmentService.uploadAttachment()` (`attachment.service.ts:151-191`) does not verify that `dto.patientId` belongs to the caller's facility before uploading.
5. **Critical Dependency Vulnerabilities & No CI/CD Pipeline (`P0`/`P1`):** `npm audit --omit=dev` reports **31 vulnerabilities** (**2 critical**: `next`, `cross-spawn`; **14 high**: `@nestjs/*`, `socket.io-*`, `ws`, `multer`, `lodash`, `postcss`, etc.), and `.github/workflows/` does not exist.

---

## 2. Verification of Specifically Named Files

| File | Verified Status | Key Finding |
|------|----------------|-------------|
| `apps/api/src/auth/guards/roles.guard.ts` | Inspected (L1–92) | Enforces role normalization and logs `ACCESS_DENIED` audit events; `MEDINEXA_ADMIN` (incl. `SUPER_ADMIN` alias) bypasses all `@Roles()` checks unconditionally (L47). |
| `apps/api/src/common/guards/hospital-tenant.guard.ts` | Inspected (L1–100) | Fails closed on missing/invalid JWT in prod (L65–68), but duplicates `DEV_FALLBACK_JWT_SECRET` (L13) and exposes broad `PUBLIC_ROUTE_PREFIXES` for GET (`doctors`, `queue`, `bed-availability`, `ai/chat`, `ai/predictive-health`). |
| `apps/api/src/auth/auth.service.ts` | Inspected (L570–950, 2,145 lines) | Oversized god-service; includes `DEMO_STAFF_MAP` fallback when `DEMO_MODE === 'true'` (L673–675), which is triggered if `render.yaml` sets `DEMO_MODE: "true"`. |
| `apps/api/src/attachment/attachment.service.ts` | Inspected (L1–200) | Strong magic-byte & executable/script rejection (L43–115) and honest `UNSCANNED_QUARANTINED` when no ClamAV/scanner is configured (L117–128); lacks patient-to-facility ownership check before upload when `user.facilityId` is set (L151–162). |
| `apps/api/src/payments/payment.service.ts` | Inspected (L1–692) | Cryptographic Razorpay HMAC check in prod, transactional `Invoice` + `TelemedicineSession` + idempotent Doctor notification; however `pendingOrders` is stored in an in-memory `Map` (L41–52), lost on restart/scale-out. |
| `apps/api/src/bed/events/bed.gateway.ts` | Inspected (L1–100, 395–582) | Verifies JWT and telemedicine session participation (`verifyTelemedicineAuthorization`), fixes join-order via `telemed:room-peers`; duplicates dev JWT fallback string (L92). |
| `apps/api/src/abdm/abdm.service.ts` | Inspected (L1–100 + grep) | Hardcoded fallback UUID `'95001a7a-3a65-4fb4-85ad-c0cf7e7d2fa8'` for `MEDINEXA_ADMIN` (L22); **0 external HTTP calls**—ABHA/ABDM consent exchange is local Prisma simulation only. |
| `apps/api/src/clinical-copilot/clinical-copilot.service.ts` | Inspected (L1–100) | Falls back to `findFirst()` doctor/facility (L54–66) and emits static hardcoded SOAP template text (L70–75). |
| `apps/api/src/telemedicine/telemedicine.service.ts` | Inspected (L1–449) | Enforces participant/facility authorization, `startSession`/`endSession` lifecycle, and env-based STUN/TURN (`getIceServers()`). |
| `apps/api/src/prisma/prisma.service.ts` | Inspected (L1–100) | Fails closed if `DATABASE_URL` missing in prod (L9–11), but executes runtime `ALTER TABLE` / `CREATE TABLE` DDL on every startup (`ensureDatabaseSchema`, L53–97). |
| `apps/api/src/health/health.controller.ts` | Inspected (L1–100) | Provides `/health`, `/health/liveness`, `/health/ready` with DB ping, Redis status, and storage readiness checks. |
| `apps/web/lib/api-client.ts` | Inspected (L1–100) | Reads JWT from `localStorage` (`medinexa_token` / `token`) rather than `HttpOnly` cookies; includes 502/503 cold-start retry. |
| `apps/web/lib/auth-session.ts` | Inspected (L1–100) | `fetchAuthenticatedUser()` falls back to `localStorage` `getStoredUser()` on network/API failure (L96–100). |
| `apps/web/app/page.tsx` | Inspected (L1–100) | Contains hardcoded marketing KPIs (`86.4%`, `7.8 mins`, `94.2%`, `99.8%`, `26 mins`) without explicit "Illustrative Sample" disclaimer. |
| `apps/web/next.config.js` | Inspected (L1–100) | Sets `eslint: { ignoreDuringBuilds: true }` (L55–57) and permissive CSP (`'unsafe-inline' 'unsafe-eval'`, `https:`/`http:`/`ws:`/`wss:`, L42). |
| `render.yaml` | Inspected (L1–71) | Sets `DEMO_MODE: "true"` in production (L66–67) and runs `db:migrate:deploy` in `startCommand` (L15). |

---

## 3. Confirmed Defects vs Suspected Risks vs Unverified External Dependencies

- **Confirmed Defects:** Listed in `docs/audit/ISSUE_REGISTER.md` (`AUD-001` through `AUD-016`) with exact file paths, line numbers, and observed command outputs.
- **Suspected Architectural Risks:** 43 oversized files (>800 lines, up to 4,314 lines), duplicate/overlapping NestJS modules (`LabModule`/`LaboratoryModule`, `BillingModule`/`RevenueCycleModule`/`FinanceModule`/`PaymentsModule`, `EmergencyModule`/`EmsModule`), and 100+ root-level legacy `MEDINEXA_*.md` files causing documentation sprawl.
- **Unverified External Dependencies (Blocked in Local Environment):** Live PostgreSQL (Neon) connection (`DIRECT_URL` unset, port 5432 unreachable locally), Redis, Supabase/R2 object storage, Razorpay live/sandbox API, ClamAV scanner, and NHA ABDM Sandbox/Production APIs.
