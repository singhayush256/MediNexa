# MediNexa — Phase 4 Module Consolidation & Documentation Plan (`AUD-015`, `AUD-016`)

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`

## 1. Overlapping API Modules (`AUD-015`)
Inspection of `apps/api/src/app.module.ts` confirms the following overlapping module pairs currently expose **distinct** HTTP route prefixes consumed by existing frontend/portal views:

| Module Pair | Controller Route Prefixes | Consolidation Strategy (Zero-Breakage) |
|---|---|---|
| `LabModule` & `LaboratoryModule` | `LabController` (`@Controller()`, `/encounters/:id/lab-orders`, `/lab/results/:id/verify`) vs `LaboratoryController` (`@Controller('lab')`) | Keep both route prefixes active during transition; share `ClinicalAlert` / facility-isolation services and route new diagnostic features exclusively through `LaboratoryModule`. |
| `EmergencyModule` & `EmsModule` | `EmergencyController` (`@Controller('emergency')`) vs `EmsController` (`@Controller('ems')`) | Preserve `/emergency/*` and `/ems/*` routes for backward compatibility; share underlying `AmbulanceDispatch` & `BedGateway` telemetry. |
| `BillingModule`, `FinanceModule`, `RevenueCycleModule`, `PaymentModule` | `/billing/*`, `/finance/*`, `/revenue-cycle/*`, `/payments/*` | `PaymentService` owns Razorpay order creation, webhook verification, and idempotent settlement; billing/finance modules read canonical `Invoice` and `Payment` tables. |

## 2. Landing Page & Legacy Root Documentation (`AUD-016`)
- Updated `apps/web/app/page.tsx` so hero/workstation preview statistics are explicitly labeled **Illustrative Target Benchmarks** / **Diagnostic Support (Illustrative)** and removed unverified NHA compliance claims from the ABDM feature card.
- Canonical audit, security, database, and release documentation now lives under `docs/`:
  - `docs/ENGINEERING_AUDIT_AND_RELEASE_RECORD.md`
  - `docs/audit/MASTER_AUDIT.md`, `ISSUE_REGISTER.md`, `FEATURE_VERIFICATION_MATRIX.md`, `ARCHITECTURE_MAP.md`, `IMPLEMENTATION_ROADMAP.md`
  - `docs/security/ENTERPRISE_SECURITY_HARDENING_RECORD.md`
  - `docs/database/PHASE2_MIGRATION_AND_ARCHITECTURE_PLAN.md`
- Legacy root `MEDINEXA_*.md` and `medinexa_*.md` files are retained in place for git history stability and superseded by the canonical `docs/` hierarchy above.
