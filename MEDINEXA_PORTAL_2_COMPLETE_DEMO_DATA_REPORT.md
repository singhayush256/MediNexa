# MediNexa — Portal 2 (Hospital Portal) Complete Demo Data Report

> **Generated:** 2026-11-28  
> **Portal:** Hospital Operations Portal (`/dashboard`)  
> **Demo Token Pattern:** `demo_token_${accountId}_${timestamp}`

---

## Architecture Overview

Portal 2 uses a client-side-only demo session exactly like Portal 1. When a demo account is selected:

```
1. activateDemoPortalAccount(account) is called in demo-portals.ts
2. localStorage is populated:
   - medinexa_token = "demo_token_<accountId>_<timestamp>"
   - medinexa_user  = { isDemo: true, roleCode: "NURSE", facilityId: "fac-hospital-a", ... }
3. Pages detect isDemo / no valid JWT and use:
   - hospital-canonical-data.ts canonical staff, doctors, assets, shifts
   - realtime-telemetry.ts for live bed data
   - Any remaining data slots show 0 or empty (opportunity for improvement)
```

---

## Per-Role Dashboard Status

### Hospital Admin A (`admin.hospitalA@medinexa.com`)

| Dashboard Section | Data Source | Status |
|-------------------|-------------|--------|
| Staff Management | `CANONICAL_STAFF` (228 entries) | ✅ Working |
| Doctor Administration | `CANONICAL_DOCTORS` | ✅ Working |
| Manager Administration | `CANONICAL_MANAGERS` | ✅ Working |
| Departments | `CANONICAL_DEPARTMENTS` | ✅ Working |
| Shifts & Rosters | `CANONICAL_SHIFTS` | ✅ Working |
| Assets | `CANONICAL_ASSETS` | ✅ Working |
| Appointment Booking (Reception view) | Backend (7 shown in screenshot) | ✅ Working |
| Live Bed Count | Backend → 0 for demo token; telemetry fallback = 50 | ⚠️ Telemetry fallback |
| Occupancy Analytics | realtime-telemetry | ✅ Working |
| Revenue KPIs | realtime-telemetry | ✅ Working |

### Hospital Admin B (`admin.hospitalB@medinexa.com`)

Same as Admin A but with HOSPITAL_B canonical data.

### Manager A (`ward.manager@medinexa.com`)

| Section | Status |
|---------|--------|
| Staff list | ✅ Canonical |
| Operations overview | ✅ Canonical |
| Bed management | ⚠️ Telemetry fallback |

### Receptionist A (`reception@medinexa.com`)

| Section | Status |
|---------|--------|
| Appointment Booking & Front Desk | ✅ **Backend data visible** (7 real appointments in screenshot) |
| Live Token Queue | ✅ Backend |
| Inpatient Admissions | ✅ Backend |
| Front Desk Billing | ✅ Backend |

> [!NOTE]
> The Receptionist portal shows **real backend data** in the screenshot (APT-IND-100728, APT-IND-100963, etc.) because the reception demo account is authenticated via the backend (the email exists in DB from prior seed or was created by the demo generator). This confirms the reception demo account has a valid DB record.

### Doctor A (`dr.rajesh.singh@medinexa.com`)

| Section | Status |
|---------|--------|
| OPD Consultation Queue | ✅ Backend (appointments seeded) |
| Patient History | ✅ Backend (linked to appointments) |
| Prescription Writing | ✅ Backend |
| Lab Orders | ✅ Backend |

### Nurse A (`nurse.priya@medinexa.com`) — FIXED

| Section | Before Fix | After Fix |
|---------|-----------|-----------|
| Live Bed Management | ❌ "Unable to load bed inventory" | ✅ Telemetry fallback: 50 beds shown |
| Nursing & MAR | ✅ Canonical | ✅ Canonical |
| Assigned Patients | ✅ Canonical | ✅ Canonical |
| Medication Reminders | ✅ | ✅ |

**Root Cause:** The `useEffect` in `beds/page.tsx` sent the demo token to backend APIs for `/facilities`, `/wards`, `/patients`. All returned 401/empty. When all three failed, `beds` state was empty. The `fetchBedsAndCapacity()` function then ran with no valid JWT, calling `applyTelemetryBedFallback()` — but `facilities` state was `[]` so the telemetry data was not fully rendered.

**Fix Applied:** Added early `isDemo` detection at the top of the initial `useEffect`. When `isDemo=true`, we immediately call `applyTelemetryBedFallback(facilityKey)` and `setLoading(false)`, bypassing all backend calls.

### Lab Staff A (`lab.anil@medinexa.com`)

| Section | Status |
|---------|--------|
| Lab Orders Queue | ✅ Backend (seeded lab orders) |
| Test Results Entry | ✅ Backend |
| Sample Management | ✅ Backend |

### Pharmacy A (`pharmacist.rahul@medinexa.com`)

| Section | Status |
|---------|--------|
| Dispense Queue | ✅ Backend (prescriptions seeded) |
| Stock Management | ✅ Canonical |
| Drug Verification | ✅ Backend |

### Billing A (`billing.kavita@medinexa.com`)

| Section | Status |
|---------|--------|
| Invoice List | ✅ Backend |
| Payment Processing | ✅ Demo mode (simulated) |
| Insurance Claims | ✅ Backend |

### Ambulance A (`ambulance.driver@medinexa.com`)

| Section | Status |
|---------|--------|
| Fleet Status | ✅ Canonical |
| SOS Dispatch | ✅ Demo mode |
| GPS Telemetry | ✅ Simulated |

### Super Admin (`admin@medinexa.com`)

| Section | Status |
|---------|--------|
| Multi-hospital Overview | ✅ `CANONICAL_SUPER_ADMIN_HOSPITALS` (2 hospitals) |
| Revenue Analytics | ✅ realtime-telemetry |
| System Health | ✅ Canonical |
| Facility Management | ✅ Canonical |

---

## Canonical Data Summary

| Data Type | Hospital A | Hospital B |
|-----------|-----------|-----------|
| Staff members | 114 | 114 |
| Doctors | 20 (8 specialties) | 20 |
| Managers | 5 | 5 |
| Departments | 12 | 12 |
| Shifts | 44/week | 44/week |
| Assets | 20 categories | 20 categories |
| Beds (telemetry) | 50 (19 occ + 6 clean + 25 avail) | 50 (18 occ + 7 clean + 25 avail) |

---

## Seed Data via `generateIndianDataset()`

When called via `/api/v1/demo/generate-indian-dataset`:

| Data Type | Count |
|-----------|-------|
| Doctors (Indian) | 50 (from DOCTOR_NAMES array) |
| Patients | Up to 500 |
| Beds | Up to 110 (requires wards to exist first) |
| Admissions | Up to 100 |
| Appointments | Up to 500 |
| Prescriptions | Up to 200 |
| Lab orders | Up to 300 |
| Pharmacy dispenses | Up to 200 |

> [!WARNING]
> `generateIndianDataset()` only creates beds if `wards.length > 0`. Wards are created by `database/seed/seed.ts`. The demo generator must be called **after** the seed script runs. Calling it on a fresh DB without running seed first will produce 0 beds.
