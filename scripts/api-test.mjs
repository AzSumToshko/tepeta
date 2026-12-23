// API-level checks for the trickier server logic (waitlist, auto-confirm, date lock, money, temp passwords).
// Usage: node scripts/api-test.mjs http://localhost:3100   (expects the e2e test to have run first: admin "samuil"/"secret123")
const BASE = process.argv[2] || 'http://localhost:3100';
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) failures++; };

function client() {
  let cookie = '';
  const call = async (path, method = 'GET', body) => {
    const r = await fetch(`${BASE}/api${path}`, {
      method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), cookie, Origin: BASE }, body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  return call;
}

const admin = client();
ok((await admin('/login', 'POST', { username: 'samuil', password: 'secret123' })).status === 200, 'admin login');

// create 3 users with temp passwords
const users = [];
for (const n of ['maria', 'georgi', 'petya']) {
  const r = await admin('/admin/users', 'POST', { username: `${n}${Date.now() % 10000}`, displayName: n });
  ok(r.status === 200 && r.json.tempPassword, `create ${n}`);
  const c = client();
  const l = await c('/login', 'POST', { username: r.json.username, password: r.json.tempPassword });
  ok(l.json?.user?.mustChangePassword === true, `${n} must change password`);
  ok((await c('/me/password', 'POST', { next: 'newpass1' })).status === 200, `${n} sets own password`);
  users.push({ id: r.json.id, c });
}

// waitlist + auto-confirm
const ev = await admin('/events', 'POST', { title: 'Боулинг', startsAt: Date.now() + 5 * 864e5, minPeople: 2, maxPeople: 2 });
ok(ev.status === 200 && ev.json.myStatus === 'going', 'creator auto-going');
const r1 = await users[0].c(`/events/${ev.json.id}/rsvp`, 'POST', { status: 'going' });
ok(r1.json.status === 'going' && r1.json.event.status === 'confirmed', 'second going -> confirmed (min 2)');
const r2 = await users[1].c(`/events/${ev.json.id}/rsvp`, 'POST', { status: 'going' });
ok(r2.json.status === 'waitlist', 'third going -> waitlist (max 2)');
await users[0].c(`/events/${ev.json.id}/rsvp`, 'POST', { status: 'no' });
const d = await admin(`/events/${ev.json.id}`);
ok(d.json.rsvps.find((r) => r.userId === users[1].id)?.status === 'going', 'waitlisted promoted when spot frees');

// date poll lock
const poll = await admin('/events', 'POST', { title: 'Кино', dateOptions: [Date.now() + 2 * 864e5, Date.now() + 3 * 864e5] });
ok(poll.json.startsAt === null && poll.json.dateOptions.length === 2, 'date poll created');
const opt = poll.json.dateOptions[1].id;
await users[2].c(`/events/${poll.json.id}/date-votes`, 'POST', { votes: { [opt]: 'yes' } });
await users[0].c(`/events/${poll.json.id}/date-votes`, 'POST', { votes: { [opt]: 'maybe' } });
const locked = await admin(`/events/${poll.json.id}/lock-date`, 'POST', { optionId: opt });
ok(locked.json.startsAt === poll.json.dateOptions[1].startsAt, 'date locked');
ok(locked.json.rsvps.find((r) => r.userId === users[2].id)?.status === 'going', 'yes-voter auto going');
ok(locked.json.rsvps.find((r) => r.userId === users[0].id)?.status === 'maybe', 'maybe-voter auto maybe');

// nudge throttle
ok((await admin(`/events/${poll.json.id}/nudge`, 'POST', {})).status === 200, 'nudge works');
ok((await admin(`/events/${poll.json.id}/nudge`, 'POST', {})).status === 400, 'second nudge throttled');

// money: 10.00 split 3 ways -> 3.34/3.33/3.33, then settle
const before = (await admin('/money')).json.net;
const x = await admin('/expenses', 'POST', { amountCents: 1000, description: 'Пица', participantIds: [1, users[0].id, users[1].id] });
ok(x.status === 200, 'expense added');
const m = (await admin('/money')).json;
const exp = m.expenses.find((e) => e.id === x.json.id);
ok(exp.shares.reduce((a, s) => a + s.cents, 0) === 1000, 'shares add up to total');
const owe = m.transfers.find((t) => t.from === users[0].id && t.to === 1);
ok(!!owe, 'transfer user0 -> admin suggested');
if (owe) {
  await users[0].c('/settlements', 'POST', { toUserId: 1, amountCents: owe.cents });
  const m2 = (await admin('/money')).json;
  ok(!m2.transfers.find((t) => t.from === users[0].id && t.to === 1), 'settled transfer disappears');
}
ok(Object.values(m.net).reduce((a, b) => a + b, 0) === 0, 'balances sum to zero');

// csrf: wrong origin rejected
const bad = await fetch(`${BASE}/api/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
ok(bad.status === 403, 'cross-origin POST rejected');

// availability + stats + places + calendar feed
ok((await users[0].c('/availability', 'PUT', { items: [{ day: '2027-01-02', status: 'free' }] })).status === 200, 'availability set');
ok((await admin('/stats')).status === 200, 'stats');
const pl = await admin('/places');
ok(pl.status === 200 && Array.isArray(pl.json.places), `places (${pl.json.places.length})`);
const me = (await admin('/bootstrap')).json.user;
const cal = await fetch(`${BASE}/cal/${me.calToken}.ics`).then((r) => r.text());
ok(cal.includes('BEGIN:VCALENDAR') && cal.includes('Боулинг'), 'calendar feed contains plans');

console.log(failures ? `\n${failures} FAILED` : '\nall API checks passed');
process.exit(failures ? 1 : 0);
