-- Run the burrow economy on each server's own currency.

ALTER TABLE "GuildEconomyUser" ADD COLUMN "bank" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EconMarketListing" ADD COLUMN "guildId" TEXT;
ALTER TABLE "EconAuction" ADD COLUMN "guildId" TEXT;
ALTER TABLE "EconPromoCode" ADD COLUMN "guildId" TEXT;
