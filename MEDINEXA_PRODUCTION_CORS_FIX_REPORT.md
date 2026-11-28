# MediNexa — Final Production CORS Fix & Live Bed API Connectivity Report

**Generated:** 2026-11-28  
**Production Frontend:** `https://medinexa-medicalweb.vercel.app`  
**Production Backend:** `https://medinexa-duplicate-api.onrender.com`

---

## 1. Previous Failure vs. Deployed Resolution

- **Previous Rejected Origin:** `https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` (and any non-whitelisted origin triggered `callback(new Error(...))` in `apps/api/src/main.ts`, returning **HTTP 500**).
- **Actual Production Frontend Origin:** `https://medinexa-medicalweb.vercel.app`
- **Updated Allowed-Origin Configuration:**
  - `apps/api/src/common/utils/cors-origin.util.ts` normalizes origins via `normalizeOrigin()` (`http:`/`https:` scheme, exact hostname/port, trailing slashes stripped, no path matching, no `*` or `*.vercel.app` wildcards) and explicitly permits `https://medinexa-medicalweb.vercel.app` and `https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` alongside `*.medinexa.com`, `*.medinexa.health`, `*.medinexa.in`, `medinexa-duplicate.vercel.app`, `medi-nexa-web-nu.vercel.app`, `medinexa-web.vercel.app`, `medinexa.vercel.app`, and `medinexa-staging-api.onrender.com`.
  - `apps/api/src/main.ts` returns `callback(null, false)` for disallowed origins (omitting `Access-Control-Allow-Origin` cleanly without HTTP 500).
  - `render.yaml` `CORS_ORIGIN` includes comma-separated exact origins:
    `https://medinexa-medicalweb.vercel.app,https://medinexa-duplicate.vercel.app,https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app,https://medi-nexa-web-nu.vercel.app,https://medinexa.com,https://app.medinexa.in`

## 2. Live Production Preflight & Endpoint Verification

Verified directly against `https://medinexa-duplicate-api.onrender.com`:

| Request | Origin | Result |
|---|---|---|
| `OPTIONS /api/v1/bed-availability/live` | `https://medinexa-medicalweb.vercel.app` | **HTTP 204**, `access-control-allow-origin: https://medinexa-medicalweb.vercel.app`, `access-control-allow-credentials: true`, `Authorization` & `Content-Type` allowed |
| `OPTIONS /api/v1/bed-availability/live` | `https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app` | **HTTP 204**, `access-control-allow-origin: https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app`, `access-control-allow-credentials: true` |
| `OPTIONS /api/v1/bed-availability/live` | `https://evil-phishing.vercel.app` | **HTTP 404**, **no** `access-control-allow-origin` header (blocked cleanly, no HTTP 500) |
| `OPTIONS /api/v1/patient-portal/profile` | `https://medinexa-medicalweb.vercel.app` | **HTTP 204**, `access-control-allow-origin: https://medinexa-medicalweb.vercel.app` |
| `GET /api/v1/health` | `https://medinexa-medicalweb.vercel.app` | **HTTP 200** `{"status":"ok","service":"MediNexa Enterprise API Gateway","version":"1.0.0","database":"ok"}` |
| `GET /api/v1/bed-availability/live` | `https://medinexa-medicalweb.vercel.app` | **HTTP 200** `{"hospitalName":"MediNexa Network Hospitals","totalBeds":0,"occupiedBeds":0,"availableBeds":0,"reservedBeds":0,"cleaningBeds":0,"maintenanceBeds":0,"outOfServiceBeds":0,"inventoryRegistered":false,"hasActiveHospitals":false,"status":"UNREGISTERED","availabilityStatus":"BED_INVENTORY_NOT_REGISTERED"}` |
| `GET /api/v1/auth/me` (unauth) | `https://medinexa-medicalweb.vercel.app` | **HTTP 401** (`Authentication required for tenant-protected resource.`) |
| `GET /api/v1/patient-portal/profile` (unauth) | `https://medinexa-medicalweb.vercel.app` | **HTTP 401** (`Authentication required for tenant-protected resource.`) |

## 3. Frontend Authentication & Token Verification

- `apps/web/lib/api-config.ts`: `getApiBaseUrl()` requires `NEXT_PUBLIC_API_URL` in production browsers and `fetchWithTimeout()` uses a 45s timeout with same-origin `/api/v1` proxy fallback on network error.
- `apps/web/lib/auth-session.ts`: Reads `medinexa_token`, constructs `Authorization: Bearer ${token}`, and provides `refreshUser()` and `logoutUser()` clearing `medinexa_token` cookie/localStorage.
- `apps/web/lib/bed-availability.ts`: `getOptionalValidJwt()` skips `demo_*` / expired JWTs and `fetchLiveBedAvailability()` retries without `Authorization` if a stale token causes `401`/`403` on the public live-bed endpoint, while protected routes (`/auth/me`, `/patient-portal/profile`) continue enforcing JWT authentication.
- Users holding stale/expired tokens from before deployment should log out and log back in to receive a fresh JWT.

## 4. Local Build & Test Verification

| Check | Command | Result |
|---|---|---|
| Backend Typecheck | `npm run typecheck --workspace=@medinexa/api` | **Exit 0** |
| Backend Production Build | `npm run build --workspace=@medinexa/api` | **Exit 0** |
| API Regression & CORS Tests | `npm test --workspace=@medinexa/api` | **404 tests, 129 suites, 404 passed, 0 failed** |
| Frontend Typecheck | `npx tsc --noEmit -p apps/web/tsconfig.json` | **Exit 0** |
| Frontend Production Build | `npm run build --workspace=@medinexa/web` | **Exit 0** |

## 5. Remaining Database Inventory Requirements

Production currently has `0` active MediNexa hospitals and `0` registered physical beds (`status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`). Once authorized Super Admin and Hospital Admin accounts onboard verified real facilities, wards, rooms, and physical beds, all portals will display live inventory counts automatically.

