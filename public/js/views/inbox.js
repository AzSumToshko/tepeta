import { html, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, LoadState, Empty, Skeleton, AppBar, Icon, Tile, setStore } from '../ui.js';
import { relTime } from '../util.js';

/** Pick an icon + tint from where the notification leads. */
function kindOf(url = '') {
  if (url.includes('/event/')) return ['calendar-days', '#E5452A'];
  if (url.includes('/polls')) return ['chart-column', '#4F46E5'];
  if (url.includes('/money')) return ['wallet', '#12945F'];
  if (url.includes('/crew')) return ['users', '#DB2777'];
  if (url.includes('/me')) return ['settings', '#64748B'];
  return ['bell', '#D97706'];
}

function Row({ n }) {
  const [icon, tint] = kindOf(n.url);
  return html`<a class="group-row" href=${n.url.replace(/^\//, '')} style="align-items:flex-start">
    <${Tile} icon=${icon} tint=${tint} size="sm" />
    <div class="grow">
      <div class="row between top gap-3">
        <span class=${`grow ${n.read ? '' : 't-strong'}`}>${n.title}</span>
        <span class="t-xs t-faint none">${relTime(n.createdAt)}</span>
      </div>
      ${n.body ? html`<div class="t-sm t-muted mt-1 clamp-2">${n.body}</div>` : null}
    </div>
    ${n.read ? null : html`<span class="status-dot" style="background:var(--primary);margin-top:8px" aria-label=${t('Unread')}></span>`}
  </a>`;
}

export default function Inbox() {
  const q = useData('/notifications', ['inbox']);
  useEffect(() => {
    if (q.data?.unread) api.post('/notifications/read').then(() => setStore({ unread: 0 })).catch(() => {});
  }, [q.data?.unread]);

  return html`<${AppBar} title=${t('Notifications')} back="/more" actions=${html`
    <a class="icon-btn" href="#/me" aria-label=${t('Notification settings')}><${Icon} name="settings" size=${21} /></a>`} />
  <main class="page">
    <${LoadState} q=${q} skeleton=${html`<${Skeleton} h=${64} n=${5} />`}>${(d) => {
      if (!d.items.length) {
        return html`<div class="card"><${Empty} icon="inbox" title=${t('Nothing here yet')}><p>${t('When the crew plans something, you\'ll see it here.')}</p><//></div>`;
      }
      const fresh = d.items.filter((n) => !n.read);
      const older = d.items.filter((n) => n.read);
      return html`
        ${fresh.length ? html`<div class="t-overline mb-3" style="color:var(--primary)">${t('Unread')} · ${fresh.length}</div>
          <div class="group">${fresh.map((n) => html`<${Row} n=${n} />`)}</div>` : null}
        ${older.length ? html`<div class=${fresh.length ? 'mt-6' : ''}>
          ${fresh.length ? html`<div class="t-overline mb-3">${t('Earlier')}</div>` : null}
          <div class="group">${older.map((n) => html`<${Row} n=${n} />`)}</div>
        </div>` : null}`;
    }}<//>
  </main>`;
}
