# MEDINEXA — SECURITY VERIFICATION & TEST PLAN

**Purpose:** Verification suite to execute in local/staging environments after remediation approval (never against production).  
**Audit Date:** 2026-11-27  

---

## 1. Authentication & Session Security Tests
- **T-AUTH-01 (Password Reset Takeover Regression):** Call `POST /api/v1/auth/forgot-password-otp` for an existing user; assert response does **not** contain `manualSetupKey`, `qrCodeUrl`, `otpauthUrl`, or any TOTP secret, and cannot be used to reset another user's password without out-of-band verification.
- **T-AUTH-02 (JWT Production Secret Enforcement):** Boot API and Socket.IO `BedGateway` with `NODE_ENV=production` and unset/default `JWT_SECRET`; assert startup fails closed.
- **T-AUTH-03 (Demo Endpoints in Production):** With `NODE_ENV=production`, call `POST /api/v1/auth/demo-switch` and `GET /api/v1/demo/status`; assert `403 Forbidden`.

## 2. Multi-Tenant & BOLA/IDOR Isolation Tests
- **T-TENANT-01 (Global Guard Ordering):** Send authenticated Hospital A staff request with `?facilityId=<Hospital-B>` to any clinical endpoint; assert `HospitalTenantGuard` receives populated `req.user` and returns `403 Forbidden`.
- **T-TENANT-02 (Universal Patient Isolation):** Have Hospital A staff call `GET /api/v1/patients/<universal-patient-id>/360` where the patient has `facilityId: null` and no registration/appointment/consent at Hospital A; assert `403 Forbidden`.
- **T-TENANT-03 (Backup Tenant Boundary):** Have `HOSPITAL_ADMIN` call `GET /api/v1/backup/list` and `GET /api/v1/backup/:id/download`; assert `403 Forbidden` (or strictly facility-scoped data with zero `passwordHash` fields).
- **T-TENANT-04 (Payment History & Refund IDOR):** Have `PATIENT` user call `GET /api/v1/payments/history?patientId=<other>` and `POST /api/v1/payments/refund`; assert `403 Forbidden`.

## 3. Payment & Webhook Integrity Tests
- **T-PAY-01 (Production Demo Bypass Blocked):** With `NODE_ENV=production`, call `POST /api/v1/payments/verify` with `razorpayOrderId: "DEMO_123"` or `simulationState: "SUCCESS"`, and call `POST /api/v1/payments/simulate`; assert `401/403/400` rejection and zero invoice settlement.
- **T-PAY-02 (Invalid HMAC Rejection):** Send forged `razorpaySignature` to `/payments/verify`; assert `400 Bad Request` and `timingSafeEqual` rejection.
- **T-PAY-03 (Webhook Signature Verification):** Send unsigned/tampered payloads to `POST /api/v1/subscriptions/webhooks/stripe` and `/webhooks/razorpay`; assert `400/401` rejection.

## 4. WebSocket & Realtime Isolation Tests
- **T-WS-01 (No Global PHI Broadcasts):** Connect two Socket.IO clients (Hospital A user and Hospital B user) to `/events`; trigger `emitAdmissionCreated`, `emitNotificationCreated`, `emitAppointmentStatusChanged`, and `emitMedicineCommunicationChanged` for Hospital A; assert Hospital B client receives **zero** events.
- **T-WS-02 (Unauthorized Room Join):** Attempt `join_facility`, `join_user`, `join_role` for another tenant/user; assert rejection and audit log entry.

## 5. File Upload, Rate Limiting & Dependency Verification
- **T-FILE-01 (Polyglot/Executable Upload Rejection):** Upload an HTML/SVG/PE executable disguised as `application/octet-stream` or `test.dcm` to `POST /api/v1/attachments/upload`; assert `400 Bad Request` via magic-byte check.
- **T-FILE-02 (Download Headers):** Fetch `GET /api/v1/attachments/:id/download`; assert `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **T-RATE-01 (X-Forwarded-For Spoofing):** Send rapid login attempts rotating `X-Forwarded-For` from the same socket; assert `429 Too Many Requests` triggers based on trusted `req.ip`.
- **T-DEPS-01 (Supply Chain & Build):** Run `npm audit --omit=dev`, `npm run build --workspace=@medinexa/api`, and `npm run build --workspace=@medinexa/web` after dependency upgrades; assert 0 critical/high vulnerabilities and clean builds.

