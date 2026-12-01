ALTER TABLE "GuildSettings"
    ADD COLUMN IF NOT EXISTS "meowMode" TEXT NOT NULL DEFAULT 'user';

CREATE TABLE IF NOT EXISTS "UserMeowSettings" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserMeowSettings_pkey" PRIMARY KEY ("userId")
);
