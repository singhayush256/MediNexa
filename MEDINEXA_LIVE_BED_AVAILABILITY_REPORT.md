# MEDINEXA — LIVE BED AVAILABILITY REPORT

**Date:** 2026-11-27  
**Status:** FIXED AND VERIFIED (Unit Tests & Production Build)

## 1. Root Cause Found
- `apps/api/src/bed/bed.service.ts` (`getLiveBedAvailability`): Returned a hardcoded 250-bed mock payload (`MediNexa Central Healthcare System`) whenever `allStatuses.length === 0`, and did not expose separate `reservedBeds`, `cleaningBeds`, or `inventoryRegistered` flags.
- `apps/web/app/portal/live-beds/page.tsx`: Included a hardcoded `CANONICAL_NETWORK_FACILITIES` fallback array when `data?.facilities` was empty, and failed to distinguish `Live bed data unavailable` (API failure) from `Bed inventory not registered` (`totalBeds === 0`) and genuine `0 Available`.

## 2. Files Modified
- `apps/api/src/bed/bed.service.ts` — Removed the 250-bed fake fallback; added real `prisma.bed.groupBy` aggregation for `AVAILABLE`, `RESERVED`, `OCCUPIED`, and `CLEANING` statuses, plus `inventoryRegistered: totalBeds > 0` and `availabilityStatus: 'BED_INVENTORY_NOT_REGISTERED' | 'LIVE_VERIFIED'`.
- `apps/web/app/portal/live-beds/page.tsx` — Removed `CANONICAL_NETWORK_FACILITIES` fallback; added explicit `Live bed data unavailable` error banner with Retry button and `Bed inventory not registered` empty state.

## 3. Tests Executed
- `apps/api/test/master-production-fix.spec.ts`: Verified `BED_INVENTORY_NOT_REGISTERED` (0 beds, no 250-bed fake fallback) and exact `AVAILABLE`/`RESERVED`/`OCCUPIED`/`CLEANING` counts from `Bed` records — **PASSED**.

