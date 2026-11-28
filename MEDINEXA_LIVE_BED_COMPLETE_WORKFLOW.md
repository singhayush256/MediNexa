# MediNexa — Live Bed Availability Complete Workflow

**Generated:** 2026-11-28

---

## 1. Central Source of Truth & API Endpoints

- **Shared Read Contract:** `GET /api/v1/bed-availability/live` (`BedAvailabilityController.getLiveBedAvailability` → `BedService.getLiveBedAvailability`)
- **Database Hierarchy:** `Organization → Facility (status: ACTIVE) → Department → Ward → Room → Bed (isActive: true) → BedAssignment / BedReservation → Admission`
- **Central Counts Computed:** `totalBeds`, `availableBeds`, `occupiedBeds`, `reservedBeds`, `cleaningBeds`, `maintenanceBeds`, `outOfServiceBeds` (each physical bed counted at most once; `occupiedBeds` is counted directly from `BedStatus.OCCUPIED`, never `totalBeds - availableBeds`).
- **External Hospitals:** LocationIQ hospitals are never included in MediNexa's registered network bed totals.

## 2. Operational Workflows

1. **Physical Bed Registration (`POST /api/v1/beds`):**
   - Restricted to `HOSPITAL_ADMIN` or `MANAGER`/`WARD_MANAGER` with `BED_REGISTER`.
   - Validates room/ward/facility ownership and duplicate `(roomId, bedNumber)`.
   - Creates `Bed`, logs `AuditEvent`, calls `syncFacilityBedCounts`, and emits `network.bed.availability.updated`.
2. **Reservation (`POST /api/v1/beds/:id/reserve`, `POST /api/v1/beds/:id/cancel-reservation`):**
   - Atomically transitions `AVAILABLE → RESERVED` with `BedReservation` and expiry timestamp.
   - Enquiries do not reduce availability; expired/cancelled reservations restore `AVAILABLE`.
3. **Admission & Bed Assignment (`POST /api/v1/admissions`, `POST /api/v1/beds/:id/assign`):**
   - Transactionally creates `Admission` + `BedAssignment`, transitions `AVAILABLE`/`RESERVED → OCCUPIED`, and updates facility + network counts.
   - Prevents double assignment on the same bed or patient.
4. **Patient Transfer (`POST /api/v1/beds/:id/transfer`):**
   - Verifies active admission, atomically assigns destination `AVAILABLE` bed (`OCCUPIED`), releases old `BedAssignment`, moves source bed to `CLEANING`, records `AdmissionTransfer`, and updates both wards/facilities/network.
5. **Discharge & Bed Release (`POST /api/v1/admissions/:id/discharge`, `POST /api/v1/beds/:id/release`):**
   - Doctor/staff finalizes discharge → `Admission.status = DISCHARGED` → `BedAssignment.status = RELEASED` → `Bed.status = CLEANING` (never skips `CLEANING`).
6. **Cleaning & Restoration (`POST /api/v1/beds/:id/clean`):**
   - Verifies `Bed.status === CLEANING`, no active `BedAssignment`, and no active conflicting `BedReservation`.
   - Transitions `CLEANING → AVAILABLE`, records `BedStatusHistory`, recalculates counts, and broadcasts `network.bed.availability.updated`.
7. **Maintenance & Out-of-Service (`POST /api/v1/beds/:id/maintenance`, `POST /api/v1/beds/:id/maintenance/complete`):**
   - Moves unoccupied bed to `MAINTENANCE` or `OUT_OF_SERVICE` (excluded from `availableBeds`).
   - Restoring to `AVAILABLE` requires `HOSPITAL_ADMIN`, `MAINTENANCE`, or authorized `MANAGER` (`BED_MAINTENANCE_RESTORE`).

## 3. Real-Time Synchronization

- **WebSocket Gateway:** `apps/api/src/bed/events/bed.gateway.ts` (`/events` namespace).
- Authenticated sockets join `network_bed_availability` and receive sanitized, PHI-free `network.bed.availability.updated` broadcasts on every committed inventory change.
- Frontend consumers (`apps/web/lib/bed-availability.ts`, `NetworkBedAvailabilityWidget.tsx`, Patient, Doctor, Receptionist, Nurse, Hospital Admin, Super Admin portals) subscribe via `subscribeNetworkBedAvailability` with polling fallback.

