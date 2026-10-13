-- CreateTable WhatsappRecipient
CREATE TABLE IF NOT EXISTS "WhatsappRecipient" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable WhatsappRecipients
CREATE TABLE IF NOT EXISTS "WhatsappRecipients" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappRecipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsappRecipient_user_id_phone_key" ON "WhatsappRecipient"("user_id", "phone");
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsappRecipients_user_id_phone_key" ON "WhatsappRecipients"("user_id", "phone");
CREATE INDEX IF NOT EXISTS "WhatsappRecipient_user_id_idx" ON "WhatsappRecipient"("user_id");
CREATE INDEX IF NOT EXISTS "WhatsappRecipients_user_id_idx" ON "WhatsappRecipients"("user_id");

-- AddForeignKeys
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'WhatsappRecipient_user_id_fkey'
    ) THEN
        ALTER TABLE "WhatsappRecipient" ADD CONSTRAINT "WhatsappRecipient_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'WhatsappRecipients_user_id_fkey'
    ) THEN
        ALTER TABLE "WhatsappRecipients" ADD CONSTRAINT "WhatsappRecipients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
