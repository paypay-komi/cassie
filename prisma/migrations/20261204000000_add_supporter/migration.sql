CREATE TABLE "Supporter" (
    "userId" TEXT NOT NULL,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "tier" TEXT NOT NULL DEFAULT 'supporter',
    "source" TEXT NOT NULL DEFAULT 'discord_sku',
    "lastSkuId" TEXT,
    "lastEntitlementId" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Supporter_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX "Supporter_hidden_totalCents_idx" ON "Supporter"("hidden", "totalCents");
