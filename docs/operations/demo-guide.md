# MediNexa Demo Environment & Walkthrough Guide

> [!IMPORTANT]
> **Production Isolation Rule:** Demo persona switchers (`demoSwitch`) and simulated demo payments are strictly disabled when `NODE_ENV=production` (`DEMO_MODE=false`, `DEMO_PAYMENT_MODE=false`). Use demo accounts **only** in isolated local/demo environments (`NODE_ENV !== 'production'` and `DEMO_MODE=true`). Demo accounts (`isDemo: true`) are read-only for facility bed mutations.

---

## 1. 1-Click Persona Switchers (Non-Production Demo Environments)

- **Patient Portal Gateway (`/patient`):** `PatientDemoSwitcherModal` provides 1-click access to synthetic patient personas (Chronic Care, Pediatric, Cardiac, Maternity, etc.).
- **Hospital Portal Gateway (`/hospital`):** `PortalDemoAccountsHub` provides 1-click access to synthetic staff personas (`MEDINEXA_ADMIN`, `HOSPITAL_ADMIN`, `DOCTOR`, `NURSE`, `RECEPTIONIST`, `PHARMACY_STAFF`, `LAB_STAFF`, `AMBULANCE_DRIVER`, etc.).
- **Synthetic Seeding:** Run `npm run db:seed` (from `database/seed/seed.ts`) or `node apps/api/scripts/onboard-network-hospitals.mjs` only in local/isolated demo databases.

---

## 2. Suggested Platform Walkthrough Flow

1. **Public Front-Door (`/`):** Review public trust pages (`/platform`, `/security`, `/pricing`, `/request-demo`, `/status`).
2. **Live Bed Availability (`/portal/live-beds`):** Inspect real-time facility occupancy across network hospitals (and note LocationIQ external hospitals cleanly show `LIVE BED DATA NOT CONNECTED`).
3. **Patient Portal (`/portal`):**
   - Book a specialist appointment (`/portal/appointments`) -> verify OPD token generation.
   - Review Medication Reminders (`/portal/medication-reminders`), Lab Reports (`/portal/lab-reports`), and Guardian Health Score (`/portal/health-score`).
   - Upload a test PDF/image to Medical Records (`/portal/medical-records`) -> verify private storage metadata and short-lived signed download URLs (when AV & storage are configured).
   - Test AI Health Assistant (`/portal/ai-assistant`) -> verify emergency dosage/symptom guardrails and disclaimers.
4. **Clinical Workstations (`/dashboard/*`):**
   - Doctor Queue (`/dashboard/doctor-appointments`): SOAP note drafting/signing, ICD-10 diagnosis, e-prescription.
   - Nurse & Inpatient Beds (`/dashboard/nursing`, `/dashboard/hospital/beds`): Vitals, MAR, bed state transitions (`OCCUPIED -> CLEANING -> AVAILABLE`).
   - Pharmacy (`/dashboard/pharmacy`) & Lab (`/dashboard/lab`): Dispensing stock deduction and pathologist result verification.
5. **Super Admin (`/super-admin`):** Multi-hospital registry oversight and PHI-free platform metrics.
