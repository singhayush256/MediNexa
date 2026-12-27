# MediNexa Authentication, Session Lifecycle & RBAC Overview

## 1. Password & Credential Security

- **Hashing:** `bcryptjs` password hashing (`passwordHash` excluded from all API DTOs).
- **Complexity Policy:** Minimum 8 characters including uppercase, lowercase, numeric digit, and special character.
- **Logging Policy:** Credentials, JWTs, refresh tokens, TOTP seeds, and PHI are strictly excluded from logs and audit payloads.

---

## 2. Session Transport, CSRF & Token Rotation

- **Access & Refresh Tokens:** Signed via `getJwtSecret()` (`apps/api/src/common/utils/jwt-secret.util.ts`), which fails closed in `production` and `staging` if `JWT_SECRET` is absent, weak (`<32` chars), or matches the dev default.
- **Cookie + CSRF Support:** `AuthController` issues `HttpOnly`, `SameSite=Lax` cookies (`medinexa_access_token`, `medinexa_refresh_token`) plus a double-submit CSRF cookie (`medinexa_csrf`, validated via `X-CSRF-Token` on cookie-authenticated mutations in `apps/api/src/main.ts`). Legacy `localStorage` Bearer dual-read remains tracked under `AUD-014` for full retirement.
- **Refresh Token Rotation & Replay Revocation:** `RefreshTokenService` hashes refresh tokens with SHA-256 and executes atomic rotation inside a database transaction (`WHERE id = $id AND is_revoked = false AND replaced_by IS NULL`), revoking the entire token family if reuse is detected.
- **Immediate Account Suspension Check:** `JwtStrategy.validate()` rejects `SUSPENDED` / `DISABLED` accounts on every request.

---

## 3. RFC 6238 Two-Factor Authentication (TOTP)

- Implemented via `speakeasy`, `qrcode`, and AES-256-GCM encrypted secrets (`TotpCryptoService` using dedicated `TOTP_ENCRYPTION_KEY`).
- Single-use recovery backup codes are HMAC-SHA256 hashed.
- Repeated failed verification attempts trigger account lockout (`5` failures -> `15` minutes).
- Mandatory MFA is enforced for privileged administrator roles when `NODE_ENV=production` or `ENFORCE_PRIVILEGED_MFA=true`.

---

## 4. Onboarding & Access Control Boundaries

- **Patient Self-Registration:** `POST /api/v1/auth/register` (and `/register-setup-totp` -> `/register-verify-totp`) is restricted strictly to `PATIENT` / `GUARDIAN`.
- **Invite-Only Staff Onboarding:** Hospital staff and administrators (`DOCTOR`, `NURSE`, `RECEPTIONIST`, `LAB_STAFF`, `PHARMACY_STAFF`, `HOSPITAL_ADMIN`, `MANAGER`, etc.) **cannot self-register**; accounts require a single-use SHA-256-hashed invitation token issued by an authorized `MEDINEXA_ADMIN`, `HOSPITAL_ADMIN`, or delegated `MANAGER`.
- **Deny-by-Default Guards:** Endpoints enforce `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`, and global `HospitalTenantGuard`. See [Enterprise Security Hardening Record](ENTERPRISE_SECURITY_HARDENING_RECORD.md) and [Authorization Architecture](AUTHORIZATION_ARCHITECTURE.md).
