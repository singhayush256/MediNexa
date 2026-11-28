# MediNexa — Live Bed Cross-Role Automated Test Report

**Generated:** 2026-11-28  
**New Test Spec:** `apps/api/test/complete-live-bed-workflow.spec.ts`

---

## 1. Roles & Scenarios Verified

Using an isolated in-memory relational Prisma harness (`createRoleWorkflowHarness`):

1. **Demo User (`isDemo: true`):** Verified read-only (`ForbiddenException` on `createBed`).
2. **Patient (`ROLE: PATIENT`):** Verified read-only (`ForbiddenException` on `reserveBed`).
3. **Doctor, Nurse, Receptionist, Super Admin:** Verified blocked from `createBed` (`ForbiddenException`).
4. **Manager (`ROLE: MANAGER`):**
   - Denied `createBed` when `ManagerPermission` is absent.
   - Allowed `createBed` when `BED_REGISTER` is granted (`granted: true, revokedAt: null`).
   - Immediately denied again once `revokedAt` is set.
5. **Cross-Hospital Admin (`FAC_2`):** Denied `createBed` on `FAC_1` (`WardService.validateFacilityAccess`).
6. **Super Admin (`SUPER_ADMIN`):** Denied `assignBed` on an individual patient's bed.
7. **Central Counting Integrity:** `updateBedStatus('FAC_1', { totalBeds: 9999, availableBeds: 8888 })` does not fabricate capacity; `getLiveBedAvailability()` returns actual `totalBeds = 4`, `availableBeds = 3`, `outOfServiceBeds = 1`.
8. **Reservation Lifecycle:** Receptionist reserves `BED_1` (`availableBeds` `3 → 2`, `reservedBeds` `0 → 1`) and cancels reservation.
9. **Admission & Direct Bypass Prevention:** `createAdmission` transitions `BED_1 → OCCUPIED`; `updateBedStatusDirect('BED_1', AVAILABLE)` is rejected (`BadRequestException`).
10. **Transfer:** Nurse transfers `BED_1 → BED_2`; `BED_1` enters `CLEANING`, `BED_2` becomes `OCCUPIED`.
11. **Housekeeping Cleaning Guard:** Housekeeping `cleanBed` is rejected when a conflicting active `BedReservation` exists, and succeeds once cleared.
12. **Discharge Always Enters Cleaning:** Doctor discharges with `targetStatus: AVAILABLE`; backend enforces `BED_2.status === CLEANING`, then Housekeeping `cleanBed` restores `AVAILABLE`.
13. **Maintenance & Restoration:** Nurse reports `BED_1` to `MAINTENANCE`; Nurse is blocked from `completeMaintenance`; `HOSPITAL_ADMIN` restores `BED_1 → AVAILABLE`.
14. **Audit Events:** Verified `auditEvent` records are created on inventory-changing operations.

## 2. Actual Commands & Verified Results

| Check | Command | Result |
|---|---|---|
| API Build | `npm run build --workspace=@medinexa/api` | Exit 0 (`nest build`) |
| Full API Test Suite | `npm test --workspace=@medinexa/api` | **401 tests, 128 suites, 401 passed, 0 failed** |
| Web TypeScript Check | `npx tsc --noEmit -p apps/web/tsconfig.json` | Exit 0 (0 errors) |

## 3. Remaining Limitations

- Production database access from this local machine is network-restricted (`TcpTestSucceeded: False` on port 5432); all tests run against isolated in-memory relational harnesses without touching production records.
- No files were staged, committed, pushed, or deployed in this phase.

