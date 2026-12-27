# MediNexa Database Architecture Overview

## 1. Persistence Stack

- **Database Engine:** PostgreSQL 15+ (Neon Serverless PostgreSQL in cloud environments)
- **ORM & Migration Tool:** Prisma ORM (`@prisma/client` / `prisma` v5.x)
- **Schema Location:** [`database/prisma/schema.prisma`](../../database/prisma/schema.prisma)
- **Migrations Directory:** [`database/prisma/migrations/`](../../database/prisma/migrations/)

### Dual-Connection Pooling Strategy
- `DATABASE_URL`: Pooled connection string (e.g., PgBouncer `?pgbouncer=true`) used by `PrismaService` at runtime.
- `DIRECT_URL`: Unpooled direct TCP connection string used exclusively by Prisma CLI for schema migrations (`prisma migrate deploy`, `prisma validate`).

---

## 2. Core Data Domains

1. **Identity, Governance & Audit:** `Organization`, `Facility`, `Department`, `Role`, `User`, `UserRefreshToken`, `StaffInvitation`, `ManagerPermission`, `AuditEvent`, `DataSubjectRequest`, `SequenceCounter`.
2. **Infrastructure & Inpatient Operations:** `Ward`, `Room`, `Bed`, `HospitalBedStatus`, `BedReservation`, `BedAssignment`, `BedStatusHistory`, `Admission`, `AdmissionTransfer`, `AdmissionStatusHistory`, `DischargeSummary`.
3. **Patients, Clinicians & Scheduling:** `PatientProfile`, `DoctorProfile`, `Specialty`, `DoctorSchedule`, `Appointment`, `OpdToken`, `EmergencyContact`, `FamilyMember`, `HealthScore`, `AbhaProfile`.
4. **EHR, Diagnostics & Pharmacy:** `ClinicalEncounter`, `ClinicalNote`, `ClinicalNoteVersion`, `VitalSign`, `Diagnosis`, `LabOrder`, `LabOrderItem`, `LabTest`, `Specimen`, `LabResult`, `LabResultVersion`, `RadiologyOrder`, `RadiologyStudy`, `RadiologyReport`, `Medication`, `Prescription`, `PrescriptionItem`, `MedicationOrder`, `MedicationReminder`, `ReminderHistory`, `InventoryTransaction`.
5. **Emergency, Ambulance & Referrals:** `EmergencyRequest`, `EmergencyVisit`, `TriageAssessment`, `Ambulance`, `AmbulanceDriverProfile`, `AmbulanceDispatch`, `AmbulanceLocation`, `HospitalReferral`, `CrossFacilityTransfer`, `MedicalRecordTransferAuthorization`.
6. **Billing, Payments & Subscriptions:** `Invoice`, `BillingInvoice`, `BillingLineItem`, `PaymentOrder`, `PaymentTransaction`, `PaymentWebhookEvent`, `TaxConfiguration`, `InsuranceProvider`, `InsurancePolicy`, `InsuranceClaim`, `OrganizationSubscription`.
7. **Storage, Telemedicine & Messaging:** `FileAttachment` (quarantine scan lifecycle & legal hold), `AttachmentAudit`, `TelemedicineSession`, `TelemedicineParticipant`, `TelemedicineChatMessage`, `Notification`, `DomainOutboxEvent`.

---

## 3. Common Database Commands

```bash
npm run db:generate          # Generate Prisma Client
npm run db:migrate:deploy    # Apply forward-only production/staging migrations
npx prisma validate --schema=database/prisma/schema.prisma
npm run db:seed              # Seed synthetic non-production dataset
npm run db:studio            # Launch Prisma Studio locally
```

See [Database Migration & Architecture Stabilization Plan](PHASE2_MIGRATION_AND_ARCHITECTURE_PLAN.md) and [Database Deployment Guide](../deployment/database-deployment.md) for operational migration rules.
