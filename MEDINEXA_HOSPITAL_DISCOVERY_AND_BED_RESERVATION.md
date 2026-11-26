# MEDINEXA — HOSPITAL DISCOVERY (60 KM) & BED RESERVATION

## 1. 60 km Nearby Hospital Discovery
- **Endpoints:** `GET /api/v1/public/nearby-hospitals` and `GET /api/v1/facilities/nearby` (`OrganizationService.findNearbyHospitals`).
- **Location Permission & Fallback:** `HospitalFinderView` requests browser geolocation only on explicit user action (`Find Hospitals Near Me`) and supports manual city/location search if permission is denied.
- **Radius:** Default search radius is **60 km** (`radiusKm = 60`), computed via Haversine distance (`calculateDistanceKm`).
- **Network vs External Hospital Distinction:**
  - **MediNexa Network Hospitals:** Marked `isNetworkHospital: true`, `availabilitySource: 'MEDINEXA_LIVE_DATABASE'`, `availabilityStatus: 'LIVE_VERIFIED'`, `reservationSupported: true`, with real-time `Bed` / `HospitalBedStatus` counts and `lastCheckedAt` timestamp.
  - **External Non-Integrated Hospitals:** When external places providers are configured, external hospitals are never assigned fabricated bed counts or fake reservation confirmations.

## 2. Bed Reservation & Lifecycle
- **Endpoints:** `BedBookingController` / `BedBookingService` (`POST /bed-bookings`, `PATCH /bed-bookings/:id/status`, `POST /bed-bookings/:id/allocate`, `POST /bed-bookings/:id/convert-to-admission`).
- **Lifecycle Preserved:** `AVAILABLE → RESERVED → OCCUPIED → CLEANING → AVAILABLE`.
- Beds in `CLEANING`, `MAINTENANCE`, `BLOCKED`, `RESERVED`, or `OCCUPIED` are excluded from `availableBeds` counts.
- Allocation and admission conversion run inside Prisma `$transaction` blocks with double-allocation prevention.

