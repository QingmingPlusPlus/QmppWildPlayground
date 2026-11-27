import { randomBytes, scryptSync } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

let initialized = false;

function initializeDatabase(database: DatabaseSync) {
  database.exec(`
    BEGIN IMMEDIATE;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_salt BLOB NOT NULL,
      password_hash BLOB NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS battle_room (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state TEXT NOT NULL
    ) STRICT;
  `);

  const findUser = database.prepare("SELECT 1 FROM users WHERE username = ?");
  const insertUser = database.prepare(
    "INSERT INTO users (username, password_salt, password_hash) VALUES (?, ?, ?)",
  );

  for (const username of ["test1", "test2"]) {
    if (!findUser.get(username)) {
      const salt = randomBytes(16);
      const hash = scryptSync(username, salt, 64);
      insertUser.run(username, salt, hash);
    }
  }

  database.exec("COMMIT");
}

export function withDatabase<T>(query: (database: DatabaseSync) => T): T {
  const dataDirectory = join(process.cwd(), "data");
  mkdirSync(dataDirectory, { recursive: true });
  const database = new DatabaseSync(join(dataDirectory, "card-game.sqlite"));

  try {
    database.exec("PRAGMA busy_timeout = 5000");
    if (!initialized) {
      initializeDatabase(database);
      initialized = true;
    }
    return query(database);
  } finally {
    database.close();
  }
}
