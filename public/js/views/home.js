import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, LoadState, Empty, Avatars, Icon, Badge, AppBar, Segmented, Skeleton, go, toast, errToast, openSheet,
} from '../ui.js';
import { fmt, fmtTime, dayLabel, localParts, weatherForecast, weatherAt, isStandalone } from '../util.js';
import { permission, enablePush, pushSupported } from '../push.js';

export const STATUS = {
  going: { icon: 'circle-check', kind: 'success', label: () => t('Going') },
  maybe: { icon: 'circle-help', kind: 'warning', label: () => t('Maybe') },
  no: { icon: 'circle-x', kind: 'danger', label: () => t('Can\'t') },
  waitlist: { icon: 'hourglass', kind: 'info', label: () => t('Waitlist') },
};
export function StatusBadge({ status }) {
  const s = STATUS[status];
  return s ? html`<${Badge} kind=${s.kind} icon=${s.icon}>${s.label()}<//>` : null;
}

export function EventCard({ e, wx }) {
  const needs = !e.myStatus && e.status !== 'cancelled';
  const w = e.startsAt && wx ? weatherAt(wx, e.startsAt) : null;
  const pct = e.minPeople ? Math.min(100, Math.round((e.headcount / e.minPeople) * 100)) : null;
  return html`<a class=${`card card-interactive ${needs ? 'accent' : ''}`} href=${`#/event/${e.id}`}>
    <div class="event-card">
      ${e.startsAt
        ? html`<div class="date-tile"><div class="m">${fmt(e.startsAt, { month: 'short' }).replace('.', '')}</div><div class="d">${fmt(e.startsAt, { day: 'numeric' })}</div><div class="w">${fmt(e.startsAt, { weekday: 'short' })}</div></div>`
        : html`<div class="date-tile poll"><${Icon} name="vote" size=${22} /></div>`}
      <div class="grow">
        <div class="row between top">
          <div class=${`title grow ${e.status === 'cancelled' ? 'cancelled' : ''}`}>${e.emoji} ${e.title}</div>
          ${w ? html`<span class="row gap-1 t-xs t-muted none"><${Icon} name=${w.icon} size=${15} />${w.temp}°</span>` : null}
        </div>
        <div class="row gap-1 t-sm t-muted mt-1">
          <${Icon} name=${e.startsAt ? 'clock' : 'vote'} size=${14} />
          <span class="ellipsis">${e.startsAt ? `${dayLabel(e.startsAt)}, ${fmtTime(e.startsAt)}` : t('Date poll — vote!')}${e.locationText ? ` · ${e.locationText}` : ''}</span>
        </div>
        <div class="row between mt-3">
          <div class="row gap-2">
            <${Avatars} ids=${e.goingIds} max=${4} size="xs" />
            <span class="t-xs t-muted">${e.headcount ? `${e.headcount} ${t('going')}` : t('No one yet')}</span>
          </div>
          <div class="row gap-1">
            ${e.commentCount ? html`<span class="row gap-1 t-xs t-faint"><${Icon} name="message-circle" size=${14} />${e.commentCount}</span>` : null}
            ${e.status === 'cancelled' ? html`<${Badge} kind="danger">${t('Cancelled')}<//>`
              : e.kind === 'spontaneous' && !e.myStatus ? html`<${Badge} kind="primary" icon="flame">${t('Now')}<//>`
              : e.myStatus ? html`<${StatusBadge} status=${e.myStatus} />`
              : html`<${Badge} kind="primary">${t('Answer')}<//>`}
            ${e.status === 'confirmed' && e.myStatus ? null : e.status === 'confirmed' ? html`<${Badge} kind="success" icon="badge-check">${t('On!')}<//>` : null}
          </div>
        </div>
        ${pct !== null && e.status === 'open' && e.startsAt ? html`<div class="progress brand mt-3" title=${t('Minimum people')}><i style=${`width:${pct}%`}></i></div>` : null}
      </div>
    </div>
  </a>`;
}

function Banners() {
  const s = useStore();
  const [perm, setPerm] = useState(permission());
  const [hidden, setHidden] = useState(() => JSON.parse(localStorage.getItem('hideBanners') || '{}'));
  const hide = (k) => { const n = { ...hidden, [k]: Date.now() }; setHidden(n); localStorage.setItem('hideBanners', JSON.stringify(n)); };
  const recentlyHidden = (k) => hidden[k] && Date.now() - hidden[k] < 3 * 864e5;
  const out = [];
  if (pushSupported() && perm === 'default' && !recentlyHidden('push')) {
    out.push(html`<div class="banner brand">
      <span class="tile solid" style="--tint:var(--primary)"><${Icon} name="bell-ring" size=${18} /></span>
      <div class="grow"><div class="t-strong">${t('Turn on notifications')}</div><div class="t-sm t-muted">${t('So you don\'t miss when the crew plans something.')}</div></div>
      <button class="btn btn-primary btn-sm" onClick=${async () => { try { await enablePush(s.boot.vapidPublicKey); toast(t('Notifications on!')); } catch { toast(t('Notifications were not allowed'), 'error'); } setPerm(permission()); }}>${t('Enable')}</button>
    </div>`);
  } else if (!isStandalone() && !recentlyHidden('install')) {
    out.push(html`<div class="banner">
      <span class="tile" style="--tint:#0EA5E9"><${Icon} name="smartphone" size=${18} /></span>
      <div class="grow"><div class="t-strong">${t('Install the app')}</div><div class="t-sm t-muted">${t('Works like a real app, with notifications.')}</div></div>
      <a class="btn btn-secondary btn-sm" href="#/install">${t('How?')}</a>
      <button class="icon-btn sm" aria-label=${t('Close')} onClick=${() => hide('install')}><${Icon} name="x" size=${16} /></button>
    </div>`);
  }
  const today = localParts();
  const base = new Date(today.y, today.mo - 1, today.d);
  const bdays = s.users.filter((u) => u.birthday).map((u) => {
    const [m, d] = u.birthday.split('-').map(Number);
    let date = new Date(today.y, m - 1, d);
    if (date < base) date = new Date(today.y + 1, m - 1, d);
    return { u, days: Math.round((date - base) / 864e5) };
  }).filter((x) => x.days <= 7).sort((a, b) => a.days - b.days);
  for (const { u, days } of bdays) {
    out.push(html`<div class="banner">
      <span class="tile" style="--tint:#DB2777"><${Icon} name="cake" size=${18} /></span>
      <div class="grow t-sm"><span class="t-strong">${days === 0 ? t('Today is {name}\'s birthday!', { name: u.displayName }) : t('{name}\'s birthday in {n} days', { name: u.displayName, n: days })}</span></div>
      ${u.id !== s.me.id ? html`<a class="btn btn-secondary btn-sm" href=${`#/new?title=${encodeURIComponent(t('Birthday party for {name}', { name: u.displayName }))}&emoji=🎂`}>${t('Plan')}</a>` : null}
    </div>`);
  }
  return out.length ? html`<div class="col gap-2 mt-4">${out}</div>` : null;
}

export function quickPing() {
  const presets = [
    { icon: 'beer', e: '🍻', l: t('Beer?') }, { icon: 'coffee', e: '☕', l: t('Coffee?') }, { icon: 'footprints', e: '🚶', l: t('Walk around Kapana?') },
    { icon: 'film', e: '🎬', l: t('Movie tonight?') }, { icon: 'pizza', e: '🍕', l: t('Food?') }, { icon: 'gamepad-2', e: '🎮', l: t('Games at mine?') },
  ];
  openSheet((close) => {
    const Inner = () => {
      const [title, setTitle] = useState('');
      const [emoji, setEmoji] = useState('🔥');
      const [inMin, setInMin] = useState(60);
      const [where, setWhere] = useState('');
      const [busy, setBusy] = useState(false);
      const send = async () => {
        setBusy(true);
        try {
          const e = await api.post('/events', { kind: 'spontaneous', title: title || t('Who\'s up for something?'), emoji, startsAt: Date.now() + inMin * 60_000, locationText: where });
          close(); toast(t('Pinged everyone!')); go(`/event/${e.id}`);
        } catch (x) { errToast(x); setBusy(false); }
      };
      return html`<div class="col gap-4">
        <p class="t-sm t-muted">${t('Sends an instant notification to everyone. Great for last-minute plans.')}</p>
        <div class="chips wrap">${presets.map((p) => html`<button class=${`chip ${title === p.l ? 'active brand' : ''}`} onClick=${() => { setTitle(p.l); setEmoji(p.e); }}><${Icon} name=${p.icon} />${p.l}</button>`)}</div>
        <div class="field"><label class="field-label">${t('Or write your own')}</label><input type="text" maxlength="100" value=${title} onInput=${(e) => setTitle(e.target.value)} placeholder=${t('e.g. Bowling in 1 hour?')} /></div>
        <div class="field"><label class="field-label">${t('Where (optional)')}</label><input type="text" maxlength="200" value=${where} onInput=${(e) => setWhere(e.target.value)} placeholder=${t('e.g. Kapana')} /></div>
        <div class="field"><label class="field-label">${t('When')}</label>
          <${Segmented} value=${inMin} onChange=${setInMin} options=${[[30, t('30 min')], [60, t('1 hour')], [120, t('2 hours')], [180, t('3 hours')]].map(([value, label]) => ({ value, label }))} /></div>
        <button class="btn btn-primary btn-lg btn-block" disabled=${busy} onClick=${send}><${Icon} name="send" size=${18} />${t('Ping everyone')}</button>
      </div>`;
    };
    return html`<${Inner} />`;
  }, { title: t('Who\'s up right now?') });
}

export default function Home() {
  const s = useStore();
  const [scope, setScope] = useState('upcoming');
  const q = useData(`/events?scope=${scope}`, ['event']);
  const [wx, setWx] = useState(null);
  useEffect(() => { weatherForecast().then(setWx); }, []);
  const hour = localParts().h;
  const greet = hour < 5 ? t('Good evening') : hour < 12 ? t('Good morning') : hour < 18 ? t('Good afternoon') : t('Good evening');
  const upcoming = scope === 'upcoming' && q.data ? q.data : [];
  const waiting = upcoming.filter((e) => !e.myStatus && e.status !== 'cancelled').length;

  return html`
    <${AppBar} brand mobileOnly actions=${html`
      <a class="icon-btn" href="#/inbox" aria-label=${t('Notifications')}><${Icon} name="bell" size=${22} />${s.unread ? html`<span class="dot-badge">${s.unread > 9 ? '9+' : s.unread}</span>` : null}</a>
      <a href="#/me" aria-label=${t('Settings')} class="icon-btn"><span class="avatar sm" style=${`--c:${s.me.color}`}>${s.me.emoji}</span></a>`} />
    <main class="page">
      <header class="page-header">
        <h1 class="t-display">${greet}, ${s.me.displayName.split(' ')[0]}</h1>
        <p class="t-muted">${waiting ? t('{n} plans are waiting for your answer', { n: waiting }) : t('What are we doing next?')}</p>
      </header>

      <section class="hero">
        <div class="row between top">
          <div><h1>${t('Who\'s up right now?')}</h1><p>${t('One tap pings the whole crew.')}</p></div>
          <${Icon} name="flame" size=${30} />
        </div>
        <div class="btn-row mt-4">
          <button class="btn solid" onClick=${quickPing}><${Icon} name="zap" size=${18} />${t('Ping the crew')}</button>
          <a class="btn" href="#/new"><${Icon} name="calendar-plus" size=${18} />${t('Plan')}</a>
        </div>
      </section>

      <div class="quick mt-4">
        <a href="#/places?random=1"><span class="tile" style="--tint:#7C3AED"><${Icon} name="dices" /></span>${t('Spin a plan')}</a>
        <a href="#/free"><span class="tile" style="--tint:#12945F"><${Icon} name="calendar-days" /></span>${t('Free days')}</a>
        <a href="#/polls"><span class="tile" style="--tint:#4F46E5"><${Icon} name="chart-column" /></span>${t('Polls')}</a>
        <a href="#/places"><span class="tile" style="--tint:#0EA5E9"><${Icon} name="map" /></span>${t('Places')}</a>
      </div>

      <${Banners} />

      <section class="section">
        <div class="section-head">
          <h2>${scope === 'upcoming' ? t('Plans') : t('Past')}</h2>
          <div style="width:200px"><${Segmented} value=${scope} onChange=${setScope} options=${[{ value: 'upcoming', label: t('Upcoming') }, { value: 'past', label: t('Past') }]} /></div>
        </div>
        <${LoadState} q=${q} skeleton=${html`<${Skeleton} h=${112} n=${3} />`}>${(list) => {
          if (!list.length) {
            return html`<div class="card"><${Empty} icon=${scope === 'upcoming' ? 'calendar-plus' : 'clock'} title=${scope === 'upcoming' ? t('Nothing planned yet') : t('No past plans yet')}>
              ${scope === 'upcoming' ? html`<p>${t('Be the hero — suggest something!')}</p><a class="btn btn-primary mt-4" href="#/new"><${Icon} name="plus" size=${18} />${t('Plan something')}</a>` : null}<//></div>`;
          }
          if (scope === 'past') return html`<div class="stack">${list.map((e) => html`<${EventCard} e=${e} />`)}</div>`;
          const needs = list.filter((e) => !e.myStatus && e.status !== 'cancelled');
          const rest = list.filter((e) => !needs.includes(e));
          return html`
            ${needs.length ? html`<div class="t-overline mb-3" style="color:var(--primary)">${t('Waiting for your answer')} · ${needs.length}</div>
              <div class="stack">${needs.map((e) => html`<${EventCard} e=${e} wx=${wx} />`)}</div>` : null}
            ${rest.length ? html`${needs.length ? html`<div class="t-overline mb-3 mt-6">${t('Coming up')}</div>` : null}<div class="stack">${rest.map((e) => html`<${EventCard} e=${e} wx=${wx} />`)}</div>` : null}`;
        }}<//>
      </section>
    </main>`;
}
