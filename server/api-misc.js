// Money (split + settle up), polls, availability, places wishlist, stats, calendar feed.
import { Router } from 'express';
import { one, all, run, now, tx } from './db.js';
import { requireUser } from './auth.js';
import { notify, broadcast, allUserIds } from './push.js';
import { m, fmtMoney } from './messages.js';
import { str, int, bad, forbidden, notFound, localDay } from './util.js';
import { getPlaces, getPlace } from './places.js';
import { buildIcs, baseUrlOf } from './api-events.js';
import { loadBrand } from './config.js';

export const misc = Router();

// ---- public: personal calendar feed (subscribe in Google/Apple calendar) ---------
export const calFeed = Router();
calFeed.get('/cal/:token.ics', (req, res) => {
  const u = one('SELECT * FROM users WHERE cal_token = ?', req.params.token);
  if (!u) return res.status(404).send('Not found');
  const evs = all(`SELECT e.* FROM events e WHERE e.starts_at IS NOT NULL AND e.starts_at > ? AND (
                     e.creator_id = ? OR EXISTS (SELECT 1 FROM rsvps r WHERE r.event_id = e.id AND r.user_id = ? AND r.status IN ('going','maybe','waitlist')))
                   ORDER BY e.starts_at`, now() - 60 * 864e5, u.id, u.id);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.send(buildIcs(evs, baseUrlOf(req), loadBrand().name));
});

misc.use(requireUser);

// ---- places ----------------------------------------------------------------------
misc.get('/places', (req, res) => {
  const wishes = all('SELECT place_id, user_id FROM place_wishes');
  const byPlace = {};
  for (const w of wishes) (byPlace[w.place_id] ||= []).push(w.user_id);
  const visits = all(`SELECT place_id, COUNT(*) AS n, MAX(starts_at) AS last FROM events
                      WHERE place_id IS NOT NULL AND status != 'cancelled' AND starts_at < ? GROUP BY place_id`, now());
  const visitMap = Object.fromEntries(visits.map((v) => [v.place_id, { n: v.n, last: v.last }]));
  res.json({ places: getPlaces(), wishes: byPlace, visits: visitMap });
});

misc.post('/places/:id/wish', (req, res) => {
  if (!getPlace(req.params.id)) throw notFound();
  const exists = one('SELECT 1 FROM place_wishes WHERE place_id = ? AND user_id = ?', req.params.id, req.user.id);
  if (exists) run('DELETE FROM place_wishes WHERE place_id = ? AND user_id = ?', req.params.id, req.user.id);
  else run('INSERT INTO place_wishes (place_id, user_id, created_at) VALUES (?, ?, ?)', req.params.id, req.user.id, now());
  broadcast('places');
  res.json({ wished: !exists });
});

// ---- money -----------------------------------------------------------------------
function computeBalances() {
  const net = new Map(); // userId -> cents (positive = is owed money)
  const add = (id, c) => net.set(id, (net.get(id) || 0) + c);
  for (const x of all('SELECT payer_id, amount_cents FROM expenses')) add(x.payer_id, x.amount_cents);
  for (const s of all('SELECT user_id, share_cents FROM expense_shares')) add(s.user_id, -s.share_cents);
  for (const s of all('SELECT from_user, to_user, amount_cents FROM settlements')) { add(s.from_user, s.amount_cents); add(s.to_user, -s.amount_cents); }
  // Greedy simplification: fewest transfers to settle everything.
  const creditors = [...net].filter(([, c]) => c > 0).map(([id, c]) => ({ id, c })).sort((a, b) => b.c - a.c);
  const debtors = [...net].filter(([, c]) => c < 0).map(([id, c]) => ({ id, c: -c })).sort((a, b) => b.c - a.c);
  const transfers = [];
  let i = 0; let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].c, creditors[j].c);
    if (amt > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, cents: amt });
    debtors[i].c -= amt; creditors[j].c -= amt;
    if (debtors[i].c === 0) i++;
    if (creditors[j].c === 0) j++;
  }
  return { net: Object.fromEntries(net), transfers };
}

misc.get('/money', (req, res) => {
  const { net, transfers } = computeBalances();
  const expenses = all(`SELECT x.*, e.title AS event_title, e.emoji AS event_emoji FROM expenses x LEFT JOIN events e ON e.id = x.event_id
                        ORDER BY x.created_at DESC LIMIT 100`).map((x) => ({
    id: x.id, eventId: x.event_id, eventTitle: x.event_title, eventEmoji: x.event_emoji, payerId: x.payer_id,
    amountCents: x.amount_cents, description: x.description, createdAt: x.created_at, createdBy: x.created_by,
    shares: all('SELECT user_id, share_cents FROM expense_shares WHERE expense_id = ?', x.id).map((s) => ({ userId: s.user_id, cents: s.share_cents })),
  }));
  const settlements = all('SELECT * FROM settlements ORDER BY created_at DESC LIMIT 100').map((s) => ({
    id: s.id, from: s.from_user, to: s.to_user, cents: s.amount_cents, createdAt: s.created_at, createdBy: s.created_by,
  }));
  res.json({ net, transfers, expenses, settlements });
});

misc.post('/expenses', async (req, res) => {
  const b = req.body || {};
  const amount = int(b.amountCents, { min: 1, max: 10_000_000, nullable: false, name: 'amount' });
  const payerId = int(b.payerId ?? req.user.id, { nullable: false });
  const payer = one('SELECT * FROM users WHERE id = ?', payerId);
  if (!payer) throw bad('payer_invalid');
  const eventId = b.eventId ? int(b.eventId) : null;
  const ev = eventId ? one('SELECT * FROM events WHERE id = ?', eventId) : null;
  if (eventId && !ev) throw bad('event_invalid');
  const participants = [...new Set((b.participantIds || []).map(Number))].filter((id) => one('SELECT 1 FROM users WHERE id = ?', id));
  if (!participants.length) throw bad('participants_required');
  const description = str(b.description, 100, { required: true, name: 'description' });
  // Optional custom shares {userId: cents}; otherwise split equally (remainder cents spread).
  let shares;
  if (b.customShares && typeof b.customShares === 'object') {
    shares = participants.map((id) => ({ id, cents: int(b.customShares[id] ?? 0, { min: 0, nullable: false }) }));
    if (shares.reduce((a, s) => a + s.cents, 0) !== amount) throw bad('shares_mismatch');
  } else {
    const base = Math.floor(amount / participants.length);
    let rem = amount - base * participants.length;
    shares = participants.map((id) => ({ id, cents: base + (rem-- > 0 ? 1 : 0) }));
  }
  const id = tx(() => {
    const r = run('INSERT INTO expenses (event_id, payer_id, amount_cents, description, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      eventId, payerId, amount, description, req.user.id, now());
    const xid = Number(r.lastInsertRowid);
    for (const s of shares) run('INSERT INTO expense_shares (expense_id, user_id, share_cents) VALUES (?, ?, ?)', xid, s.id, s.cents);
    return xid;
  });
  broadcast('money');
  if (eventId) broadcast('event', { id: eventId });
  res.json({ id });
  for (const s of shares) {
    if (s.id === payerId) continue;
    notify([s.id], 'money', (u) => ({
      title: m(u, 'expense', { payer: payer.display_name, amount: fmtMoney(amount), desc: description }),
      body: m(u, 'expenseBody', { share: fmtMoney(s.cents) }), url: '/#/money', tag: 'money',
    }), { exclude: [req.user.id] });
  }
});

misc.delete('/expenses/:id', (req, res) => {
  const x = one('SELECT * FROM expenses WHERE id = ?', int(req.params.id, { nullable: false }));
  if (!x) throw notFound();
  if (![x.created_by, x.payer_id].includes(req.user.id) && req.user.role !== 'admin') throw forbidden();
  run('DELETE FROM expenses WHERE id = ?', x.id);
  broadcast('money');
  if (x.event_id) broadcast('event', { id: x.event_id });
  res.json({ ok: true });
});

misc.post('/settlements', (req, res) => {
  const from = int(req.body.fromUserId ?? req.user.id, { nullable: false });
  const to = int(req.body.toUserId, { nullable: false, name: 'to' });
  if (from === to) throw bad('same_user');
  // You can record a payment you made, or (as receiver) one you received. Admins can record any.
  if (![from, to].includes(req.user.id) && req.user.role !== 'admin') throw forbidden();
  const cents = int(req.body.amountCents, { min: 1, max: 10_000_000, nullable: false, name: 'amount' });
  run('INSERT INTO settlements (from_user, to_user, amount_cents, created_by, created_at) VALUES (?, ?, ?, ?, ?)', from, to, cents, req.user.id, now());
  broadcast('money');
  const fromU = one('SELECT * FROM users WHERE id = ?', from);
  notify([to], 'money', (u) => ({ title: m(u, 'settled', { name: fromU.display_name, amount: fmtMoney(cents) }), body: '', url: '/#/money' }), { exclude: [req.user.id] });
  res.json({ ok: true });
});

misc.delete('/settlements/:id', (req, res) => {
  const s = one('SELECT * FROM settlements WHERE id = ?', int(req.params.id, { nullable: false }));
  if (!s) throw notFound();
  if (s.created_by !== req.user.id && req.user.role !== 'admin') throw forbidden();
  run('DELETE FROM settlements WHERE id = ?', s.id);
  broadcast('money');
  res.json({ ok: true });
});

// ---- polls -------------------------------------------------------------------------
function pollOut(p, me) {
  const options = all('SELECT * FROM poll_options WHERE poll_id = ? ORDER BY id', p.id).map((o) => ({
    id: o.id, label: o.label, placeId: o.place_id,
    voters: all('SELECT user_id FROM poll_votes WHERE option_id = ?', o.id).map((v) => v.user_id),
  }));
  const voters = new Set(options.flatMap((o) => o.voters));
  return {
    id: p.id, question: p.question, multi: !!p.multi, closesAt: p.closes_at, closed: !!p.closed || (p.closes_at && p.closes_at < now()),
    creatorId: p.creator_id, createdAt: p.created_at, options, voterCount: voters.size, iVoted: voters.has(me.id),
    canEdit: p.creator_id === me.id || me.role === 'admin',
  };
}

misc.get('/polls', (req, res) => {
  res.json(all('SELECT * FROM polls ORDER BY closed, created_at DESC LIMIT 60').map((p) => pollOut(p, req.user)));
});

misc.post('/polls', (req, res) => {
  const b = req.body || {};
  const question = str(b.question, 160, { required: true, name: 'question' });
  const opts = (Array.isArray(b.options) ? b.options : []).map((o) => ({
    label: str(typeof o === 'string' ? o : o.label, 100), placeId: (typeof o === 'object' && o.placeId && getPlace(o.placeId)) ? o.placeId : null,
  })).filter((o) => o.label).slice(0, 15);
  if (opts.length < 2) throw bad('need_two_options');
  const closesAt = b.closesAt ? int(b.closesAt, { min: 0 }) : null;
  const id = tx(() => {
    const r = run('INSERT INTO polls (creator_id, question, multi, closes_at, created_at) VALUES (?, ?, ?, ?, ?)', req.user.id, question, b.multi === false ? 0 : 1, closesAt, now());
    const pid = Number(r.lastInsertRowid);
    for (const o of opts) run('INSERT INTO poll_options (poll_id, label, place_id) VALUES (?, ?, ?)', pid, o.label, o.placeId);
    return pid;
  });
  broadcast('polls');
  res.json(pollOut(one('SELECT * FROM polls WHERE id = ?', id), req.user));
  notify(allUserIds(), 'polls', (u) => ({ title: m(u, 'pollNew', { creator: req.user.display_name, question }), body: m(u, 'pollNewBody'), url: `/#/polls/${id}`, tag: `poll-${id}` }), { exclude: [req.user.id] });
});

const getPoll = (id) => { const p = one('SELECT * FROM polls WHERE id = ?', int(id, { nullable: false })); if (!p) throw notFound(); return p; };

misc.post('/polls/:id/vote', (req, res) => {
  const p = getPoll(req.params.id);
  if (p.closed || (p.closes_at && p.closes_at < now())) throw bad('poll_closed');
  let ids = [...new Set((req.body.optionIds || []).map(Number))];
  if (!p.multi) ids = ids.slice(0, 1);
  tx(() => {
    run('DELETE FROM poll_votes WHERE user_id = ? AND option_id IN (SELECT id FROM poll_options WHERE poll_id = ?)', req.user.id, p.id);
    for (const oid of ids) {
      if (one('SELECT 1 FROM poll_options WHERE id = ? AND poll_id = ?', oid, p.id)) run('INSERT INTO poll_votes (option_id, user_id) VALUES (?, ?)', oid, req.user.id);
    }
  });
  broadcast('polls');
  res.json(pollOut(p, req.user));
});

misc.post('/polls/:id/options', (req, res) => {
  const p = getPoll(req.params.id);
  if (p.closed) throw bad('poll_closed');
  const placeId = req.body.placeId && getPlace(req.body.placeId) ? req.body.placeId : null;
  run('INSERT INTO poll_options (poll_id, label, place_id) VALUES (?, ?, ?)', p.id, str(req.body.label, 100, { required: true, name: 'label' }), placeId);
  broadcast('polls');
  res.json(pollOut(p, req.user));
});

misc.post('/polls/:id/close', (req, res) => {
  const p = getPoll(req.params.id);
  if (p.creator_id !== req.user.id && req.user.role !== 'admin') throw forbidden();
  run('UPDATE polls SET closed = 1 WHERE id = ?', p.id);
  broadcast('polls');
  res.json(pollOut(getPoll(p.id), req.user));
});

misc.delete('/polls/:id', (req, res) => {
  const p = getPoll(req.params.id);
  if (p.creator_id !== req.user.id && req.user.role !== 'admin') throw forbidden();
  run('DELETE FROM polls WHERE id = ?', p.id);
  broadcast('polls');
  res.json({ ok: true });
});

// ---- availability ("when are you free?") --------------------------------------------
misc.get('/availability', (req, res) => {
  const from = localDay();
  const rows = all('SELECT user_id, day, status FROM availability WHERE day >= ? ORDER BY day', from);
  run('DELETE FROM availability WHERE day < ?', localDay(now() - 7 * 864e5));
  res.json({ from, entries: rows.map((r) => ({ userId: r.user_id, day: r.day, status: r.status })) });
});

misc.put('/availability', (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [req.body];
  tx(() => {
    for (const it of items.slice(0, 60)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(it.day || '')) throw bad('day_invalid');
      if (!it.status) run('DELETE FROM availability WHERE user_id = ? AND day = ?', req.user.id, it.day);
      else if (['free', 'evening', 'busy'].includes(it.status)) {
        run(`INSERT INTO availability (user_id, day, status) VALUES (?, ?, ?)
             ON CONFLICT(user_id, day) DO UPDATE SET status = excluded.status`, req.user.id, it.day, it.status);
      } else throw bad('status_invalid');
    }
  });
  broadcast('availability');
  res.json({ ok: true });
});

// ---- stats / crew leaderboard ----------------------------------------------------------
misc.get('/stats', (req, res) => {
  const t = now();
  const users = all('SELECT id FROM users');
  const past = all("SELECT * FROM events WHERE starts_at IS NOT NULL AND starts_at < ? AND status != 'cancelled'", t);
  const pastIds = new Set(past.map((e) => e.id));
  const rsvps = all('SELECT * FROM rsvps');
  const per = {};
  for (const u of users) per[u.id] = { userId: u.id, hosted: 0, attended: 0, invited: past.length, flakes: 0, maybes: 0, answered: 0, streak: 0 };
  for (const e of past) if (per[e.creator_id]) per[e.creator_id].hosted++;
  for (const r of rsvps) {
    const p = per[r.user_id];
    if (!p || !pastIds.has(r.event_id)) continue;
    p.answered++;
    if (r.status === 'going') p.attended++;
    if (r.status === 'maybe') p.maybes++;
    if (r.flaked) p.flakes++;
  }
  // attendance streak: consecutive most-recent past events the user said "going" to
  const sorted = [...past].sort((a, b) => b.starts_at - a.starts_at);
  for (const u of users) {
    let s = 0;
    for (const e of sorted) {
      const r = rsvps.find((x) => x.event_id === e.id && x.user_id === u.id);
      if (r?.status === 'going') s++; else break;
    }
    per[u.id].streak = s;
  }
  const cats = {};
  for (const e of past) if (e.category) cats[e.category] = (cats[e.category] || 0) + 1;
  const months = {};
  for (const e of past) { const k = localDay(e.starts_at).slice(0, 7); months[k] = (months[k] || 0) + 1; }
  const places = {};
  for (const e of past) if (e.place_id) places[e.place_id] = (places[e.place_id] || 0) + 1;
  res.json({
    totals: { events: past.length, upcoming: one("SELECT COUNT(*) AS n FROM events WHERE starts_at >= ? AND status != 'cancelled'", t).n, members: users.length,
      spent: one('SELECT COALESCE(SUM(amount_cents),0) AS n FROM expenses').n },
    people: Object.values(per), categories: cats, months, places,
  });
});
