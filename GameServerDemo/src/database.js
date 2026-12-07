import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(filename) {
  if (filename !== ':memory:') {
    mkdirSync(dirname(filename), { recursive: true });
  }
  const db = new DatabaseSync(filename, { timeout: 5_000 });
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS lobby_queue (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      queued_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK (status IN ('deck_selection', 'started', 'closed')),
      first_player_id INTEGER REFERENCES users(id),
      closed_by_id INTEGER REFERENCES users(id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS match_players (
      match_id TEXT NOT NULL REFERENCES matches(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      submitted_cards TEXT,
      opening_cards TEXT,
      PRIMARY KEY (match_id, user_id)
    ) STRICT;

    CREATE UNIQUE INDEX IF NOT EXISTS one_active_match_per_user
      ON match_players (user_id) WHERE active = 1;
  `);
  return db;
}

export function transaction(db, update) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = update();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
