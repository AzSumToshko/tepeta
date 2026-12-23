// Auth, profile, push subscriptions, inbox, admin.
import { Router } from 'express';
import { one, all, run, now, tx } from './db.js';
import {
  hashPassword, verifyPassword, createSession, destroySession, destroyAllSessions, requireUser, requireAdmin,
  rateLimit, publicUser, selfUser, friendlyCode, randomToken,
} from './auth.js';
import { vapidPublicKey, notify, NOTIF_TYPES, allUserIds, broadcast, onlineUserIds } from './push.js';
import { m } from './messages.js';
import { loadBrand } from './config.js';
import { str, int, bad, forbidden, notFound, oneOf } from './util.js';

export const core = Router();

const COLORS = ['#ff5a5f', '#ffb400', '#00a699', '#7b61ff', '#ff7eb6', '#3ddc97', '#4cc9f0', '#f77f00', '#e63946', '#90be6d', '#c77dff', '#f9c74f'];
const EMOJIS = ['😎', '🦊', '🐼', '🐸', '🦄', '🐙', '🐯', '🐨', '🦁', '🐵', '🐧', '🦉', '🐢', '🐳', '🦖', '👽'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function validUsername(u) {
  const s = str(u, 32, { required: true, name: 'username' }).toLowerCase();
  if (!/^[a-z0-9._-]{2,32}$/.test(s)) throw bad('username_invalid');
  return s;
}
function validPassword(p) {
  const s = String(p ?? '');
  if (s.length < 6) throw bad('password_too_short');
  if (s.length > 200) throw bad('password_too_long');
  return s;
}

function createUser({ username, displayName, password, role = 'member', mustChange = false }) {
  if (one('SELECT id FROM users WHERE username = ?', username)) throw bad('username_taken');
  const r = run(`INSERT INTO users (username, display_name, password_hash, role, emoji, color, lang, cal_token, must_change_password, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'bg', ?, ?, ?)`,
  username, displayName, hashPassword(password), role, pick(EMOJIS), pick(COLORS), randomToken(18), mustChange ? 1 : 0, now());
  return Number(r.lastInsertRowid);
}

// ---- bootstrap / setup / login ------------------------------------------
core.get('/bootstrap', (req, res) => {
  res.json({
    brand: loadBrand(),
    vapidPublicKey,
    needsSetup: !one('SELECT id FROM users LIMIT 1'),
    user: req.user ? selfUser(req.user) : null,
    notifTypes: NOTIF_TYPES,
    serverTime: now(),
  });
});

core.post('/setup', (req, res) => {
  if (one('SELECT id FROM users LIMIT 1')) throw forbidden('already_set_up');
  const username = validUsername(req.body.username);
  const displayName = str(req.body.displayName, 40, { required: true, name: 'name' });
  const id = createUser({ username, displayName, password: validPassword(req.body.password), role: 'admin' });
  if (req.body.lang === 'en') run("UPDATE users SET lang = 'en' WHERE id = ?", id);
  createSession(res, req, id);
  res.json({ user: selfUser(one('SELECT * FROM users WHERE id = ?', id)) });
});

core.post('/login', (req, res) => {
  if (!rateLimit(`login:${req.ip}`, 15)) return res.status(429).json({ error: 'too_many_attempts' });
  const username = String(req.body.username || '').trim().toLowerCase();
  const u = one('SELECT * FROM users WHERE username = ?', username);
  if (!u || !verifyPassword(String(req.body.password || ''), u.password_hash)) {
    return res.status(401).json({ error: 'wrong_credentials' });
  }
  createSession(res, req, u.id);
  res.json({ user: selfUser(u) });
});

core.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

// ---- invites --------------------------------------------------------------
function validInvite(code) {
  const inv = one('SELECT * FROM invites WHERE code = ?', String(code || ''));
  if (!inv) return null;
  if (inv.expires_at && inv.expires_at < now()) return null;
  if (inv.uses >= inv.max_uses) return null;
  return inv;
}

core.get('/invites/:code', (req, res) => {
  const inv = validInvite(req.params.code);
  if (!inv) return res.status(404).json({ error: 'invite_invalid' });
  const by = one('SELECT * FROM users WHERE id = ?', inv.created_by);
  res.json({ valid: true, note: inv.note, invitedBy: publicUser(by), members: all('SELECT * FROM users').map(publicUser) });
});

core.post('/invites/:code/redeem', async (req, res) => {
  if (!rateLimit(`invite:${req.ip}`, 20)) return res.status(429).json({ error: 'too_many_attempts' });
  const username = validUsername(req.body.username);
  const displayName = str(req.body.displayName, 40, { required: true, name: 'name' });
  const password = validPassword(req.body.password);
  const id = tx(() => {
    const inv = validInvite(req.params.code);
    if (!inv) throw notFound('invite_invalid');
    const uid = createUser({ username, displayName, password });
    run('UPDATE invites SET uses = uses + 1 WHERE code = ?', inv.code);
    return uid;
  });
  if (req.body.lang === 'en' || req.body.lang === 'bg') run('UPDATE users SET lang = ? WHERE id = ?', req.body.lang, id);
  createSession(res, req, id);
  const u = one('SELECT * FROM users WHERE id = ?', id);
  res.json({ user: selfUser(u) });
  broadcast('users');
  notify(allUserIds(), 'updates', (r) => ({ title: m(r, 'welcome', { name: displayName }), body: m(r, 'welcomeBody'), url: '/#/crew' }), { exclude: [id] });
});

// ---- everything below needs a logged-in user ------------------------------
core.use(requireUser);

core.get('/users', (req, res) => {
  const online = onlineUserIds();
  res.json(all('SELECT * FROM users ORDER BY display_name COLLATE NOCASE').map((u) => ({ ...publicUser(u), online: online.includes(u.id) })));
});

core.patch('/me', (req, res) => {
  const b = req.body || {};
  const u = req.user;
  const fields = {
    display_name: b.displayName !== undefined ? str(b.displayName, 40, { required: true, name: 'name' }) : u.display_name,
    emoji: b.emoji !== undefined ? str(b.emoji, 16, { required: true, name: 'emoji' }) : u.emoji,
    color: b.color !== undefined ? (/^#[0-9a-f]{6}$/i.test(b.color) ? b.color : u.color) : u.color,
    lang: b.lang !== undefined ? oneOf(b.lang, ['bg', 'en'], 'lang') : u.lang,
    birthday: b.birthday !== undefined ? (b.birthday ? (/^\d{2}-\d{2}$/.test(b.birthday) ? b.birthday : (() => { throw bad('birthday_invalid'); })()) : null) : u.birthday,
    phone: b.phone !== undefined ? (str(b.phone, 30) || null) : u.phone,
    quiet_start: b.quietStart !== undefined ? (/^\d{2}:\d{2}$/.test(b.quietStart || '') ? b.quietStart : null) : u.quiet_start,
    quiet_end: b.quietEnd !== undefined ? (/^\d{2}:\d{2}$/.test(b.quietEnd || '') ? b.quietEnd : null) : u.quiet_end,
    notif_prefs: b.notifPrefs !== undefined
      ? JSON.stringify(Object.fromEntries(NOTIF_TYPES.map((k) => [k, b.notifPrefs[k] !== false])))
      : u.notif_prefs,
  };
  run(`UPDATE users SET display_name=?, emoji=?, color=?, lang=?, birthday=?, phone=?, quiet_start=?, quiet_end=?, notif_prefs=? WHERE id=?`,
    fields.display_name, fields.emoji, fields.color, fields.lang, fields.birthday, fields.phone, fields.quiet_start, fields.quiet_end, fields.notif_prefs, u.id);
  broadcast('users');
  res.json({ user: selfUser(one('SELECT * FROM users WHERE id = ?', u.id)) });
});

core.post('/me/password', (req, res) => {
  const u = req.user;
  if (!u.must_change_password && !verifyPassword(String(req.body.current || ''), u.password_hash)) throw bad('wrong_password');
  run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(validPassword(req.body.next)), u.id);
  res.json({ ok: true });
});

core.post('/me/calendar-token', (req, res) => {
  const t = randomToken(18);
  run('UPDATE users SET cal_token = ? WHERE id = ?', t, req.user.id);
  res.json({ calToken: t });
});

// ---- push subscriptions -----------------------------------------------------
core.post('/push/subscribe', (req, res) => {
  const s = req.body?.subscription;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) throw bad('subscription_invalid');
  if (!/^https:\/\//.test(s.endpoint)) throw bad('subscription_invalid');
  run(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  req.user.id, str(s.endpoint, 1000), str(s.keys.p256dh, 200), str(s.keys.auth, 100), String(req.headers['user-agent'] || '').slice(0, 300), now());
  res.json({ ok: true });
});

core.post('/push/unsubscribe', (req, res) => {
  run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(req.body?.endpoint || ''), req.user.id);
  res.json({ ok: true });
});

core.post('/push/test', async (req, res) => {
  const devices = one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', req.user.id).n;
  await notify([req.user.id], 'test', (u) => ({ title: m(u, 'test'), body: m(u, 'testBody'), url: '/#/me' }), { urgent: true });
  res.json({ ok: true, devices });
});

// ---- inbox -------------------------------------------------------------------
core.get('/notifications', (req, res) => {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80', req.user.id);
  const unread = one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', req.user.id).n;
  res.json({ items: items.map((n) => ({ id: n.id, title: n.title, body: n.body, url: n.url, read: !!n.read, createdAt: n.created_at })), unread });
});
core.post('/notifications/read', (req, res) => {
  run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

// ---- admin -----------------------------------------------------------------
const admin = Router();
admin.use(requireAdmin);

admin.get('/users', (req, res) => {
  const rows = all(`SELECT u.*, (SELECT COUNT(*) FROM push_subscriptions p WHERE p.user_id = u.id) AS devices
                    FROM users u ORDER BY u.created_at`);
  res.json(rows.map((u) => ({ ...publicUser(u), devices: u.devices, createdAt: u.created_at, mustChangePassword: !!u.must_change_password })));
});

admin.post('/users', (req, res) => {
  const username = validUsername(req.body.username);
  const displayName = str(req.body.displayName, 40, { required: true, name: 'name' });
  const tempPassword = req.body.password ? validPassword(req.body.password) : friendlyCode(8);
  const id = createUser({ username, displayName, password: tempPassword, mustChange: !req.body.password });
  broadcast('users');
  res.json({ id, username, tempPassword });
});

admin.post('/users/:id/reset-password', (req, res) => {
  const id = int(req.params.id, { nullable: false });
  if (!one('SELECT id FROM users WHERE id = ?', id)) throw notFound();
  const tempPassword = friendlyCode(8);
  run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', hashPassword(tempPassword), id);
  destroyAllSessions(id);
  res.json({ tempPassword });
});

admin.patch('/users/:id', (req, res) => {
  const id = int(req.params.id, { nullable: false });
  const role = oneOf(req.body.role, ['admin', 'member'], 'role');
  if (id === req.user.id && role !== 'admin') throw bad('cannot_demote_self');
  run('UPDATE users SET role = ? WHERE id = ?', role, id);
  broadcast('users');
  res.json({ ok: true });
});

admin.delete('/users/:id', (req, res) => {
  const id = int(req.params.id, { nullable: false });
  if (id === req.user.id) throw bad('cannot_delete_self');
  run('DELETE FROM users WHERE id = ?', id);
  broadcast('users');
  res.json({ ok: true });
});

admin.get('/invites', (req, res) => {
  res.json(all('SELECT * FROM invites ORDER BY created_at DESC').map((i) => ({
    code: i.code, note: i.note, maxUses: i.max_uses, uses: i.uses, expiresAt: i.expires_at, createdAt: i.created_at,
    active: (!i.expires_at || i.expires_at > now()) && i.uses < i.max_uses,
  })));
});

admin.post('/invites', (req, res) => {
  const maxUses = int(req.body.maxUses ?? 1, { min: 1, max: 50, nullable: false, name: 'max_uses' });
  const days = int(req.body.days ?? 7, { min: 1, max: 90, nullable: false, name: 'days' });
  const code = friendlyCode(10);
  run('INSERT INTO invites (code, created_by, note, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    code, req.user.id, str(req.body.note, 80), maxUses, now() + days * 864e5, now());
  res.json({ code });
});

admin.delete('/invites/:code', (req, res) => {
  run('DELETE FROM invites WHERE code = ?', req.params.code);
  res.json({ ok: true });
});

admin.post('/broadcast', async (req, res) => {
  const title = str(req.body.title, 80, { required: true, name: 'title' });
  const body = str(req.body.body, 300);
  await notify(allUserIds(), 'updates', { title: `📣 ${title}`, body, url: '/#/inbox' }, { urgent: true });
  res.json({ ok: true });
});

core.use('/admin', admin);
