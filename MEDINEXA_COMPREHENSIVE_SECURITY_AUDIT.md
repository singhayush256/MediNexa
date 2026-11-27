# MEDINEXA — COMPREHENSIVE 30-CATEGORY SECURITY AUDIT REPORT

**Audit Mode:** Defensive Audit Only (No Source Code Modified)  
**Repository:** `https://github.com/singhayush256/MediNexa` (`main` @ `fbce1f7`)  
**Audit Date:** 2026-11-27  

---

## 1. Summary of Findings by Severity

| Severity | Count | Key Verified Vulnerabilities |
| :--- | :---: | :--- |
| **CRITICAL** | 4 | Unauthenticated TOTP Password Reset Account Takeover; Global `HospitalTenantGuard` Bypass (`req.user` undefined); Unauthenticated/Production Payment & Signature Bypass (`PaymentService`); Cross-Tenant & PHI Global WebSocket Broadcasts (`BedGateway`). |
| **HIGH** | 6 | Cross-Tenant Full DB Backup Exposure (`BackupService`/`BackupController`); Unverified Stripe & Razorpay Webhooks (`SubscriptionsService`); Unrestricted `Patient` Cross-Hospital Access for Universal Patients (`facilityId === null`); Arbitrary/Unscanned File Uploads (`application/octet-stream`, stub AV, `inline` serving); Weak PRNG Staff Invitation Token (`Math.random()`); `npm audit` 2 Critical + 15 High production dependency vulnerabilities. |
| **MEDIUM** | 6 | JWT & Refresh Tokens stored in `localStorage`; `X-Forwarded-For` IP Spoofing in `RateLimiterGuard`; WebSocket Dev Secret Fallback & `query.token` (`BedGateway`); Missing `@Roles(...)` on `SubscriptionsController` & `PaymentController` (`/history`, `/refund`); Permissive Web CSP (`'unsafe-inline' 'unsafe-eval'`, `http:`); Missing PostgreSQL RLS. |
| **LOW** | 2 | Unauthenticated `/ai/chat` & optional-auth AI endpoints (`OptionalJwtAuthGuard`); Missing API-level `Content-Security-Policy` header. |

---

## 2. All 30 Security Categories — Detailed Assessment

### 1. Authentication & Session Management — **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/auth/auth.service.ts:1177-1264` (`forgotPasswordOtp`, `resetPasswordOtp`); `apps/web/lib/api-client.ts:35-36, 125-142`; `apps/web/lib/auth-session.ts:44-75`.
- **Root Cause:** `POST /api/v1/auth/forgot-password-otp` generates a brand-new TOTP secret (`generateSetupCredentials`), embeds `encryptedSecret` in `resetSessionToken`, and **returns `manualSetupKey`, `qrCodeUrl`, `otpauthUrl`, and `resetSessionToken` directly in the unauthenticated HTTP response**. `POST /api/v1/auth/reset-password-otp` then verifies the 6-digit code against `payload.encryptedSecret` inside `resetSessionToken`. Additionally, frontend JWT access and refresh tokens are stored in `localStorage`.
- **Impact & Abuse Scenario:** Any unauthenticated attacker can submit `{"email": "admin@medinexa.com"}` to `/auth/forgot-password-otp`, compute the TOTP from the returned `manualSetupKey`, and reset any user's password via `/auth/reset-password-otp` (full account takeover).
- **Remediation:** Require verification against the user's *existing* stored TOTP secret or a secret out-of-band channel (email/SMS) never returned in the API response; migrate frontend session storage to `HttpOnly; Secure; SameSite=Lax` cookies.

### 2. Authorization, RBAC & Privilege Escalation — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/payments/payment.controller.ts:20-62`, `apps/api/src/subscriptions/subscriptions.controller.ts:19-79`, `apps/api/src/patient/patient.controller.ts:136-163`.
- **Root Cause:** `PaymentController` leaves `create-order`, `verify`, `simulate`, and `receipt/:invoiceNumber` completely unauthenticated, and puts only `JwtAuthGuard` (no `@Roles`, no ownership check) on `GET /payments/history` and `POST /payments/refund`. `SubscriptionsController` has no `@Roles(...)` on `trial`, `subscribe`, `upgrade`, `downgrade`, `cancel`, `analytics`.
- **Impact & Abuse Scenario:** Any authenticated `PATIENT` can trigger `POST /api/v1/payments/refund`, read other patients' payment history (`?patientId=...`), or mutate hospital SaaS subscriptions.
- **Remediation:** Enforce `@UseGuards(JwtAuthGuard, RolesGuard)` and strict `@Roles(...)` + resource ownership checks across all payment, subscription, and patient endpoints.

### 3. IDOR & Broken Object-Level Authorization (BOLA) — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/patient/patient.service.ts:353-386`, `apps/api/src/payments/payment.controller.ts:44-56`.
- **Root Cause:** In `PatientService.getPatientById()` (also used by `getPatient360()` and `updatePatientProfile()`), line 366 grants access if `patient.user?.facilityId === null` ("Self-registered universal patient"). Additionally, `PaymentController.getPaymentHistory` passes `patientId` and `facilityId` query parameters without verifying `req.user`.
- **Impact & Abuse Scenario:** Any staff member at Hospital A can query `GET /api/v1/patients/:id/360` for any self-registered patient on the platform without consent or registration at Hospital A.
- **Remediation:** Remove the `patient.user?.facilityId === null` staff bypass; require an active `HospitalPatientRegistration`, `Appointment`, `Admission`, `ClinicalEncounter`, or explicit patient consent grant for that `facilityId`.

### 4. Multi-Tenant & Hospital Data Isolation — **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/main.ts:19`, `apps/api/src/common/guards/hospital-tenant.guard.ts:32-34`, `apps/api/src/backup/backup.controller.ts:19`, `apps/api/src/backup/backup.service.ts:40-66`, `apps/api/src/bed/events/bed.gateway.ts:199-332`.
- **Root Cause:**
  1. `HospitalTenantGuard` is registered globally via `app.useGlobalGuards(...)`, so it executes **before** controller-level `@UseGuards(JwtAuthGuard)`. Because `req.user` is `undefined`, `if (!user) return true;` silently bypasses global tenant isolation on all requests.
  2. `BackupController` permits `RoleCode.HOSPITAL_ADMIN` to download backups created by `BackupService.createBackup()`, which queries **all** `patientProfile` (with `user`), `appointment`, `billingInvoice`, `prescription`, `labOrder`, and `admission` records across every hospital without `facilityId` filtering.
  3. `BedGateway` calls `this.server.emit(...)` globally for `bed.transfer.completed`, `bed.booking.created`, `admission.created`, `admission.discharged`, `notification.created`, `appointment.status.changed`, `queue.status.changed`, and `medicine.communication.changed`.
- **Remediation:** Register `JwtAuthGuard` globally (with `@Public()` metadata) before `HospitalTenantGuard` or attach `HospitalTenantGuard` after `JwtAuthGuard`; scope `BackupService` to `MEDINEXA_ADMIN`/`SUPER_ADMIN` only (or per-facility); remove all global `this.server.emit(...)` calls in `BedGateway` and emit strictly to `facility_${id}` / `user_${id}` rooms.

### 5. SQL Injection & ORM Safety — **NO ISSUE FOUND IN REVIEWED SCOPE**
- **Evidence:** `git grep` across `apps/api/src`, `apps/web` for `$queryRawUnsafe`, `$executeRawUnsafe`, `$queryRaw`, `$executeRaw` returned 0 matches. Prisma ORM parameterized queries are used.

### 6. Cross-Site Scripting (XSS) — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/common/middleware/input-sanitizer.middleware.ts:63-67`, `apps/api/src/attachment/attachment.controller.ts:68-69`, `apps/web/next.config.js:42`.
- **Root Cause:** `git grep` for `dangerouslySetInnerHTML`, `eval(`, `new Function` returned 0 matches in `apps/api/src` and `apps/web`. However, `AttachmentController.downloadAttachment` serves files with `Content-Disposition: inline` and `InputSanitizerMiddleware` uses regex stripping (bypassable via `<svg onload=...>`, `<img src=x onerror=...>`, etc.) while Web CSP permits `'unsafe-inline' 'unsafe-eval'`.
- **Remediation:** Serve untrusted uploads with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`, sanitize filenames, and tighten Next.js CSP.

### 7. CSRF & CORS Misconfiguration — **POTENTIAL VULNERABILITY (LOW)**
- **Evidence:** `apps/api/src/common/utils/cors-origin.util.ts:4-63`.
- **Analysis:** CORS uses an explicit production allowlist (`medinexa.com`, `medinexa-medicalweb.vercel.app`, etc.) with no wildcard `*` in production. Because auth currently uses `Authorization: Bearer` headers (not cookies), classic CSRF is mitigated; however, migrating to `HttpOnly` cookies will require explicit `SameSite=Lax`/`Strict` and CSRF token validation.

### 8. Input Validation & Mass Assignment — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/main.ts:26-32`, `apps/api/src/auth/auth.controller.ts:190, 215`, `apps/api/src/admin/admin.controller.ts:41, 54`.
- **Analysis:** Global `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })` is enabled, which blocks unknown properties when DTOs with `class-validator` decorators are used. However, several endpoints (`updateProfile`, `updateSettings`, `updateHospitalProfile`, `updateOperationalSettings`, `PaymentController` interfaces `CreateOrderDto`/`VerifyPaymentDto`) type `@Body()` as `any` or TypeScript `interface` (erased at runtime), bypassing `ValidationPipe` whitelisting.

### 9. File Upload, Storage & Path Traversal — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/attachment/attachment.service.ts:17-63`, `apps/api/src/attachment/attachment.controller.ts:67-70`, `apps/api/src/storage/providers/local-storage.provider.ts:29-65`.
- **Root Cause:** `ALLOWED_MIME_TYPES` permits `'application/octet-stream'`, `file.originalname.endsWith('.dcm')` bypasses MIME checks, `scanFileForMalware` is a stub returning `true`, no magic-byte signature validation is performed, and downloads use `Content-Disposition: inline; filename="${fileStream.fileName}"`. (`LocalStorageProvider` properly uses `crypto.randomUUID()` keys and checks `..`/absolute paths).
- **Remediation:** Remove `application/octet-stream`, validate magic bytes (`file-type`), integrate malware scanning (ClamAV/cloud AV), sanitize `fileName`, and force `Content-Disposition: attachment`.

### 10. Business Logic & Payment Tampering — **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/payments/payment.service.ts:168-231`, `apps/api/src/payments/payment.controller.ts:20-39`, `apps/api/src/subscriptions/subscriptions.service.ts:516-536`.
- **Root Cause:**
  1. `PaymentService.verifyPayment()` sets `isDemo = true` whenever `dto.razorpayOrderId?.startsWith('DEMO_')`, `dto.razorpayPaymentId?.startsWith('DEMO_')`, `dto.simulationState !== undefined`, or `dto.status !== undefined` — **even when `NODE_ENV === 'production'` and live Razorpay keys are configured**. This skips HMAC SHA-256 verification and settles invoices as `PAID`.
  2. `POST /payments/simulate` and `POST /payments/verify` are unauthenticated, and `dto.amount` is trusted from the client.
  3. `SubscriptionsService.handleStripeWebhook` and `handleRazorpayWebhook` perform **zero** cryptographic signature verification.
- **Remediation:** Gate demo mode strictly behind `NODE_ENV !== 'production'` + explicit server config; require `@UseGuards(JwtAuthGuard)` and server-side invoice amount lookup; verify `Stripe-Signature` and `X-Razorpay-Signature` using raw request bodies.

### 11. Secrets, API Keys & Environment Exposure — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/auth/strategies/jwt.strategy.ts:14-27`, `apps/api/src/bed/events/bed.gateway.ts:90`, `apps/api/src/payments/payment.service.ts:65, 71, 77`, `.env.example`.
- **Analysis:** No real secrets were found committed in tracked `.env.example` files, and `NEXT_PUBLIC_*` variables only expose public URLs/keys (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`). However, hardcoded fallback strings exist in `bed.gateway.ts:90` (`'medinexa-dev-jwt-secret-key-change-in-production-day2'`) and `payment.service.ts:71, 77` if env vars are omitted.

### 12. Cryptography, Hashing & Token Security — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/hrms/hrms.service.ts:857`, `apps/api/src/payments/payment.service.ts:219`.
- **Root Cause:** `hrms.service.ts:857` generates staff invitation tokens using `Math.random().toString(36)` + `Date.now()`, which is predictable and non-cryptographic. (Note: `PaymentService` correctly uses `crypto.timingSafeEqual` for HMAC comparison).
- **Remediation:** Replace `Math.random()` token generation in `hrms.service.ts` with `crypto.randomBytes(32).toString('hex')`.

### 13. API Security & Rate Limiting — **CONFIRMED VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/common/guards/rate-limiter.guard.ts:83-87`, `apps/api/src/ai/ai.service.ts:25-27`.
- **Root Cause:** `RateLimiterGuard` reads `req.headers['x-forwarded-for']?.toString().split(',')[0].trim()` directly without validating trusted proxy hops, allowing trivial IP-spoofing rate-limit bypass. `AiService` uses an unbounded in-memory `Map` per-process (ineffective across horizontal instances and potential memory growth).

### 14. WebSocket & Realtime Security — **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/bed/events/bed.gateway.ts:83-91, 139-141, 162-164, 189-194, 199-332`.
- **Root Cause:** Global `this.server.emit(...)` broadcasts PHI/clinical events (`notification.created`, `admission.created`, `appointment.status.changed`, `medicine.communication.changed`) to all connected clients; `extractAndVerifyUser` uses hardcoded JWT fallback secret and accepts `query.token`; non-production allows unauthenticated room joins.

### 15. AI / LLM Prompt Injection & Data Leakage — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/ai/ai.controller.ts:23-26, 53-56`, `apps/api/src/ai/ai.service.ts:100-115`, `apps/api/src/ai/providers/medinexa-ai.provider.ts:27-30`.
- **Analysis:** AI keys are properly kept server-side (`MediNexaAiProvider`). However, `POST /api/v1/ai/chat` and `GET /api/v1/ai/predictive-health/:patientId` use `OptionalJwtAuthGuard` (permitting anonymous access), and `AiService.chat` passes unvalidated `dto.context` and `dto.patientId` without verifying patient/facility ownership or stripping prompt-injection/PHI identifiers before external LLM calls.

### 16. SSRF & External Integration Security — **UNVERIFIED / LOW**
- **Analysis:** External calls observed in `MediNexaAiProvider` use static provider endpoints (`anthropic`, `gemini`, `openai`) and LocationIQ uses server-side token configuration. Webhook URLs or user-supplied URLs were not observed to be fetched dynamically in reviewed controllers; a full sweep of LocationIQ/ABDM outbound HTTP clients was not completed.

### 17. Security Headers, CSP & Browser Protections — **CONFIRMED VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/web/next.config.js:41-43`, `apps/api/src/main.ts:54-60`.
- **Analysis:** `next.config.js` CSP includes `'unsafe-inline' 'unsafe-eval'` in `script-src` and `http:` in `connect-src`. `apps/api/src/main.ts` sets `HSTS`, `X-Frame-Options: DENY`, `nosniff`, and PHI `Cache-Control: no-store`, but omits `Content-Security-Policy` on API responses.

### 18. Logging, Monitoring & PHI Exposure — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/auth/auth.controller.ts:46, 53`, `apps/api/src/payments/payment.service.ts:134`, `apps/api/src/common/interceptors/security-audit.interceptor.ts:88-90`.
- **Analysis:** `SecurityAuditInterceptor` redacts `password` and `confirmPassword`, but does not redact `token`, `refreshToken`, `code`, `otp`, or PHI fields in `req.body` before persisting `detailsObj` to the audit log. Controller/service `Logger.log` statements log user emails and patient full names (`PaymentService:134`).

### 19. Error Handling & Stack Trace Leakage — **NO ISSUE FOUND IN REVIEWED SCOPE**
- **Evidence:** `apps/api/src/common/filters/http-exception.filter.ts:14-80`.
- **Analysis:** Prisma errors (`P2002`, `P2021`, `P2022`, `P1001`) are mapped to sanitized client messages while keeping `serverDiagnostic` server-side.

### 20. Dependency & Supply Chain Security — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `npm audit --omit=dev --json` (executed 2026-11-27):
  - `Vulnerabilities: {"info":0,"low":4,"moderate":12,"high":15,"critical":2,"total":33}` (exit code 1).
- **Remediation:** Run `npm audit` full report, upgrade or patch the 2 critical and 15 high production dependencies, and enforce lockfile/SCA checks in CI.

### 21. Infrastructure, Vercel & Render Deployment Security — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `vercel.json`, `apps/web/next.config.js:55-57`, `apps/api/src/main.ts`.
- **Analysis:** `next.config.js` disables `poweredByHeader` and strips `console.log` in production, but sets `eslint: { ignoreDuringBuilds: true }`. Express `trust proxy` is not explicitly configured in `main.ts` while `X-Forwarded-For` is read directly.

### 22. Database & Migration Security — **CONFIRMED VULNERABILITY (MEDIUM)**
- **Evidence:** `git grep` for `ROW LEVEL SECURITY` / `CREATE POLICY` across `database/` and `apps/` returned 0 matches.
- **Analysis:** Multi-tenancy relies solely on application-level Prisma `where` clauses (and the broken global `HospitalTenantGuard`), with no PostgreSQL Row-Level Security (RLS) defense-in-depth.

### 23. Caching, Redis & State Management — **POTENTIAL VULNERABILITY (LOW)**
- **Evidence:** `apps/api/src/common/guards/rate-limiter.guard.ts`, `apps/api/src/backup/backup.service.ts:25`.
- **Analysis:** `BackupService` stores full-database JSON snapshots in an unbounded in-memory `Map` (`backupStore`), risking OOM DoS and loss of backups on restart.

### 24. Clinical Workflow Integrity & State Transitions — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/payments/payment.service.ts:168-260`, `apps/api/src/clinical-copilot/clinical-copilot.service.ts:58-92`.
- **Analysis:** Because `verifyPayment` can be spoofed in production via `DEMO_` prefixes or `/payments/simulate`, appointment/lab/pharmacy/admission payment states can be forged without real payment. Clinical Copilot correctly saves AI SOAP notes as `NoteStatus.DRAFT` requiring doctor review.

### 25. Race Conditions & Concurrency — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/payments/payment.service.ts:238-271`, `apps/api/src/backup/backup.service.ts:36-92`.
- **Analysis:** `PaymentService.verifyPayment` checks `existingTxn` before creating the invoice/transaction without a serializable transaction or unique constraint lock on `razorpayOrderId`, and generates `invoiceNumber` using `Date.now().toString().slice(-6)` (collision risk under concurrent checkouts).

### 26. Denial of Service (DoS) & Resource Exhaustion — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/backup/backup.service.ts:36-89`, `apps/api/src/ai/ai.service.ts:25`, `apps/api/src/attachment/attachment.service.ts:28`.
- **Analysis:** Unbounded `backupStore` in memory (`BackupService`), unbounded `rateLimits` `Map` (`AiService`), and `X-Forwarded-For` rate-limit bypass expose the Render API to memory exhaustion and API/AI quota drain.

### 27. Email, SMS, OTP & Notification Security — **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/auth/auth.service.ts:1177-1264` (`forgotPasswordOtp`, `resetPasswordOtp`).
- **Analysis:** As detailed in Category 1, `forgotPasswordOtp` leaks the TOTP secret (`manualSetupKey`, `qrCodeUrl`) and signed `resetSessionToken` in the HTTP response, enabling unauthenticated password reset for any user.

### 28. Privacy, Consent & Regulatory Alignment — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/patient/patient.service.ts:366`, `apps/api/src/backup/backup.service.ts:47-55`, `apps/api/src/bed/events/bed.gateway.ts:199-332`.
- **Analysis:** Universal patient records (`facilityId === null`) are accessible to any hospital staff member without explicit consent; full cross-tenant PHI backups are downloadable by single-hospital admins; WebSocket events broadcast PHI globally.

### 29. Third-Party & Webhook Security — **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/subscriptions/subscriptions.controller.ts:82-90`, `apps/api/src/subscriptions/subscriptions.service.ts:516-536`.
- **Root Cause:** `POST /api/v1/subscriptions/webhooks/stripe` and `POST /api/v1/subscriptions/webhooks/razorpay` accept arbitrary JSON payloads without validating `Stripe-Signature` or `X-Razorpay-Signature` headers.

### 30. Testing, CI/CD & Verification Gaps — **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/web/next.config.js:55-57`, `npm audit --omit=dev --json` (33 vulnerabilities).
- **Analysis:** `eslint.ignoreDuringBuilds: true` is set in Next.js config, and production dependencies have unpatched critical/high CVEs. Automated security regression tests for tenant isolation, payment signature enforcement, and password reset were not present in the reviewed scope.

