-- CreateTable
CREATE TABLE IF NOT EXISTS "AiSessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "end_reason" TEXT,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_inr" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "AiSessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AiJobs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "session_id" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "stage" TEXT,
    "client_request_id" TEXT,
    "input" JSONB NOT NULL DEFAULT '{}',
    "result" JSONB,
    "error" TEXT,
    "usage" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "AiJobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AgentPromptVersions" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "user_id" TEXT,
    "source" TEXT NOT NULL,
    "job_id" TEXT,
    "summary" TEXT,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentPromptVersions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiSessions_user_id_started_at_idx" ON "AiSessions"("user_id", "started_at");
CREATE INDEX IF NOT EXISTS "AiSessions_status_last_activity_at_idx" ON "AiSessions"("status", "last_activity_at");

CREATE INDEX IF NOT EXISTS "AiJobs_user_id_created_at_idx" ON "AiJobs"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "AiJobs_session_id_idx" ON "AiJobs"("session_id");

-- Partial unique indexes (idempotent client_request_id + single active build/edit guard)
CREATE UNIQUE INDEX IF NOT EXISTS "AiJobs_user_client_request_idx"
  ON "AiJobs"("user_id", "client_request_id")
  WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "AiJobs_one_active_build_idx"
  ON "AiJobs"("user_id")
  WHERE "kind" = 'build' AND "status" IN ('queued', 'running', 'needs_input');

CREATE UNIQUE INDEX IF NOT EXISTS "AiJobs_one_active_edit_idx"
  ON "AiJobs"("agent_id")
  WHERE "kind" = 'edit' AND "status" IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS "AgentPromptVersions_agent_id_created_at_idx" ON "AgentPromptVersions"("agent_id", "created_at");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiSessions_user_id_fkey') THEN
    ALTER TABLE "AiSessions" ADD CONSTRAINT "AiSessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiSessions_agent_id_fkey') THEN
    ALTER TABLE "AiSessions" ADD CONSTRAINT "AiSessions_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiJobs_user_id_fkey') THEN
    ALTER TABLE "AiJobs" ADD CONSTRAINT "AiJobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiJobs_agent_id_fkey') THEN
    ALTER TABLE "AiJobs" ADD CONSTRAINT "AiJobs_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiJobs_session_id_fkey') THEN
    ALTER TABLE "AiJobs" ADD CONSTRAINT "AiJobs_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "AiSessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AgentPromptVersions_agent_id_fkey') THEN
    ALTER TABLE "AgentPromptVersions" ADD CONSTRAINT "AgentPromptVersions_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AgentPromptVersions_user_id_fkey') THEN
    ALTER TABLE "AgentPromptVersions" ADD CONSTRAINT "AgentPromptVersions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
