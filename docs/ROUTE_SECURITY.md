# MediNexa Route Security Specification

**Authoritative Registry:** [`packages/validation/src/permissions/route-permissions.ts`](../packages/validation/src/permissions/route-permissions.ts)  
**Edge Enforcement:** [`apps/web/middleware.ts`](../apps/web/middleware.ts)  
**Client/Session Enforcement:** [`apps/web/components/auth/ProtectedRoute.tsx`](../apps/web/components/auth/ProtectedRoute.tsx)

## How Route Protection Works (Defense-in-Depth)
1. **Edge Middleware (`apps/web/middleware.ts`):**
   - Inspects every incoming page request before Next.js renders the route.
   - Resolves the route policy via `resolveRoutePolicy(pathname)`.
   - **Deny-by-default:** Unclassified routes are redirected to `/unauthorized`.
   - `PUBLIC` and `AUTH_ONLY` routes are explicitly allow-listed.
   - `PROTECTED` routes validate the JWT session cookie (`medinexa_token` / `medinexa_access_token`), reject expired tokens (redirecting to `/login?redirect=...`), and reject unauthorized roles/permissions (redirecting to `/unauthorized`).
2. **Layout & `ProtectedRoute` Server Session Verification:**
   - Every protected layout (`/portal`, `/patient`, `/dashboard`, `/super-admin`, `/hospital`) verifies the live session against `GET /api/v1/auth/me` via `fetchAuthenticatedUser()` before rendering protected UI.
   - Stale or revoked sessions are cleared and redirected to `/login`.
3. **Backend API Enforcement:**
   - Every sensitive NestJS controller enforces `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`, and global `HospitalTenantGuard`.

## Protecting a New Frontend Route
1. Add the route entry to `ROUTE_SECURITY_REGISTRY` in `packages/validation/src/permissions/route-permissions.ts` with `mode: 'PUBLIC' | 'AUTH_ONLY' | 'PROTECTED'`, `requiredPermissions`, and optional `allowedRoles` / `requiresTenant`.
2. Rebuild `@medinexa/validation` (`npm run build --workspace=@medinexa/validation`).
3. Run `node scripts/verify-route-security.mjs` to confirm zero unclassified routes.
