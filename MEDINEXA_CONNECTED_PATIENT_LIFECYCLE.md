# MEDINEXA — CONNECTED PATIENT LIFECYCLE

## End-to-End Architecture Mapping
`PORTAL / DASHBOARD → CONTROLLER → SERVICE → PRISMA MODEL → CROSS-MODULE SYNC`

1. **Patient Identity & Cross-Hospital Association**
   - `AuthService` / `PatientService` → `PersonIdentityService` → `User` + `PatientProfile.patientCode` (`MNX-PAT-00000001`) + `AuditEvent` (`PATIENT_REGISTERED_AT_FACILITY`).
2. **Appointments (Online + Reception)**
   - `/portal/appointments` & `/dashboard/reception` → `AppointmentController` → `AppointmentService` → `Appointment` (`MNX-APT-00000001`).
3. **Doctor Consultation & Longitudinal Patient360**
   - `/dashboard/doctor-appointments` & `Patient360Drawer` → `EhrController` → `EhrService.getPatientClinicalTimeline` & `EhrService.finalizeConsultation`.
   - Preserves original encounter date, doctor, hospital, department, diagnoses, SOAP notes, vitals, lab/radiology results, prescriptions, and admissions.
   - Blocks `RECEPTIONIST`, `PHARMACY_STAFF`, `LAB_STAFF`, and `BILLING_STAFF` from unrestricted full-history endpoints; logs `CLINICAL_HISTORY_ACCESSED` in `AuditEvent`.
4. **Prescription → Pharmacy & Medication Reminder Sync**
   - Inside `EhrService.finalizeConsultation` (`$transaction`), finalizing a consultation with medicines atomically creates:
     - `Prescription` + `PrescriptionItem` (`ISSUED`)
     - `MedicationOrder` + `MedicationItem` (`PRESCRIBED`) for Pharmacy
     - `MedicationReminder` slots (Morning/Afternoon/Evening/Night or custom doctor times, excluding PRN unless explicitly scheduled)
     - Patient `Notification` (`PRESCRIPTION_ISSUED`) + `CONSULTATION_FINALIZED` & `PRESCRIPTION_CREATED` events.
5. **Pharmacy Dispensing**
   - `GET /pharmacy/patient-lookup/:patientCode` → `PharmacyService.lookupPatientPrescriptionsByCode` (masked verification + active facility orders).
   - `POST /pharmacy/dispense` → `PharmacyService.dispenseMedication` (transactional stock deduction, expiry/negative-stock protection, `InventoryTransaction`, partial/full dispensing, `MEDICINE_DISPENSED` event).
   - `POST /pharmacy/prescriptions/:id/discontinue` preserves `PrescriptionAmendment` and cancels future reminders without deleting adherence history.
6. **Laboratory Workflow**
   - `GET /lab/patient-lookup/:patientCode` → `LabService.lookupPatientOrdersByCode` (facility-scoped pending orders).
   - `POST /lab/orders/:id/{collect,receive,process}` → `POST /lab/items/:itemId/result` → `POST /lab/results/:id/verify`.
   - Upon full order verification, `LabService.verifyLabResult` creates a patient `Notification` (`LAB_RESULT_READY`: `"Your laboratory report is ready to view in MediNexa."`).
7. **Admission, Bed Lifecycle & Discharge**
   - `BedBookingService` (`REQUESTED → APPROVED → CONVERTED_TO_ADMISSION`) and `BedService` (`AVAILABLE → RESERVED → OCCUPIED → CLEANING → AVAILABLE`).

