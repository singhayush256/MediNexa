# MediNexa Engineering & Security Standing Instructions (`AGENTS.md`)

MediNexa is a commercial multi-tenant healthcare SaaS platform (Next.js, React, Tailwind CSS, NestJS, TypeScript, PostgreSQL, Prisma, Redis, Socket.IO, Supabase storage, Razorpay, AI integrations, and Python FastAPI ML forecasting service).

## Mandatory Standing Rules

1. **Inspect First:** Inspect the actual existing implementation before modifying anything.
2. **Preserve Working Flows:** Preserve all genuinely working functionality and existing user workflows.
3. **No Rewrites:** Do not rebuild the project from scratch.
4. **Real Integrations:** Do not replace real integrations with mock implementations.
5. **Zero Fabrication:** Never fabricate clinical information, analytics, hospital inventory, payments, certifications, or test results.
6. **No Hardcoded Entities/Secrets:** Do not introduce hardcoded doctor IDs, patient IDs, facility IDs, credentials, financial amounts, or clinical defaults.
7. **Strict Access Control:** Enforce authentication, explicit permissions, tenant isolation, resource ownership, and least privilege.
8. **Synthetic Test Data Only:** Never use real patient data (PHI/PII) for development or testing.
9. **No Secret/PHI Leakage:** Never expose secrets or protected health information in reports, logs, screenshots, or external services.
10. **Non-Destructive Operations:** Do not run destructive migrations, database resets, force pushes, production deployments, or production credential changes.
11. **Backward-Compatible Migrations:** Use backward-compatible database migrations wherever possible.
12. **Environment Isolation:** Strictly separate production, staging, development, and demo environments.
13. **Secure Dependencies & Practices:** Use secure coding practices and current compatible dependencies.
14. **Evidence-Based Claims:** Do not claim legal compliance, medical certification, or production readiness without supporting evidence.
15. **Never Weaken Controls:** Do not disable security controls or weaken tests to make builds pass.
16. **Record Blockers:** Record blockers transparently instead of pretending external integrations work.
17. **Branch Discipline:** Work on a dedicated development branch (currently `startup/production-hardening`). Never directly merge into `main` without explicit approval.
18. **Preserve Local Work:** Inspect repository instructions and preserve existing uncommitted user changes.

## Required Per-Phase Workflow

For every implementation phase:
1. Inspect related modules and dependencies.
2. Identify root causes with exact file paths and line references.
3. Produce an implementation plan.
4. **Approval Gate:** Before changing authentication, authorization, database migrations, clinical logic, payments, or deployment configuration, present the implementation plan for review.
5. Implement bounded, reviewable changes.
6. Add or update meaningful automated tests.
7. Run available lint, typecheck, build, migration validation, and test commands.
8. Review the complete diff.
9. Report actual results with evidence.
10. Document remaining blockers and rollback procedures in `docs/ENGINEERING_AUDIT_AND_RELEASE_RECORD.md`.
