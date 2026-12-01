-- AI-assisted: multiple automod punishments with a separate message-delete toggle.
ALTER TABLE "AutomodConfig"
    ADD COLUMN IF NOT EXISTS "punishments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "deleteMessage" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "AutomodFilter"
    ADD COLUMN IF NOT EXISTS "punishments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "punishmentsOverride" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "deleteMessage" BOOLEAN;

-- Preserve the old single-action behavior. A legacy "delete" becomes the
-- independent delete toggle, while member actions move into the new array.
UPDATE "AutomodConfig"
SET
    "punishments" = CASE
        WHEN "punishment" IN ('warn', 'timeout', 'kick', 'ban')
            THEN ARRAY["punishment"]::TEXT[]
        ELSE ARRAY[]::TEXT[]
    END,
    "deleteMessage" = ("punishment" = 'delete');

UPDATE "AutomodFilter"
SET
    "punishmentsOverride" = ("punishment" IS NOT NULL),
    "punishments" = CASE
        WHEN "punishment" IN ('warn', 'timeout', 'kick', 'ban')
            THEN ARRAY["punishment"]::TEXT[]
        ELSE ARRAY[]::TEXT[]
    END,
    "deleteMessage" = CASE
        WHEN "type" = 'crosschannel' THEN true
        WHEN "punishment" = 'delete' THEN true
        WHEN "punishment" IS NOT NULL THEN false
        ELSE NULL
    END;
