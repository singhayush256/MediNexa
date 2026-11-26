# MEDINEXA — LOCATIONIQ INTEGRATION REPORT

## 1. Root Cause of Previous Empty Nearby Hospital Searches
1. **No External Location Provider:** Previously, `OrganizationService.findNearbyHospitals` and `/bed-availability/nearby` only queried MediNexa's internal `Facility` PostgreSQL table. Any user outside the seeded campus coordinates saw `0` hospitals at 10 km or 20 km.
2. **No Interactive Map Renderer:** `HospitalFinderView` rendered a decorative CSS radar instead of a real geospatial map with lat/lon pins, radius circles, and route polylines.
3. **Disconnected Patient Portal Page:** `/portal/nearby-hospitals` used its own standalone component limited to `5 | 10 | 25` km and triggered GPS automatically on page load.

## 2. Single-Token Configuration & Render Setup
- **Single Backend Secret:** `LOCATIONIQ_API_KEY` (never exposed to browser, logs, error payloads, or git).
- **Render Service (`medinexa-duplicate-api`):** Configure `LOCATIONIQ_API_KEY` in Render Dashboard → Environment.
- **Local Placeholder:** Added to `apps/api/.env.example` alongside non-secret defaults (`LOCATIONIQ_BASE_URL=https://us1.locationiq.com/v1`, `LOCATIONIQ_MAX_NEARBY_RADIUS_METERS=30000`, `LOCATIONIQ_MAX_SEARCH_RADIUS_METERS=60000`, `LOCATIONIQ_CACHE_TTL_SECONDS=900`).
- **Missing Token Behavior:** `LocationIqService` logs a warning on startup without crashing and returns `providerError.code = 'MISSING_API_KEY'` while keeping MediNexa network discovery operational.

## 3. LocationIQ Endpoints & Radius Strategy
- **Nearby Places (`GET /locations/hospitals/nearby`):** Calls LocationIQ `GET /v1/nearby` with `radius` in **metres** (`10 km → 10000`, `20 km → 20000`, `30 km → 30000`), querying `hospital`, `amenity:hospital`, and `healthcare:hospital`, with bounded `/v1/search` fallback if Nearby returns empty.
- **60 km Multi-Centre Strategy:** Because LocationIQ Nearby caps a single request at `30,000 m`, `60 km` executes a bounded 7-centre sweep (origin + 6 hexagonal rings at 30 km, `30000 m` each), deduplicates POIs, and strictly filters by Haversine straight-line distance from the original user origin (`distanceKm <= 60`).
- **Forward & Reverse Geocoding:** `GET /locations/search` (`/v1/search`) and `GET /locations/reverse` (`/v1/reverse`).
- **Directions (`GET /locations/directions`):** Calls `/v1/directions/{profile}/{originLon},{originLat};{destLon},{destLat}` in strict **`longitude,latitude`** order with `steps=true&geometries=geojson&overview=full`, returning real road distance, duration, turn-by-turn steps, GeoJSON route, and an external Google Maps fallback link.

## 4. Network vs External Hospital Distinction & Interactive Map
- **Map Renderer:** `InteractiveHospitalMap` (`leaflet` + OpenStreetMap tiles, dynamically loaded without exposing `LOCATIONIQ_API_KEY` to the browser).
- **MediNexa Network Hospitals:** Marked `MEDINEXA NETWORK • LIVE BEDS`, showing verified `AVAILABLE` bed counts (`Explore Services & Beds`, `Reserve Bed`).
- **External Hospitals:** Marked `EXTERNAL HOSPITAL`, showing `LIVE BED DATA NOT CONNECTED` (`reservationSupported: false`, never fabricating bed counts).

## 5. Verification Status
- **Automated Unit & Mocked Provider Tests:** **COMPLETE AND VERIFIED** (see `apps/api/test/locationiq-integration.spec.ts` + full `npm test --workspace=@medinexa/api` run).
- **Live LocationIQ API Verification:** **IMPLEMENTED BUT NOT LIVE VERIFIED** in this local session because `LOCATIONIQ_API_KEY` is configured manually in Render Environment and not stored in git.

