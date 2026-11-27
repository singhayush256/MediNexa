# MEDINEXA — P0 & P1 SECURITY REMEDIATION REPORT

**Scope:** Approved Phase 1 (P0 Critical) + Phase 2 (P1 High) Security Remediation  
**Hold Notice:** Phase 3 (P2/P3) items were **NOT** modified and remain on hold pending separate approval.  
**Git & Deployment:** Working tree is modified, unstaged, and uncommitted (`git add`/`commit`/`push`/deploy not executed).  
**Date:** 2026-11-27  

---

## 1. Executive Summary of Verification Results

| Check | Result | Details |
| :--- | :--- | :--- |
| `npm test --workspace=@medinexa/api` | **PASS (387/387)** | 119 suites, 387 tests, 387 passed, 0 failed, 0 skipped (includes 21 new P0/P1/LocationIQ regression tests in `apps/api/test/p0-p1-security-remediation.spec.ts`). |
| `npm run typecheck --workspace=@medinexa/api` | **PASS (0 errors)** | Clean TypeScript check across the entire API workspace after fixing `LocationIqService` nullable types. |
| `npm run typecheck --workspace=@medinexa/web` | **PASS (0 errors)** | Clean TypeScript check. |
| `npm run build --workspace=@medinexa/api` | **PASS (0 errors)** | Full `nest build` production compilation succeeded cleanly. |
| `npm run build --workspace=@medinexa/web` | **PASS** | `@medinexa/types`, `@medinexa/validation`, and Next.js 14.2.35 production build succeeded (`225/225` static pages). |
| `npx prisma validate` | **PASS** | Validated cleanly with `DATABASE_URL` and `DIRECT_URL` placeholders. |
| `npm audit --omit=dev --json` | **REDUCED (33 → 25)** | Non-breaking `npm audit fix --omit=dev` eliminated 1 critical (`proxy-addr`) and 5 high CVEs. Remaining 1 critical (`next`) and 10 high require breaking SemVer major upgrades (`next@16`, `@nestjs/*@12`). |

---

## 2. Phase 1 — P0 Critical Findings

### P0-1: TOTP Password Reset Account Takeover — **FIXED AND VERIFIED**
- **Original Severity:** CRITICAL
- **Verified Root Cause:** `AuthService.forgotPasswordOtp` (`apps/api/src/auth/auth.service.ts`) generated a new TOTP secret (`generateSetupCredentials`) and returned `manualSetupKey`, `qrCodeUrl`, `otpauthUrl`, and `resetSessionToken` in the unauthenticated HTTP response; `resetPasswordOtp` then verified against `resetSessionToken`.
- **Affected Files:** `apps/api/src/auth/auth.service.ts`, `apps/web/app/auth/forgot-password/page.tsx`, `apps/api/test/p0-p1-security-remediation.spec.ts`
- **Exact Modifications:**
  - `forgotPasswordOtp` no longer generates or returns any TOTP secret, QR code, or `resetSessionToken`. Enrolled 2FA users verify with their existing authenticator/backup code; non-2FA users receive an out-of-band `PASSWORD_RESET` OTP via `OtpService.generateAndSendOtp` (10-min TTL, 5 max attempts, SHA-256 hashed).
  - `resetPasswordOtp` no longer accepts/verifies `resetSessionToken`; it verifies only against `user.totpSecret` / `user.backupCodes` (when 2FA is enabled) or `OtpService.verifyOtp(..., 'PASSWORD_RESET')`, revokes all refresh tokens (`refreshTokenService.revokeAllUserTokens`), and records `PASSWORD_RESET_COMPLETED` in `auditEvent`.
  - Updated `apps/web/app/auth/forgot-password/page.tsx` to clear/avoid QR/secret state on reset initiation.
- **Tests Executed:** `P0-1` assertions in `apps/api/test/p0-p1-security-remediation.spec.ts` — **PASSED**.
- **Remaining Limitations:** Non-2FA email OTP relies on `OtpService` in-memory store and email transport configuration.

### P0-2: Production Payment & Signature Bypass — **FIXED AND VERIFIED**
- **Original Severity:** CRITICAL
- **Verified Root Cause:** `PaymentController` lacked `@UseGuards(JwtAuthGuard)` on `create-order`, `verify`, `simulate`, and `receipt/:invoiceNumber`, lacked `@Roles` on `refund`, and `PaymentService.verifyPayment` enabled `isDemo = true` via `DEMO_` prefixes or `simulationState` even in `NODE_ENV=production`.
- **Affected Files:** `apps/api/src/payments/payment.controller.ts`, `apps/api/src/payments/payment.service.ts`, `apps/api/test/p0-p1-security-remediation.spec.ts`
- **Exact Modifications:**
  - Enforced `@UseGuards(JwtAuthGuard)` on all `PaymentController` routes and `@UseGuards(RolesGuard)` + `@Roles(...)` on `POST /payments/refund`.
  - Updated `PaymentService.isDemoMode()` to return `false` unconditionally when `NODE_ENV === 'production'`.
  - Rejected `simulationState`, `status`, and `DEMO_` / `pay_demo_` identifiers in `verifyPayment` and `simulatePayment` when `NODE_ENV === 'production'`.
  - Added server-side `pendingOrders` tracking, DB invoice amount lookup, atomic `prisma.$transaction` settlement, and patient/facility ownership checks on `createOrder`, `verifyPayment`, `getPaymentHistory`, `processRefund`, and `getReceiptData`.
- **Tests Executed:** `P0-2` tests in `apps/api/test/p0-p1-security-remediation.spec.ts` + `demo-payment-system.spec.ts` — **PASSED**.

### P0-3: Global `HospitalTenantGuard` Execution-Order Bypass — **FIXED AND VERIFIED**
- **Original Severity:** CRITICAL
- **Verified Root Cause:** `HospitalTenantGuard` was registered via `app.useGlobalGuards(...)` in `apps/api/src/main.ts`, executing before route-level `@UseGuards(JwtAuthGuard)` so `req.user` was `undefined` and `if (!user) return true;` bypassed tenant checks.
- **Affected Files:** `apps/api/src/common/guards/hospital-tenant.guard.ts`, `apps/api/test/p0-p1-security-remediation.spec.ts`
- **Exact Modifications:**
  - Added `resolveAuthenticatedUser(req)` to verify `Authorization: Bearer <token>` (fail-closed in production if `JWT_SECRET` is missing/default) even before route-level `JwtAuthGuard` runs.
  - Added `isExplicitPublicRoute(context, req)` allowlist + `@Public()` / `OptionalJwtAuthGuard` checks; unauthenticated requests to non-public protected routes now fail closed with `401 UnauthorizedException`.
- **Tests Executed:** `P0-3` tests in `apps/api/test/p0-p1-security-remediation.spec.ts` + `security-lockdown.spec.ts` — **PASSED**.

### P0-4: Global WebSocket PHI Broadcasts & Hardcoded JWT Secret Fallback — **FIXED AND VERIFIED**
- **Original Severity:** CRITICAL
- **Verified Root Cause:** `BedGateway` called `this.server.emit(...)` globally across all connected clients for clinical/PHI events and used a hardcoded dev JWT secret fallback even in production.
- **Affected Files:** `apps/api/src/bed/events/bed.gateway.ts`, `apps/api/test/p0-p1-security-remediation.spec.ts`
- **Exact Modifications:**
  - Removed all `this.server.emit(...)` global broadcasts; scoped emissions strictly to `facility_${facilityId}` and `user_${patientUserId}` rooms.
  - Enforced fail-closed `JWT_SECRET` check in production inside `extractAndVerifyUser`, rejected `query.token` in production, and disconnected unauthenticated sockets in production (`client.disconnect(true)`).
- **Tests Executed:** `P0-4` tests in `apps/api/test/p0-p1-security-remediation.spec.ts` — **PASSED**.

---

## 3. Phase 2 — P1 High-Priority Findings

### P1-1: Cross-Tenant Database Backup Exposure — **FIXED AND VERIFIED**
- **Affected Files:** `apps/api/src/backup/backup.controller.ts`, `apps/api/src/backup/backup.service.ts`
- **Exact Modifications:** Passed `req.user` to all backup endpoints; removed platform-wide constructor auto-seed; scoped `HOSPITAL_ADMIN` backup creation/listing/download/restore strictly to `user.facilityId`; omitted `user.passwordHash`/secrets from patient queries; encrypted snapshots in `backupStore` with AES-256-GCM; added audit logging.
- **Status:** **FIXED AND VERIFIED** (`P1-1` unit test passed).

### P1-2: Stripe & Razorpay Webhook Signature Verification — **FIXED AND VERIFIED**
- **Affected Files:** `apps/api/src/subscriptions/subscriptions.controller.ts`, `apps/api/src/subscriptions/subscriptions.service.ts`
- **Exact Modifications:** Added `stripe-signature` and `x-razorpay-signature` HMAC SHA-256 `timingSafeEqual` verification, event idempotency tracking (`processedWebhookEvents`), and `@Roles(...)` on subscription mutation/invoice/analytics routes.
- **Status:** **FIXED AND VERIFIED** (`P1-2` unit test passed).

### P1-3: Patient Cross-Hospital Staff Access Bypass — **FIXED AND VERIFIED**
- **Affected Files:** `apps/api/src/patient/patient.service.ts`
- **Exact Modifications:** Removed `patient.user?.facilityId === null` universal-patient staff bypass from `getPatientById` (also used by `getPatient360` and `updatePatientProfile`) and scoped `GUARDIAN` role alongside `PATIENT`.
- **Status:** **FIXED AND VERIFIED** (`P1-3` unit test passed).

### P1-4: Malicious File Upload & Inline Serving — **FIXED AND VERIFIED**
- **Affected Files:** `apps/api/src/attachment/attachment.service.ts`, `apps/api/src/attachment/attachment.controller.ts`
- **Exact Modifications:** Removed `application/octet-stream`; added magic-byte signature validation (`%PDF-`, JPEG, PNG, WEBP, GIF, DICOM `DICM`) and PE/ELF/HTML/SVG/script rejection; replaced fake `scanFileForMalware` stub with `evaluateMalwareScanPolicy`; sanitized filenames and forced `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.
- **Status:** **FIXED AND VERIFIED** (`P1-4` unit test passed).

### P1-5: Weak Staff Invitation Token Generation — **FIXED AND VERIFIED**
- **Affected Files:** `apps/api/src/hrms/hrms.service.ts`
- **Exact Modifications:** Replaced `Math.random()` with `crypto.randomBytes(32).toString('hex')` and stored `crypto.createHash('sha256').update(rawToken).digest('hex')` in `staffInvitation.token` (compatible with existing `AuthService.verifyStaffInvitation`).
- **Status:** **FIXED AND VERIFIED** (`P1-5` unit test passed).

### P1-6: Production Dependency Vulnerabilities — **PARTIALLY FIXED (NON-BREAKING PATCHES APPLIED)**
- **Exact Modifications:** Executed `npm audit fix --omit=dev` (without `--force`) and restored devDependencies via `npm install`.
- **Result:** Reduced `npm audit --omit=dev` from **33** (2 critical, 15 high, 12 moderate, 4 low) to **25** (1 critical, 10 high, 11 moderate, 3 low).
- **Remaining Critical & High Advisories (All Require Breaking SemVer Major Upgrades):**

| Package | Severity | Vulnerable Range | Dependency Path / Usage | Fixed Target (Major) | Breaking Risk |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `next` | **CRITICAL** | `<=16.3.0-preview.10` | `apps/web` (`next@14.2.35`) — App Router & SSR/Image optimization | `next@16.4.6` | High (Next 14 → 16 App Router, React 19/caching changes) |
| `postcss` | **HIGH** | `<=8.5.22` | `node_modules/next/node_modules/postcss` (build-time CSS) | `next@16.4.6` | Coupled to `next` major upgrade |
| `body-parser` | **HIGH** | `<=1.20.8` | `@nestjs/platform-express` (HTTP JSON/urlencoded parsing) | `@nestjs/platform-express@12.6.3` | High (NestJS 10 → 12 major upgrade) |
| `multer` | **HIGH** | `<=2.4.0` | `@nestjs/platform-express` (`FileInterceptor` uploads) | `@nestjs/platform-express@12.6.3` | High (NestJS 10 → 12 major upgrade) |
| `@nestjs/platform-express` | **HIGH** | `<=11.1.14` | `apps/api` Express adapter | `@nestjs/platform-express@12.6.3` | High (NestJS 10 → 12 major upgrade) |
| `lodash` | **HIGH** | `4.0.0 - 4.17.23` | `@nestjs/config/node_modules/lodash` (env config loading) | `@nestjs/config@12.1.1` | High (NestJS Config 3 → 12 major upgrade) |
| `@nestjs/config` | **HIGH** | `1.1.6 - 4.0.3` | `apps/api` config module | `@nestjs/config@12.1.1` | High (NestJS Config 3 → 12 major upgrade) |
| `glob` | **HIGH** | `9.0.0 - 14.0.1` | `@nestjs/cli` (build CLI only, not runtime) | `@nestjs/cli@12.0.15` | Medium (Nest CLI 10 → 12 build tooling) |
| `picomatch` | **HIGH** | `4.0.0 - 4.0.3` | `@nestjs/cli` → `@angular-devkit/core` (build CLI only) | `@nestjs/cli@12.0.15` | Medium (build tooling only) |
| `tmp` | **HIGH** | `<=0.2.5` | `@nestjs/cli` → `inquirer` → `external-editor` (CLI only) | `@nestjs/cli@12.0.15` | Medium (build tooling only) |
| `@nestjs/cli` | **HIGH** | `2.0.0-rc.1 - 11.0.16` | `apps/api` (`nest build` / `nest start`, CLI only) | `@nestjs/cli@12.0.15` | Medium (build tooling only) |

- **Major-Version Migration Path:** Schedule dedicated upgrade sprints for (1) NestJS 10 → 12 (`@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/cli`) and (2) Next.js 14 → 16 (`next`, `react`, `eslint-config-next`) with full E2E staging validation.

---

## 4. Final Closure Additions (Build Repair, Raw-Body Webhooks & Backup Key Enforcement)
- **`apps/api/src/location/locationiq.service.ts`**: Updated `NormalizedHospitalResult` (`address: string | null`, `city: string | null`, `state: string | null`) and added null-safe optional chaining in `findMergedNearbyHospitals` text search filtering (`h.address?.toLowerCase()`, `h.city?.toLowerCase()`), resolving all `TS2322` errors without fake fallbacks or unsafe casts.
- **`apps/api/src/main.ts`**: Enabled `NestFactory.create(AppModule, { rawBody: true })` so Stripe and Razorpay webhook signature verification uses the exact raw HTTP request `Buffer`.
- **`apps/api/src/backup/backup.service.ts`**: Removed the hardcoded fallback encryption key in `NODE_ENV === 'production'` so missing `BACKUP_ENCRYPTION_KEY` / `JWT_SECRET` fails closed.

