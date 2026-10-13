-- Standalone agent test calls have no campaign or contact, but use the existing
-- CallHistory and webhook pipeline for recording, transcript, and summary.
ALTER TABLE "CallHistory" ALTER COLUMN "campaign_id" DROP NOT NULL;
