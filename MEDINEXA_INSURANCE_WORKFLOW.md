# MEDINEXA — INSURANCE WORKFLOW

## 1. Insurance Profile & Providers
- **Backend:** `InsuranceController` & `InsuranceService` (`apps/api/src/insurance/insurance.service.ts`).
- **Models:** `InsuranceProvider`, `InsurancePolicy`, `InsuranceClaim`, `ClaimDocument`, `ClaimAuditLog`.
- **Patient Portal:** `apps/web/app/portal/insurance/page.tsx` allows patients to view active policies, coverage limits, expiry dates, and submit/track claims and documents.

## 2. Claims & Pre-Authorization Lifecycle
- **Statuses:** `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `QUERY_RAISED`, `APPROVED`, `REJECTED`, `SETTLED` (`ClaimStatus` enum).
- **Workflow:** Policy creation → Pre-authorization request (`requestPreauth`) → Claim submission (`submitClaim`) → Query/Response (`raiseQuery` / `respondQuery`) → Approval/Rejection → Settlement (`settleClaim`).
- **Truthfulness & Privacy:** Internal hospital/TPA tracking statuses are clearly represented as MediNexa-tracked statuses without fabricating external insurer API responses. Patient-role queries are strictly scoped to the authenticated patient's own policies and claims.

