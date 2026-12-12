-- Phase 1 Telemedicine Upgrade: Backward-compatible enum values, slot locking, and LiveKit room metadata

ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'REFUND_PENDING';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';

ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUND_PENDING';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';

ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "symptoms" TEXT,
  ADD COLUMN IF NOT EXISTS "attachment_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "consultation_fee_minor" INTEGER,
  ADD COLUMN IF NOT EXISTS "slot_lock_expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rescheduled_from_id" TEXT;

CREATE INDEX IF NOT EXISTS "appointments_slot_lock_expires_at_idx" ON "appointments"("slot_lock_expires_at");

ALTER TABLE "telemedicine_sessions"
  ADD COLUMN IF NOT EXISTS "video_provider" TEXT NOT NULL DEFAULT 'LIVEKIT',
  ADD COLUMN IF NOT EXISTS "livekit_room_name" TEXT,
  ADD COLUMN IF NOT EXISTS "window_starts_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "window_ends_at" TIMESTAMP(3);
