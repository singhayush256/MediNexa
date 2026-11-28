# MediNexa — Hospital Admin Navigation Audit

**Generated:** 2026-11-28  
**Scope:** `apps/web/components/dashboard/DashboardSidebar.tsx`, `apps/web/app/dashboard/layout.tsx`, `apps/web/app/dashboard/doctors/page.tsx`

---

## 1. Audited Sidebar Sections & Child Inventory

| Section | Items | Canonical Routes |
|---|---|---|
| **Command Center** | Executive Overview, Live Operations, System Health & Alerts | `/dashboard`, `/dashboard/command-center`, `/dashboard/system-health` |
| **People & Organization** | Staff Management, **Doctors** (Doctor Administration + Doctor Directory), **Managers** (Manager Administration + Manager Operations), Staff HRMS & Leave, Departments, Roles & Permissions, Shifts & Rosters, Staff Attendance | `/dashboard/admin/staff`, `/dashboard/admin/doctors`, `/dashboard/doctors`, `/dashboard/admin/managers`, `/dashboard/manager`, `/dashboard/hrms`, `/dashboard/admin/departments`, `/dashboard/admin/roles`, `/dashboard/admin/shifts`, `/dashboard/admin/attendance` |
| **Patient Operations** | Assigned Patients, Appointment Booking, Inpatient Wards & Admissions, Nursing & MAR, Emergency Room, Emergency SOS & Fleet | `/dashboard/patients`, `/dashboard/appointments`, `/dashboard/admissions`, `/dashboard/nursing/mar`, `/dashboard/emergency`, `/dashboard/emergency-ambulance` |
| **Diagnostics & Prescriptions** | Radiology & PACS, Lab Reports, Pharmacy Module, Doctor Prescriptions, Medication Reminders | `/dashboard/radiology`, `/dashboard/lab`, `/dashboard/pharmacy`, `/dashboard/pharmacy/prescriptions`, `/dashboard/medication-reminders` |
| **Finance & Claims** | Hospital Revenue, Patient Billing & Invoices, Claims Management, Procurement Payments | `/dashboard/revenue`, `/dashboard/billing`, `/dashboard/insurance`, `/dashboard/procurement/payments` |
| **Resources & Assets** | Procurement, Pharmacy Inventory, Equipment & Medical Assets, Live Bed Management, Ward Operations & Staffing, Bed Booking Queue, Nearby Hospital Network | `/dashboard/procurement`, `/dashboard/inventory`, `/dashboard/admin/assets`, `/dashboard/hospital/beds`, `/dashboard/ward-manager`, `/dashboard/bed-bookings`, `/dashboard/nearby-hospitals` |
| **Analytics & Specialized AI** | Advanced Analytics, AI Occupancy Forecast, Patient Digital Twin, Health Score 2.0, Clinical AI Copilot, AI Predictive Health Engine, AI Inventory Forecast, Telemedicine, EHR Records Ingestion | `/dashboard/analytics`, `/dashboard/ai/occupancy-forecast`, `/dashboard/patients/digital-twin`, `/dashboard/health-score`, `/dashboard/copilot`, `/dashboard/ai/predictive-health`, `/dashboard/pharmacy/forecasting`, `/dashboard/telemedicine`, `/dashboard/records/import` |
| **Administration** | Hospital Profile, Hospital Settings, Documents & Templates, Notifications Hub, ABDM & Consent Gateway, Quality & Compliance, Audit Trail Logs, Security & SOC Center, Disaster Recovery & Backup, SMS Gateway (DLT), Hospital Demo Dataset | `/dashboard/admin/hospital-profile`, `/dashboard/admin/settings`, `/dashboard/admin/templates`, `/dashboard/notifications`, `/dashboard/abdm`, `/dashboard/quality`, `/dashboard/admin/audit-logs`, `/dashboard/security`, `/dashboard/admin/backup`, `/dashboard/admin/sms`, `/dashboard/admin/demo-data` |
