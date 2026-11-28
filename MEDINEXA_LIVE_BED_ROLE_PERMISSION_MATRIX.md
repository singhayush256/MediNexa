# MediNexa — Live Bed Availability Role & Permission Matrix

**Generated:** 2026-11-28  
**Enforcement Layer:** Backend (`apps/api/src/bed/bed.controller.ts`, `apps/api/src/bed/bed.service.ts` `assertBedPermission`, `apps/api/src/common/guards/hospital-tenant.guard.ts`)

---

| Role | View Network Aggregate | Register / Edit Physical Beds | Reserve / Cancel Reservation | Assign Bed (Admission) | Transfer Bed | Release Bed (Discharge) | Clean Bed (`CLEANING -> AVAILABLE`) | Report Maintenance | Restore Maintenance | Direct `OCCUPIED -> AVAILABLE` Bypass |
|---|---|---|---|---|---|---|---|---|---|---|
| **SUPER_ADMIN / MEDINEXA_ADMIN** | ✅ Network-wide | ❌ Forbidden (Facility-owned) | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden |
| **HOSPITAL_ADMIN** | ✅ Own + Network | ✅ Own facility only | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ❌ Forbidden (`BadRequestException`) |
| **MANAGER / WARD_MANAGER** | ✅ Own + Network | ⚙️ Requires `BED_REGISTER` / `BED_EDIT` in `ManagerPermission` | ⚙️ Requires `BED_RESERVE` | ⚙️ Requires `BED_ASSIGN` | ⚙️ Requires `BED_TRANSFER` | ⚙️ Requires `BED_RELEASE` | ⚙️ Requires `BED_CLEAN` | ⚙️ Requires `BED_MAINTENANCE` | ⚙️ Requires `BED_MAINTENANCE_RESTORE` | ❌ Forbidden |
| **DOCTOR** | ✅ Network + Authorized Facility | ❌ Forbidden | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden |
| **RECEPTIONIST** | ✅ Network + Authorized Facility | ❌ Forbidden | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden |
| **NURSE** | ✅ Network + Authorized Facility | ❌ Forbidden | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Own facility | ✅ Report damaged | ❌ Forbidden (Admin/Maint/Mgr only) | ❌ Forbidden |
| **HOUSEKEEPING / CLEANING_STAFF** | ✅ Network + Authorized Facility | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ✅ Own facility (requires `CLEANING` + no active assignment/reservation) | ✅ Report damaged | ❌ Forbidden | ❌ Forbidden |
| **PATIENT** | ✅ Read-only (no PHI) | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden |
| **DEMO USER (`isDemo: true`)** | ✅ Read-only (no PHI) | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden |

### Key Security Rules Enforced
1. **Demo Account Read-Only Guard:** Any request with `requestingUser.isDemo === true` is rejected with `ForbiddenException` across all bed write operations.
2. **Manager Revocation:** `ManagerPermission` (`granted: true, revokedAt: null`) is checked on the backend at execution time; revoking a permission stops access immediately.
3. **Cross-Hospital Isolation:** `WardService.validateFacilityAccess` blocks any non-Super-Admin from accessing or mutating another hospital's wards or beds.
4. **No Numeric Capacity Fabrication:** `BedService.updateBedStatus` (`PATCH /api/v1/bed-availability/:facilityId`) ignores arbitrary numeric totals and recalculates counts exclusively from physical `Bed` records via `syncFacilityBedCounts`.

