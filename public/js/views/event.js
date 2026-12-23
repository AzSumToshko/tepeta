import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, LoadState, Avatar, Avatars, Icon, Badge, AppBar, Skeleton, userOf, store, go, toast, errToast,
  openSheet, openMenu, confirmSheet, Segmented,
} from '../ui.js';
import {
  fmtTime, fmtShort, whenText, relTime, money, weatherForecast, weatherAt, directionsLink, wazeLink, share, fromInput, vibrate,
} from '../util.js';
import { StatusBadge } from './home.js';

const QUICK_STATUS = [['omw', 'footprints', 'On my way'], ['late10', 'timer', '10 min late'], ['late30', 'hourglass', '30 min late'], ['here', 'map-pin', 'I\'m here']];
const STATUS_TEXT = { omw: '🚶 On my way', late10: '⏱️ Running ~10 min late', late30: '🐢 Running ~30 min late', here: '📍 I\'m here', cantmake: '😞 Can\'t make it after all' };

export default function EventView({ route }) {
  const id = route.params.id;
  const q = useData(`/events/${id}`, ['event', 'users'], (d) => String(d.id) === String(id));
  return html`<${LoadState} q=${q} skeleton=${html`<${AppBar} back="/" /><main class="page"><${Skeleton} h=${180} n=${3} /></main>`}>
    ${(e) => html`<${Detail} e=${e} set=${q.setData} />`}<//>`;
}

/** Card with a header row: tinted icon, title, optional right-side action. */
function Panel({ icon, tint, title, extra, action, children }) {
  return html`<section class="card mt-3">
    <div class="row between mb-3">
      <div class="row gap-3"><span class="tile sm" style=${`--tint:${tint}`}><${Icon} name=${icon} size=${17} /></span><h3 class="t-h3">${title}</h3>${extra || null}</div>
      ${action || null}
    </div>
    ${children}
  </section>`;
}

function gcalLink(e) {
  const f = (ts) => new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const p = new URLSearchParams({ action: 'TEMPLATE', text: `${e.emoji} ${e.title}`, dates: `${f(e.startsAt)}/${f(e.endsAt || e.startsAt + 2 * 3600_000)}`, details: `${e.description || ''}\n\n${location.origin}/#/event/${e.id}`, location: e.locationText || '' });
  return `https://calendar.google.com/calendar/render?${p}`;
}

function linkify(text) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((p, i) => (i % 2 ? html`<a href=${p} target="_blank" rel="noopener">${p.length > 48 ? `${p.slice(0, 45)}…` : p}</a>` : p));
}

function Detail({ e, set }) {
  const s = useStore();
  const me = s.me.id;
  const [wx, setWx] = useState(null);
  useEffect(() => { weatherForecast().then(setWx); }, []);
  const w = e.startsAt && wx ? weatherAt(wx, e.startsAt) : null;
  const act = async (fn, okMsg) => {
    try { const r = await fn(); if (r && r.id && r.rsvps) set(r); else if (r?.event) set(r.event); if (okMsg) toast(okMsg); return r; } catch (x) { errToast(x); }
  };
  const url = `${location.origin}/#/event/${e.id}`;
  const shareText = () => {
    const when = e.startsAt ? whenText(e.startsAt) : t('Date poll — vote!');
    return `${e.emoji} ${e.title}\n🕒 ${when}${e.locationText ? `\n📍 ${e.locationText}` : ''}${e.costNote ? `\n💶 ${e.costNote}` : ''}\n${t('Answer here')}:`;
  };
  const doShare = () => share({ title: e.title, text: shareText(), url }).then((r) => r === 'copied' && toast(t('Copied!')));
  const startsSoon = e.startsAt && e.startsAt - Date.now() < 12 * 3600_000 && Date.now() - e.startsAt < 6 * 3600_000;
  const mine = e.rsvps.find((r) => r.userId === me);

  const menu = () => openMenu([
    { icon: 'share-2', label: t('Share / copy invite text'), onClick: doShare },
    e.startsAt && { icon: 'calendar-plus', label: t('Add to my calendar (.ics)'), href: `/api/events/${e.id}/ics`, download: true },
    e.startsAt && { icon: 'calendar', label: t('Add to Google Calendar'), href: gcalLink(e), external: true },
    { icon: 'repeat', label: t('Do it again (copy)'), href: `#/new?copy=${e.id}` },
    ...(e.canEdit ? [
      { sep: true },
      { icon: 'pencil', label: t('Edit plan'), href: `#/edit/${e.id}` },
      e.status !== 'cancelled' && { icon: 'ban', label: t('Cancel plan'), danger: true, onClick: async () => { if (await confirmSheet(t('Cancel this plan? Everyone will be notified.'), { danger: true, ok: t('Cancel plan') })) act(() => api.post(`/events/${e.id}/cancel`), t('Cancelled')); } },
      { icon: 'trash-2', label: t('Delete'), danger: true, onClick: async () => { if (await confirmSheet(t('Delete forever?'), { danger: true, ok: t('Delete') })) { try { await api.del(`/events/${e.id}`); go('/'); } catch (x) { errToast(x); } } } },
    ] : []),
  ]);

  return html`
    <${AppBar} back="/" title=${e.title} titleOnScroll actions=${html`
      <button class="icon-btn" aria-label=${t('Share')} onClick=${doShare}><${Icon} name="share-2" /></button>
      <button class="icon-btn" aria-label=${t('More')} onClick=${menu}><${Icon} name="ellipsis" /></button>`} />
    <main class="page">
      <header class="row top gap-4 mb-4">
        <span class="tile xl emoji">${e.emoji}</span>
        <div class="grow">
          <h1 class=${`t-title ${e.status === 'cancelled' ? 't-faint' : ''}`} style=${e.status === 'cancelled' ? 'text-decoration:line-through' : ''}>${e.title}</h1>
          <div class="row wrap gap-2 mt-2">
            ${e.status === 'confirmed' ? html`<${Badge} kind="success" icon="badge-check">${t('It\'s on!')}<//>` : null}
            ${e.status === 'cancelled' ? html`<${Badge} kind="danger" icon="ban">${t('Cancelled')}<//>` : null}
            ${e.kind === 'spontaneous' ? html`<${Badge} kind="primary" icon="flame">${t('Spontaneous')}<//>` : null}
            <span class="row gap-1 t-sm t-muted"><${Avatar} user=${e.creator} size="xs" />${t('by {name}', { name: e.creator?.displayName || '?' })}</span>
          </div>
        </div>
      </header>

      <section class="card">
        <div class="meta">
          <div class="meta-row"><${Icon} name="calendar" />
            <div class="grow">${e.startsAt
              ? html`<div class="t-strong">${whenText(e.startsAt)}${e.endsAt ? ` – ${fmtTime(e.endsAt)}` : ''}</div>
                <div class="row gap-2 t-sm t-muted">${relTime(e.startsAt)}${w ? html`<span class="row gap-1"><${Icon} name=${w.icon} size=${15} />${w.temp}°C${w.rain >= 30 ? ` · ${w.rain}%` : ''}</span>` : null}</div>`
              : html`<div class="t-strong">${t('Date not decided yet — vote below')}</div>`}</div>
          </div>
          ${e.locationText || e.lat ? html`<div class="meta-row"><${Icon} name="map-pin" />
            <div class="grow">
              ${e.placeId ? html`<a class="t-strong" href=${`#/place/${e.placeId}`}>${e.locationText || t('See place')}</a>` : html`<div class="t-strong">${e.locationText}</div>`}
              <div class="row gap-3 t-sm mt-1">
                ${e.lat ? html`<a target="_blank" rel="noopener" href=${directionsLink(e.lat, e.lng)}>${t('Directions')}</a><a target="_blank" rel="noopener" href=${wazeLink(e.lat, e.lng)}>Waze</a>`
                  : html`<a target="_blank" rel="noopener" href=${`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.locationText}, Пловдив`)}`}>${t('Open in Google Maps')}</a>`}
              </div>
            </div></div>` : null}
          ${e.costNote ? html`<div class="meta-row"><${Icon} name="wallet" /><div class="grow">${e.costNote}</div></div>` : null}
          ${e.rsvpDeadline ? html`<div class="meta-row"><${Icon} name="hourglass" /><div class="grow">${t('Answer by')} <span class="t-strong">${fmtShort(e.rsvpDeadline)}</span> <span class="t-sm t-muted">· ${relTime(e.rsvpDeadline)}</span></div></div>` : null}
          ${e.minPeople || e.maxPeople ? html`<div class="meta-row"><${Icon} name="users" />
            <div class="grow">
              ${e.minPeople ? html`<div class="row between t-sm"><span>${e.status === 'confirmed' ? t('Minimum reached!') : t('Happens if at least {n} people go', { n: e.minPeople })}</span><span class="t-strong tnum">${e.headcount}/${e.minPeople}</span></div>
                <div class=${`progress mt-2 ${e.status === 'confirmed' ? '' : 'brand'}`}><i style=${`width:${Math.min(100, (e.headcount / e.minPeople) * 100)}%`}></i></div>` : null}
              ${e.maxPeople ? html`<div class="t-sm t-muted mt-2">${t('Max {n} people', { n: e.maxPeople })} · ${t('{n} spots left', { n: Math.max(0, e.maxPeople - e.headcount) })}</div>` : null}
            </div></div>` : null}
        </div>
        ${e.description ? html`<hr /><p class="pre">${linkify(e.description)}</p>` : null}
      </section>

      ${!e.startsAt ? html`<${DatePoll} e=${e} set=${set} />` : html`<${Rsvp} e=${e} mine=${mine} act=${act} />`}
      ${startsSoon && mine?.status === 'going' ? html`<${DayOf} e=${e} set=${set} />` : null}
      <${People} e=${e} />
      ${e.startsAt && e.status !== 'cancelled' ? html`<${Rides} e=${e} act=${act} />` : null}
      <${Bring} e=${e} act=${act} />
      <${EventMoney} e=${e} />
      <${Chat} e=${e} set=${set} />
    </main>`;
}

// ---------- RSVP ----------
function Rsvp({ e, mine, act }) {
  const [guests, setGuests] = useState(mine?.guests || 0);
  const [note, setNote] = useState(mine?.note || '');
  const [more, setMore] = useState(false);
  useEffect(() => { setGuests(mine?.guests || 0); setNote(mine?.note || ''); }, [mine?.updatedAt]);
  if (e.status === 'cancelled') return null;
  const cur = mine?.status;
  const send = (status, extra = {}) => { vibrate(); return act(() => api.post(`/events/${e.id}/rsvp`, { status, guests, ...extra }), status === 'going' ? t('See you there!') : t('Saved')); };
  return html`<section class="card mt-3">
    <div class="row between mb-3"><h3 class="t-h3">${t('Are you in?')}</h3>${cur === 'waitlist' ? html`<${Badge} kind="info" icon="hourglass">${t('You\'re on the waitlist')}<//>` : null}</div>
    <div class="rsvp">
      ${[['going', 'circle-check', t('Going')], ['maybe', 'circle-help', t('Maybe')], ['no', 'circle-x', t('Can\'t')]].map(([k, icon, label]) => {
        const on = cur === k || (k === 'going' && cur === 'waitlist');
        return html`<button class=${`${k} ${on ? `on ${cur}` : ''}`} aria-pressed=${on} onClick=${() => send(k)}><${Icon} name=${icon} size=${22} stroke=${on ? 2.3 : 1.9} />${label}</button>`;
      })}
    </div>
    ${cur ? html`<button class="btn btn-ghost btn-sm btn-block mt-2" onClick=${() => setMore(!more)}><${Icon} name=${more ? 'chevron-up' : 'user-plus'} size=${16} />${more ? t('Less') : t('Bring a friend or add a note')}</button>` : null}
    ${more ? html`<div class="col gap-3 mt-2">
      <div class="row between"><span class="t-sm t-strong">${t('Extra guests')}</span>
        <div class="stepper"><button aria-label="-" onClick=${() => setGuests(Math.max(0, guests - 1))}><${Icon} name="minus" size=${16} /></button><b>${guests}</b><button aria-label="+" onClick=${() => setGuests(Math.min(10, guests + 1))}><${Icon} name="plus" size=${16} /></button></div></div>
      <input class="input" type="text" maxlength="140" placeholder=${t('Note, e.g. "I\'ll be 30 min late" or "only if it\'s after 19:00"')} value=${note} onInput=${(ev) => setNote(ev.target.value)} />
      <button class="btn btn-secondary btn-sm" onClick=${() => { send(cur === 'waitlist' ? 'going' : cur, { note }); setMore(false); }}>${t('Save')}</button>
    </div>` : null}
  </section>`;
}

// ---------- day-of quick status ----------
function DayOf({ e, set }) {
  const post = async (k) => { try { set(await api.post(`/events/${e.id}/comments`, { kind: 'status', body: k })); toast(t('Sent to the group')); vibrate(); } catch (x) { errToast(x); } };
  return html`<${Panel} icon="zap" tint="#D97706" title=${t('Quick update for the group')}>
    <div class="grid-2">${QUICK_STATUS.map(([k, icon, l]) => html`<button class="btn btn-secondary btn-sm" onClick=${() => post(k)}><${Icon} name=${icon} size=${16} />${t(l)}</button>`)}</div>
  <//>`;
}

// ---------- date poll ----------
function DatePoll({ e, set }) {
  const me = store.me.id;
  const [adding, setAdding] = useState('');
  const vote = async (optId, v) => {
    const curV = e.dateOptions.find((o) => o.id === optId)?.votes.find((x) => x.userId === me)?.vote;
    try { set(await api.post(`/events/${e.id}/date-votes`, { votes: { [optId]: curV === v ? null : v } })); vibrate(); } catch (x) { errToast(x); }
  };
  const score = (o) => o.votes.reduce((a, v) => a + (v.vote === 'yes' ? 2 : v.vote === 'maybe' ? 1 : 0), 0);
  const best = Math.max(0, ...e.dateOptions.map(score));
  return html`<${Panel} icon="vote" tint="#4F46E5" title=${t('Which dates work for you?')}>
    <p class="t-sm t-muted mb-3">${t('Tap all that work. The organizer picks the winner.')}</p>
    <div class="col gap-2">${e.dateOptions.map((o) => {
      const my = o.votes.find((v) => v.userId === me)?.vote;
      const yes = o.votes.filter((v) => v.vote === 'yes').map((v) => v.userId);
      const maybe = o.votes.filter((v) => v.vote === 'maybe').map((v) => v.userId);
      const isBest = best > 0 && score(o) === best;
      return html`<div class=${`card tight ${isBest ? 'success' : 'flat'}`}>
        <div class="row between">
          <div class="grow"><div class="t-strong">${whenText(o.startsAt, false)}</div>
            <div class="row gap-2 mt-1">${isBest ? html`<${Badge} kind="success" icon="star">${t('Best')}<//>` : null}<span class="t-xs t-muted">${t('{y} yes · {m} maybe', { y: yes.length, m: maybe.length })}</span></div></div>
          <div class="row gap-1">
            ${[['yes', 'check', 'var(--going)'], ['maybe', 'circle-help', 'var(--maybe)'], ['no', 'x', 'var(--no)']].map(([k, icon, c]) => html`
              <button class="icon-btn filled" aria-pressed=${my === k} style=${my === k ? `background:${c};color:#fff` : ''} aria-label=${k} onClick=${() => vote(o.id, k)}><${Icon} name=${icon} size=${18} stroke=${2.4} /></button>`)}
          </div>
        </div>
        ${yes.length + maybe.length ? html`<div class="row gap-3 mt-2"><${Avatars} ids=${yes} size="xs" />${maybe.length ? html`<span style="opacity:.6"><${Avatars} ids=${maybe} size="xs" /></span>` : null}</div>` : null}
        ${e.canEdit ? html`<button class="btn btn-tonal btn-sm btn-block mt-3" onClick=${async () => { if (await confirmSheet(t('Lock this date?'), { detail: t('Everyone who said yes will be marked as going.') })) { try { set(await api.post(`/events/${e.id}/lock-date`, { optionId: o.id })); toast(t('Date locked!')); } catch (x) { errToast(x); } } }}><${Icon} name="lock" size=${15} />${t('Pick this date')}</button>` : null}
      </div>`;
    })}</div>
    <div class="input-group mt-3">
      <input class="input" type="datetime-local" value=${adding} onInput=${(ev) => setAdding(ev.target.value)} aria-label=${t('Suggest another date')} />
      <button class="btn btn-secondary" disabled=${!adding} onClick=${async () => { try { set(await api.post(`/events/${e.id}/date-options`, { startsAt: fromInput(adding) })); setAdding(''); } catch (x) { errToast(x); } }}>${t('Suggest')}</button>
    </div>
  <//>`;
}

// ---------- people ----------
function People({ e }) {
  const s = useStore();
  const answered = new Set(e.rsvps.map((r) => r.userId));
  if (!e.startsAt) for (const o of e.dateOptions) for (const v of o.votes) answered.add(v.userId);
  const silent = s.users.filter((u) => !answered.has(u.id));
  const nudge = async () => { try { const r = await api.post(`/events/${e.id}/nudge`); toast(t('Nudged {n} people', { n: r.nudged })); } catch (x) { errToast(x); } };
  const groups = [['going', t('Going')], ['waitlist', t('Waitlist')], ['maybe', t('Maybe')], ['no', t('Can\'t')]];
  return html`<${Panel} icon="users" tint="#E5452A" title=${t('Who\'s coming')} action=${html`<span class="t-sm t-muted tnum">${e.headcount} ${t('going')}</span>`}>
    ${groups.map(([st, label]) => {
      const list = e.rsvps.filter((r) => r.status === st);
      if (!list.length) return null;
      return html`<div class="mt-3">
        <div class="row gap-2 mb-2"><${StatusBadge} status=${st} /><span class="t-xs t-faint tnum">${list.reduce((a, r) => a + 1 + (st === 'going' ? r.guests : 0), 0)}</span></div>
        <div class="col gap-2">${list.map((r) => { const u = userOf(r.userId); return html`<div class="row gap-3">
          <${Avatar} user=${u} size="sm" />
          <div class="grow"><div class="row gap-2"><span class="t-strong ellipsis">${u.displayName}</span>${r.guests ? html`<${Badge}>+${r.guests}<//>` : null}${r.flaked ? html`<${Badge} kind="danger">${t('Cancelled last minute')}<//>` : null}</div>
            ${r.note ? html`<div class="t-sm t-muted">${r.note}</div>` : null}</div>
          <span class="t-xs t-faint none">${relTime(r.updatedAt)}</span></div>`; })}</div>
      </div>`;
    })}
    ${silent.length && e.status !== 'cancelled' ? html`<hr />
      <div class="row between">
        <div class="col gap-1"><span class="t-xs t-muted">${t('No answer yet')} · ${silent.length}</span><${Avatars} ids=${silent.map((u) => u.id)} max=${8} size="xs" /></div>
        <button class="btn btn-tonal btn-sm" onClick=${nudge} title=${t('Send a reminder push to everyone who hasn\'t answered')}><${Icon} name="bell-ring" size=${16} />${t('Nudge')}</button>
      </div>` : null}
  <//>`;
}

// ---------- rides ----------
function Rides({ e, act }) {
  const me = store.me.id;
  const myRide = e.rides.find((r) => r.driverId === me);
  const offer = () => openSheet((close) => {
    const F = () => {
      const [seats, setSeats] = useState(myRide?.seats || 3);
      const [from, setFrom] = useState(myRide?.fromText || '');
      const [dep, setDep] = useState(myRide?.departNote || '');
      return html`<div class="col gap-4">
        <div class="field"><label class="field-label">${t('Free seats')}</label>
          <${Segmented} value=${seats} onChange=${setSeats} options=${[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))} /></div>
        <div class="field"><label class="field-label">${t('Leaving from')}</label><input type="text" maxlength="80" value=${from} onInput=${(ev) => setFrom(ev.target.value)} placeholder=${t('e.g. Trakia, near Lidl')} /></div>
        <div class="field"><label class="field-label">${t('Departure note')}</label><input type="text" maxlength="80" value=${dep} onInput=${(ev) => setDep(ev.target.value)} placeholder=${t('e.g. leaving 18:20')} /></div>
        <button class="btn btn-primary btn-block" onClick=${() => { close(); act(() => api.post(`/events/${e.id}/rides`, { seats, fromText: from, departNote: dep }), t('Ride offered')); }}>${t('Save')}</button>
        ${myRide ? html`<button class="btn btn-danger btn-block" onClick=${() => { close(); act(() => api.del(`/events/${e.id}/rides`)); }}>${t('Remove my car')}</button>` : null}
      </div>`;
    };
    return html`<${F} />`;
  }, { title: t('I\'m driving') });
  return html`<${Panel} icon="car" tint="#0EA5E9" title=${t('Rides')} action=${html`<button class="btn btn-secondary btn-sm" onClick=${offer}>${myRide ? t('Edit my car') : t('I\'m driving')}</button>`}>
    ${!e.rides.length ? html`<p class="t-sm t-muted">${t('Nobody offered a ride yet. Driving? Offer seats so others can join.')}</p>` : html`<div class="col gap-2">${e.rides.map((r) => {
      const d = userOf(r.driverId); const inIt = r.passengers.includes(me); const free = r.seats - r.passengers.length;
      return html`<div class="card tight flat">
        <div class="row gap-3"><${Avatar} user=${d} />
          <div class="grow"><div class="t-strong">${d.displayName}</div><div class="t-sm t-muted ellipsis">${[r.fromText, r.departNote].filter(Boolean).join(' · ') || t('Seats available')}</div></div>
          <${Badge} kind=${free ? 'success' : ''}>${free ? t('{n} free', { n: free }) : t('full')}<//></div>
        ${r.passengers.length ? html`<div class="mt-2"><${Avatars} ids=${r.passengers} size="xs" /></div>` : null}
        ${r.driverId !== me ? html`<button class=${`btn btn-sm btn-block mt-3 ${inIt ? 'btn-secondary' : 'btn-tonal'}`} disabled=${!inIt && !free} onClick=${() => act(() => api.post(`/events/${e.id}/rides/${r.id}/${inIt ? 'leave' : 'join'}`))}>${inIt ? t('Leave this car') : t('Ride with {name}', { name: d.displayName })}</button>` : null}
      </div>`;
    })}</div>`}
  <//>`;
}

// ---------- bring list ----------
function Bring({ e, act }) {
  const me = store.me.id;
  const [label, setLabel] = useState('');
  const [open, setOpen] = useState(e.bring.length > 0);
  if (!open) return html`<button class="btn btn-ghost btn-block mt-3" onClick=${() => setOpen(true)}><${Icon} name="list-checks" size=${18} />${t('Add a "who brings what" list')}</button>`;
  return html`<${Panel} icon="shopping-basket" tint="#12945F" title=${t('Who brings what')}>
    <div class="col gap-2">${e.bring.map((b) => html`<div class="row gap-3">
      <span class=${`grow ${b.claimedBy ? '' : 't-muted'}`}>${b.label}</span>
      ${b.claimedBy ? html`<${Avatar} user=${b.claimedBy} size="xs" />` : null}
      <button class=${`btn btn-sm ${b.claimedBy ? 'btn-ghost' : 'btn-tonal'}`} disabled=${b.claimedBy && b.claimedBy !== me} onClick=${() => act(() => api.post(`/events/${e.id}/bring/${b.id}/claim`))}>${b.claimedBy === me ? t('Undo') : b.claimedBy ? html`<${Icon} name="check" size=${16} />` : t('I\'ll bring it')}</button>
      ${b.createdBy === me || e.canEdit ? html`<button class="icon-btn sm" aria-label=${t('Delete')} onClick=${() => act(() => api.del(`/events/${e.id}/bring/${b.id}`))}><${Icon} name="x" size=${16} /></button>` : null}
    </div>`)}</div>
    <form class="input-group mt-3" onSubmit=${(ev) => { ev.preventDefault(); if (!label.trim()) return; act(() => api.post(`/events/${e.id}/bring`, { label })); setLabel(''); }}>
      <input class="input" type="text" maxlength="80" placeholder=${t('e.g. speaker, ball, snacks')} value=${label} onInput=${(ev) => setLabel(ev.target.value)} />
      <button class="btn btn-secondary">${t('Add')}</button>
    </form>
  <//>`;
}

// ---------- money for this event ----------
function EventMoney({ e }) {
  if (!e.expenses.length && (!e.startsAt || e.startsAt > Date.now() + 864e5)) return null;
  const total = e.expenses.reduce((a, x) => a + x.amountCents, 0);
  const add = () => import('./money.js').then((m) => m.addExpenseSheet({ eventId: e.id, participantIds: e.rsvps.filter((r) => r.status === 'going').map((r) => r.userId) }));
  return html`<${Panel} icon="receipt" tint="#7C3AED" title=${t('Costs')} action=${html`<button class="btn btn-secondary btn-sm" onClick=${add}><${Icon} name="plus" size=${15} />${t('Add cost')}</button>`}>
    ${e.expenses.length ? html`<div class="col gap-2">${e.expenses.map((x) => html`<div class="row gap-3"><${Avatar} user=${x.payerId} size="sm" /><div class="grow"><div class="t-strong ellipsis">${x.description}</div><div class="t-xs t-muted">${t('split {n} ways', { n: x.shares.length })}</div></div><span class="t-strong tnum">${money(x.amountCents)}</span></div>`)}</div>
      <hr /><div class="row between"><span class="t-muted">${t('Total')}</span><span class="t-strong tnum">${money(total)}</span></div>
      <a class="btn btn-ghost btn-sm btn-block mt-2" href="#/money">${t('See who owes whom')}<${Icon} name="arrow-right" size=${16} /></a>`
      : html`<p class="t-sm t-muted">${t('Someone paid for tickets or the bill? Add it and the app splits it.')}</p>`}
  <//>`;
}

// ---------- chat ----------
function Chat({ e, set }) {
  const me = store.me.id;
  const [msg, setMsg] = useState('');
  const send = async (ev) => {
    ev.preventDefault();
    const body = msg.trim();
    if (!body) return;
    setMsg('');
    try { set(await api.post(`/events/${e.id}/comments`, { body })); } catch (x) { errToast(x); setMsg(body); }
  };
  const sysText = (c) => {
    const who = userOf(c.userId).displayName;
    if (c.body === 'confirmed') return t('Minimum reached — it\'s on!');
    if (c.body === 'cancelled') return t('{name} cancelled the plan', { name: who });
    if (c.body.startsWith('time:')) return t('{name} changed the time to {when}', { name: who, when: fmtShort(Number(c.body.slice(5))) });
    if (c.body.startsWith('place:')) return t('{name} changed the place to {where}', { name: who, where: c.body.slice(6) });
    return c.body;
  };
  return html`<${Panel} icon="messages-square" tint="#64748B" title=${t('Chat')} action=${e.comments.length ? html`<span class="t-xs t-faint">${e.comments.length}</span>` : null}>
    ${!e.comments.length ? html`<p class="t-sm t-muted">${t('No messages yet. Ask questions, share links, coordinate.')}</p>` : null}
    <div class="chat">${e.comments.map((c) => {
      if (c.kind === 'system') return html`<div class="chat-system">${sysText(c)} · ${relTime(c.createdAt)}</div>`;
      const u = userOf(c.userId);
      const mine = c.userId === me;
      return html`<div class=${`msg ${mine ? 'me' : ''} ${c.kind === 'status' ? 'status' : ''}`}>
        ${mine ? null : html`<${Avatar} user=${u} size="sm" />`}
        <div class="col gap-1" style="gap:0">
          <div class="who">${mine ? '' : `${u.displayName} · `}${fmtTime(c.createdAt)}</div>
          <div class="bubble">${c.kind === 'status' ? t(STATUS_TEXT[c.body] || c.body) : linkify(c.body)}</div>
        </div>
      </div>`;
    })}</div>
    <form class="composer" onSubmit=${send}>
      <input type="text" maxlength="1000" placeholder=${t('Message…')} value=${msg} onInput=${(ev) => setMsg(ev.target.value)} aria-label=${t('Message…')} />
      <button class="send" aria-label=${t('Send')}><${Icon} name="send" size=${18} /></button>
    </form>
  <//>`;
}
