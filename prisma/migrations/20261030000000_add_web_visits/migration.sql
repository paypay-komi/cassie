-- Add privacy-safe request analytics for the public site and dashboard.

CREATE TABLE IF NOT EXISTS "WebVisit" (
    "id" SERIAL NOT NULL,
    "ip" TEXT,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "route" TEXT,
    "guildId" TEXT,
    "statusCode" INTEGER,
    "durationMs" INTEGER,
    "userId" TEXT,
    "userAgent" TEXT,
    "browser" TEXT,
    "browserVersion" TEXT,
    "os" TEXT,
    "deviceType" TEXT,
    "language" TEXT,
    "referer" TEXT,
    "country" TEXT,
    "isBot" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebVisit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WebVisit_createdAt_idx" ON "WebVisit"("createdAt");
CREATE INDEX IF NOT EXISTS "WebVisit_ip_idx" ON "WebVisit"("ip");
CREATE INDEX IF NOT EXISTS "WebVisit_path_idx" ON "WebVisit"("path");
CREATE INDEX IF NOT EXISTS "WebVisit_route_idx" ON "WebVisit"("route");
CREATE INDEX IF NOT EXISTS "WebVisit_userId_idx" ON "WebVisit"("userId");
CREATE INDEX IF NOT EXISTS "WebVisit_statusCode_idx" ON "WebVisit"("statusCode");
