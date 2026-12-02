-- CreateTable
CREATE TABLE IF NOT EXISTS "KnowledgeBases" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "user_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "source_type" TEXT NOT NULL,
    "source_url" TEXT,
    "file_name" TEXT,
    "file_size_bytes" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "error_message" TEXT,
    "auto_refresh_hours" INTEGER,
    "chunk_count" INTEGER NOT NULL DEFAULT 0,
    "char_count" INTEGER NOT NULL DEFAULT 0,
    "raw_text" TEXT,
    "faqs" JSONB,
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "KnowledgeBases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AgentKnowledgeBases" (
    "agent_id" TEXT NOT NULL,
    "knowledge_base_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "usage_hint" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentKnowledgeBases_pkey" PRIMARY KEY ("agent_id","knowledge_base_id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "KnowledgeBases_org_id_is_deleted_idx" ON "KnowledgeBases"("org_id", "is_deleted");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "KnowledgeBases_user_id_idx" ON "KnowledgeBases"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AgentKnowledgeBases_knowledge_base_id_idx" ON "AgentKnowledgeBases"("knowledge_base_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AgentKnowledgeBases_agent_id_fkey') THEN
    ALTER TABLE "AgentKnowledgeBases" ADD CONSTRAINT "AgentKnowledgeBases_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "CallAgents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AgentKnowledgeBases_knowledge_base_id_fkey') THEN
    ALTER TABLE "AgentKnowledgeBases" ADD CONSTRAINT "AgentKnowledgeBases_knowledge_base_id_fkey" FOREIGN KEY ("knowledge_base_id") REFERENCES "KnowledgeBases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
