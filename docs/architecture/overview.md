# MediNexa System Architecture Overview

## 1. Architectural Style

MediNexa is structured as a **TypeScript Monorepo & NestJS Modular Monolith** backed by PostgreSQL (Prisma ORM), Redis (`ioredis`), Socket.IO (`/events`), private object storage (`Supabase` / `Cloudflare R2`), and an optional Python FastAPI ML occupancy forecasting service.

```text
MediNexa-main/
├── apps/
│   ├── web/            # Next.js 14 App Router (Patient Portal, Clinical Dashboards, Super Admin)
│   └── api/            # NestJS 10 REST (/api/v1) & Socket.IO (/events) API Gateway
├── packages/
│   ├── types/          # Shared TypeScript enums, DTO interfaces, role codes (@medinexa/types)
│   ├── validation/     # Permission constants, role mappings, route policies (@medinexa/validation)
│   └── config/         # Shared tsconfig base (@medinexa/config)
├── database/
│   ├── prisma/         # Prisma schema & forward-only PostgreSQL migrations
│   └── seed/           # Synthetic Indian healthcare demo dataset seeder
├── services/
│   └── ml-forecasting/ # Python FastAPI + Scikit-Learn bed occupancy forecaster
└── scripts/            # Route & controller authorization security gate (verify-route-security.mjs)
```

---

## 2. Backend Request & Security Pipeline (`apps/api/src/main.ts`)

1. **Startup Validation:** `validateProductionEnvironment()` verifies `JWT_SECRET`, `DATABASE_URL`, `DEMO_MODE !== 'true'`, and (under `STRICT_PRODUCTION_ENV=true`) `JWT_REFRESH_SECRET`, `DIRECT_URL`, private `STORAGE_PROVIDER`, and `RAZORPAY_*`.
2. **Middleware:** Cookie parsing, double-submit CSRF check (`medinexa_csrf` + `X-CSRF-Token`) on cookie-authenticated mutations, `InputSanitizerMiddleware`, `X-Correlation-ID` propagation, strict security headers (HSTS, `X-Frame-Options: DENY`, `nosniff`), and `Cache-Control: no-store, private` on clinical/API responses.
3. **CORS:** `isAllowedCorsOrigin()` enforces explicit origin matching without wildcard credentials and rejects disallowed origins cleanly without throwing HTTP 500.
4. **Global Guards:** `RateLimiterGuard` (Redis-backed with in-memory fallback) -> `HospitalTenantGuard` (facility scoping, `X-Operational-Reason` enforcement for super-admin PHI routes, explicit public read routes).
5. **Route Guards:** `JwtAuthGuard`, `RolesGuard` (deny-by-default), and `PermissionGuard` (`@RequirePermissions`), validated automatically across all 67 controllers by `scripts/verify-route-security.mjs`.
6. **Audit & Validation:** `SecurityAuditInterceptor` logs structured, PHI-free audit events (`AuditEvent`); `ValidationPipe` enforces `whitelist: true, transform: true, forbidNonWhitelisted: true`.

---

## 3. Frontend Architecture (`apps/web`)

- **App Router Portals:**
  - Public & Trust Routes (`/`, `/platform`, `/security`, `/pricing`, `/request-demo`, `/doctors`, `/nearby-hospitals`, `/status`, `/privacy`, `/terms`)
  - Patient Portal (`/patient`, `/portal/*`)
  - Hospital Operations & Clinical Workstations (`/hospital`, `/dashboard/*`)
  - Platform Governance (`/super-admin/*`)
- **Edge & Client Security:** `apps/web/middleware.ts` enforces deny-by-default route classification from `@medinexa/validation` (`ROUTE_SECURITY_REGISTRY`); portal layouts and `ProtectedRoute` validate active sessions via `GET /api/v1/auth/me` (`credentials: 'include'`).
- **Centralized Clients:** `apps/web/lib/api-config.ts` (`getApiBaseUrl`, `getWebSocketBaseUrl`, `fetchWithTimeout` with 45s timeout and `/api/v1` proxy fallback), `apps/web/lib/api-client.ts` (`apiFetch` with CSRF header + refresh flow), and `apps/web/lib/realtime-telemetry.ts` (Socket.IO + `BroadcastChannel`).

---

## 4. Core Subsystems

- **Real-Time Telemetry (`BedGateway`):** Socket.IO `/events` namespace enforcing JWT verification, facility-scoped rooms (`facility_${facilityId}`), sanitized `network_bed_availability` updates, and authenticated WebRTC telemedicine signaling (`telemed_${sessionId}`).
- **Storage Factory (`StorageModule`):** Dynamically selects `SupabaseStorageProvider` (`medinexa-vault`), `CloudflareR2Provider`, `LocalStorageProvider` (non-production only), or `DisabledStorageProvider` (HTTP 503 fail-closed in production). Downloads require `scanStatus === 'CLEAN'` and tenant ownership verification.
- **4-Tier AI Resilience (`MediNexaAiProvider`):** Evaluates `Anthropic Claude -> Google Gemini -> OpenAI -> Built-in Clinical Rules` with emergency symptom/dosage guardrails, prompt-injection sanitization, and production opt-in gating (`ENABLE_VALIDATED_CLINICAL_AI`).
- **Payments & Subscriptions (`PaymentsModule`, `SubscriptionsModule`):** Durable `PaymentOrder` and `PaymentWebhookEvent` tables, server-authoritative pricing, atomic capture claims, and HMAC-SHA256 Razorpay webhook verification.

---

## 5. Related Documentation

- [Domain Workflows & Core Invariants](domain-workflows.md)
- [Module Consolidation Plan](MODULE_CONSOLIDATION_PLAN.md)
- [Architecture Map](../audit/ARCHITECTURE_MAP.md)
- [ADR 001: Modular Monolith](../decisions/001-modular-monolith.md)
