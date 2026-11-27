# MEDINEXA — LIVE BED POST-DEPLOYMENT DIAGNOSTIC

**Date:** 2026-11-28  
**Audited Commit Before Repair:** `4b2adde`  
**Frontend URL:** `https://medinexa-medicalweb.vercel.app`  
**Backend URL:** `https://medinexa-duplicate-api.onrender.com`

---

## 1. Deployed Version Verification

### Vercel (`https://medinexa-medicalweb.vercel.app`)
- **Production Domain Verified:** `https://medinexa-medicalweb.vercel.app`
- **Active Bundles Verified Live:**
  - `/portal/live-beds` serves chunk `/_next/static/chunks/app/portal/live-beds/page-0a25e855e89734cb.js` (contains `"Hospital bed inventory has not been registered yet"` from `4b2adde`).
  - `/portal` serves chunk `/_next/static/chunks/app/portal/page-0c5bbae42b56931b.js` (contains `"Hospital bed inventory has not been registered yet"` from `4b2adde`).
  - Shared config chunk `/_next/static/chunks/3558-3c697ecb07a3dea4.js` compiles `NEXT_PUBLIC_API_URL = "https://medinexa-duplicate-api.onrender.com/api/v1"`.

### Render (`https://medinexa-duplicate-api.onrender.com`)
- **Health Endpoint (`GET /api/v1/health`):** `HTTP/1.1 200 OK` -> `{"status":"ok","service":"MediNexa Enterprise API Gateway","version":"1.0.0","database":"ok"}` (`x-render-origin-server: Render`).
- **CORS Verification (`Origin: https://medinexa-medicalweb.vercel.app`):** Both `OPTIONS` preflight (`204 No Content`) and `GET` (`200 OK`) return `access-control-allow-origin: https://medinexa-medicalweb.vercel.app` and `access-control-allow-credentials: true`.

---

## 2. Exact Live Bed API Request Capture & Failure Classification

- **Endpoint:** `GET https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live`
- **Controller Decorator:** `@Controller('bed-availability')` -> `@Get('live')` (`apps/api/src/bed/bed-availability.controller.ts:17-32`) — intentionally public read endpoint (no `@UseGuards(JwtAuthGuard)`, does not read `req.user`).

### Comparison of Unauthenticated vs. Browser-Session Requests (Live Render Capture)
1. **Unauthenticated `GET /api/v1/bed-availability/live`:**
   - **Status:** `HTTP/1.1 200 OK` (`Content-Type: application/json; charset=utf-8`, ~13ms warm latency)
   - **Response Body:**
     ```json
     {"hospitalName":"MediNexa Network Hospitals","totalBeds":0,"occupiedBeds":0,"availableBeds":0,"reservedBeds":0,"cleaningBeds":0,"occupancyRate":0,"inventoryRegistered":false,"status":"UNREGISTERED","availabilityStatus":"BED_INVENTORY_NOT_REGISTERED","indicator":"yellow","lastUpdated":"2026-11-27T19:19:08.736Z","icu":{"total":0,"available":0,"occupied":0},"general":{"total":0,"available":0,"occupied":0},"emergency":{"total":0,"available":0,"occupied":0},"departments":[],"facilities":[]}
     ```
2. **Browser-Authenticated Session Requests (`Authorization: Bearer <token>`):**
   - `PortalLayout` (`apps/web/app/portal/layout.tsx`) requires `medinexa_token` in `localStorage`/`sessionStorage` to view `/portal` or `/portal/live-beds`.
   - Both `apps/web/app/portal/live-beds/page.tsx` and `apps/web/app/portal/page.tsx` attached `Authorization: Bearer ${token}` on `GET /api/v1/bed-availability/live`.
   - Live reproduction against Render:
     - With `demo_patient_token_...` (`apps/web/lib/demo-patients.ts:589`): **`HTTP/1.1 401 Unauthorized`** -> `{"statusCode":401,"path":"/api/v1/bed-availability/live","error":"Unauthorized","message":"Invalid or expired authentication token."}`
     - With Tier 3 `RoleSwitcherModal` offline token (`*.demo_session_signature`, triggered whenever `/auth/demo-switch` returns `403` in production): **`HTTP/1.1 401 Unauthorized`**
     - With any expired JWT (`>8h` TTL from `JWT_EXPIRES_IN: 8h`): **`HTTP/1.1 401 Unauthorized`**
     - With a staff JWT lacking `facilityId`: **`HTTP/1.1 403 Forbidden`** (in `HospitalTenantGuard.canActivate`)

---

## 3. Root Cause Determination (Case B — HTTP 401 & Case C — HTTP 403 on Public Route)

1. **Backend Root Cause (`apps/api/src/common/guards/hospital-tenant.guard.ts:77-94`):**  
   Global `HospitalTenantGuard.canActivate()` executed `this.resolveAuthenticatedUser(req)` (`jwt.verify()`) **before** checking whether the target route was an unguarded public read endpoint (`isExplicitPublicRoute(context, req)` without `@UseGuards(JwtAuthGuard)`). Because `GET /api/v1/bed-availability/live` is listed in `PUBLIC_ROUTE_PREFIXES`, any stale, expired, or client-demo `Bearer` header triggered `401 Unauthorized` instead of allowing the public read cleanly (and staff tokens without `facilityId` triggered `403 Forbidden`).
2. **Frontend Trigger (`apps/web/app/portal/live-beds/page.tsx` & `apps/web/app/portal/page.tsx`):**  
   Both portal pages unconditionally read `medinexa_token` from `localStorage` and attached it as `Authorization: Bearer ...` when calling the public `GET /bed-availability/live` endpoint, without filtering expired/demo tokens or retrying cleanly without `Authorization` on `401`/`403` for that public endpoint. Consequently, `res.ok` evaluated to `false`, causing both pages to render **`Live bed data unavailable`**.

---

## 4. Current Production Database Inventory (Read-Only Verified)

- `GET /api/v1/health` -> `"database": "ok"`
- `GET /api/v1/bed-availability/live` -> Active hospitals in `bed-availability`: **`0`**, Total registered beds: **`0`**, `inventoryRegistered: false`, `status: "UNREGISTERED"`.
- `GET /api/v1/public/nearby-hospitals?latitude=28.6139&longitude=77.2090&radiusKm=10` -> `networkCount: 0`, `externalCount: 49` (`LIVE_BED_DATA_NOT_CONNECTED`).
- `GET /api/v1/public/doctors` -> **`[]`** (`0` eligible active doctors).
- `GET /api/v1/facilities` (unauthenticated) -> `HTTP 401 Unauthorized` (`HospitalTenantGuard` requires auth on `/facilities`).

Conclusion: Production still requires genuine Super Admin hospital registration (`POST /api/v1/super-admin/hospitals`) followed by Hospital Admin ward/room/physical bed creation (`POST /api/v1/beds`) and active doctor onboarding once the runtime auth/public-route fix is deployed.

