# MediNexa Production Incident & Security Remediation Log

Consolidated record of root-cause diagnostics, production incidents, and verified remediations across MediNexa deployments.

---

## 1. Live Bed Availability Empty Inventory & Frontend Error-State Masking (2026-11-28)
- **Symptoms:** `/portal/live-beds` displayed `"Live bed data unavailable"` alongside `"0 of 0"`, while `/portal` displayed stale fallback counts (`100 / 24 / 76`) or `"Limited Capacity Available"`.
- **Root Causes Identified:**
  1. **Empty Production Inventory:** `GET /api/v1/bed-availability/live` returned HTTP `200` with `totalBeds: 0`, `inventoryRegistered: false`, `status: "UNREGISTERED"`, `availabilityStatus: "BED_INVENTORY_NOT_REGISTERED"`, and `facilities: []` because the production database had 0 active `Facility` / `Bed` rows.
  2. **Frontend Error & Unregistered Handling:** `/portal/live-beds` used raw `fetch()` without `fetchWithTimeout` or `/api/v1` proxy fallback and rendered KPI cards with `?? 0` even when `fetchError` was set; `/portal` initialized hardcoded `100/24/76` fallback state and ignored `UNREGISTERED`.
- **Resolution:** Standardized live bed fetching through `apps/web/lib/bed-availability.ts` (`fetchWithTimeout` + clean unauthenticated retry if stale JWT fails on public read route), gated canonical fallbacks behind `isDemoFallbackAllowed()`, and explicitly displayed unregistered inventory states without fabricating counts.

---

## 2. Production CORS Preflight Failure & HTTP 500 Callback (2026-11-28)
- **Symptoms:** Browser preflight (`OPTIONS`) requests from `https://medinexa-medicalweb.vercel.app` and preview deployments failed, and disallowed origins caused `callback(new Error(...))` in `apps/api/src/main.ts` returning HTTP `500`.
- **Resolution:**
  - Centralized origin parsing in `apps/api/src/common/utils/cors-origin.util.ts` (`normalizeOrigin()`, exact origin allowlist, zero `*` wildcards).
  - Updated `apps/api/src/main.ts` CORS callback to reject untrusted origins cleanly with `callback(null, false)` (omitting `Access-Control-Allow-Origin` without throwing `500`).
  - Verified in `apps/api/test/production-cors.spec.ts` and `security-lockdown.spec.ts`.

---

## 3. Local Credential Interception & Template Remediation (2026-11-06)
- **Summary:** API keys and database URLs temporarily placed into `apps/api/.env.example` during local configuration were intercepted before staging/commit/push.
- **Verification:** Restored `.env.example`, `apps/api/.env.example`, and `apps/web/.env.example` to safe placeholders only; confirmed `.gitignore` blocks `.env` and `.env.*` (except `!.env.example`); verified zero secrets in Git history or CI secret scan (`ci.yml`).

---

## 4. Ephemeral Disk Storage Risk -> Fail-Closed Private Vault (2026-11 / 2026-12)
- **Risk:** Cloud containers (Render) lose local filesystem writes on restart/redeploy, and public URLs expose PHI.
- **Resolution:** Implemented `SupabaseStorageProvider` (private bucket `medinexa-vault`, SHA-256 checksums, path traversal sanitization, bounded signed URLs) and `CloudflareR2Provider`. In `NODE_ENV=production`, `StorageModule` selects `DisabledStorageProvider` (HTTP `503`) if credentials are missing rather than writing to local disk, and `AttachmentService` enforces `QUARANTINED -> CLEAN` AV verification (`REQUIRE_MALWARE_SCAN=true`) before download.

---

## 5. Concurrent Payment Settlement Transaction Ordering Defect (2026-12-11)
- **Root Cause (`apps/api/src/payments/payment.service.ts`):** Under `Promise.allSettled` concurrent `verifyPayment()` stress tests, `tx.billingInvoice.create()` previously executed before the atomic `tx.paymentOrder.updateMany({ status: { in: ['CREATED', 'AUTHORIZED'] } })` claim, risking duplicate invoice creation in unserialized transactions.
- **Resolution:** Moved the atomic `PaymentOrder` capture claim to the beginning of `prisma.$transaction` before `billingInvoice.create()`, verified by `apps/api/test/phase11-qa-security-reliability.spec.ts`.
