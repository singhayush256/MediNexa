# MediNexa Authorization Architecture

## Single Source of Truth (`@medinexa/validation`)
All permission identifiers, role mappings, and route policies live in `packages/validation/src/permissions/`:
- [`permission.constants.ts`](../../packages/validation/src/permissions/permission.constants.ts) — Explicit permission keys (`PERMISSIONS.*`) and `isKnownPermission()`.
- [`role-permissions.ts`](../../packages/validation/src/permissions/role-permissions.ts) — `ROLE_PERMISSIONS_MAP`, `getPermissionsForRole()`, `roleHasPermission()`, `roleHasAnyPermission()`, `roleHasAllPermissions()`.
- [`route-permissions.ts`](../../packages/validation/src/permissions/route-permissions.ts) — `ROUTE_SECURITY_REGISTRY`, `resolveRoutePolicy()`, `isRouteAuthorizedForUser()`.

## Backend Enforcement (`apps/api`)
- `@RequirePermissions(...perms)` ([`permissions.decorator.ts`](../../apps/api/src/auth/decorators/permissions.decorator.ts))
- `@Roles(...roles)` ([`roles.decorator.ts`](../../apps/api/src/auth/decorators/roles.decorator.ts))
- `@Public()` ([`public.decorator.ts`](../../apps/api/src/auth/decorators/public.decorator.ts))
- `PermissionGuard` ([`permission.guard.ts`](../../apps/api/src/auth/guards/permission.guard.ts)) — Validates user permissions against `ROLE_PERMISSIONS_MAP` + explicit user permissions; logs `PERMISSION_DENIED` audit events without PHI.
- `RolesGuard` ([`roles.guard.ts`](../../apps/api/src/auth/guards/roles.guard.ts)) — Validates canonical role codes; logs `ACCESS_DENIED` audit events without PHI.
- `HospitalTenantGuard` ([`hospital-tenant.guard.ts`](../../apps/api/src/common/guards/hospital-tenant.guard.ts)) — Global multi-tenant isolation guard rejecting cross-facility `facilityId` / `hospitalId` tampering and requiring `X-Operational-Reason` when `MEDINEXA_ADMIN` accesses clinical PHI endpoints.

## Frontend Enforcement (`apps/web`)
- [`middleware.ts`](../../apps/web/middleware.ts) — Edge route classification & JWT cookie gate.
- [`permissions.ts`](../../apps/web/lib/permissions.ts) — `usePermissions()` hook (`can`, `canAny`, `canAll`, `canAccessRoute`).
- [`ProtectedRoute.tsx`](../../apps/web/components/auth/ProtectedRoute.tsx) — Live `/auth/me` verification + route/permission check.
- [`PermissionGuard.tsx`](../../apps/web/components/auth/PermissionGuard.tsx) — `<PermissionGuard>` / `<CanAccess>` for action/nav visibility.
- [`AccessDenied.tsx`](../../apps/web/components/auth/AccessDenied.tsx) — Safe 403 UI.

## Protecting a New Backend Controller / Endpoint
1. Add `@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)` to the controller (or `@UseGuards(RolesGuard, PermissionGuard)` with `@Public()` on explicitly public methods).
2. Add `@Roles(...)` and `@RequirePermissions(...)` using `RoleCode` and `PERMISSIONS`.
3. Enforce resource ownership / tenant checks inside the service layer (`facilityId` / `patientId` / `doctorId` verification).
4. Run `node scripts/verify-route-security.mjs` and add tests in `apps/api/test/`.
