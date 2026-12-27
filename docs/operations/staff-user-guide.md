# MediNexa Hospital Staff Operations Manual

**Target Audience:** Receptionists, Doctors, Nurses, Pharmacists, Laboratory Technicians, Radiologists, Billing Executives, and Emergency Teams.

---

## 1. Receptionist / Front Desk (`/dashboard/reception`, `/dashboard/appointments`)
1. **Patient Lookup & Registration:** Search by mobile number or `MNX-PAT-*` code; register new patients to allocate an atomic permanent UHID (`PersonIdentityService`).
2. **Appointment Booking & Check-In:** Book doctor slots (`MNX-APT-*`, protected against double-booking with `409 Conflict`) and issue OPD queue tokens.
3. **Privacy Boundary:** Receptionists handle scheduling, queues, and bed coordination, and are blocked from clinical SOAP notes and longitudinal EHR endpoints.

---

## 2. Doctor / Clinician Workstation (`/dashboard/doctor-appointments`, `/dashboard/clinical`)
1. **OPD Queue & Patient360:** Call queued patients (`IN_CONSULTATION`) and review longitudinal encounters, vitals, allergies, and prior diagnostic results.
2. **Clinical Notes & Diagnoses:** Author structured SOAP notes (`DRAFT` -> `SIGNED`, with immutable versioned `AMENDED` history) and ICD-10 diagnoses.
3. **Orders & E-Prescriptions:** Issue digital prescriptions (with dosage, frequency, `BEFORE_FOOD`/`AFTER_FOOD` timing) and dispatch lab/radiology orders inside `finalizeConsultation`.

---

## 3. Nurse / Inpatient Ward Operations (`/dashboard/nursing`, `/dashboard/icu`)
1. **Admissions & Bed Allocation:** Allocate available beds atomically (`AVAILABLE` / `RESERVED -> OCCUPIED`).
2. **Vitals & MAR:** Record BP, pulse, SpO2, temperature, respiratory rate, and Medication Administration Records (MAR).
3. **Discharge & Sanitization:** On discharge, bed status transitions `OCCUPIED -> CLEANING` and returns to `AVAILABLE` only after cleaning verification (`POST /beds/:id/clean`).

---

## 4. Pharmacist / Dispensary (`/dashboard/pharmacy`)
1. **Prescription Verification:** Look up active facility orders via patient code (`GET /pharmacy/patient-lookup/:patientCode`).
2. **Batch & Expiry Validation:** Select non-expired stock batches; `POST /pharmacy/dispense` executes atomic stock deduction (`stockQuantity >= dispenseQuantity`) and prevents over-dispensing.

---

## 5. Laboratory & Radiology (`/dashboard/lab`, `/dashboard/radiology`)
1. **Specimen Workflow:** Register specimens -> `collect` -> `receive` -> `process` -> enter quantitative/qualitative results.
2. **Verification & Alerts:** Pathologist/clinician sign-off marks results `FINAL` (versioned amendments via `LabResultVersion`), triggers `CRITICAL_LAB` alerts when out of range, and sends `LAB_RESULT_READY` notifications.

---

## 6. Billing & Insurance (`/dashboard/billing`, `/dashboard/insurance`)
1. **Invoicing:** Consolidate consultation, inpatient, lab, and pharmacy charges under facility `TaxConfiguration` (SAC/HSN rules).
2. **Payments & Refunds:** Process verified Razorpay orders/webhooks and partial refunds (`CreditNote`) with reconciliation (`/payments/reconciliation`).
3. **Discharge Clearance:** Complete multi-department clearance (`PHARMACY`, `LAB`, `WARD`, `BILLING`) prior to final discharge.

---

## 7. Emergency & Ambulance (`/dashboard/emergency`, `/dashboard/ems`)
1. **Triage:** Register walk-in or ambulance arrivals with Red/Yellow/Green triage severity.
2. **Dispatch & Tracking:** Assign available ambulances/drivers atomically (`409 Conflict` if already dispatched) and monitor transit status updates (`EN_ROUTE_TO_PICKUP -> AT_PICKUP -> PATIENT_ONBOARD -> ARRIVED_AT_FACILITY`).
