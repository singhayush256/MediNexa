# MediNexa Staging Environment Deployment Plan

**See also:** [Infrastructure, DevSecOps & Reliability Runbook](../ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md) and [Environment Setup Guide](../setup/environment-setup.md)

---

## 1. Staging Infrastructure Components

- **Frontend Web (`apps/web`):** Vercel Preview/Staging project (Next.js 14 App Router)
- **Backend API (`apps/api`):** Render Staging Web Service (`NODE_ENV=staging`, `/api/v1` REST + `/events` Socket.IO)
- **PostgreSQL:** Dedicated isolated Neon Staging database with PITR enabled
- **Cache & Rate Limiting:** Dedicated Staging Upstash Redis instance (`rediss://...`)
- **Object Storage:** Private staging bucket (`medinexa-vault-staging`) via Supabase Storage or Cloudflare R2
- **AV & Media:** Managed ClamAV (`CLAMAV_HOST`, `REQUIRE_MALWARE_SCAN=true`), Razorpay test keys (`rzp_test_*`), LiveKit & TURN server credentials

---

## 2. Mandatory Environment Isolation Rules

1. Staging **must** use completely separate databases, Redis instances, storage buckets, Razorpay test keys, and JWT secrets from both production and local development.
2. `DEMO_MODE` and `DEMO_PAYMENT_MODE` should be `false` in staging integration verification (use synthetic test accounts only — never real patient PHI).
3. `CORS_ORIGIN` must explicitly whitelist the staging frontend origin without wildcards.

---

## 3. Build, Migration & Startup Commands

```bash
# Build shared packages & backend
npm ci
npm run build --workspace=@medinexa/types
npm run build --workspace=@medinexa/validation
npx prisma generate --schema=./database/prisma/schema.prisma
npx prisma validate --schema=./database/prisma/schema.prisma
npm run build:api

# Apply forward-only migrations and start API
npm run db:migrate:deploy
node apps/api/dist/main.js

# Build and run frontend
npm run build:web
npm run start --workspace=@medinexa/web
```

---

## 4. Staging Smoke & Integration Gates

1. Verify `GET /api/v1/health/ready` returns HTTP `200` (DB, Redis, and storage connected).
2. Run `node scripts/verify-route-security.mjs` and `npm test --workspace=@medinexa/api`.
3. Execute multi-role browser E2E walkthroughs (Patient, Doctor, Nurse, Reception, Pharmacist, Lab, Hospital Admin, Super Admin) using synthetic fixtures only.
4. Execute isolated PITR backup/restore verification before promoting any release to production.
