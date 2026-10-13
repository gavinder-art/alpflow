-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "CallEndReason" AS ENUM ('CUSTOMER_HANGUP', 'INTERNAL_ERROR', 'AI_END_CALL', 'AI_VOICEMAIL', 'AI_TRANSFER');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "org_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "proxy_tenant_id" TEXT,
    "proxy_api_key" TEXT,
    "webhook_url" TEXT,
    "webhook_secret" TEXT,
    "webhook_token_url" TEXT,
    "webhook_security_mechanism" TEXT DEFAULT 'HMAC',
    "name" TEXT,
    "phone" TEXT,
    "lastLogin" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3),
    "walletAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "ratePerMinute" DOUBLE PRECISION NOT NULL DEFAULT 0.0,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Org" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organization_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Org_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "name" TEXT NOT NULL,
    "agent_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Running',
    "retry_enabled" BOOLEAN NOT NULL DEFAULT false,
    "retry_max" INTEGER NOT NULL DEFAULT 3,
    "retry_intervals" JSONB NOT NULL DEFAULT '[]',
    "calls_made" INTEGER NOT NULL DEFAULT 0,
    "calls_connected" INTEGER NOT NULL DEFAULT 0,
    "calls_not_connected" INTEGER NOT NULL DEFAULT 0,
    "total_contacts" INTEGER NOT NULL DEFAULT 0,
    "is_api" BOOLEAN NOT NULL DEFAULT false,
    "agent_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "user_id" TEXT,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallAgents" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "description" TEXT,
    "agent_name" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "workflow_id" TEXT,
    "api_key" TEXT,
    "proxy_workflow_id" TEXT,
    "parameters" JSONB NOT NULL DEFAULT '[]',
    "goal_key" TEXT,
    "goal_value" TEXT,
    "source" TEXT,
    "user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CallAgents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "campaign_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "additional_context" JSONB,
    "status" TEXT NOT NULL DEFAULT 'NOT_YET_CALLED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3),
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "is_called" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallHistory" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "call_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "contact_number" TEXT NOT NULL,
    "contact_id" TEXT,
    "status" TEXT,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "duration" INTEGER,
    "transcript" TEXT,
    "recording_url" TEXT,
    "voice_call_summary_default" TEXT,
    "meaningful_conversation" BOOLEAN,
    "conversation_tone" TEXT,
    "call_end_reason" "CallEndReason",
    "extracted_entities" JSONB,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerErrorLog" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "campaign_id" TEXT,
    "job_id" TEXT,
    "worker_type" TEXT NOT NULL,
    "error_message" TEXT NOT NULL,
    "error_stack" TEXT,
    "context" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerErrorLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletTransactions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "type" TEXT NOT NULL,
    "walletAmountBefore" DOUBLE PRECISION NOT NULL,
    "walletAmountAfter" DOUBLE PRECISION NOT NULL,
    "remarks" TEXT,
    "referenceId" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Org_name_key" ON "Org"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_name_key" ON "Organization"("name");

-- CreateIndex
CREATE INDEX "Campaign_org_id_idx" ON "Campaign"("org_id");

-- CreateIndex
CREATE INDEX "Contact_next_attempt_at_idx" ON "Contact"("next_attempt_at");

-- CreateIndex
CREATE INDEX "Contact_org_id_idx" ON "Contact"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_campaign_id_number_key" ON "Contact"("campaign_id", "number");

-- CreateIndex
CREATE INDEX "CallHistory_org_id_created_date_idx" ON "CallHistory"("org_id", "created_date");

-- CreateIndex
CREATE INDEX "CallHistory_call_id_idx" ON "CallHistory"("call_id");

-- CreateIndex
CREATE INDEX "CallHistory_campaign_id_idx" ON "CallHistory"("campaign_id");

-- CreateIndex
CREATE INDEX "CallHistory_agent_id_idx" ON "CallHistory"("agent_id");

-- CreateIndex
CREATE INDEX "CallHistory_status_idx" ON "CallHistory"("status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "Org"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Org" ADD CONSTRAINT "Org_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallAgents" ADD CONSTRAINT "CallAgents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallHistory" ADD CONSTRAINT "CallHistory_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransactions" ADD CONSTRAINT "WalletTransactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
