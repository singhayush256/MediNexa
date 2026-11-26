# MEDINEXA — MEDICATION REMINDER ARCHITECTURE

## 1. Structured Prescription Schedule
- Doctor consultation finalization (`EhrService.finalizeConsultation`) and `ReminderService.createReminder` persist structured `MedicationReminder` rows with:
  - `medicineName`, `dosage`, `frequency`, `foodTiming` (`BEFORE_FOOD` / `AFTER_FOOD`), `startDate`, `endDate`, `scheduledTime`, `instructions`, `prescriptionItemId`.
  - PRN ("as needed") medicines are not given automatic fixed reminders unless the prescribing doctor explicitly configures `reminderTimes`.

## 2. Daily Adherence Tracking (`ReminderHistory`)
- Patient-reported actions (`TAKEN`, `SKIPPED`, `MISSED`, and late-taken notes) are stored in `ReminderHistory` anchored to `scheduledFor` (the local calendar date).
- Patient adherence events remain strictly separated from Pharmacy dispensing (`PrescriptionDispense`) and Nurse administration (`MedicationAdministration`).

## 3. Timezone & Midnight Date Rollover
- `GET /medication-reminders/today?date=YYYY-MM-DD&tz=<IANA_TIMEZONE>` uses `ReminderService.resolveLocalDateRange(dateStr, tz)` with `Intl.DateTimeFormat('en-CA', { timeZone })` (defaulting to `Asia/Kolkata`).
- At `12:00 AM` local time (`apps/web/app/portal/medication-reminders/page.tsx` via `getLocalDateKey()` + `ReminderService`), the tracker rolls over cleanly to the new calendar day:
  - Previous day's `ReminderHistory` records are never deleted or overwritten.
  - Yesterday's missed doses do not silently mark today's new dose instances as missed.
  - Refreshes and re-logins are idempotent and never duplicate daily dose instances.

## 4. Prescription Discontinuation
- `POST /pharmacy/prescriptions/:id/discontinue` records a `PrescriptionAmendment`, marks the prescription `CANCELLED`, and cancels future `ACTIVE` `MedicationReminder` rows while preserving all historical `ReminderHistory` entries.

