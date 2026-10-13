-- Indexes for WalletTransactions
CREATE INDEX IF NOT EXISTS "WalletTransactions_userId_idx" ON "WalletTransactions"("userId");
CREATE INDEX IF NOT EXISTS "WalletTransactions_createdAt_idx" ON "WalletTransactions"("createdAt");
CREATE INDEX IF NOT EXISTS "WalletTransactions_type_idx" ON "WalletTransactions"("type");
CREATE INDEX IF NOT EXISTS "WalletTransactions_referenceId_idx" ON "WalletTransactions"("referenceId");
CREATE INDEX IF NOT EXISTS "WalletTransactions_userId_createdAt_idx" ON "WalletTransactions"("userId", "createdAt");

-- Indexes for CallHistory
CREATE INDEX IF NOT EXISTS "CallHistory_created_date_idx" ON "CallHistory"("created_date");
CREATE INDEX IF NOT EXISTS "CallHistory_campaign_id_created_date_idx" ON "CallHistory"("campaign_id", "created_date");
CREATE INDEX IF NOT EXISTS "CallHistory_status_created_date_idx" ON "CallHistory"("status", "created_date");
CREATE INDEX IF NOT EXISTS "CallHistory_call_end_reason_idx" ON "CallHistory"("call_end_reason");

-- Indexes for Contact
CREATE INDEX IF NOT EXISTS "Contact_campaign_id_is_deleted_idx" ON "Contact"("campaign_id", "is_deleted");
CREATE INDEX IF NOT EXISTS "Contact_campaign_id_status_idx" ON "Contact"("campaign_id", "status");

-- Indexes for Campaign
CREATE INDEX IF NOT EXISTS "Campaign_user_id_idx" ON "Campaign"("user_id");
CREATE INDEX IF NOT EXISTS "Campaign_created_date_idx" ON "Campaign"("created_date");
