# MediNexa Environment Setup & Configuration Guide

**Scope:** Local development, Render API deployment (`apps/api`), Vercel Web deployment (`apps/web`), Neon PostgreSQL (`database/`), Upstash Redis, private object storage (`supabase` / `r2`), and optional Python ML forecasting (`services/ml-forecasting`).  
**Templates:** [`.env.example`](../../.env.example), [`apps/api/.env.example`](../../apps/api/.env.example), [`apps/web/.env.example`](../../apps/web/.env.example), [`render.yaml`](../../render.yaml).

> [!CAUTION]
> **Zero-Secret Rule:** Never commit `.env`, `.env.local`, real API keys, database URLs, or credentials to Git. Only template placeholders belong in `.env.example` files.

---

## 1. Local Development Quickstart

### Prerequisites
- **Node.js:** `v20+` (`v24` used in CI — see `.github/workflows/ci.yml`)
- **npm:** `v9+` (workspace support)
- **PostgreSQL:** `v15+` (Neon Serverless or local instance)
- **Python (optional):** `v3.10+` for `services/ml-forecasting`

### Setup Steps
```bash
# 1. Install workspace dependencies
npm ci

# 2. Build shared internal packages
npm run build --workspace=@medinexa/types
npm run build --workspace=@medinexa/validation

# 3. Copy environment templates (do not commit filled files)
#    apps/api/.env.example -> apps/api/.env
#    apps/web/.env.example -> apps/web/.env.local

# 4. Generate Prisma client and apply migrations
npm run db:generate
npx prisma validate --schema=database/prisma/schema.prisma
npm run db:migrate:deploy

# 5. Start API (port 3001) and Web (port 3000)
npm run dev
```

---

## 2. Generating Cryptographic Secrets

Production and staging deployments fail closed on startup (`validateProductionEnvironment()` in `apps/api/src/common/utils/jwt-secret.util.ts` and `FieldEncryptionService`) if secrets are missing, shorter than 32 characters, or set to dev defaults.

```bash
# OpenSSL / Git Bash / macOS / Linux
openssl rand -base64 64   # JWT_SECRET / JWT_REFRESH_SECRET
openssl rand -hex 32      # ENCRYPTION_KEY / TOTP_ENCRYPTION_KEY (64 hex chars = 32 bytes)
```

```powershell
# Windows PowerShell
node -e "console.log(require('crypto').randomBytes(64).toString('base64'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Backend API Environment Variables (`apps/api`)

| Variable | Required in Prod | Default / Example | Purpose & Behavior |
|---|---|---|---|
| `NODE_ENV` | **Yes** | `production` / `development` | Enforces fail-closed security gates when `production` or `staging`. |
| `PORT` | No | `3001` (`10000` on Render) | HTTP & WebSocket listener port. |
| `API_PREFIX` | No | `/api/v1` | Global NestJS route prefix. |
| `CORS_ORIGIN` | **Yes** | Comma-separated origins | Explicit browser origin whitelist (no `*` with credentials). |
| `FRONTEND_URL` | **Yes** | `https://medinexa-medicalweb.vercel.app` | Base URL for email/SMS/WhatsApp notification links (`domain-config.util.ts`). |
| `DATABASE_URL` | **Yes** | `postgresql://...?sslmode=require&pgbouncer=true` | Pooled PostgreSQL connection string for runtime queries. |
| `DIRECT_URL` | **Yes** | `postgresql://...?sslmode=require` | Direct unpooled PostgreSQL connection for Prisma CLI migrations. |
| `STRICT_PRODUCTION_ENV` | Recommended | `true` | When `true` in production, enforces `JWT_REFRESH_SECRET`, `DIRECT_URL`, non-local `STORAGE_PROVIDER`, and `RAZORPAY_*` keys at boot. |
| `JWT_SECRET` | **Yes** | `>=32` random chars | Access token signing secret (startup fails closed if missing/weak). |
| `JWT_REFRESH_SECRET` | **Yes (strict)** | `>=32` random chars | Refresh token signing secret. |
| `JWT_EXPIRES_IN` | No | `8h` | Access token lifetime (`auth.controller.ts` also issues short-lived `HttpOnly` cookies). |
| `ENCRYPTION_KEY` | **Yes** | `>=32` chars (64 hex) | Dedicated AES-256-GCM key for PHI field encryption (`FieldEncryptionService`). |
| `ENCRYPTION_KEY_PREVIOUS` | No | Previous key | Optional key rotation fallback for decrypting legacy ciphertexts. |
| `TOTP_ENCRYPTION_KEY` | **Yes** | `>=32` chars (64 hex) | Dedicated AES-256-GCM key for TOTP 2FA secrets (`TotpCryptoService`). |
| `ENFORCE_PRIVILEGED_MFA` | No | `true` in prod | Enforces mandatory TOTP MFA for admin roles. |
| `DEMO_MODE` | **Must be `false`** | `false` | Startup fails closed in `production` if `DEMO_MODE=true`. |
| `DEMO_PAYMENT_MODE` | **Must be `false`** | `false` | Startup fails closed in `production` if `DEMO_PAYMENT_MODE=true`. |
| `REDIS_URL` | Recommended | `rediss://...upstash.io:6379` | Upstash Redis for distributed rate limiting; falls back to in-memory if omitted in non-strict mode, fails readiness in prod if configured & unreachable. |
| `RATE_LIMIT_TTL_SECONDS` | No | `60` | Rate limiter sliding window duration. |
| `RATE_LIMIT_MAX_REQUESTS` | No | `100` | General route rate limit per window. |
| `AUTH_RATE_LIMIT_MAX` | No | `10` | Auth route rate limit per window. |
| `STORAGE_PROVIDER` | **Yes (strict)** | `supabase` or `r2` | Selects private object vault (`DisabledStorageProvider` HTTP 503 if misconfigured in prod; never writes to local disk in prod). |
| `SUPABASE_URL` | If `supabase` | `https://<ref>.supabase.co` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | If `supabase` | Service role key | Server-only Supabase storage credential. |
| `SUPABASE_STORAGE_BUCKET` | If `supabase` | `medinexa-vault` | Private bucket name (public access disabled). |
| `CLOUDFLARE_R2_ACCOUNT_ID` | If `r2` | Account ID | Cloudflare R2 account identifier. |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | If `r2` | Access key ID | Cloudflare R2 S3 access key. |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | If `r2` | Secret key | Cloudflare R2 S3 secret key. |
| `CLOUDFLARE_R2_BUCKET` | If `r2` | `medinexa-vault` | Private R2 bucket name. |
| `REQUIRE_MALWARE_SCAN` | Recommended | `true` | Blocks download of unscanned/quarantined uploads unless AV passes. |
| `CLAMAV_HOST` / `CLAMAV_PORT` | If AV active | Host / `3310` | ClamAV `zINSTREAM` TCP scanner (or `MALWARE_SCANNER_URL` HTTP scanner). |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | **Yes (strict)** | Merchant keys | Official Razorpay Orders & Refunds API credentials. |
| `RAZORPAY_WEBHOOK_SECRET` | **Yes (prod)** | Webhook secret | HMAC-SHA256 verification for `/api/v1/payments/webhooks/razorpay` and `/subscriptions/webhooks/razorpay`. |
| `ENABLE_VALIDATED_CLINICAL_AI` | No | `false` | Must remain `false` in production until independent clinical validation completes. |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | No | Server-only API keys | 4-tier AI failover (`Claude -> Gemini -> OpenAI -> Clinical Rules`). |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | For video | Server-only keys | LiveKit room token minting for telemedicine consultations. |
| `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL` | For NAT traversal | TURN server creds | Returned via authenticated `GET /api/v1/telemedicine/ice-servers`. |
| `LOCATIONIQ_API_KEY` | For external POI | Server-only token | Geocoding, nearby external hospitals (up to 60 km), and road directions. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | `smtp.sendgrid.net` / `587` | Outbound email delivery (logs simulated payload if omitted). |
| `SMS_PROVIDER`, `SMS_SENDER_ID`, `MSG91_API_KEY`, `DLT_ENTITY_ID` | Optional | `MSG91` / `MDNEXA` | Indian DLT SMS dispatch (falls back to server logging if unconfigured). |
| `ML_SERVICE_URL`, `ML_SERVICE_API_KEY` | Optional | `http://127.0.0.1:8000` | Connects NestJS `AiService` to `services/ml-forecasting` (`X-Service-Key`). |

---

## 4. Frontend Web Environment Variables (`apps/web`)

> [!IMPORTANT]
> Only `NEXT_PUBLIC_*` variables are exposed to browser bundles. Never assign database URLs, JWT secrets, or service-role keys to `NEXT_PUBLIC_*`.

| Variable | Required | Example / Production Value | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | **Yes** | `https://medinexa-medicalweb.vercel.app` | Canonical domain for metadata, OpenGraph, `robots.txt`, and `sitemap.xml`. |
| `NEXT_PUBLIC_API_URL` | **Yes** | `https://medinexa-duplicate-api.onrender.com/api/v1` | Backend REST gateway base URL (fails closed in browser if omitted in prod). |
| `NEXT_PUBLIC_WS_URL` | Optional | `wss://medinexa-duplicate-api.onrender.com` | Socket.IO gateway URL (auto-derived from `NEXT_PUBLIC_API_URL` if omitted). |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Optional | `rzp_test_...` / `rzp_live_...` | Public Razorpay Checkout key ID. |
| `NEXT_PUBLIC_DEMO_MODE` | No | `false` (unset in prod) | Gates frontend demo persona switchers and canonical UI fallbacks. |

---

## 5. Python ML Forecasting Service (`services/ml-forecasting`)

```bash
cd services/ml-forecasting
python -m venv venv
# Windows: .\venv\Scripts\Activate.ps1 | Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --port 8000 --reload
```
- `ML_CORS_ORIGINS`: Comma-separated allowed origins (never `*`).
- `ML_SERVICE_API_KEY`: Shared `X-Service-Key` secret required on `/forecast` (mandatory when `ENVIRONMENT=production`).
