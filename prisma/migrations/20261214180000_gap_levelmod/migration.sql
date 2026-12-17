-- Levelmod gap features. Append-only tables; existing level and mod tables are untouched.

CREATE TABLE "LevelmodGuild" (
    "guildId" TEXT NOT NULL,
    "curve" TEXT NOT NULL DEFAULT 'legacy',
    "curveMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "linearStep" INTEGER NOT NULL DEFAULT 100,
    "flatXp" INTEGER NOT NULL DEFAULT 100,
    "expBase" INTEGER NOT NULL DEFAULT 80,
    "expGrowth" DOUBLE PRECISION NOT NULL DEFAULT 1.2,
    "maxLevel" INTEGER NOT NULL DEFAULT 0,
    "textMin" INTEGER NOT NULL DEFAULT 15,
    "textMax" INTEGER NOT NULL DEFAULT 25,
    "textCooldownSec" INTEGER NOT NULL DEFAULT 60,
    "textPerWord" BOOLEAN NOT NULL DEFAULT false,
    "textWordXp" INTEGER NOT NULL DEFAULT 1,
    "reactionXpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "reactionGivenMin" INTEGER NOT NULL DEFAULT 1,
    "reactionGivenMax" INTEGER NOT NULL DEFAULT 3,
    "reactionGivenCooldownSec" INTEGER NOT NULL DEFAULT 30,
    "reactionReceivedMin" INTEGER NOT NULL DEFAULT 1,
    "reactionReceivedMax" INTEGER NOT NULL DEFAULT 3,
    "reactionReceivedCooldownSec" INTEGER NOT NULL DEFAULT 30,
    "voiceMin" INTEGER NOT NULL DEFAULT 5,
    "voiceMax" INTEGER NOT NULL DEFAULT 5,
    "voiceCooldownSec" INTEGER NOT NULL DEFAULT 60,
    "voiceMinMembers" INTEGER NOT NULL DEFAULT 1,
    "voiceAntiAfk" BOOLEAN NOT NULL DEFAULT false,
    "voiceAfkScale" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "effortEnabled" BOOLEAN NOT NULL DEFAULT false,
    "effortPerChars" INTEGER NOT NULL DEFAULT 50,
    "effortImageBonus" INTEGER NOT NULL DEFAULT 5,
    "voteBoostEnabled" BOOLEAN NOT NULL DEFAULT false,
    "voteBoostMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    "voteBoostMinutes" INTEGER NOT NULL DEFAULT 60,
    "boosterMode" TEXT NOT NULL DEFAULT 'stack',
    "xpThreads" BOOLEAN NOT NULL DEFAULT true,
    "xpForums" BOOLEAN NOT NULL DEFAULT true,
    "xpTextInVoice" BOOLEAN NOT NULL DEFAULT true,
    "xpSlash" BOOLEAN NOT NULL DEFAULT true,
    "highlightChannelId" TEXT,
    "highlightWeekly" BOOLEAN NOT NULL DEFAULT false,
    "highlightMonthly" BOOLEAN NOT NULL DEFAULT false,
    "highlightWeeklyKey" TEXT NOT NULL DEFAULT '',
    "highlightMonthlyKey" TEXT NOT NULL DEFAULT '',
    "vanitySlug" TEXT,
    "lbPublic" BOOLEAN NOT NULL DEFAULT false,
    "firstPlaceRoleId" TEXT,
    "firstPlaceUserId" TEXT,
    "resetOnLeave" BOOLEAN NOT NULL DEFAULT false,
    "xpLockOwnerOnly" BOOLEAN NOT NULL DEFAULT false,
    "levelUpEmbed" BOOLEAN NOT NULL DEFAULT false,
    "levelUpEmbedColor" INTEGER NOT NULL DEFAULT 16033731,
    "levelUpImage" BOOLEAN NOT NULL DEFAULT false,
    "banDefaultSeconds" INTEGER NOT NULL DEFAULT 0,
    "banDeleteDays" INTEGER NOT NULL DEFAULT 0,
    "muteDefaultSeconds" INTEGER NOT NULL DEFAULT 600,
    "modLogStyle" TEXT NOT NULL DEFAULT 'embed',
    "modLogChannelId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LevelmodGuild_pkey" PRIMARY KEY ("guildId")
);

CREATE TABLE "LevelmodMember" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reactionXpGiven" BIGINT NOT NULL DEFAULT 0,
    "reactionXpReceived" BIGINT NOT NULL DEFAULT 0,
    "reactionXpTotal" BIGINT NOT NULL DEFAULT 0,
    "weeklyXp" BIGINT NOT NULL DEFAULT 0,
    "weeklyKey" TEXT NOT NULL DEFAULT '',
    "lastWeeklyXp" BIGINT NOT NULL DEFAULT 0,
    "lastWeeklyKey" TEXT NOT NULL DEFAULT '',
    "monthlyXp" BIGINT NOT NULL DEFAULT 0,
    "monthlyKey" TEXT NOT NULL DEFAULT '',
    "lastMonthlyXp" BIGINT NOT NULL DEFAULT 0,
    "lastMonthlyKey" TEXT NOT NULL DEFAULT '',
    "voteBoostUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LevelmodMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LevelmodCooldown" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LevelmodCooldown_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LevelmodCaseExtra" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "caseNumber" INTEGER NOT NULL,
    "proofUrl" TEXT,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LevelmodCaseExtra_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LevelmodStaffRole" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "LevelmodStaffRole_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LevelmodSavedMessage" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "channelId" TEXT,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LevelmodSavedMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LevelmodReactionMode" (
    "messageId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'toggle',

    CONSTRAINT "LevelmodReactionMode_pkey" PRIMARY KEY ("messageId")
);

CREATE TABLE "LevelmodTempBan" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unbanAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,

    CONSTRAINT "LevelmodTempBan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LevelmodGuild_vanitySlug_key" ON "LevelmodGuild"("vanitySlug");

CREATE INDEX "LevelmodMember_guildId_weeklyKey_idx" ON "LevelmodMember"("guildId", "weeklyKey");
CREATE INDEX "LevelmodMember_guildId_monthlyKey_idx" ON "LevelmodMember"("guildId", "monthlyKey");
CREATE INDEX "LevelmodMember_guildId_reactionXpTotal_idx" ON "LevelmodMember"("guildId", "reactionXpTotal");
CREATE UNIQUE INDEX "LevelmodMember_guildId_userId_key" ON "LevelmodMember"("guildId", "userId");

CREATE INDEX "LevelmodCooldown_guildId_idx" ON "LevelmodCooldown"("guildId");
CREATE UNIQUE INDEX "LevelmodCooldown_guildId_userId_source_key" ON "LevelmodCooldown"("guildId", "userId", "source");

CREATE INDEX "LevelmodCaseExtra_guildId_idx" ON "LevelmodCaseExtra"("guildId");
CREATE UNIQUE INDEX "LevelmodCaseExtra_guildId_caseNumber_key" ON "LevelmodCaseExtra"("guildId", "caseNumber");

CREATE INDEX "LevelmodStaffRole_guildId_kind_idx" ON "LevelmodStaffRole"("guildId", "kind");
CREATE UNIQUE INDEX "LevelmodStaffRole_guildId_roleId_kind_key" ON "LevelmodStaffRole"("guildId", "roleId", "kind");

CREATE INDEX "LevelmodSavedMessage_guildId_idx" ON "LevelmodSavedMessage"("guildId");
CREATE UNIQUE INDEX "LevelmodSavedMessage_guildId_name_key" ON "LevelmodSavedMessage"("guildId", "name");

CREATE INDEX "LevelmodReactionMode_guildId_idx" ON "LevelmodReactionMode"("guildId");

CREATE INDEX "LevelmodTempBan_unbanAt_idx" ON "LevelmodTempBan"("unbanAt");
CREATE UNIQUE INDEX "LevelmodTempBan_guildId_userId_key" ON "LevelmodTempBan"("guildId", "userId");
