# MEDINEXA — NEW ACCOUNT DATA INTEGRITY REPORT

**Date:** 2026-11-27  
**Status:** FIXED AND VERIFIED

## 1. Root Cause Found
- `apps/web/app/portal/page.tsx`: Used `getCleanPatientSession()?.isDemo !== false` (evaluating to `true` when `isDemo` was `undefined`), pre-populating newly registered patients with `defaultScheduleTemplate` (`Metformin HCl`, `Atorvastatin`, `Lisinopril`) and `activePrescriptionsCount = 3`.
- `apps/web/app/portal/lab-reports/page.tsx`: Appended `DEFAULT_LAB_REPORTS` whenever `/patient-portal/lab-reports` returned `[]` or failed.
- `apps/web/app/portal/prescriptions/page.tsx`: Defaulted `isRealUser = false` when user metadata was absent and seeded 3 hardcoded prescriptions (`Dr. Rajesh Singh`, `Dr. Sanjay Deshmukh`, `Dr. Priya Verma`) without querying `/patient-portal/prescriptions`.

## 2. Files Modified
- `apps/web/app/portal/page.tsx` — Changed demo checks to strict `getCleanPatientSession()?.isDemo === true` (default `false`), leaving new patients with empty `todayMedicines` and `0` prescriptions.
- `apps/web/app/portal/prescriptions/page.tsx` — Fetches real `/patient-portal/prescriptions` when authenticated and only uses demo fallback when `u?.isDemo === true`.
- `apps/web/app/portal/lab-reports/page.tsx` — Removed `DEFAULT_LAB_REPORTS` injection on empty/failed API responses.
- Doctor Consultant directory (`apps/web/app/portal/appointments/page.tsx`) verified to fetch real doctors from `GET /api/v1/doctors` and `GET /api/v1/doctors/:id/availability`.

## 3. Tests Executed
- `apps/api/test/master-production-fix.spec.ts` (Section 3) — **PASSED**.

