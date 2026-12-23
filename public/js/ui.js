// Design-system components, shared state, hooks and helpers.
import { html, render, useState, useEffect, useRef, useCallback } from '../vendor/preact-htm.js';
import { ICONS } from '../vendor/icons.js';
import { api, on } from './api.js';
import { t } from './i18n.js';

// ---------- global store ----------
export const store = { boot: null, me: null, users: [], route: { name: 'home', params: {}, query: {} }, unread: 0, installEvt: null };
const subs = new Set();
let version = 0;
export function setStore(patch) { Object.assign(store, patch); version++; for (const f of subs) f(); }
export function useStore() {
  const [, force] = useState(0);
  const seen = useRef(version);
  seen.current = version;
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    if (seen.current !== version) f(); // store changed between render and this deferred effect
    return () => subs.delete(f);
  }, []);
  return store;
}
export const userOf = (id) => store.users.find((u) => u.id === id) || { id, displayName: '?', emoji: '👤', color: '#8A91A0' };
export const isAdmin = () => store.me?.role === 'admin';
export async function refreshUsers() {
  try { setStore({ users: await api.get('/users') }); } catch {}
}

// ---------- theme ----------
const mq = matchMedia('(prefers-color-scheme: dark)');
export const themePref = () => localStorage.getItem('theme') || 'auto';
export const currentTheme = () => document.documentElement.dataset.theme || 'dark';
export function applyTheme(pref = themePref()) {
  localStorage.setItem('theme', pref);
  const theme = pref === 'auto' ? (mq.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0A0D16' : '#F5F6F8');
  window.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}
mq.addEventListener?.('change', () => { if (themePref() === 'auto') applyTheme('auto'); });

// ---------- data hook ----------
/** Fetches `path`; re-fetches when any of `liveTypes` SSE events arrive (optionally filtered). */
export function useData(path, liveTypes = [], filter = null) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const pathRef = useRef(path);
  pathRef.current = path;
  const load = useCallback(async () => {
    if (!pathRef.current) return;
    try {
      const data = await api.get(pathRef.current);
      setState({ data, error: null, loading: false });
    } catch (error) {
      setState((s) => ({ ...s, error, loading: false }));
    }
  }, []);
  useEffect(() => { setState((s) => ({ ...s, loading: true })); load(); }, [path]);
  useEffect(() => {
    const offs = [...liveTypes.map((tp) => on(`live:${tp}`, (d) => { if (!filter || filter(d)) load(); })), on('live:resync', load), on('push', load)];
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { offs.forEach((f) => f()); document.removeEventListener('visibilitychange', vis); };
  }, [path]);
  return { ...state, reload: load, setData: (data) => setState((s) => ({ ...s, data })) };
}

// ---------- navigation ----------
export function go(path) { if (location.hash !== `#${path}`) location.hash = path; }
let navDepth = 0;
window.addEventListener('hashchange', () => { navDepth++; });
/** Go back within the app if we navigated here, otherwise to `fallback`. */
export function back(fallback = '/') { if (navDepth > 0) history.back(); else go(fallback); }

// ---------- icons ----------
export function Icon({ name, size = 20, stroke = 1.9, class: cls = '', style }) {
  return html`<svg class=${`i ${cls}`} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${stroke}
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style=${style} dangerouslySetInnerHTML=${{ __html: ICONS[name] || ICONS['circle-help'] }}></svg>`;
}
/** Raw SVG string (for map markers etc.). */
export function iconSvg(name, { size = 24, stroke = 2, color = 'currentColor' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

// ---------- toasts ----------
let toastHost = null;
export function toast(msg, type = 'ok', ms = 2600) {
  if (!toastHost) { toastHost = document.createElement('div'); toastHost.className = 'toasts'; document.body.appendChild(toastHost); }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = iconSvg(type === 'error' ? 'circle-x' : 'circle-check', { size: 18 });
  el.firstChild.classList.add('i');
  el.append(document.createTextNode(msg));
  toastHost.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .2s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, ms);
}
export function errToast(e) { toast(errText(e), 'error', 3500); }

const ERRORS = {
  offline: 'You are offline', wrong_credentials: 'Wrong username or password', too_many_attempts: 'Too many attempts, try later',
  username_taken: 'Username is taken', username_invalid: 'Username: 2–32 latin letters, digits, . _ -', password_too_short: 'Password must be at least 6 characters',
  invite_invalid: 'This invite link is invalid or expired', date_required: 'Pick a date', nudged_recently: 'Already nudged recently — give them time',
  ride_full: 'That car is full', already_claimed: 'Someone already took that', wrong_password: 'Current password is wrong',
  need_two_options: 'Add at least two options', poll_closed: 'This poll is closed', participants_required: 'Pick who shares the cost',
  title_required: 'Give it a title', event_cancelled: 'This plan was cancelled', shares_mismatch: 'Shares must add up to the total',
};
export const errText = (e) => t(ERRORS[e?.code] || 'Something went wrong') + (ERRORS[e?.code] ? '' : ` (${e?.code || e?.message || '?'})`);

// ---------- sheets (bottom sheet on mobile, dialog on desktop) ----------
/**
 * openSheet((close) => vnode, { title }) — returns close().
 * Drag the handle/header down to dismiss. Closes on hash navigation and Escape.
 */
export function openSheet(renderFn, { title = null } = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('hashchange', close);
    window.removeEventListener('keydown', onKey);
    host.firstElementChild?.classList.add('closing');
    setTimeout(() => { render(null, host); host.remove(); document.body.style.overflow = prevOverflow; }, 170);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('hashchange', close);
  window.addEventListener('keydown', onKey);

  const Wrapper = () => {
    const sheetRef = useRef(null);
    const drag = useRef(null);
    const down = (e) => { if (e.target.closest('button, a, input')) return; drag.current = { y: e.clientY, dy: 0 }; e.currentTarget.setPointerCapture?.(e.pointerId); sheetRef.current.style.transition = 'none'; };
    const move = (e) => {
      if (!drag.current) return;
      drag.current.dy = Math.max(0, e.clientY - drag.current.y);
      sheetRef.current.style.transform = `translateY(${drag.current.dy}px)`;
    };
    const up = () => {
      if (!drag.current) return;
      const { dy } = drag.current;
      drag.current = null;
      sheetRef.current.style.transition = 'transform 200ms cubic-bezier(.2,.8,.2,1)';
      if (dy > 90) { sheetRef.current.style.transform = 'translateY(100%)'; setTimeout(close, 120); } else sheetRef.current.style.transform = '';
    };
    const dragProps = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };
    return html`<div class="scrim" onClick=${(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="dialog" aria-modal="true" ref=${sheetRef}>
        <div class="sheet-handle" ...${dragProps}></div>
        ${title ? html`<div class="sheet-header" ...${dragProps}><h2>${title}</h2><button class="icon-btn filled sm" aria-label=${t('Close')} onClick=${close}><${Icon} name="x" size=${18} /></button></div>` : null}
        <div class="sheet-body">${renderFn(close)}</div>
      </div>
    </div>`;
  };
  render(html`<${Wrapper} />`, host);
  return close;
}

/** Action menu: items = [{ icon, label, onClick, danger, href, sep }] */
export function openMenu(items, { title = null } = {}) {
  return openSheet((close) => html`<div class="menu-list">
    ${items.filter(Boolean).map((it) => it.sep ? html`<div class="menu-sep"></div>`
      : it.href ? html`<a class=${`menu-item ${it.danger ? 'danger' : ''}`} href=${it.href} target=${it.external ? '_blank' : null} rel=${it.external ? 'noopener' : null} download=${it.download || null} onClick=${() => setTimeout(close, 0)}><${Icon} name=${it.icon} />${it.label}</a>`
        : html`<button class=${`menu-item ${it.danger ? 'danger' : ''}`} onClick=${() => { close(); it.onClick?.(); }}><${Icon} name=${it.icon} />${it.label}</button>`)}
  </div>`, { title });
}

export function confirmSheet(message, { ok = t('Yes'), danger = false, detail = '' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const done = (v, close) => { answered = true; close(); resolve(v); };
    openSheet((close) => {
      setTimeout(() => window.addEventListener('hashchange', () => { if (!answered) resolve(false); }, { once: true }));
      return html`<div class="col gap-4">
        <div><h2 class="t-h2">${message}</h2>${detail ? html`<p class="t-sm t-muted mt-2">${detail}</p>` : null}</div>
        <div class="btn-row">
          <button class="btn btn-secondary" onClick=${() => done(false, close)}>${t('Cancel')}</button>
          <button class=${`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick=${() => done(true, close)}>${ok}</button>
        </div>
      </div>`;
    });
  });
}

// ---------- components ----------
export function Avatar({ user, size = '', presence = false }) {
  const u = typeof user === 'number' ? userOf(user) : user || {};
  return html`<span class=${`avatar ${size}`} style=${`--c:${u.color || '#8A91A0'}`} title=${u.displayName}>${u.emoji || '👤'}${presence && u.online ? html`<i class="presence"></i>` : null}</span>`;
}

export function Avatars({ ids = [], max = 5, size = 'sm' }) {
  if (!ids.length) return null;
  return html`<div class="avatars">${ids.slice(0, max).map((id) => html`<${Avatar} user=${id} size=${size} />`)}${ids.length > max ? html`<span class="more">+${ids.length - max}</span>` : null}</div>`;
}

export function Tile({ icon, emoji, tint = 'var(--primary)', size = '', solid = false }) {
  if (emoji) return html`<span class=${`tile emoji ${size}`}>${emoji}</span>`;
  const px = { sm: 17, '': 20, lg: 24, xl: 30 }[size] ?? 20;
  return html`<span class=${`tile ${size} ${solid ? 'solid' : ''}`} style=${`--tint:${tint}`}><${Icon} name=${icon} size=${px} /></span>`;
}

export function Badge({ kind = '', icon, children }) {
  return html`<span class=${`badge ${kind ? `badge-${kind}` : ''}`}>${icon ? html`<${Icon} name=${icon} size=${13} stroke=${2.2} />` : null}${children}</span>`;
}

export function Switch({ checked, onChange, label }) {
  return html`<label class="switch" aria-label=${label}><input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.target.checked)} /><span></span></label>`;
}

export function Segmented({ value, options, onChange }) {
  return html`<div class="segmented" role="tablist">${options.map((o) => html`<button role="tab" aria-selected=${value === o.value} class=${value === o.value ? 'active' : ''} onClick=${() => onChange(o.value)}>${o.icon ? html`<${Icon} name=${o.icon} size=${16} />` : null}${o.label}</button>`)}</div>`;
}

export function Empty({ icon = 'inbox', title, children, tint }) {
  return html`<div class="empty"><${Tile} icon=${icon} tint=${tint} /><h3>${title}</h3>${children ? html`<div class="mt-2">${children}</div>` : null}</div>`;
}

export function Skeleton({ h = 76, n = 3 }) {
  return html`<div class="col gap-3">${Array.from({ length: n }, () => html`<div class="skeleton" style=${`height:${h}px`}></div>`)}</div>`;
}

export function SectionHead({ title, action }) {
  return html`<div class="section-head"><h2>${title}</h2>${action || null}</div>`;
}

/** Sticky top app bar. `back` = fallback path to show a back button. */
export function AppBar({ title, back: backTo, actions, brand = false, mobileOnly = false, titleOnScroll = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = () => ref.current?.classList.toggle('scrolled', window.scrollY > 4);
    window.addEventListener('scroll', f, { passive: true });
    f();
    return () => window.removeEventListener('scroll', f);
  }, []);
  return html`<header class=${`appbar ${mobileOnly ? 'mobile-only' : ''}`} ref=${ref}>
    <div class=${`appbar-inner ${backTo ? 'with-back' : ''}`}>
      ${backTo ? html`<button class="icon-btn" aria-label=${t('Back')} onClick=${() => back(backTo)}><${Icon} name="arrow-left" size=${22} /></button>` : null}
      ${brand ? html`<div class="appbar-brand"><img src="/icons/icon-192.png" alt="" /><b>${store.boot?.brand?.name}</b></div>` : html`<div class=${`appbar-title ${titleOnScroll ? 'on-scroll' : ''}`}>${title || ''}</div>`}
      ${actions || null}
    </div>
  </header>`;
}

export function LoadState({ q, skeleton, children }) {
  if (q.loading && !q.data) return skeleton || html`<${Skeleton} />`;
  if (q.error && !q.data) return html`<${Empty} icon="triangle-alert" tint="var(--danger)" title=${errText(q.error)}><button class="btn btn-secondary btn-sm mt-2" onClick=${q.reload}>${t('Try again')}</button><//>`;
  return children(q.data);
}
