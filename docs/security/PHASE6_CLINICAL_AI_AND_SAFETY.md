# MediNexa — Phase 6 Clinical Risk Register, Integration Status & Disabled-By-Default Features

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`

## 1. Clinical Risk Register

| Risk ID | Module | Hazard | Control Implemented | Residual Risk / Gate |
|---|---|---|---|---|
| **CR-01** | Radiology RIS | Fabricated `0.85` (85%) AI abnormality score attached to every new report | Removed hardcoded `aiPrelimFindings` and `aiAbnormalityScore` in `radiology.service.ts`; fields remain `null` unless supplied by a validated pipeline. | Any future imaging AI model requires independent clinical sensitivity/specificity validation. |
| **CR-02** | Clinical AI & Copilot | Prompt injection, PII leakage to external LLMs, and autonomous prescribing | Added prompt-injection guard & identifier redaction (`sanitizeAndGuardPrompt`), clinician-sign-off draft labels (`NoteStatus.DRAFT`), and production gate (`ENABLE_VALIDATED_CLINICAL_AI=true`). | External LLM features remain disabled by default in `NODE_ENV=production`. |
| **CR-03** | ABDM / ABHA | Format-only regex mistaken for verified NHA ABHA identity | `linkAbha()` sets `linked: false, verifiedAt: null, verificationStatus: 'SANDBOX_UNVERIFIED'` without NHA credentials and fails closed in `NODE_ENV=production`. | Requires official NHA ABDM Sandbox/Production credentials & milestone certification. |
| **CR-04** | Telemedicine | Unconsented session recording & silent video failure behind symmetric NATs | Added dual-party `authorizeSessionRecording()` with `AuditEvent` logging; `getIceServers()` surfaces `DEGRADED_STUN_ONLY` + `fallbackOptions`. | Requires live TURN (`WEBRTC_TURN_*`) & dual-browser staging verification. |
| **CR-05** | Emergency / SOS | Fabricated ambulance ETA (`5`/`6` mins) and fallback hospital dispatch | `EmergencyService.requestSos()` returns `dispatched: false, dispatchStatus: 'UNAVAILABLE_NO_ACTIVE_FACILITY', etaMinutes: null` with `108 / 112` alternatives; `EmergencyGuardianService` logs non-fabricated triage events. | Live EMS/GPS dispatch requires real fleet integration & operational SLA. |

## 2. Integration Status & Features Disabled Pending Independent Validation
- **Disabled in Production by Default:**
  1. External Clinical AI LLM calls (`ENABLE_VALIDATED_CLINICAL_AI` must be explicitly enabled only after clinical validation).
  2. Production ABHA verification without `ABDM_BASE_URL` / `ABDM_CLIENT_ID` / `ABDM_CLIENT_SECRET`.
  3. Automated live ambulance dispatch when no active facility/fleet is registered.
  4. Demo/simulated clinical payments (`NODE_ENV=production` forces `LIVE` mode).
- **Integration Status:**
  - **Clinical AI Copilot / Triage:** `PARTIAL` (deterministic safety rules & clinician-draft workflow active; external LLM disabled in prod by default).
  - **ABDM / ABHA:** `NOT IMPLEMENTED / BLOCKED` (no external NHA API credentials).
  - **Telemedicine WebRTC:** `PARTIAL` (authenticated signaling & recording-consent gate implemented; TURN & dual-browser staging test pending).
  - **Emergency / Ambulance:** `PARTIAL` (honest unavailable state & `108 / 112` fallback implemented; live GPS fleet telemetry pending).
