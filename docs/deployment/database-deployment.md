# MediNexa Database Deployment & Migration Guide

## 1. Database Prerequisites

- **Engine:** PostgreSQL 15+ (Neon Serverless PostgreSQL in cloud deployments)
- **ORM / CLI:** Prisma ORM (`5.x`)
- **Dual Connection Strings:**
  - `DATABASE_URL` — Pooled connection string (PgBouncer) for application runtime queries.
  - `DIRECT_URL` — Unpooled direct TCP connection string for Prisma migrations and schema DDL.

---

## 2. Schema Validation & Forward-Only Migration Protocol

Runtime DDL (`PrismaService.ensureDatabaseSchema()`) is disabled in production. All schema changes must be shipped via version-controlled SQL migrations under [`database/prisma/migrations/`](../../database/prisma/migrations/).

```bash
# 1. Validate schema syntax (requires DATABASE_URL & DIRECT_URL)
npx prisma validate --schema=./database/prisma/schema.prisma

# 2. Generate Prisma Client
npx prisma generate --schema=./database/prisma/schema.prisma

# 3. Apply pending migrations non-destructively (staging / production)
npm run db:migrate:deploy
```

> [!CAUTION]
> Never run `prisma migrate reset`, `prisma db push --force-reset`, or destructive column/table drops against staging or production databases. Use backward-compatible expand-contract migrations.

---

## 3. Synthetic Non-Production Seeding

To populate an isolated local or synthetic demo database (never production):
```bash
npm run db:seed
```
See [`database/seed/seed.ts`](../../database/seed/seed.ts) and [`apps/api/scripts/onboard-network-hospitals.mjs`](../../apps/api/scripts/onboard-network-hospitals.mjs). Both refuse production synthetic seeding unless explicitly overridden in an isolated demo environment.

---

## 4. High-Frequency Database Indexing Summary

| Model | Indexed Columns | Query Purpose |
|---|---|---|
| `PatientProfile` | `[userId]`, `[patientCode]`, `[mrn]` | Patient identity, UHID, and cross-facility lookup |
| `DoctorProfile` | `[userId]`, `[facilityId]`, `[licenseNumber]` | Doctor roster and facility isolation |
| `Appointment` | `[doctorId, appointmentDate, startTime]`, `[patientId, status]` | Double-booking prevention and OPD queue lookup |
| `Bed` | `[facilityId, status]`, `[roomId, bedNumber]` | Live bed capacity and concurrency locking |
| `Admission` | `[patientId, status]`, `[facilityId, status]` | Active inpatient stay lookup |
| `AuditEvent` | `[action, resource]` | Security and compliance audit queries |
| `PaymentOrder` / `PaymentWebhookEvent` | `[providerOrderId]`, `[idempotencyKey]`, `[eventId]` | Durable settlement and webhook replay deduplication |
