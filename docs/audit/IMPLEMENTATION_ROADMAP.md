# MediNexa — Prioritized Production Hardening Implementation Roadmap

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Governance:** Every phase modifying auth, authorization, DB migrations, clinical logic, payments, or deployment requires explicit plan approval per `AGENTS.md`.

---

## Phase 1 — Critical Security & Deployment Blockers (`P0`)
- **Goal:** Eliminate all production launch blockers before any staging/production promotion.
- **Items:**
  1. `AUD-001`: Set `DEMO_MODE: "false"` in `render.yaml` and isolate demo deployments from production.
  2. `AUD-002`: Fix `PatientPortalService.resolvePatientId()` to enforce facility + clinical care-relationship verification and remove `firstPatient` fallback in production.
  3. `AUD-005`: Add patient-to-facility ownership check in `AttachmentService.uploadAttachment()` before storage upload.
  4. `AUD-003`: Remove `findFirst()` doctor/facility fallbacks in `ClinicalCopilotService` and mark SOAP/summary output with explicit clinician-review-required state.
  5. `AUD-004`: Upgrade `next`, `@nestjs/*`, `socket.io`, `multer`, `ws`, and resolve critical/high `npm audit` findings.

## Phase 2 — Secret Hygiene, Payment Durability & ML Service Security (`P1`)
- **Goal:** Ensure stateless horizontal scaling, fail-closed auth, and protected internal services.
- **Items:**
  1. `AUD-006`: Consolidate JWT secret validation into a single fail-closed config helper; remove hardcoded fallback strings.
  2. `AUD-007`: Persist `pendingOrders` and `processedWebhookEvents` in PostgreSQL/Redis (backward-compatible Prisma migration) and add signed `/payments/webhooks/razorpay`.
  3. `AUD-008`: Lock down `services/ml-forecasting/main.py` CORS and require service-to-service authentication.
  4. `AUD-009`: Gate all `apps/web` canonical/demo fallbacks behind `NEXT_PUBLIC_DEMO_MODE === 'true'`.
  5. `AUD-010`: Remove hardcoded ABDM fallback UUID and clearly label ABDM local simulation status.

## Phase 3 — Database Hygiene, CI/CD & Malware/Session Hardening (`P1/P2`)
- **Goal:** Automate quality gates and harden clinical storage/browser sessions.
- **Items:**
  1. `AUD-011`: Reconcile `PrismaService.ensureDatabaseSchema()` into Prisma migrations and remove runtime DDL.
  2. `AUD-012`: Remove `ignoreDuringBuilds: true` in `next.config.js` and add `.github/workflows/ci.yml` (lint, typecheck, build, test, `prisma validate`, `npm audit`).
  3. `AUD-013` & `AUD-014`: Integrate ClamAV in staging/prod (`REQUIRE_MALWARE_SCAN=true`), migrate JWTs to `HttpOnly` cookies, and tighten CSP.

## Phase 4 — Architectural Consolidation & Documentation Cleanup (`P2/P3`)
- **Goal:** Improve long-term maintainability and commercial polish.
- **Items:**
  1. `AUD-015`: Consolidate overlapping modules (`Lab`/`Laboratory`, `Billing`/`Finance`/`RevenueCycle`/`Payments`, `Emergency`/`Ems`) and split 1,500–4,300 line files.
  2. `AUD-016`: Label illustrative landing-page metrics and archive legacy root `MEDINEXA_*.md` reports under `docs/archive/`.

---

## Final Release Gate Recommendation

- **Current Decision:** **NO-GO** until **Phase 1 (`AUD-001`–`AUD-005`)** and **Phase 2 (`AUD-006`–`AUD-010`)** are implemented, verified with passing automated tests + `npm audit`, and live PostgreSQL/Redis/Storage/Payment smoke tests pass in staging.
