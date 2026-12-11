# MediNexa — Commercial Operations & Hospital Onboarding Checklist

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`

## 1. Hospital Sales Enquiry & Verified Onboarding Workflow
1. **Lead Capture:** Public visitor submits `/request-demo` -> `POST /api/v1/public/demo-enquiry` (honeypot + rate limit + consent check) -> generates `LEAD-*` reference in `AuditEvent`.
2. **KYC & Credential Verification (Manual Ops Gate):**
   - [ ] Verify Legal Entity Name, GSTIN, and Clinical Establishment Registration.
   - [ ] Verify Primary Hospital Admin identity and initial Doctors' NMC/State Medical Council registration numbers.
   - [ ] Execute Customer Agreement, SLA, and DPA (reviewed by legal counsel).
3. **Tenant Provisioning:**
   - [ ] Create `Organization` & `Facility` via Super Admin (`/super-admin/add-hospital`) — isolated from `DEMO` tenants.
   - [ ] Configure `TaxConfiguration` rules per clinical/pharmacy/SaaS category.
   - [ ] Issue `Hospital Admin` invitation (`StaffInvitation`) with mandatory TOTP MFA enrollment.
4. **Staff Training & Go-Live:**
   - [ ] Conduct role-based training (Reception, Doctor, Nurse, Lab, Pharmacy, Billing) using synthetic staging data only.
   - [ ] Verify `/api/v1/health/ready` returns HTTP 200 and backup/PITR is active.

## 2. Subscription Lifecycle, Analytics & Support Escalation
- **Subscriptions:** Trial (14 days) -> Verified Paid Activation (`ACTIVE`) -> 7-day Grace Period (`PAST_DUE`) -> `EXPIRED` (**`patientEhrReadAccess: true` preserved**). Administrative overrides require `MEDINEXA_ADMIN` + mandatory audit reason.
- **PHI-Free Platform Analytics:** Super Admin views (`/super-admin`) display aggregate operational counts (`totalFacilities`, `totalUsers`, `totalDoctors`) and system health only — zero patient names, diagnoses, or clinical notes.
- **Support & Pilot Feedback:** Facility-scoped support tickets via `SupportModule` (`/support`); pilot issues tracked without attaching unredacted PHI.

## 3. Customer Offboarding & Secure Data Export
1. Hospital Admin submits formal offboarding request.
2. Verify identity & export clinical/billing records + private `FileAttachment` archive within the contractual export window.
3. Revoke active staff sessions (`RefreshToken`), disable facility access, and execute scheduled erasure after retention/legal-hold expiry.
