# MediNexa — Demo Data Seeding and Isolation Report

> **Generated:** 2026-11-28  
> **Scope:** How demo data is generated, seeded, and isolated from production

---

## Seeding Architecture

MediNexa has two seeding mechanisms:

### 1. Static Seed Script (`database/seed/seed.ts`)

Runs once to establish the initial DB schema population:

```bash
npx ts-node database/seed/seed.ts
```

**Creates:**
- 4 facilities (Delhi, Mumbai, Bengaluru, Saket, Okhla variants)
- 12 departments + 11 specialties
- 5 wards + 25+ rooms + 50+ beds (across Delhi facility)
- 12 roles
- 3 hospital admin users (`@medinexa.in`)
- 20 doctors (Indian names, 8 specialties)
- 50 nurses
- 10 receptionists
- 10 lab technicians
- 10 pharmacists
- 100 patients (with ABHA numbers, Aadhaar masked)
- 1 primary patient (`patient@medinexa.in`)
- Medication reminders for primary patient
- Formulary medications (Indian brands)
- Lab tests (CBC, LFT, KFT, etc.)
- Insurance providers (Star Health, HDFC ERGO, etc.)

**After this PR also creates (NEW):**
- 22 canonical demo portal accounts (`@medinexa.com` and `@patient.medinexa.health`)
- These match the emails defined in `demo-portals.ts` frontend switcher

### 2. Dynamic Demo Generator (`DemoGeneratorService`)

API endpoint: `POST /api/v1/demo/generate-indian-dataset`
Auth required: `SUPER_ADMIN` or `MEDINEXA_ADMIN`

**Creates/Ensures (idempotent):**
- 50 doctors (DOCTOR_NAMES array, 11 specialties)
- Up to 500 patients
- 110+ beds (if wards exist)
- 100 admissions (connected to beds)
- 500 appointments
- 200 prescriptions
- 300 lab orders
- 200 pharmacy dispenses
- Insurance claims
- Invoices
- Employee profiles (attendance, shifts)
- Assets

> [!WARNING]
> `generateIndianDataset()` requires wards to exist first (`wards.length > 0`). If called on a fresh DB without running `seed.ts` first, beds will not be created.

---

## Demo vs Production Isolation

### Domain Separation

| Environment | Email Domain | Purpose |
|-------------|-------------|---------|
| Development/Seed | `@medinexa.in` | Backend test accounts |
| Demo Portal (Frontend) | `@medinexa.com` | Demo switcher accounts |
| Demo Patients (Frontend) | `@patient.medinexa.health` | Demo patient switcher |
| Production Users | Custom hospital domains | Real clinicians |

### Token Separation

```typescript
// Production token (real JWT, 3 parts):
"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImVtYWlsIjoiLi4uIiwiZXhwIjoxNzAwMDAwMDAwfQ.SomeSig"

// Demo token (non-JWT, starts with "demo_"):
"demo_token_nurse-demo-1_1732791234000"
"demo_patient_token_demo-p-01_1732791234000"
```

The `getOptionalValidJwt()` function in `bed-availability.ts` explicitly rejects demo tokens:
```typescript
if (trimmed.startsWith('demo_') || trimmed.endsWith('.demo_session_signature')) {
  return null; // → triggers telemetry fallback
}
```

### Production Guard in Backend

```typescript
// demo-generator.controller.ts
@Post('generate-indian-dataset')
async generateIndianDataset() {
  if (process.env.NODE_ENV === 'production') {
    throw new ForbiddenException('Demo dataset generation is strictly disabled in production.');
  }
}

// demo-generator.service.ts
async generateIndianDataset() {
  if (process.env.NODE_ENV === 'production') {
    throw new ForbiddenException('...');
  }
}
```

### Demo Account Read-Only Enforcement

```typescript
// bed.service.ts — assertBedPermission()
if (requestingUser.isDemo === true) {
  throw new ForbiddenException('Demo accounts are read-only...');
}
```

```typescript
// auth.service.ts — isDemoAllowed check
const isDemoAllowed = process.env.DEMO_MODE === 'true'
  || (process.env.NODE_ENV !== 'production' && process.env.DEMO_MODE !== 'false');
```

---

## Idempotency

### Seed Script
- The seed script does NOT check for existing data before creating. It will fail with duplicate constraint errors if run twice on a non-empty DB.
- **Solution:** Always run against a fresh DB schema (`npx prisma migrate reset` first).

### Demo Generator Service
- Uses `findFirst()` before `create()` for doctors, patients, and beds.
- Uses `upsert()` for assets.
- Safe to call multiple times — will not create duplicates.

### New Demo Account Seed Block
- Uses `findFirst({ where: { email } })` before creating.
- Safe to include in idempotent re-runs.

---

## Security Checklist

| Check | Status |
|-------|--------|
| Demo credentials never printed in reports | ✅ |
| Production NODE_ENV blocks demo generation | ✅ |
| Demo tokens rejected by JWT validation | ✅ |
| Demo accounts cannot mutate bed inventory | ✅ |
| Demo patients cannot access other patients' data | ✅ |
| ABHA/Aadhaar data masked in demo personas | ✅ |
| No real PHI in canonical hardcoded data | ✅ |

---

## Recommended Setup Sequence

```bash
# 1. Reset DB to clean state (development only)
npx prisma migrate reset --force

# 2. Apply all migrations
npx prisma migrate deploy

# 3. Run seed script (creates structure + demo accounts)
npx ts-node database/seed/seed.ts

# 4. (Optional) Generate extended Indian dataset via API
curl -X POST https://api.medinexa.com/api/v1/demo/generate-indian-dataset \
  -H "Authorization: Bearer <MEDINEXA_ADMIN_TOKEN>"
```
