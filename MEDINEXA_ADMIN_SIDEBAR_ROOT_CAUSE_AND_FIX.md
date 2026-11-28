# MediNexa — Admin Sidebar Root-Cause & Fix Report

**Generated:** 2026-11-28

---

## 1. Exact Root Causes Identified

1. **Unexpected Redirects Back to `/dashboard` (`apps/web/app/dashboard/layout.tsx`):**
   - `ROUTE_PERMISSIONS` omitted `HOSPITAL_ADMIN` / `ADMIN` / `SUPER_ADMIN` on multiple routes visible in `DashboardSidebar.tsx`:
     `/dashboard/manager`, `/dashboard/lab`, `/dashboard/radiology`, `/dashboard/pharmacy`, `/dashboard/pharmacy/prescriptions`, `/dashboard/medication-reminders`, `/dashboard/billing`, `/dashboard/insurance`, `/dashboard/claims`, `/dashboard/emergency`.
   - Clicking any of those triggered `router.replace('/dashboard')` in `DashboardLayout`'s `useEffect`.
   - Additionally, `Object.keys(ROUTE_PERMISSIONS).find(...)` matched shorter prefixes (`/dashboard/admin`, `/dashboard/pharmacy`) before deeper prefixes (`/dashboard/admin/backup`, `/dashboard/pharmacy/prescriptions`).

2. **Sidebar Unmounting During Navigation (`STANDALONE_WORKSTATIONS` in `layout.tsx`):**
   - `isStandaloneWorkstation(pathname)` unmounted `<DashboardNav />` and `<DashboardSidebar />` for `/dashboard/manager`, `/dashboard/lab`, `/dashboard/pharmacy`, `/dashboard/billing`, `/dashboard/emergency`, and `/dashboard/radiology` even for `HOSPITAL_ADMIN` / `SUPER_ADMIN`.

3. **Sidebar Expansion State Resetting (`DashboardSidebar.tsx`):**
   - `expandedSections` was stored only in transient component state (`{ command_center: true }`) and did not persist across remounts or auto-expand the active `pathname`'s parent section.

## 2. Implemented Fixes

- **`apps/web/app/dashboard/layout.tsx`:**
  - Updated `ROUTE_PERMISSIONS` to align with `DashboardSidebar` role visibility and sorted prefix matching longest-first (`SORTED_ROUTE_PREFIXES`).
  - Updated `isStandaloneWorkstation(pathname, activeRole)` so `HOSPITAL_ADMIN`, `ADMIN`, `SUPER_ADMIN`, `MEDINEXA_ADMIN`, and `EXECUTIVE` always retain the persistent Admin shell (`DashboardNav` + `DashboardSidebar`).
  - Added an explicit `Access Not Authorized` fallback UI with `"Return to Authorized Dashboard"` when a user lacks permission, preventing silent redirect loops.
- **`apps/web/components/dashboard/DashboardSidebar.tsx`:**
  - Persisted `expandedSections` (UI-only booleans, no tokens or PHI) in `sessionStorage` (`medinexa_admin_sidebar_expanded_v1`).
  - Added `useEffect` on `[pathname, userRole]` to auto-expand the active section and nested parent group (`Doctors`, `Managers`) on direct URL entry, refresh, or Back/Forward navigation.
- **`apps/web/app/dashboard/doctors/page.tsx`:**
  - Hidden standalone `<header>` when `shell?.inShell` is true to eliminate duplicate header bars.
