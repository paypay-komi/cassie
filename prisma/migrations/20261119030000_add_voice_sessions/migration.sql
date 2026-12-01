-- Voice session log for live tracking and per-channel history.
CREATE TABLE "GuildVoiceSession" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "seconds" INTEGER,
    CONSTRAINT "GuildVoiceSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GuildVoiceSession_guildId_channelId_idx" ON "GuildVoiceSession"("guildId","channelId");
CREATE INDEX "GuildVoiceSession_guildId_userId_idx" ON "GuildVoiceSession"("guildId","userId");
CREATE INDEX "GuildVoiceSession_guildId_endedAt_idx" ON "GuildVoiceSession"("guildId","endedAt");
