CREATE TABLE "Keepsake" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Keepsake_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Keepsake_userId_guildId_messageId_key" ON "Keepsake"("userId", "guildId", "messageId");
CREATE INDEX "Keepsake_userId_guildId_createdAt_idx" ON "Keepsake"("userId", "guildId", "createdAt");
