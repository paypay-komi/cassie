ALTER TABLE "AutomodFilter"
    ADD COLUMN IF NOT EXISTS "window" INTEGER,
    ADD COLUMN IF NOT EXISTS "offenderRoleId" TEXT,
    ADD COLUMN IF NOT EXISTS "logAttachments" BOOLEAN NOT NULL DEFAULT true;

-- Enable the existing hardcoded cross-channel protection only for Cassie's server.
INSERT INTO "AutomodConfig" (
    "guildId",
    "enabled",
    "logChannelId",
    "punishment",
    "strikesEnabled",
    "maxStrikes",
    "strikeDecayHours",
    "createdAt",
    "updatedAt"
) VALUES (
    '1489809097401307340',
    true,
    '1523825653638496307',
    'delete',
    false,
    5,
    168,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("guildId") DO UPDATE SET
    "enabled" = true,
    "logChannelId" = '1523825653638496307',
    "updatedAt" = CURRENT_TIMESTAMP;

INSERT INTO "AutomodFilter" (
    "id",
    "configId",
    "type",
    "enabled",
    "threshold",
    "window",
    "punishment",
    "punishmentDuration",
    "offenderRoleId",
    "logAttachments",
    "createdAt",
    "updatedAt"
) VALUES (
    'crosschannel_1489809097401307340',
    '1489809097401307340',
    'crosschannel',
    true,
    3,
    4,
    'timeout',
    30,
    '1523497783523414066',
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("configId", "type") DO UPDATE SET
    "enabled" = true,
    "threshold" = 3,
    "window" = 4,
    "punishment" = 'timeout',
    "punishmentDuration" = 30,
    "offenderRoleId" = '1523497783523414066',
    "logAttachments" = true,
    "updatedAt" = CURRENT_TIMESTAMP;
