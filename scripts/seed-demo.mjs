// Seeds a FRESH database with realistic demo data via the public API (for screenshots / manual testing).
// Usage: node scripts/seed-demo.mjs http://localhost:3100
const BASE = process.argv[2] || 'http://localhost:3100';
function client() {
  let cookie = '';
  return async (path, method = 'GET', body) => {
    const r = await fetch(`${BASE}/api${path}`, { method, headers: { 'Content-Type': 'application/json', cookie, Origin: BASE }, body: body ? JSON.stringify(body) : (method === 'GET' ? undefined : '{}') });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`);
    return j;
  };
}
const day = 864e5;
const at = (d, h, m = 0) => { const x = new Date(Date.now() + d * day); x.setHours(h, m, 0, 0); return x.getTime(); };

const admin = client();
await admin('/setup', 'POST', { username: 'samuil', displayName: 'Самуил', password: 'secret123', lang: 'bg' });
await admin('/me', 'PATCH', { emoji: '🦊', color: '#FF5A3D', birthday: '12-27' });
const friends = [['ivan', 'Иван', '🐼', '#4F46E5'], ['maria', 'Мария', '🦄', '#DB2777'], ['georgi', 'Георги', '🐯', '#D97706'], ['petya', 'Петя', '🐙', '#12945F'], ['niki', 'Ники', '🐸', '#0EA5E9'], ['dani', 'Дани', '🦉', '#7C3AED']];
const cs = [];
for (const [u, name, emoji, color] of friends) {
  const { code } = await admin('/admin/invites', 'POST', { maxUses: 1 });
  const c = client();
  const r = await c(`/invites/${code}/redeem`, 'POST', { username: u, displayName: name, password: 'secret123' });
  await c('/me', 'PATCH', { emoji, color });
  cs.push({ c, id: r.user.id });
}
const e1 = await admin('/events', 'POST', { title: 'Пързалка на Главната', emoji: '⛸️', placeId: 'ice-park-plovdiv', locationText: 'Ice Park, Централен площад', startsAt: at(3, 18), minPeople: 4, costNote: '~13 € с кънки', description: 'Събота вечер на леда, после греяно вино на Коледния базар 🎄' });
for (const [i, st] of [[0, 'going'], [1, 'going'], [2, 'maybe'], [3, 'no']]) await cs[i].c(`/events/${e1.id}/rsvp`, 'POST', { status: st });
await cs[0].c(`/events/${e1.id}/comments`, 'POST', { body: 'Идвам! Някой с кола от Тракия?' });
await admin(`/events/${e1.id}/comments`, 'POST', { body: 'Аз карам, имам 3 места 🚗' });
await admin(`/events/${e1.id}/rides`, 'POST', { seats: 3, fromText: 'Тракия, до Lidl', departNote: 'тръгвам 17:30' });
await cs[0].c(`/events/${e1.id}/rides/1/join`, 'POST');
const e2 = await admin('/events', 'POST', { title: 'Кино – новия Dune', emoji: '🎬', dateOptions: [at(5, 20), at(6, 19, 30), at(7, 21)] });
const opts = (await admin(`/events/${e2.id}`)).dateOptions;
await cs[0].c(`/events/${e2.id}/date-votes`, 'POST', { votes: { [opts[0].id]: 'yes', [opts[1].id]: 'maybe' } });
await cs[1].c(`/events/${e2.id}/date-votes`, 'POST', { votes: { [opts[0].id]: 'yes' } });
await cs[2].c('/events', 'POST', { kind: 'spontaneous', title: 'Бира в Капана?', emoji: '🍻', startsAt: Date.now() + 90 * 60_000, locationText: 'Капана' });
const e4 = await cs[1].c('/events', 'POST', { title: 'Боулинг турнир', emoji: '🎳', placeId: 'excalibur-bowling', locationText: 'Боулинг Ескалибур', startsAt: at(9, 19), maxPeople: 8 });
await cs[3].c(`/events/${e4.id}/rsvp`, 'POST', { status: 'going' });
await admin('/expenses', 'POST', { amountCents: 6500, description: 'Билети за пързалката', participantIds: [1, cs[0].id, cs[1].id, cs[2].id, cs[3].id], eventId: e1.id });
await cs[0].c('/expenses', 'POST', { amountCents: 2400, description: 'Пица', participantIds: [1, cs[0].id, cs[4].id] });
await admin('/polls', 'POST', { question: 'Какво в неделя?', options: [{ label: 'Боулинг' }, { label: 'Ескейп стая' }, { label: 'Разходка по тепетата' }] });
const polls = await admin('/polls');
await cs[0].c(`/polls/${polls[0].id}/vote`, 'POST', { optionIds: [polls[0].options[0].id] });
await cs[1].c(`/polls/${polls[0].id}/vote`, 'POST', { optionIds: [polls[0].options[1].id, polls[0].options[0].id] });
const places = (await admin('/places')).places;
for (const [i, pid] of [[0, places[3].id], [1, places[3].id], [2, places[10].id]]) await cs[i].c(`/places/${pid}/wish`, 'POST');
const days = [0, 1, 2, 3, 4, 5].map((d) => new Date(Date.now() + d * day).toLocaleDateString('en-CA', { timeZone: 'Europe/Sofia' }));
await admin('/availability', 'PUT', { items: [{ day: days[2], status: 'free' }, { day: days[3], status: 'evening' }] });
for (const [i, d, s] of [[0, 2, 'free'], [1, 2, 'free'], [2, 3, 'free'], [3, 2, 'evening'], [4, 5, 'busy']]) await cs[i].c('/availability', 'PUT', { day: days[d], status: s });
console.log('seeded: admin samuil / secret123, friends ivan…dani / secret123');
