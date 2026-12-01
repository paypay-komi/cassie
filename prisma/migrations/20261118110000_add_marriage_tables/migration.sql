-- CreateTable
CREATE TABLE "GuildMarriageSettings" (
    "guildId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'global',
    "limit" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildMarriageSettings_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "Marriage" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "user1Id" TEXT NOT NULL,
    "user2Id" TEXT NOT NULL,
    "since" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Marriage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Marriage_scope_scopeId_user1Id_user2Id_key" ON "Marriage"("scope", "scopeId", "user1Id", "user2Id");

-- CreateIndex
CREATE INDEX "Marriage_scope_scopeId_user1Id_idx" ON "Marriage"("scope", "scopeId", "user1Id");

-- CreateIndex
CREATE INDEX "Marriage_scope_scopeId_user2Id_idx" ON "Marriage"("scope", "scopeId", "user2Id");
