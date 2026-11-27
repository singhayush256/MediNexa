# MEDINEXA — HEALTHCARE DATA SECURITY AUDIT (SECTIONS A–J)

**Audit Mode:** Defensive Audit Only (No Source Code Modified)  
**Scope:** HIPAA / ABDM / Healthcare Multi-Tenant PHI & Clinical Workflow Security  
**Audit Date:** 2026-11-27  

---

## Section A: Lifetime Patient Identity & Cross-Hospital Access Control
- **Status:** **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/patient/patient.service.ts:352-386` (`getPatientById`, called by `getPatient360` at line 392 and `updatePatientProfile` at line 1092).
- **Finding:** While `PATIENT` users are restricted to `patient.userId === requestingUser.id`, staff members from *any* facility are granted access whenever `patient.user?.facilityId === null` ("Self-registered universal patient", line 366). Additionally, `PatientController` (`apps/api/src/patient/patient.controller.ts:136-163`) omits `@UseGuards(RolesGuard)` / `@Roles(...)` on `:id`, `:id/360`, `:id/hospital-registrations`, `POST /patients`, and `PATCH /patients/:id`, and `GUARDIAN` users are not handled in the `PATIENT` ownership check.
- **Required Control:** Staff access to a universal patient's longitudinal EHR (`Patient360`) must require an active `HospitalPatientRegistration`, encounter/appointment/admission at `userFacilityId`, or verified patient consent.

## Section B: Multi-Hospital Tenant Isolation
- **Status:** **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/main.ts:19`, `apps/api/src/common/guards/hospital-tenant.guard.ts:32-34`, `apps/api/src/backup/backup.controller.ts:19`, `apps/api/src/backup/backup.service.ts:47-66`.
- **Finding:**
  1. `HospitalTenantGuard` is registered globally before route-level `JwtAuthGuard`, so `req.user` is `undefined` and `if (!user) return true;` bypasses global tenant isolation on every request.
  2. `BackupController` allows `HOSPITAL_ADMIN` to list and download unencrypted JSON backups containing **all** hospitals' patients, user accounts, invoices, prescriptions, lab orders, and admissions.
  3. PostgreSQL Row-Level Security (RLS) is not configured (`0` `ENABLE ROW LEVEL SECURITY` / `CREATE POLICY` statements found).

## Section C: Longitudinal EHR, Prescriptions & Clinical Notes Integrity
- **Status:** **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/clinical-copilot/clinical-copilot.service.ts:58-92`, `apps/api/src/patient/patient.service.ts:366`.
- **Finding:** Clinical Copilot saves AI-generated SOAP notes as `NoteStatus.DRAFT` and logs `AI_SOAP_NOTE_GENERATED` via `AuditService.logPhiAccess`. However, because `getPatientById`/`getPatient360` allows cross-hospital access to `facilityId === null` patients and `updatePatientProfile` uses the same `getPatientById` check, unauthorized hospital staff could view or modify universal patient profiles.

## Section D: Pharmacy, Laboratory, Radiology & Nursing Access Boundaries
- **Status:** **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/main.ts:19`, `apps/api/src/common/guards/hospital-tenant.guard.ts:32-34`, `apps/api/src/bed/events/bed.gateway.ts:316-337`.
- **Finding:** With global `HospitalTenantGuard` bypassed, departmental modules must rely entirely on per-service `facilityId` checks. Furthermore, `BedGateway.emitMedicineCommunicationChanged` broadcasts medication communication status changes globally via `this.server.emit(...)` instead of strictly to `facility_${facilityId}`.

## Section E: Patient Portal & Guardian Isolation
- **Status:** **CONFIRMED VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/patient/patient.service.ts:353-361`, `apps/api/src/payments/payment.controller.ts:41-49`.
- **Finding:** `GET /api/v1/payments/history?patientId=<other>` has `@UseGuards(JwtAuthGuard)` without `@Roles` or `req.user` patient ownership validation, allowing a logged-in patient to query another patient's payment history. `GUARDIAN` role handling in `PatientService.getPatientById` lacks explicit guardian-patient relationship verification.

## Section F: File Attachments, DICOM/PDF Reports & Storage Security
- **Status:** **CONFIRMED VULNERABILITY (HIGH)**
- **Evidence:** `apps/api/src/attachment/attachment.service.ts:17-63`, `apps/api/src/attachment/attachment.controller.ts:67-70`, `apps/api/src/storage/providers/local-storage.provider.ts:29-65`.
- **Finding:** `AttachmentService` allows `application/octet-stream` and `.dcm` extension bypasses without magic-byte verification, uses a no-op `scanFileForMalware` stub (`return true`), and serves downloads with `Content-Disposition: inline; filename="..."`. `LocalStorageProvider` properly generates UUID filenames and blocks `..`/absolute path traversal on reads/deletes.

## Section G: Real-Time WebSockets & Clinical Notifications
- **Status:** **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/bed/events/bed.gateway.ts:83-195, 199-332`.
- **Finding:**
  1. `emitBedTransferCompleted`, `emitBedBookingCreated`, `emitAdmissionCreated`, `emitAdmissionDischarged`, `emitNotificationCreated`, `emitAppointmentStatusChanged`, `emitQueueStatusChanged`, and `emitMedicineCommunicationChanged` all call `this.server.emit(...)` globally before room-scoped `this.server.to(...)`, leaking PHI and hospital operations across all connected clients.
  2. `extractAndVerifyUser` uses a hardcoded dev `JWT_SECRET` fallback even in production (`bed.gateway.ts:90`), accepts `query.token` (exposing JWTs in server/proxy logs), and does not check `user.status === ACTIVE`.

## Section H: AI Clinical Copilot, External LLMs & PHI Minimization
- **Status:** **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/ai/ai.controller.ts:23-26, 53-56`, `apps/api/src/ai/ai.service.ts:100-115`, `apps/api/src/ai/providers/medinexa-ai.provider.ts`.
- **Finding:** External AI API keys are kept server-side, and `AiController` requires `JwtAuthGuard` on `/query`, `/run-analysis`, `/patient-risk/:patientId`, `/recommendations/:patientId`. However, `POST /ai/chat` and `GET /ai/predictive-health/:patientId` use `OptionalJwtAuthGuard` (allowing unauthenticated requests), and `AiService.chat` forwards `dto.context` and `dto.patientId` without tenant/ownership verification or PHI de-identification before external LLM calls.

## Section I: Billing, Payments, Subscriptions & Insurance Integrity
- **Status:** **CONFIRMED VULNERABILITY (CRITICAL)**
- **Evidence:** `apps/api/src/payments/payment.controller.ts:20-56`, `apps/api/src/payments/payment.service.ts:168-231`, `apps/api/src/subscriptions/subscriptions.controller.ts:82-90`, `apps/api/src/subscriptions/subscriptions.service.ts:516-536`.
- **Finding:**
  1. Unauthenticated `POST /payments/verify` and `POST /payments/simulate` allow any caller in **production** to bypass Razorpay HMAC verification by sending `razorpayOrderId: "DEMO_..."` or `simulationState: "SUCCESS"`, settling invoices for free with client-supplied `amount`.
  2. `POST /payments/refund` lacks `@Roles(...)` and facility/ownership checks.
  3. `POST /subscriptions/webhooks/stripe` and `POST /subscriptions/webhooks/razorpay` accept forged webhook payloads without signature verification.

## Section J: Audit Logging, PHI Caching & Operational Security
- **Status:** **POTENTIAL VULNERABILITY (MEDIUM)**
- **Evidence:** `apps/api/src/main.ts:62-67`, `apps/api/src/common/interceptors/security-audit.interceptor.ts:64-95`, `apps/api/src/auth/auth.controller.ts:46, 53`.
- **Finding:** `main.ts` enforces `Cache-Control: no-store, no-cache, must-revalidate, private` on PHI routes. However, `SecurityAuditInterceptor` only deletes `password` and `confirmPassword` from `req.body` before saving audit details (leaving tokens, OTPs, and PHI fields in audit metadata), and several controllers/services log emails and patient names to stdout.

