-- AEGIS STARFIGHTER 3D — Cloudflare D1 Analytics & Global Leaderboard Schema

CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  country TEXT DEFAULT 'XX',
  device TEXT DEFAULT 'Desktop',
  referrer TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_visits_visitor ON visits(visitor_id);
CREATE INDEX IF NOT EXISTS idx_visits_created ON visits(created_at);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  ship_id TEXT DEFAULT '',
  sector_id INTEGER DEFAULT 0,
  weapon_level INTEGER DEFAULT 1,
  score INTEGER DEFAULT 0,
  kills INTEGER DEFAULT 0,
  rank TEXT DEFAULT '',
  country TEXT DEFAULT 'XX',
  device TEXT DEFAULT 'Desktop',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  duration INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);

CREATE TABLE IF NOT EXISTS leaderboard (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  callsign TEXT NOT NULL,
  ship_id TEXT NOT NULL,
  sector_id INTEGER NOT NULL,
  score INTEGER NOT NULL,
  kills INTEGER DEFAULT 0,
  weapon_level INTEGER DEFAULT 1,
  rank TEXT DEFAULT 'C',
  country TEXT DEFAULT 'XX',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_score ON leaderboard(score DESC);
