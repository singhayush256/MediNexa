# MediNexa — Draft Legal, Privacy & Governance Policy Templates

> **STATUS: DRAFT TEMPLATES FOR QUALIFIED LEGAL & CLINICAL REVIEW ONLY**  
> **Date:** 2026-12-11  
> These drafts must be reviewed, localized, and approved by qualified Indian legal counsel and clinical governance leadership before commercial publication or customer execution.

---

## 1. Standalone DPDP Privacy Notice (Template)
- **Data Fiduciary / Contact:** `[Insert Legal Entity Name, Registered Address, Grievance Officer Name & Email]`
- **Categories of Personal Data:** Account identifiers (name, email, phone), facility staff credentials, and (where acting for a hospital) clinical encounter, prescription, diagnostic, and billing records.
- **Specific Purposes:** Appointment scheduling, clinical care delivery, diagnostic reporting, billing/receipts, and account security.
- **Consent Withdrawal & Rights:** Data Principals may withdraw consent, request access/correction (`DataSubjectRequest`), or raise grievances via `[grievance@domain]` with turnaround within `[Insert Statutory SLA]`.

## 2. Data Processing Agreement (DPA — B2B Summary Clauses)
- **Scope:** MediNexa acts as **Data Processor** for Hospital/Clinic Tenants (**Data Fiduciary**).
- **Security Measures:** Multi-tenant facility isolation, TLS in transit, private encrypted object storage with quarantine scanning, RBAC, MFA, and immutable audit logs.
- **Sub-processors:** Cloud hosting (Render, Vercel), PostgreSQL (Neon), Redis (Upstash), Object Storage (Supabase/Cloudflare R2), Payment Gateway (Razorpay) — subject to written sub-processor list and DPDP/contractual safeguards.
- **Breach Notification:** MediNexa notifies the Hospital Tenant without undue delay upon confirming a security incident affecting Tenant PHI to support CERT-In (6-hour) and DPBI reporting obligations.

## 3. Hospital Customer Agreement & Service-Level Agreement (SLA — Draft)
- **Target Availability:** `[To be finalized based on Render/Neon tier; e.g., 99.5%–99.9% monthly uptime target]`.
- **Non-Blocking Clinical Safety Clause:** Expiration or suspension of a Hospital Tenant's commercial subscription **never** blocks read access to existing patient medical records.
- **Offboarding & Data Export:** Upon termination, Hospital Tenant receives a `[30-day]` export window for structured EHR, billing, and attachment archives before scheduled cryptographic erasure (unless under active `legalHold`).

## 4. Terms of Service (Draft Summary)
- Platform does not provide autonomous medical diagnosis or replace licensed clinicians.
- Unauthorized scraping, cross-tenant probing, or credential sharing is prohibited.
- Governing law: `[India — Insert Jurisdiction City]`.

## 5. Data Retention, Legal Hold & Deletion Policy
- **Default Retention:** `MEDICAL_RECORD_RETENTION_YEARS` (default 7 years, configurable per facility/state medico-legal rules).
- **Legal Hold:** Records flagged `legalHold = true` are exempt from automated/manual deletion (`AttachmentService.deleteAttachment` blocks deletion).

## 6. Patient Data Access, Correction & Grievance Procedure
- Patients submit requests via `DataSubjectRequest` (`ACCESS_EXPORT`, `CORRECTION`, `ERASURE_REVIEW`).
- Clinical record corrections follow the **immutable amendment** workflow (`ehr.service.ts:amendNote` — preserves original signed record + version history).
- Grievances are routed to the designated Grievance Officer (`[Insert Contact]`).

## 7. Incident, Breach Response & Vulnerability Disclosure
- **Incident Response:** Containment -> Key/Session Revocation -> Audit Log Export -> CERT-In / DPBI / Customer Notification (aligned with `docs/ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md`).
- **Vulnerability Disclosure:** Security researchers report findings responsibly to `[security@domain]` with safe-harbor terms (no PHI access/exfiltration, no DoS).

## 8. Third-Party Vendor Assessment Checklist
- Verify encryption at rest/in transit, data residency/transfer terms, SOC 2 / ISO 27001 attestation, breach SLA, and sub-processor chain before production onboarding.

## 9. Clinical AI Usage & Telemedicine Consent Policies
- **Clinical AI Policy:** AI outputs are assistive drafts only (`[AI-ASSISTED DRAFT — REQUIRES ATTENDING PHYSICIAN REVIEW AND SIGN-OFF]`); autonomous prescribing is blocked; external LLM features remain disabled (`ENABLE_VALIDATED_CLINICAL_AI=false`) until independent clinical validation.
- **Telemedicine Consent:** Requires explicit participant acknowledgment of teleconsultation limitations (no physical exam; seek emergency ER/108/112 for acute distress) and explicit **dual-party consent** (`authorizeSessionRecording`) before any recording.
