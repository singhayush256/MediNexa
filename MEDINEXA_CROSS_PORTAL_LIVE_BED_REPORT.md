# MEDINEXA — CROSS-PORTAL LIVE BED REPORT

**Date:** 2026-11-28

## 1. Shared Source of Truth & Portal Synchronization
- All portals (`Patient`, `Doctor`, `Receptionist`, `Nurse`, `Hospital Admin`, `Super Admin`) read from the shared `BedService.getLiveBedAvailability` backend service (`GET /api/v1/bed-availability/live`), derived directly from PostgreSQL `Facility -> Ward -> Bed -> BedAssignment -> Admission`.
- Real-time updates are broadcast via `BedGateway` (`facility_${facilityId}` scoped rooms) with `bed.status.changed` and `bed.occupancy.updated` (containing only aggregate counts/bed IDs, zero PHI), backed by 15s/30s polling and manual refresh fallback.
- Consistent 4-state UI handling: verified availability, verified `0 Available`, `Bed inventory not registered`, and `Live bed data unavailable` (for API/network failures or external hospitals: `Live bed availability not connected`).

