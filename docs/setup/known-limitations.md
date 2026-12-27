# MediNexa Known Limitations & Architectural Boundaries

This document transparently records genuine infrastructure constraints, external integration boundaries, and clinical scope limits across the platform.

---

## 1. Hosting & Infrastructure Constraints

- **Render Free-Tier Cold Starts:** When hosted on Render free/starter sleep-enabled tiers, instances spin down after ~15 minutes of inactivity. Initial HTTP or WebSocket requests after idle periods can take 45–55 seconds (`fetchWithTimeout` in `apps/web/lib/api-config.ts` uses a 45s default timeout and retry handling for `502`/`503`). Production deployments require always-on compute (see [Phase 9 Infrastructure & DevSecOps](../ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md)).
- **Redis Fallback Mode:** When `REDIS_URL` is omitted in non-production environments, `RateLimiterGuard` falls back to an in-memory sliding-window tracker (`Map`). In multi-instance deployments, distributed Redis is required so rate-limit counters and session revocations are shared across nodes (`HealthController.getReadiness()` returns HTTP `503` in production if configured Redis is unreachable or storage is unconfigured).

---

## 2. Storage, Communications & Payments

- **Signed Document URL TTL:** Private Supabase (`medinexa-vault`) and Cloudflare R2 signed download URLs are bounded (`30s–900s` in `AttachmentService` and max 1 hour default). Refreshing an expired link requires requesting a new signed URL after re-verifying tenant ownership.
- **Malware Scanning Requirement:** Newly uploaded medical documents start in `QUARANTINED` state. Downloads remain blocked (`getFileStream()` / `getSignedDownloadUrl()`) unless an active AV scanner (`CLAMAV_HOST` or `MALWARE_SCANNER_URL`) marks the file `CLEAN` (`REQUIRE_MALWARE_SCAN=true`).
- **TRAI DLT SMS & SMTP Sandbox Behavior:** Live SMS and email dispatch require registered Indian DLT entity/template IDs (`DLT_ENTITY_ID`, `MSG91_API_KEY`) and SMTP credentials (`SMTP_*`). When omitted in development/testing, outbound messages are logged cleanly without external delivery.
- **Payment Modes:** `NODE_ENV=production` enforces `LIVE` Razorpay mode and disables simulation endpoints. In non-production evaluation environments, `DEMO` or Razorpay `TEST` (`rzp_test_*`) modes avoid real banking charges.

---

## 3. Clinical AI, ABDM & Telemedicine Scope

- **Clinical AI Boundary:** MediNexa's AI assistant and Clinical Copilot produce informational guidance and `[AI-ASSISTED DRAFT — REQUIRES ATTENDING PHYSICIAN REVIEW AND SIGN-OFF]` outputs only. External LLM execution is disabled by default in production (`ENABLE_VALIDATED_CLINICAL_AI=false`) pending clinical validation and CDSCO SaMD determination (see [Clinical AI & High-Risk Safety](../security/PHASE6_CLINICAL_AI_AND_SAFETY.md)).
- **ABDM / ABHA Integration:** Local `AbhaProfile` and consent workflow models exist, but live NHA ABDM Milestone 1–3 exchange requires external NHA sandbox/production credentials (`ABDM_BASE_URL`, `ABDM_CLIENT_ID`, `ABDM_CLIENT_SECRET`); without credentials, linking marks `SANDBOX_UNVERIFIED` and fails closed in production.
- **Telemedicine NAT Traversal:** Peer-to-peer WebRTC requires configured `WEBRTC_TURN_*` credentials behind strict symmetric NATs; LiveKit room media requires `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
- **ML Forecasting Service:** `services/ml-forecasting` runs a Ridge Polynomial Regression model trained on synthetic baseline occupancy patterns (`forecaster.py`) and is intended as an optional operational forecasting microservice rather than a clinical device.
