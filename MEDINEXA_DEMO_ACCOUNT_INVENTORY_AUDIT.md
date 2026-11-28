# MediNexa — Demo Account Inventory Audit

> **Generated:** 2026-11-28  
> **Auditor:** Principal Frontend Architect / Full-Stack Engineer  
> **Scope:** Portal 1 (Patient Portal) and Portal 2 (Hospital Portal)

---

## Executive Summary

MediNexa operates two portals with two distinct demo session systems:

| Portal | Frontend Token Type | Backend Auth | DB Records Required |
|--------|--------------------|--------------|--------------------|
| Portal 1 — Patient | `demo_patient_token_${id}` (synthetic) | None — bypassed | Patient profile in DB for full data |
| Portal 2 — Hospital | `demo_token_${account.id}` (synthetic) | None — bypassed | Staff user in DB for full data |

> [!IMPORTANT]
> Demo tokens are **not real JWTs**. The frontend `getOptionalValidJwt()` function explicitly detects and rejects tokens starting with `demo_`. All API calls that need a real JWT will return 401 or empty data for demo sessions unless the component falls back to canonical/telemetry data.

---

## Portal 2 — Hospital Portal Demo Accounts

Source: `apps/web/lib/demo-portals.ts`

| ID | Portal Name | Email | Role | Hospital | Hospital ID |
|----|-------------|-------|------|----------|-------------|
| `admin-demo-1` | Hospital Admin (Hospital A) | `admin.hospitalA@medinexa.com` | HOSPITAL_ADMIN | MediNexa General Hospital | HOSPITAL_A |
| `admin-demo-2` | Hospital Admin (Hospital B) | `admin.hospitalB@medinexa.com` | HOSPITAL_ADMIN | MediNexa City Hospital | HOSPITAL_B |
| `mgr-demo-1` | Hospital Operations Manager (A) | `ward.manager@medinexa.com` | MANAGER | MediNexa General Hospital | HOSPITAL_A |
| `mgr-demo-2` | Hospital Operations Manager (B) | `ward.manager.b@medinexa.com` | MANAGER | MediNexa City Hospital | HOSPITAL_B |
| `rec-demo-1` | Reception Portal (A) | `reception@medinexa.com` | RECEPTIONIST | MediNexa General Hospital | HOSPITAL_A |
| `rec-demo-2` | Reception Portal (B) | `reception.b@medinexa.com` | RECEPTIONIST | MediNexa City Hospital | HOSPITAL_B |
| `doc-demo-1` | Doctor Portal (A) | `dr.rajesh.singh@medinexa.com` | DOCTOR | MediNexa General Hospital | HOSPITAL_A |
| `doc-demo-2` | Doctor Portal (B) | `dr.ananya.b@medinexa.com` | DOCTOR | MediNexa City Hospital | HOSPITAL_B |
| `nurse-demo-1` | Nursing Portal (A) | `nurse.priya@medinexa.com` | NURSE | MediNexa General Hospital | HOSPITAL_A |
| `nurse-demo-2` | Nursing Portal (B) | `nurse.kavita.b@medinexa.com` | NURSE | MediNexa City Hospital | HOSPITAL_B |
| `lab-demo-1` | Lab Portal (A) | `lab.anil@medinexa.com` | LAB_STAFF | MediNexa General Hospital | HOSPITAL_A |
| `lab-demo-2` | Lab Portal (B) | `lab.ramesh.b@medinexa.com` | LAB_STAFF | MediNexa City Hospital | HOSPITAL_B |
| `phar-demo-1` | Pharmacy Portal (A) | `pharmacist.rahul@medinexa.com` | PHARMACY_STAFF | MediNexa General Hospital | HOSPITAL_A |
| `phar-demo-2` | Pharmacy Portal (B) | `pharmacy.b@medinexa.com` | PHARMACY_STAFF | MediNexa City Hospital | HOSPITAL_B |
| `amb-demo-1` | Ambulance Fleet (A) | `ambulance.driver@medinexa.com` | AMBULANCE_DRIVER | MediNexa General Hospital | HOSPITAL_A |
| `amb-demo-2` | Ambulance Fleet (B) | `ambulance.b@medinexa.com` | AMBULANCE_DRIVER | MediNexa City Hospital | HOSPITAL_B |
| `bil-demo-1` | Billing Portal (A) | `billing.kavita@medinexa.com` | BILLING_STAFF | MediNexa General Hospital | HOSPITAL_A |
| `bil-demo-2` | Billing Portal (B) | `billing.gaurav.b@medinexa.com` | BILLING_STAFF | MediNexa City Hospital | HOSPITAL_B |
| `sa-demo-1` | Super Admin (Enterprise Master) | `admin@medinexa.com` | MEDINEXA_ADMIN | — All — | ALL |
| `sa-demo-2` | Super Admin (Medical Director) | `director@medinexa.com` | MEDINEXA_ADMIN | — All — | ALL |

---

## Portal 1 — Patient Portal Demo Accounts

Source: `apps/web/lib/demo-patients.ts`

| ID | Portal Name | UHID | Email | Hospital |
|----|-------------|------|-------|----------|
| `demo-p-01` / `pat-demo-1` | Ayush Singh | AYU-4826-KM | `ayush.singh@patient.medinexa.health` | Hospital A |
| `demo-p-02` / `pat-demo-2` | Priya Sharma | PRI-2841-XD | `priya.sharma@patient.medinexa.health` | Hospital A |
| `demo-p-03` | Rajesh Verma | RAJ-3910-GU | — | Hospital A |
| `demo-p-04` | Meera Reddy | MEE-4829-NR | — | Hospital A |
| `demo-p-05` | Vikram Malhotra | VIK-5719-ML | — | Hospital A |
| `demo-p-06` | Sneha Kulkarni | SNE-6184-SN | — | Hospital A |
| `demo-p-07` | Amit Roy | AMI-7291-PT | — | Hospital A |
| `demo-p-08` | Sunita Das | SUN-8392-RO | — | Hospital A |
| `demo-p-09` | Kabir Hassan | KAB-9041-MH | — | Hospital A |
| `demo-p-10` | Ananya Iyer | ANA-9921-VM | — | Hospital A |

---

## Audit: Existing vs Missing Data

| Portal | Demo Account | Dashboard | Existing Data | Missing/Broken Data |
|--------|-------------|-----------|---------------|---------------------|
| Portal 2 | Hospital Admin A | Rendered | Canonical hardcoded metrics | Bed count shows 0 (backend disconnected for demo token) |
| Portal 2 | Nurse A | Live Bed Mgmt | Telemetry fallback (50 beds) | Was showing "Unable to load bed inventory" error in production — **FIXED** |
| Portal 2 | Reception A | Appointment Booking | Backend appointments (7 shown in screenshot) | Working |
| Portal 2 | Doctor A | OPD Queue | Backend appointments | Working |
| Portal 2 | Lab A | Lab Orders | Canonical + backend | Partial |
| Portal 2 | Pharmacy A | Dispense Queue | Canonical | Partial |
| Portal 2 | Billing A | Invoices | Canonical | Partial |
| Portal 2 | Super Admin | Multi-hospital overview | Canonical | Working |
| Portal 1 | Ayush Singh | Patient dashboard | Demo patient profile + local medicine data | Backend lab/prescription disconnected for demo token |
| Portal 1 | Priya Sharma | Patient dashboard | Demo patient profile | Same as above |

---

## Root Cause: Email Domain Mismatch

> [!CAUTION]
> The seed database (`database/seed/seed.ts`) creates users with `@medinexa.in` domain (e.g. `nurse.01@medinexa.in`), but the frontend demo portal accounts use `@medinexa.com` domain (e.g. `nurse.priya@medinexa.com`). These are different email addresses, so demo accounts had **no matching DB records**.

### Fix Applied

Added a canonical demo portal account seeding block in `database/seed/seed.ts` (Step 6, before existing admin users). This creates all 22 `@medinexa.com` and `@patient.medinexa.health` demo accounts with correct roles, facilities, and profiles.

---

## Demo Token Architecture

```
Frontend Demo Session:
  localStorage.medinexa_token = "demo_token_nurse-demo-1_1732791234000"
  localStorage.medinexa_user  = { isDemo: true, roleCode: "NURSE", facilityId: "fac-hospital-a", ... }

Backend Auth:
  getOptionalValidJwt() → returns null (token starts with "demo_")
  → Component triggers applyTelemetryBedFallback() immediately
  → 50-bed telemetry state served client-side, no backend needed
```

---

## Credentials

> [!CAUTION]
> Demo account passwords are not printed in this report. Refer to `database/seed/seed.ts` console log output for the demo password used by the `@medinexa.in` development accounts.

Demo portal accounts (`@medinexa.com`) use the same password hash as the development seed accounts. Contact the system administrator for access credentials.
