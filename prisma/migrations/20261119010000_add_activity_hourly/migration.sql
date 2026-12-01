-- Activity stats: durable voice session start and hourly message/voice buckets.
ALTER TABLE "GuildMemberActivity" ADD COLUMN "voiceJoinedAt" TIMESTAMP(3);

CREATE TABLE "GuildActivityHourly" (
    "guildId" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "hour" INTEGER NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "voiceSeconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GuildActivityHourly_pkey" PRIMARY KEY ("guildId","day","hour")
);
