-- Phase 5: Healthcare Data Protection, Medical Record Integrity & Private Storage
-- Backward-compatible additive migration.

ALTER TABLE "file_attachments"
  ADD COLUMN IF NOT EXISTS "scan_status" TEXT NOT NULL DEFAULT 'QUARANTINED',
  ADD COLUMN IF NOT EXISTS "scanned_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "scan_engine" TEXT,
  ADD COLUMN IF NOT EXISTS "scan_error" TEXT,
  ADD COLUMN IF NOT EXISTS "retention_until" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "legal_hold" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "legal_hold_reason" TEXT;

CREATE INDEX IF NOT EXISTS "file_attachments_scan_status_idx" ON "file_attachments"("scan_status");

CREATE TABLE IF NOT EXISTS "data_subject_requests" (
  "id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "facility_id" TEXT,
  "request_type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
  "details" TEXT,
  "reviewed_by" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_subject_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "data_subject_requests_patient_id_status_idx" ON "data_subject_requests"("patient_id", "status");
