# MediNexa — Admin Route Consolidation Report

**Generated:** 2026-11-28

---

## Files Modified
- `apps/web/app/dashboard/layout.tsx` — Fixed `ROUTE_PERMISSIONS`, longest-prefix matching, persistent Admin shell in `isStandaloneWorkstation`, and Access Denied fallback.
- `apps/web/components/dashboard/DashboardSidebar.tsx` — Consolidated `Doctors` and `Managers` into single canonical parent groups with nested sub-items, added `sessionStorage` persistence, and auto-expanded active route groups.
- `apps/web/app/dashboard/doctors/page.tsx` — Suppressed duplicate `<header>` when rendered inside `DashboardShell`.

## Route Compatibility & Permissions
- All existing URLs (`/dashboard/admin/doctors`, `/dashboard/doctors`, `/dashboard/admin/managers`, `/dashboard/manager`, etc.) remain 100% functional without breaking bookmarks or query parameters.
- Manager delegated permissions (`ManagerPermission`) and Super Admin vs Hospital Admin tenant boundaries remain enforced on both frontend and backend.
