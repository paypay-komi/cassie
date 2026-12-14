-- Fun gap: rings, love trees, mail, critters, clubs, golems.

CREATE TABLE "FunCritterProfile" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "carrots" INTEGER NOT NULL DEFAULT 20,
    "potions" INTEGER NOT NULL DEFAULT 1,
    "fish" INTEGER NOT NULL DEFAULT 0,
    "activePetId" TEXT,
    "lastHatchAt" TIMESTAMP(3),
    "lastCareAt" TIMESTAMP(3),
    "lastTrainAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunCritterProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunPet" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,
    "nickname" TEXT,
    "level" INTEGER NOT NULL DEFAULT 1,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "stars" INTEGER NOT NULL DEFAULT 0,
    "hunger" INTEGER NOT NULL DEFAULT 70,
    "happiness" INTEGER NOT NULL DEFAULT 80,
    "health" INTEGER NOT NULL DEFAULT 100,
    "sick" BOOLEAN NOT NULL DEFAULT false,
    "sickness" TEXT,
    "busyUntil" TIMESTAMP(3),
    "busyKind" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunPet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunPetDex" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "timesSeen" INTEGER NOT NULL DEFAULT 1,
    "bestRarity" TEXT NOT NULL,

    CONSTRAINT "FunPetDex_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunLifePartner" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userA" TEXT NOT NULL,
    "userB" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "proposerId" TEXT NOT NULL,
    "ring" TEXT NOT NULL DEFAULT 'carrot ring',
    "bondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunLifePartner_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunLoveTree" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "drops" INTEGER NOT NULL DEFAULT 0,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "lastWatered" TIMESTAMP(3),
    "zone" TEXT NOT NULL DEFAULT 'seedling burrow',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunLoveTree_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunLetter" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunLetter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunBonk" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FunBonk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunSmashTally" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "smash" INTEGER NOT NULL DEFAULT 0,
    "pass" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FunSmashTally_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunSmashVote" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,

    CONSTRAINT "FunSmashVote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunClub" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "bank" INTEGER NOT NULL DEFAULT 0,
    "skills" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunClub_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunClubMember" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rank" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunClubMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunClubRequest" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunClubRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunClubItem" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FunClubItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunClubLog" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunClubLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunGolem" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cores" INTEGER NOT NULL DEFAULT 1,
    "level" INTEGER NOT NULL DEFAULT 1,
    "stored" INTEGER NOT NULL DEFAULT 0,
    "lastHarvestAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunGolem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunRaid" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hp" INTEGER NOT NULL,
    "maxHp" INTEGER NOT NULL,

    CONSTRAINT "FunRaid_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FunRaidHit" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "damage" INTEGER NOT NULL,

    CONSTRAINT "FunRaidHit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FunCritterProfile_guildId_userId_key" ON "FunCritterProfile"("guildId", "userId");
CREATE INDEX "FunCritterProfile_guildId_idx" ON "FunCritterProfile"("guildId");
CREATE INDEX "FunPet_guildId_ownerId_idx" ON "FunPet"("guildId", "ownerId");
CREATE UNIQUE INDEX "FunPetDex_guildId_ownerId_species_key" ON "FunPetDex"("guildId", "ownerId", "species");
CREATE INDEX "FunLifePartner_guildId_userA_idx" ON "FunLifePartner"("guildId", "userA");
CREATE INDEX "FunLifePartner_guildId_userB_idx" ON "FunLifePartner"("guildId", "userB");
CREATE UNIQUE INDEX "FunLoveTree_guildId_userId_key" ON "FunLoveTree"("guildId", "userId");
CREATE INDEX "FunLetter_guildId_toId_idx" ON "FunLetter"("guildId", "toId");
CREATE UNIQUE INDEX "FunBonk_guildId_userId_key" ON "FunBonk"("guildId", "userId");
CREATE UNIQUE INDEX "FunSmashTally_guildId_userId_key" ON "FunSmashTally"("guildId", "userId");
CREATE UNIQUE INDEX "FunSmashVote_guildId_targetId_voterId_key" ON "FunSmashVote"("guildId", "targetId", "voterId");
CREATE UNIQUE INDEX "FunClub_guildId_nameKey_key" ON "FunClub"("guildId", "nameKey");
CREATE INDEX "FunClub_guildId_idx" ON "FunClub"("guildId");
CREATE UNIQUE INDEX "FunClubMember_clubId_userId_key" ON "FunClubMember"("clubId", "userId");
CREATE UNIQUE INDEX "FunClubMember_guildId_userId_key" ON "FunClubMember"("guildId", "userId");
CREATE INDEX "FunClubMember_clubId_idx" ON "FunClubMember"("clubId");
CREATE UNIQUE INDEX "FunClubRequest_clubId_userId_key" ON "FunClubRequest"("clubId", "userId");
CREATE UNIQUE INDEX "FunClubItem_clubId_name_key" ON "FunClubItem"("clubId", "name");
CREATE INDEX "FunClubLog_clubId_createdAt_idx" ON "FunClubLog"("clubId", "createdAt");
CREATE UNIQUE INDEX "FunGolem_guildId_userId_kind_key" ON "FunGolem"("guildId", "userId", "kind");
CREATE UNIQUE INDEX "FunRaid_guildId_dayKey_key" ON "FunRaid"("guildId", "dayKey");
CREATE UNIQUE INDEX "FunRaidHit_guildId_dayKey_userId_key" ON "FunRaidHit"("guildId", "dayKey", "userId");
