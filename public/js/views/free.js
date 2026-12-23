import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, useStore, LoadState, Avatars, Avatar, AppBar, Icon, Tile, Badge, Skeleton, SectionHead, openSheet, go, errToast } from '../ui.js';
import { fmt, localParts, weatherForecast, weatherDay, vibrate } from '../util.js';

const DAYS_AHEAD = 21;
const STATES = [
  { id: 'free', icon: 'check', color: 'var(--success)', label: () => t('free all day') },
  { id: 'evening', icon: 'moon', color: 'var(--warning)', label: () => t('evening only') },
  { id: 'busy', icon: 'x', color: 'var(--danger)', label: () => t('busy') },
];

function days() {
  const out = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const ts = Date.now() + i * 864e5;
    const p = localParts(ts);
    out.push({ key: p.day, ts, wd: p.wd, today: i === 0, weekend: p.wd === 'sat' || p.wd === 'sun' || p.wd === 'fri' });
  }
  return out;
}

function planOn(x) {
  const dt = new Date(x.ts);
  dt.setHours(x.free.length >= x.evening.length && ['sat', 'sun'].includes(x.wd) ? 15 : 19, 0, 0, 0);
  go(`/new?startsAt=${dt.getTime()}`);
}

function dayDetails(x, users) {
  const groups = [
    { ...STATES[0], ids: x.free }, { ...STATES[1], ids: x.evening }, { ...STATES[2], ids: x.busy },
    { id: 'none', icon: 'circle-dashed', color: 'var(--text-3)', label: () => t('No answer yet'), ids: users.map((u) => u.id).filter((id) => ![...x.free, ...x.evening, ...x.busy].includes(id)) },
  ].filter((g) => g.ids.length);
  openSheet((close) => html`<div class="col gap-4 va-fit">
    ${groups.map((g) => html`<div>
      <div class="row gap-2 group-title"><${Icon} name=${g.icon} size=${15} style=${`color:${g.color}`} /><span class="t-overline">${g.label()} · ${g.ids.length}</span></div>
      <div class="group">${g.ids.map((id) => {
        const u = users.find((v) => v.id === id) || { id, displayName: '?' };
        return html`<div class="group-row" style="min-height:48px"><${Avatar} user=${u} size="sm" /><span class="grow t-strong">${u.displayName}</span></div>`;
      })}</div>
    </div>`)}
    <button class="btn btn-primary btn-lg btn-block" onClick=${() => { close(); planOn(x); }}><${Icon} name="calendar-plus" size=${18} />${t('Plan this day')}</button>
  </div>`, { title: fmt(x.ts, { weekday: 'long', day: 'numeric', month: 'long' }) });
}

export default function Free() {
  const s = useStore();
  const q = useData('/availability', ['availability', 'users']);
  const [wx, setWx] = useState(null);
  useEffect(() => { weatherForecast().then(setWx); }, []);

  return html`
    <${AppBar} mobileOnly title=${html`<span class="va-bar-title">${t('Who\'s free?')}</span>`} />
    <main class="page">
      <header class="page-header">
        <h1 class="t-display">${t('Who\'s free?')}</h1>
        <p class="t-muted">${t('Mark your free days — the app finds the best day for everyone.')}</p>
      </header>
      <${LoadState} q=${q} skeleton=${html`<${Skeleton} h=${64} n=${6} />`}>${(d) => {
        const map = {};
        for (const e of d.entries) (map[e.day] ||= {})[e.userId] = e.status;
        const scored = days().map((x) => {
          const m = map[x.key] || {};
          const ids = (st) => Object.keys(m).filter((u) => m[u] === st).map(Number);
          const free = ids('free'); const evening = ids('evening'); const busy = ids('busy');
          return { ...x, free, evening, busy, score: free.length + evening.length, mine: m[s.me.id] };
        });
        const best = [...scored].filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, 3);
        const responders = new Set(d.entries.map((e) => e.userId));
        const setMine = async (items) => {
          const optimistic = { ...q.data, entries: [...q.data.entries.filter((e) => !(e.userId === s.me.id && items.some((i) => i.day === e.day))), ...items.filter((i) => i.status).map((i) => ({ userId: s.me.id, day: i.day, status: i.status }))] };
          q.setData(optimistic); vibrate();
          try { await api.put('/availability', { items }); } catch (x) { errToast(x); q.reload(); }
        };
        const fillWeekend = () => setMine(scored.filter((x) => x.wd === 'sat' || x.wd === 'sun').slice(0, 2).map((x) => ({ day: x.key, status: 'free' })));
        const fillEvenings = () => setMine(scored.slice(0, 7).filter((x) => !['sat', 'sun'].includes(x.wd)).map((x) => ({ day: x.key, status: 'evening' })));

        return html`
          ${best.length ? html`<section>
            <${SectionHead} title=${t('Best days for the crew')} />
            <div class="group">${best.map((x, i) => html`<div class="group-row">
              <div class="date-tile"><div class="m">${fmt(x.ts, { month: 'short' }).replace('.', '')}</div><div class="d">${fmt(x.ts, { day: 'numeric' })}</div><div class="w">${fmt(x.ts, { weekday: 'short' })}</div></div>
              <div class="grow">
                <div class="row wrap gap-2"><span class="t-h3">${fmt(x.ts, { weekday: 'long' })}</span>${i === 0 ? html`<${Badge} kind="success" icon="crown">${t('Best')}<//>` : null}</div>
                <div class="t-xs t-muted">${[x.free.length ? t('{n} free', { n: x.free.length }) : '', x.evening.length ? t('{n} in the evening', { n: x.evening.length }) : ''].filter(Boolean).join(' · ')}</div>
                <div class="mt-2"><${Avatars} ids=${[...x.free, ...x.evening]} max=${6} size="xs" /></div>
              </div>
              <button class="btn btn-tonal btn-sm" onClick=${() => planOn(x)}><${Icon} name="calendar-plus" size=${16} />${t('Plan')}</button>
            </div>`)}</div>
            <p class="t-xs t-faint mt-2">${t('{n} of {m} people filled in their days', { n: responders.size, m: s.users.length })}</p>
          </section>`
          : html`<div class="banner info">
              <${Tile} icon="sparkles" tint="var(--info)" />
              <div class="t-sm grow">${t('Nobody marked free days yet. Start with yours — tap a day below.')}</div>
            </div>`}

          <section class="section">
            <${SectionHead} title=${t('Your next 3 weeks')} />
            <div class="row wrap gap-2">
              <button class="btn btn-secondary btn-sm" onClick=${fillWeekend}><${Icon} name="calendar-check" size=${16} />${t('I\'m free this weekend')}</button>
              <button class="btn btn-secondary btn-sm" onClick=${fillEvenings}><${Icon} name="moon" size=${16} />${t('Free weekday evenings')}</button>
            </div>
            <div class="va-legend mt-4 mb-3">
              ${STATES.map((st) => html`<span><i style=${`background:${st.color}`}></i>${st.label()}</span>`)}
              <span class="t-faint">${t('Tap again to clear')}</span>
            </div>

            <div class="group">${scored.map((x) => {
              const w = wx ? weatherDay(wx, x.key) : null;
              const pct = s.users.length ? Math.round((x.score / s.users.length) * 100) : 0;
              const dateLabel = fmt(x.ts, { weekday: 'long', day: 'numeric', month: 'long' });
              return html`<div class=${`day-row ${x.weekend ? 'weekend' : ''} ${x.today ? 'today' : ''}`}>
                <div class="va-day">
                  <div class="wd">${x.today ? t('Today') : fmt(x.ts, { weekday: 'short' })}</div>
                  <div class="dn">${fmt(x.ts, { day: 'numeric', month: 'short' })}</div>
                  ${w ? html`<div class="dn row gap-1"><${Icon} name=${w.icon} size=${13} />${w.max}°</div>` : null}
                </div>
                <button class="va-day-main" aria-label=${`${dateLabel} · ${t('Details')}`} onClick=${() => dayDetails(x, s.users)}>
                  <div class="row gap-2" style="min-height:22px">
                    ${x.free.length ? html`<${Avatars} ids=${x.free} max=${3} size="xs" />` : null}
                    ${x.evening.length ? html`<span class="row gap-1"><${Icon} name="moon" size=${13} class="t-warning" /><${Avatars} ids=${x.evening} max=${2} size="xs" /></span>` : null}
                    ${!x.score ? html`<span class="t-xs t-faint">${t('No one yet')}</span>` : null}
                  </div>
                  <div class="progress"><i style=${`width:${pct}%`}></i></div>
                </button>
                <div class="avail-toggle" role="group" aria-label=${`${t('My availability')} · ${dateLabel}`}>
                  ${STATES.map((st) => html`<button class=${`${st.id} ${x.mine === st.id ? 'on' : ''}`} aria-pressed=${x.mine === st.id} aria-label=${st.label()} title=${st.label()}
                    onClick=${() => setMine([{ day: x.key, status: x.mine === st.id ? null : st.id }])}><${Icon} name=${st.icon} size=${18} stroke=${2.2} /></button>`)}
                </div>
              </div>`;
            })}</div>
          </section>`;
      }}<//>
    </main>`;
}
