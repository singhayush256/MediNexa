# MEDINEXA — SECURITY ARCHITECTURE REPORT

**Audit Mode:** Defensive Audit Only (Zero Source Code Modifications)  
**Repository:** `https://github.com/singhayush256/MediNexa`  
**Workspace Branch / Commit:** `main` @ `fbce1f7`  
**Audit Date:** 2026-11-27  

---

## 1. Executive Architecture Overview

MediNexa is a multi-tenant healthcare operating system structured as a TypeScript monorepo:

- **Frontend (`apps/web`)**: Next.js 14 App Router + React 18 + Tailwind CSS, deployed on Vercel (`vercel.json`, `https://medinexa-medicalweb.vercel.app`).
- **Backend API (`apps/api`)**: NestJS 10 + Express + Socket.IO (`/events` namespace) + Prisma ORM, deployed on Render with global `/api/v1` prefix (`apps/api/src/main.ts`).
- **Database (`database/prisma`)**: PostgreSQL (Neon) via Prisma ORM. No standalone Python FastAPI `apps/ai-service` directory exists in this repository; AI capabilities are implemented inside `apps/api/src/ai/` and `apps/api/src/clinical-copilot/` using server-side provider keys (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `MEDINEXA_AI_API_KEY`).
- **Shared Packages (`packages/`)**: `@medinexa/types`, `@medinexa/validation`.
- **Storage (`apps/api/src/storage/`)**: Pluggable `IStorageProvider` supporting `LocalStorageProvider`, `SupabaseStorageProvider`, `S3StorageProvider`, `R2StorageProvider`, and `DisabledStorageProvider`.
- **External Integrations**: LocationIQ (server-side geocoding/nearby/directions), Razorpay & Stripe webhooks/payments, Anthropic/Gemini/OpenAI, and Redis (rate limiting with in-memory fallback).

---

## 2. Trust Boundaries & Data Flows

| Boundary | Components | Current Controls | Observed Architectural Gaps |
| :--- | :--- | :--- | :--- |
| **1. Browser ↔ Vercel (`apps/web`)** | Next.js App Router, `localStorage`, `next.config.js` | Security headers (`HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `CSP`) | JWT access & refresh tokens stored in `localStorage`; CSP permits `'unsafe-inline' 'unsafe-eval'` and `connect-src http: https: ws: wss:`. |
| **2. Browser ↔ NestJS API (`apps/api`)** | Global `InputSanitizerMiddleware`, `ValidationPipe`, `RateLimiterGuard`, `HospitalTenantGuard`, `SecurityAuditInterceptor`, `HttpExceptionFilter` | `whitelist: true`, `forbidNonWhitelisted: true`, CORS allowlist (`isAllowedCorsOrigin`), PHI `Cache-Control: no-store` | `HospitalTenantGuard` runs globally **before** route-level `JwtAuthGuard`, so `req.user` is `undefined` during `HospitalTenantGuard`; `RateLimiterGuard` trusts unvalidated `X-Forwarded-For`. |
| **3. Browser ↔ Socket.IO (`/events`)** | `BedGateway` (`apps/api/src/bed/events/bed.gateway.ts`) | CORS check via `isAllowedCorsOrigin`, JWT verification on handshake | Hardcoded dev `JWT_SECRET` fallback in `bed.gateway.ts:90`; multiple `emit*` methods call `this.server.emit(...)` globally across all tenants; `query.token` accepted. |
| **4. NestJS API ↔ PostgreSQL** | `PrismaService`, `PatientService`, `BackupService` | Parameterized Prisma queries (no `$queryRawUnsafe` / `$executeRawUnsafe` found) | **No PostgreSQL Row-Level Security (RLS)** policies; `BackupService` dumps all facilities' PHI & `user` records into memory and exposes download to `HOSPITAL_ADMIN`. |
| **5. NestJS API ↔ External Gateways & AI** | `PaymentService`, `SubscriptionsService`, `MediNexaAiProvider` | Server-side AI API keys; HMAC verification code path in `PaymentService` | `PaymentService.verifyPayment` allows client-controlled `DEMO_` / `simulationState` bypass even in production; `SubscriptionsService` webhooks lack signature verification; `/ai/chat` uses `OptionalJwtAuthGuard`. |

---

## 3. Authentication, Authorization & Multi-Tenancy Architecture

- **JWT Authentication (`apps/api/src/auth/strategies/jwt.strategy.ts`)**:
  - `JwtStrategy` fails closed in `NODE_ENV === 'production'` if `JWT_SECRET` is missing or equals `'medinexa-dev-jwt-secret-key-change-in-production-day2'`, and verifies `user.status === UserStatus.ACTIVE` in PostgreSQL.
  - However, `BedGateway` (`apps/api/src/bed/events/bed.gateway.ts:90`) does **not** enforce the production check and falls back to the hardcoded dev secret.
- **Role-Based Access Control (`apps/api/src/auth/guards/roles.guard.ts`)**:
  - Normalizes roles via `normalizeRoleCode`, grants `MEDINEXA_ADMIN` global bypass, and logs `ACCESS_DENIED` to `auditEvent`.
  - Several sensitive controllers/endpoints omit `@Roles(...)` or `@UseGuards(JwtAuthGuard)` entirely (notably `PaymentController`, `SubscriptionsController`, and parts of `PatientController`).
- **Multi-Tenant Facility Isolation (`apps/api/src/common/guards/hospital-tenant.guard.ts`)**:
  - Intended to fail-closed for staff without `facilityId` and block cross-facility queries.
  - **Architectural Defect:** Registered via `app.useGlobalGuards(...)` in `apps/api/src/main.ts:19`. In NestJS execution order, global guards execute **before** controller/method `@UseGuards(JwtAuthGuard)`. Consequently, `req.user` is `undefined` when `HospitalTenantGuard.canActivate()` runs, causing line 33 (`if (!user) return true;`) to short-circuit and bypass global tenant enforcement on every HTTP request.

---

## 4. Security Headers, Transport & Storage Summary

- **API Headers (`apps/api/src/main.ts:54-60`)**: Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 1; mode=block`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on PHI endpoints. Missing API `Content-Security-Policy`.
- **Web Headers (`apps/web/next.config.js:11-44`)**: Sets `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a permissive `CSP`.
- **File Uploads (`apps/api/src/attachment/attachment.service.ts`)**: Enforces 25 MB limit and generates UUID storage keys in `LocalStorageProvider` (`local-storage.provider.ts:31-33`) with `..`/absolute path checks, but permits `application/octet-stream` and `.dcm` extension bypasses, uses a stub `scanFileForMalware()` returning `true`, lacks magic-byte verification, and serves `Content-Disposition: inline`.

