-- Serverops gap features. Applies after 20261213120000_local_community_features.

-- CreateTable
CREATE TABLE "ServeropsConfig" (
    "guildId" TEXT NOT NULL,
    "automod" JSONB,
    "logging" JSONB,
    "welcome" JSONB,
    "goodbye" JSONB,
    "community" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServeropsConfig_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "ServeropsOffender" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "filter" TEXT NOT NULL,
    "strikes" INTEGER NOT NULL DEFAULT 0,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsOffender_pkey" PRIMARY KEY ("guildId","userId","filter")
);

-- CreateTable
CREATE TABLE "ServeropsAlert" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "pingRoleId" TEXT,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "showViewers" BOOLEAN NOT NULL DEFAULT false,
    "lastId" TEXT,
    "everyMin" INTEGER NOT NULL DEFAULT 30,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsCounter" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "roleId" TEXT,
    "goal" INTEGER,
    "milestones" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "template" TEXT NOT NULL DEFAULT '{count}',
    "count" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServeropsCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsScript" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "requirements" JSONB,
    "effects" JSONB,
    "cooldownSec" INTEGER NOT NULL DEFAULT 0,
    "nsfw" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServeropsScript_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsScriptUse" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsScriptUse_pkey" PRIMARY KEY ("guildId","userId","name")
);

-- CreateTable
CREATE TABLE "ServeropsFunction" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "buttonKey" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServeropsFunction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsMemory" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ServeropsMemory_pkey" PRIMARY KEY ("guildId","userId","key")
);

-- CreateTable
CREATE TABLE "ServeropsAutoReact" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "ServeropsAutoReact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsSchedule" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelIds" TEXT[],
    "content" TEXT NOT NULL,
    "intervalMin" INTEGER,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hour" INTEGER,
    "minute" INTEGER,
    "nextRun" TIMESTAMP(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServeropsSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsReply" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "embedJson" JSONB,
    "buttons" JSONB,
    "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "denyRoleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServeropsReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsTagRole" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'toggle',
    "gateRoleId" TEXT,

    CONSTRAINT "ServeropsTagRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsReminderPreset" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "readyCommand" TEXT,
    "delaySec" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsReminderPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsSuggestion" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "response" TEXT NOT NULL DEFAULT '',
    "reviewMessageId" TEXT,
    "publicMessageId" TEXT,
    "threadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsConfession" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "response" TEXT NOT NULL DEFAULT '',
    "pingRoleId" TEXT,
    "threadId" TEXT,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsConfession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsConfessionBlock" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,

    CONSTRAINT "ServeropsConfessionBlock_pkey" PRIMARY KEY ("guildId","userId","blockedId")
);

-- CreateTable
CREATE TABLE "ServeropsGiveaway" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "hostId" TEXT NOT NULL,
    "prize" TEXT NOT NULL,
    "winnerCount" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "ended" BOOLEAN NOT NULL DEFAULT false,
    "winnerIds" TEXT NOT NULL DEFAULT '',
    "bonusRoles" JSONB,
    "prizeKind" TEXT NOT NULL DEFAULT 'text',
    "prizeAmount" INTEGER,
    "itemName" TEXT,
    "global" BOOLEAN NOT NULL DEFAULT false,
    "publicSlug" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsGiveaway_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServeropsGiveawayEntry" (
    "giveawayId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,

    CONSTRAINT "ServeropsGiveawayEntry_pkey" PRIMARY KEY ("giveawayId","userId")
);

-- CreateTable
CREATE TABLE "ServeropsTriviaScore" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ServeropsTriviaScore_pkey" PRIMARY KEY ("guildId","userId","category")
);

-- CreateTable
CREATE TABLE "ServeropsAchievement" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServeropsAchievement_pkey" PRIMARY KEY ("guildId","userId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsAlert_guildId_kind_target_key" ON "ServeropsAlert"("guildId", "kind", "target");

-- CreateIndex
CREATE INDEX "ServeropsAlert_enabled_idx" ON "ServeropsAlert"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsCounter_guildId_channelId_key" ON "ServeropsCounter"("guildId", "channelId");

-- CreateIndex
CREATE INDEX "ServeropsCounter_guildId_idx" ON "ServeropsCounter"("guildId");

-- CreateIndex
CREATE INDEX "ServeropsScript_guildId_idx" ON "ServeropsScript"("guildId");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsScript_guildId_name_key" ON "ServeropsScript"("guildId", "name");

-- CreateIndex
CREATE INDEX "ServeropsFunction_guildId_buttonKey_idx" ON "ServeropsFunction"("guildId", "buttonKey");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsFunction_guildId_name_key" ON "ServeropsFunction"("guildId", "name");

-- CreateIndex
CREATE INDEX "ServeropsAutoReact_guildId_idx" ON "ServeropsAutoReact"("guildId");

-- CreateIndex
CREATE INDEX "ServeropsSchedule_enabled_nextRun_idx" ON "ServeropsSchedule"("enabled", "nextRun");

-- CreateIndex
CREATE INDEX "ServeropsSchedule_guildId_idx" ON "ServeropsSchedule"("guildId");

-- CreateIndex
CREATE INDEX "ServeropsReply_guildId_idx" ON "ServeropsReply"("guildId");

-- CreateIndex
CREATE INDEX "ServeropsTagRole_guildId_idx" ON "ServeropsTagRole"("guildId");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsTagRole_guildId_name_key" ON "ServeropsTagRole"("guildId", "name");

-- CreateIndex
CREATE INDEX "ServeropsReminderPreset_guildId_userId_idx" ON "ServeropsReminderPreset"("guildId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsReminderPreset_guildId_userId_name_key" ON "ServeropsReminderPreset"("guildId", "userId", "name");

-- CreateIndex
CREATE INDEX "ServeropsSuggestion_guildId_status_idx" ON "ServeropsSuggestion"("guildId", "status");

-- CreateIndex
CREATE INDEX "ServeropsConfession_guildId_status_idx" ON "ServeropsConfession"("guildId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ServeropsGiveaway_publicSlug_key" ON "ServeropsGiveaway"("publicSlug");

-- CreateIndex
CREATE INDEX "ServeropsGiveaway_ended_endsAt_idx" ON "ServeropsGiveaway"("ended", "endsAt");

-- CreateIndex
CREATE INDEX "ServeropsGiveaway_guildId_idx" ON "ServeropsGiveaway"("guildId");

-- AddForeignKey
ALTER TABLE "ServeropsGiveawayEntry" ADD CONSTRAINT "ServeropsGiveawayEntry_giveawayId_fkey" FOREIGN KEY ("giveawayId") REFERENCES "ServeropsGiveaway"("id") ON DELETE CASCADE ON UPDATE CASCADE;
