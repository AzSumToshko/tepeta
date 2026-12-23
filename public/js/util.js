import { t, lang } from './i18n.js';

export const TZ = 'Europe/Sofia';
export const PLOVDIV = { lat: 42.1437, lng: 24.7495 };
const locale = () => (lang() === 'en' ? 'en-GB' : 'bg-BG');

// ---------- dates ----------
export function fmt(ts, opts) {
  return new Intl.DateTimeFormat(locale(), { timeZone: TZ, ...opts }).format(new Date(ts));
}
export const fmtTime = (ts) => fmt(ts, { hour: '2-digit', minute: '2-digit' });
export const fmtDay = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtFull = (ts) => fmt(ts, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const fmtShort = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Plovdiv-local parts for a timestamp */
export function localParts(ts = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, wd: p.weekday.toLowerCase().slice(0, 3), day: `${p.year}-${p.month}-${p.day}` };
}
export const todayKey = () => localParts().day;

export function dayLabel(ts) {
  const d = localParts(ts).day;
  const today = localParts().day;
  const tomorrow = localParts(Date.now() + 864e5).day;
  if (d === today) return t('Today');
  if (d === tomorrow) return t('Tomorrow');
  return fmt(ts, { weekday: 'long' });
}

/** "Today, 26 Dec, 18:00" / "Saturday, 28 December, 18:00" without repeating the weekday */
export function whenText(ts, long = true) {
  const d = localParts(ts).day;
  const rel = d === localParts().day ? t('Today') : d === localParts(Date.now() + 864e5).day ? t('Tomorrow') : null;
  if (rel) return `${rel}, ${fmt(ts, { day: 'numeric', month: long ? 'long' : 'short', hour: '2-digit', minute: '2-digit' })}`;
  return long ? fmtFull(ts) : fmtShort(ts);
}

export function relTime(ts) {
  const diff = ts - Date.now();
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  const a = Math.abs(diff);
  if (a < 60_000) return rtf.format(0, 'second');
  if (a < 3600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
  if (a < 86400_000) return rtf.format(Math.round(diff / 3600_000), 'hour');
  return rtf.format(Math.round(diff / 86400_000), 'day');
}

// datetime-local <input> helpers (device local time ~ Plovdiv)
export function toInput(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromInput = (v) => (v ? new Date(v).getTime() : null);

/** Next occurrence (local) of weekday (0=Sun..6) at HH:MM */
export function nextWeekday(wd, hh = 19, mm = 0) {
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  let add = (wd - d.getDay() + 7) % 7;
  if (add === 0 && d.getTime() < Date.now()) add = 7;
  d.setDate(d.getDate() + add);
  return d.getTime();
}
export function todayAt(hh, mm = 0) {
  const d = new Date(); d.setHours(hh, mm, 0, 0);
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

// ---------- money ----------
export const money = (cents) => `${(cents / 100).toFixed(2).replace(/\.00$/, '')} €`;
export function parseMoney(v) {
  const n = Number(String(v).replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

// ---------- places ----------
export const CATEGORIES = {
  cinema: { i: 'clapperboard', c: '#E5452A', en: 'Cinema', bg: 'Кино' },
  'ice-skating': { i: 'snowflake', c: '#0EA5E9', en: 'Ice skating', bg: 'Пързалка' },
  bowling: { i: 'circle-dot', c: '#8B5CF6', en: 'Bowling', bg: 'Боулинг' },
  billiards: { i: 'circle-dot', c: '#16A34A', en: 'Billiards', bg: 'Билярд' },
  'escape-room': { i: 'key-round', c: '#D97706', en: 'Escape rooms', bg: 'Ескейп стаи' },
  karaoke: { i: 'mic-vocal', c: '#DB2777', en: 'Karaoke', bg: 'Караоке' },
  'board-games': { i: 'dices', c: '#CA8A04', en: 'Board games', bg: 'Настолни игри' },
  gaming: { i: 'gamepad-2', c: '#7C3AED', en: 'Gaming & VR', bg: 'Гейминг и VR' },
  climbing: { i: 'mountain', c: '#EA580C', en: 'Climbing', bg: 'Катерене' },
  trampoline: { i: 'activity', c: '#0891B2', en: 'Trampolines', bg: 'Батути' },
  karting: { i: 'car', c: '#DC2626', en: 'Karting', bg: 'Картинг' },
  paintball: { i: 'crosshair', c: '#4D7C0F', en: 'Paintball', bg: 'Пейнтбол' },
  sports: { i: 'trophy', c: '#65A30D', en: 'Sports', bg: 'Спорт' },
  swimming: { i: 'waves', c: '#0284C7', en: 'Pools & spa', bg: 'Басейни и спа' },
  outdoor: { i: 'tent', c: '#059669', en: 'Outdoor', bg: 'На открито' },
  park: { i: 'trees', c: '#16A34A', en: 'Parks', bg: 'Паркове' },
  viewpoint: { i: 'mountain-snow', c: '#B45309', en: 'Hills & views', bg: 'Тепета и гледки' },
  walk: { i: 'footprints', c: '#A16207', en: 'Walks', bg: 'Разходки' },
  museum: { i: 'landmark', c: '#6D28D9', en: 'Museums', bg: 'Музеи' },
  culture: { i: 'drama', c: '#BE185D', en: 'Theatre & culture', bg: 'Театър и култура' },
  nightlife: { i: 'martini', c: '#9333EA', en: 'Nightlife', bg: 'Нощен живот' },
  food: { i: 'utensils', c: '#EA580C', en: 'Food & drinks', bg: 'Храна и напитки' },
  mall: { i: 'shopping-bag', c: '#64748B', en: 'Malls', bg: 'Молове' },
  daytrip: { i: 'route', c: '#0D9488', en: 'Day trips', bg: 'Екскурзии' },
};
export const catLabel = (id) => (CATEGORIES[id] ? CATEGORIES[id][lang() === 'en' ? 'en' : 'bg'] : id);
export const catIcon = (id) => CATEGORIES[id]?.i || 'map-pin';
export const catColor = (id) => CATEGORIES[id]?.c || '#E5452A';
export const pName = (p) => (p ? (lang() === 'en' ? p.name.en || p.name.bg : p.name.bg || p.name.en) : '');
export const pText = (o) => (o ? (lang() === 'en' ? o.en || o.bg : o.bg || o.en) || '' : '');

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

function inSeason(p, day /* YYYY-MM-DD */) {
  if (!p.seasonal) return true;
  const md = day.slice(5);
  const { from, to } = p.seasonal;
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

/** Is place open at a Plovdiv-local weekday index + minute-of-day? */
export function openAt(p, wdIdx, minute, day) {
  if (day && !inSeason(p, day)) return false;
  if (!p.hours) return true;
  for (const [o, c] of p.hours[DAYS[wdIdx]] || []) {
    const a = toMin(o); let b = toMin(c);
    if (b <= a) b += 1440; // closes after midnight
    if (minute >= a && minute < b) return true;
  }
  // Spill-over from the previous day's late-night interval
  for (const [o, c] of p.hours[DAYS[(wdIdx + 6) % 7]] || []) {
    const a = toMin(o); const b = toMin(c);
    if (b <= a && minute < b) return true;
  }
  return false;
}

const wdIndexOf = (wd) => DAYS.indexOf(wd);

export function isOpenNow(p) {
  const n = localParts();
  return openAt(p, wdIndexOf(n.wd), n.h * 60 + n.mi, n.day);
}

/** Open at any point from `fromMin` (default 18:00) onward on the given local day offset (0=today) */
export function openAfter(p, fromMin = 18 * 60, dayOffset = 0) {
  const n = localParts(Date.now() + dayOffset * 864e5);
  if (!inSeason(p, n.day)) return false;
  if (!p.hours) return true;
  const wd = wdIndexOf(n.wd);
  for (const [o, c] of p.hours[DAYS[wd]] || []) {
    let b = toMin(c); const a = toMin(o);
    if (b <= a) b += 1440;
    if (b > fromMin + 30) return true; // open at least 30 min after the threshold
  }
  return false;
}

export function openOnDay(p, dayOffset = 0) {
  const n = localParts(Date.now() + dayOffset * 864e5);
  if (!inSeason(p, n.day)) return false;
  if (!p.hours) return true;
  return (p.hours[n.wd] || []).length > 0;
}

/** Human status like "Open · until 22:00" / "Closed · opens 10:00" */
export function hoursStatus(p) {
  const n = localParts();
  if (!inSeason(p, n.day)) return { open: false, text: t('Out of season') };
  if (!p.hours) return { open: true, text: t('Always open') };
  const open = isOpenNow(p);
  const today = p.hours[n.wd] || [];
  const minute = n.h * 60 + n.mi;
  if (open) {
    const yest = p.hours[DAYS[(wdIndexOf(n.wd) + 6) % 7]] || [];
    const cur = today.find(([o, c]) => { const a = toMin(o); let b = toMin(c); if (b <= a) b += 1440; return minute >= a && minute < b; })
      || yest.find(([o, c]) => toMin(c) <= toMin(o) && minute < toMin(c));
    return { open: true, text: cur ? `${t('Open')} · ${t('until')} ${cur[1]}` : t('Open') };
  }
  const next = today.find(([o]) => toMin(o) > minute);
  if (next) return { open: false, text: `${t('Closed')} · ${t('opens')} ${next[0]}` };
  for (let i = 1; i <= 7; i++) {
    const wd = DAYS[(wdIndexOf(n.wd) + i) % 7];
    const iv = p.hours[wd] || [];
    if (iv.length) return { open: false, text: `${t('Closed')} · ${t('opens')} ${i === 1 ? t('tomorrow') : t(wd)} ${iv[0][0]}` };
  }
  return { open: false, text: t('Closed') };
}

export function weekHours(p) {
  if (!p.hours) return null;
  return ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => ({
    d, text: (p.hours[d] || []).length ? p.hours[d].map(([a, b]) => `${a}–${b}`).join(', ') : t('closed'),
  }));
}

export function distanceKm(a, b) {
  const R = 6371; const toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat); const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const fmtKm = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`);

export const mapsLink = (lat, lng, name = '') =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name ? `${name} ${lat},${lng}` : `${lat},${lng}`)}`;
export const directionsLink = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
export const wazeLink = (lat, lng) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;

// ---------- weather (Open-Meteo, free, no key) ----------
const WMO = (c) => (c === 0 ? 'sun' : c <= 2 ? 'cloud-sun' : c === 3 ? 'cloud' : c <= 48 ? 'cloud-fog' : c <= 57 ? 'cloud-drizzle' : c <= 67 ? 'cloud-rain' : c <= 77 ? 'snowflake' : c <= 82 ? 'cloud-rain' : c <= 86 ? 'snowflake' : 'cloud-lightning');
let wxPromise = null;
export function weatherForecast() {
  const cached = JSON.parse(sessionStorage.getItem('wx') || 'null');
  if (cached && Date.now() - cached.at < 3600_000) return Promise.resolve(cached.data);
  wxPromise ||= fetch(`https://api.open-meteo.com/v1/forecast?latitude=${PLOVDIV.lat}&longitude=${PLOVDIV.lng}&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FSofia&forecast_days=16`)
    .then((r) => r.json())
    .then((data) => { sessionStorage.setItem('wx', JSON.stringify({ at: Date.now(), data })); return data; })
    .catch(() => null)
    .finally(() => { wxPromise = null; });
  return wxPromise;
}
/** Forecast for a timestamp: {emoji, temp, rain} or null if out of range */
export function weatherAt(data, ts) {
  if (!data?.hourly) return null;
  const p = localParts(ts);
  const key = `${p.day}T${String(p.h).padStart(2, '0')}:00`;
  const i = data.hourly.time.indexOf(key);
  if (i < 0) return null;
  return { icon: WMO(data.hourly.weather_code[i]), temp: Math.round(data.hourly.temperature_2m[i]), rain: data.hourly.precipitation_probability[i] ?? 0 };
}
export function weatherDay(data, day) {
  if (!data?.daily) return null;
  const i = data.daily.time.indexOf(day);
  if (i < 0) return null;
  return { icon: WMO(data.daily.weather_code[i]), max: Math.round(data.daily.temperature_2m_max[i]), min: Math.round(data.daily.temperature_2m_min[i]), rain: data.daily.precipitation_probability_max[i] ?? 0 };
}

// ---------- misc ----------
export function share({ title, text, url }) {
  if (navigator.share) return navigator.share({ title, text, url }).catch(() => {});
  return navigator.clipboard?.writeText([text, url].filter(Boolean).join('\n')).then(() => 'copied');
}
export const copy = (s) => navigator.clipboard?.writeText(s);
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export function platform() {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS) return /CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-other' : 'ios';
  if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox/.test(ua) ? 'android-firefox' : 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return 'mac-safari';
  if (/Firefox/.test(ua)) return 'desktop-firefox';
  return 'desktop';
}
export const vibrate = (ms = 12) => { try { navigator.vibrate?.(ms); } catch {} };
