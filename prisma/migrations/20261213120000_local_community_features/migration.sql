-- Local community features. No external services.

ALTER TABLE "GuildWelcomeConfig" ADD COLUMN "dmEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GuildWelcomeConfig" ADD COLUMN "dmMessage" TEXT;
ALTER TABLE "GuildWelcomeConfig" ADD COLUMN "reactEmoji" TEXT;

CREATE TABLE "RankCardPreference" (
    "userId" TEXT NOT NULL,
    "accent" INTEGER NOT NULL DEFAULT 15902659,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RankCardPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "ShopItem" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price" INTEGER NOT NULL,
    "sellPrice" INTEGER,
    "roleId" TEXT,
    "stock" INTEGER,
    "maxOwn" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShopItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventoryStack" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "InventoryStack_pkey" PRIMARY KEY ("guildId","userId","itemId")
);

CREATE TABLE "MemberProfile" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "reputation" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberProfile_pkey" PRIMARY KEY ("guildId","userId")
);

CREATE TABLE "ReputationGift" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReputationGift_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Companion" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "hunger" INTEGER NOT NULL DEFAULT 80,
    "happiness" INTEGER NOT NULL DEFAULT 80,
    "tendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastFed" TIMESTAMP(3),
    "lastPlayed" TIMESTAMP(3),
    "adoptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Companion_pkey" PRIMARY KEY ("guildId","userId")
);

CREATE TABLE "Giveaway" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "hostId" TEXT NOT NULL,
    "prize" TEXT NOT NULL,
    "winnerCount" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "ended" BOOLEAN NOT NULL DEFAULT false,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "winnerIds" TEXT NOT NULL DEFAULT '',
    "requiredRoleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Giveaway_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GiveawayEntry" (
    "giveawayId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "GiveawayEntry_pkey" PRIMARY KEY ("giveawayId","userId")
);

CREATE TABLE "Poll" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "authorId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "endsAt" TIMESTAMP(3),
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "multi" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Poll_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PollChoice" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "PollChoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PollBallot" (
    "pollId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choiceId" TEXT NOT NULL,
    CONSTRAINT "PollBallot_pkey" PRIMARY KEY ("pollId","userId","choiceId")
);

CREATE TABLE "SuggestionConfig" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "SuggestionConfig_pkey" PRIMARY KEY ("guildId")
);

CREATE TABLE "Suggestion" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "messageId" TEXT,
    "channelId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Suggestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SuggestionVote" (
    "suggestionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    CONSTRAINT "SuggestionVote_pkey" PRIMARY KEY ("suggestionId","userId")
);

CREATE TABLE "ConfessionConfig" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT,
    "logChannelId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "ConfessionConfig_pkey" PRIMARY KEY ("guildId")
);

CREATE TABLE "Confession" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Confession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ButtonRolePanel" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Pick your roles',
    "mode" TEXT NOT NULL DEFAULT 'toggle',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ButtonRolePanel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ButtonRoleEntry" (
    "id" TEXT NOT NULL,
    "panelId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    CONSTRAINT "ButtonRoleEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StatCounter" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "roleId" TEXT,
    "template" TEXT NOT NULL,
    "goal" INTEGER,
    "step" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatCounter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AutoReply" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "matchMode" TEXT NOT NULL DEFAULT 'contains',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutoReply_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ActionBlock" (
    "userId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActionBlock_pkey" PRIMARY KEY ("userId","blockedId")
);

CREATE TABLE "WelcomeGreeting" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pending" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WelcomeGreeting_pkey" PRIMARY KEY ("guildId","userId")
);

CREATE UNIQUE INDEX "ShopItem_guildId_nameKey_key" ON "ShopItem"("guildId", "nameKey");
CREATE INDEX "ShopItem_guildId_idx" ON "ShopItem"("guildId");
CREATE INDEX "InventoryStack_guildId_userId_idx" ON "InventoryStack"("guildId", "userId");
CREATE INDEX "ReputationGift_guildId_fromId_toId_createdAt_idx" ON "ReputationGift"("guildId", "fromId", "toId", "createdAt");
CREATE UNIQUE INDEX "Giveaway_messageId_key" ON "Giveaway"("messageId");
CREATE INDEX "Giveaway_ended_endsAt_idx" ON "Giveaway"("ended", "endsAt");
CREATE INDEX "Giveaway_guildId_idx" ON "Giveaway"("guildId");
CREATE UNIQUE INDEX "Poll_messageId_key" ON "Poll"("messageId");
CREATE INDEX "Poll_closed_endsAt_idx" ON "Poll"("closed", "endsAt");
CREATE INDEX "Poll_guildId_idx" ON "Poll"("guildId");
CREATE UNIQUE INDEX "PollChoice_pollId_position_key" ON "PollChoice"("pollId", "position");
CREATE INDEX "PollChoice_pollId_idx" ON "PollChoice"("pollId");
CREATE INDEX "PollBallot_choiceId_idx" ON "PollBallot"("choiceId");
CREATE UNIQUE INDEX "Suggestion_guildId_number_key" ON "Suggestion"("guildId", "number");
CREATE INDEX "Suggestion_guildId_idx" ON "Suggestion"("guildId");
CREATE UNIQUE INDEX "Confession_guildId_number_key" ON "Confession"("guildId", "number");
CREATE INDEX "Confession_guildId_idx" ON "Confession"("guildId");
CREATE UNIQUE INDEX "ButtonRolePanel_messageId_key" ON "ButtonRolePanel"("messageId");
CREATE INDEX "ButtonRolePanel_guildId_idx" ON "ButtonRolePanel"("guildId");
CREATE UNIQUE INDEX "ButtonRoleEntry_panelId_roleId_key" ON "ButtonRoleEntry"("panelId", "roleId");
CREATE INDEX "ButtonRoleEntry_panelId_idx" ON "ButtonRoleEntry"("panelId");
CREATE UNIQUE INDEX "StatCounter_channelId_key" ON "StatCounter"("channelId");
CREATE INDEX "StatCounter_guildId_idx" ON "StatCounter"("guildId");
CREATE INDEX "AutoReply_guildId_idx" ON "AutoReply"("guildId");

ALTER TABLE "InventoryStack" ADD CONSTRAINT "InventoryStack_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GiveawayEntry" ADD CONSTRAINT "GiveawayEntry_giveawayId_fkey" FOREIGN KEY ("giveawayId") REFERENCES "Giveaway"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PollChoice" ADD CONSTRAINT "PollChoice_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PollBallot" ADD CONSTRAINT "PollBallot_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PollBallot" ADD CONSTRAINT "PollBallot_choiceId_fkey" FOREIGN KEY ("choiceId") REFERENCES "PollChoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SuggestionVote" ADD CONSTRAINT "SuggestionVote_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "Suggestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ButtonRoleEntry" ADD CONSTRAINT "ButtonRoleEntry_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "ButtonRolePanel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
