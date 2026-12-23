import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Tiny .env loader so `npm start` works without extra packages.
const envFile = join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const dataDir = resolve(ROOT, process.env.DATA_DIR || 'storage');

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  dataDir,
  dbPath: join(dataDir, 'app.db'),
  // Public https URL of the app, e.g. https://crew.example.com (used in push + calendar links)
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
  trustProxy: process.env.TRUST_PROXY !== 'false',
  timezone: 'Europe/Sofia',
  sessionDays: 180,
};

const defaultBrand = {
  name: 'Hangout',
  shortName: 'Hangout',
  tagline: { en: 'Plans with your crew, minus the chaos.', bg: 'Планове с приятели, без хаоса.' },
  description: { en: 'Organize hangouts with your friends in Plovdiv.', bg: 'Организирайте излизания с приятели в Пловдив.' },
  colors: {
    primary: '#ff5a5f', primaryDark: '#d9434a', accent: '#ffc857', background: '#0f1020',
    surface: '#1a1b2e', text: '#f4f4f8', themeColor: '#0f1020', onPrimary: '#ffffff',
  },
};

export function loadBrand() {
  const f = join(ROOT, 'brand.json');
  if (!existsSync(f)) return defaultBrand;
  try {
    const b = JSON.parse(readFileSync(f, 'utf8'));
    return { ...defaultBrand, ...b, colors: { ...defaultBrand.colors, ...(b.colors || {}) } };
  } catch {
    return defaultBrand;
  }
}
