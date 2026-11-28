# MediNexa — Production CORS Failure Fix Report

**Generated:** 2026-11-28  
**Repository State:** Local & unstaged (no commits, pushes, or deployments performed)

---

## 1. Exact Previous Production Failure

- **Error in Render Logs:**
  `Origin https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app not allowed by MediNexa Production CORS policy.`
- **Live Preflight Reproduction:**
  `OPTIONS https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live` with `Origin: https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` returned **HTTP 500 Internal Server Error**.
- **Root Causes:**
  1. `apps/api/src/common/utils/cors-origin.util.ts` (`explicitTrustedDeployments`) and `render.yaml` (`CORS_ORIGIN`) did not include the Vercel preview origin `https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app`.
  2. `apps/api/src/main.ts` passed `callback(new Error(...))` inside `app.enableCors({ origin })`, which caused Express/NestJS to treat a disallowed origin as an unhandled **HTTP 500** error.
  3. `CORS_ORIGIN` parsing in `cors-origin.util.ts` did not normalize trailing slashes or validate scheme/path-free origin format via `new URL(...)`.

## 2. Updated CORS Configuration & Allowed Origins

- **`apps/api/src/common/utils/cors-origin.util.ts`:**
  - Added `normalizeOrigin()` enforcing `http:`/`https:` scheme, exact hostname/port, no trailing-slash mismatch, and no accidental path matching.
  - Added `medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` to `explicitTrustedDeployments` alongside `medinexa-medicalweb.vercel.app`, `medinexa-duplicate.vercel.app`, `medi-nexa-web-nu.vercel.app`, `medinexa-web.vercel.app`, `medinexa.vercel.app`, `medinexa-staging-api.onrender.com`, and `*.medinexa.com` / `*.medinexa.health` / `*.medinexa.in`.
  - Required `https:` protocol in `NODE_ENV=production` for all external/deployment domains; no `*` or `*.vercel.app` wildcard.
- **`apps/api/src/main.ts`:**
  - Updated `app.enableCors({ origin })` to return `callback(null, false)` for disallowed origins instead of `callback(new Error(...))`, preventing HTTP 500 errors while omitting `Access-Control-Allow-Origin` for unauthorized origins.
  - Preserved `credentials: true`, `methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']`, and `Authorization` / `Content-Type` headers.
- **`render.yaml` (`CORS_ORIGIN`):**
  - Format: comma-separated exact origins without trailing slashes:
    `https://medinexa-medicalweb.vercel.app,https://medinexa-duplicate.vercel.app,https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app,https://medi-nexa-web-nu.vercel.app,https://medinexa.com,https://app.medinexa.in`

## 3. Authentication & Token Verification

- `HospitalTenantGuard` (`apps/api/src/common/guards/hospital-tenant.guard.ts`) continues to enforce JWT validation on protected routes (`GET /api/v1/patient-portal/profile`, etc.) and throws `UnauthorizedException('Invalid or expired authentication token.')` on invalid/expired tokens, while keeping `GET /api/v1/bed-availability/live` publicly readable.
- After deploying this fix, users with older/expired browser tokens should log out and log in again so fresh JWTs are issued.

## 4. Test Commands & Actual Outputs

| Check | Command | Actual Output |
|---|---|---|
| API Build | `npm run build --workspace=@medinexa/api` | Exit 0 (`nest build`) |
| Full API Test Suite (incl. `production-cors.spec.ts`) | `npm test --workspace=@medinexa/api` | **404 tests, 129 suites, 404 passed, 0 failed** |

`apps/api/test/production-cors.spec.ts` verified:
- Primary (`https://medinexa-medicalweb.vercel.app`) & preview (`https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app`) origins allowed in production.
- Trailing-slash normalization works; HTTP downgrade, `https://evil-phishing.vercel.app`, and `https://malicious-attacker.com` rejected; missing `Origin` allowed.
- `OPTIONS /api/v1/bed-availability/live` & `OPTIONS /api/v1/patient-portal/profile` return HTTP `204` with `Access-Control-Allow-Origin`, `Access-Control-Allow-Credentials: true`, and `Authorization` allowed; disallowed origins never return HTTP 500.
- Protected routes still reject missing/invalid JWTs.

## 5. Remaining Production Actions

1. Approve commit/push to GitHub and deploy to Render (`medinexa-duplicate-api`), ensuring Render's `CORS_ORIGIN` env var matches `render.yaml`.
2. Re-verify `OPTIONS /api/v1/bed-availability/live` from `https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` returns `204` after Render deploys.
3. Have users with stale sessions log out and log back in if `"Invalid or expired authentication token."` persists.

