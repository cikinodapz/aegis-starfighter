-- Run once on databases created before 2026-12-30 (schema.sql already has this column for new ones):
-- npx wrangler d1 execute aegis-starfigter-db --remote --file=migrations/001_events_duration.sql
ALTER TABLE events ADD COLUMN duration INTEGER DEFAULT 0;
