-- Backward-compatible migration reconciling runtime DDL and adding Transactional Outbox
-- Safe for existing databases (uses IF NOT EXISTS)

CREATE TABLE IF NOT EXISTS "user_refresh_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "replaced_by" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_refresh_tokens_token_hash_key" ON "user_refresh_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "user_refresh_tokens_user_id_idx" ON "user_refresh_tokens"("user_id");
CREATE INDEX IF NOT EXISTS "user_refresh_tokens_family_id_idx" ON "user_refresh_tokens"("family_id");

CREATE TABLE IF NOT EXISTS "domain_outbox_events" (
    "id" TEXT NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "facility_id" TEXT,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "domain_outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "domain_outbox_events_status_created_idx" ON "domain_outbox_events"("status", "created_at");
CREATE INDEX IF NOT EXISTS "domain_outbox_events_facility_idx" ON "domain_outbox_events"("facility_id");

CREATE INDEX IF NOT EXISTS "idx_audit_events_action_resource" ON "audit_events"("action", "resource");
