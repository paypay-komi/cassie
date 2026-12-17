-- Privacy-first browser/device fingerprint associations (hashed digests only).

CREATE TABLE "DeviceAssociation" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceHash" TEXT NOT NULL,
    "browserHash" TEXT,
    "softHash" TEXT,
    "hashVersion" TEXT NOT NULL DEFAULT 'v1',
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceAssociation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeviceAssociation_guildId_userId_deviceHash_key" ON "DeviceAssociation"("guildId", "userId", "deviceHash");
CREATE INDEX "DeviceAssociation_guildId_deviceHash_idx" ON "DeviceAssociation"("guildId", "deviceHash");
CREATE INDEX "DeviceAssociation_guildId_browserHash_idx" ON "DeviceAssociation"("guildId", "browserHash");
CREATE INDEX "DeviceAssociation_guildId_softHash_idx" ON "DeviceAssociation"("guildId", "softHash");
CREATE INDEX "DeviceAssociation_guildId_userId_idx" ON "DeviceAssociation"("guildId", "userId");

CREATE TABLE "GlobalDeviceAssociation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "globalDeviceHash" TEXT NOT NULL,
    "hashVersion" TEXT NOT NULL DEFAULT 'v1',
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GlobalDeviceAssociation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GlobalDeviceAssociation_userId_globalDeviceHash_hashVersion_key" ON "GlobalDeviceAssociation"("userId", "globalDeviceHash", "hashVersion");
CREATE INDEX "GlobalDeviceAssociation_globalDeviceHash_hashVersion_idx" ON "GlobalDeviceAssociation"("globalDeviceHash", "hashVersion");
CREATE INDEX "GlobalDeviceAssociation_lastSeenAt_idx" ON "GlobalDeviceAssociation"("lastSeenAt");

ALTER TABLE "AltDetectionConfig" ADD COLUMN "deviceFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "browserFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "softFpEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "deviceFpWeight" INTEGER NOT NULL DEFAULT 75;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "browserFpWeight" INTEGER NOT NULL DEFAULT 45;
ALTER TABLE "AltDetectionConfig" ADD COLUMN "softFpWeight" INTEGER NOT NULL DEFAULT 25;
