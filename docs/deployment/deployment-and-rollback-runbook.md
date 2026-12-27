# MediNexa Deployment, Domain & Rollback Runbook

**Platforms:** Vercel (`apps/web`, [`vercel.json`](../../vercel.json)) and Render (`apps/api`, [`render.yaml`](../../render.yaml))  
**CI/CD Workflows:** [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) and [`.github/workflows/release.yml`](../../.github/workflows/release.yml)

---

## 1. Authoritative Production Endpoints & Domain Configuration

- **Frontend Domain:** `https://medinexa-medicalweb.vercel.app` (centralized in `apps/web/lib/domain-config.ts`)
- **Backend API Gateway:** `https://medinexa-duplicate-api.onrender.com/api/v1` (centralized in `apps/api/src/common/utils/domain-config.util.ts`)
- **CORS Allowlist (`apps/api/src/common/utils/cors-origin.util.ts`):** Exact normalized origin matching via `CORS_ORIGIN` and `normalizeOrigin()`. Wildcards (`*`) with credentials are rejected, and disallowed origins receive no `Access-Control-Allow-Origin` header without throwing HTTP 500.
- **Health Probes:**
  - Liveness: `GET /api/v1/health/liveness`
  - Readiness: `GET /api/v1/health/ready` (returns HTTP `503` in production if PostgreSQL, configured Redis, or private storage is unavailable)

---

## 2. Pre-Deployment Verification Gates

```bash
npm run build --workspace=@medinexa/types
npm run build --workspace=@medinexa/validation
npx prisma generate --schema=database/prisma/schema.prisma
npx prisma validate --schema=database/prisma/schema.prisma
node scripts/verify-route-security.mjs
npm run lint --workspace=@medinexa/api
npm run lint --workspace=@medinexa/web
npm run typecheck --workspace=@medinexa/api
npm run typecheck --workspace=@medinexa/web
npm run build --workspace=@medinexa/api
npm test --workspace=@medinexa/api
npm run build --workspace=@medinexa/web
```

---

## 3. Controlled Release Sequence

1. Merge approved PR to `main` after `MediNexa CI / verify` passes.
2. Trigger `.github/workflows/release.yml` for `staging` first:
   - Generates Prisma client and validates schema.
   - Applies additive backward-compatible migrations via `npx prisma migrate deploy --schema=database/prisma/schema.prisma`.
   - Verifies `/api/v1/health/ready` returns HTTP `200`.
3. Require manual reviewer approval on GitHub Environment `production` before deploying production migrations or backend/frontend builds.
4. Confirm `DEMO_MODE=false`, `DEMO_PAYMENT_MODE=false`, `STRICT_PRODUCTION_ENV=true`, `REQUIRE_MALWARE_SCAN=true`, and `ENABLE_VALIDATED_CLINICAL_AI=false` in production Render configuration.

---

## 4. Post-Deployment Smoke Checks

```bash
# 1. Readiness probe
curl -fsS https://medinexa-duplicate-api.onrender.com/api/v1/health/ready

# 2. CORS preflight accepts official frontend and rejects untrusted origins
curl -I -s -X OPTIONS -H "Origin: https://medinexa-medicalweb.vercel.app" \
  https://medinexa-duplicate-api.onrender.com/api/v1/bed-availability/live
```

---

## 5. Emergency Rollback Procedure

### Application Rollback
- **Vercel (Frontend):** Vercel Dashboard -> Deployments -> select previous healthy deployment -> **Instant Rollback**.
- **Render (Backend):** Render Dashboard -> Service -> Deploys -> select previous verified commit/deploy -> **Rollback** (or `git revert <commit>` on the release branch).

### Database & Feature Kill-Switches
- Never run `prisma migrate reset` or destructive `DROP` commands on production/staging data.
- Because hardening migrations are additive and backward-compatible, prior API binaries remain compatible; for severe DB issues, restore a Neon PITR snapshot to an isolated branch first.
- Emergency env kill-switches: `ENABLE_VALIDATED_CLINICAL_AI=false`, `REQUIRE_MALWARE_SCAN=true`, `DEMO_MODE=false`.
