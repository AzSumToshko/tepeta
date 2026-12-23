import { html } from '../../vendor/preact-htm.js';
import { t } from '../i18n.js';
import { useData, useStore, LoadState, Avatar, Badge, Icon, Tile, AppBar, Skeleton, SectionHead, userOf } from '../ui.js';
import { relTime, money, catIcon, catColor, catLabel, fmt, localParts } from '../util.js';

/** Last 6 calendar months (YYYY-MM) ending with the current one, filled from `months`. */
function lastMonths(months) {
  const { y, mo } = localParts();
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, mo - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    out.push([key, months[key] || 0]);
  }
  // No activity in the last half-year: fall back to the most recent months that had any.
  return out.some(([, n]) => n) ? out : Object.entries(months).sort().slice(-6);
}

function StatTile({ icon, value, label }) {
  return html`<div class="stat">
    <div class="row between top"><div class="n">${value}</div><${Icon} name=${icon} size=${18} class="t-faint" /></div>
    <div class="l">${label}</div>
  </div>`;
}

function MonthChart({ months }) {
  const max = Math.max(1, ...months.map(([, n]) => n));
  const nowKey = localParts().day.slice(0, 7);
  return html`<div class="card">
    <div class="bar-chart" role="img" aria-label=${t('Hangouts per month')}>
      ${months.map(([m, n]) => html`<div class=${`bar ${m === nowKey ? 'current' : ''}`}>
        <span class="n">${n}</span>
        <i class=${n ? '' : 'zero'} style=${`height:${n ? Math.max(6, (n / max) * 100) : 4}px`}></i>
        <span class="m">${fmt(new Date(`${m}-15T12:00:00`).getTime(), { month: 'long' }).slice(0, 3)}</span>
      </div>`)}
    </div>
  </div>`;
}

export default function Crew() {
  const s = useStore();
  const q = useData('/stats', ['event', 'users']);
  const users = [...s.users].sort((a, b) => (b.online - a.online) || (b.lastSeen || 0) - (a.lastSeen || 0));

  return html`<${AppBar} title=${t('Crew & stats')} back="/more" />
  <main class="page">

    <${LoadState} q=${q} skeleton=${html`<div class="grid-2">${[1, 2, 3, 4].map(() => html`<div class="skeleton" style="height:84px"></div>`)}</div><div class="mt-6"><${Skeleton} h=${60} n=${4} /></div>`}>${(d) => {
      const people = d.people.map((p) => ({ ...p, u: userOf(p.userId) }));
      const top = (key) => [...people].filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key])[0];
      const awards = [
        ['crown', '#D97706', t('Top organizer'), top('hosted'), (p) => t('{n} plans', { n: p.hosted })],
        ['flame', '#E5452A', t('On a streak'), top('streak'), (p) => t('{n} in a row', { n: p.streak })],
        ['medal', '#12945F', t('Always there'), top('attended'), (p) => t('{n} hangouts', { n: p.attended })],
        ['circle-help', '#4F46E5', t('Professional "maybe"'), top('maybes'), (p) => t('{n} maybes', { n: p.maybes })],
        ['timer', '#DB2777', t('Last-minute escape artist'), top('flakes'), (p) => t('{n} late cancels', { n: p.flakes })],
      ].filter((a) => a[3]);
      const cats = Object.entries(d.categories).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const months = d.totals.events ? lastMonths(d.months) : [];

      return html`
        <div class="grid-2">
          <${StatTile} icon="party-popper" value=${d.totals.events} label=${t('hangouts so far')} />
          <${StatTile} icon="calendar-days" value=${d.totals.upcoming} label=${t('coming up')} />
          <${StatTile} icon="users" value=${d.totals.members} label=${t('members')} />
          <${StatTile} icon="coins" value=${money(d.totals.spent)} label=${t('spent together')} />
        </div>

        ${awards.length ? html`<section class="section">
          <${SectionHead} title=${t('Awards')} />
          <div class="group">${awards.map(([icon, tint, title, p, sub]) => html`<div class="group-row">
            <${Tile} icon=${icon} tint=${tint} size="sm" />
            <div class="grow">
              <div class="t-xs t-muted">${title}</div>
              <div class="row gap-2 mt-1"><${Avatar} user=${p.u} size="xs" /><span class="t-strong ellipsis">${p.u.displayName}</span></div>
            </div>
            <span class="t-sm t-muted tnum none">${sub(p)}</span>
          </div>`)}</div>
        </section>` : null}

        ${months.length ? html`<section class="section">
          <${SectionHead} title=${t('Hangouts per month')} />
          <${MonthChart} months=${months} />
        </section>` : null}

        ${cats.length ? html`<section class="section">
          <${SectionHead} title=${t('What we do most')} />
          <div class="chips wrap">${cats.map(([c, n]) => html`<span class="chip">
            <${Icon} name=${catIcon(c)} style=${`color:${catColor(c)}`} />${catLabel(c)}<span class="t-faint tnum">${n}</span>
          </span>`)}</div>
        </section>` : null}

        <section class="section">
          <${SectionHead} title=${t('Members')} action=${html`<span class="t-sm t-muted">${t('{n} members', { n: users.length })}</span>`} />
          <div class="group">${users.map((u) => {
            const p = people.find((x) => x.userId === u.id);
            return html`<div class="group-row">
              <${Avatar} user=${u} presence />
              <div class="grow">
                <div class="row gap-2"><span class="t-strong ellipsis">${u.displayName}</span>${u.role === 'admin' ? html`<${Badge} kind="info" icon="shield">${t('Admin')}<//>` : null}</div>
                <div class="row gap-1 t-xs t-muted mt-1 wrap">
                  <span class=${u.online ? 't-success t-strong' : ''}>${u.online ? t('online now') : u.lastSeen ? `${t('seen')} ${relTime(u.lastSeen)}` : t('never logged in')}</span>
                  ${u.birthday ? html`<span class="t-faint">·</span><${Icon} name="cake" size=${13} /><span>${u.birthday.split('-').reverse().join('.')}</span>` : null}
                </div>
              </div>
              ${p ? html`<div class="t-center none"><div class="t-h3 tnum">${p.attended}</div><div class="t-xs t-faint">${t('went')}</div></div>` : null}
            </div>`;
          })}</div>
        </section>`;
    }}<//>
  </main>`;
}
