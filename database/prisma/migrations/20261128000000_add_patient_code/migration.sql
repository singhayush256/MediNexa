-- Additive, non-destructive migration for patient_profiles.patient_code
-- Preserves all existing patient records and identifiers; never invents Patient Codes.

ALTER TABLE "patient_profiles" ADD COLUMN IF NOT EXISTS "patient_code" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "patient_profiles_patient_code_key"
    ON "patient_profiles"("patient_code");

