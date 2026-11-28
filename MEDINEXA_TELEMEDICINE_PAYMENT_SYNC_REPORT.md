# MediNexa — Telemedicine Payment Synchronization Report

> **Generated:** 2026-11-28  
> **Scope:** End-to-end payment verification, appointment confirmation, invoice linkage, and status separation

---

## 1. Existing Architecture Inspected

- `apps/api/src/payments/payment.service.ts` & `payment.controller.ts` & `payments.module.ts`
- `apps/api/src/appointment/appointment.service.ts`
- `apps/web/components/payments/RazorpayCheckoutModal.tsx`
- `apps/web/app/portal/appointments/page.tsx`
- `database/prisma/schema.prisma` (`Appointment`, `Invoice`, `BillingInvoice`, `PaymentTransaction`, `TelemedicineSession`)

---

## 2. Root Causes Identified

1. **Disconnected Payment Settlement:** `PaymentService.verifyPayment()` created a `BillingInvoice`, `BillingLineItem`, and `PaymentTransaction`, but did **not** update the linked `Appointment`, did **not** create an `Invoice` linked to `appointmentId`, and did **not** provision a `TelemedicineSession` for `TELEMEDICINE` appointments.
2. **Client-Side Fake Payment Tag:** `apps/web/app/portal/appointments/page.tsx` appended `[PAID: ...]` to `notes` instead of calling `/payments/create-order` and `/payments/verify`.
3. **Missing Auth Header in Checkout Modal:** `RazorpayCheckoutModal.tsx` omitted the `Authorization: Bearer <token>` header when calling `JwtAuthGuard`-protected `/payments/create-order` and `/payments/verify`.
4. **Missing Invoice/Session Relations on Appointment Queries:** `AppointmentService.getAppointments()` and `getAppointmentById()` did not include `invoices` or `telemedicineSession`.

---

## 3. Repairs Implemented

| Component | Change |
|-----------|--------|
| `apps/api/src/payments/payments.module.ts` | Imported `NotificationModule` so `PaymentService` can dispatch persistent & real-time notifications. |
| `apps/api/src/payments/payment.service.ts` | Inside `$transaction`: validates `appointment.patientId === resolvedPatientId`, transitions `REQUESTED` → `CONFIRMED`, creates `Invoice` linked to `appointmentId` with `paymentStatus: PAID`, and auto-provisions `TelemedicineSession` (`SCHEDULED`) for `TELEMEDICINE` appointments. |
| `apps/api/src/appointment/appointment.service.ts` | Included `invoices` and `telemedicineSession` in `getAppointments()` and `getAppointmentById()`. |
| `apps/api/src/telemedicine/telemedicine.service.ts` | `endSession()` marks `Appointment.status = COMPLETED` + `completedAt` **without modifying** `Invoice.paymentStatus`, preserving `PAID` after consultation completion. |
| `apps/web/components/payments/RazorpayCheckoutModal.tsx` | Added `Authorization: Bearer <token>` header on `/payments/create-order` and `/payments/verify`. |
| `apps/web/app/portal/appointments/page.tsx` | Wired `PAY_NOW` bookings to call `/payments/create-order` and `/payments/verify` with `entityId: appointment.id`. |

---

## 4. State Separation

| Payment Lifecycle (`Invoice.paymentStatus`) | Consultation Lifecycle (`Appointment.status`) |
|---------------------------------------------|----------------------------------------------|
| `PENDING` / `PAID` | `REQUESTED` → `CONFIRMED` → `IN_PROGRESS` → `COMPLETED` |

- `Payment Completed` remains `PAID` before, during, and after consultation completion.
- Doctors and patients cannot manually flip `paymentStatus` via the browser; only server-side `verifyPayment()` sets `PAID`.
