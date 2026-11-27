# MEDINEXA — LIVE BED FINAL FIX REPORT

**Date:** 2026-11-28  
**Deployment Rule Respected:** All changes are local and unstaged (`main` after `4b2adde`). Not committed, pushed, or deployed yet.

---

## 1. Summary of Proven Root Cause & Fixes Applied

### Root Cause
In production (`https://medinexa-medicalweb.vercel.app` serving `4b2adde` -> `https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live`), `GET /api/v1/bed-availability/live` is an unauthenticated public telemetry endpoint, yet:
1. `PortalLayout` (`apps/web/app/portal/layout.tsx`) requires `medinexa_token` to enter `/portal` and `/portal/live-beds`. Both pages attached `Authorization: Bearer <token>` on `GET /bed-availability/live`.
2. Global `HospitalTenantGuard.canActivate()` (`apps/api/src/common/guards/hospital-tenant.guard.ts`) invoked `resolveAuthenticatedUser(req)` (`jwt.verify()`) **before** checking `isExplicitPublicRoute(context, req)`. Whenever the browser held a demo token (`demo_patient_token_...`, `demo_token_...`, `*.demo_session_signature`) or an expired JWT (`8h` TTL), Render returned **`HTTP 401 Unauthorized`** (`"Invalid or expired authentication token."`), causing both pages to show **`Live bed data unavailable`**. Staff tokens lacking `facilityId` triggered **`HTTP 403 Forbidden`**.

### Smallest Safe Repairs Implemented
1. **Backend Guard Fix ([apps/api/src/common/guards/hospital-tenant.guard.ts](file:///c:/Users/Tushar/OneDrive/Desktop/MediNexa-Duplicate/apps/api/src/common/guards/hospital-tenant.guard.ts)):**
   - Moved guard metadata inspection before `resolveAuthenticatedUser(req)`.
   - Explicit public read routes (`isExplicitPublicRoute(context, req) === true` AND `GET`/`HEAD`/`OPTIONS` AND handler/class has **no** `JwtAuthGuard`) now return `true` cleanly without rejecting stale/expired/demo optional `Bearer` headers (`401`) or throwing `403` / rewriting `req.query.facilityId`.
   - All protected routes and mutating methods (`POST`, `PATCH`, `PUT`, `DELETE`, including `PATCH /api/v1/bed-availability/:facilityId` and `GET /api/v1/doctors/me`) remain strictly fail-closed under JWT + `HospitalTenantGuard`.
2. **Shared Frontend Resilient Loader ([apps/web/lib/bed-availability.ts](file:///c:/Users/Tushar/OneDrive/Desktop/MediNexa-Duplicate/apps/web/lib/bed-availability.ts)):**
   - Extracted shared `LiveBedData` types, `isUnregisteredBedInventory()`, and `fetchLiveBedAvailability(apiUrl)` for both pages (removing duplication).
   - Filters out demo tokens (`demo_*`, `*.demo_session_signature`) and expired JWTs (`exp <= now`) before issuing `GET /bed-availability/live`.
   - Automatically retries once cleanly without `Authorization` if `401` or `403` is ever returned on this public telemetry route.
   - Safely unwraps top-level JSON (or `{ data }` / `{ result }` envelope) and throws `"Live bed data unavailable"` on HTTP errors, timeouts (45s), or invalid payloads.
3. **Consistent Consumers:**
   - Updated [apps/web/app/portal/page.tsx](file:///c:/Users/Tushar/OneDrive/Desktop/MediNexa-Duplicate/apps/web/app/portal/page.tsx) and [apps/web/app/portal/live-beds/page.tsx](file:///c:/Users/Tushar/OneDrive/Desktop/MediNexa-Duplicate/apps/web/app/portal/live-beds/page.tsx) to use `fetchLiveBedAvailability` and `isUnregisteredBedInventory`, guaranteeing identical rendering across all 4 states (`UNREGISTERED`, verified `0 Available`, `Live bed data unavailable` + `Retry`, and registered inventory) and added null-safe category guards (`data?.icu?.available ?? 0`, `data?.emergency?.available ?? 0`).

---

## 2. Files Changed

- Modified: `apps/api/src/common/guards/hospital-tenant.guard.ts`
- Created: `apps/web/lib/bed-availability.ts`
- Modified: `apps/web/app/portal/live-beds/page.tsx`
- Modified: `apps/web/app/portal/page.tsx`
- Modified: `apps/api/test/production-bed-restoration.spec.ts`
- Created: `MEDINEXA_LIVE_BED_POST_DEPLOYMENT_DIAGNOSTIC.md`
- Created: `MEDINEXA_LIVE_BED_FINAL_FIX_REPORT.md`

---

## 3. Verification Executed (Local vs. Production)

### Local Build & Automated Tests (Passed After Final Edit)
- **API TypeScript (`npm run typecheck --workspace=@medinexa/api`):** Passed (`0` errors).
- **API Production Build (`npm run build --workspace=@medinexa/api`):** Passed (`0` errors).
- **API Automated Test Suite (`npm test --workspace=@medinexa/api`):** **399/399 passing** across `126` suites (`0` failed, `0` skipped, `0` cancelled), including the new `HospitalTenantGuard` public-read vs protected-mutation regression test in `apps/api/test/production-bed-restoration.spec.ts`.
- **Web TypeScript (`npm run typecheck --workspace=@medinexa/web`):** Passed (`0` errors).
- **Web Production Build (`npm run build --workspace=@medinexa/web`):** Passed (`225/225` static/dynamic pages built cleanly).

### Production Verification Status (Pre-Deploy Runtime)
- **Unauthenticated Render Request:** `GET https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live` returns `HTTP 200 OK` with `inventoryRegistered: false`, `status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`, `totalBeds: 0`, `facilities: []`.
- **Production DB Counts (Read-Only):** `0` active hospitals, `0` registered physical beds, `0` verified public doctors; external LocationIQ hospitals (`49` within `10 km`) return `LIVE_BED_DATA_NOT_CONNECTED`.
- **Expected Post-Deploy Behavior on Patient Dashboard (`/portal`) & Live Beds Page (`/portal/live-beds`):** Once these local fixes are deployed to Vercel and Render, both pages will receive `HTTP 200` cleanly across real, demo, and expired sessions and display **"Hospital bed inventory has not been registered yet."** until real hospitals and beds are onboarded.
- **Required Hospital Onboarding Action:** Super Admin (`admin@medinexa.in`) must register/activate a genuine hospital (`POST /api/v1/super-admin/hospitals`), and that hospital's Admin must register real wards, rooms, and physical beds (`POST /api/v1/wards`, `/rooms`, `/beds`) and active doctors.

