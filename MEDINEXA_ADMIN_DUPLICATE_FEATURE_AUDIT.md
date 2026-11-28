# MediNexa — Hospital Admin Duplicate Feature Audit

**Generated:** 2026-11-28

---

## 1. Doctor Features (`Doctor Administration` vs `Doctor Directory`)
- **`/dashboard/admin/doctors` (`DoctorAdministrationPage`):** Hospital Admin management view (staff login ID, license number, consultation fee, status, today's appointments, availability).
- **`/dashboard/doctors` (`DoctorsDashboardPage`):** Network/facility clinical doctor directory with specialty & facility search filters.
- **Finding:** Distinct operational views, but previously displayed as two disconnected top-level entries in `People & Organization` (and `/dashboard/doctors` rendered its own duplicate `<header>` inside `DashboardShell`).
- **Resolution:** Consolidated into one canonical **`Doctors`** parent entry with nested sub-items (`Doctor Administration` and `Doctor Directory`), and hid the duplicate `<header>` in `doctors/page.tsx` when `shell?.inShell` is true.

## 2. Manager Features (`Manager Administration` vs `Manager Operations`)
- **`/dashboard/admin/managers` (`AdminManagerManagementPage`):** Manager onboarding, directory, and Hospital Admin delegated permission management (`ManagerPermission`).
- **`/dashboard/manager` (`ManagerCommandCenterPage`):** Manager operational command center (shift alerts, staffing, bed alerts, OPD).
- **Finding:** Distinct capabilities, previously displayed as two separate top-level entries in `People & Organization`, AND `/dashboard/manager` lacked `HOSPITAL_ADMIN` in `ROUTE_PERMISSIONS` (causing redirect back to `/dashboard`).
- **Resolution:** Consolidated into one canonical **`Managers`** parent entry with nested sub-items (`Manager Administration` and `Manager Operations`), and permitted `HOSPITAL_ADMIN` / `SUPER_ADMIN` in `ROUTE_PERMISSIONS` while keeping `DashboardSidebar` mounted.

## 3. Other Audited Sections
- `Staff Management` (`/dashboard/admin/staff`), `Staff HRMS & Leave` (`/dashboard/hrms`), and `Staff Attendance` (`/dashboard/admin/attendance`) serve distinct workflows (roster/invitations vs leave/payroll vs attendance) and were preserved.
- `Finance & Claims` (`revenue`, `billing`, `insurance`, `procurement/payments`) and `Resources & Assets` (`procurement`, `inventory`, `assets`, `beds`, `ward-manager`, `bed-bookings`, `nearby-hospitals`) are distinct modules and were preserved.
