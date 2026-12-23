// Visual check: logs in and screenshots every screen in light + dark (mobile) and a few on desktop.
// Usage: node scripts/shots.mjs http://localhost:3100 [outDir] [routes,comma,separated]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] || 'http://localhost:3100';
const OUT = process.argv[3] || join(process.env.TEMP || '/tmp', 'tepeta-shots');
const only = process.argv[4]?.split(',');
mkdirSync(OUT, { recursive: true });
const ROUTES = [
  ['home', '/'], ['event', '/event/1'], ['poll-event', '/event/2'], ['places', '/places'], ['place', '/place/ice-park-plovdiv'], ['new', '/new'],
  ['free', '/free'], ['polls', '/polls'], ['money', '/money'], ['crew', '/crew'], ['more', '/more'], ['me', '/me'], ['admin', '/admin'],
  ['install', '/install'], ['inbox', '/inbox'],
].filter(([n]) => !only || only.includes(n));

const errors = [];
const browser = await chromium.launch({ channel: 'chrome' });
async function run(theme, viewport, suffix, routes) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600, locale: 'bg-BG', timezoneId: 'Europe/Sofia', colorScheme: theme });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`[${theme}${suffix}] ${p.url()} pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|tiles\.openfreemap|favicon|net::/.test(m.text())) errors.push(`[${theme}${suffix}] ${p.url()} console: ${m.text()}`); });
  await p.goto(BASE);
  await p.evaluate(async () => {
    await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'samuil', password: 'secret123' }) });
    localStorage.setItem('theme', 'auto');
  });
  for (const [name, route] of routes) {
    await p.goto(`${BASE}/#${route}`);
    await p.reload();
    await p.waitForSelector('main, .map-page', { timeout: 15000 }).catch(() => errors.push(`[${theme}${suffix}] ${route}: no main`));
    await p.waitForTimeout(/places|place/.test(name) ? 3500 : 900);
    await p.screenshot({ path: join(OUT, `${name}-${theme}${suffix}.png`), fullPage: !/places|place/.test(name) });
  }
  await ctx.close();
}
await run('light', { width: 390, height: 844 }, '', ROUTES);
await run('dark', { width: 390, height: 844 }, '', ROUTES);
await run('light', { width: 1366, height: 860 }, '-desktop', ROUTES.filter(([n]) => ['home', 'event', 'places', 'place'].includes(n)));
await browser.close();
console.log(`screenshots in ${OUT}`);
if (errors.length) { console.log(`ERRORS:\n${[...new Set(errors)].join('\n')}`); process.exit(1); }
console.log('no browser errors');
