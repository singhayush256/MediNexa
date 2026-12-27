# MediNexa Canonical Engineering Audit, Issue Register & Release Verification Record

> **Branch:** `startup/production-hardening`  
> **Base Commit:** `15596e4` (`main`)  
> **Last Updated:** 2026-12-11  
> **Status:** Phase 0 — Initial Repository Inspection & Baseline Audit Complete (Awaiting Plan Review)

---

## 1. Current Repository State

| Item | Observed State |
|------|---------------|
| Active Branch | `startup/production-hardening` |
| Base `main` Head | `15596e4` — `feat(telemedicine): synchronize consultation payments, doctor notifications, and two-way WebRTC video controls` |
| Uncommitted Changes (Preserved) | `apps/web/app/dashboard/emergency/page.tsx` (65 insertions, 124 deletions — removes duplicate inner sidebar, moves station tabs to horizontal header) |
| Workspaces (`package.json`) | `apps/web`, `apps/api`, `packages/types`, `packages/validation`, `packages/config`, `database` |
| Additional Services | `services/ml-forecasting` (Python FastAPI) |
| Prisma Migrations (`database/prisma/migrations`) | 12 migrations (`20260818000000_init_medinexa` through `20261128000000_add_patient_code`) |
| Root Instructions | `AGENTS.md` created with all 18 standing rules and approval gate |

---

## 2. Canonical Issue Register

| ID | Severity | Area | File Path & Line Reference | Observed Root Cause / Risk | Status |
|----|----------|------|---------------------------|----------------------------|--------|
| **SEC-01** | High | Auth / Tenant Guard / WebSocket | `apps/api/src/common/guards/hospital-tenant.guard.ts:13`, `apps/api/src/bed/events/bed.gateway.ts:92`, `apps/api/src/auth/auth.module.ts:27,32`, `apps/api/src/auth/strategies/jwt.strategy.ts:18,25` | Hardcoded dev JWT secret string (`medinexa-dev-jwt-secret-key-change-in-production-day2`) is duplicated across 4 files; `hospital-tenant.guard.ts` must be verified to fail closed in production/staging without fallback. | Open |
| **SEC-02** | Critical | Patient Portal / Tenant & Care Isolation | `apps/api/src/patient-portal/patient-portal.service.ts:70-86` | `resolvePatientId()` allows staff/admin to resolve any `requestedPatientId` via `findFirst()` without checking facility ownership or clinical relationship, and falls back to `firstPatient` if `DEMO_MODE === 'true'`. | Open |
| **SEC-03** | High | ML Service Auth & CORS | `services/ml-forecasting/main.py:19-25,59-85` | FastAPI service sets `allow_origins=["*"]` with `allow_credentials=True` and exposes `/forecast` without service-to-service authentication. | Open |
| **PAY-01** | High | Payment & Webhook Persistence | `apps/api/src/payments/payment.service.ts:41-52`, `apps/api/src/subscriptions/subscriptions.service.ts:516,561,598` | `pendingOrders` (`PaymentService`) and `processedWebhookEvents` (`SubscriptionsService`) are stored in process memory (`Map`/`Set`), causing data loss on restart/multi-instance scaling; `PaymentController` also lacks a signed Razorpay webhook endpoint for clinical payments. | Open |
| **ENV-01** | High | Demo vs Production Boundary (Frontend) | `apps/web/lib/hospital-canonical-data.ts`, `demo-portals.ts`, `demo-patients.ts` (imported in 30+ `apps/web/app/dashboard/*`, `portal/*`, `super-admin/*` files) | Production UI pages import canonical/demo data helpers directly as fallbacks, risking silent display of synthetic staff/patients/metrics in production when an API errors or returns empty. | Open |
| **OPS-01** | Medium | Environment & DB Connectivity | Local workspace | External PostgreSQL (Neon) and Redis availability from CI/local must be verified or explicitly recorded as blockers when unreachable. | Open |

---

## 3. Proposed Phased Implementation Plan (For Review)

> Per standing rules, **no changes** to authentication, authorization, database migrations, clinical logic, payments, or deployment configuration will be executed until this plan is reviewed and approved.

- **Phase 1 — Baseline Verification & Environment Hygiene (Non-Invasive):**
  - Run `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, and Prisma `migrate status` / `validate` to establish a verified baseline in this record.
  - Decide on preserving/committing the existing `apps/web/app/dashboard/emergency/page.tsx` change on `startup/production-hardening`.
- **Phase 2 — Authentication, Tenant Isolation & ML Service Security (`SEC-01`, `SEC-02`, `SEC-03`):**
  - Centralize JWT secret resolution with fail-closed production/staging validation (remove hardcoded dev fallback from `hospital-tenant.guard.ts` and `bed.gateway.ts` in production).
  - Enforce facility/care-relationship authorization in `PatientPortalService.resolvePatientId()` and block `DEMO_MODE` fallbacks in production.
  - Restrict CORS origins and add shared-secret/API-key verification between NestJS and `services/ml-forecasting`.
- **Phase 3 — Payment & Webhook Durability (`PAY-01`):**
  - Persist `pendingOrders` and `processedWebhookEvents` in PostgreSQL/Redis (backward-compatible Prisma migration if a new table/model is needed) and add a signed Razorpay webhook handler on `PaymentController`.
- **Phase 4 — Strict Demo/Production UI Isolation (`ENV-01`):**
  - Gate all `hospital-canonical-data.ts`, `demo-portals.ts`, and `demo-patients.ts` fallbacks behind an explicit non-production/demo environment flag (`NEXT_PUBLIC_ENABLE_DEMO === 'true'`) so production UIs display genuine API errors/empty states instead of synthetic data.
- **Phase 5 — Release Verification & Rollback Readiness:**
  - Full lint, typecheck, build, migration check, and automated security/regression test run, followed by diff review and rollback documentation.

---

## 4. Release Verification Record

| Check | Date | Result | Notes |
|-------|------|--------|-------|
| Initial Inspection (`git status`, file/migration inventory) | 2026-12-11 | Completed | Branch `startup/production-hardening`, `emergency/page.tsx` unstaged change preserved |
| Read-Only Technical Audit (`docs/audit/*`) | 2026-12-11 | Completed | 16 issues (`AUD-001`–`AUD-016`) documented; `440/440` baseline tests |
| Phase 1 (`P0` Security & Env Hardening: `AUD-001`, `AUD-002`, `AUD-003`, `AUD-005`, partial `AUD-004`) | 2026-12-11 | **Verified** | `nest build` (0), `eslint` (0), `web tsc --noEmit` (0), `npm test --workspace=@medinexa/api` (**447/447 passed**). |
| Phase 1 Enterprise Auth, RBAC, Cookie/CSRF, WebSocket & Demo Hardening (`AUD-006`, `docs/security/ENTERPRISE_SECURITY_HARDENING_RECORD.md`) | 2026-12-11 | **Verified** | `nest build` (0), `npm test --workspace=@medinexa/api` (**454/454 passed across 143 suites**). |
| Phase 2 (`P1` Durability, ML Service Auth, Demo/Prod Boundary & ABDM Fix: `AUD-007`–`AUD-010`) | 2026-12-11 | **Verified** | `nest build` (0), `npm test --workspace=@medinexa/api` (**458/458 passed across 144 suites**). |
| Phase 2 Database Integrity & Backend Architecture Stabilization (`AUD-011`, `docs/database/PHASE2_MIGRATION_AND_ARCHITECTURE_PLAN.md`) | 2026-12-11 | **Verified (Local Harness)** | `nest build` (0), `eslint` (0), `web tsc --noEmit` (0), `npm test --workspace=@medinexa/api` (**464/464 passed across 145 suites**). Live PostgreSQL disposable DB execution blocked locally (`psql`/`docker` absent). |
| Phase 3 (`P1/P2` CI/CD, Malware Scanner & Session Hardening: `AUD-012`–`AUD-014`) | 2026-12-11 | **Verified** | `.github/workflows/ci.yml` created, `ignoreDuringBuilds: false`, ClamAV/HTTP AV scanning implemented, `401`/`403` stale session cleared; `nest build` (0), `eslint` (0), `web tsc` (0), `npm test --workspace=@medinexa/api` (**467/467 passed across 146 suites**). |

---

## 5. Rollback Procedures

- All hardening work is isolated on branch `startup/production-hardening`. `main` remains untouched at `15596e4`.
- Any phase can be reverted cleanly via `git revert <commit>` on `startup/production-hardening` without affecting production deployments.


---

## Phase 3: End-to-End Hospital Operations & Clinical Workflow Verification (2026-12-11)

### Root Causes & Defects Fixed
1. **EHR Clinical Sign-Off Role Boundary (`apps/api/src/ehr/ehr.service.ts`):** `signNote` and `amendNote` only blocked `RoleCode.PATIENT`, allowing non-clinical roles (`RECEPTIONIST`, `PHARMACY_STAFF`, `LAB_STAFF`) to sign/amend clinical notes. Restricted both to `[DOCTOR, NURSE, HOSPITAL_ADMIN, MEDINEXA_ADMIN]`.
2. **Discharge Summary & Finalization Guardrails (`apps/api/src/discharge/discharge.service.ts`):** `createSummary` and `finalizeDischarge` lacked explicit clinician/admin role checks, and `createSummary` could fall back to `admission.admittedBy` (a `User.id`) or `admission.patientId` for `attendingDoctorId`. Enforced `[DOCTOR, HOSPITAL_ADMIN, MEDINEXA_ADMIN]` and resolved `attendingDoctorId` strictly via `DoctorProfile`.
3. **Pharmacy Transactionality, Negative Stock & Fabricated Analytics (`apps/api/src/pharmacy/pharmacy.service.ts`):**
   - Wrapped `dispenseMedication` in `prisma.$transaction` with atomic `stockQuantity: { gte: dispenseQuantity }` `updateMany` guard, `dispenseQuantity > 0` check, and over-dispense check (`totalDispensed <= item.quantity`).
   - Rejected negative `stockQuantity` in `adjustInventoryStock`.
   - Removed `medication.findFirst()` and `facility.findFirst()` fallbacks.
   - Removed fabricated analytics fallbacks (`|| 24`, `|| 185`, `12450.0`, `|| 85400.0`, hardcoded `topDispensedMedicines`) in `getAnalytics`.
4. **Cross-Tenant Clinical Fallbacks & Fabricated Alerts (`icu.service.ts`, `radiology.service.ts`, `referral.service.ts`, `command-center.service.ts`):**
   - Removed arbitrary `doctorProfile.findFirst()`, `patientProfile.findFirst()`, and `facility.findFirst()` fallbacks across `icu.service.ts`, `radiology.service.ts`, `referral.service.ts`, and `command-center.service.ts`.
   - Removed fabricated auto-seeded `executiveAlert` records in `CommandCenterService.getAlerts`.

### Verification Evidence (Post-Final-Edit)
- `npm run build --workspace=@medinexa/api` -> Exit 0
- `npm run lint --workspace=@medinexa/api` -> Exit 0
- `npm run lint --workspace=@medinexa/web` -> Exit 0 (0 errors, 20 pre-existing `@next/next/no-img-element` warnings)
- `npx tsc --noEmit -p apps/web/tsconfig.json` -> Exit 0
- `npm test --workspace=@medinexa/api` -> **471/471 passed across 147 suites** (including new `apps/api/test/phase3-e2e-clinical-workflows.spec.ts`)
- Updated matrix: `docs/audit/FEATURE_VERIFICATION_MATRIX.md`

### Remaining Blockers
- Local environment lacks `psql`/`docker` CLI and live disposable PostgreSQL; live DB constraint/concurrency tests and dual-browser WebRTC/portal E2E tests must be run in staging before production release.
- External NHA ABDM sandbox credentials and TURN server credentials (`WEBRTC_TURN_*`) remain unverified in this environment.

---

## Phase 4: Architectural Consolidation & Documentation Cleanup (2026-12-11)

### Changes Implemented
1. **Landing Page Claims & Illustrative Metrics (`AUD-016`, `apps/web/app/page.tsx`):**
   - Explicitly labeled hero/workstation preview statistics as **Illustrative Target Benchmarks** / **Diagnostic Support (Illustrative)**.
   - Replaced unverified NHA compliance claim on the ABDM feature card with accurate ABDM-ready workflow integration wording.
2. **Module Consolidation & Canonical Docs (`AUD-015`, `docs/architecture/MODULE_CONSOLIDATION_PLAN.md`):**
   - Mapped route ownership across `LabModule`/`LaboratoryModule`, `EmergencyModule`/`EmsModule`, and `Billing`/`Finance`/`RevenueCycle`/`PaymentModule` to preserve existing route contracts while avoiding duplicate business logic.
   - Consolidated canonical engineering documentation under `docs/`.

### Final Release Gate Status
- **Branch:** `startup/production-hardening` (unstaged local changes preserved; no `git add`, `commit`, `push`, or deployment commands executed).
- **Current Decision:** **NO-GO for Production** until staging verification passes for:
  1. Live PostgreSQL migration + concurrency/constraint tests on disposable/staging DB.
  2. Live Redis rate-limiting/session-revocation + ClamAV (`REQUIRE_MALWARE_SCAN=true`).
  3. Live TURN server (`WEBRTC_TURN_*`), Razorpay sandbox webhooks, and dual-browser WebRTC/Portal E2E walkthroughs.

---

## Phase 4 (Payment & SaaS Hardening): Production Payment, Financial Integrity & Subscriptions (2026-12-11)

### Database & Migration
- Added `PaymentOrder`, `PaymentWebhookEvent`, and `TaxConfiguration` models and extended `OrganizationSubscription` (`gracePeriodEnd`, `cancelledAt`, `cancellationReason`, `adminOverrideBy`, `adminOverrideReason`) in `database/prisma/schema.prisma`.
- Created backward-compatible additive migration `database/prisma/migrations/20261211160000_phase4_durable_payments_and_subscriptions/migration.sql`.
- Verified `npx prisma validate` and `npx prisma generate` (Exit 0).

### Code & Test Evidence
- Hardened `apps/api/src/payments/payment.service.ts` & `payment.controller.ts` (durable orders, server-authoritative pricing, `LIVE`/`TEST`/`DEMO` mode separation, official Razorpay Orders API, atomic conditional capture guard, durable webhook deduplication, partial refunds/credit notes, configurable tax rules, and `/payments/reconciliation`).
- Hardened `apps/api/src/subscriptions/subscriptions.service.ts` & `subscriptions.controller.ts` (unverified invoices remain `PENDING` / `PAST_DUE` rather than auto-`PAID`, 7-day grace period, non-blocking `patientEhrReadAccess: true` on expiration, and audited `MEDINEXA_ADMIN` override).
- Added `apps/api/test/phase4-payments-subscriptions.spec.ts` and documented architecture in `docs/payments/PHASE4_FINANCIAL_ARCHITECTURE.md`.

---

## Phase 5: Healthcare Data Protection, Medical Record Integrity & Private Storage (2026-12-11)

### Database & Migration
- Extended `FileAttachment` with `scanStatus`, `scannedAt`, `scanEngine`, `scanError`, `retentionUntil`, `legalHold`, `legalHoldReason` and added `DataSubjectRequest` in `database/prisma/schema.prisma`.
- Created additive migration `database/prisma/migrations/20261211170000_phase5_data_protection_and_quarantine/migration.sql`.

### Code & Privacy Hardening
- Hardened `apps/api/src/attachment/attachment.service.ts` & `attachment.controller.ts` (encounter/admission ownership checks, orphan storage cleanup, `QUARANTINED -> CLEAN` download gate, bounded signed-URL TTL, legal hold enforcement, audited break-glass access, and `Cache-Control: no-store, private` headers).
- Redacted raw ABHA numbers, patient names, filenames, allergens, and staff emails from standard logs in `abdm.service.ts`, `attachment.service.ts`, `emergency.service.ts`, `opd.service.ts`, `cdss.service.ts`, and `radiology.service.ts`.
- Added `apps/api/test/phase5-data-protection-privacy.spec.ts` and `docs/security/PHASE5_DATA_PROTECTION_AND_PRIVACY.md`.

---

## Phase 6: Clinical AI, ABDM, Telemedicine & High-Risk Feature Safety (2026-12-11)

### Code & Safety Hardening
- Removed fabricated `0.85` / `85%` AI abnormality findings in `apps/api/src/radiology/radiology.service.ts`.
- Added prompt-injection sanitization, identifier scrubbing, and production opt-in gating (`ENABLE_VALIDATED_CLINICAL_AI`) in `apps/api/src/ai/providers/medinexa-ai.provider.ts`.
- Prevented false `verifiedAt` ABHA verification without NHA gateway credentials in `apps/api/src/abdm/abdm.service.ts` (fails closed in production; returns `SANDBOX_UNVERIFIED` in non-prod).
- Added dual-consent `authorizeSessionRecording()` and explicit `DEGRADED_STUN_ONLY` + `fallbackOptions` in `apps/api/src/telemedicine/telemedicine.service.ts`.
- Removed fabricated `etaMinutes: 5/6` and simulated dispatch claims in `apps/api/src/emergency/emergency.service.ts` and `apps/api/src/health-score/emergency-guardian.service.ts`.
- Added `apps/api/test/phase6-high-risk-clinical-safety.spec.ts` and `docs/security/PHASE6_CLINICAL_AI_AND_SAFETY.md`.

---

## Phase 7: Frontend Architecture & Professional Healthcare UX Upgrade (2026-12-11)

### Changes Implemented
- **Design System & WCAG 2.2 AA (`apps/web/app/globals.css`, `apps/web/components/ui/`):** Added healthcare teal/blue/slate tokens, `:focus-visible` outlines, `prefers-reduced-motion` support, and reusable `Badge`, `StatusIndicator`, `LoadingSkeleton`, `EmptyState`, `ErrorRetryState`, `Pagination`, `Tabs`, and `RouteBoundaries`.
- **Route Boundaries & Server-Aware Auth (`apps/web/lib/auth-session.ts`, `/dashboard`, `/portal`, `/super-admin`):** Added `loading.tsx` and `error.tsx` boundaries across all three portals and updated `fetchAuthenticatedUser()` to validate `HttpOnly` cookie sessions via `/auth/me` with `credentials: 'include'`.
- **Documentation:** Created `docs/frontend/PHASE7_DESIGN_SYSTEM_AND_UX.md`.

---

## Phase 8: Public Website, Startup Branding, Trust & Lead Generation (2026-12-11)

### Changes Implemented
- **Homepage & Positioning (`apps/web/app/page.tsx`, `apps/web/app/layout.tsx`):** Updated hero headline to `"One platform. Better connected healthcare."` positioned for clinics and small-to-medium hospitals with `"Book a Demo"` and `"Explore Platform"` CTAs; removed unsupported percentages (`99.8%`, `92/100`, `86.4%`, `94.2%`, `99.9%`, `91.2%`, `4.9/5`) and `NABL` claims; added `Organization` & `SoftwareApplication` JSON-LD structured data.
- **Public Trust, Marketing & Support Pages:** Added shared `PublicHeader`/`PublicFooter` (`apps/web/components/public/PublicShell.tsx`) and `/platform`, `/security`, `/request-demo`, `/about`, `/contact`, `/faq`, `/status`.
- **SEO & Route Protection (`apps/web/app/robots.ts`, `apps/web/app/sitemap.ts`):** Restricted crawlers on `/dashboard/`, `/portal/`, `/super-admin/`, `/auth/`, `/api/`, `/unauthorized`; scoped `sitemap.xml` strictly to public routes.
- **Lead Capture API (`apps/api/src/public/public.controller.ts`, `public.service.ts`):** Added rate-limited `POST /public/demo-enquiry` with honeypot spam protection, consent validation, and `AuditEvent` persistence, verified by `apps/api/test/phase8-public-leads.spec.ts`.

---

## Phase 9: Production Infrastructure, Deployment, DevSecOps & Reliability (2026-12-11)

### Changes Implemented
- **Dependency-Aware Readiness (`apps/api/src/health/health.controller.ts`):** Updated `getReadiness()` to validate PostgreSQL, configured Redis, and private `supabase`/`r2` object storage, returning HTTP 503 (`status: 'not_ready'`) in production whenever any mandatory dependency is unconfigured or unavailable.
- **Startup Env Fail-Closed (`apps/api/src/common/utils/jwt-secret.util.ts`):** Expanded `validateProductionEnvironment()` to enforce `DIRECT_URL`, `JWT_REFRESH_SECRET` (≥32 chars), non-local `STORAGE_PROVIDER` credentials, `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`, and `DEMO_PAYMENT_MODE !== 'true'`.
- **Deployment & CI/CD (`render.yaml`, `apps/api/.env.example`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`):** Updated `DEMO_MODE=false` template default, added security/payment/TURN/AI env declarations, added Web build + `npm audit` + secret scan in CI, and added a manual-approval-gated `release.yml` workflow.
- **Runbooks & Tests:** Created `docs/ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md` and `apps/api/test/phase9-infra-readiness.spec.ts`.

---

## Phase 10: Indian Healthcare SaaS Privacy, Compliance & Commercial Readiness (2026-12-11)

### Deliverables Created
- `docs/compliance/PHASE10_COMPLIANCE_GAP_AND_EVIDENCE_MATRIX.md`: Evidence-based gap assessment across DPDP Act 2023 / DPDP Rules 2025, ABDM HDMP, Telemedicine Practice Guidelines 2020, CERT-In 2022, Clinical Establishments / NMC, CDSCO MDR 2017 (SaMD), and GST; Data Fiduciary vs. Processor mapping; and unresolved legal/clinical approvals.
- `docs/compliance/PHASE10_DRAFT_POLICIES_AND_AGREEMENTS.md`: Draft templates (marked for qualified legal/clinical review) for Privacy Notice, DPA, Customer Agreement/SLA, Terms of Service, Retention/Legal Hold, DSR, Breach Response, Vendor Assessment, Clinical AI Policy, and Telemedicine Consent.
- `docs/compliance/PHASE10_COMMERCIAL_OPERATIONS_AND_ONBOARDING.md`: End-to-end commercial enquiry, verified facility onboarding, subscription lifecycle, PHI-free analytics, support escalation, and offboarding/export checklist.
- **Technical Implementation Added:**
  - `GET /patient-portal/data-requests`, `POST /patient-portal/data-requests` (`DataSubjectRequest` persistence + `AuditEvent`), and `POST /patient-portal/grievances` (`GRV-*` reference + `AuditEvent`) in `apps/api/src/patient-portal/`.
  - `GET /public/demo-enquiries` (`MEDINEXA_ADMIN` / `SUPER_ADMIN` only) in `apps/api/src/public/`.
  - Automated tests in `apps/api/test/phase10-compliance-commercial.spec.ts`.

---

## Phase 11: Independent QA, Security Regression, Performance & Reliability Testing (2026-12-11)

### Key Findings & Final Gate
- Independently reproduced full API & Web builds, ESLint, TypeScript, and **498 / 498** API tests across **154 suites** (`apps/api/test/phase11-qa-security-reliability.spec.ts` expanded to 9 independent tests, including fail-closed checks replacing remaining `findFirst()` fallbacks in `blood-bank`, `billing`, `appointment`, and `command-center`).
- Discovered and fixed a concurrent `verifyPayment()` transaction ordering defect in `apps/api/src/payments/payment.service.ts` (moved atomic `PaymentOrder` capture claim before `billingInvoice.create()`).
- Published `docs/qa/PHASE11_TEST_STRATEGY.md` and `docs/qa/PHASE11_FINAL_QA_REPORT.md`.
- **Final Release Decision:** **NO-GO for Production** until `BLOCKED` / `NOT VERIFIED` staging gates (live PostgreSQL `migrate deploy` + PITR restore drill, live Redis/ClamAV/TURN/Razorpay sandbox, and multi-role browser E2E) pass in an isolated staging environment.

---

## Codebase Cleanup & Documentation Audit (2026-12-27)

### Summary of Changes (Uncommitted on Branch `cleanup/codebase-and-docs`)
- **Backup & Git Isolation:** Created external backup at `C:\Users\Tushar\OneDrive\Desktop\MediNexa-main-backup-2026-12-27`, initialized local Git baseline on `main` (`a8e7bc6`), and isolated all edits on `cleanup/codebase-and-docs` without committing or pushing.
- **Documentation Consolidation:** Consolidated unique environment setup, security matrix, RBAC/route testing, workflow architecture, production incident history, backup/deployment runbooks, and operations guides under `docs/` (indexed in [`docs/README.md`](./README.md)), moved 4 security specs into `docs/security/`, repaired 8 `file://` links in `docs/frontend/PHASE7_DESIGN_SYSTEM_AND_UX.md`, and removed 125 redundant root reports plus 5 outdated stub docs (`86` `.md` files retained repo-wide; `0` broken local Markdown links).
- **Dead Code & Duplicate Assets Removed:** Removed confirmed unreferenced stub providers, superseded utility, unused `medication` module, 10 unused DTOs, 2 orphaned web prototypes (`EmergencyGuardianFloatingSOS.tsx`, `pdf-engine.ts`), and duplicate root `public/showcase/` assets; removed unused `AwsS3Provider` import from `apps/api/src/storage/storage.module.ts`.

### Verification Results (Post-Cleanup)
- `npm run build --workspace=@medinexa/types` & `@medinexa/validation`: Passed (Exit `0`).
- `npx prisma validate --schema=database/prisma/schema.prisma`: Passed (Exit `0`, with `DATABASE_URL` and `DIRECT_URL` set).
- `node scripts/verify-route-security.mjs`: Passed (`226` frontend routes, `67` API controllers, `107` permissions).
- `npm run lint --workspace=@medinexa/api` & `@medinexa/web`: Passed (`0` errors; `20` pre-existing `@next/next/no-img-element` warnings in Web).
- `npm run typecheck --workspace=@medinexa/api` & `@medinexa/web`: Passed (Exit `0`).
- `npm run build --workspace=@medinexa/api` & `npm run build --workspace=@medinexa/web`: Passed (`232/232` Next.js static pages generated).
- `npm test --workspace=@medinexa/api`: Passed (`520 / 520` tests across `160` suites, `0` failed, `0` skipped; isolated in-memory/mocked Prisma harnesses).
- `python -m py_compile services/ml-forecasting/main.py services/ml-forecasting/forecaster.py`: Passed (Exit `0`).

### Remaining Blockers & Rollback Procedure
- **Unresolved Production / Security Blockers (Unchanged Outside Approval Gate):** Live PostgreSQL/Redis/Storage/Razorpay staging smoke validation not run locally; `apps/api/src/radiology/radiology.service.ts` (`MEDINEXA_ADMIN` fallback UUID) and `facility.findFirst()` fallbacks noted in `docs/release/FULL_PROJECT_AUDIT.md` remain for gated remediation; `apps/web/next.config.js` retains `eslint.ignoreDuringBuilds: true` due to Next.js 14 vs ESLint 9 flat config incompatibility; unapproved cleanup candidates (unused locals/imports, unused npm packages `otplib`/`react-hook-form`/`prettier`, `PermissionGuard.tsx`, `use-api-query.ts`, and 6 unused `components/ui/*` primitives) remain untouched.
- **Rollback Procedure:** Discard uncommitted changes on `cleanup/codebase-and-docs` with `git checkout -- . && git clean -fd` (or switch back to baseline commit `a8e7bc6` on `main`), or restore directly from the external backup snapshot `C:\Users\Tushar\OneDrive\Desktop\MediNexa-main-backup-2026-12-27`.
