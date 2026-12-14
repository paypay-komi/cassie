-- Global burrow economy. Applies after 20261213120000_local_community_features.

CREATE TABLE "EconGlobalUser" (
    "userId" TEXT NOT NULL,
    "wallet" INTEGER NOT NULL DEFAULT 0,
    "bank" INTEGER NOT NULL DEFAULT 0,
    "bankBonus" INTEGER NOT NULL DEFAULT 0,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "fluff" INTEGER NOT NULL DEFAULT 0,
    "pet" TEXT,
    "cosmetic" TEXT,
    "profession" TEXT,
    "professionXp" JSONB NOT NULL,
    "bag" JSONB NOT NULL,
    "tools" JSONB NOT NULL,
    "vault" JSONB NOT NULL,
    "buffs" JSONB NOT NULL,
    "cooldowns" JSONB NOT NULL,
    "quests" JSONB NOT NULL,
    "weeklyClaimed" TEXT NOT NULL DEFAULT '',
    "notifications" BOOLEAN NOT NULL DEFAULT true,
    "deaths" INTEGER NOT NULL DEFAULT 0,
    "lastDeathLoss" INTEGER NOT NULL DEFAULT 0,
    "stallSlots" INTEGER NOT NULL DEFAULT 3,
    "babelFloor" INTEGER NOT NULL DEFAULT 0,
    "seasonPoints" INTEGER NOT NULL DEFAULT 0,
    "personality" TEXT,
    "replyStyle" TEXT,
    "aiCredits" INTEGER NOT NULL DEFAULT 40,
    "aiUsed" INTEGER NOT NULL DEFAULT 0,
    "aiDay" TEXT NOT NULL DEFAULT '',
    "pendingShift" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EconGlobalUser_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "EconGuildConfig" (
    "guildId" TEXT NOT NULL,
    "levelChannelId" TEXT,
    "buffChannelId" TEXT,
    "buffRoleId" TEXT,
    "babelChannelId" TEXT,
    "shopPrefix" TEXT,
    "chatbotOn" BOOLEAN NOT NULL DEFAULT false,
    "chatbotPersona" TEXT NOT NULL DEFAULT '',
    "featuredJob" TEXT,
    "featuredDay" TEXT NOT NULL DEFAULT '',
    "storage" JSONB NOT NULL,
    "storageRoleIds" JSONB NOT NULL,
    "storageLog" JSONB NOT NULL,
    "shopBans" JSONB NOT NULL,
    "shopLog" JSONB NOT NULL,
    "personas" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EconGuildConfig_pkey" PRIMARY KEY ("guildId")
);

CREATE TABLE "EconMarketListing" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "EconMarketListing_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EconMarketListing_sellerId_idx" ON "EconMarketListing"("sellerId");
CREATE INDEX "EconMarketListing_itemId_idx" ON "EconMarketListing"("itemId");

CREATE TABLE "EconAuction" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "bid" INTEGER NOT NULL,
    "bidderId" TEXT,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EconAuction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EconAuction_endsAt_idx" ON "EconAuction"("endsAt");

CREATE TABLE "EconLottery" (
    "hourKey" TEXT NOT NULL,
    "pot" INTEGER NOT NULL DEFAULT 0,
    "tickets" JSONB NOT NULL,
    "winnerId" TEXT,
    "drawn" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EconLottery_pkey" PRIMARY KEY ("hourKey")
);

CREATE TABLE "EconPromoCode" (
    "code" TEXT NOT NULL,
    "carrots" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "EconPromoCode_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "EconCodeClaim" (
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EconCodeClaim_pkey" PRIMARY KEY ("code","userId")
);

CREATE TABLE "EconPrivateRoom" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "threadId" TEXT,
    "name" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EconPrivateRoom_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EconPrivateRoom_guildId_expiresAt_idx" ON "EconPrivateRoom"("guildId", "expiresAt");

CREATE TABLE "EconAiSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildId" TEXT,
    "channelId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "messages" JSONB NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EconAiSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EconAiSession_userId_idx" ON "EconAiSession"("userId");
