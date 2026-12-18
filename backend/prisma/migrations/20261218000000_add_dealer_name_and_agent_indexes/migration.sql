-- Add dealer_name column to CallAgents (Stage 1)
ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "dealer_name" TEXT;

-- Add performance indexes on CallAgents (Stage 6)
CREATE INDEX IF NOT EXISTS "CallAgents_org_id_is_deleted_idx" ON "CallAgents"("org_id", "is_deleted");
CREATE INDEX IF NOT EXISTS "CallAgents_user_id_idx" ON "CallAgents"("user_id");
CREATE INDEX IF NOT EXISTS "CallAgents_oem_use_case_idx" ON "CallAgents"("oem", "use_case");
