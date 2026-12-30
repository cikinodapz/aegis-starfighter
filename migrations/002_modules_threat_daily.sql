-- Run once on databases created before Phases 4 and 5 (schema.sql already has all of this for new ones):
-- npx wrangler d1 execute aegis-starfigter-db --remote --file=migrations/002_modules_threat_daily.sql
ALTER TABLE events ADD COLUMN modules TEXT DEFAULT '';
ALTER TABLE events ADD COLUMN threat INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS daily_runs (
  day TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  wave INTEGER DEFAULT 1,
  kills INTEGER DEFAULT 0,
  country TEXT DEFAULT 'XX',
  device TEXT DEFAULT 'Desktop',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (day, visitor_id)
);
CREATE INDEX IF NOT EXISTS idx_daily_score ON daily_runs(day, score);
