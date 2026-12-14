-- CreateTable
CREATE TABLE "UtilityLanguage" (
    "scope" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityLanguage_pkey" PRIMARY KEY ("scope","scopeId")
);

-- CreateTable
CREATE TABLE "UtilityMentionPrefix" (
    "guildId" TEXT NOT NULL,
    "mentionOn" BOOLEAN NOT NULL DEFAULT true,
    "nameOn" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityMentionPrefix_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "UtilityBotProfile" (
    "guildId" TEXT NOT NULL,
    "nick" TEXT,
    "bio" TEXT,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityBotProfile_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "UtilityAuditEntry" (
    "id" TEXT NOT NULL,
    "guildId" TEXT,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityAuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildId" TEXT,
    "kind" TEXT NOT NULL,
    "targetId" TEXT,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityPartner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "inviteUrl" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "addedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityVoiceGate" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "passwordHash" TEXT,
    "waitingChannelId" TEXT,
    "region" TEXT,
    "allowUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "denyUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityVoiceGate_pkey" PRIMARY KEY ("guildId","channelId")
);

-- CreateTable
CREATE TABLE "UtilityVoteKick" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "starterId" TEXT NOT NULL,
    "yesUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "noUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "needed" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityVoteKick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityPaidVoice" (
    "guildId" TEXT NOT NULL,
    "cost" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "categoryId" TEXT,

    CONSTRAINT "UtilityPaidVoice_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "UtilityWaitingRequest" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityWaitingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UtilityAuditEntry_guildId_createdAt_idx" ON "UtilityAuditEntry"("guildId", "createdAt");

-- CreateIndex
CREATE INDEX "UtilityFeedback_kind_createdAt_idx" ON "UtilityFeedback"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "UtilityVoiceGate_guildId_waitingChannelId_idx" ON "UtilityVoiceGate"("guildId", "waitingChannelId");

-- CreateIndex
CREATE INDEX "UtilityVoteKick_guildId_status_idx" ON "UtilityVoteKick"("guildId", "status");

-- CreateIndex
CREATE INDEX "UtilityWaitingRequest_guildId_channelId_status_idx" ON "UtilityWaitingRequest"("guildId", "channelId", "status");
