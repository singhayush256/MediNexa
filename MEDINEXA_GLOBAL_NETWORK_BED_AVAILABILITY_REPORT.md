# MediNexa — Global Network Live Bed Availability Report

**Generated:** 2026-11-28  
**Scope:** Shared MediNexa Network Live Bed Availability across all accounts (New, Existing, Demo) and all authorized portals (Patient, Doctor, Receptionist, Nurse, Hospital Admin, Super Admin).

---

## 1. Shared Authoritative Backend Data Source

- **Endpoint:** `GET /api/v1/bed-availability/live` (optional query params: `facilityId`, `search`)
- **Controller:** `apps/api/src/bed/bed-availability.controller.ts`
- **Service:** `BedService.getLiveBedAvailability(facilityId?: string, search?: string)` in `apps/api/src/bed/bed.service.ts`
- **Guard:** `HospitalTenantGuard` (`apps/api/src/common/guards/hospital-tenant.guard.ts`) explicitly allows public read access (`GET`/`HEAD`/`OPTIONS`) on `/api/v1/bed-availability` without rejecting callers who send stale, expired, or client-only `demo_*` `Authorization` headers.
- **Database Aggregation:** Derived exclusively from active MediNexa `Facility` (`status: 'ACTIVE'`), `HospitalBedStatus`, and physical `Bed` records (`isActive: true`) grouped by `BedStatus` (`AVAILABLE`, `RESERVED`, `OCCUPIED`, `CLEANING`, `MAINTENANCE`).
- **Zero User/Account Coupling:** `getLiveBedAvailability` does **not** filter by `patientId`, user registration date (`createdAt`), medical/admission history, appointment history, demo flag, or personal `facilityId`.

## 2. Account-Specific Filters & Fallbacks Removed or Corrected

- **Inactive Facility Filtering (`apps/api/src/bed/bed.service.ts`):** Network aggregation now filters `hospitalBedStatus` and `bed.groupBy` records to active MediNexa facilities (`status === 'ACTIVE'`) only, excluding suspended/inactive facilities and external LocationIQ hospitals.
- **Maintenance Bed Tracking (`apps/api/src/bed/bed.service.ts`):** Added `maintenanceBeds` (`BedStatus.MAINTENANCE`) to both single-facility and network-wide aggregates and per-facility breakdown cards while keeping maintenance beds excluded from `availableBeds`.
- **Hospital Admin Hardcoded Fallback Removal (`apps/web/app/dashboard/admin/page.tsx`):** Removed hardcoded initial `availableBeds: 22` / `occupiedBeds: 28` and `|| prev.availableBeds` fallback; now reads from `fetchLiveBedAvailability` and `subscribeNetworkBedAvailability`.
- **Previously Removed Fake Data (Preserved):** `DEMO_BEDS` and `fac-kp2-01` remain absent from `/dashboard/hospital/beds`; external LocationIQ hospitals continue to display `"Live bed availability not connected"`.

## 3. Role-Based Visibility & Frontend Portal Integration

All portals now consume one shared contract via `apps/web/lib/bed-availability.ts` (`fetchLiveBedAvailability`, `isUnregisteredBedInventory`, `subscribeNetworkBedAvailability`) and `apps/web/components/dashboard/NetworkBedAvailabilityWidget.tsx`:

| Portal / Consumer | File | Visibility & Behavior |
|---|---|---|
| **Patient Dashboard** | `apps/web/app/portal/page.tsx` | Network total, available, occupied, reserved, cleaning beds + States A/B/C/D |
| **Patient Live Beds** | `apps/web/app/portal/live-beds/page.tsx` | Full network & facility telemetry + search/filter + States A/B/C/D |
| **Doctor Portal** | `apps/web/app/dashboard/clinical/page.tsx` | Shared `<NetworkBedAvailabilityWidget />` with live WS/polling sync |
| **Receptionist Portal** | `apps/web/app/dashboard/reception/page.tsx` | Shared `<NetworkBedAvailabilityWidget />` for front-desk intake & allocation |
| **Nurse Portal** | `apps/web/app/dashboard/nursing/page.tsx` | Shared `<NetworkBedAvailabilityWidget />` synced across stations |
| **Hospital Admin Portal** | `apps/web/app/dashboard/admin/page.tsx` | Facility-scoped/network `<NetworkBedAvailabilityWidget />` + real KPIs (no 22/28 fallback) |
| **Super Admin Portal** | `apps/web/app/dashboard/super-admin/page.tsx` | Shared `<NetworkBedAvailabilityWidget showFacilityBreakdown={true} />` showing hospital-wise inventory & registration status |

No PHI (patient names, IDs, diagnoses, admission notes) is included in network aggregate responses or broadcasts.

## 4. Demo Account Behavior

- Client-only `demo_*` tokens are stripped by `getOptionalValidJwt()` in `apps/web/lib/bed-availability.ts` so `GET /api/v1/bed-availability/live` is called cleanly against the authoritative backend.
- Demo accounts receive the exact same genuine network availability (or honest `UNREGISTERED` state) as newly registered and existing users. No hardcoded `DEMO_BEDS` or fictional `fac-kp2-01` inventory is substituted.

## 5. Production Inventory State & Remaining Onboarding Requirements

Live check against `https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live` on 2026-11-28 returned:

```json
{
  "hospitalName": "MediNexa Network Hospitals",
  "totalBeds": 0,
  "availableBeds": 0,
  "occupiedBeds": 0,
  "inventoryRegistered": false,
  "status": "UNREGISTERED",
  "availabilityStatus": "BED_INVENTORY_NOT_REGISTERED"
}
```

Every eligible user (new, existing, demo, staff) therefore sees the honest unregistered state (`"Hospital bed inventory has not been registered yet."`) rather than fictional counts.

**Onboarding steps to surface real production bed availability:**
1. **Super Admin** (`/dashboard/super-admin`): Create/activate the real MediNexa hospital `Facility` (`status: 'ACTIVE'`) and provision its `HOSPITAL_ADMIN` account.
2. **Hospital Admin** (`/dashboard/hospital/wards`, `/dashboard/hospital/rooms`, `/dashboard/hospital/beds`): Register genuine departments, wards, rooms, and physical beds.
3. Once registered, `BedService.syncFacilityBedCounts` automatically updates `HospitalBedStatus` and broadcasts `network.bed.availability.updated` to all connected portals.

