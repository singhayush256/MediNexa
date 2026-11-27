# MEDINEXA — PRIORITIZED SECURITY REMEDIATION PLAN

**Status:** PHASE 1 (P0) & PHASE 2 (P1) IMPLEMENTED — PHASE 3 (P2/P3) ON HOLD  
**Audit Date:** 2026-11-27  
**Remediation Date:** 2026-11-27  

---

## Phase 1: Immediate P0 Critical Fixes (Stop Account Takeover, Payment Bypass & Cross-Tenant Leaks)

| ID | Issue & Location | Minimal Safe Fix | Preservation Guarantee |
| :--- | :--- | :--- | :--- |
| **P0-1** | **Unauthenticated TOTP Password Reset Takeover**<br>`apps/api/src/auth/auth.service.ts:1177-1264` | Stop generating/returning a new TOTP secret (`manualSetupKey`, `qrCodeUrl`) and `resetSessionToken` in `forgotPasswordOtp`. Require verification against the user's *existing* enrolled `totpSecretEncrypted` in DB or a short-lived hashed OTP delivered strictly out-of-band (email/SMS) and never returned in the API response. | Preserves `/auth/forgot-password-otp` & `/auth/reset-password-otp` routes and existing 2FA login flow. |
| **P0-2** | **Production Payment & Signature Bypass**<br>`apps/api/src/payments/payment.controller.ts:20-56`<br>`apps/api/src/payments/payment.service.ts:168-231` | Add `@UseGuards(JwtAuthGuard)` to `create-order`, `verify`, `receipt`; add `@Roles(...)` (`HOSPITAL_ADMIN`, `BILLING_STAFF`, `MEDINEXA_ADMIN`) to `refund`; disable `/payments/simulate` and `DEMO_` bypasses whenever `NODE_ENV === 'production'`; validate `dto.amount` against server-side invoice/appointment/order totals inside a Prisma `$transaction`. | Preserves demo payment mode in non-production / explicit sandbox environments while securing production. |
| **P0-3** | **Global `HospitalTenantGuard` Execution Order Bypass**<br>`apps/api/src/main.ts:19`<br>`apps/api/src/common/guards/hospital-tenant.guard.ts:32-34` | Register `JwtAuthGuard` globally (using `@Public()` decorator for public routes) **before** `HospitalTenantGuard`, or bind `HospitalTenantGuard` after `JwtAuthGuard` via `APP_GUARD` providers so `req.user` is always populated when `HospitalTenantGuard` runs. | Preserves all existing public routes, patient multi-hospital discovery, and staff tenant isolation. |
| **P0-4** | **WebSocket Global PHI Broadcasts & Secret Fallback**<br>`apps/api/src/bed/events/bed.gateway.ts:89-91, 199-332` | Remove all `this.server.emit(...)` global broadcasts in `emitBedTransferCompleted`, `emitBedBookingCreated`, `emitAdmissionCreated`, `emitAdmissionDischarged`, `emitNotificationCreated`, `emitAppointmentStatusChanged`, `emitQueueStatusChanged`, and `emitMedicineCommunicationChanged`; emit strictly to `facility_${id}` / `user_${id}` rooms. Throw on missing `JWT_SECRET` in production; reject `query.token` in production. | Preserves all realtime Socket.IO room events for authenticated facility staff and patients. |

---

## Phase 2: P1 High-Severity Hardening (Tenant Isolation, Webhooks, Uploads, Crypto, Dependencies)

| ID | Issue & Location | Minimal Safe Fix |
| :--- | :--- | :--- |
| **P1-1** | **Cross-Tenant Full DB Backup Exposure**<br>`apps/api/src/backup/backup.controller.ts:19`<br>`apps/api/src/backup/backup.service.ts:40-66` | Restrict `BackupController` to `MEDINEXA_ADMIN` / `SUPER_ADMIN` only (or scope `BackupService` queries strictly by `facilityId` and omit `user.passwordHash`/secrets), and move snapshot storage off in-memory `Map` to encrypted object storage. |
| **P1-2** | **Unverified Stripe & Razorpay Webhooks**<br>`apps/api/src/subscriptions/subscriptions.controller.ts:82-90`<br>`apps/api/src/subscriptions/subscriptions.service.ts:516-536` | Enable raw body parsing for webhook routes and verify `stripe-signature` / `x-razorpay-signature` (`crypto.timingSafeEqual`) before processing events; add `@Roles(RoleCode.HOSPITAL_ADMIN, RoleCode.MEDINEXA_ADMIN)` to `SubscriptionsController` mutation/analytics routes. |
| **P1-3** | **Universal Patient Cross-Hospital Staff Bypass**<br>`apps/api/src/patient/patient.service.ts:353-386` | Remove `patient.user?.facilityId === null` from `hasFacilityAccess`; require an active `HospitalPatientRegistration`, `Appointment`, `Admission`, `ClinicalEncounter`, or explicit patient consent for `userFacilityId`. Add `@Roles(...)` and `GUARDIAN` relationship checks in `PatientController`/`PatientService`. |
| **P1-4** | **Unsafe File Uploads & Inline Serving**<br>`apps/api/src/attachment/attachment.service.ts:17-63`<br>`apps/api/src/attachment/attachment.controller.ts:68-69` | Remove `application/octet-stream`; validate file magic bytes (`file-type`); enforce extension-to-MIME match; sanitize `fileName` and serve downloads with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`; integrate malware scanning. |
| **P1-5** | **Weak PRNG Staff Invitation Token**<br>`apps/api/src/hrms/hrms.service.ts:857` | Replace `Math.random().toString(36)` with `crypto.randomBytes(32).toString('hex')` and store a SHA-256 hash of the token in DB. |
| **P1-6** | **Production Dependency Vulnerabilities**<br>`package.json` / `package-lock.json` | Inspect `npm audit --omit=dev`, upgrade the 2 critical and 15 high vulnerable packages, and run full test/build verification. |

---

## Phase 3: P2/P3 Defense-in-Depth Hardening

1. **Session Storage (`apps/web/lib/api-client.ts`, `auth-session.ts`)**: Migrate access/refresh JWTs from `localStorage` to `HttpOnly; Secure; SameSite=Lax` cookies with CSRF protection.
2. **Proxy & Rate Limiting (`apps/api/src/main.ts`, `rate-limiter.guard.ts`)**: Configure `app.set('trust proxy', 1)` in Express and use `req.ip` instead of raw `req.headers['x-forwarded-for']`.
3. **AI Endpoints & PHI Minimization (`apps/api/src/ai/`)**: Require `JwtAuthGuard` on `/ai/chat` and `/ai/predictive-health/:patientId`, enforce facility/patient ownership, and strip direct identifiers (name/phone/email/ABHA) before external LLM calls.
4. **CSP & Headers (`apps/web/next.config.js`, `apps/api/src/main.ts`)**: Tighten Web CSP (remove `'unsafe-eval'`, restrict `connect-src` to explicit API/WS origins) and add API CSP.
5. **Audit Log Redaction (`apps/api/src/common/interceptors/security-audit.interceptor.ts`)**: Recursively redact `token`, `refreshToken`, `code`, `otp`, `secret`, and sensitive PHI fields from `detailsObj`.
6. **PostgreSQL RLS (`database/prisma/migrations/`)**: Add PostgreSQL Row-Level Security policies scoped by `app.current_facility_id` as database-layer defense-in-depth.
7. **DTO Validation**: Replace remaining `@Body() body: any` / TypeScript interfaces in `AuthController`, `AdminController`, and `PaymentController` with `class-validator` DTOs.

