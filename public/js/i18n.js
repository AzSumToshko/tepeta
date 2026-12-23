// UI strings are written in English in the code; this maps them to Bulgarian.
import { emit } from './api.js';
import { BG as BG_BASE } from './i18n-bg.js';
import { BG as BG_CORE } from './i18n/bg-core.js';
import { BG as BG_A } from './i18n/bg-a.js';
import { BG as BG_B } from './i18n/bg-b.js';

const BG = { ...BG_BASE, ...BG_CORE, ...BG_A, ...BG_B };

let current = 'bg';
export const lang = () => current;
export function setLang(l) {
  const next = l === 'en' ? 'en' : 'bg';
  localStorage.setItem('lang', next);
  document.documentElement.lang = next;
  if (next !== current) { current = next; emit('lang', next); }
}

export function t(s, vars) {
  let out = current === 'bg' ? (BG[s] ?? s) : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return out;
}

/** Plural helper: t('{n} going') style with simple one/many forms */
export function tn(n, one, many) {
  return t(n === 1 ? one : many, { n });
}
