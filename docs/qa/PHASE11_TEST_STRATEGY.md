# MediNexa — Phase 11 Independent QA, Security, Performance & Reliability Test Strategy

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Principle:** All prior results are treated as unverified until independently reproduced. Synthetic data only; zero load against live hospital systems.

## 1. Multi-Layer Test Matrix

| Layer | Scope & Tooling | Target Environment |
|---|---|---|
| **1. Unit Tests** | `node --test` (`apps/api/test/*.spec.ts`) | Local & GitHub Actions CI |
| **2. Service Integration** | Isolated relational Prisma harnesses across modules | Local & CI |
| **3. PostgreSQL Constraint Tests** | Unique constraints, FK cascades, concurrent row locking | Isolated Staging PostgreSQL (`BLOCKED` locally) |
| **4. API Contract Tests** | DTO validation, `400`/`401`/`403`/`409`/`503` status codes | Local + Staging API |
| **5. Browser E2E Tests** | Multi-role Patient, Doctor, Reception, Admin flows | Staging + Chrome DevTools (`BLOCKED` locally) |
| **6. Cross-Tenant Security** | BOLA/IDOR, privilege escalation, revoked sessions, WS isolation | Local (`phase1`, `phase11` specs) + Staging |
| **7. Concurrent Transactions** | `Promise.all` bed booking, payment capture, pharmacy stock | Local (`phase3`, `phase4`, `phase11`) + Staging Postgres |
| **8. Accessibility (WCAG 2.2 AA)** | Keyboard focus, ARIA tabs, `prefers-reduced-motion`, contrast | `eslint` + Staging Browser Audit |
| **9. Performance & Load** | Bounded hospital workload (p50/p95/p99 latency, 0% error rate) | Local micro-benchmark + Staging k6/Artillery |
| **10. Backup & Recovery** | Neon PITR restore to isolated branch + `migrate deploy` | Staging / Ops Drill (`BLOCKED` locally) |

## 2. Bounded First-Hospital Load Profile (Target)
- **Hospital Profile:** 100-bed clinic/hospital, 25 doctors, ~300 OPD visits/day.
- **Peak Concurrency Target:** 25–50 concurrent authenticated requests/sec across check-in, bed status reads, and payment verification (`p95 < 250ms`, `0%` 5xx error rate, bounded DB pool `connection_limit=20`).
