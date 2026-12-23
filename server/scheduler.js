// Background jobs, run every minute: reminders, last-call, rescue pings, birthdays, cleanup.
import { all, one, run, now, getMeta, setMeta } from './db.js';
import { notify, allUserIds } from './push.js';
import { m, fmtWhen } from './messages.js';
import { parseJSON, localDay, localHM } from './util.js';
import { getPlace } from './places.js';

const H = 3600_000;

function where(e) {
  return e.location_text || getPlace(e.place_id)?.name?.bg || '';
}
function setFlag(e, key) {
  const f = parseJSON(e.flags, {});
  f[key] = now();
  run('UPDATE events SET flags = ? WHERE id = ?', JSON.stringify(f), e.id);
}
const idsWith = (eventId, statuses) =>
  all(`SELECT user_id FROM rsvps WHERE event_id = ? AND status IN (${statuses.map(() => '?').join(',')})`, eventId, ...statuses).map((r) => r.user_id);
const nonResponders = (eventId) => {
  const answered = new Set(all('SELECT user_id FROM rsvps WHERE event_id = ?', eventId).map((r) => r.user_id));
  return allUserIds().filter((id) => !answered.has(id));
};

async function tick() {
  const t = now();
  const upcoming = all("SELECT * FROM events WHERE starts_at IS NOT NULL AND starts_at > ? AND starts_at < ? AND status != 'cancelled'", t, t + 25 * H);
  for (const e of upcoming) {
    const f = parseJSON(e.flags, {});
    const left = e.starts_at - t;
    const url = `/#/event/${e.id}`;
    const body = (u) => `${fmtWhen(u, e.starts_at)}${where(e) ? ' · ' + where(e) : ''}`;
    if (!f.r24 && left <= 24 * H && left > 3 * H && e.starts_at - e.created_at > 26 * H) {
      setFlag(e, 'r24');
      await notify(idsWith(e.id, ['going', 'maybe']), 'reminders', (u) => ({ title: m(u, 'reminder24', { title: e.title }), body: body(u), url, tag: `event-${e.id}` }));
    }
    if (!f.r2 && left <= 2 * H && e.starts_at - e.created_at > 3 * H) {
      setFlag(one('SELECT * FROM events WHERE id = ?', e.id), 'r2');
      await notify(idsWith(e.id, ['going']), 'reminders', (u) => ({ title: m(u, 'reminder2h', { title: e.title }), body: body(u), url, tag: `event-${e.id}` }), { urgent: true });
    }
    // Rescue: minimum not reached ~20h before -> ping people who haven't said no.
    if (!f.rescue && e.min_people && e.status === 'open' && left <= 20 * H && left > 3 * H) {
      const going = one("SELECT COALESCE(SUM(1+guests),0) AS n FROM rsvps WHERE event_id = ? AND status = 'going'", e.id).n;
      if (going < e.min_people) {
        setFlag(one('SELECT * FROM events WHERE id = ?', e.id), 'rescue');
        const targets = [...nonResponders(e.id), ...idsWith(e.id, ['maybe'])];
        await notify(targets, 'reminders', (u) => ({ title: m(u, 'rescue', { title: e.title, n: e.min_people - going }), body: m(u, 'rescueBody', { when: fmtWhen(u, e.starts_at) }), url, tag: `event-${e.id}` }));
      }
    }
  }
  // RSVP deadline: last call 3h before
  for (const e of all("SELECT * FROM events WHERE rsvp_deadline IS NOT NULL AND rsvp_deadline > ? AND rsvp_deadline < ? AND status != 'cancelled'", t, t + 3 * H)) {
    const f = parseJSON(e.flags, {});
    if (f.deadline) continue;
    setFlag(e, 'deadline');
    await notify(nonResponders(e.id), 'reminders', (u) => ({ title: m(u, 'deadline', { title: e.title }), body: m(u, 'deadlineBody', { when: fmtWhen(u, e.rsvp_deadline) }), url: `/#/event/${e.id}`, tag: `event-${e.id}` }));
  }
  // Polls with a closing time
  run('UPDATE polls SET closed = 1 WHERE closed = 0 AND closes_at IS NOT NULL AND closes_at < ?', t);

  // Birthdays at 09:00 Plovdiv time
  const today = localDay(t);
  if (localHM(t) >= '09:00' && getMeta('bday-day') !== today) {
    setMeta('bday-day', today);
    const mmdd = today.slice(5);
    for (const b of all('SELECT * FROM users WHERE birthday = ?', mmdd)) {
      await notify(allUserIds(), 'birthdays', (u) => ({ title: m(u, 'birthday', { name: b.display_name }), body: m(u, 'birthdayBody'), url: '/#/crew' }), { exclude: [b.id] });
    }
  }
  // Housekeeping (cheap, so just do it every tick)
  run('DELETE FROM sessions WHERE expires_at < ?', t);
  run('DELETE FROM notifications WHERE created_at < ?', t - 60 * 864e5);
}

export function startScheduler() {
  let running = false;
  const go = async () => {
    if (running) return;
    running = true;
    try { await tick(); } catch (e) { console.error('[scheduler]', e); } finally { running = false; }
  };
  setTimeout(go, 5_000);
  return setInterval(go, 60_000);
}
