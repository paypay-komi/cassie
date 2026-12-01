-- Per-channel and per-user hourly buckets so trends can be charted.
CREATE TABLE "GuildActivityChannelHourly" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "hour" INTEGER NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "voiceSeconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GuildActivityChannelHourly_pkey" PRIMARY KEY ("guildId","channelId","day","hour")
);

CREATE INDEX "GuildActivityChannelHourly_guildId_day_idx" ON "GuildActivityChannelHourly"("guildId","day");

CREATE TABLE "GuildActivityUserHourly" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "hour" INTEGER NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "voiceSeconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GuildActivityUserHourly_pkey" PRIMARY KEY ("guildId","userId","day","hour")
);

CREATE INDEX "GuildActivityUserHourly_guildId_day_idx" ON "GuildActivityUserHourly"("guildId","day");
