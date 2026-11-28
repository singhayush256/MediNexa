# MediNexa — Doctor Payment Notification & Dashboard Sync Report

> **Generated:** 2026-11-28  
> **Scope:** Persistent + real-time doctor notifications and `Payment Completed` badge across consultation lifecycle

---

## 1. Root Causes Identified

1. `PaymentService` had no reference to `NotificationService` or `ClinicalEventBusService`, so verified payments never created in-app notifications or WebSocket `notification.created` / `appointment.updated` events.
2. `apps/web/app/dashboard/telemedicine/page.tsx` rendered static placeholder patient data instead of querying `/telemedicine/my-sessions`, and neither it nor `[sessionId]/page.tsx` rendered the `Payment Completed` badge from `appointment.invoices`.

---

## 2. Repairs Implemented

### Backend (`apps/api/src/payments/payment.service.ts`)

- On genuine first-time settlement in `verifyPayment()`:
  - Checks for an existing `Notification` (`userId: doctorUserId`, `entityType: 'Appointment'`, `entityId: appointment.id`, `title: 'Consultation Payment Received'`) to guarantee **idempotency** on webhook/verify retries.
  - Calls `notificationService.createNotification()` (which persists to PostgreSQL and emits `notification.created` on `ClinicalEventBusService` → `BedGateway` `/events` namespace for real-time delivery).
  - Notification payload includes:
    - **Title:** `Consultation Payment Received`
    - **Message:** Patient name, appointment number, consultation date & time, consultation type, amount (`₹... INR`), and `Payment Completed`.
  - Also notifies the patient (`Payment Successful & Consultation Confirmed`) and emits `appointment.updated` with `paymentStatus: 'PAID'`.
  - On idempotent transaction replay (`existingTxn`), returns `PAID` immediately **without** sending duplicate notifications.

### Frontend

- **`apps/web/app/dashboard/telemedicine/page.tsx`**: Fetches `/telemedicine/my-sessions` and renders each paid consultation card with `<span ...>Payment Completed</span>` (and `Payment Completed · Consultation Completed` once `COMPLETED`).
- **`apps/web/app/dashboard/telemedicine/[sessionId]/page.tsx`**: Displays `Payment Completed` / `Payment Completed · Consultation Completed` in the active consultation room header.
- **`apps/web/app/portal/telemedicine/page.tsx`**: Displays `Payment Completed` / `Payment Completed · Consultation Completed` and `Join Consultation` for the patient.

---

## 3. Verification Results

- Automated test 1 confirms Doctor receives persistent `Consultation Payment Received` notification and `appointment.updated` event upon payment verification.
- Automated test 2 confirms duplicate `verifyPayment()` replay produces **0** duplicate notifications.
- Automated test 3 confirms failed payment produces **0** notifications.
- Automated test 4 confirms `Invoice.paymentStatus === 'PAID'` persists after `endSession()` completes the consultation.
