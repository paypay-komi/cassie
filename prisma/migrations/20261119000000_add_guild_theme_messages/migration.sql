-- Add per-guild theme message overrides.
ALTER TABLE "GuildSettings" ADD COLUMN "themeMessages" JSONB;
