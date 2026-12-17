# Contributing to MediNexa

## Mandatory Security & Route Classification Rules
1. **Every new frontend route (`apps/web/app/**/page.tsx`)** must be classified in `packages/validation/src/permissions/route-permissions.ts` (`PUBLIC`, `AUTH_ONLY`, or `PROTECTED` with `requiredPermissions`).
2. **Every new backend controller (`apps/api/src/**/*.controller.ts`)** must declare `@Roles(...)`, `@RequirePermissions(...)`, or explicit `@Public()` (and use `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`).
3. **Never** weaken tests or add `|| true` to CI security checks.
4. **Never** commit secrets, PHI, or hardcoded clinical/financial defaults.

## Pre-PR Verification Commands
```bash
npm run build --workspace=@medinexa/validation
node scripts/verify-route-security.mjs
npm run lint --workspace=@medinexa/api
npm run build --workspace=@medinexa/api
npm test --workspace=@medinexa/api
npm run lint --workspace=@medinexa/web
npx tsc --noEmit -p apps/web/tsconfig.json
```
