// Copies browser libraries from node_modules into public/vendor so the front end runs
// with zero build step (plain ES modules), and generates the icon module from Lucide.
import { cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'vendor');

if (!existsSync(join(nm, 'htm'))) {
  console.log('[vendor] node_modules missing, skipping');
  process.exit(0);
}
mkdirSync(join(out, 'maplibre'), { recursive: true });
mkdirSync(join(out, 'fonts'), { recursive: true });

cpSync(join(nm, 'htm/preact/standalone.module.js'), join(out, 'preact-htm.js'));

// MapLibre GL (v6, ESM): the worker is auto-detected next to the main module.
for (const f of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']) {
  cpSync(join(nm, 'maplibre-gl/dist', f), join(out, 'maplibre', f));
}

// Inter (variable) – latin + cyrillic subsets
for (const sub of ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']) {
  cpSync(join(nm, `@fontsource-variable/inter/files/inter-${sub}-wght-normal.woff2`), join(out, 'fonts', `inter-${sub}.woff2`));
}

// Lucide icons -> one small ES module with only the icons we use
const ICONS = [
  'house', 'map', 'plus', 'calendar-check', 'calendar-days', 'calendar', 'calendar-plus', 'calendar-clock', 'menu', 'user', 'users', 'user-plus',
  'bell', 'bell-ring', 'bell-off', 'search', 'sliders-horizontal', 'x', 'check', 'chevron-right', 'chevron-left', 'chevron-down', 'chevron-up',
  'arrow-left', 'arrow-right', 'share-2', 'ellipsis', 'map-pin', 'navigation', 'locate-fixed', 'layers', 'dices', 'clock', 'car',
  'shopping-basket', 'wallet', 'message-circle', 'send', 'pencil', 'trash-2', 'copy', 'repeat', 'ban', 'circle-check', 'circle-x',
  'circle-help', 'hourglass', 'flame', 'star', 'heart', 'phone', 'globe', 'route', 'compass', 'sun', 'moon', 'cloud', 'cloud-rain',
  'snowflake', 'clapperboard', 'key-round', 'mic-vocal', 'gamepad-2', 'mountain', 'mountain-snow', 'trophy', 'waves', 'tent', 'trees',
  'footprints', 'landmark', 'drama', 'martini', 'utensils', 'shopping-bag', 'circle-dot', 'crosshair', 'activity', 'sparkles',
  'chart-column', 'vote', 'settings', 'shield', 'log-out', 'download', 'smartphone', 'monitor', 'info', 'triangle-alert', 'gift', 'cake',
  'party-popper', 'coins', 'receipt', 'hand-coins', 'arrow-right-left', 'banknote', 'bike', 'ticket', 'list', 'filter', 'refresh-cw',
  'link', 'lock', 'eye', 'zap', 'timer', 'badge-check', 'medal', 'crown', 'inbox', 'palette', 'languages', 'key-square', 'square-pen',
  'house-plus', 'thumbs-up', 'circle-dashed', 'sun-moon', 'external-link', 'messages-square', 'sunset', 'beer', 'coffee', 'pizza',
  'film', 'gamepad', 'umbrella', 'moon-star', 'list-checks', 'circle-plus', 'minus', 'mail', 'store', 'building-2', 'dumbbell', 'cloud-sun', 'cloud-fog', 'cloud-drizzle', 'cloud-lightning', 'image', 'maximize-2', 'house-wifi', 'user-round', 'calendar-x', 'circle-user', 'party-popper', 'hand-heart', 'scan-line', 'clock-3', 'euro', 'tag', 'bookmark', 'bookmark-check', 'plus-circle', 'messages-square', 'rotate-ccw', 'stretch-horizontal',
];
const icons = {};
for (const name of ICONS) {
  const svg = readFileSync(join(nm, 'lucide-static/icons', `${name}.svg`), 'utf8');
  icons[name] = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>[\s\S]*$/, '').replace(/\s*\n\s*/g, '').trim();
}
writeFileSync(join(out, 'icons.js'), `// Generated from lucide-static (ISC license) by scripts/vendor.js\nexport const ICONS = ${JSON.stringify(icons)};\n`);

console.log(`[vendor] copied preact+htm, maplibre-gl, Inter; generated ${ICONS.length} icons`);
