# MediNexa Dependency Security Upgrade Compatibility Plan (`AUD-004`)

**Tracking Issue:** `AUD-004` in [Canonical Issue Register](../audit/ISSUE_REGISTER.md)  
**Scope:** Resolving remaining production `npm audit --omit=dev` advisories requiring semver-major upgrades (`Next.js 14 -> 16`, `NestJS 10 -> 12`) and Python dependency pinning (`services/ml-forecasting/requirements.txt`).

---

## 1. Current Framework Versions

- **Root (`package.json`):** `concurrently@^8.2.2`, `eslint@^9.39.5`, `eslint-config-next@^16.3.1`, `prettier@^3.2.5`, `typescript@^5.4.5`.
- **Web (`apps/web/package.json`):** `next@^14.2.3` (`14.2.35`), `react@^18.3.1`, `react-dom@^18.3.1`, `tailwindcss@^3.4.3`, `lucide-react@^0.378.0`, `recharts@^3.10.1`, `leaflet@^1.9.4`, `jspdf@^4.2.1`, `socket.io-client@^4.8.3`, `livekit-client@^2.26.3`.
- **API (`apps/api/package.json`):** `@nestjs/core@^10.3.8`, `@nestjs/common@^10.3.8`, `@nestjs/platform-express@^10.3.8`, `@nestjs/config@^3.2.2`, `@nestjs/cli@^10.3.2`, `@nestjs/jwt@^10.2.0`, `@nestjs/passport@^10.0.3`, `@nestjs/websockets@^10.4.22`, `@nestjs/platform-socket.io@^10.4.22`, `@prisma/client@^5.14.0`.
- **Python (`services/ml-forecasting/requirements.txt`):** `fastapi>=0.110.0`, `uvicorn>=0.28.0`, `scikit-learn>=1.4.0`, `numpy>=1.26.0`, `pydantic>=2.0.0` (pin exact versions and run `pip-audit`).

---

## 2. Planned Major-Version Upgrade Path

### Step 1: NestJS Runtime & CLI (`10.x -> 12.x`)
- Upgrade all `@nestjs/*` packages in `apps/api/package.json` atomically (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/testing`, `@nestjs/config`, `@nestjs/cli`, `@nestjs/jwt`, `@nestjs/passport`) to resolve nested `body-parser`, `multer`, `lodash`, `glob`, `picomatch`, and `tmp` advisories.
- Verify Express path-matching, `rawBody: true` webhook parsing, `InputSanitizerMiddleware`, `FileInterceptor` uploads, and `BedGateway` Socket.IO room authorization.

### Step 2: Next.js (`14.2.35 -> 16.x`)
- Remove deprecated `swcMinify` from `apps/web/next.config.js` and migrate legacy ESLint 8 `.eslintrc.json` if needed (flat config `eslint.config.mjs` is already active).
- Verify async `params` / `searchParams` / `cookies()` / `headers()` handling across dynamic routes such as `apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx` and `apps/web/app/super-admin/hospitals/[id]/page.tsx`.
- Clears `next` critical advisories and nested `postcss` advisories while keeping React compatibility verified.

### Step 3: Verification & Rollback
- Run `npm run lint`, `npm run typecheck`, `node scripts/verify-route-security.mjs`, `npm run build`, `npm test --workspace=@medinexa/api`, and `npm audit --omit=dev` on a dedicated branch.
- Rollback immediately via `git checkout -- package.json apps/*/package.json package-lock.json && npm ci` if regressions occur.
