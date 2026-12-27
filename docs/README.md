# MediNexa Documentation

Canonical engineering, architecture, security, deployment, and operational documentation for the **MediNexa** multi-tenant healthcare platform.

---

## Documentation Directory

### Setup & Configuration
- [Environment Setup Guide](setup/environment-setup.md) — Monorepo environment variables for local development, Render, Vercel, Neon PostgreSQL, Upstash Redis, Supabase Storage / Cloudflare R2, LiveKit, Razorpay, and LocationIQ.
- [Known Limitations & Integration Boundaries](setup/known-limitations.md) — Transparent operational tradeoffs and external integration gates.

### Architecture & Decisions
- [System Architecture Overview](architecture/overview.md) — Monorepo layout, NestJS modular monolith, Next.js App Router frontend, request pipeline, real-time telemetry, AI cascade, and storage factory.
- [Domain Workflows & Core Invariants](architecture/domain-workflows.md) — Patient ID & appointment sequences, hospital onboarding hierarchy, connected clinical lifecycle, medication reminders, LocationIQ discovery, telemedicine signaling, and insurance workflow.
- [Live Bed Engine](architecture/live-bed-engine.md) — Bed state machine, concurrency locks, and Socket.IO telemetry.
- [Admission, Discharge & Transfer Engine](architecture/admission-discharge-transfer.md)
- [EHR & Clinical Encounters](architecture/ehr-clinical-encounters.md)
- [Emergency, Ambulance & Referral Architecture](architecture/emergency-ambulance-referral.md)
- [Hospital Infrastructure](architecture/hospital-infrastructure.md)
- [Laboratory & Pharmacy Engine](architecture/lab-pharmacy-engine.md)
- [Multi-Hospital Organization Model](architecture/organization-model.md)
- [Module Consolidation Plan](architecture/MODULE_CONSOLIDATION_PLAN.md)
- [ADR 001: Modular Monolith](decisions/001-modular-monolith.md)

### Frontend & Payments
- [Design System, Accessibility & Frontend Architecture](frontend/PHASE7_DESIGN_SYSTEM_AND_UX.md)
- [Financial & SaaS Subscription Architecture](payments/PHASE4_FINANCIAL_ARCHITECTURE.md)

### Database
- [Database Architecture Overview](database/database-overview.md)
- [Database Migration & Architecture Stabilization Plan](database/PHASE2_MIGRATION_AND_ARCHITECTURE_PLAN.md)
- [Domain Models](database/): [Admission](database/admission-model.md) | [Appointment & Notification](database/appointment-notification-model.md) | [Bed Lifecycle](database/bed-lifecycle-model.md) | [EHR](database/ehr-model.md) | [Emergency & Referral](database/emergency-referral-model.md) | [Hospital Infrastructure](database/hospital-infrastructure-model.md) | [Lab & Pharmacy](database/lab-pharmacy-model.md) | [Patient & Doctor](database/patient-doctor-model.md)

### REST API Specifications
- [API Overview & Guidelines](api/api-overview.md)
- Domain Endpoints: [Admission](api/admission-api.md) | [AI](api/ai-api.md) | [Ambulance](api/ambulance-api.md) | [Analytics](api/analytics-api.md) | [Appointment](api/appointment-api.md) | [Bed Management](api/bed-management-api.md) | [Clinical Encounter](api/clinical-encounter-api.md) | [Clinical Notes](api/clinical-notes-api.md) | [Doctor](api/doctor-api.md) | [Emergency](api/emergency-api.md) | [Hospital Infrastructure](api/hospital-infrastructure-api.md) | [Lab](api/lab-api.md) | [Notification](api/notification-api.md) | [Patient](api/patient-api.md) | [Pharmacy](api/pharmacy-api.md) | [Referral](api/referral-api.md) | [Search](api/search-api.md) | [Transfer](api/transfer-api.md)

### Security & Authorization
- [Engineering & Security Standards](ENGINEERING_STANDARDS.md)
- [Authorization Architecture](security/AUTHORIZATION_ARCHITECTURE.md)
- [Role & Permission Matrix](security/ROLE_PERMISSION_MATRIX.md)
- [Route Security Specification](security/ROUTE_SECURITY.md)
- [Authentication & Session Lifecycle](security/authentication.md)
- [Enterprise Security Hardening Record](security/ENTERPRISE_SECURITY_HARDENING_RECORD.md)
- [Data Protection & Privacy](security/PHASE5_DATA_PROTECTION_AND_PRIVACY.md)
- [Clinical AI & High-Risk Safety](security/PHASE6_CLINICAL_AI_AND_SAFETY.md)
- [Security Testing Guide](security/SECURITY_TESTING.md)
- [Dependency Security Upgrade Plan](security/dependency-upgrade-plan.md)

### Deployment & Infrastructure
- [Infrastructure, DevSecOps & Reliability Runbook](ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md)
- [Deployment & Rollback Runbook](deployment/deployment-and-rollback-runbook.md)
- [Database Deployment & Migration Guide](deployment/database-deployment.md)
- [Backup & Disaster Recovery](deployment/backup-and-recovery.md)
- [Staging Deployment Plan](deployment/staging-deployment.md)

### Operations, Compliance & Audit Records
- [Hospital Administrator Guide](operations/hospital-admin-guide.md)
- [Hospital Staff Operations Guide](operations/staff-user-guide.md)
- [Demo Accounts & Walkthrough Guide](operations/demo-guide.md)
- [Production Incident & Remediation Log](operations/production-incidents.md)
- [Compliance Gap & Evidence Matrix](compliance/PHASE10_COMPLIANCE_GAP_AND_EVIDENCE_MATRIX.md)
- [Draft Legal, Privacy & Governance Templates](compliance/PHASE10_DRAFT_POLICIES_AND_AGREEMENTS.md)
- [Commercial Operations & Hospital Onboarding](compliance/PHASE10_COMMERCIAL_OPERATIONS_AND_ONBOARDING.md)
- [Canonical Engineering Audit & Release Record](ENGINEERING_AUDIT_AND_RELEASE_RECORD.md)
- [Final Production Audit](release/FINAL_PRODUCTION_AUDIT.md) & [Full Project Audit](release/FULL_PROJECT_AUDIT.md)
- [QA Test Strategy](qa/PHASE11_TEST_STRATEGY.md) & [Final QA Report](qa/PHASE11_FINAL_QA_REPORT.md)
- [Audit Artifacts](audit/MASTER_AUDIT.md): [Issue Register](audit/ISSUE_REGISTER.md) | [Feature Verification Matrix](audit/FEATURE_VERIFICATION_MATRIX.md) | [Architecture Map](audit/ARCHITECTURE_MAP.md) | [Implementation Roadmap](audit/IMPLEMENTATION_ROADMAP.md) | [Baseline Results](audit/BASELINE_TEST_RESULTS.md)
