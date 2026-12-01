-- Additive boost system migration.
-- Existing GuildBoostConfig and MemberBoostStreak tables are preserved.
-- Safe to apply to databases where the boost tables were created outside migrations.

CREATE TABLE IF NOT EXISTS "GuildBoostConfig" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT,
    "roleId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "rewardsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "trackingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "milestonesEnabled" BOOLEAN NOT NULL DEFAULT true,
    "notificationMode" TEXT NOT NULL DEFAULT 'separate',
    "streakGraceDays" INTEGER NOT NULL DEFAULT 1,
    "adminChannelId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastReconciledAt" TIMESTAMP(3),
    "lastReconcileError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBoostConfig_pkey" PRIMARY KEY ("guildId")
);

CREATE TABLE IF NOT EXISTS "MemberBoostStreak" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "totalBoosts" INTEGER NOT NULL DEFAULT 0,
    "isBoosting" BOOLEAN NOT NULL DEFAULT false,
    "currentPeriodStart" TIMESTAMP(3),
    "observedSince" TIMESTAMP(3),
    "lastPremiumSince" TIMESTAMP(3),
    "inactiveSince" TIMESTAMP(3),
    "graceUntil" TIMESTAMP(3),
    "carriedTenureSeconds" INTEGER NOT NULL DEFAULT 0,
    "streakKey" TEXT,
    "lastBoostAt" TIMESTAMP(3),
    "lastEventAt" TIMESTAMP(3),
    "lastEventType" TEXT,
    "lastReconciledAt" TIMESTAMP(3),
    "lastError" TEXT,
    "needsReconcile" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberBoostStreak_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "GuildBoostConfig"
    ADD COLUMN IF NOT EXISTS "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "rewardsEnabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "trackingEnabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "milestonesEnabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "notificationMode" TEXT NOT NULL DEFAULT 'separate',
    ADD COLUMN IF NOT EXISTS "streakGraceDays" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS "adminChannelId" TEXT,
    ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS "lastReconciledAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "lastReconcileError" TEXT;

ALTER TABLE "MemberBoostStreak"
    ADD COLUMN IF NOT EXISTS "longestStreak" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "isBoosting" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "currentPeriodStart" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "observedSince" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "lastPremiumSince" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "inactiveSince" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "graceUntil" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "carriedTenureSeconds" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "streakKey" TEXT,
    ADD COLUMN IF NOT EXISTS "lastEventAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "lastEventType" TEXT,
    ADD COLUMN IF NOT EXISTS "lastReconciledAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "lastError" TEXT,
    ADD COLUMN IF NOT EXISTS "needsReconcile" BOOLEAN NOT NULL DEFAULT false;

UPDATE "MemberBoostStreak"
SET "longestStreak" = "streak"
WHERE "longestStreak" = 0 AND "streak" > 0;

CREATE INDEX IF NOT EXISTS "GuildBoostConfig_channelId_idx" ON "GuildBoostConfig"("channelId");
CREATE INDEX IF NOT EXISTS "GuildBoostConfig_roleId_idx" ON "GuildBoostConfig"("roleId");
CREATE INDEX IF NOT EXISTS "GuildBoostConfig_adminChannelId_idx" ON "GuildBoostConfig"("adminChannelId");
CREATE INDEX IF NOT EXISTS "MemberBoostStreak_guildId_idx" ON "MemberBoostStreak"("guildId");
CREATE INDEX IF NOT EXISTS "MemberBoostStreak_userId_idx" ON "MemberBoostStreak"("userId");
CREATE INDEX IF NOT EXISTS "MemberBoostStreak_guildId_isBoosting_idx" ON "MemberBoostStreak"("guildId", "isBoosting");
CREATE INDEX IF NOT EXISTS "MemberBoostStreak_guildId_needsReconcile_idx" ON "MemberBoostStreak"("guildId", "needsReconcile");
CREATE UNIQUE INDEX IF NOT EXISTS "MemberBoostStreak_guildId_userId_key" ON "MemberBoostStreak"("guildId", "userId");

CREATE TABLE IF NOT EXISTS "GuildBoostTemplate" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "title" TEXT,
    "body" TEXT NOT NULL DEFAULT '',
    "footer" TEXT,
    "color" TEXT,
    "thumbnailUrl" TEXT,
    "imageUrl" TEXT,
    "mentionMode" TEXT NOT NULL DEFAULT 'none',
    "showSeparator" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBoostTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GuildBoostTemplate_guildId_idx" ON "GuildBoostTemplate"("guildId");
CREATE INDEX IF NOT EXISTS "GuildBoostTemplate_eventType_idx" ON "GuildBoostTemplate"("eventType");
CREATE UNIQUE INDEX IF NOT EXISTS "GuildBoostTemplate_guildId_eventType_key" ON "GuildBoostTemplate"("guildId", "eventType");

CREATE TABLE IF NOT EXISTS "GuildBoostRewardRule" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "thresholdDays" INTEGER NOT NULL DEFAULT 0,
    "stackPolicy" TEXT NOT NULL DEFAULT 'stack',
    "retentionPolicy" TEXT NOT NULL DEFAULT 'keep',
    "reEarn" BOOLEAN NOT NULL DEFAULT true,
    "notifyGrant" BOOLEAN NOT NULL DEFAULT true,
    "notifyRemove" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBoostRewardRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GuildBoostRewardRule_guildId_type_enabled_idx" ON "GuildBoostRewardRule"("guildId", "type", "enabled");
CREATE INDEX IF NOT EXISTS "GuildBoostRewardRule_roleId_idx" ON "GuildBoostRewardRule"("roleId");
CREATE UNIQUE INDEX IF NOT EXISTS "GuildBoostRewardRule_guildId_type_roleId_thresholdDays_key" ON "GuildBoostRewardRule"("guildId", "type", "roleId", "thresholdDays");

CREATE TABLE IF NOT EXISTS "GuildBoostRoleGrant" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "preexisting" BOOLEAN NOT NULL DEFAULT false,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBoostRoleGrant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GuildBoostRoleGrant_guildId_userId_idx" ON "GuildBoostRoleGrant"("guildId", "userId");
CREATE INDEX IF NOT EXISTS "GuildBoostRoleGrant_guildId_roleId_status_idx" ON "GuildBoostRoleGrant"("guildId", "roleId", "status");
CREATE INDEX IF NOT EXISTS "GuildBoostRoleGrant_ruleId_idx" ON "GuildBoostRoleGrant"("ruleId");
CREATE UNIQUE INDEX IF NOT EXISTS "GuildBoostRoleGrant_guildId_userId_roleId_ruleId_key" ON "GuildBoostRoleGrant"("guildId", "userId", "roleId", "ruleId");

CREATE TABLE IF NOT EXISTS "GuildBoostMilestoneAward" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "streakKey" TEXT NOT NULL,
    "thresholdDays" INTEGER NOT NULL,
    "roleId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'granted',
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAttemptAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBoostMilestoneAward_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GuildBoostMilestoneAward_guildId_userId_idx" ON "GuildBoostMilestoneAward"("guildId", "userId");
CREATE INDEX IF NOT EXISTS "GuildBoostMilestoneAward_guildId_status_idx" ON "GuildBoostMilestoneAward"("guildId", "status");
CREATE INDEX IF NOT EXISTS "GuildBoostMilestoneAward_ruleId_idx" ON "GuildBoostMilestoneAward"("ruleId");
CREATE UNIQUE INDEX IF NOT EXISTS "GuildBoostMilestoneAward_guildId_userId_ruleId_streakKey_key" ON "GuildBoostMilestoneAward"("guildId", "userId", "ruleId", "streakKey");

CREATE TABLE IF NOT EXISTS "GuildBoostEventLog" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'raw',
    "channelId" TEXT,
    "messageId" TEXT,
    "data" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildBoostEventLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GuildBoostEventLog_guildId_userId_createdAt_idx" ON "GuildBoostEventLog"("guildId", "userId", "createdAt");
CREATE INDEX IF NOT EXISTS "GuildBoostEventLog_eventType_createdAt_idx" ON "GuildBoostEventLog"("eventType", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "GuildBoostEventLog_guildId_eventKey_key" ON "GuildBoostEventLog"("guildId", "eventKey");

DO $$
BEGIN
    ALTER TABLE "GuildBoostRoleGrant"
        ADD CONSTRAINT "GuildBoostRoleGrant_ruleId_fkey"
        FOREIGN KEY ("ruleId") REFERENCES "GuildBoostRewardRule"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "GuildBoostMilestoneAward"
        ADD CONSTRAINT "GuildBoostMilestoneAward_ruleId_fkey"
        FOREIGN KEY ("ruleId") REFERENCES "GuildBoostRewardRule"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
