# MediNexa — Phase 4 Financial & SaaS Subscription Architecture

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Migration:** `database/prisma/migrations/20261211160000_phase4_durable_payments_and_subscriptions/migration.sql`

## 1. Payment Order & Settlement State Machine

```mermaid
stateDiagram-v2
    [*] --> CREATED: createOrder() [server price + taxBps]
    CREATED --> AUTHORIZED: checkout / gateway auth
    CREATED --> CAPTURED: verifyPayment() / webhook payment.captured [atomic updateMany]
    AUTHORIZED --> CAPTURED: verifyPayment() / webhook payment.captured
    CREATED --> FAILED: simulatePayment(FAILED) [non-prod only] / gateway failure
    CREATED --> CANCELLED: simulatePayment(CANCELLED) [non-prod only] / timeout
    CAPTURED --> PARTIALLY_REFUNDED: processRefund(amount < paid) + CREDIT_NOTE_ISSUED
    CAPTURED --> REFUNDED: processRefund(amount == paid) + CREDIT_NOTE_ISSUED
```

## 2. SaaS Subscription Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> TRIAL: startTrial() [14 days]
    TRIAL --> ACTIVE: subscribe() with verified paymentRef
    TRIAL --> PAST_DUE: subscribe() pending payment / trial ended
    ACTIVE --> PAST_DUE: renewal unpaid (7-day gracePeriodEnd)
    PAST_DUE --> ACTIVE: payment settled / adminOverrideSubscription()
    PAST_DUE --> EXPIRED: gracePeriodEnd elapsed
    ACTIVE --> CANCELLED: cancelSubscription()
    EXPIRED --> ACTIVE: renewal / audited Super-Admin override
    note right of EXPIRED: patientEhrReadAccess remains TRUE (never blocks patient clinical records)
```

## 3. Core Financial Integrity Controls
1. **Durable Checkout Orders (`payment_orders`):** Eliminated reliance on in-memory `pendingOrders` `Map`. Orders persist across restarts with `providerOrderId` and `idempotencyKey` unique constraints and integer minor-unit amounts (`amountMinor`, `taxRateBps`, `taxAmountMinor`).
2. **Server-Authoritative Pricing:** `resolveAuthoritativeAmount()` derives payable amounts from `BillingInvoice`, `Appointment`/`DoctorProfile.consultationFee`, or `LabOrder` records on the server and rejects client amount tampering.
3. **Gateway Modes (`LIVE` | `TEST` | `DEMO`):**
   - `LIVE`: Enforced when `NODE_ENV=production`. Disables simulation (`simulatePayment` throws `ForbiddenException`), requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`, and calls Razorpay's official Orders REST API.
   - `TEST`: Activated in non-production when `rzp_test_*` keys are configured and `DEMO_PAYMENT_MODE !== 'true'`.
   - `DEMO`: Non-production local simulation only.
4. **Durable Webhook Deduplication (`payment_webhook_events`):** Verifies `X-Razorpay-Signature` with constant-time HMAC SHA-256 comparison and records `eventId` uniquely to prevent replay settlement.
5. **Configurable Tax (`tax_configurations`):** Facility and organization tax rules (`rateBps`, `hsnSacCode`) replace universal hardcoded GST rates, using integer minor-unit arithmetic.
6. **Reconciliation (`GET /payments/reconciliation`):** Compares captured `PaymentOrder` totals against settled `BillingInvoice` totals and flags any unmatched order IDs or variance.
