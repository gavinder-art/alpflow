-- AlterTable
ALTER TABLE "CallHistory" ADD COLUMN IF NOT EXISTS "provider_call_id" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CallHistory_provider_call_id_idx" ON "CallHistory"("provider_call_id");
