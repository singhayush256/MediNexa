# MEDINEXA — LIVE BED AVAILABILITY PRODUCTION ROOT-CAUSE DIAGNOSTIC

**Date:** 2026-11-28  
**Scope:** Read-only production diagnostic (`https://medinexa-medicalweb.vercel.app` & `https://medinexa-duplicate-api.onrender.com/api/v1`). No source code, database records, environment variables, or deployments were modified.

---

## Executive Summary

There are **two distinct root causes** explaining why real hospital bed inventory is not appearing and why `/portal/live-beds` and `/portal` behave inconsistently:

1. **Primary Data Root Cause (Empty Production Hospital/Bed Inventory):**  
   The production backend (`https://medinexa-duplicate-api.onrender.com/api/v1`) is reachable, healthy (`"database": "ok"`), and properly wired to `https://medinexa-medicalweb.vercel.app`. However, the production PostgreSQL database currently contains **0 active `Facility` records and 0 `HospitalBedStatus` / physical `Bed` records** (`networkCount: 0`). As a result, `GET /api/v1/bed-availability/live` returns `HTTP 200 OK` with `totalBeds: 0`, `inventoryRegistered: false`, `status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`, and `facilities: []`.
2. **Frontend Error-State & Rendering Root Cause:**  
   - **`/portal/live-beds` (`apps/web/app/portal/live-beds/page.tsx`):** Uses raw `fetch()` without `fetchWithTimeout` or same-origin `/api/v1` proxy fallback. Whenever a request fails, times out (e.g., during Render cold start or redeploy), or returns non-2xx, it sets `fetchError = 'Live bed data unavailable'` while leaving `data = null`, **and still renders the KPI summary cards below** with `data?.availableBeds ?? 0` / `data?.totalBeds ?? 0` (`0 of 0` directly beneath `"Not substituting zero"`).
   - **Patient Dashboard (`/portal`, `apps/web/app/portal/page.tsx`):** Uses `fetchWithTimeout` (which includes same-origin `/api/v1` fallback), receives the `HTTP 200` `UNREGISTERED` payload (`0 / 0 / 0`), and **ignores** `inventoryRegistered === false`, `status === 'UNREGISTERED'`, and `fetchError`. It also initializes state with hardcoded fallback numbers (`100 / 24 / 76`) and renders `"Limited Capacity Available"` when `indicator === 'yellow'`.

---

## 1. Exact Failing / Tested API Endpoint

- **Endpoint:** `GET https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live`
- **Same-Origin Vercel Proxy:** `GET https://medinexa-medicalweb.vercel.app/api/v1/bed-availability/live`
- **Related Production Probes:**
  - `GET https://medinexa-duplicate-api.onrender.com/api/v1/health`
  - `GET https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/nearby?latitude=28.6139&longitude=77.2090&radius=25`
  - `GET https://medinexa-duplicate-api.onrender.com/api/v1/public/nearby-hospitals?latitude=28.6139&longitude=77.2090&radiusKm=60`
  - `GET https://medinexa-duplicate-api.onrender.com/api/v1/public/doctors`

---

## 2. Exact HTTP Response Status & Headers

- **Direct Render Backend (`GET /api/v1/bed-availability/live` with `Origin: https://medinexa-medicalweb.vercel.app`):**
  - **Status:** `HTTP/1.1 200 OK`
  - **Content-Type:** `application/json; charset=utf-8`
  - **CORS Headers:** `access-control-allow-origin: https://medinexa-medicalweb.vercel.app`, `access-control-allow-credentials: true`
  - **Cache-Control:** `no-store, no-cache, must-revalidate, private`
  - **Origin Server:** `x-render-origin-server: Render` (`x-response-time: 7.11ms` when warm)
- **Vercel Proxy (`GET https://medinexa-medicalweb.vercel.app/api/v1/bed-availability/live`):**
  - **Status:** `HTTP/1.1 200 OK` (`X-Render-Origin-Server: Render`, `Server: Vercel`)
- **Health Check (`GET /api/v1/health`):**
  - **Status:** `HTTP/1.1 200 OK` -> `{"status":"ok","service":"MediNexa Enterprise API Gateway","version":"1.0.0","database":"ok"}`

---

## 3. Sanitized Response Example

Actual response returned by `https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live`:

```json
{
  "hospitalName": "MediNexa Network Hospitals",
  "totalBeds": 0,
  "occupiedBeds": 0,
  "availableBeds": 0,
  "reservedBeds": 0,
  "cleaningBeds": 0,
  "occupancyRate": 0,
  "inventoryRegistered": false,
  "status": "UNREGISTERED",
  "availabilityStatus": "BED_INVENTORY_NOT_REGISTERED",
  "indicator": "yellow",
  "lastUpdated": "2026-11-27T18:52:29.670Z",
  "icu": { "total": 0, "available": 0, "occupied": 0 },
  "general": { "total": 0, "available": 0, "occupied": 0 },
  "emergency": { "total": 0, "available": 0, "occupied": 0 },
  "departments": [],
  "facilities": []
}
```

---

## 4. Backend Exception Analysis

- **No backend exception or HTTP 5xx/4xx error occurred** when the Render service is warm.
- `BedAvailabilityController.getLiveBedAvailability` (`apps/api/src/bed/bed-availability.controller.ts:27-32`) invokes `BedService.getLiveBedAvailability` (`apps/api/src/bed/bed.service.ts:1190-1327`), which executes cleanly and hits the `if (allStatuses.length === 0)` branch (`apps/api/src/bed/bed.service.ts:1307-1327`).
- Note: During Render cold starts or active redeploys (such as immediately after a push), requests can time out or return transient 502/503 responses.

---

## 5. Production Database Inventory Status

- Live production endpoint responses confirm the database connected to `medinexa-duplicate-api.onrender.com` is healthy (`"database": "ok"`) but contains **no active hospital or bed inventory**:
  - `GET /api/v1/bed-availability/live` -> `facilities: []`, `totalBeds: 0`, `status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`.
  - `GET /api/v1/bed-availability/nearby?latitude=28.6139&longitude=77.2090&radius=25` -> `[]`.
  - `GET /api/v1/public/nearby-hospitals?latitude=28.6139&longitude=77.2090&radiusKm=60` -> `"networkCount": 0`, `"externalCount": 99` (LocationIQ external facilities only).
  - `GET /api/v1/public/doctors` -> `[]`.
- Because `BedService.getLiveBedAvailability` (`apps/api/src/bed/bed.service.ts:1273-1289`) automatically creates `HospitalBedStatus` rows for any `Facility` with `status: 'ACTIVE'`, receiving `allStatuses.length === 0` proves there are **0 `Facility` records with `status: 'ACTIVE'` and 0 `HospitalBedStatus` records** in the production database.
- *(Note: Direct Prisma connection from this local sandbox to the Neon host in `apps/api/.env` was blocked at the network level, so all production DB findings above are verified from the live Render API responses.)*

---

## 6. Tenant Filtering & Query Analysis

- **Tenant filtering is NOT excluding records:**
  - `BedAvailabilityController.getLiveBedAvailability` (`@Get('live')`) has no `@UseGuards(JwtAuthGuard)` or `HospitalTenantGuard` — it is a public network-wide read endpoint.
  - `BedService.getLiveBedAvailability` queries `this.prisma.facility.findMany({ where: { status: 'ACTIVE' } })` and `this.prisma.hospitalBedStatus.findMany({ include: { facility: true } })` without tenant scoping.
- Only `Facility` records with `status !== 'ACTIVE'` (e.g. pending/inactive/suspended) would be skipped by `allFacilities`, and `hospitalBedStatus.findMany()` has no `where` filter at all.

---

## 7. API Response Parsing & Schema Comparison

The backend response schema matches the TypeScript interfaces in both frontend components, **but both frontend components mishandle error and unregistered states**:

| Aspect | `/portal/live-beds` (`apps/web/app/portal/live-beds/page.tsx`) | Patient Dashboard (`apps/web/app/portal/page.tsx`) |
| --- | --- | --- |
| **Endpoint** | `${apiUrl}/bed-availability/live` | `${apiUrl}/bed-availability/live` |
| **Fetch Helper** | Raw `fetch()` (no timeout, no `/api/v1` proxy fallback) | `fetchWithTimeout(..., {}, 15000)` (15s timeout + `/api/v1` fallback) |
| **Initial State** | `data = null`, `loading = true` | Hardcoded fake object (`100` total, `24` occupied, `76` available) |
| **On Fetch Failure** | Sets `fetchError = 'Live bed data unavailable'` (`data` stays `null`), **still renders KPI cards below showing `0 of 0`** (`data?.availableBeds ?? 0`) | Silently `console.warn`s; leaves stale/initial state (`100/24/76`) with **no error banner** |
| **On `UNREGISTERED` (`totalBeds: 0, facilities: []`)** | Shows `"Bed inventory not registered"` banner, **still renders `0 of 0` below** | Overwrites state with `0 / 0 / 0` and `"Limited Capacity Available"` (`indicator === 'yellow'`), **no unregistered notice** |

---

## 8. Why the Live Beds Page Displays `"Live bed data unavailable"` + `"0 of 0"`

1. `apps/web/app/portal/live-beds/page.tsx:113-126` calls raw `fetch(\`${apiUrl}/bed-availability/live\`)`. If the Render backend is cold-starting, redeploying, or encounters a transient browser network/CORS abort, `catch` (or `!res.ok`) sets `fetchError = 'Live bed data unavailable'` while `data` remains `null`.
2. Line 378 renders the amber banner (`Live bed data unavailable` / `Unable to verify real-time hospital bed inventory from the backend. Not substituting zero.`).
3. However, lines 695-725 (`VIEW MODE 2: ALL HOSPITALS OVERVIEW`) are **not** guarded by `{data && ...}` (nor `!fetchError`). Consequently, lines 713 and 716 evaluate `data?.availableBeds ?? 0` and `data?.totalBeds ?? 0`, displaying **`0 of 0 total`** right beneath the `"Not substituting zero"` message.

---

## 9. Why the Patient Dashboard Displays Zero (`0 / 0 / 0`)

1. `apps/web/app/portal/page.tsx:314` calls `fetchWithTimeout(\`${apiUrl}/bed-availability/live\`, {}, 15000)`.
2. When the backend is warm, this request **succeeds (`HTTP 200`)** and returns the production database's empty state: `totalBeds: 0, occupiedBeds: 0, availableBeds: 0, inventoryRegistered: false, status: 'UNREGISTERED', indicator: 'yellow'`.
3. `setBedData(json)` replaces the initial `100/24/76` state with `0 / 0 / 0`. Because `portal/page.tsx` does not check `inventoryRegistered === false` or `status === 'UNREGISTERED'`, lines 809, 820, and 844 render `Total Beds: 0`, `Occupied Beds: 0`, `Available Beds: 0`.

---

## 10. Whether Automatic Synchronization Is Genuinely Succeeding

- **Patient Dashboard (`/portal`):** Yes, when Render is warm, the 30-second countdown triggers `fetchLiveBedStats()`, which receives `HTTP 200 OK` (`0/0/0`) from the backend. During a Render cold start (>15s), `fetchWithTimeout(..., 15000)` aborts and silently retains the previous state.
- **Live Beds Page (`/portal/live-beds`):** Uses raw `fetch()` without `fetchWithTimeout` or same-origin fallback, so any cold-start/transient failure sets `fetchError` until a manual retry or subsequent 15s/socket cycle succeeds.

---

## 11. Deployed Frontend vs. Backend Alignment

- **Verified Alignment:**
  - Deployed frontend (`https://medinexa-medicalweb.vercel.app`) has `NEXT_PUBLIC_API_URL="https://medinexa-duplicate-api.onrender.com/api/v1"` compiled into its production JS bundle (`/_next/static/chunks/3558-3c697ecb07a3dea4.js`).
  - Vercel `/api/v1/*` rewrites also proxy cleanly to `https://medinexa-duplicate-api.onrender.com/api/v1/*`.
  - Render `CORS_ORIGIN` allows `https://medinexa-medicalweb.vercel.app`.
- **Deployed Code State:**
  - Both Vercel and Render are serving the updated `UNREGISTERED` / `BED_INVENTORY_NOT_REGISTERED` backend and `"Not substituting zero"` frontend code (note commit `1ade91f` was pushed to `origin/main` at `2026-11-28T00:14:29+05:30`).

---

## 12. Exact Files Responsible

1. **`apps/web/app/portal/live-beds/page.tsx`** — Raw `fetch` without `fetchWithTimeout`/fallback; renders `0 of 0` KPI cards even when `fetchError` is active and `data` is `null` or `status === 'UNREGISTERED'`.
2. **`apps/web/app/portal/page.tsx`** — Hardcoded initial `bedData` (`100/24/76`), silent error swallowing on `fetchLiveBedStats` failure, 15s timeout (too short for Render cold starts), and no UI handling for `inventoryRegistered === false` / `status === 'UNREGISTERED'`.
3. **Production PostgreSQL Database (Render `DATABASE_URL`)** — Contains 0 active `Facility` records and 0 physical `Ward`/`Bed` records.

---

## 13. Smallest Safe Correction Required

1. **Data:** Register at least one real `Facility` (status `ACTIVE`) with `Ward` and physical `Bed` records via the Hospital Admin / Bed Management workflow (or run the authorized production seed if intended for demo facilities) so `BedService.syncFacilityBedCounts` populates real `HospitalBedStatus` rows.
2. **Frontend (`/portal/live-beds`):**
   - Replace raw `fetch` with `fetchWithTimeout(..., {}, 45000)` (enabling Render cold-start tolerance + same-origin `/api/v1` proxy fallback).
   - Gate the KPI cards and overview section on `Boolean(data) && !fetchError && data.status !== 'UNREGISTERED'` so `0 of 0` is **never** rendered when data is unavailable or unregistered.
3. **Frontend (`/portal`):**
   - Initialize `bedData` as `null` (no hardcoded `100/24/76`), track `bedError` state, use `45000ms` timeout, and render consistent `Live bed data unavailable` or `Bed inventory not registered` states matching `/portal/live-beds`.

---

## 14. Step-by-Step Fix Plan

1. **Verify/Populate Production Hospital & Bed Inventory:** Confirm which PostgreSQL database Render's `DATABASE_URL` points to, and register real `Facility` -> `Ward` -> `Bed` records via the authenticated Hospital Admin / Bed Management UI (or authorized seed).
2. **Verify Backend Output:** Confirm `GET https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live` returns `facilities.length > 0` and real `totalBeds` / `availableBeds` / `occupiedBeds`.
3. **Harden `/portal/live-beds` (`apps/web/app/portal/live-beds/page.tsx`):** Switch to `fetchWithTimeout(..., 45000)` and hide KPI `0 of 0` cards whenever `fetchError || !data || data.status === 'UNREGISTERED'`.
4. **Align Patient Dashboard (`/portal`, `apps/web/app/portal/page.tsx`):** Remove hardcoded `100/24/76` initial state, add `bedError` state, use `45000ms` timeout, and display `Bed inventory not registered` / `Live bed data unavailable` consistently.
5. **Verify & Deploy:** Run `npm run typecheck --workspace=@medinexa/web && npm run build --workspace=@medinexa/web`, test locally against the backend, and deploy only after explicit approval.

