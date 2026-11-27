# MEDINEXA — DOCTOR DIRECTORY VERIFICATION REPORT

**Date:** 2026-11-28  
**Scope:** Investigation and repair of public doctor directory (`GET /api/v1/public/doctors`, `apps/api/src/public/public.service.ts`, `apps/web/app/doctors/page.tsx`, `apps/web/app/doctors/[doctorId]/page.tsx`).

---

## 1. Root Cause of Empty Production Doctor Directory (`[]`)

1. **Zero Eligible Active Hospitals & Doctors in Production DB:**  
   `GET https://medinexa-duplicate-api.onrender.com/api/v1/public/doctors` returns `HTTP 200 OK` with `[]` because there are currently `0` active `Facility` records and `0` verified active `DoctorProfile` records in the production PostgreSQL database.
2. **Missing Facility Active Status Filter (`apps/api/src/public/public.service.ts`):**  
   `PublicService.getPublicDoctors` previously checked only `DoctorProfile.status === 'ACTIVE'` without checking `facility: { status: 'ACTIVE' }`, and `getPublicDoctorById` did not check active status on either doctor or facility.
3. **Frontend Missing Request Failure Distinction (`apps/web/app/doctors/page.tsx`):**  
   Previously, network/backend errors caught during `fetch` were silently swallowed into an empty `doctors = []` list, displaying `"No doctors found matching your criteria"` even when the backend request failed or when zero eligible doctors existed across the entire platform.

---

## 2. Implemented Repairs

- **Backend Filtering (`apps/api/src/public/public.service.ts`):**
  - Updated `getPublicDoctors` to require both `status: 'ACTIVE'` AND `facility: { status: 'ACTIVE' }`.
  - Updated `getPublicDoctorById` to select `facility.status` and throw `NotFoundException` if either `doctor.status !== 'ACTIVE'` or `doctor.facility?.status !== 'ACTIVE'`.
- **Frontend State Handling (`apps/web/app/doctors/page.tsx` & `apps/web/app/doctors/[doctorId]/page.tsx`):**
  - Switched both pages to `getApiBaseUrl()` and `fetchWithTimeout(..., 45000)` for Render cold-start tolerance and same-origin `/api/v1` proxy fallback.
  - Added distinct UI states on `/doctors`:
    1. **Loading:** `"Loading public doctor directory..."`
    2. **Request Failure (`error`):** `"Doctor directory temporarily unavailable"` with a **`Retry`** button.
    3. **Empty Directory (no filters active):** `"No eligible doctors registered yet"` explaining that only verified active specialists at approved active hospitals appear publicly.
    4. **Filtered Empty:** `"No doctors found matching your criteria"` with a **`Clear Filters`** button.
    5. **Loaded:** Displays verified active specialist cards.

---

## 3. Doctor Onboarding Flow Verification

- **Database Persistence Path:** Verified `HrmsService.createStaffInvitation` (`prisma.staffInvitation.create`) -> `AuthService.acceptStaffInvitation` (`tx.doctorProfile.upsert` with `status: 'ACTIVE'`) OR `DoctorController.createDoctorProfile` (`POST /api/v1/doctors`, restricted to `HOSPITAL_ADMIN` / `MEDINEXA_ADMIN` with facility/department/specialty integrity checks).
- **Important Operational Note:** Notice `OrganizationController.createStaffInvitation` (`POST /api/v1/organization/invitations`) stores invitations in an in-memory map rather than Prisma `staffInvitation`; production staff/doctor invitations should use the HRMS/Admin invitation flow (`POST /api/v1/hrms/invitations`) or `POST /api/v1/doctors` once an active hospital facility and department exist.

