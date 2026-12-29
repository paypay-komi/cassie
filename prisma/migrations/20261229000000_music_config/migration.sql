-- Per-server music defaults.

CREATE TABLE "MusicConfig" (
    "guildId" TEXT NOT NULL,
    "defaultVolume" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "defaultLoop" TEXT NOT NULL DEFAULT 'off',
    "maxQueue" INTEGER NOT NULL DEFAULT 100,
    "idleLeaveSec" INTEGER NOT NULL DEFAULT 60,
    "emptyLeaveSec" INTEGER NOT NULL DEFAULT 30,
    "announceTracks" BOOLEAN NOT NULL DEFAULT true,
    "djRoleId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicConfig_pkey" PRIMARY KEY ("guildId")
);
