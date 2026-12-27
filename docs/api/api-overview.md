# MediNexa API Overview & Standard Guidelines

## 1. Base API URL & Versioning

- **Local Development:** `http://localhost:3001/api/v1`
- **Production API Gateway:** `https://medinexa-duplicate-api.onrender.com/api/v1`
- **Global Prefix:** `/api/v1` (configured via `API_PREFIX`)
- **OpenAPI Specification:** `GET /api/v1/docs/openapi.json` (disabled in `NODE_ENV=production` unless `ENABLE_OPENAPI=true`)

---

## 2. Health & Readiness Endpoints

- **Liveness (`GET /api/v1/health`, `GET /api/v1/health/liveness`):** Public process heartbeat and database status.
- **Readiness (`GET /api/v1/health/ready`):** Validates PostgreSQL connectivity, configured Redis status, and private `supabase`/`r2` storage configuration; returns HTTP `503` (`status: 'not_ready'`) in production when mandatory dependencies are unconfigured or unreachable.

---

## 3. Authentication, Sessions & Onboarding (`/api/v1/auth/*`)

- **Patient Self-Registration:** `POST /api/v1/auth/register` (and TOTP setup flow `/auth/register-setup-totp` -> `/auth/register-verify-totp`) is restricted to `PATIENT` / `GUARDIAN`. Privileged or hospital staff self-registration is rejected (`403 Forbidden`).
- **Staff Onboarding:** Employees (`DOCTOR`, `NURSE`, `RECEPTIONIST`, `LAB_STAFF`, `PHARMACY_STAFF`, `HOSPITAL_ADMIN`, `MANAGER`, etc.) are onboarded solely via single-use invitation codes (`GET /api/v1/auth/invitations/verify`, `POST /api/v1/auth/invitations/accept`).
- **Login & MFA:** `POST /api/v1/auth/login` verifies credentials and triggers RFC 6238 TOTP verification (`POST /api/v1/auth/verify-totp`) when 2FA is active or enforced (`ENFORCE_PRIVILEGED_MFA`).
- **Session Transport:** Issues `HttpOnly`, `SameSite=Lax` cookies (`medinexa_access_token`, `medinexa_refresh_token`) alongside JWT Bearer support, double-submit CSRF validation (`medinexa_csrf` + `X-CSRF-Token`) on cookie-authenticated mutations, and atomic refresh token rotation (`POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`).
- **Profile & Preferences:** `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST/DELETE /api/v1/auth/me/photo`, `GET/PATCH /api/v1/auth/me/settings`.

---

## 4. Security & Validation Conventions

- **Deny-by-Default Authorization:** Every protected controller enforces `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`, and global `HospitalTenantGuard` (`scripts/verify-route-security.mjs` verifies all controllers).
- **Strict DTO Validation:** Global `ValidationPipe` strips unknown properties (`whitelist: true`) and rejects unwhitelisted fields (`forbidNonWhitelisted: true`).
- **Error Semantics:**
  - `400 Bad Request` — Validation or missing explicit context
  - `401 Unauthorized` — Missing, expired, or revoked authentication
  - `403 Forbidden` — Role, permission, tenant, or resource ownership violation
  - `409 Conflict` — Concurrency/state lock conflict (e.g., bed assignment, slot booking, duplicate email)
  - `429 Too Many Requests` — Rate limit exceeded
  - `503 Service Unavailable` — Fail-closed storage, scanner, or dependency outage
