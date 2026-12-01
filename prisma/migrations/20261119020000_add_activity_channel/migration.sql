-- Activity stats: per-channel and per-user-per-channel counters, plus the
-- voice channel a member is currently sitting in.
ALTER TABLE "GuildMemberActivity" ADD COLUMN "voiceChannelId" TEXT;

CREATE TABLE "GuildActivityChannel" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "voiceSeconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GuildActivityChannel_pkey" PRIMARY KEY ("guildId","channelId")
);

CREATE TABLE "GuildActivityUserChannel" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "voiceSeconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GuildActivityUserChannel_pkey" PRIMARY KEY ("guildId","userId","channelId")
);

CREATE INDEX "GuildActivityUserChannel_guildId_channelId_idx" ON "GuildActivityUserChannel"("guildId","channelId");
CREATE INDEX "GuildActivityUserChannel_guildId_userId_idx" ON "GuildActivityUserChannel"("guildId","userId");
