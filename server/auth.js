import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { one, run, now } from './db.js';
import { config } from './config.js';

const COOKIE = 'sid';

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
const sha = (s) => createHash('sha256').update(s).digest('hex');

// Readable temporary passwords / invite codes (no 0/O/1/l confusion).
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export function friendlyCode(len = 10) {
  const b = randomBytes(len);
  return Array.from(b, (x) => ALPHA[x % ALPHA.length]).join('');
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function createSession(res, req, userId) {
  const token = randomToken();
  const expires = now() + config.sessionDays * 864e5;
  run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    sha(token), userId, now(), expires, String(req.headers['user-agent'] || '').slice(0, 300));
  setCookie(res, req, token, expires);
}

function setCookie(res, req, token, expires) {
  const secure = req.secure ? '; Secure' : '';
  const exp = expires ? `; Expires=${new Date(expires).toUTCString()}` : '; Max-Age=0';
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure}${exp}`);
}

export function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
  setCookie(res, req, '', 0);
}

export function destroyAllSessions(userId) {
  run('DELETE FROM sessions WHERE user_id = ?', userId);
}

// Attaches req.user if a valid session cookie is present.
export function sessionMiddleware(req, _res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) {
    const row = one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                     WHERE s.token_hash = ? AND s.expires_at > ?`, sha(token), now());
    if (row) {
      req.user = row;
      if (!row.last_seen || now() - row.last_seen > 60_000) run('UPDATE users SET last_seen = ? WHERE id = ?', now(), row.id);
    }
  }
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'not_logged_in' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'not_logged_in' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'admin_only' });
  next();
}

// Simple in-memory rate limiter for login / invite redemption.
const buckets = new Map();
export function rateLimit(key, max = 10, windowMs = 10 * 60_000) {
  const t = now();
  const b = buckets.get(key) || { n: 0, reset: t + windowMs };
  if (t > b.reset) { b.n = 0; b.reset = t + windowMs; }
  b.n++;
  buckets.set(key, b);
  return b.n <= max;
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, displayName: u.display_name, role: u.role,
    emoji: u.emoji, color: u.color, birthday: u.birthday, lastSeen: u.last_seen,
  };
}

export function selfUser(u) {
  let prefs = {};
  try { prefs = JSON.parse(u.notif_prefs || '{}'); } catch {}
  return {
    ...publicUser(u), lang: u.lang, phone: u.phone, quietStart: u.quiet_start, quietEnd: u.quiet_end,
    notifPrefs: prefs, calToken: u.cal_token, mustChangePassword: !!u.must_change_password,
  };
}
