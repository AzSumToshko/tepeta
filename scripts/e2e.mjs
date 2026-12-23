// End-to-end smoke test: drives the real UI in headless Chromium against a running server.
// Usage: node scripts/e2e.mjs [baseUrl] [screenshotDir]
// Expects a FRESH database (it runs first-time setup).
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] || 'http://localhost:3100';
const SHOTS = process.argv[3] || join(process.env.TEMP || '/tmp', 'hg-shots');
mkdirSync(SHOTS, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || 'chrome',
  // CI runners have no GPU: let MapLibre use software WebGL
  args: process.env.CI ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] : [],
});
const mkCtx = () => browser.newContext({ ...devices['iPhone 13'], locale: 'bg-BG', timezoneId: 'Europe/Sofia' });

function watch(page, who) {
  page.on('pageerror', (e) => errors.push(`[${who}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|openfreemap|favicon|ERR_INTERNET|net::/.test(m.text())) errors.push(`[${who}] console: ${m.text()}`); });
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
const step = (s) => console.log(`• ${s}`);
const api = (page, path, method = 'GET', body) => page.evaluate(async ([p, m, b]) => {
  const r = await fetch(`/api${p}`, { method: m, headers: b ? { 'Content-Type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}, [path, method, body]);

// ---------- admin: first-time setup ----------
const a = await (await mkCtx()).newPage();
watch(a, 'admin');
await a.goto(BASE);
step('setup screen');
await a.waitForSelector('form');
await shot(a, '01-setup');
const inputs = a.locator('form input');
await inputs.nth(0).fill('Самуил');
await inputs.nth(1).fill('samuil');
await inputs.nth(2).fill('secret123');
await a.locator('form button.btn-primary').click();
await a.waitForSelector('.shell');
step('logged in as admin');

// invite link
const inv = await api(a, '/admin/invites', 'POST', { maxUses: 10, days: 7, note: 'Тест' });
if (inv.status !== 200) throw new Error(`invite failed ${JSON.stringify(inv)}`);
await a.goto(`${BASE}/#/admin`);
await a.waitForSelector('.card');
await shot(a, '02-admin');

// ---------- create an event via UI ----------
await a.goto(`${BASE}/#/new`);
await a.waitForSelector('.chips .chip');
await a.locator('.chips .chip').nth(1).click(); // Ice skating template
await a.locator('.chips .chip', { hasText: /Съб|Sat/ }).first().click();
await a.locator('summary, button', { hasText: /Още опции|More options/ }).first().click();
await a.locator('input[type=number]').first().fill('3');
await shot(a, '03-new-event');
await a.locator('button.btn-primary.btn-lg').click();
await a.waitForURL(/#\/event\/\d+/);
await a.waitForSelector('.rsvp');
const eventId = a.url().match(/event\/(\d+)/)[1];
step(`event ${eventId} created`);
await shot(a, '04-event');

// date poll via API + spontaneous
await api(a, '/events', 'POST', { title: 'Кино', emoji: '🎬', dateOptions: [Date.now() + 3 * 864e5, Date.now() + 4 * 864e5] });
await api(a, '/polls', 'POST', { question: 'Какво в събота?', options: ['Боулинг', 'Кино', 'Караоке'] });

// ---------- friend joins via invite ----------
const bctx = await mkCtx();
const b = await bctx.newPage();
watch(b, 'friend');
await b.goto(`${BASE}/#/invite/${inv.json.code}`);
await b.waitForSelector('form');
await shot(b, '05-invite');
const bi = b.locator('form input');
await bi.nth(0).fill('Иван');
await bi.nth(1).fill('ivan');
await bi.nth(2).fill('secret123');
await b.locator('form button.btn-primary').click();
await b.waitForURL(/#\/install/);
await b.waitForSelector('details');
await shot(b, '06-install-welcome');
step('friend joined');

await b.goto(`${BASE}/#/`);
await b.waitForSelector('.event-card');
await shot(b, '07-home-friend');
await b.goto(`${BASE}/#/event/${eventId}`);
await b.waitForSelector('.rsvp');
await b.locator('.rsvp button').first().click();
await b.waitForSelector('.rsvp button.on');
await b.locator('.composer input').last().fill('Идвам! Кой кара кола?');
await b.locator('.composer .send').last().click();
await b.waitForSelector('.msg .bubble');
step('friend RSVPed + chatted');

// date poll vote
const evs = await api(b, '/events');
const poll = evs.json.find((e) => e.title === 'Кино');
await b.goto(`${BASE}/#/event/${poll.id}`);
await b.waitForSelector('button[aria-label="yes"]');
await b.locator('button[aria-label="yes"]').first().click();
await shot(b, '08-date-poll');

// admin sees update live
await a.goto(`${BASE}/#/event/${eventId}`);
await a.waitForSelector('.msg .bubble');
await shot(a, '09-event-admin');

// ---------- other pages ----------
for (const [route, name] of [['/', '10-home'], ['/places', '11-places'], ['/free', '12-free'], ['/polls', '13-polls'], ['/money', '14-money'], ['/crew', '15-crew'], ['/me', '16-me'], ['/inbox', '17-inbox'], ['/more', '18-more']]) {
  await a.goto(`${BASE}/#${route}`);
  await a.waitForSelector('main.page, .map-page');
  await a.waitForTimeout(700);
  await shot(a, name);
  step(`page ${route}`);
}
// free day toggle + expense
await a.goto(`${BASE}/#/free`);
await a.waitForSelector('.avail-toggle button');
await a.locator('.avail-toggle button').nth(6).click();
await a.waitForTimeout(300);
const ex = await api(a, '/expenses', 'POST', { amountCents: 3000, description: 'Билети', participantIds: [1, 2], eventId: Number(eventId) });
if (ex.status !== 200) errors.push(`expense failed ${JSON.stringify(ex)}`);
await a.goto(`${BASE}/#/money`);
await a.waitForSelector('main.page .card');
await a.waitForTimeout(400);
await shot(a, '19-money-filled');
// places map
await a.goto(`${BASE}/#/places`);
await a.waitForSelector('.map-page canvas');
await a.waitForTimeout(2500);
await shot(a, '20-map');

// manifest + sw sanity
const man = await api(a, '/../manifest.webmanifest');
const sw = await a.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
console.log(`manifest: ${man.status} ${man.json?.name} | service worker registered: ${sw}`);
const ics = await a.evaluate(async (id) => (await fetch(`/api/events/${id}/ics`)).text(), eventId);
if (!ics.includes('BEGIN:VEVENT')) errors.push('ics missing VEVENT');

await browser.close();
console.log(`\nscreenshots: ${SHOTS}`);
if (errors.length) { console.log('\nERRORS:\n' + errors.join('\n')); process.exit(1); }
console.log('✅ e2e passed with no browser errors');
