import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import { api, on, emit, connectLive, disconnectLive } from './api.js';
import { t, setLang, lang } from './i18n.js';
import { store, setStore, useStore, refreshUsers, go, isAdmin, toast, Icon, AppBar, Skeleton, applyTheme } from './ui.js';
import { resyncPush } from './push.js';

applyTheme();

// ---------- routing ----------
const ROUTES = [
  [/^\/?$/, 'home'], [/^\/plans$/, 'home'], [/^\/event\/(\d+)$/, 'event', ['id']], [/^\/new$/, 'new'], [/^\/edit\/(\d+)$/, 'new', ['id']],
  [/^\/places$/, 'places'], [/^\/place\/([\w-]+)$/, 'places', ['placeId']], [/^\/free$/, 'free'], [/^\/polls$/, 'polls'], [/^\/polls\/(\d+)$/, 'polls', ['id']],
  [/^\/money$/, 'money'], [/^\/crew$/, 'crew'], [/^\/me$/, 'me'], [/^\/admin$/, 'admin'], [/^\/install$/, 'install'], [/^\/inbox$/, 'inbox'],
  [/^\/more$/, 'more'], [/^\/invite\/([\w-]+)$/, 'invite', ['code']],
];
function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  for (const [re, name, keys = []] of ROUTES) {
    const m = path.match(re);
    if (m) return { name, params: Object.fromEntries(keys.map((k, i) => [k, m[i + 1]])), query: Object.fromEntries(new URLSearchParams(qs || '')) };
  }
  return { name: 'home', params: {}, query: {} };
}

const VIEWS = {
  home: () => import('./views/home.js'), event: () => import('./views/event.js'), new: () => import('./views/new-event.js'),
  places: () => import('./views/places.js'), free: () => import('./views/free.js'), polls: () => import('./views/polls.js'),
  money: () => import('./views/money.js'), crew: () => import('./views/crew.js'), me: () => import('./views/me.js'),
  admin: () => import('./views/admin.js'), install: () => import('./views/install.js'), inbox: () => import('./views/inbox.js'),
  more: () => Promise.resolve({ default: More }),
  invite: () => import('./views/auth.js').then((m) => ({ default: m.Invite })),
  auth: () => import('./views/auth.js').then((m) => ({ default: m.AuthGate })),
  'auth-force': () => import('./views/auth.js').then((m) => ({ default: m.ForcePassword })),
};

function Lazy({ name, route }) {
  const [Comp, setComp] = useState(null);
  useEffect(() => {
    let alive = true;
    setComp(null);
    VIEWS[name]().then((m) => alive && setComp(() => m.default)).catch((e) => { console.error(e); toast(t('Could not load — are you offline?'), 'error'); });
    return () => { alive = false; };
  }, [name]);
  return Comp ? html`<${Comp} route=${route} />` : html`<main class="page"><${Skeleton} /></main>`;
}

// ---------- navigation ----------
const navItems = () => [
  { href: '#/', icon: 'house', label: t('Plans'), names: ['home', 'event'] },
  { href: '#/places', icon: 'map', label: t('Places'), names: ['places'] },
  { href: '#/free', icon: 'calendar-days', label: t('Who\'s free'), names: ['free'] },
  { href: '#/polls', icon: 'chart-column', label: t('Polls'), names: ['polls'] },
  { href: '#/money', icon: 'wallet', label: t('Money'), names: ['money'] },
  { href: '#/crew', icon: 'users', label: t('Crew'), names: ['crew'] },
];
const secondaryItems = () => [
  { href: '#/inbox', icon: 'bell', label: t('Notifications'), names: ['inbox'], badge: store.unread },
  { href: '#/me', icon: 'settings', label: t('Settings'), names: ['me'] },
  { href: '#/install', icon: 'smartphone', label: t('Install app'), names: ['install'] },
  ...(isAdmin() ? [{ href: '#/admin', icon: 'shield', label: t('Admin'), names: ['admin'] }] : []),
];

function Rail({ route }) {
  const s = useStore();
  const b = s.boot.brand;
  const link = (it) => html`<a href=${it.href} class=${it.names.includes(route.name) ? 'active' : ''}>
    <${Icon} name=${it.icon} size=${20} />${it.label}${it.badge ? html`<span class="badge badge-solid count">${it.badge > 9 ? '9+' : it.badge}</span>` : null}</a>`;
  return html`<nav class="rail" aria-label=${t('Main')}>
    <div class="rail-brand"><img src="/icons/icon-192.png" alt="" /><div><b>${b.name}</b><small>${b.tagline?.[lang()] || ''}</small></div></div>
    <a href="#/new" class="btn btn-primary rail-create"><${Icon} name="plus" size=${18} />${t('New plan')}</a>
    ${navItems().map(link)}
    <div class="spacer"></div>
    ${secondaryItems().map(link)}
    <a href="#/me" class="mt-2"><span class="avatar sm" style=${`--c:${s.me.color}`}>${s.me.emoji}</span><span class="ellipsis">${s.me.displayName}</span></a>
  </nav>`;
}

function TabBar({ route }) {
  const s = useStore();
  const tabs = [
    { href: '#/', icon: 'house', label: t('Plans'), names: ['home', 'event'] },
    { href: '#/places', icon: 'map', label: t('Places'), names: ['places'] },
    null,
    { href: '#/free', icon: 'calendar-days', label: t('Free days'), names: ['free'] },
    { href: '#/more', icon: 'menu', label: t('More'), names: ['more', 'polls', 'money', 'crew', 'me', 'admin', 'install', 'inbox'], badge: s.unread },
  ];
  return html`<nav class="tabbar" aria-label=${t('Main')}><div class="tabbar-inner">
    ${tabs.map((tb) => tb
      ? html`<a href=${tb.href} class=${`tab ${tb.names.includes(route.name) ? 'active' : ''}`}><${Icon} name=${tb.icon} size=${23} stroke=${tb.names.includes(route.name) ? 2.2 : 1.8} /><span>${tb.label}</span>${tb.badge ? html`<span class="dot-badge">${tb.badge > 9 ? '9+' : tb.badge}</span>` : null}</a>`
      : html`<a href="#/new" class="tab tab-create" aria-label=${t('New plan')}><span><${Icon} name="plus" size=${24} stroke=${2.4} /></span></a>`)}
  </div></nav>`;
}

function More() {
  const s = useStore();
  const groups = [
    [
      ['#/polls', 'chart-column', '#4F46E5', t('Polls'), t('Vote on what to do next')],
      ['#/money', 'wallet', '#12945F', t('Money'), t('Split costs, see who owes whom')],
      ['#/crew', 'users', '#E5452A', t('Crew & stats'), t('Members, birthdays, leaderboard')],
    ],
    [
      ['#/inbox', 'bell', '#D97706', t('Notifications'), t('Everything you were pinged about'), s.unread],
      ['#/me', 'settings', '#64748B', t('Settings'), t('Profile, notifications, language')],
      ['#/install', 'smartphone', '#0EA5E9', t('Install & notifications guide'), t('How to install on every device')],
      ...(isAdmin() ? [['#/admin', 'shield', '#7C3AED', t('Admin'), t('Invite friends, manage accounts')]] : []),
    ],
  ];
  return html`<${AppBar} title=${t('More')} />
  <main class="page">
    <a href="#/me" class="card card-interactive row gap-3 mb-4">
      <span class="avatar lg" style=${`--c:${s.me.color}`}>${s.me.emoji}</span>
      <div class="grow"><div class="t-h3">${s.me.displayName}</div><div class="t-sm t-muted">@${s.me.username}${s.me.role === 'admin' ? ` · ${t('Admin')}` : ''}</div></div>
      <${Icon} name="chevron-right" class="t-faint" />
    </a>
    ${groups.map((items) => html`<div class="group mb-4">${items.map(([href, icon, tint, title, sub, badge]) => html`
      <a class="group-row" href=${href}>
        <span class="tile sm" style=${`--tint:${tint}`}><${Icon} name=${icon} size=${17} /></span>
        <div class="grow"><div class="t-strong">${title}</div><div class="t-xs t-muted">${sub}</div></div>
        ${badge ? html`<span class="badge badge-solid">${badge}</span>` : null}
        <${Icon} name="chevron-right" size=${18} class="chev" />
      </a>`)}</div>`)}
  </main>`;
}

function Shell() {
  const s = useStore();
  const route = s.route;
  if (s.me.mustChangePassword && route.name !== 'me') return html`<${Lazy} key="auth-force" name="auth-force" route=${route} />`;
  return html`<div class="shell">
    <${Rail} route=${route} />
    <div class="shell-main"><${Lazy} key=${route.name} name=${route.name} route=${route} /></div>
    <${TabBar} route=${route} />
  </div>`;
}

function Root() {
  const s = useStore();
  if (!s.boot) return html`<div class="boot"><img src="/icons/icon-192.png" alt="" /></div>`;
  if (!s.me) {
    if (['invite', 'install'].includes(s.route.name)) return html`<${Lazy} key=${s.route.name} name=${s.route.name} route=${s.route} />`;
    return html`<${Lazy} key="auth" name="auth" route=${s.route} />`;
  }
  return html`<${Shell} />`;
}

// ---------- boot ----------
async function refreshUnread() {
  try { const r = await api.get('/notifications'); setStore({ unread: r.unread }); } catch {}
}

export async function afterLogin(user) {
  setLang(user.lang);
  setStore({ me: user });
  connectLive();
  refreshUsers();
  refreshUnread();
  resyncPush(store.boot.vapidPublicKey);
  if (location.hash.startsWith('#/invite')) go('/');
}

export async function logout() {
  await api.post('/logout').catch(() => {});
  disconnectLive();
  try { const reg = await navigator.serviceWorker?.ready; const sub = await reg?.pushManager?.getSubscription(); await sub?.unsubscribe(); } catch {}
  for (const k of await caches.keys()) if (k.startsWith('runtime')) await caches.delete(k);
  setStore({ me: null });
  go('/');
}

async function boot() {
  setStore({ route: parseRoute() });
  window.addEventListener('hashchange', () => {
    const prev = store.route;
    const next = parseRoute();
    setStore({ route: next });
    if (prev.name !== next.name || prev.params.id !== next.params.id) window.scrollTo(0, 0);
  });
  render(html`<${Root} />`, document.getElementById('app'));
  try {
    const b = await api.get('/bootstrap');
    if (!b.user) setLang(localStorage.getItem('lang') || (navigator.language?.startsWith('bg') ? 'bg' : 'en'));
    setStore({ boot: b });
    if (b.user) await afterLogin(b.user);
  } catch {
    document.getElementById('app').innerHTML = `<div class="empty" style="padding-top:30vh"><h3>${t('Can\'t reach the server')}</h3><p class="mt-4"><button class="btn btn-secondary" onclick="location.reload()">${t('Try again')}</button></p></div>`;
    return;
  }

  on('logged-out', () => { if (store.me) { disconnectLive(); setStore({ me: null }); } });
  on('live:inbox', refreshUnread);
  on('live:users', refreshUsers);
  on('lang', () => setStore({}));

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW failed', e));
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'navigate') location.hash = e.data.url.replace(/^\/?#?/, '');
      if (e.data?.type === 'push') { emit('push', e.data); refreshUnread(); }
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setStore({ installEvt: e }); });
  const clearBadge = () => { if (document.visibilityState === 'visible') navigator.clearAppBadge?.().catch(() => {}); };
  document.addEventListener('visibilitychange', clearBadge);
  clearBadge();
}

boot();
