# MediNexa Role-to-Permission Matrix

**Authoritative Source:** [`role-permissions.ts`](../../packages/validation/src/permissions/role-permissions.ts)  
**Permission Constants:** [`permission.constants.ts`](../../packages/validation/src/permissions/permission.constants.ts)

MediNexa enforces **deny-by-default** RBAC + permission-based authorization across **16 canonical roles** and **107 explicit permissions**. Unknown roles, unknown permissions, and missing session contexts are always denied.

---

## 1. Canonical Role Aliases (`normalizeRoleCode`)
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

---

## 2. Role Responsibilities Summary
| Canonical Role | Primary Portal | Key Permitted Domains |
|---|---|---|
| `PATIENT` | `/portal`, `/patient` | Self-service profile, own records, appointments, prescriptions, lab reports, billing, insurance, family, consent, health goals, bed booking |
| `DOCTOR` | `/dashboard/doctor-appointments` | Assigned patients, clinical records, prescriptions, OPD, telemedicine, CDSS, copilot, ICU, OT, admissions, discharge |
| `NURSE` | `/dashboard/nursing` | Nursing dashboard, vitals, MAR, handover, triage, beds, admissions, emergency, ICU, OT |
| `RECEPTIONIST` | `/dashboard/reception` | Reception, appointments, OPD, queue, triage, admissions, bed bookings (clinical notes/EHR blocked) |
| `LAB_STAFF` | `/dashboard/lab` | Lab dashboard, lab orders, lab reports create/verify, blood bank |
| `RADIOLOGIST` | `/dashboard/radiology` | Radiology dashboard & reports, lab orders read |
| `PHARMACY_STAFF` | `/dashboard/pharmacy` | Pharmacy dashboard, prescriptions read/dispense, drug inventory, forecasting, controlled audits |
| `WARD_MANAGER` | `/dashboard/manager` | Ward/bed management, admissions, discharge, bed bookings, MAR, handover, ICU |
| `EMERGENCY_STAFF` | `/dashboard/emergency` | Emergency department, triage, EMS dispatch, beds read |
| `AMBULANCE_DRIVER` | `/dashboard/emergency-ambulance` | EMS read/dispatch, ambulance driver console |
| `BILLING_STAFF` | `/dashboard/billing` | Billing, invoices, payments, claims, finance, revenue, procurement |
| `INSURANCE_COORDINATOR` | `/dashboard/insurance` | Insurance claims, billing invoice read |
| `MANAGER` | `/dashboard/manager` | Operations & HRMS management, staff scheduling, quality read, delegated staff invites |
| `EXECUTIVE` | `/dashboard` | Read-only executive oversight across clinical, analytics, finance, quality, and monitoring |
| `HOSPITAL_ADMIN` | `/dashboard` | Full hospital-tenant operational, staff, role, backup, subscription, and clinical oversight |
| `MEDINEXA_ADMIN` | `/super-admin` | Platform-wide super-admin governance, hospital onboarding, system & support management |

---

## 3. Staff Onboarding Delegation Constraints
```text
MEDINEXA_ADMIN  ──(Provisions)──> Hospital Facility & Initial HOSPITAL_ADMIN
HOSPITAL_ADMIN  ──(Invites)─────> MANAGER + Operational Staff (own facilityId only)
MANAGER         ──(Invites)─────> Operational Staff (only when granted INVITE_EMPLOYEES)
Operational Roles & PATIENT ────> Cannot invite or escalate roles
```

- Hospital staff **cannot self-register** via public registration.
- `MANAGER` accounts cannot invite `HOSPITAL_ADMIN` or other `MANAGER` accounts, and lose invite capability immediately if `ManagerPermission` is revoked.

---

## 4. Bed Management Write Matrix (`BedService.assertBedPermission`)
- **Read Network Availability (`/api/v1/bed-availability/live`):** Public / all authenticated roles (sanitized aggregate counts, zero PHI).
- **Physical Bed Registration/Editing:** `HOSPITAL_ADMIN` and authorized `WARD_MANAGER`/`MANAGER` (`BED_REGISTER` / `BED_EDIT`), own `facilityId` only.
- **Reserve / Assign / Transfer / Release:** `HOSPITAL_ADMIN`, `DOCTOR`, `NURSE`, `RECEPTIONIST`, and authorized `MANAGER` (`BED_RESERVE`, `BED_ASSIGN`, `BED_TRANSFER`, `BED_RELEASE`).
- **Sanitization (`CLEANING -> AVAILABLE`):** `HOSPITAL_ADMIN`, `NURSE`, cleaning staff, and authorized `MANAGER` (`BED_CLEAN`). Direct `OCCUPIED -> AVAILABLE` bypass is forbidden (`400`/`409`).
- **Demo Accounts (`isDemo: true`):** Strictly read-only across all bed mutation endpoints (`403 Forbidden`).
