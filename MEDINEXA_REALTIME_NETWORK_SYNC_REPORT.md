# MediNexa — Real-Time Network Bed Synchronization Report

**Generated:** 2026-11-28  
**Components:** `apps/api/src/bed/events/bed.gateway.ts`, `apps/api/src/bed/bed.service.ts`, `apps/web/lib/bed-availability.ts`

---

## 1. WebSocket Architecture & Room Isolation

- **Namespace:** `/events` (`BedGateway`)
- **Authenticated Connection (`handleConnection`):**
  - Verifies JWT from `handshake.auth.token` or `Authorization` header.
  - Joins `user_${userId}`, `facility_${facilityId}` (when present), **and** the shared `network_bed_availability` room for all authenticated roles (New/Existing Patients, Doctors, Receptionists, Nurses, Hospital Admins, Super Admins).
  - Unauthenticated sockets in `NODE_ENV=production` remain disconnected to preserve WebSocket authentication boundaries; public/demo viewers use clean 15s–30s polling fallback via `fetchLiveBedAvailability`.
- **Explicit Subscription (`join_network_bed_availability`):**
  - Frontend clients emit `join_network_bed_availability` on socket `connect`.

## 2. PHI-Free Network Broadcasts

- Added `BedGateway.emitNetworkBedAvailabilityUpdated(eventType, facilityId, stats)`:
  - Emits `network.bed.availability.updated` to `network_bed_availability` on:
    - `bed.status.changed`
    - `bed.occupancy.updated` (triggered by `BedService.syncFacilityBedCounts` after bed creation, reservation, assignment, transfer, discharge, cleaning, maintenance, or release)
    - `bed.transfer.completed`
    - `bed.booking.created`
    - `admission.created`
    - `admission.discharged`
  - Payload is strictly sanitized to aggregate/facility counts (`facilityId`, `totalBeds`, `occupiedBeds`, `availableBeds`, `reservedBeds`, `cleaningBeds`, `maintenanceBeds`, `inventoryRegistered`, `occupancyRate`, `status`, `lastUpdated`) — **zero PHI**.

## 3. Frontend Real-Time Synchronization

- `subscribeNetworkBedAvailability` in `apps/web/lib/bed-availability.ts`:
  - Passes `auth: { token: validJwt }` (only when a real, non-expired JWT exists; never sends `demo_*` tokens).
  - Listens to `network.bed.availability.updated`, `bed.status.changed`, `bed.occupancy.updated`, `bed.transfer.completed`, `admission.created`, and `admission.discharged`.
  - Also listens to `BroadcastChannel('medinexa_telemetry_channel')` and `window` `medinexa:telemetry:updated` events for instant same-browser multi-tab sync.
- **No Account-Specific Cache:** Neither backend nor frontend caches bed availability per `patientId`, `createdAt`, or `isDemo`. Every event triggers an authoritative refetch from `GET /api/v1/bed-availability/live`.

