# MediNexa Live Bed Management Engine Architecture

## 1. Central Source of Truth & Hierarchy

```text
Organization -> Facility (ACTIVE) -> Department -> Ward -> Room -> Bed (isActive: true)
  -> BedReservation / BedAssignment -> Admission
```

- **Shared Read Contract:** `GET /api/v1/bed-availability/live` (`BedAvailabilityController` -> `BedService.getLiveBedAvailability`).
- **Central Counts:** `totalBeds`, `availableBeds`, `occupiedBeds`, `reservedBeds`, `cleaningBeds`, `maintenanceBeds`, and `outOfServiceBeds` are computed directly from physical `Bed` records (`syncFacilityBedCounts`). External LocationIQ facilities are excluded from network bed totals.

---

## 2. Controlled Bed Lifecycle State Machine

```text
AVAILABLE
  ├──> RESERVED (POST /beds/:id/reserve)
  ├──> OCCUPIED (POST /beds/:id/assign)
  └──> MAINTENANCE (POST /beds/:id/maintenance)

RESERVED
  ├──> OCCUPIED (POST /beds/:id/assign)
  └──> AVAILABLE (POST /beds/:id/cancel-reservation or reservation expiry)

OCCUPIED
  └──> CLEANING (POST /beds/:id/release or admission discharge)

CLEANING
  └──> AVAILABLE (POST /beds/:id/clean)

MAINTENANCE
  ├──> AVAILABLE (POST /beds/:id/maintenance/complete)
  └──> OUT_OF_SERVICE (POST /beds/:id/maintenance)

OUT_OF_SERVICE
  └──> MAINTENANCE (POST /beds/:id/maintenance)
```

---

## 3. Concurrency Control & Atomic Transactions

To prevent double-booking or state bypasses (e.g., jumping directly from `OCCUPIED` to `AVAILABLE` without `CLEANING`) under concurrent requests:

1. **Interactive Transactions:** All multi-step assignments, transfers, and releases execute inside `prisma.$transaction`.
2. **Atomic Conditional Updates:**
```typescript
const updated = await tx.bed.updateMany({
  where: { id: bedId, status: expectedPreviousStatus },
  data: { status: targetNewStatus },
});
if (updated.count === 0) {
  throw new ConflictException('Bed status modified concurrently');
}
```
3. **Guaranteed Contention Outcome:** Under concurrent assignment/reservation contention, exactly one transaction succeeds and competing callers receive `409 Conflict`.

---

## 4. Real-Time Synchronization & Access Controls

- **WebSocket Gateway:** `apps/api/src/bed/events/bed.gateway.ts` (`/events` namespace) emits sanitized, PHI-free `bed.status.changed` and `network.bed.availability.updated` broadcasts scoped to `facility_${facilityId}` and `network_bed_availability`.
- **Write Guards:** `BedService` enforces facility isolation (`assertBedPermission`), blocks write operations when `user.isDemo === true`, and honors runtime `ManagerPermission` revocations (`BED_REGISTER`, `BED_RESERVE`, `BED_ASSIGN`, `BED_TRANSFER`, `BED_RELEASE`, `BED_CLEAN`, `BED_MAINTENANCE`, `BED_MAINTENANCE_RESTORE`).
