// Web Push (VAPID) + in-app inbox + live updates (Server-Sent Events).
import * as webpush from 'web-push';
import { all, run, getMeta, setMeta, now } from './db.js';
import { config, loadBrand } from './config.js';

// ---- VAPID keys: generated once, persisted in the DB --------------------
let keys = JSON.parse(getMeta('vapid') || 'null');
if (!keys) {
  keys = webpush.generateVAPIDKeys();
  setMeta('vapid', JSON.stringify(keys));
  console.log('[push] generated new VAPID keys');
}
webpush.setVapidDetails(config.vapidSubject, keys.publicKey, keys.privateKey);
export const vapidPublicKey = keys.publicKey;

// ---- Live updates via SSE ----------------------------------------------
const clients = new Set(); // { res, userId }
export function sseHandler(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 5000\n\n');
  const client = { res, userId: req.user.id };
  clients.add(client);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => { clearInterval(ping); clients.delete(client); });
}
export function broadcast(type, data = {}, userIds = null) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) {
    if (!userIds || userIds.includes(c.userId)) {
      try { c.res.write(msg); } catch {}
    }
  }
}
export function onlineUserIds() { return [...new Set([...clients].map((c) => c.userId))]; }

// ---- Notifications -----------------------------------------------------
// Notification categories users can mute individually in their settings.
export const NOTIF_TYPES = ['newEvent', 'rsvp', 'comments', 'reminders', 'polls', 'spontaneous', 'money', 'birthdays', 'updates'];

function inQuietHours(user) {
  if (!user.quiet_start || !user.quiet_end) return false;
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const [s, e] = [user.quiet_start, user.quiet_end];
  return s <= e ? hm >= s && hm < e : hm >= s || hm < e; // handles 23:00-08:00
}

function prefsOf(user) {
  try { return JSON.parse(user.notif_prefs || '{}'); } catch { return {}; }
}

/**
 * Notify users. `build(user)` returns {title, body, url, tag?} localised for that user,
 * or a static object. Always stored in the in-app inbox; pushed if the user didn't mute
 * the type and isn't in quiet hours (urgent ones ignore quiet hours).
 */
export async function notify(userIds, type, build, { urgent = false, exclude = [] } = {}) {
  const ids = [...new Set(userIds)].filter((id) => id && !exclude.includes(id));
  if (!ids.length) return;
  const users = all(`SELECT * FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const brand = loadBrand();
  const jobs = [];
  for (const u of users) {
    const msg = typeof build === 'function' ? build(u) : build;
    if (!msg) continue;
    const url = msg.url || '/';
    run('INSERT INTO notifications (user_id, title, body, url, created_at) VALUES (?, ?, ?, ?, ?)',
      u.id, msg.title, msg.body || '', url, now());
    broadcast('inbox', {}, [u.id]);
    const prefs = prefsOf(u);
    if (prefs[type] === false) continue;
    if (!urgent && inQuietHours(u)) continue;
    const payload = JSON.stringify({
      title: msg.title, body: msg.body || '', url, tag: msg.tag || type,
      icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', app: brand.shortName,
      actions: msg.actions || [],
    });
    for (const sub of all('SELECT * FROM push_subscriptions WHERE user_id = ?', u.id)) {
      jobs.push(sendTo(sub, payload, urgent));
    }
  }
  await Promise.allSettled(jobs);
}

async function sendTo(sub, payload, urgent) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      { TTL: 60 * 60 * 12, urgency: urgent ? 'high' : 'normal', timeout: 10_000 },
    );
    run('UPDATE push_subscriptions SET last_ok = ? WHERE id = ?', now(), sub.id);
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) {
      run('DELETE FROM push_subscriptions WHERE id = ?', sub.id);
    } else {
      console.warn('[push] send failed', err.statusCode || '', err.message);
    }
  }
}

export function allUserIds() { return all('SELECT id FROM users').map((r) => r.id); }
