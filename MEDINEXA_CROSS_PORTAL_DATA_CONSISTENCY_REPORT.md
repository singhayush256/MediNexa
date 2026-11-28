# MediNexa — Cross-Portal Data Consistency Report

> **Generated:** 2026-11-28  
> **Scope:** Patient identity consistency between Portal 1 and Portal 2

---

## Shared Personas

The following personas appear in **both portals** and must have consistent identifiers:

| Persona | Portal 1 (Patient) | Portal 2 (Hospital) | UHID | Consistency |
|---------|-------------------|--------------------|----|-------------|
| Ayush Singh | `demo-p-01` / `pat-demo-1` | Visible in appointment list at reception | AYU-4826-KM | ✅ Same UHID |
| Priya Sharma | `demo-p-02` / `pat-demo-2` | Visible in appointment list | PRI-2841-XD | ✅ Same UHID |
| Dr. Rajesh Singh | Referenced in P1 as `attendingDoctor` | `doc-demo-1` in P2 | — | ✅ Same persona |
| Nurse Priya Sharma | — | `nurse-demo-1` in P2 | — | ✅ Consistent name |
| MediNexa General Hospital (A) | `hospitalName` in P1 demo patients | `portalName` context in P2 | fac-hospital-a | ✅ Same name |

---

## Identity Mapping

### `hospital-canonical-data.ts` ↔ `demo-patients.ts`

| Field | demo-patients.ts | hospital-canonical-data.ts | Match |
|-------|-----------------|--------------------------|-------|
| Hospital Name (A) | "MediNexa General Hospital (Hospital A)" | "MediNexa General Hospital (Hospital A)" | ✅ |
| Admin email (A) | — | admin.hospitalA@medinexa.com | ✅ |
| Dr. Rajesh Singh email | — | dr.rajesh.singh@medinexa.com | ✅ |
| Nurse Priya email | — | nurse.priya@medinexa.com | ✅ |
| Ayush UHID | AYU-4826-KM | AYU-4826-KM (in CANONICAL_PATIENT_REGISTRATIONS) | ✅ |
| Patient ID match | demo-p-01 ↔ MNX-IND-8F42-7K91-6P3A | matchGlobalPatient() handles both | ✅ |

### `demo-portals.ts` ↔ `auth.service.ts` DEMO_STAFF_MAP

| Account | demo-portals.ts email | DEMO_STAFF_MAP key | DEMO_STAFF_MAP email | Match |
|---------|----------------------|-------------------|---------------------|-------|
| Nurse A | nurse.priya@medinexa.com | NUR.PRIYA-0301 | nurse.priya@medinexa.com | ✅ |
| Admin A | admin.hospitalA@medinexa.com | ADM.SUNITA-0101 | admin.hospitalA@medinexa.com | ✅ |
| Doctor A | dr.rajesh.singh@medinexa.com | DR.RAJESH-0263 | dr.rajesh.singh@medinexa.com | ✅ |
| Reception A | reception@medinexa.com | REC.POOJA-0401 | reception@medinexa.com | ✅ |
| Super Admin | admin@medinexa.com | ADM.AYUSH-0001 | admin@medinexa.com | ✅ |

> [!NOTE]
> The `DEMO_STAFF_MAP` in `auth.service.ts` can resolve staff ID codes (like `NUR.PRIYA-0301`) to emails, then look up the email in DB. After the seed fix adds these email accounts to DB, this lookup will succeed for authenticated backend sessions.

---

## Appointment Data Cross-Portal

The reception screenshot shows real appointments with:
- `APT-IND-100728` — Meera Menon with Dr. Priya Chadha
- `APT-IND-100963` — Arjun Roy with Dr. Madhavi Sharma
- `APT-IND-100848` — Patient10 Beta with Dr. Sandeep Vashisht
- `APT-IND-100608` — Karan Das with Dr. Suresh Menon

These are **backend DB records** (not canonical demo data). They would have been created either by:
1. The `generateIndianDataset()` service (creates 500 appointments), OR
2. Manual test data entry

For Portal 1 demo patients to see these appointments, the demo patient (Ayush Singh) must have appointments seeded with their `patientProfile.id` from the DB.

---

## Facility Identity Consistency

```
Frontend canonical IDs:        Backend DB IDs:
"HOSPITAL_A"                   facilityDelhi.id (UUID)
"HOSPITAL_B"                   facilityMumbai.id (UUID)
"fac-hospital-a"              (mapped in demo-portals.ts line 641)
"fac-hospital-b"              (mapped in demo-portals.ts line 641)
```

> [!WARNING]
> The frontend canonical facility IDs (`HOSPITAL_A`, `HOSPITAL_B`, `fac-hospital-a`) do NOT match the actual Prisma UUIDs in the DB. This means demo sessions that set `facilityId: "fac-hospital-a"` in localStorage cannot be used for direct DB queries. This is by design — demo sessions use canonical/telemetry data, not direct DB queries.

---

## Recommendations

| Priority | Action |
|----------|--------|
| HIGH | Seed Ayush Singh's DB patient profile with linked appointments so Portal 2 reception can see them |
| HIGH | Ensure demo accounts (`@medinexa.com`) in DB have proper `facilityId` pointing to real Delhi/Mumbai facility UUIDs |
| MEDIUM | Align `hospital-canonical-data.ts` hospital IDs with actual DB UUIDs for seamless switching |
| LOW | Add cross-portal linkage test to CI for UHID consistency |
