# MediNexa — Baseline Verification & Test Results

> **Executed:** 2026-12-11 (Read-Only Audit Phase)  
> **Branch:** `startup/production-hardening`

---

## 1. Command Execution Summary

| Check | Command | Exit Code | Result |
|-------|---------|-----------|--------|
| **API Test Suite** | `npm test --workspace=@medinexa/api` | `0` | **440 / 440 passed** across **138 suites** (`0 failed`, `0 skipped`, `3755.68ms`). Uses isolated in-memory Prisma harnesses; does not test live PostgreSQL/Redis. |
| **API ESLint** | `npm run lint --workspace=@medinexa/api` | `0` | Passed cleanly (`API_LINT_EXIT=0`). |
| **Web TypeScript** | `npx tsc --noEmit -p apps/web/tsconfig.json` | `0` | Passed with 0 type errors (`WEB_TSC_EXIT=0`). |
| **Prisma Schema Validate** | `npx prisma validate --schema=database/prisma/schema.prisma` | `1` | **Failed (`P1012`)**: `Environment variable not found: DIRECT_URL` in local shell. |
| **Production Dependency Audit** | `npm audit --omit=dev --json` | `1` | **31 vulnerabilities**: `2 critical` (`next`, `cross-spawn`), `14 high`, `12 moderate`, `3 low`. |
| **Redacted Secret Scan** | `git grep -n -E "..." -- ":!*.md"` | `1` (no matches) | **0 matches** for private keys, AWS keys, GitHub tokens, or live Razorpay/Stripe keys in tracked non-markdown files. |
| **CI/CD Check** | `Test-Path .github/workflows` | `False` | **Missing:** No GitHub Actions CI/CD workflows exist. |

---

## 2. Unverified External Integrations (Environment Blockers)

The following external services were **not** exercised in this local read-only audit and remain unverified against live credentials:
- PostgreSQL (Neon) & Prisma `migrate status` / `migrate deploy` (no `DIRECT_URL`/`DATABASE_URL` connectivity locally)
- Redis rate-limiter cluster connectivity
- Supabase Storage / Cloudflare R2 live buckets
- Razorpay live/sandbox API & webhooks
- ClamAV / malware scanning daemon
- NHA ABDM Sandbox/Production APIs
- Live two-device WebRTC TURN traversal
