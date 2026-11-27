# MEDINEXA — ADMISSION & DISCHARGE SYNC REPORT

**Date:** 2026-11-28

## 1. Root Causes Identified & Repaired
1. **Unassigned Admission Count Drift (`apps/api/src/admission/admission.service.ts` — `createAdmission` & `dischargeAdmission`):** Removed `adjustFacilityBedCounts(-1, 1)` / `(1, -1)` calls when no physical `Bed` was assigned, preventing patient-only counts from distorting physical bed inventory. Added compensating rollback if `assignBed` fails during admission.
2. **Discharge Skipping `CLEANING` & Duplicate Discharge Race (`AdmissionService.dischargeAdmission`):** Added atomic conditional `updateMany` (`status: { in: [ADMITTED, TRANSFERRED, DISCHARGE_PENDING] }`) inside `$transaction` to block concurrent duplicate discharges, and defaulted released beds to `BedStatus.CLEANING` (unless `targetStatus === BedStatus.AVAILABLE` is explicitly confirmed).
3. **Non-Transactional `finalizeDischarge` (`apps/api/src/discharge/discharge.service.ts`):** Wrapped admission discharge, summary update, `bedAssignment` release, `BedStatus.CLEANING` transition, and `bedStatusHistory` creation in a single `$transaction` with an atomic `status !== DISCHARGED` guard.

## 2. Files Modified
- `apps/api/src/admission/admission.service.ts`
- `apps/api/src/discharge/discharge.service.ts`

