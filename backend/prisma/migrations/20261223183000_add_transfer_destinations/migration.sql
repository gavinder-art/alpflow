-- Add transfer_destinations JSONB column to CallAgents for Vistara AI call transferring
ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "transfer_destinations" JSONB DEFAULT '[]';
