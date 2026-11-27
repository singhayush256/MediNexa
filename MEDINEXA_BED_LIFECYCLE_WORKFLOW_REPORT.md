# MEDINEXA — BED LIFECYCLE WORKFLOW REPORT

**Date:** 2026-11-28  
**Lifecycle:** `AVAILABLE → RESERVED → OCCUPIED → CLEANING → AVAILABLE` (with `MAINTENANCE` excluded from available capacity)

## 1. Root Causes Identified & Repaired
1. **Fake 100-Bed Default Seeding (`apps/api/src/bed/bed.service.ts` — `syncFacilityBedCounts`):** When `totalBeds === 0 && !existingStatus`, `syncFacilityBedCounts` previously fabricated 100 beds (`70` occupied, `30` available). Removed completely; new hospitals with 0 registered beds now report `totalBeds: 0, availableBeds: 0, status: 'UNREGISTERED'`.
2. **Reserved & Cleaning Beds Counted as Occupied (`syncFacilityBedCounts`):** Previously computed `finalOccupied = totalBeds - finalAvailable`. Fixed to count actual `BedStatus.OCCUPIED` records (`finalOccupied = Math.min(totalBeds, occupiedBeds)`) and broadcast `reservedBeds`, `cleaningBeds`, `maintenanceBeds`, and `inventoryRegistered`.
3. **Reservation Ownership Guard (`BedService.assignBed`):** Added validation that a `RESERVED` bed with an active non-expired `BedReservation` cannot be assigned to a different patient.

## 2. Files Modified
- `apps/api/src/bed/bed.service.ts`

