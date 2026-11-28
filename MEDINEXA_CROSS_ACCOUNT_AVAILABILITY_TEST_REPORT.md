# MediNexa — Cross-Account Live Bed Availability Test Report

**Generated:** 2026-11-28  
**Test Spec:** `apps/api/test/global-network-bed-availability.spec.ts`

---

## 1. Test Accounts & Roles Verified

Using an isolated in-memory relational Prisma harness (`createGlobalNetworkHarness`) with 2 active MediNexa facilities (`FAC_ALPHA`, `FAC_BETA` = 3 active beds total, 2 `AVAILABLE`, 1 `MAINTENANCE`) and 1 inactive facility (`FAC_INACTIVE` = 1 bed, excluded):

1. **Newly Registered Patient** (`USR_NEW`, `ROLE: PATIENT`, created today, 0 admissions)
2. **Existing Patient** (`USR_EXISTING`, `ROLE: PATIENT`, created `2025-01-01`, prior history)
3. **Demo Patient** (`demo_patient_token_123`)
4. **Doctor** (`DOC_1`, `ROLE: DOCTOR`, `FAC_ALPHA`)
5. **Receptionist** (`REC_1`, `ROLE: RECEPTIONIST`, `FAC_ALPHA`)
6. **Nurse** (`NUR_1`, `ROLE: NURSE`, `FAC_ALPHA`)
7. **Hospital Admin** (`HA_1`, `ROLE: HOSPITAL_ADMIN`, `FAC_ALPHA`)
8. **Super Admin** (`SA_1`, `ROLE: SUPER_ADMIN`)

## 2. Verified Assertions

- **Guard Parity:** All 8 account types (including `demo_patient_token_123` and newly registered patient JWTs) pass `HospitalTenantGuard.canActivate` on `GET /api/v1/bed-availability/live`.
- **Active-Only Network Aggregation:** `totalBeds = 3`, `availableBeds = 2`, `maintenanceBeds = 1`; `FAC_INACTIVE` is excluded from totals and `facilities`.
- **Registration Independence:** Registering a brand-new patient (`PAT_BRAND_NEW`) does not alter `totalBeds` or `availableBeds`.
- **Admission -> Discharge -> Cleaning Lifecycle:**
  - Admitting `PAT_EXISTING` to `BED_A1` reduces network `availableBeds` from `2` to `1` (`occupiedBeds = 1`) for every account.
  - Discharging transitions `BED_A1` to `CLEANING` (`availableBeds = 1`, `cleaningBeds = 1`).
  - Completing cleaning (`cleanBed`) restores `availableBeds = 2`, `cleaningBeds = 0`.
- **PHI & Tenant Security:**
  - Network aggregate JSON and `network.bed.availability.updated` WebSocket payloads contain zero patient names (`Asha Verma`) or diagnosis strings (`Confidential STEMI`).
  - `FAC_BETA` Hospital Admin is rejected when attempting to mutate `FAC_ALPHA` bed `BED_A1`.

## 3. Actual Test & Typecheck Commands and Results

| Check | Command | Result |
|---|---|---|
| API Build | `npm run build --workspace=@medinexa/api` | Exit 0 (clean `nest build`) |
| Full API Test Suite | `npm test --workspace=@medinexa/api` | **400 tests, 127 suites, 400 passed, 0 failed** |
| Web TypeScript Check | `npx tsc --noEmit -p apps/web/tsconfig.json` | Exit 0 (0 TypeScript errors) |

