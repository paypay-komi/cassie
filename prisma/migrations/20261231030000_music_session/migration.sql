-- Saved music sessions so a restart can restore a non-empty queue.

CREATE TABLE "MusicSession" (
    "guildId" TEXT NOT NULL,
    "voiceChannelId" TEXT NOT NULL,
    "textChannelId" TEXT,
    "volume" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "speed" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "loop" TEXT NOT NULL DEFAULT 'off',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "current" JSONB,
    "upcoming" JSONB NOT NULL,
    "queueLimit" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicSession_pkey" PRIMARY KEY ("guildId")
);
