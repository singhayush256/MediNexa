# MediNexa — Dashboard-to-Detail Page Mapping

> **Generated:** 2026-11-28  
> **Purpose:** Verify every dashboard KPI card leads to a populated detail page

---

## Portal 1 — Patient Dashboard Cards

| Dashboard Card | KPI Displayed | Detail Route | Backend Endpoint | Demo Data Available | Status |
|----------------|--------------|-------------|-----------------|--------------------|----|
| Upcoming Appointments | "Tomorrow at 10:30 AM" | `/portal/appointments` | `GET /appointments?patientId=` | ✅ Demo persona field | ✅ |
| Active Medicines | 3 | `/portal/medication-reminders` | `GET /medicine-reminders?patientId=` | ✅ `sampleMedicines` array | ✅ |
| Health Score | 88 | `/portal/health-score` | Local calculation | ✅ `healthScore` field | ✅ |
| Last Vitals | BP 120/80, HR 72 | `/portal/medical-records` | `GET /vitals?patientId=` | ✅ `vitals` block | ✅ |
| Lab Reports | (count) | `/portal/lab-reports` | `GET /lab-orders?patientId=` | ❌ No demo fallback | ⚠️ |
| Prescriptions | (count) | `/portal/prescriptions` | `GET /prescriptions?patientId=` | ✅ `sampleMedicines` as proxy | ⚠️ |
| Admissions | (count) | `/portal/admissions` | `GET /admissions?patientId=` | ❌ No demo fallback | ⚠️ |
| Bed Status | "Home Telemetry" | `/portal/live-beds` | `GET /bed-availability/live` | ✅ Telemetry | ✅ |
| Insurance | — | `/portal/insurance` | `GET /insurance?patientId=` | ❌ No demo fallback | ❌ |
| Family | — | `/portal/family` | `GET /family?patientId=` | ❌ No demo fallback | ❌ |
| Notifications | — | `/portal/notifications` | `GET /notifications?userId=` | ❌ No demo fallback | ❌ |

**Legend:** ✅ Working | ⚠️ Partial | ❌ Missing

---

## Portal 2 — Hospital Admin Dashboard Cards

| Dashboard Card | KPI | Detail Route | Data Source | Status |
|----------------|-----|-------------|------------|--------|
| Total Staff | 228 | `/dashboard/admin/staff` | `CANONICAL_STAFF` | ✅ |
| Active Doctors | 20 | `/dashboard/admin/doctors` | `CANONICAL_DOCTORS` | ✅ |
| Departments | 12 | `/dashboard/admin/departments` | `CANONICAL_DEPARTMENTS` | ✅ |
| Live Bed Count | 50 (telemetry) | `/dashboard/hospital/beds` | `realtime-telemetry.ts` | ✅ |
| Occupancy Rate | 76% (Hospital A) | `/dashboard/hospital/beds` | telemetry | ✅ |
| Today's Revenue | ₹8.4L | `/dashboard/analytics` | telemetry | ✅ |
| Appointments Today | From backend | `/dashboard/appointments` | Backend DB | ✅ (backend working) |
| Active Admissions | From backend | `/dashboard/admissions` | Backend DB | ✅ |
| Emergency Queue | Red: 2, Orange: 1 | `/dashboard/emergency` | telemetry | ✅ |
| Staff Attendance | From backend | `/dashboard/admin/attendance` | Backend DB | ⚠️ |
| Assets | 20 | `/dashboard/admin/assets` | `CANONICAL_ASSETS` | ✅ |

---

## Portal 2 — Nurse Dashboard Cards

| Dashboard Card | KPI | Detail Route | Data Source | Status |
|----------------|-----|-------------|------------|--------|
| Live Bed Inventory | 50 beds (telemetry) | `/dashboard/hospital/beds` | telemetry fallback | ✅ **FIXED** |
| Assigned Patients | From backend | `/dashboard/nursing` | Backend DB | ✅ |
| Medication Reminders | From backend | `/dashboard/medication-reminders` | Backend DB | ✅ |
| Ward Operations | From backend | `/dashboard/nursing` | Backend DB | ✅ |

---

## Portal 2 — Receptionist Dashboard Cards

| Dashboard Card | KPI | Detail Route | Data Source | Status |
|----------------|-----|-------------|------------|--------|
| Appointment Booking | 7 appointments | `/dashboard/appointments` | **Backend DB** | ✅ |
| Token Queue | Active tokens | `/dashboard/appointments` (live queue) | Backend DB | ✅ |
| Inpatient Admissions | Count | `/dashboard/admissions` | Backend DB | ✅ |
| Front Desk Billing | Pending | `/dashboard/billing` | Backend DB | ✅ |

---

## Portal 2 — Doctor Dashboard

| Card | KPI | Route | Source | Status |
|------|-----|-------|--------|--------|
| OPD Queue | Active patients | `/dashboard/appointments` | Backend DB | ✅ |
| Today's Schedule | Slots | Doctor schedule | Backend DB | ✅ |
| Prescriptions | Count | `/dashboard/prescriptions` | Backend DB | ✅ |
| Lab Orders | Count | `/dashboard/lab` | Backend DB | ✅ |

---

## Portal 2 — Lab Dashboard

| Card | KPI | Route | Source | Status |
|------|-----|-------|--------|--------|
| Pending Orders | Count | `/dashboard/lab` | Backend DB | ✅ |
| Completed Today | Count | `/dashboard/lab` | Backend DB | ✅ |
| Urgent Samples | Count | `/dashboard/lab` | Backend DB | ✅ |

---

## Portal 2 — Super Admin Dashboard

| Card | KPI | Route | Source | Status |
|------|-----|-------|--------|--------|
| Total Hospitals | 2 | `/dashboard/super-admin` | `CANONICAL_SUPER_ADMIN_HOSPITALS` | ✅ |
| Total Staff | 456 | `/dashboard/super-admin` | Canonical sum | ✅ |
| System Revenue | ₹16.8L/day | `/dashboard/super-admin` | telemetry | ✅ |
| Network Bed Occupancy | 76% avg | `/dashboard/super-admin` | telemetry | ✅ |

---

## Summary Table: Cards That Lead to Blank Pages

| Portal | Role | KPI Card | Route | Fix Needed |
|--------|------|----------|-------|-----------|
| Portal 1 | Patient | Lab Reports count | `/portal/lab-reports` | Add canonical demo lab records |
| Portal 1 | Patient | Admissions count | `/portal/admissions` | Add canonical demo admission |
| Portal 1 | Patient | Insurance card | `/portal/insurance` | Add canonical demo insurance |
| Portal 1 | Patient | Notifications | `/portal/notifications` | Add canonical demo notifications |
| Portal 2 | Nurse | Live Beds (was 0) | `/dashboard/hospital/beds` | ✅ Fixed — telemetry fallback |
