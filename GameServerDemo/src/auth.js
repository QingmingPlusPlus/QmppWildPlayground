import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http-error.js';

const derivePassword = promisify(scrypt);
const passwordBytes = 64;
const missingAccountSalt = randomBytes(16).toString('hex');
const missingAccountHash = randomBytes(passwordBytes);
const sessionDuration = 7 * 24 * 60 * 60 * 1_000;

function credentials(body) {
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = body?.password;
  if (!/^[a-z0-9_]{3,32}$/i.test(username)) {
    throw new HttpError(400, 'invalid_username', 'Username must contain 3–32 letters, digits or underscores.');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'invalid_password', 'Password must contain 8–128 characters.');
  }
  return { username, password };
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createAuth(db) {
  const insertUser = db.prepare(`
    INSERT INTO users (username, password_salt, password_hash) VALUES (?, ?, ?)
    ON CONFLICT(username) DO NOTHING RETURNING id, username
  `);
  const findUser = db.prepare('SELECT * FROM users WHERE username = ?');
  const insertSession = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const deleteExpiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const findSession = db.prepare(`
    SELECT users.id, users.username, sessions.expires_at
    FROM sessions JOIN users ON sessions.user_id = users.id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `);

  async function register(body) {
    const { username, password } = credentials(body);
    const salt = randomBytes(16).toString('hex');
    const hash = await derivePassword(password, salt, passwordBytes);
    const user = insertUser.get(username, salt, hash.toString('hex'));
    if (!user) {
      throw new HttpError(409, 'username_taken', 'Username is already in use.');
    }
    return user;
  }

  async function login(body) {
    const { username, password } = credentials(body);
    const user = findUser.get(username);
    const expected = user ? Buffer.from(user.password_hash, 'hex') : missingAccountHash;
    const actual = await derivePassword(password, user?.password_salt ?? missingAccountSalt, passwordBytes);
    const matches = timingSafeEqual(actual, expected);
    if (!user || !matches) {
      throw new HttpError(401, 'invalid_credentials', 'Invalid username or password.');
    }

    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const expiresAt = now + sessionDuration;
    deleteExpiredSessions.run(now);
    insertSession.run(hashToken(token), user.id, expiresAt);
    return { user: { id: user.id, username: user.username }, token, expiresAt };
  }

  function requireSession(req, res, next) {
    const [, token] = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '') ?? [];
    const tokenHash = token && hashToken(token);
    const session = tokenHash && findSession.get(tokenHash, Date.now());
    if (!session) {
      throw new HttpError(401, 'unauthorized', 'A valid login token is required.');
    }
    req.session = {
      user: { id: session.id, username: session.username },
      tokenHash,
    };
    next();
  }

  return {
    register,
    login,
    requireSession,
    logout: (tokenHash) => deleteSession.run(tokenHash),
    isSessionValid: (tokenHash) => Boolean(findSession.get(tokenHash, Date.now())),
  };
}
