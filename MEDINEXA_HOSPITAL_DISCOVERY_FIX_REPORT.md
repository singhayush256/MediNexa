# MEDINEXA — HOSPITAL DISCOVERY FIX REPORT

**Date:** 2026-11-27  
**Status:** FIXED AND VERIFIED (Backend & Web Build + Unit Tests; live LocationIQ external API calls require runtime `LOCATIONIQ_API_KEY` in `.env` / Render)

## 1. Root Cause Found
- `apps/api/src/location/locationiq.service.ts` (`findMergedNearbyHospitals`): When a `search` query was provided, only the top 50 generic `tag=hospital` POIs from `/nearby` were fetched and filtered in-memory, so searching for specific hospitals or localities often returned empty results.
- `apps/web/components/hospital-finder/InteractiveHospitalMap.tsx`: Marker popups displayed `0 Beds Free` for MediNexa network hospitals with `totalBeds === 0` (`Bed inventory not registered`) and lacked hover tooltips.
- `apps/web/components/hospital-finder/HospitalFinderView.tsx`: Search input lacked debouncing and could retain stale `selectedHospital` state across filter changes.

## 2. Files Modified
- `apps/api/src/location/locationiq.service.ts` — Added bounded LocationIQ `/search` query execution when `search` is provided, merged and deduplicated with `/nearby` and MediNexa network hospitals, filtered strictly by Haversine `distanceKm <= radiusKm`.
- `apps/web/components/hospital-finder/InteractiveHospitalMap.tsx` — Added hospital name tooltips (`bindTooltip`), accurate `Bed inventory not registered` vs `0 / N Beds Available` vs `External Hospital (Live bed availability not connected)` popups.
- `apps/web/components/hospital-finder/HospitalFinderView.tsx` — Added 300ms search debouncing and synchronized `selectedHospital` state.

## 3. Tests Executed & Remaining Limitations
- `apps/api/test/master-production-fix.spec.ts` + `apps/api/test/locationiq-integration.spec.ts`: **PASSED** (0 fake hospitals on missing API key, direct `/search` integration, 10/20/30/60 km sweep).
- **Remaining Limitation:** Live external LocationIQ HTTP responses require `LOCATIONIQ_API_KEY` / `LOCATIONIQ_TOKEN` configured in Render/local backend environment.

