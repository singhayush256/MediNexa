# MediNexa — Phase 2 Database Integrity, Migration Plan & Architecture Stabilization

> **Branch:** `startup/production-hardening`  
> **Date:** 2026-12-11  
> **Scope:** Prisma schema & migrations, clinical fallback removal, transactional outbox, request context, pagination, and OpenAPI specification.

---

## 1. Canonical Entity Hierarchy Diagram

```mermaid
flowchart TD
    ORG["Organization"] --> FAC["Facility (Hospital Tenant)"]
    FAC --> DEPT["Department"]
    FAC --> WARD["Ward"]
    WARD --> ROOM["Room"]
    ROOM --> BED["Bed"]
    FAC --> DOC["DoctorProfile"]
    FAC --> PAT_REG["FacilityPatient / Appointment / Admission"]
    USER["User (Canonical Person Identity + medinexaPersonId)"] --> PAT["PatientProfile"]
    USER --> DOC
    PAT --> ENC["ClinicalEncounter"]
    ENC --> NOTE["ClinicalNote"]
    ENC --> RX["Prescription"]
    PAT --> INV["Invoice / BillingInvoice"]
```

---

## 2. Schema Review & Monetary Representation Notes

- **Canonical Hierarchy:** `Organization → Facility → Department → Ward → Room → Bed` is enforced via foreign keys in `database/prisma/schema.prisma`.
- **Schema Drift Resolved:** `PrismaService.ensureDatabaseSchema()` created `user_refresh_tokens` at runtime without a matching file in `database/prisma/migrations/`. Migration `20261211000000_add_refresh_tokens_and_outbox` reconciles `user_refresh_tokens`, adds `domain_outbox_events`, and adds `idx_audit_events_action_resource`. Runtime DDL is now disabled in `NODE_ENV=production`.
- **Financial Representation Assessment:** Existing `Invoice` and `BillingInvoice` columns use `Float` (INR Rupees) in `schema.prisma` (`totalAmount`, `taxAmount`, `netAmount`, `paidAmount`). Changing column types from `Float` to `DECIMAL(12,2)` or integer paise (`BIGINT`) requires a coordinated, backward-compatible dual-column migration across billing, pharmacy, claims, and Razorpay controllers and is scheduled as a dedicated financial precision migration in the next DB window.

---

## 3. Explicit Migration Plan (`20261211000000_add_refresh_tokens_and_outbox`)

1. **Pre-Migration Backup:**
   - Take a full logical/snapshot backup on Neon/PostgreSQL (`pg_dump --format=custom --no-owner`) before running migrations.
2. **Privilege Separation:**
   - Run `npx prisma migrate deploy` using a dedicated **migration role** (`DIRECT_URL`, schema DDL privileges).
   - Run the NestJS API using a least-privilege **application role** (`DATABASE_URL`, `SELECT/INSERT/UPDATE/DELETE` only — no `CREATE`/`ALTER`/`DROP`).
3. **Backfill Strategy:**
   - All new tables/indexes (`user_refresh_tokens`, `domain_outbox_events`, `idx_audit_events_action_resource`) use `IF NOT EXISTS` and require **zero destructive backfill** on existing rows.
4. **Verification Steps:**
   - Execute `npx prisma migrate status --schema=database/prisma/schema.prisma` and confirm all 13 migrations are applied cleanly.
   - Verify `SELECT to_regclass('public.domain_outbox_events'), to_regclass('public.user_refresh_tokens');` returns non-null OIDs.
5. **Rollback Considerations:**
   - If rollback is required before `domain_outbox_events` holds critical production data: `DROP INDEX IF EXISTS "idx_audit_events_action_resource"; DROP TABLE IF EXISTS "domain_outbox_events";` (preserve `user_refresh_tokens` to avoid invalidating active sessions).

---

## 4. Backend Architecture Improvements Implemented

- **Removed Arbitrary `findFirst()` Fallbacks:** Eliminated silent first-record fallbacks in `EhrService.finalizeConsultation()`, `AppointmentService.bookAppointment()`, and `TelemedicineService.saveSoapNotes()`/`issuePrescription()`.
- **Authenticated Request Context (`apps/api/src/common/context/request-context.ts`):** `extractAuthContext()` + `assertFacilityAccess()`.
- **Standardized Pagination (`apps/api/src/common/dto/pagination-query.dto.ts`):** `PaginationQueryDto` (clamped `1..100`) + `buildPaginatedResponse()`.
- **Transactional Outbox (`apps/api/src/common/events/transactional-outbox.service.ts`):** Durable `domain_outbox_events` persistence + `ClinicalEventBusService` dispatch.
- **OpenAPI Spec (`apps/api/src/common/docs/openapi.controller.ts`):** Zero-dependency `GET /api/v1/docs/openapi.json` (disabled in production unless `ENABLE_OPENAPI=true`).

---

## 5. Remaining Blockers

1. **Disposable PostgreSQL Test Database:** `psql` and `docker` are not installed in this local Windows environment and `apps/api/.env` targets a remote DB, so live PostgreSQL migration execution against a disposable local test DB remains an environment blocker to execute in CI/staging.
2. **Oversized Service & Duplicate Module Consolidation:** `BillingModule`/`FinanceModule`/`RevenueCycleModule`, `LabModule`/`LaboratoryModule`, and `EmergencyModule`/`EmsModule` remain separate modules pending route-compatibility deprecation mapping.
3. **Monetary `DECIMAL(12,2)` / Minor-Unit Migration:** Requires coordinated dual-column migration across `Invoice`, `BillingInvoice`, and `PaymentTransaction`.
