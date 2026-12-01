-- Idempotent global-evidence deduplication and partial unique index.
-- Prisma cannot express partial indexes in schema.prisma, so run this once
-- after deploying the AltDetection schema:
--   npx prisma db execute --file scripts/ensure-alt-evidence-index.sql --config prisma.config.ts
DELETE FROM "AltEvidence" a
USING "AltEvidence" b
WHERE a."guildId" IS NULL
  AND b."guildId" IS NULL
  AND a."pairKey" = b."pairKey"
  AND a."type" = b."type"
  AND a."id" > b."id";

CREATE UNIQUE INDEX IF NOT EXISTS "AltEvidence_global_unique"
  ON "AltEvidence" ("pairKey", "type")
  WHERE "guildId" IS NULL;