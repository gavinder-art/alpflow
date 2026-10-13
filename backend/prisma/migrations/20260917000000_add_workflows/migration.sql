-- AlterEnum
ALTER TYPE "CallEndReason" ADD VALUE IF NOT EXISTS 'MAX_DURATION';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "workflow_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "workflow_id" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Workflows" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "user_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "nodes" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "edges" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "definition" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ContactWorkflowStates" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "campaign_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "current_step_id" TEXT,
    "current_agent_id" TEXT,
    "current_branch_id" TEXT,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "step_attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "final_outcome" TEXT,
    "execution_history" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactWorkflowStates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Workflows_org_id_idx" ON "Workflows"("org_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Workflows_user_id_idx" ON "Workflows"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ContactWorkflowStates_contact_id_key" ON "ContactWorkflowStates"("contact_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactWorkflowStates_campaign_id_idx" ON "ContactWorkflowStates"("campaign_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactWorkflowStates_workflow_id_idx" ON "ContactWorkflowStates"("workflow_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactWorkflowStates_org_id_idx" ON "ContactWorkflowStates"("org_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactWorkflowStates_status_idx" ON "ContactWorkflowStates"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactWorkflowStates_next_attempt_at_idx" ON "ContactWorkflowStates"("next_attempt_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Campaign_workflow_id_idx" ON "Campaign"("workflow_id");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Campaign_workflow_id_fkey') THEN
        ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "Workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationRecipients_user_id_fkey') THEN
        ALTER TABLE "NotificationRecipients" ADD CONSTRAINT "NotificationRecipients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Workflows_user_id_fkey') THEN
        ALTER TABLE "Workflows" ADD CONSTRAINT "Workflows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ContactWorkflowStates_campaign_id_fkey') THEN
        ALTER TABLE "ContactWorkflowStates" ADD CONSTRAINT "ContactWorkflowStates_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ContactWorkflowStates_contact_id_fkey') THEN
        ALTER TABLE "ContactWorkflowStates" ADD CONSTRAINT "ContactWorkflowStates_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ContactWorkflowStates_workflow_id_fkey') THEN
        ALTER TABLE "ContactWorkflowStates" ADD CONSTRAINT "ContactWorkflowStates_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "Workflows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
