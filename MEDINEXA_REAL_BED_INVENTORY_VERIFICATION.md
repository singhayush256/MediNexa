# MEDINEXA — REAL BED INVENTORY VERIFICATION REPORT

**Date:** 2026-11-28  
**Scope:** End-to-end verification of `Facility -> Department -> Ward -> Room -> Bed -> BedReservation -> BedAssignment -> Admission`, live bed recalculation, LocationIQ external discovery, and production DB read-only status.

---

## 1. Production Database & Endpoint Verification (Read-Only)

Verified directly against deployed backend endpoints (`https://medinexa-duplicate-api.onrender.com/api/v1`):
- `GET /api/v1/health`: `HTTP 200` (`"database": "ok"`)
- **Active Facilities:** `0` (`networkCount: 0` on `GET /api/v1/public/nearby-hospitals`)
- **HospitalBedStatus / Physical Beds:** `0` (`totalBeds: 0`, `occupiedBeds: 0`, `availableBeds: 0`, `reservedBeds: 0`, `cleaningBeds: 0`, `inventoryRegistered: false`, `status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`)
- **External Hospital Discovery (LocationIQ):** Active (`externalCount: 99` returned cleanly around sample Delhi coordinates, explicitly marked `isNetworkHospital: false`, `sourceProvider: "LOCATIONIQ"`, `availabilitySource: "EXTERNAL_NOT_INTEGRATED"`, `availabilityStatus: "LIVE_BED_DATA_NOT_CONNECTED"`).

*(Note: Direct local PostgreSQL/Neon connection from the local development machine timed out at network port 5432, so all production inventory observations above are verified from live production HTTP responses without modifying or exposing credentials or DB rows.)*

---

## 2. Backend Inventory & Lifecycle Fixes Verified

1. **`apps/api/src/bed/bed.service.ts`:**
   - **Single-Facility `getLiveBedAvailability(facilityId)` Alignment:** Updated single-facility query branch to aggregate real physical `Bed` status counts (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `CLEANING`) via `prisma.bed.groupBy`, return `inventoryRegistered: facTotal > 0`, and return `status: 'UNREGISTERED'` + `availabilityStatus: 'BED_INVENTORY_NOT_REGISTERED'` when `facTotal === 0` (matching the network-wide endpoint).
   - **Removed 100-Bed Fallback in `getNearbyHospitals`:** Replaced `fac.bedStatus || { totalBeds: 100, availableBeds: 30, ... }` with `totalBeds: 0, availableBeds: 0, status: 'UNREGISTERED'`, `inventoryRegistered: false`, and `availabilityStatus: 'BED_INVENTORY_NOT_REGISTERED'`.
   - **Preserved Complete Admission/Discharge Lifecycle:** `createBed`, `reserveBed` (expiry cleanup + atomic update), `assignBed` (reservation ownership check), `createAdmission` (atomic guard + compensating rollback), `transferBed`, `dischargeAdmission` (atomic status guard -> `CLEANING`), `finalizeDischarge` (single transaction), and `cleanBed` (`CLEANING -> AVAILABLE`) remain intact and verified.
2. **`apps/api/src/location/locationiq.service.ts`:**
   - Filtered facility beds relation with `where: { isActive: true }` so deactivated beds are excluded.
   - Set `availabilityStatus` to `'BED_INVENTORY_NOT_REGISTERED'` when a network facility has `0` registered beds and `'LIVE_VERIFIED'` only when `totalBeds > 0`.
3. **Tenant Isolation & Uniqueness:**
   - `WardService.validateFacilityAccess` blocks cross-facility bed/ward mutations (`ForbiddenException`).
   - `BedService.createBed` enforces `[roomId, bedNumber]` uniqueness and ward-to-facility ownership integrity before creating a physical bed and calling `syncFacilityBedCounts`.

