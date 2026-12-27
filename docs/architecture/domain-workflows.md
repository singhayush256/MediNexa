# MediNexa Domain Workflows & Core Invariants

Consolidated reference of end-to-end clinical, identity, onboarding, discovery, telemedicine, and insurance workflows enforced across the platform.

---

## 1. Platform Onboarding & Governance Hierarchy

```text
SUPER ADMIN -> HOSPITAL (HOSP-000001 / MNX-HOSP-*) -> HOSPITAL ADMIN -> MANAGER -> STAFF
PATIENTS -> Independent Public Self-Registration (/auth/register)
```

- **Single Super Admin Invariant:** Platform-level governance (`MEDINEXA_ADMIN`) is provisioned exclusively through controlled administration, never public self-registration.
- **Invite-Only Employee Onboarding:** Doctors, nurses, receptionists, lab staff, pharmacists, and billing staff cannot self-register. Accounts are created by accepting single-use SHA-256-hashed invitations (`MNX-EMP-{ROLE}-{RANDOM6}`, 7-day TTL) via `/api/v1/auth/invitations/verify` and `/accept`.
- **Manager Delegation:** Managers require explicit `INVITE_EMPLOYEES` permission (`ManagerPermission`) granted by a `HOSPITAL_ADMIN` before onboarding staff within their own `facilityId`.
- **Zero-Data Baseline:** Newly onboarded facilities, staff accounts, and registered patients start with clean, non-fabricated records.
- **Role Segregation:** Receptionists manage intake, queues, and operational bed coordination but are blocked from private clinical encounters, SOAP notes, and clinical history endpoints.

---

## 2. Lifetime Patient ID & Unified Appointment Sequence

- **Patient Code (`MNX-PAT-00000001`):** Stored on `PatientProfile.patientCode` (`@unique`), allocated atomically inside Prisma transactions via `PersonIdentityService.allocateNextSequence('PATIENT_CODE', 'MNX-PAT', tx)` across both public registration and reception registration. Never overwritten on login or cross-hospital visits.
- **Duplicate Detection & Merge:** `POST /patients/detect-duplicates` identifies email, phone, and name+DOB matches without auto-merging; `POST /patients/merge` (admin only) transactionally consolidates encounters, appointments, prescriptions, labs, admissions, reminders, and insurance while auditing the merge.
- **Unified Appointments (`MNX-APT-00000001`):** Online portal bookings (`/portal/appointments`) and walk-in reception bookings (`/dashboard/reception`) share `AppointmentService.bookAppointment()`, backed by `SequenceCounter`, `@@unique([doctorId, appointmentDate, startTime])`, `idempotencyKey`, and `bookingSource` (`ONLINE_PORTAL`, `RECEPTION_WALK_IN`, `EMERGENCY`).

---

## 3. Connected Patient Clinical Lifecycle

1. **Consultation Finalization (`EhrService.finalizeConsultation`):** Inside a single `prisma.$transaction`, finalizing a consultation with prescribed drugs atomically creates `Prescription` + `PrescriptionItem` (`ISSUED`), `MedicationOrder` + `MedicationItem` (`PRESCRIBED`), structured `MedicationReminder` slots (excluding PRN unless explicitly scheduled), patient `Notification`, and `ClinicalEventBusService` events.
2. **Pharmacy Dispensing (`PharmacyService`):** `GET /pharmacy/patient-lookup/:patientCode` fetches facility-scoped active orders; `POST /pharmacy/dispense` performs atomic stock checks (`stockQuantity >= dispenseQuantity`), expiry validation, over-dispense protection, and `InventoryTransaction` logging. `POST /pharmacy/prescriptions/:id/discontinue` cancels future active reminders while preserving `ReminderHistory`.
3. **Laboratory Verification (`LabService` / `LaboratoryService`):** Barcode collection (`collect` -> `receive` -> `process`) -> result entry -> pathologist verification (`FINAL`, immutable with versioned amendments) -> `CRITICAL_LAB` alerts and `LAB_RESULT_READY` patient notifications.
4. **Medication Reminders & Midnight Rollover (`ReminderService`):** `GET /medication-reminders/today?date=YYYY-MM-DD&tz=<IANA>` resolves the user's local calendar window (`Intl.DateTimeFormat('en-CA', { timeZone })`, defaulting to `Asia/Kolkata`), keeping `TAKEN`/`SKIPPED`/`MISSED` adherence records anchored to their date without overwriting historical days.

---

## 4. 60 km Hospital Discovery & LocationIQ Integration

- **Endpoints:** `GET /api/v1/public/nearby-hospitals`, `GET /api/v1/facilities/nearby`, `GET /api/v1/locations/hospitals/nearby`, `GET /api/v1/locations/search`, `GET /api/v1/locations/reverse`, and `GET /api/v1/locations/directions`.
- **Single Server-Side Token:** `LOCATIONIQ_API_KEY` stays strictly on the backend (`LocationIqService`); browser map rendering (`InteractiveHospitalMap`) uses Leaflet + OpenStreetMap tiles.
- **60 km Strategy:** Because LocationIQ `/v1/nearby` caps single queries at `30,000 m`, `60 km` searches perform a bounded 7-centre sweep (origin + 6 surrounding points), deduplicate POIs, and filter strictly by Haversine distance (`<= 60 km`).
- **Network vs. External Hospitals:** MediNexa network facilities (`isNetworkHospital: true`) display live verified bed counts from PostgreSQL (`HospitalBedStatus`/`Bed`); external LocationIQ hospitals always display `LIVE BED DATA NOT CONNECTED` and never fabricate bed numbers or reservation support.

---

## 5. Telemedicine Payment Sync, LiveKit & WebRTC Signaling

- **Payment -> Session Sync:** `PaymentService.verifyPayment()` validates caller ownership, claims `PaymentOrder` atomically, confirms the appointment (`REQUESTED -> CONFIRMED`), creates a `PAID` `Invoice`, provisions `TelemedicineSession` (`SCHEDULED`), and notifies the assigned doctor. Completing a session (`endSession()`) marks the appointment `COMPLETED` without altering `Invoice.paymentStatus`.
- **Media & Signaling:**
  - LiveKit ephemeral room tokens (`TelemedicineService.joinSession()`) validate participant identity and configurable join windows (`TELEMEDICINE_JOIN_WINDOW_MINUTES_*`).
  - `BedGateway` (`/events` namespace) handles WebRTC signaling (`telemed:room-peers` + `telemed:peer-joined` to avoid Patient-first join-order stalls, plus `telemed:media-state` and `telemed:call-ended`) scoped to `telemed_${sessionId}`.
  - Recording requires explicit dual-party consent (`authorizeSessionRecording()`).

---

## 6. Insurance & TPA Claims Workflow

- **Backend:** `InsuranceController` & `InsuranceService` (`apps/api/src/insurance/`), backed by `InsuranceProvider`, `InsurancePolicy`, `InsuranceClaim`, `ClaimDocument`, and `ClaimAuditLog`.
- **Lifecycle:** `DRAFT -> SUBMITTED -> UNDER_REVIEW -> QUERY_RAISED -> APPROVED / REJECTED -> SETTLED`, scoped to tenant/patient ownership and explicitly distinguishing MediNexa-tracked statuses from external insurer API integrations.
