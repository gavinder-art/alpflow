-- CreateTable EmailRecipient (Singular)
CREATE TABLE IF NOT EXISTS "EmailRecipient" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable EmailRecipients (Plural)
CREATE TABLE IF NOT EXISTS "EmailRecipients" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailRecipients_pkey" PRIMARY KEY ("id")
);

-- AlterTable Campaign
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "summary_email_sent" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndexes
CREATE UNIQUE INDEX IF NOT EXISTS "EmailRecipient_user_id_email_key" ON "EmailRecipient"("user_id", "email");
CREATE UNIQUE INDEX IF NOT EXISTS "EmailRecipients_user_id_email_key" ON "EmailRecipients"("user_id", "email");
CREATE INDEX IF NOT EXISTS "EmailRecipient_user_id_idx" ON "EmailRecipient"("user_id");
CREATE INDEX IF NOT EXISTS "EmailRecipients_user_id_idx" ON "EmailRecipients"("user_id");

-- AddForeignKeys
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'EmailRecipient_user_id_fkey'
    ) THEN
        ALTER TABLE "EmailRecipient" ADD CONSTRAINT "EmailRecipient_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'EmailRecipients_user_id_fkey'
    ) THEN
        ALTER TABLE "EmailRecipients" ADD CONSTRAINT "EmailRecipients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
