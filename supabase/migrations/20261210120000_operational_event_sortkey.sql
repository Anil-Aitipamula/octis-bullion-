-- Postgres workflow tables use quoted camelCase; MySQL ensure already adds sortKey.
ALTER TABLE operational_event
  ADD COLUMN IF NOT EXISTS "sortKey" BIGINT NOT NULL DEFAULT 0;
