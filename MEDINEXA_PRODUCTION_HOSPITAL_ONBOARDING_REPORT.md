# MEDINEXA — PRODUCTION HOSPITAL ONBOARDING REPORT

**Date:** 2026-11-28  
**Scope:** Verification of Super Admin hospital onboarding (`apps/api/src/super-admin/` & `apps/api/src/organization/`), Hospital Admin ward/room/bed onboarding, and current production database state.

---

## 1. Current Production Database Onboarding Status

Based on read-only probes against the deployed production backend (`https://medinexa-duplicate-api.onrender.com/api/v1`):
- `GET /api/v1/health` -> `HTTP 200 OK`, `{"status":"ok","service":"MediNexa Enterprise API Gateway","version":"1.0.0","database":"ok"}`
- **Active Network Hospitals:** `0` (`networkCount: 0` on `/api/v1/public/nearby-hospitals`, `facilities: []` on `/api/v1/bed-availability/live`)
- **Registered Physical Beds:** `0` (`status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`)
- **Eligible Active Public Doctors:** `0` (`[]` on `/api/v1/public/doctors`)

**Conclusion:** Production onboarding has **not** been executed yet with a real verified hospital. Per strict production safety rules, no synthetic, demo, or test hospitals or beds were inserted into the production database.

---

## 2. Hospital Registration Workflow Verification & Repair (`apps/api/src/super-admin/super-admin.service.ts`)

1. **Authorization & Unique Facility IDs:**
   - Verified `SuperAdminController.createHospital` (`POST /api/v1/super-admin/hospitals`) enforces `JwtAuthGuard` + `RolesGuard` + designated Super Admin authority check (`admin@medinexa.in`) and generates unique facility codes (`MNX-HOSP-<CITY>-<6CHARS>`) and sequential `HOSP-XXXXXX` platform IDs.
   - `OrganizationController.submitOnboardingApplication` (`POST /api/v1/organization/onboarding/apply`) creates hospitals in `PENDING_VERIFICATION`, which only become `ACTIVE` after `POST /api/v1/super-admin/hospitals/:id/approve`.
2. **Removed Fictional Onboarding Defaults:**
   - **Fixed Bug in `SuperAdminService.createHospital`:** Previously, registering a hospital silently auto-created a `'General Ward'` and populated `hospitalBedStatus` with default counts (`bedCap = Number(dto.bedCapacity) || 50`, `icuCap = Number(dto.icuCapacity) || 10`, `status = 'AVAILABLE'`) despite 0 physical `Bed` rows existing.
   - **Verified Repair:** `createHospital` now creates only explicitly supplied departments, creates **0** fictional wards, **0** fictional beds, **0** fictional doctors, and **0** fictional patients, and initializes `hospitalBedStatus` strictly with `totalBeds: 0, availableBeds: 0, occupiedBeds: 0, status: 'UNREGISTERED'`.
   - **Removed Patient/Staff Inflation:** Replaced `Math.max(f.admissions.length, 1)` and `staffCount || 1` in `getHospitals` and `getHospitalById` with true counts (`0` when empty).

---

## 3. Production Hospital Onboarding Checklist (Action Required by Admin)

To onboard a genuine production hospital without introducing fake data:
1. **Register & Activate Facility:** Sign in as Super Admin (`admin@medinexa.in`) and create the hospital via `/super-admin/add-hospital` (`POST /api/v1/super-admin/hospitals`) with verified legal address, phone, city/state/pincode, coordinates (`latitude`/`longitude` if needed for nearby discovery), and Hospital Admin details.
2. **Configure Departments, Wards & Rooms:** Sign in as the Hospital Admin for that facility:
   - Ensure required Clinical Departments exist (`POST /api/v1/departments`).
   - Register actual Clinical Wards (`POST /api/v1/wards` via `/dashboard/hospital/wards`).
   - Register actual Rooms inside each Ward (`POST /api/v1/rooms` via `/dashboard/hospital/rooms`).
3. **Register Actual Physical Beds:** Register physical beds inside each Room (`POST /api/v1/beds` via `/dashboard/hospital/beds`). Immediately upon the first real bed creation, `BedService.syncFacilityBedCounts` transitions the hospital from `UNREGISTERED` to verified live telemetry (`inventoryRegistered: true`).
4. **Invite & Verify Active Doctors:** Issue staff invitations (`POST /api/v1/hrms/invitations` or `POST /api/v1/doctors`) and complete onboarding (`status: 'ACTIVE'`) so real verified specialists appear in `/doctors`.

