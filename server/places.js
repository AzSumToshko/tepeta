// Curated Plovdiv places dataset (data/places.json), reloaded when the file changes.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './config.js';

const FILE = join(ROOT, 'data', 'places.json');
let cache = { mtime: 0, list: [], byId: new Map() };

export function getPlaces() {
  if (!existsSync(FILE)) return [];
  const mtime = statSync(FILE).mtimeMs;
  if (mtime !== cache.mtime) {
    try {
      const list = JSON.parse(readFileSync(FILE, 'utf8'));
      cache = { mtime, list, byId: new Map(list.map((p) => [p.id, p])) };
    } catch (e) {
      console.error('[places] failed to parse places.json:', e.message);
    }
  }
  return cache.list;
}

export function getPlace(id) {
  getPlaces();
  return cache.byId.get(id) || null;
}
