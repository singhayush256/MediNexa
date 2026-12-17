# MediNexa Security Testing Guide

## Automated Security Suites
1. **Route & Controller Security Gate:**
   ```bash
   node scripts/verify-route-security.mjs
   ```
   Verifies every `apps/web/app/**/page.tsx` route is classified, every `apps/api/src/**/*.controller.ts` has explicit authorization or `@Public()`, and every permission is mapped.

2. **Route, Permission, Guard & Tenant Isolation Regression Suite:**
   - [`apps/api/test/route-permission-security.spec.ts`](../apps/api/test/route-permission-security.spec.ts)
   - [`apps/api/test/security-regression-suite.spec.ts`](../apps/api/test/security-regression-suite.spec.ts)
   - [`apps/api/test/enterprise-security-hardening.spec.ts`](../apps/api/test/enterprise-security-hardening.spec.ts)
   - [`apps/api/test/production-cors.spec.ts`](../apps/api/test/production-cors.spec.ts)

   Run all API tests:
   ```bash
   npm run build --workspace=@medinexa/api && npm test --workspace=@medinexa/api
   ```

## CI Enforcement (`.github/workflows/ci.yml`)
CI executes `node scripts/verify-route-security.mjs`, `npm run lint`, `tsc --noEmit`, `npm test --workspace=@medinexa/api`, `npm run build`, and `npm audit --omit=dev --audit-level=critical` without `|| true` suppression.
