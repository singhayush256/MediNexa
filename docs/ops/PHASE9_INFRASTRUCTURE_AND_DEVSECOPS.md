# MediNexa — Phase 9 Production Infrastructure, DevSecOps & Reliability Runbook

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Scope:** Always-on architecture, isolated environments, CI/CD gates, backup/DR, incident response, and operational cost model.

## 1. Environment Isolation & Infrastructure Inventory

| Environment | Frontend (Vercel) | Backend API (Render) | Database (Neon PostgreSQL) | Cache (Upstash Redis) | Private Storage | Payments |
|---|---|---|---|---|---|---|
| **Development** | `localhost:3000` | `localhost:3001` | Local / Dev Neon branch | In-memory or Dev Redis | Local / Dev bucket | `DEMO` / `rzp_test_*` |
| **Demo** | Isolated Demo Vercel project | Isolated Demo API (`DEMO_MODE=true`) | Isolated Demo DB | Demo Redis | Demo bucket | `DEMO` only (`DEMO_ORD_`) |
| **Staging** | Staging Vercel preview | Staging Render Web Service (`NODE_ENV=staging`) | Staging Neon DB | Staging Upstash Redis | Staging `medinexa-vault-staging` | Razorpay `rzp_test_*` |
| **Production** | Production Vercel (`Always-On` Edge) | Render Standard+ (`Always-On`, zero cold-start) | Production Neon (PITR enabled) | Production Upstash TLS | Production `medinexa-vault-prod` | Razorpay `rzp_live_*` |

## 2. Environment Variable Reference (No Secret Values)
- **Core:** `NODE_ENV`, `PORT`, `API_PREFIX`, `CORS_ORIGIN`, `FRONTEND_URL`
- **Database:** `DATABASE_URL` (pooled), `DIRECT_URL` (unpooled migrations)
- **Auth & Crypto:** `JWT_SECRET` (≥32 chars), `JWT_REFRESH_SECRET` (≥32 chars), `TOTP_ENCRYPTION_KEY`, `JWT_EXPIRES_IN`
- **Redis & Limits:** `REDIS_URL`, `RATE_LIMIT_TTL_SECONDS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX`
- **Storage & AV:** `STORAGE_PROVIDER` (`supabase`|`r2`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `CLOUDFLARE_R2_*`, `REQUIRE_MALWARE_SCAN=true`, `CLAMAV_HOST`, `CLAMAV_PORT`
- **Payments:** `DEMO_MODE=false`, `DEMO_PAYMENT_MODE=false`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Telemedicine & AI:** `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`, `ENABLE_VALIDATED_CLINICAL_AI=false`

## 3. Branch Protection & Mandatory Review Recommendations
1. Protect `main` on GitHub:
   - Require Pull Request before merging (minimum 1 approving code-owner review).
   - Require status checks to pass (`MediNexa CI / verify`).
   - Block force pushes and branch deletions.
2. Require GitHub Environment (`production`) manual reviewer approval in `.github/workflows/release.yml` before `prisma migrate deploy` or production promotion.

## 4. Deployment & Rollback Runbook
1. **Deploy:** Merge PR to `main` -> CI (`verify`) passes -> trigger `release.yml` on `staging` -> verify `/api/v1/health/ready` returns HTTP 200 -> approve `production` environment -> `prisma migrate deploy` -> deploy API & Web.
2. **Rollback:**
   - **Application:** Roll back Render deployment to previous healthy artifact / Vercel instant rollback to previous deployment.
   - **Database:** Because all Phase 2–9 migrations are additive/backward-compatible, the prior API artifact can run safely without destructive `DROP` rollbacks; if needed, restore Neon PITR snapshot to an isolated recovery branch first.

## 5. Disaster Recovery & Isolated Restoration Drill
- **RPO Target:** ≤ 5 minutes via Neon PostgreSQL Point-in-Time Recovery (PITR).
- **RTO Target:** ≤ 60 minutes.
- **Quarterly Restoration Drill:** Restore latest production snapshot into an **isolated** staging Neon branch, run `prisma migrate status`, verify row counts & checksums on `billing_invoices`, `file_attachments`, and `clinical_encounters`, and verify private R2/Supabase bucket replication.

## 6. Incident Response Plan
1. **Triage & Containment (0–15m):** Rotate compromised `JWT_SECRET` / API keys, revoke refresh tokens (`user_refresh_tokens`), or toggle `REQUIRE_MALWARE_SCAN` / `ENABLE_VALIDATED_CLINICAL_AI=false`.
2. **Evidence Preservation:** Export `audit_events`, `attachment_audits`, and `payment_webhook_events` without exposing PHI in external tickets.
3. **Recovery & Postmortem:** Verify `/api/v1/health/ready`, notify affected facility admins if PHI exposure occurred, and document root cause.

## 7. Monthly Operational Cost Model (Estimated Baseline)
| Service | Tier (Small-to-Medium Hospital Launch) | Estimated Monthly Cost (USD) |
|---|---|---|
| Vercel Pro (Web Frontend) | Pro (1 seat) | \$20 |
| Render Web Service (Always-On API) | Standard (2 GB RAM) | \$25 |
| Neon PostgreSQL (PITR + Pooled) | Launch / Scale | \$19–\$69 |
| Upstash Redis (TLS Rate Limit + Session) | Pay-as-you-go / Fixed | \$10 |
| Cloudflare R2 / Supabase Private Storage | 100 GB Vault + Ops | \$5–\$25 |
| Managed ClamAV + TURN + Error Monitoring | Small VM / Metered | \$20–\$50 |
| **Estimated Total Baseline** | **Always-On Production** | **~\$99–\$199 / month** |
