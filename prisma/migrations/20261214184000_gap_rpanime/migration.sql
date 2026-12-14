-- CreateTable
CREATE TABLE "RpanimeActionCount" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "given" INTEGER NOT NULL DEFAULT 0,
    "received" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RpanimeActionCount_pkey" PRIMARY KEY ("guildId","userId","action")
);

-- CreateTable
CREATE TABLE "RpanimeMediaEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "score" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RpanimeMediaEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RpanimeCrushVote" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RpanimeCrushVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RpanimeActionCount_guildId_action_idx" ON "RpanimeActionCount"("guildId", "action");

-- CreateIndex
CREATE INDEX "RpanimeMediaEntry_userId_kind_idx" ON "RpanimeMediaEntry"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "RpanimeMediaEntry_userId_kind_titleKey_key" ON "RpanimeMediaEntry"("userId", "kind", "titleKey");

-- CreateIndex
CREATE INDEX "RpanimeCrushVote_guildId_monthKey_kind_nameKey_idx" ON "RpanimeCrushVote"("guildId", "monthKey", "kind", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "RpanimeCrushVote_guildId_userId_monthKey_kind_key" ON "RpanimeCrushVote"("guildId", "userId", "monthKey", "kind");
