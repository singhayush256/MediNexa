-- Phase 4: Production Payment, Financial Integrity, and SaaS Subscription Architecture
-- Backward-compatible additive migration (no destructive drops or column renames).

ALTER TABLE "organization_subscriptions"
  ADD COLUMN IF NOT EXISTS "grace_period_end" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "admin_override_by" TEXT,
  ADD COLUMN IF NOT EXISTS "admin_override_reason" TEXT;

CREATE TABLE IF NOT EXISTS "payment_orders" (
  "id" TEXT NOT NULL,
  "provider_order_id" TEXT NOT NULL,
  "idempotency_key" TEXT,
  "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
  "mode" TEXT NOT NULL DEFAULT 'TEST',
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "context" TEXT NOT NULL,
  "entity_id" TEXT,
  "patient_id" TEXT,
  "facility_id" TEXT,
  "organization_id" TEXT,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "amount_minor" INTEGER NOT NULL,
  "tax_rate_bps" INTEGER NOT NULL DEFAULT 0,
  "tax_amount_minor" INTEGER NOT NULL DEFAULT 0,
  "provider_payment_id" TEXT,
  "invoice_id" TEXT,
  "failure_reason" TEXT,
  "metadata" TEXT,
  "expires_at" TIMESTAMP(3),
  "captured_at" TIMESTAMP(3),
  "failed_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_orders_provider_order_id_key" ON "payment_orders"("provider_order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_orders_idempotency_key_key" ON "payment_orders"("idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_orders_provider_payment_id_key" ON "payment_orders"("provider_payment_id");
CREATE INDEX IF NOT EXISTS "payment_orders_patient_id_created_at_idx" ON "payment_orders"("patient_id", "created_at");
CREATE INDEX IF NOT EXISTS "payment_orders_facility_id_status_idx" ON "payment_orders"("facility_id", "status");
CREATE INDEX IF NOT EXISTS "payment_orders_entity_id_context_idx" ON "payment_orders"("entity_id", "context");

CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
  "event_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "signature_valid" BOOLEAN NOT NULL DEFAULT false,
  "payload_hash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PROCESSED',
  "error_message" TEXT,
  "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_webhook_events_event_id_key" ON "payment_webhook_events"("event_id");
CREATE INDEX IF NOT EXISTS "payment_webhook_events_provider_event_type_idx" ON "payment_webhook_events"("provider", "event_type");

CREATE TABLE IF NOT EXISTS "tax_configurations" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT,
  "facility_id" TEXT,
  "category" TEXT NOT NULL,
  "tax_name" TEXT NOT NULL DEFAULT 'GST',
  "hsn_sac_code" TEXT,
  "rate_bps" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tax_configurations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tax_configurations_facility_id_category_key" ON "tax_configurations"("facility_id", "category");
CREATE INDEX IF NOT EXISTS "tax_configurations_organization_id_category_idx" ON "tax_configurations"("organization_id", "category");
