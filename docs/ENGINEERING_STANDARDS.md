# MediNexa Engineering & Security Standards (`docs/ENGINEERING_STANDARDS.md`)

All contributors and automated agents must follow these non-negotiable engineering standards to prevent security, privacy, and data-integrity regressions.

## 1. Authentication & Session Lifecycle
- Store access and refresh tokens in `HttpOnly`, `Secure` (in HTTPS), `SameSite` cookies. Never introduce new `localStorage` or `sessionStorage` token storage for persistent sessions.
- Enforce CSRF protection (`X-CSRF-Token`) on cookie-authenticated state-changing requests.
- Refresh token rotation MUST execute atomically inside a database transaction with conditional revocation (`WHERE id = $id AND is_revoked = false AND replaced_by IS NULL`) and full family revocation on replay detection.
- Never allow process-local in-memory refresh token fallbacks in `production` or `staging`.

## 2. Authorization & Multi-Tenant Isolation
- Enforce deny-by-default RBAC and `HospitalTenantGuard` on all protected routes.
- Verify both facility membership (`facilityId`) and patient resource ownership on every clinical, financial, attachment, and telemedicine operation.
- Never trust frontend role flags, hidden buttons, or client-supplied `patientId`/`facilityId` without server-side verification.

## 3. Encryption & PHI Protection
- `FieldEncryptionService` MUST use a dedicated `ENCRYPTION_KEY` independent of `JWT_SECRET`.
- Never fall back to hardcoded keys in `production` or `staging`.
- Never silently return plaintext if `encrypt()` fails; always fail closed.
- Support controlled key rotation via `ENCRYPTION_KEY_PREVIOUS`.

## 4. Audit Logging & Telemetry
- `SecurityAuditInterceptor` MUST NEVER log request bodies or PHI values (`diagnosis`, `medicalHistory`, `prescriptions`, `clinicalNotes`, `abhaNumber`, passwords, tokens).
- Log only structured metadata: `actorId`, `role`, `facilityId`, `method`, `resource`, `resourceId`, `statusCode`, `correlationId`, and `submittedFieldKeys`.

## 5. Demo Isolation
- Demo persona switching (`demoSwitch`) is strictly disabled unless `NODE_ENV !== 'production'` AND `DEMO_MODE === 'true'`.
- Demo switching must never impersonate arbitrary emails or fall back to arbitrary active database users.

## 6. AI Healthcare Safety
- Never return fabricated doctor names, clinic locations, or medication dosages when AI providers are unavailable.
- Always fail closed with a safe service-unavailable notice and emergency redirection (`108` / `112`) for urgent symptom queries.

## 7. File Uploads, Caching & CORS
- Enforce request-level `limits: { fileSize, files }` in `FileInterceptor` before buffering uploads.
- Never apply `Cache-Control: public` to `/uploads/` or any patient/clinical document route; always use `no-store, no-cache, must-revalidate, private`.
- Restrict CORS origins to explicit approved domains; never use wildcard `*` with credentials.

## 8. CI/CD & Regression Prevention
- Never suppress `npm audit` or security scan failures with `|| true`.
- Every confirmed security or data-integrity bug fix MUST include a corresponding automated regression test in `apps/api/test/`.
