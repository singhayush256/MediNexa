# MediNexa — Complete Full-Project Security & Engineering Audit

> **Audit Date:** 2026-12-16  
> **Branch / Commit:** `startup/production-hardening` (`78b5b63`, synced with `main`)  
> **Scope:** Full-stack audit across `apps/api` (66 NestJS controllers), `apps/web` (Next.js App Router), `database/prisma`, `packages/*`, `.github/workflows/*`, and `render.yaml`.  
> **Overall Release Verdict:** **NO-GO** for real-patient or commercial production launch until the remaining blockers in Section 4 are resolved.

---

## 1. Automated Verification & Static Scan Evidence (Executed 2026-12-16)

| Check | Command | Exit Code | Observed Result |
|---|---|---|---|
| API Build | `npm run build --workspace=@medinexa/api` | `0` | Clean NestJS compilation |
| API Lint | `npm run lint --workspace=@medinexa/api` | `0` | `0` ESLint errors |
| API Test Suite | `npm test --workspace=@medinexa/api` | `0` | **502 / 502 passed across 155 suites**, `0` failed, `0` skipped |
| Web Lint | `npm run lint --workspace=@medinexa/web` | `0` | `0` errors (`20` pre-existing `@next/next/no-img-element` warnings) |
| Web Typecheck | `npx tsc --noEmit -p apps/web/tsconfig.json` | `0` | `0` TypeScript errors |
| Secret Scan | `git grep` for live keys (`rzp_live_`, private keys, `sk-ant-`, `AIzaSy`, `AKIA`) | `1` (no hits) | `0` hardcoded secrets in source |
| Prod Dependencies | `npm audit --omit=dev --json` | `1` | **29 vulnerabilities** (`1 critical`, `12 high`, `13 moderate`, `3 low`) |

---

## 2. Security & Architecture Audit by Domain

### A. Authentication, Session & Access Control
- **Strengths Verified:**
  - Fail-closed `JWT_SECRET` & `DEMO_MODE=false` checks in `apps/api/src/common/utils/jwt-secret.util.ts` (`validateProductionEnvironment()`).
  - `HttpOnly` cookie session support + refresh token rotation & reuse detection (`AuthService.refreshToken()`), suspended user rejection, and strict RBAC/facility-isolation guards (`RolesGuard`, `HospitalTenantGuard`).
- **Remaining Gap:**
  - `apps/web/lib/auth-session.ts` still contains **21** `localStorage` references for legacy token dual-read (`AUD-014`). Should be removed once all client `fetch` calls rely solely on `HttpOnly` cookies.

### B. Multi-Tenant Data & Clinical Safety
- **Strengths Verified:**
  - Patient portal ownership, attachment quarantine (`QUARANTINED`/`REJECTED` download blocking + ClamAV/HTTP malware scanning when `REQUIRE_MALWARE_SCAN=true`), atomic bed assignment locking, and clinician-only EHR/telemedicine note signing & prescription issuance.
  - Arbitrary `findFirst()` fallbacks previously removed from `blood-bank`, `billing`, `appointment`, and `command-center`.
- **Remaining Fallbacks Audited:**
  - `apps/api/src/ehr/ehr-import.service.ts:264`: `const defaultFac = await this.prisma.facility.findFirst();` — should fail closed if import target facility is missing.
  - `apps/api/src/ai/ai.service.ts:210, 674`: `facility.findFirst()` fallback in AI facility lookup.
  - `apps/api/src/auth/auth.service.ts:172, 489`: `facility.findFirst()` default facility assignment on public self-registration when `facilityId` is omitted.

### C. Payments, Subscriptions & Telemedicine (Razorpay + LiveKit)
- **Strengths Verified:**
  - Durable `PaymentOrder` + `PaymentWebhookEvent` deduplication, atomic capture claim before invoice creation, HMAC-SHA256 signature verification, `PENDING_PAYMENT` 15-minute slot locking + expiry reclamation, `markOrderFailed` slot release, and Razorpay Refunds API integration.
  - Ephemeral LiveKit `AccessToken` generation (`TelemedicineService.joinSession()`), payment/window/ownership gating, and `LiveKitRoomView` (`livekit-client`) on both Patient and Doctor portals.
- **Unverified External Integrations:**
  - Live Razorpay `rzp_test_*` checkout/webhooks and live LiveKit server room media require real credentials in staging/production (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `RAZORPAY_*`).

### D. Frontend Security & Build Pipeline
- **XSS Scan:** Only 2 static `dangerouslySetInnerHTML` usages exist (`apps/web/app/layout.tsx:52, 71`) for theme/metadata scripts — no user-controlled HTML injection found.
- **CI / Vercel Alignment:** `apps/web/next.config.js` skips Next 14's legacy ESLint 8 runner while `.github/workflows/ci.yml` enforces ESLint 9 flat config (`npm run lint --workspace=@medinexa/web`).

### E. Dependencies & Infrastructure
- **Production CVEs (`AUD-004`):** `npm audit --omit=dev` reports **29** vulnerabilities (`1 critical`: `next`, `12 high`: `@nestjs/*`, `multer`, `ws`, etc.) requiring semver-major upgrades (`Next 14 -> 16`, `NestJS 10 -> 12`).
- **Database & Hosting:** `database/prisma/migrations/20261212000000_telemedicine_livekit_and_payment_slots/migration.sql` and PITR restore drills require isolated staging PostgreSQL verification (`psql`/`docker` not available locally).

---

## 3. Release Gate Matrix

| Gate | Status | Blocking Reason |
|---|---|---|
| Public Demo / Marketing Site | **PASS** | Compiles cleanly, `DEMO_MODE=false` enforced in prod, zero public PHI exposure |
| Synthetic-Data Staging | **NOT VERIFIED** | Requires live staging PostgreSQL `migrate deploy`, Redis, LiveKit, Razorpay test keys, and browser E2E |
| Real-Patient / Commercial Production | **FAIL (NO-GO)** | `29` prod CVEs (`AUD-004`), `localStorage` auth dual-read (`AUD-014`), remaining `ehr-import`/`ai` `findFirst()` fallbacks, unverified live staging/PITR/AV, and pending DPDP/CDSCO legal sign-offs |
| Clinical AI Activation | **FAIL (DISABLED)** | Must remain disabled until clinical validation and CDSCO SaMD legal review |

---

## 4. Priority Action Plan (Before Production Launch)
1. **Upgrade Frameworks (`AUD-004`):** Schedule and test `Next 14 -> 16` + `NestJS 10 -> 12` to clear the `1 critical` and `12 high` production CVEs.
2. **Remove `localStorage` Auth Tokens (`AUD-014`):** Migrate remaining client `fetch` calls in `apps/web` to pure `HttpOnly` cookie auth and remove token storage from `apps/web/lib/auth-session.ts`.
3. **Remove Remaining `findFirst()` Fallbacks:** Replace `ehr-import.service.ts:264` and `ai.service.ts:210, 674` facility fallbacks with explicit `BadRequestException` checks.
4. **Live Staging Sign-Off:** Configure `STRICT_PRODUCTION_ENV=true` + all secrets (`DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `STORAGE_PROVIDER`, `CLAMAV_HOST`, `RAZORPAY_*`, `LIVEKIT_*`), run `prisma migrate deploy`, PITR restore drill, and multi-role browser E2E on staging.
