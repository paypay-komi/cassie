-- Advanced verification signals: TLS/ASN/behavior hashes, session bind, evidence breakdown.

ALTER TABLE "DeviceAssociation" ADD COLUMN "behaviorHash" TEXT;
ALTER TABLE "DeviceAssociation" ADD COLUMN "tlsHash" TEXT;
ALTER TABLE "DeviceAssociation" ADD COLUMN "asnHash" TEXT;

CREATE INDEX "DeviceAssociation_guildId_behaviorHash_idx" ON "DeviceAssociation"("guildId", "behaviorHash");
CREATE INDEX "DeviceAssociation_guildId_tlsHash_idx" ON "DeviceAssociation"("guildId", "tlsHash");
CREATE INDEX "DeviceAssociation_guildId_asnHash_idx" ON "DeviceAssociation"("guildId", "asnHash");

CREATE TABLE "VerifyBind" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "cookieHash" TEXT,
    "tlsHash" TEXT,
    "uaHash" TEXT,
    "ipHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerifyBind_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VerifyBind_expiresAt_idx" ON "VerifyBind"("expiresAt");
CREATE INDEX "VerifyBind_guildId_userId_idx" ON "VerifyBind"("guildId", "userId");

ALTER TABLE "AltFlag" ADD COLUMN "matchType" TEXT;
ALTER TABLE "AltFlag" ADD COLUMN "evidenceBreakdown" JSONB;

ALTER TABLE "AltDetectionConfig" ADD COLUMN "tlsFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "asnFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "behaviorFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "householdEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "invitePathEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "accountAgeEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "tlsFpWeight" INTEGER NOT NULL DEFAULT 55;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "asnFpWeight" INTEGER NOT NULL DEFAULT 35;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "behaviorFpWeight" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "householdWeight" INTEGER NOT NULL DEFAULT 65;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "invitePathWeight" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "accountAgeBoost" INTEGER NOT NULL DEFAULT 8;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "accountAgeDaysMax" INTEGER NOT NULL DEFAULT 7;
