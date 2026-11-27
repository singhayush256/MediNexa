# MEDINEXA — HOSPITAL DISCOVERY, LIVE BEDS, CLEAN ACCOUNTS & VIDEO CONSULTATION AUDIT

**Date:** 2026-11-27  
**Mode:** Pre-Implementation Root-Cause Audit  

---

## 1. Root Causes Identified

### A. Hospital Discovery & Real Hospital Search
1. **Search Query Not Passed to LocationIQ `/search`:** In `apps/api/src/location/locationiq.service.ts` (`findMergedNearbyHospitals`), when a user enters a `search` query (hospital name, city, area, or locality), the backend only fetches the top 50 generic `tag=hospital` POIs from `/nearby` and filters that static slice in-memory (`externalHospitals.filter(...)`), instead of issuing a real LocationIQ `/search` query with `q` + `viewbox`/`bounded=1` (or locality geocoding) and merging those results.
2. **Map Popups & Missing Inventory Label:** In `apps/web/components/hospital-finder/InteractiveHospitalMap.tsx:113-115`, network hospitals with `totalBeds === 0` (`Bed inventory not registered`) are rendered as `0 Beds Free` instead of distinguishing `0 Available` vs `Bed inventory not registered`.
3. **Search Debouncing & List-Map Synchronization:** `HospitalFinderView.tsx` fires `fetchNearbyHospitals` on every keystroke without debouncing and needs synchronized card/marker highlighting and mobile-friendly list visibility.

### B. Live Bed Availability & Bed Registration
1. **Fake Fallback Bed Counts in Backend & Frontend:**
   - `apps/api/src/bed/bed.service.ts:1292-1350`: When `allStatuses.length === 0`, `getLiveBedAvailability` returns a hardcoded 250-bed mock payload (`MediNexa Central Healthcare System`).
   - `apps/web/app/portal/live-beds/page.tsx:79-155`: Falls back to hardcoded `CANONICAL_NETWORK_FACILITIES` when `data?.facilities` is empty, and does not distinguish `0 Available`, `Bed inventory not registered`, and `Live bed data unavailable`.
2. **Missing Granular Status Counts (`RESERVED`, `CLEANING`, `inventoryRegistered`):** `getLiveBedAvailability` aggregates `totalBeds`, `occupiedBeds`, `availableBeds`, but does not separately return `reservedBeds`, `cleaningBeds`, and `inventoryRegistered: totalBeds > 0` from the `Bed` table (`Hospital -> Wards -> Beds -> BedStatus`).

### C. New Registration & First Login — Fake Medical Data
1. **`apps/web/app/portal/page.tsx:236, 242`:** Uses `getCleanPatientSession()?.isDemo !== false` (which defaults to `true` when `isDemo` is `undefined`!), pre-populating newly registered patients with `defaultScheduleTemplate` (`Metformin HCl`, `Atorvastatin`, `Lisinopril`), `activePrescriptionsCount: 3`, and fake vitals (`Dr. Rajesh Singh`).
2. **`apps/web/app/portal/lab-reports/page.tsx:259, 263, 267`:** Injects `DEFAULT_LAB_REPORTS` whenever `/patient-portal/lab-reports` returns `[]` or fails!
3. **`apps/web/app/portal/prescriptions/page.tsx:150-210`:** Initializes `baseList` with 3 hardcoded prescriptions (`Dr. Rajesh Singh`, `Dr. Sanjay Deshmukh`, `Dr. Priya Verma`) and `DEFAULT_MEDICINES` when not strictly fetched from `/patient-portal/prescriptions`.

### D. Two-Way Video Consultation (WebRTC)
1. **Patient Portal (`apps/web/app/portal/telemedicine/page.tsx`):** Completely static mock UI (`"Consultation with Dr. Rajesh Singh"`, `"08:42"`, `"Self View (Active)"`) with zero API calls, zero `getUserMedia()`, zero `RTCPeerConnection`, and zero Socket.IO signaling.
2. **Doctor Portal (`apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx`):** Calls `/telemedicine/session/:id`, `/join`, `/start`, `/end`, and `/chat`, but has **zero `getUserMedia()`, zero `RTCPeerConnection`, and zero WebRTC signaling**.
3. **WebSocket Signaling (`apps/api/src/bed/events/bed.gateway.ts`):** Authenticates `/events` sockets via JWT, but lacks session-authorized WebRTC signaling handlers (`telemed:join`, `telemed:offer`, `telemed:answer`, `telemed:ice-candidate`, `telemed:leave`).

---

## 2. Files Requiring Modification (Minimal & Preserving Existing Architecture)
- **Hospital Discovery:** `apps/api/src/location/locationiq.service.ts`, `apps/web/components/hospital-finder/HospitalFinderView.tsx`, `apps/web/components/hospital-finder/InteractiveHospitalMap.tsx`
- **Live Bed Availability:** `apps/api/src/bed/bed.service.ts`, `apps/web/app/portal/live-beds/page.tsx`, `apps/web/app/portal/page.tsx`
- **Clean New Accounts:** `apps/web/app/portal/page.tsx`, `apps/web/app/portal/prescriptions/page.tsx`, `apps/web/app/portal/lab-reports/page.tsx`
- **Two-Way WebRTC Video:** `apps/api/src/bed/events/bed.gateway.ts`, `apps/api/src/bed/bed.module.ts` (inject `PrismaService` for session participant authorization), new shared `apps/web/components/telemedicine/TelemedicineVideoRoom.tsx`, `apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx`, `apps/web/app/portal/telemedicine/page.tsx`

