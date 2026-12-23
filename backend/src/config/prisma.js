const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Auto-ensure required notification recipient tables exist in current connected database
(async () => {
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "WhatsappRecipients" (
          "id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "phone" TEXT NOT NULL,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "WhatsappRecipients_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "WhatsappRecipient" (
          "id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "phone" TEXT NOT NULL,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "WhatsappRecipient_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "WhatsappRecipients_user_id_phone_key" ON "WhatsappRecipients"("user_id", "phone");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "WhatsappRecipient_user_id_phone_key" ON "WhatsappRecipient"("user_id", "phone");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "WhatsappRecipients_user_id_idx" ON "WhatsappRecipients"("user_id");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "WhatsappRecipient_user_id_idx" ON "WhatsappRecipient"("user_id");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "NotificationRecipients" (
          "id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "name" TEXT,
          "designation" TEXT,
          "email" TEXT,
          "phone" TEXT,
          "active" BOOLEAN NOT NULL DEFAULT true,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "NotificationRecipients_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "NotificationRecipients_user_id_idx" ON "NotificationRecipients"("user_id");
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "calling_number_type" TEXT DEFAULT 'general';
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "calling_number" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "dealer_name" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "CallAgents" ADD COLUMN IF NOT EXISTS "transfer_destinations" JSONB DEFAULT '[]';
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "CallAgents_org_id_is_deleted_idx" ON "CallAgents"("org_id", "is_deleted");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "CallAgents_user_id_idx" ON "CallAgents"("user_id");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "CallAgents_oem_use_case_idx" ON "CallAgents"("oem", "use_case");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SystemSettings" (
          "key" TEXT NOT NULL,
          "value" TEXT,
          "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "SystemSettings_pkey" PRIMARY KEY ("key")
      );
    `);
    console.log('[Prisma Config] Ensured NotificationRecipients database table and CallAgents columns exist.');
  } catch (err) {
    console.error('[Prisma Config] Table verification error (non-fatal):', err.message);
  }
})();

module.exports = prisma;
