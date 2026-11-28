# MediNexa — Live Bed Status Transition & Guard Report

**Generated:** 2026-11-28

---

## 1. Allowed Bed Status Transitions

| From Status | To Status | Trigger / Endpoint | Guard Conditions |
|---|---|---|---|
| `(New)` | `AVAILABLE` | `POST /api/v1/beds` | Valid room/ward, unique `(roomId, bedNumber)`, `BED_REGISTER` permission |
| `AVAILABLE` | `RESERVED` | `POST /api/v1/beds/:id/reserve` | Valid patient, `AVAILABLE` atomic `updateMany`, `BED_RESERVE` permission |
| `RESERVED` | `AVAILABLE` | `POST /api/v1/beds/:id/cancel-reservation` | Active reservation cancelled or expired |
| `AVAILABLE` / `RESERVED` | `OCCUPIED` | `POST /api/v1/admissions` / `POST /api/v1/beds/:id/assign` | Transactional `Admission` + `BedAssignment`, reservation ownership verified |
| `OCCUPIED` | `CLEANING` | `POST /api/v1/admissions/:id/discharge` / `POST /api/v1/beds/:id/transfer` / `POST /api/v1/beds/:id/release` | Active assignment released; discharge always enters `CLEANING` |
| `CLEANING` | `AVAILABLE` | `POST /api/v1/beds/:id/clean` | Bed in `CLEANING`, **zero** active `BedAssignment`, **zero** active `BedReservation` |
| `AVAILABLE` / `CLEANING` | `MAINTENANCE` / `OUT_OF_SERVICE` | `POST /api/v1/beds/:id/maintenance` | No active patient assignment |
| `MAINTENANCE` / `OUT_OF_SERVICE` | `AVAILABLE` | `POST /api/v1/beds/:id/maintenance/complete` | `BED_MAINTENANCE_RESTORE` permission (`HOSPITAL_ADMIN` / `MAINTENANCE` / authorized `MANAGER`) |

## 2. Blocked / Forbidden Transitions

- `OCCUPIED → AVAILABLE` via `PATCH /api/v1/beds/:id/status` (`updateBedStatusDirect`): **Blocked** (`BadRequestException`: must complete discharge and cleaning first).
- `OCCUPIED → MAINTENANCE` / `OUT_OF_SERVICE`: **Blocked** while an active patient assignment exists.
- `DISCHARGED → AVAILABLE` skipping `CLEANING`: **Blocked** in `AdmissionService.dischargeAdmission`.
- Numeric capacity override via `PATCH /api/v1/bed-availability/:facilityId`: **Blocked** (`updateBedStatus` recalculates from physical `Bed` records via `syncFacilityBedCounts`).

## 3. UI & API Status States

1. `hasActiveHospitals === false`: `"No active MediNexa network hospitals registered yet."`
2. `hasActiveHospitals === true && inventoryRegistered === false`: `"Hospital bed inventory has not been registered yet."`
3. `inventoryRegistered === true && availableBeds === 0`: `"0 Available"`
4. `inventoryRegistered === true && availableBeds > 0`: Verified physical counts
5. API/DB failure: `"Live bed data unavailable"` + Retry action (never converts failure into zero).

