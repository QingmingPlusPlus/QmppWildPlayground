import "server-only";

import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { withDatabase } from "./db";

const sessionCookie = "card-game-session";
const sessionLifetime = 7 * 24 * 60 * 60;
const deriveKey = promisify<string, Uint8Array, number, Buffer>(scrypt);

type StoredUser = {
  id: number;
  password_salt: Uint8Array;
  password_hash: Uint8Array;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function signIn(username: string, password: string) {
  const user = withDatabase((database) =>
    database.prepare(`
      SELECT id, password_salt, password_hash
      FROM users
      WHERE username = ?
    `).get(username) as StoredUser | undefined,
  );

  const hash = await deriveKey(password, user?.password_salt ?? Buffer.alloc(16), 64);
  if (!user || !timingSafeEqual(hash, user.password_hash)) {
    return false;
  }

  const cookieStore = await cookies();
  const previousToken = cookieStore.get(sessionCookie)?.value;
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();

  withDatabase((database) => {
    database.exec("BEGIN IMMEDIATE");
    database.prepare("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?")
      .run(now, previousToken ? hashToken(previousToken) : null);
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .run(hashToken(token), user.id, now + sessionLifetime * 1000);
    database.exec("COMMIT");
  });

  cookieStore.set(sessionCookie, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: sessionLifetime,
  });
  return true;
}

export async function getCurrentUsername() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;

  const user = withDatabase((database) => database.prepare(`
    SELECT users.username
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), Date.now()));

  return typeof user?.username === "string" ? user.username : null;
}

export async function signOut() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;

  if (token) {
    withDatabase((database) => {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    });
  }

  cookieStore.delete(sessionCookie);
}
