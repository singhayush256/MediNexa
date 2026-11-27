# MEDINEXA — LIVE BED FRONTEND STATE FIX REPORT

**Date:** 2026-11-28  
**Deployment Status:** Fixed and verified in local workspace (`@medinexa/web` typecheck + Next.js build passing across 225/225 routes). Not yet deployed to Vercel.

---

## 1. Summary of Frontend State Fixes

Both the Patient Dashboard (`/portal`, [apps/web/app/portal/page.tsx](apps/web/app/portal/page.tsx)) and the Live Beds Telemetry page (`/portal/live-beds`, [apps/web/app/portal/live-beds/page.tsx](apps/web/app/portal/live-beds/page.tsx)) now implement the exact same four-state contract from `GET /api/v1/bed-availability/live`:

| State | Trigger Condition | UI Behavior |
| --- | --- | --- |
| **State A: UNREGISTERED** | `inventoryRegistered === false \|\| status === 'UNREGISTERED' \|\| availabilityStatus === 'BED_INVENTORY_NOT_REGISTERED'` | Displays **"Hospital bed inventory has not been registered yet."** + **"Network hospitals need to register their actual wards and physical beds before verified bed availability can be displayed."**, plus navigation links to Nearby Hospitals (`/portal/nearby-hospitals`) and Admin Bed Setup (`/dashboard/hospital/beds`). Suppresses all `0` KPI cards (`0 of 0`, `0%`, `Limited Capacity`). |
| **State B: REGISTERED ZERO AVAILABILITY** | `inventoryRegistered !== false && status !== 'UNREGISTERED' && totalBeds > 0 && availableBeds === 0` | Displays genuine `totalBeds`, `occupiedBeds`, `reservedBeds`, `cleaningBeds`, real `occupancyRate%`, and explicitly shows **`0 Available`** (`FULL`). Clearly distinct from `UNREGISTERED`. |
| **State C: API / DB UNAVAILABLE** | HTTP non-2xx, network failure, timeout, null/invalid JSON | Displays **`Live bed data unavailable`** with a **`Retry`** button. Never substitutes `0` KPI cards or stale hardcoded fallbacks (`100`/`250`/`76`). Uses `fetchWithTimeout(..., 45000)` with same-origin `/api/v1` proxy fallback on both pages. |
| **State D: VALID REGISTERED INVENTORY** | `inventoryRegistered !== false && status !== 'UNREGISTERED' && totalBeds > 0 && availableBeds > 0` | Displays genuine `totalBeds`, `availableBeds`, `occupiedBeds`, `reservedBeds`, `cleaningBeds`, occupancy rate, ICU/General/Emergency counts, and per-facility telemetry. |

---

## 2. Secondary Frontend Cleanups

- **Removed Mock Telemetry Override:** Removed `subscribeTelemetry()` overwrite of real backend state on `/portal` and `/portal/live-beds` so browser mock telemetry (`lib/realtime-telemetry.ts`) can never overwrite `null` or `UNREGISTERED` backend responses with `50`/`100` beds. Real-time updates continue via backend WebSockets (`bed.status.changed`, `bed.occupancy.updated`, `bed.transfer.completed`) re-fetching live PostgreSQL-backed telemetry.
- **Removed Fake Unit Defaults (`/portal/live-beds`):** Replaced `selectedHospital.icuBeds || 20`, `generalBeds || 60`, and `emergencyBeds || 20` with `?? 0` so 0-unit departments never display phantom `20` or `60` beds.
- **Removed Fake Admin Fallbacks (`apps/web/app/dashboard/hospital/beds/page.tsx`):** Removed `DEMO_BEDS` and `fac-kp2-01`, attached JWT `Authorization` headers to fetch calls, and added explicit error/empty states.
- **Consistent Unregistered Display (`apps/web/components/hospital-finder/HospitalFinderView.tsx`):** Network facilities with `0` registered beds now show `"Hospital bed inventory has not been registered yet — No wards or physical beds added."` while external LocationIQ hospitals show `"Live bed availability not connected — Contact hospital directly to verify bed availability."`

