-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "webhookTargetUrl" TEXT;

-- DropIndex
DROP INDEX IF EXISTS "Contact_campaign_id_number_key";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Contact_campaign_id_number_idx" ON "Contact"("campaign_id", "number");
