# MediNexa — Architecture Map

> **Date:** 2026-12-11  
> **Tracked Files:** 1,029 (`apps`: 808, `docs`: 46, `database`: 20, `packages`: 8, `public`: 8, `services`: 3, root config/reports: 136)

---

## 1. Monorepo Topology

```text
MediNexa-Duplicate/
├── apps/
│   ├── api/                 # NestJS modular monolith (62 modules, /api/v1, Socket.IO /events)
│   └── web/                 # Next.js App Router frontend (Patient Portal /portal, Hospital /dashboard, /super-admin)
├── packages/
│   ├── types/               # Shared TypeScript DTOs & RoleCode enums (@medinexa/types)
│   ├── validation/          # Role normalization, UHID/MRN helpers (@medinexa/validation)
│   └── config/              # Shared TypeScript base config
├── database/
│   └── prisma/              # PostgreSQL schema (6,372 lines) + 12 migrations + seed.ts
├── services/
│   └── ml-forecasting/      # Python FastAPI Ridge Polynomial occupancy forecaster (port 8000)
└── docs/                    # Architecture, API, database, security, deployment & audit docs
```

---

## 2. Security & Request Pipeline (`apps/api/src/main.ts`)

1. **Middleware:** `InputSanitizerMiddleware` (XSS/SQLi/null-byte sanitization) + `X-Correlation-ID` + HSTS/CSP/PHI `Cache-Control: no-store`.
2. **Global Guards:** `RateLimiterGuard` (Redis-backed with in-memory fallback) → `HospitalTenantGuard` (facility isolation & public route allowlist).
3. **Route Guards:** `JwtAuthGuard` + `RolesGuard` (`@Roles(...)` decorator, `MEDINEXA_ADMIN` superuser override).
4. **Global Interceptor & Filter:** `SecurityAuditInterceptor` + `HttpExceptionFilter`.
5. **Validation:** `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`.

---

## 3. Architectural Debt Hotspots

- **Overlapping Backend Modules (`apps/api/src/app.module.ts`):**
  - Diagnostics: `LabModule` + `LaboratoryModule` + `RadiologyModule`
  - Financials: `BillingModule` + `FinanceModule` + `RevenueCycleModule` + `PaymentsModule`
  - Operations/Analytics: `AnalyticsModule` + `BusinessIntelligenceModule` + `CommandCenterModule`
  - Emergency: `EmergencyModule` + `EmsModule`
  - AI: `AiModule` + `ClinicalCopilotModule` + `CdssModule`
- **Oversized Files (`>= 800` lines, 43 total):**
  - Top 5: `apps/web/app/dashboard/reception/page.tsx` (4,314), `apps/web/app/dashboard/doctor-appointments/page.tsx` (3,018), `apps/api/src/auth/auth.service.ts` (2,145), `apps/web/app/dashboard/clinical/page.tsx` (2,111), `apps/web/app/dashboard/billing/page.tsx` (1,912).
