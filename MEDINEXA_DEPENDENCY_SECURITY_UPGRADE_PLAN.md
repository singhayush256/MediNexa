# MEDINEXA — DEPENDENCY SECURITY UPGRADE COMPATIBILITY PLAN

**Mode:** PLAN ONLY — No `package.json`, `package-lock.json`, or source files were modified.  
**Date:** 2026-11-27  
**Baseline:** `npm audit --omit=dev` = **25 vulnerabilities** (`1` Critical, `10` High, `11` Moderate, `3` Low).

---

## 1. Current Dependency Inventory

- **Root (`package.json`)**: `concurrently@^8.2.2` (pulls `lodash@4.18.1`), `eslint@^9.39.5`, `eslint-config-next@^16.3.1`, `prettier@^3.2.5`, `typescript@^5.4.5`.
- **Web (`apps/web/package.json`)**: `next@14.2.35` (`^14.2.3`), `react@18.3.1`, `react-dom@18.3.1`, `postcss@8.5.26` (with nested `next/node_modules/postcss@8.4.31`), `tailwindcss@3.4.19`, `autoprefixer@10.5.4`, `lucide-react@0.378.0`, `recharts@3.10.1`, `react-hook-form@7.87.0`, `leaflet@1.9.4`, `jspdf@4.2.1`, `socket.io-client@4.8.3`.
- **API (`apps/api/package.json`)**: `@nestjs/core@10.4.22`, `@nestjs/common@10.4.15`, `@nestjs/platform-express@10.4.22` (`express@4.22.1`, `body-parser@1.20.4`, `multer@2.0.2`), `@nestjs/config@3.3.0` (nested `lodash@4.17.21`), `@nestjs/cli@10.4.9`, `@nestjs/jwt@10.2.0`, `@nestjs/passport@10.0.3`, `@nestjs/websockets@10.4.22`, `@nestjs/platform-socket.io@10.4.22`, `@nestjs/testing@10.4.22`, `@prisma/client@5.22.0`.
- **Shared Packages (`packages/config`, `packages/types`, `packages/validation`)**: Internal TypeScript packages; zero vulnerable runtime dependencies.
- **Python (`services/ml-forecasting/requirements.txt`)**: `fastapi>=0.110.0`, `uvicorn>=0.28.0`, `scikit-learn>=1.4.0`, `numpy>=1.26.0`, `pydantic>=2.0.0` (no lockfile present; recommend pinning and running `pip-audit`).

---

## 2. Remaining Critical & High Production Advisories

| Package | Installed | Severity | Advisory / Range | Dependency Path | Fixed Target | Upgrade Type & Risk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `next` | `14.2.35` | **CRITICAL** | Multiple (`<=16.3.0-preview.10`) | `apps/web` → `next` | `15.5.29` (backport) / `16.4.6` (latest) | **Major** — App Router / config changes |
| `postcss` | `8.4.31` (nested) | **HIGH** | `GHSA-qx2v-qp2m-jg93`, `GHSA-r28c-9q8g-f849` (`<=8.5.22`) | `apps/web` → `next` → `postcss` | Coupled to `next@15.5.29` / `16.4.6` | **Major** (via `next`) |
| `@nestjs/platform-express` | `10.4.22` | **HIGH** | `<=11.1.14` (via `body-parser`, `multer`) | `apps/api` → `@nestjs/platform-express` | `11.2.12` or `12.6.3` | **Major** — NestJS 11/12 |
| `body-parser` | `1.20.4` | **HIGH** | `GHSA-v422-hmwv-36x6`, `GHSA-27r3-jxmh-p828` (`<=1.20.8`) | `@nestjs/platform-express` → `body-parser` | `11.2.12` / `12.6.3` | **Major** (via NestJS) |
| `multer` | `2.0.2` | **HIGH** | `GHSA-xf7r-hgr6-v32p` + 8 advisories (`<=2.4.0`) | `@nestjs/platform-express` → `multer` | `11.2.12` / `12.6.3` | **Major** (via NestJS) |
| `@nestjs/config` | `3.3.0` | **HIGH** | `1.1.6 - 4.0.3` (via `lodash`) | `apps/api` → `@nestjs/config` | `4.0.4` or `12.1.1` | **Major** — NestJS 11/12 |
| `lodash` | `4.17.21` (nested) | **HIGH** | `GHSA-r5fr-rjxr-66jc`, `GHSA-xxjr-mmjv-4gpg` | `@nestjs/config` → `lodash` | `4.0.4` / `12.1.1` | **Major** (via `@nestjs/config`) |
| `@nestjs/cli` | `10.4.9` | **HIGH** | `2.0.0-rc.1 - 11.0.16` | `apps/api` → `@nestjs/cli` (build CLI) | `12.0.15` | **Major** — Build tooling only |
| `glob` | `10.x` | **HIGH** | `GHSA-5j98-mcp5-4vw2`, `GHSA-3g3m-2fjr-6pw4` | `@nestjs/cli` → `glob` (build CLI) | `12.0.15` | **Major** (via `@nestjs/cli`) |
| `picomatch` | `4.0.x` | **HIGH** | `GHSA-3v7f-55p6-f55p`, `GHSA-c2c7-rcm5-vvqj` | `@nestjs/cli` → `@angular-devkit/core` | `12.0.15` | **Major** (via `@nestjs/cli`) |
| `tmp` | `<=0.2.5` | **HIGH** | `GHSA-52f5-9888-hmc6`, `GHSA-ph9p-34f9-6g65` | `@nestjs/cli` → `inquirer` → `external-editor` | `12.0.15` | **Major** (via `@nestjs/cli`) |

---

## 3. Next.js Upgrade Comparison (`next@14.2.35` → `15.5.29` vs `16.4.6`)

| Dimension | Option A: `next@15.5.29` (Backport) | Option B: `next@16.4.6` (Latest) |
| :--- | :--- | :--- |
| **React Compatibility** | `react@^18.2.0 \|\| ^19.0.0` (keeps `react@18.3.1` intact; zero impact on `lucide-react@0.378.0`, `recharts@3.10.1`, `leaflet@1.9.4`). | `react@^18.2.0 \|\| ^19.0.0` (also supports React 18.3.1, though React 19 is recommended for full features). |
| **App Router & `params`** | `apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx` uses `{ params }: { params: { sessionId: string } }`; Next 15 warns/transitions to async `params: Promise<...>`. | Async `params` / `searchParams` / `cookies()` / `headers()` are strictly enforced. |
| **`next.config.js`** | `swcMinify: true` is deprecated/removed; `images`, `headers()`, `redirects()` remain compatible. | `swcMinify` must be removed; Turbopack is default (`--webpack` flag needed if custom webpack plugins are used); `eslint` config key behavior changes. |
| **Vercel & 225-Page Build** | Fully supported on Vercel with `vercel.json`. | Fully supported on Vercel; matches root `eslint-config-next@16.3.1`. |
| **Audit Clearance** | Patches Next 14 CVEs, **but** `npm audit` advisory range `<=16.3.0-preview.10` still flags `<16.4.x`. | Clears **both** `next` (Critical) and nested `postcss` (High) in `npm audit`. |

- **Recommendation:** Upgrade in two clean steps (or directly to `16.4.6` on a staging branch): first validate `next@15.5.29` (keeping React `18.3.1`), then advance to **`next@16.4.6`** after updating `next.config.js` (remove `swcMinify`) and `telemedicine/[sessionId]/page.tsx` (`params` handling) to achieve **0 Critical** on `apps/web`.

---

## 4. NestJS Upgrade Comparison (`10.x` → `11.2.x` vs `12.x`)

| Dimension | Option A: NestJS 11 (`@nestjs/core@11.2.12`) | Option B: NestJS 12 (`@nestjs/core@12.6.3`) |
| :--- | :--- | :--- |
| **Package Consistency** | Must upgrade `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/testing` together to `11.2.12`, plus `@nestjs/config@4.0.4`, `@nestjs/jwt@11.x`, `@nestjs/passport@11.x`. | Must upgrade all `@nestjs/*` runtime packages to `12.6.3`, `@nestjs/config@12.1.1`, `@nestjs/cli@12.0.15`, and matching `@nestjs/jwt`/`@nestjs/passport`. |
| **Audit Clearance** | `@nestjs/platform-express@11.2.12` (> `11.1.14`) and `@nestjs/config@4.0.4` (> `4.0.3`) clear the runtime `body-parser`/`multer`/`lodash` High advisories; `@nestjs/cli@11.0.16` remains flagged as build CLI. | Clears **all** NestJS runtime + `@nestjs/cli` (`glob`, `picomatch`, `tmp`) High advisories. |
| **Express / Middleware / WS** | NestJS 11 uses Express v5 by default if `express@5` is installed (or Express 4 if pinned); wildcard route syntax (`*` → `*splat`) and `InputSanitizerMiddleware` / `rawBody: true` / `BedGateway` must be tested. | Express v5 path-matching & `Multer` v2 `FileInterceptor` behavior must be verified across `AttachmentController` and `AuthController`. |

- **Recommendation:** Upgrade the NestJS suite **atomically** (never mix NestJS 10/11/12 packages). **NestJS 12 (`12.6.3` + `@nestjs/config@12.1.1` + `@nestjs/cli@12.0.15`)** is recommended if full `npm audit` High clearance is required; **NestJS 11 (`11.2.12` + `@nestjs/config@4.0.4`)** is the lower-risk intermediate step for runtime-only CVEs.

---

## 5. Package Compatibility Matrix & Upgrade Order

1. **Step 1 (Backend NestJS Cohort):** Upgrade all `@nestjs/*` packages in `apps/api/package.json` atomically (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/testing`, `@nestjs/config`, `@nestjs/cli`, `@nestjs/jwt`, `@nestjs/passport`). Verify Express/Multer/`rawBody: true`/`HospitalTenantGuard`/`BedGateway`.
2. **Step 2 (Frontend Next.js):** Remove `swcMinify: true` in `apps/web/next.config.js`, update `apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx` for async `params` if needed, and upgrade `next` in `apps/web/package.json` (`15.5.29` → `16.4.6`) while keeping `react@18.3.1`.
3. **Step 3 (Python ML Service):** Pin exact versions in `services/ml-forecasting/requirements.txt` and run `pip-audit`.

---

## 6. Required Regression Tests & Rollback Strategy

- **Verification Gates (after each step):** `npm run typecheck --workspace=@medinexa/api`, `npm run typecheck --workspace=@medinexa/web`, `npm run build --workspace=@medinexa/api`, `npm run build --workspace=@medinexa/web` (225 pages), `npm test --workspace=@medinexa/api` (all 387+ tests including P0/P1 security suite), and `npm audit --omit=dev`.
- **Functional & Security Regression Checklist:** Auth/JWT + TOTP reset, `HospitalTenantGuard`, RBAC, Payment signature + `rawBody` Stripe/Razorpay webhooks, Socket.IO `/events` room isolation, `AttachmentController` `FileInterceptor` uploads, `Patient360`, LocationIQ, Pharmacy, Lab, Bed Management, Light/Dark mode.
- **Rollback Strategy:** Perform upgrades on a dedicated feature branch; keep `package-lock.json` committed prior to each step so `git checkout -- package.json apps/*/package.json package-lock.json && npm ci` restores the exact verified baseline immediately.

