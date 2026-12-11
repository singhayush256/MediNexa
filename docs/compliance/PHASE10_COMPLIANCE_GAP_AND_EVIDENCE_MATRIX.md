# MediNexa — Phase 10 Indian Healthcare SaaS Compliance Gap Assessment & Evidence Matrix

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Disclaimer:** This document is an engineering and operational gap assessment. It does **not** constitute legal advice, medical certification, or regulatory approval. No compliance or certification is claimed without formal sign-off by qualified legal counsel, clinical governance leads, and relevant Indian authorities.

---

## 1. Data Fiduciary vs. Data Processor Responsibility Mapping

| Product Activity | MediNexa Role | Hospital / Clinic Role | Legal & Technical Boundary |
|---|---|---|---|
| **Hospital OPD / IPD / EHR / Lab / Pharmacy / Billing** | **Data Processor** | **Data Fiduciary** | MediNexa processes clinical PHI strictly on behalf of the hospital tenant under a signed DPA (`Organization` / `Facility` tenant isolation). |
| **Hospital Staff Accounts, Audit Logs & SaaS Billing** | **Data Fiduciary** | **Data Principal / Org Customer** | MediNexa determines purpose/means for SaaS account authentication, MFA, `SaaSInvoice`, and platform security logs. |
| **Public Website Enquiries (`/request-demo`)** | **Data Fiduciary** | **Prospective Customer** | Collected only with explicit consent checkbox (`consentAccepted: true`) and honeypot spam protection. |
| **Direct Patient Portal Self-Registration & Consumer Health Records** | **Co-Fiduciary / Fiduciary** *(Counsel to confirm)* | **Receiving Facility** (when booked/shared) | Requires standalone DPDP notice, granular consent, and `DataSubjectRequest` workflows. |

---

## 2. Regulatory Compliance Evidence Matrix

| Framework | Technical Controls Implemented (Code/DB) | Operational Requirements (Non-Code) | Unresolved Legal / Clinical Approvals Required |
|---|---|---|---|
| **DPDP Act 2023 & DPDP Rules 2025** | `DataSubjectRequest` model (`schema.prisma`), explicit consent on `/request-demo`, `PatientConsent` / ABDM consent flows, `FileAttachment.retentionUntil` & `legalHold`, PHI log redaction (Phase 5). | Standalone plain-language DPDP consent notices in English + Eighth Schedule regional languages; Grievance Officer / DPO appointment; Consent Manager integration when MeitY framework activates. | Legal counsel sign-off on Privacy Notice, DPA, regional language translations, and Data Fiduciary/Processor boundary for Patient Portal. |
| **ABDM Health Data Management Policy (HDMP)** | `AbdmService` enforces explicit `facilityId`, audit logging (`AbdmAuditLog`), consent approve/deny/revoke, and marks unverified links `SANDBOX_UNVERIFIED` (Phase 6). | NHA ABDM Sandbox registration, Milestone 1/2/3 functional & security testing, and production NHA client credentials (`ABDM_BASE_URL`, `ABDM_CLIENT_ID`, `ABDM_CLIENT_SECRET`). | Official NHA ABDM Sandbox & Production certification (strictly **NOT CLAIMED** at this stage). |
| **Telemedicine Practice Guidelines (2020)** | Authenticated session rooms (`BedGateway`), doctor/patient identity binding, dual-consent recording check (`authorizeSessionRecording`), and `VIDEO_UNAVAILABLE` fallback (Phase 6). | Doctor NMC/State Medical Council registration verification during onboarding; patient-facing telemedicine consent banner before consultation join. | Clinical & legal review of telemedicine consent text and prescription restrictions (Schedule X / prohibited drugs). |
| **CERT-In Directions (2022)** | Immutable `AuditEvent`, `AttachmentAudit`, `PaymentWebhookEvent`, `RefreshToken` revocation, and structured security logging (Phases 1, 4, 5, 9). | 6-hour incident reporting workflow to CERT-In, synchronized NTP timekeeping across Render/Vercel/DB, and 180-day log retention within Indian/compliant jurisdictions. | Formal appointment of CISO / Incident Commander and verification of log-retention region with cloud vendors. |
| **Clinical Establishments & Practitioner Verification** | `DoctorProfile` & `Hospital` verification states (`SuperAdminService` approval), role-based sign-off (`DOCTOR`/`NURSE` only on clinical notes & discharge summaries, Phase 3). | Manual verification of hospital clinical establishment registration and doctor NMC/SMC license numbers before activating live facility accounts. | Clinical operations SOP sign-off for credential verification and periodic license renewal checks. |
| **CDSCO Medical Devices Rules (2017) — SaMD / MDSW** | Hardcoded 85% Radiology AI score removed; AI Copilot outputs explicitly labeled `[AI-ASSISTED DRAFT — REQUIRES ATTENDING PHYSICIAN REVIEW AND SIGN-OFF]`; external LLM gated off in production (`ENABLE_VALIDATED_CLINICAL_AI=false`, Phase 6). | Maintain intended-use boundary as administrative/documentation support (exempt ERP/EHR) unless formal CDSCO Class A–D SaMD licensing & ISO 13485 QMS are obtained. | Regulatory/legal determination on whether any future predictive risk or triage module crosses into CDSCO Class A–D SaMD. |
| **GST & RBI / Razorpay Payment Rules** | Server-authoritative pricing, configurable `TaxConfiguration` (`rateBps`, `hsnSacCode`), durable `PaymentOrder` & `PaymentWebhookEvent`, partial refunds/credit notes, and `/payments/reconciliation` (Phase 4). | CA/tax advisor validation of facility-wise SAC/HSN rates (clinical OPD/IPD exempt under Notification 12/2017 vs pharmacy 12% vs SaaS 18% GST) and live Razorpay KYC merchant onboarding. | Chartered Accountant & Finance sign-off on GSTIN invoice templates and tax rules per state/facility. |
