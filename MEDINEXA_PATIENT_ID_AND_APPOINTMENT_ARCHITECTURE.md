# MEDINEXA — PATIENT ID & APPOINTMENT ARCHITECTURE

## 1. Permanent Lifetime Patient ID (`MNX-PAT-00000001`)
- **Database Model:** `PatientProfile.patientCode` (`@unique @map("patient_code")`) + `User.patientId` (`@unique @map("patient_id")`) + `User.medinexaPersonId` (`@unique @map("medinexa_person_id")`).
- **Atomic Sequence Generation:** `SequenceCounter` (`sequence_counters`) via `PersonIdentityService.allocateNextSequence('PATIENT_CODE', 'MNX-PAT', tx)` inside Prisma transactions.
- **Unified Registration Entrypoints:**
  - Public Registration (`AuthService.register`, `AuthService.registerVerifyTotp`)
  - Hospital / Reception Registration (`PatientService.createPatientProfile`)
  - Both allocate through the centralized `PersonIdentityService`, never frontend JavaScript, and never overwrite an existing patient code on login or hospital transfer.
- **Duplicate Prevention & Safe Merge:**
  - `POST /patients/detect-duplicates` identifies exact email, phone, and name+DOB matches without auto-merging.
  - `POST /patients/merge` (Admin / Super Admin only) reassigns encounters, appointments, prescriptions, lab/radiology orders, admissions, bed bookings, reminders, and insurance records inside a single database transaction, preserving legacy ID aliases and full `AuditEvent` history.
- **Identity vs Authorization:** A Patient Code is an identifier, not an authorization token. Reception receives operational details (`maskedPhone`, registration status), while longitudinal EHR access is gated by clinical role, treatment relationship, and audit logging.

## 2. Unified Online & Offline Appointment Sequence (`MNX-APT-00000001`)
- **Single Service:** Both online Patient Portal bookings and offline Reception walk-in bookings route through `AppointmentService.bookAppointment` (`apps/api/src/appointment/appointment.service.ts`).
- **Global Sequence:** Allocated atomically via `SequenceCounter` (`APPOINTMENT_NUMBER` -> `MNX-APT-00000001`), protected by `Appointment.appointmentNumber @unique`. Cancelled or no-show appointments never release their sequence number for reuse.
- **Concurrency & Idempotency:**
  - Double-booking prevented by `@@unique([doctorId, appointmentDate, startTime])` and in-transaction slot conflict checks.
  - `Appointment.idempotencyKey @unique` prevents duplicate bookings on retried network requests.
  - `bookingSource` distinguishes `ONLINE_PORTAL`, `RECEPTION_WALK_IN`, and `EMERGENCY`.

