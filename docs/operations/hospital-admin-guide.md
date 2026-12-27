# MediNexa Hospital Administrator Operations Guide

**Role:** `HOSPITAL_ADMIN` / Medical Superintendent  
**Access Portal:** `/dashboard` & `/dashboard/admin/*`

---

## 1. Responsibilities & Privacy Guardrail

Hospital Administrators govern facility identity, physical infrastructure (departments, wards, rooms, beds), staff onboarding, billing configuration, and operational audits for their assigned `facilityId`.

> [!NOTE]
> **Clinical Privacy Boundary:** Hospital Administrators cannot read private clinical encounter notes or bypass tenant isolation (`HospitalTenantGuard` enforces facility scoping and audit logging).

---

## 2. Organization & Facility Configuration

Navigate to **Hospital Profile & Settings** (`/dashboard/admin/hospital-profile`, `/dashboard/admin/settings`):
1. **Legal Identity:** Registered hospital name, trade name, address/coordinates, and establishment license.
2. **Tax & Billing:** Facility GSTIN, invoice prefix, currency (`INR`), and `TaxConfiguration` rules.
3. **Clinical Defaults:** Consultation fee schedule and follow-up validity windows.

---

## 3. Infrastructure Setup (Departments, Wards & Physical Beds)

1. **Departments (`/dashboard/admin/departments`):** Configure clinical departments (General Medicine, Cardiology, Orthopedics, Pediatrics, Emergency, etc.).
2. **Wards, Rooms & Beds (`/dashboard/hospital/wards`, `/dashboard/hospital/rooms`, `/dashboard/hospital/beds`):**
   - Configure ward types (General, Semi-Private, Private, ICU, Emergency) and unique bed numbers (e.g., `GEN-01`, `ICU-01`).
   - Live network availability (`/api/v1/bed-availability/live`) calculates occupancy directly from active physical `Bed` records.

---

## 4. Staff Onboarding & Manager Delegation

Hospital staff cannot self-register. Every staff member requires a personal account created through single-use invitations:
1. **Managers (`/dashboard/admin/managers`):** Invite operations managers (`POST /api/v1/hrms/invitations`) and explicitly grant or revoke `INVITE_EMPLOYEES` delegation via `/api/v1/hrms/managers/:id/grant-permission` or `/revoke-permission`.
2. **Staff Invitations (`/dashboard/admin/staff`):** Invite Doctors, Nurses, Receptionists, Pharmacists, Lab Technicians, Radiologists, and Billing Staff.
3. **Security:** Single-use 64-char invitation tokens are SHA-256 hashed, expire in 7 days, and enforce strong password rules + RFC 6238 TOTP MFA.

---

## 5. Audit Logs & Support Escalation

- **Audit Console (`/dashboard/admin/audit-logs`):** Inspect facility-scoped `AuditEvent` history for authentication, role changes, bed mutations, and record access.
- **Support Tickets:** Submit operational or technical tickets via the Support console (`SupportModule`, facility-scoped).
