// Events: create/edit, RSVP + waitlist, date polls, chat, rides, bring-list, nudges, calendar.
import { Router } from 'express';
import { one, all, run, now, tx } from './db.js';
import { requireUser, publicUser } from './auth.js';
import { notify, broadcast, allUserIds } from './push.js';
import { m, fmtWhen } from './messages.js';
import { config } from './config.js';
import { str, int, num, bad, forbidden, notFound, oneOf, parseJSON } from './util.js';
import { getPlace } from './places.js';

export const events = Router();
events.use(requireUser);

const RSVP = ['going', 'maybe', 'no'];

function getEvent(id) {
  const e = one('SELECT * FROM events WHERE id = ?', int(id, { nullable: false }));
  if (!e) throw notFound('event_not_found');
  return e;
}
const canEdit = (e, u) => e.creator_id === u.id || u.role === 'admin';
const userById = (id) => one('SELECT * FROM users WHERE id = ?', id);

function headcount(eventId) {
  const r = one(`SELECT COALESCE(SUM(1 + guests), 0) AS n FROM rsvps WHERE event_id = ? AND status = 'going'`, eventId);
  return r.n;
}

function summary(e, me) {
  const rs = all('SELECT user_id, status, guests FROM rsvps WHERE event_id = ?', e.id);
  const counts = { going: 0, maybe: 0, no: 0, waitlist: 0, guests: 0 };
  for (const r of rs) { counts[r.status]++; if (r.status === 'going') counts.guests += r.guests; }
  const mine = rs.find((r) => r.user_id === me.id);
  return {
    id: e.id, kind: e.kind, title: e.title, emoji: e.emoji, category: e.category, placeId: e.place_id,
    locationText: e.location_text, lat: e.lat, lng: e.lng, startsAt: e.starts_at, endsAt: e.ends_at,
    rsvpDeadline: e.rsvp_deadline, minPeople: e.min_people, maxPeople: e.max_people, status: e.status,
    creator: publicUser(userById(e.creator_id)), createdAt: e.created_at, description: e.description, costNote: e.cost_note,
    counts, headcount: counts.going + counts.guests, myStatus: mine?.status ?? null,
    goingIds: rs.filter((r) => r.status === 'going').map((r) => r.user_id),
    dateOptionCount: one('SELECT COUNT(*) AS n FROM event_date_options WHERE event_id = ?', e.id).n,
    commentCount: one("SELECT COUNT(*) AS n FROM comments WHERE event_id = ? AND kind != 'system'", e.id).n,
  };
}

function detail(e, me) {
  const s = summary(e, me);
  const rsvps = all('SELECT * FROM rsvps WHERE event_id = ? ORDER BY updated_at', e.id).map((r) => ({
    userId: r.user_id, status: r.status, guests: r.guests, note: r.note, updatedAt: r.updated_at, flaked: !!r.flaked,
  }));
  const options = all('SELECT * FROM event_date_options WHERE event_id = ? ORDER BY starts_at', e.id).map((o) => ({
    id: o.id, startsAt: o.starts_at,
    votes: all('SELECT user_id, vote FROM date_votes WHERE option_id = ?', o.id).map((v) => ({ userId: v.user_id, vote: v.vote })),
  }));
  const comments = all('SELECT * FROM comments WHERE event_id = ? ORDER BY created_at DESC LIMIT 200', e.id).reverse().map((c) => ({
    id: c.id, userId: c.user_id, kind: c.kind, body: c.body, createdAt: c.created_at,
  }));
  const rides = all('SELECT * FROM rides WHERE event_id = ?', e.id).map((r) => ({
    id: r.id, driverId: r.driver_id, seats: r.seats, fromText: r.from_text, departNote: r.depart_note,
    passengers: all('SELECT user_id FROM ride_passengers WHERE ride_id = ?', r.id).map((p) => p.user_id),
  }));
  const bring = all('SELECT * FROM bring_items WHERE event_id = ? ORDER BY id', e.id).map((b) => ({
    id: b.id, label: b.label, createdBy: b.created_by, claimedBy: b.claimed_by,
  }));
  const expenses = all('SELECT * FROM expenses WHERE event_id = ? ORDER BY created_at', e.id).map((x) => ({
    id: x.id, payerId: x.payer_id, amountCents: x.amount_cents, description: x.description, createdAt: x.created_at,
    shares: all('SELECT user_id, share_cents FROM expense_shares WHERE expense_id = ?', x.id).map((sh) => ({ userId: sh.user_id, cents: sh.share_cents })),
  }));
  const flags = parseJSON(e.flags, {});
  return { ...s, rsvps, dateOptions: options, comments, rides, bring, expenses, lastNudge: flags.nudge || null, canEdit: canEdit(e, me) };
}

const touch = (id) => { run('UPDATE events SET updated_at = ? WHERE id = ?', now(), id); broadcast('event', { id }); };
const sysComment = (eventId, userId, body) =>
  run("INSERT INTO comments (event_id, user_id, kind, body, created_at) VALUES (?, ?, 'system', ?, ?)", eventId, userId, body, now());

function whereText(e) {
  const p = e.place_id ? getPlace(e.place_id) : null;
  const loc = e.location_text || p?.name?.bg || '';
  return loc;
}

// ---- list ------------------------------------------------------------------
events.get('/', (req, res) => {
  const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const cutoff = now() - 6 * 3600_000; // events stay "upcoming" for 6h after start
  const rows = scope === 'upcoming'
    ? all(`SELECT * FROM events WHERE (starts_at IS NULL OR starts_at >= ?) AND status != 'cancelled'
           OR (status = 'cancelled' AND starts_at >= ? AND updated_at > ?)
           ORDER BY starts_at IS NULL DESC, starts_at ASC`, cutoff, now(), now() - 2 * 864e5)
    : all('SELECT * FROM events WHERE starts_at < ? ORDER BY starts_at DESC LIMIT 100', cutoff);
  res.json(rows.map((e) => summary(e, req.user)));
});

events.get('/:id', (req, res) => res.json(detail(getEvent(req.params.id), req.user)));

// ---- create ------------------------------------------------------------------
function readEventBody(b, existing = {}) {
  const startsAt = b.startsAt !== undefined ? int(b.startsAt, { min: 0 }) : existing.starts_at ?? null;
  const endsAt = b.endsAt !== undefined ? int(b.endsAt, { min: 0 }) : existing.ends_at ?? null;
  if (startsAt && endsAt && endsAt < startsAt) throw bad('ends_before_start');
  const minPeople = b.minPeople !== undefined ? int(b.minPeople, { min: 1, max: 200, name: 'min_people' }) : existing.min_people ?? null;
  const maxPeople = b.maxPeople !== undefined ? int(b.maxPeople, { min: 1, max: 500, name: 'max_people' }) : existing.max_people ?? null;
  if (minPeople && maxPeople && maxPeople < minPeople) throw bad('max_below_min');
  const placeId = b.placeId !== undefined ? (b.placeId ? str(b.placeId, 80) : null) : existing.place_id ?? null;
  const place = placeId ? getPlace(placeId) : null;
  return {
    title: b.title !== undefined ? str(b.title, 100, { required: true, name: 'title' }) : existing.title,
    description: b.description !== undefined ? str(b.description, 3000) : existing.description ?? '',
    emoji: b.emoji !== undefined ? (str(b.emoji, 16) || '🎉') : existing.emoji ?? '🎉',
    category: b.category !== undefined ? (str(b.category, 40) || null) : existing.category ?? place?.category ?? null,
    place_id: placeId,
    location_text: b.locationText !== undefined ? str(b.locationText, 200) : existing.location_text ?? '',
    lat: b.lat !== undefined ? num(b.lat, { min: -90, max: 90 }) : existing.lat ?? place?.lat ?? null,
    lng: b.lng !== undefined ? num(b.lng, { min: -180, max: 180 }) : existing.lng ?? place?.lng ?? null,
    starts_at: startsAt, ends_at: endsAt,
    rsvp_deadline: b.rsvpDeadline !== undefined ? int(b.rsvpDeadline, { min: 0 }) : existing.rsvp_deadline ?? null,
    min_people: minPeople, max_people: maxPeople,
    cost_note: b.costNote !== undefined ? str(b.costNote, 120) : existing.cost_note ?? '',
  };
}

events.post('/', async (req, res) => {
  const b = req.body || {};
  const kind = b.kind === 'spontaneous' ? 'spontaneous' : 'event';
  const f = readEventBody(b);
  if (f.place_id && (f.lat == null || f.lng == null)) { const p = getPlace(f.place_id); if (p) { f.lat = p.lat; f.lng = p.lng; } }
  const options = Array.isArray(b.dateOptions) ? [...new Set(b.dateOptions.map((x) => int(x, { min: 0, nullable: false })))].slice(0, 10) : [];
  if (options.length >= 2) f.starts_at = null;
  else if (options.length === 1) f.starts_at = options[0];
  if (kind === 'spontaneous' && !f.starts_at) f.starts_at = now() + 3600_000;
  if (!f.starts_at && options.length < 2) throw bad('date_required');

  const id = tx(() => {
    const r = run(`INSERT INTO events (creator_id, kind, title, description, emoji, category, place_id, location_text, lat, lng,
                   starts_at, ends_at, rsvp_deadline, min_people, max_people, cost_note, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    req.user.id, kind, f.title, f.description, f.emoji, f.category, f.place_id, f.location_text, f.lat, f.lng,
    f.starts_at, f.ends_at, f.rsvp_deadline, f.min_people, f.max_people, f.cost_note, now(), now());
    const eid = Number(r.lastInsertRowid);
    if (options.length >= 2) for (const o of options) run('INSERT INTO event_date_options (event_id, starts_at) VALUES (?, ?)', eid, o);
    if (b.creatorGoing !== false && options.length < 2) {
      run("INSERT INTO rsvps (event_id, user_id, status, updated_at) VALUES (?, ?, 'going', ?)", eid, req.user.id, now());
    }
    return eid;
  });
  const e = getEvent(id);
  broadcast('event', { id });
  res.json(detail(e, req.user));

  const creator = req.user.display_name;
  const url = `/#/event/${id}`;
  const where = whereText(e);
  const invitees = Array.isArray(b.inviteIds) && b.inviteIds.length ? b.inviteIds.map(Number) : allUserIds();
  if (options.length >= 2) {
    notify(invitees, 'newEvent', (u) => ({ title: m(u, 'newPoll', { creator, title: e.title }), body: m(u, 'newPollBody'), url, tag: `event-${id}` }), { exclude: [req.user.id] });
  } else if (kind === 'spontaneous') {
    notify(invitees, 'spontaneous', (u) => ({
      title: m(u, 'spontaneous', { creator, title: e.title }),
      body: m(u, 'spontaneousBody', { when: ` · ${fmtWhen(u, e.starts_at)}` }) + (where ? ` 📍 ${where}` : ''),
      url, tag: `event-${id}`, actions: [{ action: 'rsvp-going', title: '✅' }, { action: 'rsvp-no', title: '❌' }],
    }), { exclude: [req.user.id], urgent: true });
  } else {
    notify(invitees, 'newEvent', (u) => ({
      title: m(u, 'newEvent', { emoji: e.emoji, creator, title: e.title }),
      body: m(u, 'newEventBody', { when: fmtWhen(u, e.starts_at), where: where ? ` · ${where}` : '' }),
      url, tag: `event-${id}`, actions: [{ action: 'rsvp-going', title: '✅' }, { action: 'rsvp-maybe', title: '🤔' }, { action: 'rsvp-no', title: '❌' }],
    }), { exclude: [req.user.id] });
  }
});

// ---- edit / cancel / delete ----------------------------------------------------
events.patch('/:id', (req, res) => {
  const e = getEvent(req.params.id);
  if (!canEdit(e, req.user)) throw forbidden();
  const f = readEventBody(req.body || {}, e);
  run(`UPDATE events SET title=?, description=?, emoji=?, category=?, place_id=?, location_text=?, lat=?, lng=?, starts_at=?, ends_at=?,
       rsvp_deadline=?, min_people=?, max_people=?, cost_note=?, status = CASE WHEN status = 'cancelled' THEN 'open' ELSE status END, updated_at=? WHERE id=?`,
  f.title, f.description, f.emoji, f.category, f.place_id, f.location_text, f.lat, f.lng, f.starts_at, f.ends_at,
  f.rsvp_deadline, f.min_people, f.max_people, f.cost_note, now(), e.id);
  const changedWhen = f.starts_at !== e.starts_at;
  const changedWhere = f.place_id !== e.place_id || f.location_text !== e.location_text;
  const ne = getEvent(e.id);
  if (changedWhen || changedWhere) {
    sysComment(e.id, req.user.id, changedWhen ? `time:${ne.starts_at}` : `place:${whereText(ne)}`);
    const ids = all("SELECT user_id FROM rsvps WHERE event_id = ? AND status IN ('going','maybe','waitlist')", e.id).map((r) => r.user_id);
    notify(ids, 'updates', (u) => ({
      title: m(u, 'updated', { title: ne.title }), body: `${fmtWhen(u, ne.starts_at)}${whereText(ne) ? ' · ' + whereText(ne) : ''}`, url: `/#/event/${e.id}`, tag: `event-${e.id}`,
    }), { exclude: [req.user.id] });
    // flags reset so reminders fire again for the new time
    if (changedWhen) run("UPDATE events SET flags = '{}' WHERE id = ?", e.id);
  }
  touch(e.id);
  res.json(detail(ne, req.user));
});

events.post('/:id/cancel', (req, res) => {
  const e = getEvent(req.params.id);
  if (!canEdit(e, req.user)) throw forbidden();
  run("UPDATE events SET status = 'cancelled', updated_at = ? WHERE id = ?", now(), e.id);
  sysComment(e.id, req.user.id, 'cancelled');
  const ids = all("SELECT user_id FROM rsvps WHERE event_id = ? AND status != 'no'", e.id).map((r) => r.user_id);
  notify(ids, 'updates', (u) => ({ title: m(u, 'cancelled', { title: e.title }), body: m(u, 'cancelledBody', { name: req.user.display_name }), url: `/#/event/${e.id}` }), { exclude: [req.user.id] });
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

events.delete('/:id', (req, res) => {
  const e = getEvent(req.params.id);
  if (!canEdit(e, req.user)) throw forbidden();
  run('DELETE FROM events WHERE id = ?', e.id);
  broadcast('event', { id: e.id, deleted: true });
  res.json({ ok: true });
});

// ---- RSVP ------------------------------------------------------------------------
export async function setRsvp(e, user, status, { guests = 0, note } = {}) {
  oneOf(status, RSVP, 'status');
  if (e.status === 'cancelled') throw bad('event_cancelled');
  const prev = one('SELECT * FROM rsvps WHERE event_id = ? AND user_id = ?', e.id, user.id);
  let finalStatus = status;
  if (status === 'going' && e.max_people) {
    const others = headcount(e.id) - (prev?.status === 'going' ? 1 + prev.guests : 0);
    if (others + 1 + guests > e.max_people) finalStatus = 'waitlist';
  }
  const flaked = prev?.status === 'going' && status === 'no' && e.starts_at && e.starts_at - now() < 24 * 3600_000 ? 1 : (prev?.flaked ?? 0);
  run(`INSERT INTO rsvps (event_id, user_id, status, guests, note, updated_at, flaked) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, guests = excluded.guests,
       note = CASE WHEN ? THEN excluded.note ELSE rsvps.note END, updated_at = excluded.updated_at, flaked = excluded.flaked`,
  e.id, user.id, finalStatus, guests, note ?? '', now(), flaked, note !== undefined ? 1 : 0);

  // A "going" spot was freed -> promote the earliest waitlisted person who fits.
  if (prev?.status === 'going' && finalStatus !== 'going' && e.max_people) {
    const waiting = all("SELECT * FROM rsvps WHERE event_id = ? AND status = 'waitlist' ORDER BY updated_at", e.id);
    for (const w of waiting) {
      if (headcount(e.id) + 1 + w.guests <= e.max_people) {
        run("UPDATE rsvps SET status = 'going' WHERE event_id = ? AND user_id = ?", e.id, w.user_id);
        notify([w.user_id], 'rsvp', (u) => ({ title: m(u, 'spot', { title: e.title }), body: fmtWhen(u, e.starts_at), url: `/#/event/${e.id}` }), { urgent: true });
      }
    }
  }
  // Remove from car if no longer coming
  if (finalStatus === 'no') {
    run('DELETE FROM ride_passengers WHERE user_id = ? AND ride_id IN (SELECT id FROM rides WHERE event_id = ?)', user.id, e.id);
    run('DELETE FROM rides WHERE driver_id = ? AND event_id = ?', user.id, e.id);
  }

  // Minimum reached -> it's on!
  const fresh = getEvent(e.id);
  if (fresh.status === 'open' && fresh.min_people && fresh.starts_at && headcount(e.id) >= fresh.min_people) {
    run("UPDATE events SET status = 'confirmed' WHERE id = ?", e.id);
    sysComment(e.id, null, 'confirmed');
    const n = headcount(e.id);
    notify(allUserIds(), 'updates', (u) => ({ title: m(u, 'confirmed', { title: e.title }), body: m(u, 'confirmedBody', { n, when: fmtWhen(u, e.starts_at) }), url: `/#/event/${e.id}`, tag: `event-${e.id}` }));
  }
  if (!prev || prev.status !== finalStatus) {
    notify([e.creator_id], 'rsvp', (u) => ({
      title: m(u, 'rsvp', { name: user.display_name, status: m(u, finalStatus), title: e.title }),
      body: `${headcount(e.id)} ✅`, url: `/#/event/${e.id}`, tag: `rsvp-${e.id}`,
    }), { exclude: [user.id] });
  }
  touch(e.id);
  return finalStatus;
}

events.post('/:id/rsvp', async (req, res) => {
  const e = getEvent(req.params.id);
  const guests = int(req.body.guests ?? 0, { min: 0, max: 10, nullable: false, name: 'guests' });
  const note = req.body.note !== undefined ? str(req.body.note, 140) : undefined;
  const status = await setRsvp(e, req.user, req.body.status, { guests, note });
  res.json({ status, event: detail(getEvent(e.id), req.user) });
});

// ---- date poll ----------------------------------------------------------------------
events.post('/:id/date-votes', (req, res) => {
  const e = getEvent(req.params.id);
  const votes = req.body.votes || {};
  tx(() => {
    for (const [optId, vote] of Object.entries(votes)) {
      const opt = one('SELECT * FROM event_date_options WHERE id = ? AND event_id = ?', Number(optId), e.id);
      if (!opt) continue;
      if (vote === null) run('DELETE FROM date_votes WHERE option_id = ? AND user_id = ?', opt.id, req.user.id);
      else run(`INSERT INTO date_votes (option_id, user_id, vote) VALUES (?, ?, ?)
                ON CONFLICT(option_id, user_id) DO UPDATE SET vote = excluded.vote`, opt.id, req.user.id, oneOf(vote, ['yes', 'maybe', 'no'], 'vote'));
    }
  });
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

events.post('/:id/date-options', (req, res) => {
  const e = getEvent(req.params.id);
  if (e.starts_at) throw bad('date_already_set');
  const ts = int(req.body.startsAt, { min: 0, nullable: false });
  run('INSERT INTO event_date_options (event_id, starts_at) VALUES (?, ?)', e.id, ts);
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

events.post('/:id/lock-date', async (req, res) => {
  const e = getEvent(req.params.id);
  if (!canEdit(e, req.user)) throw forbidden();
  const opt = one('SELECT * FROM event_date_options WHERE id = ? AND event_id = ?', int(req.body.optionId, { nullable: false }), e.id);
  if (!opt) throw notFound();
  run('UPDATE events SET starts_at = ?, updated_at = ? WHERE id = ?', opt.starts_at, now(), e.id);
  const locked = getEvent(e.id);
  // People who said "yes" to the chosen date are marked going, "maybe" -> maybe.
  for (const v of all('SELECT * FROM date_votes WHERE option_id = ?', opt.id)) {
    if (v.vote === 'no') continue;
    const u = userById(v.user_id);
    if (u && !one('SELECT 1 FROM rsvps WHERE event_id = ? AND user_id = ?', e.id, u.id)) {
      await setRsvp(locked, u, v.vote === 'yes' ? 'going' : 'maybe');
    }
  }
  sysComment(e.id, req.user.id, `time:${opt.starts_at}`);
  notify(allUserIds(), 'newEvent', (u) => ({ title: m(u, 'dateLocked', { title: e.title }), body: m(u, 'dateLockedBody', { when: fmtWhen(u, opt.starts_at) }), url: `/#/event/${e.id}`, tag: `event-${e.id}` }), { exclude: [req.user.id] });
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

// ---- chat -------------------------------------------------------------------------------
events.post('/:id/comments', (req, res) => {
  const e = getEvent(req.params.id);
  const kind = req.body.kind === 'status' ? 'status' : 'text';
  const body = str(req.body.body, 1000, { required: true, name: 'message' });
  run('INSERT INTO comments (event_id, user_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?)', e.id, req.user.id, kind, body, now());
  const ids = new Set([
    e.creator_id,
    ...all("SELECT user_id FROM rsvps WHERE event_id = ? AND status IN ('going','maybe','waitlist')", e.id).map((r) => r.user_id),
    ...all("SELECT DISTINCT user_id FROM comments WHERE event_id = ? AND kind = 'text'", e.id).map((r) => r.user_id),
  ]);
  notify([...ids], 'comments', (u) => ({
    title: m(u, 'comment', { name: req.user.display_name, title: e.title }), body: kind === 'status' ? statusText(u, body) : body,
    url: `/#/event/${e.id}`, tag: `chat-${e.id}`,
  }), { exclude: [req.user.id], urgent: kind === 'status' });
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

const STATUS_TEXT = {
  en: { omw: '🚶 On my way', late10: '⏱️ Running ~10 min late', late30: '🐢 Running ~30 min late', here: '📍 I\'m here', cantmake: '😞 Can\'t make it after all' },
  bg: { omw: '🚶 Тръгвам', late10: '⏱️ Закъснявам ~10 мин', late30: '🐢 Закъснявам ~30 мин', here: '📍 Тук съм', cantmake: '😞 Все пак не мога да дойда' },
};
const statusText = (u, key) => (STATUS_TEXT[u.lang === 'en' ? 'en' : 'bg'][key] || key);

events.delete('/:id/comments/:cid', (req, res) => {
  const e = getEvent(req.params.id);
  const c = one('SELECT * FROM comments WHERE id = ? AND event_id = ?', int(req.params.cid, { nullable: false }), e.id);
  if (!c) throw notFound();
  if (c.user_id !== req.user.id && req.user.role !== 'admin') throw forbidden();
  run('DELETE FROM comments WHERE id = ?', c.id);
  touch(e.id);
  res.json({ ok: true });
});

// ---- nudge non-responders -----------------------------------------------------------------
events.post('/:id/nudge', async (req, res) => {
  const e = getEvent(req.params.id);
  const flags = parseJSON(e.flags, {});
  if (flags.nudge && now() - flags.nudge < 2 * 3600_000) throw bad('nudged_recently');
  const answered = new Set(all('SELECT user_id FROM rsvps WHERE event_id = ?', e.id).map((r) => r.user_id));
  if (!e.starts_at) for (const v of all('SELECT DISTINCT dv.user_id FROM date_votes dv JOIN event_date_options o ON o.id = dv.option_id WHERE o.event_id = ?', e.id)) answered.add(v.user_id);
  const targets = allUserIds().filter((id) => !answered.has(id) && id !== req.user.id);
  flags.nudge = now();
  run('UPDATE events SET flags = ? WHERE id = ?', JSON.stringify(flags), e.id);
  await notify(targets, 'reminders', (u) => ({ title: m(u, 'nudge', { title: e.title }), body: m(u, 'nudgeBody', { name: req.user.display_name }), url: `/#/event/${e.id}`, tag: `event-${e.id}` }), { urgent: true });
  touch(e.id);
  res.json({ nudged: targets.length });
});

// ---- rides -------------------------------------------------------------------------------
events.post('/:id/rides', (req, res) => {
  const e = getEvent(req.params.id);
  const seats = int(req.body.seats, { min: 1, max: 8, nullable: false, name: 'seats' });
  run(`INSERT INTO rides (event_id, driver_id, seats, from_text, depart_note) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(event_id, driver_id) DO UPDATE SET seats = excluded.seats, from_text = excluded.from_text, depart_note = excluded.depart_note`,
  e.id, req.user.id, seats, str(req.body.fromText, 80), str(req.body.departNote, 80));
  const ids = all("SELECT user_id FROM rsvps WHERE event_id = ? AND status IN ('going','maybe')", e.id).map((r) => r.user_id);
  notify(ids, 'updates', (u) => ({ title: m(u, 'ride', { name: req.user.display_name, seats, title: e.title }), body: str(req.body.fromText, 80), url: `/#/event/${e.id}` }), { exclude: [req.user.id] });
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

events.delete('/:id/rides', (req, res) => {
  const e = getEvent(req.params.id);
  run('DELETE FROM rides WHERE event_id = ? AND driver_id = ?', e.id, req.user.id);
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

events.post('/:id/rides/:rideId/:action', (req, res) => {
  const e = getEvent(req.params.id);
  const ride = one('SELECT * FROM rides WHERE id = ? AND event_id = ?', int(req.params.rideId, { nullable: false }), e.id);
  if (!ride) throw notFound();
  if (req.params.action === 'join') {
    tx(() => {
      const taken = one('SELECT COUNT(*) AS n FROM ride_passengers WHERE ride_id = ?', ride.id).n;
      if (taken >= ride.seats) throw bad('ride_full');
      run('DELETE FROM ride_passengers WHERE user_id = ? AND ride_id IN (SELECT id FROM rides WHERE event_id = ?)', req.user.id, e.id);
      run('INSERT INTO ride_passengers (ride_id, user_id) VALUES (?, ?)', ride.id, req.user.id);
    });
  } else {
    run('DELETE FROM ride_passengers WHERE ride_id = ? AND user_id = ?', ride.id, req.user.id);
  }
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

// ---- bring list ----------------------------------------------------------------------------
events.post('/:id/bring', (req, res) => {
  const e = getEvent(req.params.id);
  run('INSERT INTO bring_items (event_id, label, created_by) VALUES (?, ?, ?)', e.id, str(req.body.label, 80, { required: true, name: 'label' }), req.user.id);
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});
events.post('/:id/bring/:itemId/claim', (req, res) => {
  const e = getEvent(req.params.id);
  const it = one('SELECT * FROM bring_items WHERE id = ? AND event_id = ?', int(req.params.itemId, { nullable: false }), e.id);
  if (!it) throw notFound();
  if (it.claimed_by && it.claimed_by !== req.user.id) throw bad('already_claimed');
  run('UPDATE bring_items SET claimed_by = ? WHERE id = ?', it.claimed_by ? null : req.user.id, it.id);
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});
events.delete('/:id/bring/:itemId', (req, res) => {
  const e = getEvent(req.params.id);
  const it = one('SELECT * FROM bring_items WHERE id = ? AND event_id = ?', int(req.params.itemId, { nullable: false }), e.id);
  if (!it) throw notFound();
  if (it.created_by !== req.user.id && !canEdit(e, req.user)) throw forbidden();
  run('DELETE FROM bring_items WHERE id = ?', it.id);
  touch(e.id);
  res.json(detail(getEvent(e.id), req.user));
});

// ---- calendar (.ics) ----------------------------------------------------------------------------
const icsEscape = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
const icsDate = (ts) => new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function fold(line) {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}
export function buildIcs(evs, baseUrl, calName) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hangout-pwa//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  if (calName) lines.push(`X-WR-CALNAME:${icsEscape(calName)}`, 'X-WR-TIMEZONE:Europe/Sofia', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H');
  const host = (baseUrl || 'hangout.local').replace(/^https?:\/\//, '');
  for (const e of evs) {
    if (!e.starts_at) continue;
    const where = whereText(e);
    lines.push('BEGIN:VEVENT', `UID:event-${e.id}@${host}`, `DTSTAMP:${icsDate(e.updated_at || now())}`,
      `DTSTART:${icsDate(e.starts_at)}`, `DTEND:${icsDate(e.ends_at || e.starts_at + 2 * 3600_000)}`,
      `SUMMARY:${icsEscape(`${e.emoji} ${e.title}`)}`,
      `STATUS:${e.status === 'cancelled' ? 'CANCELLED' : e.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}`);
    if (where) lines.push(`LOCATION:${icsEscape(where)}`);
    if (e.lat != null && e.lng != null) lines.push(`GEO:${e.lat};${e.lng}`);
    const url = baseUrl ? `${baseUrl}/#/event/${e.id}` : '';
    lines.push(`DESCRIPTION:${icsEscape([e.description, url].filter(Boolean).join('\n\n'))}`);
    if (url) lines.push(`URL:${url}`);
    lines.push('BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function baseUrlOf(req) {
  return config.publicUrl || `${req.protocol}://${req.get('host')}`;
}

events.get('/:id/ics', (req, res) => {
  const e = getEvent(req.params.id);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="event-${e.id}.ics"`);
  res.send(buildIcs([e], baseUrlOf(req)));
});
