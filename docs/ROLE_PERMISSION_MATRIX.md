# MediNexa Role-to-Permission Matrix

**Authoritative Source:** [`packages/validation/src/permissions/role-permissions.ts`](../packages/validation/src/permissions/role-permissions.ts)  
**Permission Constants:** [`packages/validation/src/permissions/permission.constants.ts`](../packages/validation/src/permissions/permission.constants.ts)

MediNexa enforces **deny-by-default** RBAC + permission-based authorization across **16 canonical roles** and **107 explicit permissions**. Unknown roles, unknown permissions, and missing session contexts are always denied.

## Canonical Role Aliases (`normalizeRoleCode`)
| Input / Legacy Alias | Canonical Role |
|---|---|
| `ADMIN` | `HOSPITAL_ADMIN` |
| `SUPER_ADMIN` | `MEDINEXA_ADMIN` |
| `PHARMACIST` | `PHARMACY_STAFF` |
| `LAB_TECH`, `LAB_TECHNICIAN` | `LAB_STAFF` |
| `EMS_OPERATOR`, `AMBULANCE_STAFF` | `AMBULANCE_DRIVER` |
| `HOSPITAL_OWNER` | `EXECUTIVE` |
| `TRIAGE_NURSE` | `EMERGENCY_STAFF` |
| `HR_MANAGER`, `HR` | `MANAGER` |
| `INSURANCE_STAFF` | `INSURANCE_COORDINATOR` |

## Role Responsibilities Summary
| Canonical Role | Primary Portal | Key Permitted Domains |
|---|---|---|
| `PATIENT` | `/portal`, `/patient` | Self-service profile, own records, appointments, prescriptions, lab reports, billing, insurance, family, consent, health goals, bed booking |
| `DOCTOR` | `/dashboard/doctor-appointments` | Assigned patients, clinical records, prescriptions, OPD, telemedicine, CDSS, copilot, ICU, OT, admissions, discharge |
| `NURSE` | `/dashboard/nursing` | Nursing dashboard, vitals, MAR, handover, triage, beds, admissions, emergency, ICU, OT |
| `RECEPTIONIST` | `/dashboard/reception` | Reception, appointments, OPD, queue, triage, admissions, bed bookings |
| `LAB_STAFF` | `/dashboard/lab` | Lab dashboard, lab orders, lab reports create/verify, blood bank |
| `RADIOLOGIST` | `/dashboard/radiology` | Radiology dashboard & reports, lab orders read |
| `PHARMACY_STAFF` | `/dashboard/pharmacy` | Pharmacy dashboard, prescriptions read/dispense, drug inventory, forecasting, controlled audits |
| `WARD_MANAGER` | `/dashboard/manager` | Ward/bed management, admissions, discharge, bed bookings, MAR, handover, ICU |
| `EMERGENCY_STAFF` | `/dashboard/emergency` | Emergency department, triage, EMS dispatch, beds read |
| `AMBULANCE_DRIVER` | `/dashboard/emergency-ambulance` | EMS read/dispatch, ambulance driver console |
| `BILLING_STAFF` | `/dashboard/billing` | Billing, invoices, payments, claims, finance, revenue, procurement |
| `INSURANCE_COORDINATOR` | `/dashboard/insurance` | Insurance claims, billing invoice read |
| `MANAGER` | `/dashboard/manager` | Operations & HRMS management, staff scheduling, quality read |
| `EXECUTIVE` | `/dashboard` | Read-only executive oversight across clinical, analytics, finance, quality, and monitoring |
| `HOSPITAL_ADMIN` | `/dashboard` | Full hospital-tenant operational, staff, role, backup, subscription, and clinical oversight |
| `MEDINEXA_ADMIN` | `/super-admin` | Platform-wide super-admin governance, hospital onboarding, system & support management |
