import express from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config, ROOT, loadBrand } from './config.js';
import './db.js';
import { sessionMiddleware, requireUser } from './auth.js';
import { sseHandler } from './push.js';
import { core } from './api-core.js';
import { events } from './api-events.js';
import { misc, calFeed } from './api-misc.js';
import { startScheduler } from './scheduler.js';
import { HttpError } from './util.js';

const PUBLIC = join(ROOT, 'public');
const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  next();
});

app.use(express.json({ limit: '200kb' }));

// CSRF defence: mutating API calls must be JSON and (if the browser sends Origin) same-origin.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    const host = req.get('x-forwarded-host') || req.get('host');
    try { if (new URL(origin).host !== host) return res.status(403).json({ error: 'bad_origin' }); } catch { return res.status(403).json({ error: 'bad_origin' }); }
  }
  if (req.method !== 'DELETE' && !req.is('application/json')) return res.status(415).json({ error: 'json_required' });
  next();
});

app.use(sessionMiddleware);

// ---- dynamic manifest (name/colours come from brand.json) -------------------------
app.get('/manifest.webmanifest', (req, res) => {
  const b = loadBrand();
  res.type('application/manifest+json').setHeader('Cache-Control', 'no-cache');
  res.send(JSON.stringify({
    id: '/',
    name: b.name,
    short_name: b.shortName,
    description: b.description?.bg || b.description?.en,
    lang: 'bg',
    dir: 'ltr',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: b.colors.background,
    theme_color: b.colors.themeColor,
    categories: ['social', 'lifestyle', 'entertainment'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    shortcuts: [
      { name: 'Нов план / New plan', short_name: 'Нов план', url: '/#/new', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Кой е свободен? / Who\'s free?', short_name: 'Свободни', url: '/#/free', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Места / Places', short_name: 'Места', url: '/#/places', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
    share_target: { action: '/share', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
    screenshots: [
      { src: '/icons/screenshot-mobile.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow', label: 'Plans' },
    ],
  }));
});

// Web Share Target: sharing a link/text into the app opens a pre-filled "new plan".
app.get('/share', (req, res) => {
  const q = new URLSearchParams();
  for (const k of ['title', 'text', 'url']) if (req.query[k]) q.set(k, String(req.query[k]).slice(0, 1000));
  res.redirect(`/#/new?${q.toString()}`);
});

// ---- API ---------------------------------------------------------------------------
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/stream', requireUser, sseHandler);
app.use('/api', core);
app.use('/api/events', events);
app.use('/api', misc);
app.use(calFeed);
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

// ---- static front end ----------------------------------------------------------------
app.get('/sw.js', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(join(PUBLIC, 'sw.js'));
});

let indexTpl = null;
function renderIndex() {
  if (!indexTpl || process.env.NODE_ENV !== 'production') indexTpl = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
  const b = loadBrand();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return indexTpl
    .replaceAll('{{NAME}}', esc(b.name))
    .replaceAll('{{DESCRIPTION}}', esc(b.description?.bg || ''))
    .replaceAll('{{THEME}}', esc(b.colors.themeColor))
    .replaceAll('{{BG}}', esc(b.colors.background));
}
app.get(['/', '/index.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(renderIndex());
});

app.use(express.static(PUBLIC, {
  index: false,
  setHeaders(res, path) {
    // JS/CSS are revalidated (ETag) so deploys show up immediately; icons/vendor cached longer.
    if (/[\\/](vendor|icons)[\\/]/.test(path)) res.setHeader('Cache-Control', 'public, max-age=604800');
    else res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.use((req, res) => res.status(404).type('text').send('Not found'));

// ---- errors ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.code });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

app.listen(config.port, config.host, () => {
  console.log(`[server] ${loadBrand().name} listening on http://localhost:${config.port}`);
  if (!config.publicUrl) console.log('[server] tip: set PUBLIC_URL=https://your.domain for correct calendar links');
});
startScheduler();
