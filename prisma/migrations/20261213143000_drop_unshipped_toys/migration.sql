-- Companion and stat counters were not shipped. Drop them so the
-- schema matches the commands that actually load.
DROP TABLE IF EXISTS "Companion";
DROP TABLE IF EXISTS "StatCounter";
