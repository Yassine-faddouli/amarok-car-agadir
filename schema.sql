-- Amarok Car on Cloudflare D1
CREATE TABLE IF NOT EXISTS ver (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL);
INSERT OR IGNORE INTO ver VALUES (1, 1);
-- state (settings, fleet, blocked dates), admin, reset, manza, owner
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- one row per booking; active = 0 once finished or cancelled
CREATE TABLE IF NOT EXISTS bookings (ref TEXT PRIMARY KEY, created TEXT NOT NULL, active INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS bookings_active ON bookings (active);
CREATE INDEX IF NOT EXISTS bookings_created ON bookings (created);
-- the owner's car photos, in base64, cut in pieces under D1's size limit
CREATE TABLE IF NOT EXISTS files (p TEXT NOT NULL, n INTEGER NOT NULL, type TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (p, n));
-- limits per visitor
CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);
-- phone alerts: the phones (who = person of the team, empty for the owner), and what was already announced
CREATE TABLE IF NOT EXISTS push (ep TEXT PRIMARY KEY, p256 TEXT NOT NULL, auth TEXT NOT NULL, at INTEGER NOT NULL, who TEXT);
CREATE TABLE IF NOT EXISTS told (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
-- the team: people the owner added, each with a personal code (only a fingerprint is kept)
CREATE TABLE IF NOT EXISTS team (id TEXT PRIMARY KEY, name TEXT NOT NULL, h TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER);
