# MediNexa — Live Bed Final Activation & Diagnostic Report

**Generated:** 2026-11-28  
**Environment:** Production API `https://medinexa-duplicate-api.onrender.com` / Frontend `https://medinexa-medicalweb.vercel.app`  
**Repository State:** Local & unstaged (no commits, pushes, or deployments performed in this pass)

---

## 1. Onboarding Script Inspection & Classification (Steps 1 & 3)

- **Script:** `apps/api/scripts/onboard-network-hospitals.mjs` (`main()`)
- **Previous Triggers:** `render.yaml` (`startCommand`) and `apps/api/package.json` (`start:prod`).
- **Why It Did Not Populate Production Previously:**
  1. `render.yaml` used `npm run db:migrate && ...` (which maps to `@medinexa/database` `deploy-migrations.js`), and Render production runs without interactive shell access; additionally, errors in `onboard-network-hospitals.mjs` were caught with a warning rather than explicit step-by-step operational logs.
  2. From this local machine, outbound TCP to the Neon host in `apps/api/.env` (`ep-super-truth-bd1axwj1-pooler.c-8.us-east-2.aws.neon.tech:5432`) is unreachable (`TcpTestSucceeded: False`).
- **Hospital Classification (Step 3):**
  - The 5 hospitals in `onboard-network-hospitals.mjs` (`MNX-KP2`, `MNX-N62`, `MNX-N18`, `MNX-IND`, `MNX-DEL`) are **B. Synthetic demonstration hospitals**, not verified real-world hospitals with genuine registration documents.
  - Per strict production integrity rules (*never expose synthetic demo beds as genuine available beds in production*), `onboard-network-hospitals.mjs` has been **isolated from production startup**:
    - Removed from `render.yaml` (`startCommand: npm run db:migrate:deploy && node apps/api/dist/main.js`) and `apps/api/package.json` (`"start:prod": "node dist/main"`).
    - Guarded in `onboard-network-hospitals.mjs` to refuse execution when `NODE_ENV === 'production'` unless `ALLOW_SYNTHETIC_DEMO_BEDS=true` is explicitly set in an isolated demo environment.
    - Added safe operational logs (`Onboarding started`, `Existing hospitals found`, `Eligible hospital records found`, `Wards verified`, `Physical beds verified`, `Onboarding completed` / `Onboarding failed`) with zero credentials or PHI logged.

## 2. Database Migration Fix (`patient_profiles.patient_code`) (Step 2)

- **Root Cause Found:** `database/prisma/schema.prisma` (line 1409) defines `patientCode String? @unique @map("patient_code")` on `PatientProfile`, but no migration in `database/prisma/migrations/` created `patient_profiles.patient_code`.
- **Resolution:** Created an additive, non-destructive migration:
  - `database/prisma/migrations/20261128000000_add_patient_code/migration.sql`
  - Uses `ALTER TABLE "patient_profiles" ADD COLUMN IF NOT EXISTS "patient_code" TEXT;` and `CREATE UNIQUE INDEX IF NOT EXISTS "patient_profiles_patient_code_key" ON "patient_profiles"("patient_code");`
  - Preserves all existing patient records and identifiers; does not invent `patient_code` values.
  - Note: Deployment to Render (`npm run db:migrate:deploy`) is pending user approval to commit/push/deploy.

## 3. Actual Production Database & Live Bed API State (Steps 4 & 5)

Live read-only verification against `https://medinexa-duplicate-api.onrender.com`:

- `GET /api/v1/health` → `{"status":"ok","service":"MediNexa Enterprise API Gateway","version":"1.0.0","database":"ok"}`
- `GET /api/v1/bed-availability/live` →
  ```json
  {
    "hospitalName": "MediNexa Network Hospitals",
    "totalBeds": 0,
    "occupiedBeds": 0,
    "availableBeds": 0,
    "reservedBeds": 0,
    "cleaningBeds": 0,
    "maintenanceBeds": 0,
    "outOfServiceBeds": 0,
    "occupancyRate": 0,
    "inventoryRegistered": false,
    "hasActiveHospitals": false,
    "status": "UNREGISTERED",
    "availabilityStatus": "BED_INVENTORY_NOT_REGISTERED"
  }
  ```
- `GET /api/v1/public/nearby-hospitals` → `networkCount: 0`
- **Actual Production Counts:** `0` active hospitals, `0` active wards, `0` registered physical beds (`0` available, `0` occupied, `0` reserved, `0` cleaning, `0` maintenance). All eligible users (new, existing, demo, staff) consistently receive this honest `UNREGISTERED` state.

## 4. Isolated Lifecycle & Cross-Account Verification (Step 6)

- Command: `npm test --workspace=@medinexa/api`
- Result: **401 tests across 128 suites passed, 0 failed** (including `production-bed-restoration.spec.ts`, `global-network-bed-availability.spec.ts`, and `complete-live-bed-workflow.spec.ts`).
- Verified in isolated test databases (no test data inserted into production):
  - `AVAILABLE → OCCUPIED` on admission decreases `availableBeds` by 1 and increases `occupiedBeds` by 1.
  - `OCCUPIED → CLEANING` on discharge/transfer releases the assignment without skipping cleaning.
  - `CLEANING → AVAILABLE` on `cleanBed` restores availability and updates network totals across all account types (new patient, existing patient, demo user, doctor, receptionist, nurse, hospital admin, super admin).

## 5. Remaining Production Onboarding Requirements

To display non-zero verified bed availability in production without fabricating synthetic hospitals:
1. Deploy the `20261128000000_add_patient_code` migration (`npm run db:migrate:deploy`) once approved to push.
2. **Super Admin** (`/dashboard/super-admin`): Onboard verified real MediNexa `Facility` records (`status: 'ACTIVE'`) and provision each hospital's `HOSPITAL_ADMIN`.
3. **Hospital Admin** (`/dashboard/hospital/wards`, `/rooms`, `/beds`): Register genuine departments, wards, rooms, and physical `Bed` records.
4. `GET /api/v1/bed-availability/live` and all portals will immediately reflect the verified hospital and bed counts.

