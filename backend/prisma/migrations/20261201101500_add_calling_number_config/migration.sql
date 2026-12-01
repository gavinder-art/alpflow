-- AlterTable
ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "calling_number_type" TEXT DEFAULT 'general';
ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "calling_number" TEXT;
