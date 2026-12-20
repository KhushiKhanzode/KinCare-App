// SQLite database (built into Node 22.13+, so no npm install is needed).
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), path = require('path');

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);

    -- one row per family
    CREATE TABLE IF NOT EXISTS circles(
      id TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1,
      tasks TEXT NOT NULL DEFAULT '[]', swaps TEXT NOT NULL DEFAULT '[]', log TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL);

    -- everybody who can log in: the admin (idx 0), family members (idx 1..), and the elder (idx -1).
    -- The phone number is the login. The same number may belong to several families.
    CREATE TABLE IF NOT EXISTS people(
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('admin','member','elder')),
      idx INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      rel TEXT, avail TEXT, prefs TEXT NOT NULL DEFAULT '[]',
      age INTEGER, gender TEXT, lang TEXT, mob TEXT, cond TEXT, allergy TEXT,
      invited INTEGER NOT NULL DEFAULT 0, joined INTEGER NOT NULL DEFAULT 0, last_login INTEGER,
      UNIQUE(circle_id, idx), UNIQUE(circle_id, phone));
    CREATE INDEX IF NOT EXISTS people_phone ON people(phone);

    CREATE TABLE IF NOT EXISTS doctors(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
      name TEXT, spec TEXT, clinic TEXT, phone TEXT, addr TEXT, appt TEXT);

    -- doctor appointments: one doctor can have many (date + session of the day)
    CREATE TABLE IF NOT EXISTS appointments(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
      doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
      elder INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL, session TEXT, time TEXT, purpose TEXT,
      status TEXT NOT NULL DEFAULT 'upcoming');
    CREATE INDEX IF NOT EXISTS appointments_circle ON appointments(circle_id, date);

    -- medical documents of the elders (the file itself is kept in the database as a BLOB, so one backup covers everything)
    CREATE TABLE IF NOT EXISTS documents(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
      elder INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, category TEXT, doc_date TEXT,
      filename TEXT, mime TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS documents_circle ON documents(circle_id, created_at);

    -- login codes (stored hashed) and send history (for rate limits)
    CREATE TABLE IF NOT EXISTS otps(phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS otp_sends(phone TEXT NOT NULL, ip TEXT, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS otp_sends_phone ON otp_sends(phone, at);

    -- one row per logged-in phone/browser; only a hash of the token is stored
    CREATE TABLE IF NOT EXISTS sessions(
      token_hash TEXT PRIMARY KEY,
      person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, expires INTEGER NOT NULL);

    -- one row per reminder already sent, so a reminder is never sent twice (even if a phone re-saves the task list)
    CREATE TABLE IF NOT EXISTS reminders(
      circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL, person_idx INTEGER NOT NULL, fire_key TEXT NOT NULL, sent_at INTEGER NOT NULL,
      PRIMARY KEY(circle_id, task_id, person_idx, fire_key));
  `);
  // family invite code (what the QR / link carries). Added later, so upgrade older databases in place.
  try { db.exec('ALTER TABLE circles ADD COLUMN join_code TEXT'); } catch (e) {}
  for (const c of db.prepare('SELECT id FROM circles WHERE join_code IS NULL').all())
    db.prepare('UPDATE circles SET join_code=? WHERE id=?').run(require('crypto').randomBytes(9).toString('base64url'), c.id);
  return db;
}
module.exports = { open };
