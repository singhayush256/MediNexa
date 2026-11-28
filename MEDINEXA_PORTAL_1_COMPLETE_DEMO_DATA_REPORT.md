# MediNexa — Portal 1 (Patient Portal) Complete Demo Data Report

> **Generated:** 2026-11-28  
> **Portal:** Patient Portal (`/portal`)  
> **Demo Token Pattern:** `demo_patient_token_${patientId}_${timestamp}`

---

## Architecture Overview

Portal 1 uses a **client-side-only demo session** architecture:

```
1. User clicks "Demo: Ayush Singh" in the demo switcher
2. activateDemoPatient(patient) is called in demo-patients.ts
3. localStorage is populated:
   - medinexa_token = "demo_patient_token_demo-p-01_<timestamp>"
   - medinexa_user  = { isDemo: true, roleCode: "PATIENT", uhid: "AYU-4826-KM", ... }
   - medinexa_demo_patient = serialized DemoPatientAccount object
4. Frontend pages detect isDemo=true and use:
   - getCleanPatientSession() → returns demo persona from localStorage
   - DEMO_PATIENT_ACCOUNTS[0] → Ayush Singh canonical data
   - Backend API calls skipped or return empty → component shows canonical fallback
```

---

## Supported Pages & Demo Data Status

### A. Patient Dashboard (`/portal`)

| Section | Demo Data Present | Source | Status |
|---------|------------------|--------|--------|
| Patient profile summary | ✅ | `demo-patients.ts` persona | Working |
| Patient identification (UHID, name) | ✅ | Hardcoded in persona | Working |
| Health score | ✅ | `healthScore: 88` | Working |
| Active medicines count | ✅ | `activeMedicinesCount: 3` | Working |
| Upcoming appointment | ✅ | `upcomingAppointment: "Tomorrow at 10:30 AM"` | Working |
| Vitals | ✅ | `vitals` block in persona | Working |
| Sample medicines / reminders | ✅ | `sampleMedicines` array | Working |
| Backend KPIs (appointments, labs, admissions) | ⚠️ | Backend API → empty for demo token | Shows 0 — expected for demo |

### B. My Profile (`/portal/profile`)

| Field | Demo Data | Status |
|-------|-----------|--------|
| Name | Ayush Singh | ✅ |
| UHID | AYU-4826-KM | ✅ |
| Email | ayush.singh@patient.medinexa.health | ✅ |
| Phone | +91 98765 43210 | ✅ |
| Blood group | O+ | ✅ |
| Age/DOB | 34 / 1992-05-14 | ✅ |
| Attending doctor | Dr. Rajesh Singh | ✅ |
| Department | Cardiology & Tele-Rehab | ✅ |
| Hospital | MediNexa General Hospital (Hospital A) | ✅ |

### C. Appointments (`/portal/appointments`)

| Appointment Type | Count | Source | Status |
|-----------------|-------|--------|--------|
| Upcoming | 1 (tomorrow, Cardio follow-up) | Demo persona | ✅ |
| Confirmed | From backend via canonical patient | ⚠️ Empty for demo token |
| Completed | From backend | ⚠️ Empty for demo token |
| Cancelled | From backend | ⚠️ Empty for demo token |

> [!NOTE]
> When a real DB record is created for `ayush.singh@patient.medinexa.health` (via seed fix), backend appointments will appear for authenticated sessions. Demo sessions (synthetic token) will show the persona's upcomingAppointment field only.

### D. Medical Records (`/portal/medical-records`)

| Record Type | Demo Data | Status |
|-------------|-----------|--------|
| Active condition | Post-Angioplasty Cardiac Rehab & Lipid Control | ✅ |
| Vitals | BP 120/80, HR 72, SpO2 99%, Temp 98.6°F | ✅ |
| Backend history | Empty for demo token | ⚠️ |

### E. Prescriptions (`/portal/prescriptions`)

| Item | Demo Data | Status |
|------|-----------|--------|
| Active medicines | Metformin 500mg, Atorvastatin 20mg, Lisinopril 10mg | ✅ |
| Backend prescription records | Empty for demo token | ⚠️ |
| `isDemoUser` flag | Detected, uses demo fallback | ✅ |

### F. Medication Reminders (`/portal/medication-reminders`)

| Reminder | Time | Status | Source |
|----------|------|--------|--------|
| Metformin HCl 500mg | 08:00 AM (Morning) | PENDING | Demo persona |
| Atorvastatin 20mg | 02:00 PM (Afternoon) | PENDING | Demo persona |
| Lisinopril 10mg | 08:00 PM (Evening) | PENDING | Demo persona |

**Additional patient reminders from `demo-patients.ts`:**

| Patient | Medicines | Total Reminders |
|---------|-----------|-----------------|
| Ayush Singh | 3 | 3 (all PENDING) |
| Priya Sharma | 3 | 3 (mixed PENDING/TAKEN) |
| All 10 patients | 2-4 each | ~30 total |

### G. Lab Reports (`/portal/lab-reports`)

| Status | Demo Data | Source |
|--------|-----------|--------|
| Backend lab orders | Empty for demo token | ⚠️ |
| Canonical fallback | None implemented | ❌ — Opportunity for enhancement |

### H. Admissions (`/portal/admissions`)

| Status | Demo Data |
|--------|-----------|
| Current admission | "Home Telemetry Monitored (Outpatient)" | 
| Backend admissions | Empty for demo token |

### I. Live Beds (`/portal/live-beds`)

| Data | Status |
|------|--------|
| Bed availability via telemetry | ✅ — Uses realtime-telemetry.ts |
| Nearby hospitals network | ✅ — Uses bed-availability.ts |

### J. Family & Guardian (`/portal/family`)

Demo persona does not define family members. Backend returns empty for demo token.

### K. Insurance (`/portal/insurance`)

Demo persona does not define insurance. Backend returns empty for demo token.

### L. Notifications (`/portal/notifications`)

Backend returns empty for demo token. No canonical notification fallback.

---

## Demo Patient Personas Summary

All 10 demo patients in `DEMO_PATIENT_ACCOUNTS` have:
- Unique UHID
- Full vitals data
- 2-4 sample medicines with PENDING/TAKEN status
- Health score (75-95 range)
- Attending doctor reference
- Hospital name (all Hospital A)
- Condition description

---

## Recommendations

| Priority | Item |
|----------|------|
| HIGH | Backend lab reports canonical fallback for demo sessions |
| HIGH | Backend admissions canonical fallback for demo sessions |
| MEDIUM | Notifications canonical seed for demo patients |
| MEDIUM | Insurance canonical demo data |
| LOW | Family/guardian demo data population |
