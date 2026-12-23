import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useStore, store, go, toast, errToast, openSheet, Avatar, AppBar, Icon, Tile, Segmented, Skeleton, Empty } from '../ui.js';
import { toInput, fromInput, nextWeekday, fmtTime, whenText, pName, catIcon, catColor, catLabel, hoursStatus } from '../util.js';

const TEMPLATES = [
  { e: '🎬', k: 'Movies', cat: 'cinema', i: 'clapperboard' }, { e: '⛸️', k: 'Ice skating', cat: 'ice-skating', i: 'snowflake' },
  { e: '🎳', k: 'Bowling', cat: 'bowling', i: 'circle-dot' }, { e: '🍻', k: 'Drinks', cat: 'nightlife', i: 'beer' },
  { e: '🍕', k: 'Dinner', cat: 'food', i: 'utensils' }, { e: '🎲', k: 'Board games', cat: 'board-games', i: 'dices' },
  { e: '🔐', k: 'Escape room', cat: 'escape-room', i: 'key-round' }, { e: '⚽', k: 'Football', cat: 'sports', i: 'trophy' },
  { e: '🥾', k: 'Hike', cat: 'outdoor', i: 'mountain' }, { e: '🎤', k: 'Karaoke', cat: 'karaoke', i: 'mic-vocal' },
  { e: '🌅', k: 'Sunset on the hills', cat: 'viewpoint', i: 'sunset' }, { e: '🚗', k: 'Day trip', cat: 'daytrip', i: 'car' },
  { e: '🎂', k: 'Birthday', cat: null, i: 'cake' }, { e: '🎮', k: 'Game night', cat: 'gaming', i: 'gamepad-2' },
];
const EMOJIS = ['🎉', '🎬', '⛸️', '🎳', '🍻', '🍕', '🍣', '☕', '🎲', '🔐', '⚽', '🏀', '🎾', '🥾', '🚴', '🏊', '🎤', '🎭', '🎶', '🌅', '🏕️', '🚗', '🎂', '🎮', '🧗', '🛍️', '🍷', '🔥'];
// Default plan emoji (user-facing content) for a place category
const CAT_EMOJI = {
  cinema: '🎬', 'ice-skating': '⛸️', bowling: '🎳', billiards: '🎱', 'escape-room': '🔐', karaoke: '🎤', 'board-games': '🎲', gaming: '🎮',
  climbing: '🧗', trampoline: '🤸', karting: '🏎️', paintball: '🎯', sports: '⚽', swimming: '🏊', outdoor: '🏕️', park: '🌳', viewpoint: '🌅',
  walk: '🚶', museum: '🏛️', culture: '🎭', nightlife: '🍸', food: '🍽️', mall: '🛍️', daytrip: '🚗',
};
const planEmojiFor = (c) => CAT_EMOJI[c] || '📍';

let placesCache = null;
async function loadPlaces() {
  if (!placesCache) placesCache = (await api.get('/places')).places;
  return placesCache;
}

function pickEmoji(current, onPick) {
  openSheet((close) => html`<div class="emoji-grid va-fit">${EMOJIS.map((em) => html`
    <button class=${em === current ? 'active' : ''} aria-label=${em} onClick=${() => { onPick(em); close(); }}>${em}</button>`)}</div>`, { title: t('Pick an emoji') });
}

export default function NewEvent({ route }) {
  const editId = route.params.id;
  const qp = route.query || {};
  const [loaded, setLoaded] = useState(!editId && !qp.copy && !qp.placeId);
  const [f, setF] = useState({
    title: qp.title || '', emoji: qp.emoji || '🎉', category: null, placeId: null, locationText: '',
    description: [qp.text, qp.url].filter(Boolean).join('\n'), costNote: '', startsAt: qp.startsAt ? Number(qp.startsAt) : null, endsAt: null,
    minPeople: '', maxPeople: '', rsvpDeadline: null, dateOptions: [], mode: 'exact', inviteIds: null,
  });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [optVal, setOptVal] = useState('');
  useStore();

  useEffect(() => {
    (async () => {
      const src = editId || qp.copy;
      if (src) {
        const e = await api.get(`/events/${src}`);
        set({
          title: e.title, emoji: e.emoji, category: e.category, placeId: e.placeId, locationText: e.locationText, description: e.description,
          costNote: e.costNote, minPeople: e.minPeople || '', maxPeople: e.maxPeople || '',
          startsAt: editId ? e.startsAt : null, endsAt: editId ? e.endsAt : null, rsvpDeadline: editId ? e.rsvpDeadline : null,
        });
        if (e.minPeople || e.maxPeople || e.costNote) setMore(true);
      }
      if (qp.placeId) {
        const p = (await loadPlaces()).find((x) => x.id === qp.placeId);
        if (p) set({ placeId: p.id, locationText: pName(p), emoji: planEmojiFor(p.category), category: p.category, title: qp.title || pName(p) });
      }
      setLoaded(true);
    })().catch(errToast);
  }, [editId, qp.copy, qp.placeId]);

  const title = editId ? t('Edit plan') : t('New plan');
  const backTo = editId ? `/event/${editId}` : '/';
  if (!loaded) {
    return html`<${AppBar} title=${title} back=${backTo} />
      <main class="page"><${Skeleton} h=${120} n=${3} /></main>`;
  }

  const today = new Date();
  if (today.getHours() < 19) today.setHours(19, 0, 0, 0); else today.setHours(today.getHours() + 1, 0, 0, 0);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(19, 0, 0, 0);
  const quick = [
    [t('Today'), today.getTime()], [t('Tomorrow'), tomorrow.getTime()],
    [t('Fri'), nextWeekday(5, 20)], [t('Sat'), nextWeekday(6, 18)], [t('Sun'), nextWeekday(0, 11)],
  ];
  const addOption = (ts) => { if (ts && !f.dateOptions.includes(ts)) set({ dateOptions: [...f.dateOptions, ts].sort((a, b) => a - b) }); };
  const pollMode = f.mode === 'poll' && !editId;

  const choosePlace = () => pickPlace((p) => setF((x) => ({
    ...x, placeId: p.id, locationText: pName(p), category: p.category,
    emoji: x.emoji === '🎉' ? planEmojiFor(p.category) : x.emoji, title: x.title || pName(p),
  })));

  const submit = async () => {
    if (!f.title.trim()) return toast(t('Give it a title'), 'error');
    const body = {
      title: f.title, emoji: f.emoji, category: f.category, placeId: f.placeId, locationText: f.locationText, description: f.description,
      costNote: f.costNote, minPeople: f.minPeople ? Number(f.minPeople) : null, maxPeople: f.maxPeople ? Number(f.maxPeople) : null,
      rsvpDeadline: f.rsvpDeadline, endsAt: f.endsAt,
    };
    if (f.placeId && !editId) { const p = placesCache?.find((x) => x.id === f.placeId); if (p) { body.lat = p.lat; body.lng = p.lng; } }
    if (!f.placeId) { body.lat = null; body.lng = null; }
    if (pollMode) {
      if (f.dateOptions.length < 2) return toast(t('Add at least two date options'), 'error');
      body.dateOptions = f.dateOptions;
    } else {
      if (!f.startsAt) return toast(t('Pick a date'), 'error');
      body.startsAt = f.startsAt;
    }
    if (f.inviteIds) body.inviteIds = f.inviteIds;
    setBusy(true);
    try {
      const e = editId ? await api.patch(`/events/${editId}`, body) : await api.post('/events', body);
      toast(editId ? t('Saved') : t('Sent to the crew!'));
      go(`/event/${e.id}`);
    } catch (x) { errToast(x); } finally { setBusy(false); }
  };

  const others = store.users.filter((u) => u.id !== store.me.id);
  const toggleInvite = (id) => set({ inviteIds: f.inviteIds.includes(id) ? f.inviteIds.filter((x) => x !== id) : [...f.inviteIds, id] });

  return html`
    <${AppBar} title=${title} back=${backTo} />
    <main class="page">
      ${!editId ? html`
        <div class="t-overline mb-2">${t('Quick start')}</div>
        <div class="chips mb-4">${TEMPLATES.map((tp) => html`
          <button class=${`chip ${f.title === t(tp.k) ? 'active brand' : ''}`} onClick=${() => set({ title: t(tp.k), emoji: tp.e, category: tp.cat })}>
            <${Icon} name=${tp.i} />${t(tp.k)}
          </button>`)}</div>` : null}

      <section class="card">
        <div class="row gap-3">
          <button class="ne-emoji" aria-label=${t('Change emoji')} title=${t('Change emoji')} onClick=${() => pickEmoji(f.emoji, (em) => set({ emoji: em }))}>${f.emoji}</button>
          <input class="input ne-title grow" type="text" maxlength="100" aria-label=${t('Title')} placeholder=${t('What are we doing?')}
            value=${f.title} onInput=${(e) => set({ title: e.target.value })} />
        </div>

        <div class="field mt-4">
          <label class="field-label" for="ne-where">${t('Where')}</label>
          ${f.placeId ? html`
            <div class="ne-place">
              <${Tile} icon=${catIcon(f.category)} tint=${catColor(f.category)} size="sm" />
              <div class="grow">
                <div class="t-strong ellipsis">${f.locationText}</div>
                ${f.category ? html`<div class="t-xs t-muted">${catLabel(f.category)}</div>` : null}
              </div>
              <button class="icon-btn sm" aria-label=${t('Change place')} onClick=${choosePlace}><${Icon} name="pencil" size=${16} /></button>
              <button class="icon-btn sm" aria-label=${t('Remove place')} onClick=${() => set({ placeId: null, locationText: '' })}><${Icon} name="x" size=${18} /></button>
            </div>`
          : html`
            <div class="input-group">
              <div class="input-icon grow">
                <${Icon} name="map-pin" size=${18} />
                <input id="ne-where" type="text" maxlength="200" placeholder=${t('Address or meeting point')} value=${f.locationText} onInput=${(e) => set({ locationText: e.target.value })} />
              </div>
              <button class="btn btn-secondary" onClick=${choosePlace}><${Icon} name="map" size=${18} />${t('Pick')}</button>
            </div>`}
        </div>
      </section>

      <section class="card mt-3">
        <div class="ne-card-head">
          <h2 class="t-h3 row gap-2"><${Icon} name="calendar-clock" size=${18} class="t-faint" />${t('When')}</h2>
          ${!editId ? html`<div class="ne-seg"><${Segmented} value=${f.mode} onChange=${(mode) => set({ mode })}
            options=${[{ value: 'exact', label: t('Exact') }, { value: 'poll', label: t('Let them vote') }]} /></div>` : null}
        </div>
        ${!pollMode ? html`
          <div class="chips mb-3">${quick.map(([l, ts]) => html`
            <button class=${`chip ${f.startsAt === ts ? 'active brand' : ''}`} onClick=${() => set({ startsAt: ts })}>${l} <span class="tnum va-dim">${fmtTime(ts)}</span></button>`)}</div>
          <div class="field">
            <input type="datetime-local" aria-label=${t('Date and time')} value=${toInput(f.startsAt)} onInput=${(e) => set({ startsAt: fromInput(e.target.value) })} />
            ${f.startsAt ? html`<div class="field-hint row gap-1"><${Icon} name="calendar-check" size=${14} />${whenText(f.startsAt)}</div>` : null}
          </div>`
        : html`
          <p class="t-sm t-muted mb-3">${t('Add 2+ options. Everyone votes, you lock the winner, and people who said yes are automatically marked as going.')}</p>
          <div class="chips mb-3">${quick.map(([l, ts]) => html`
            <button class="chip" disabled=${f.dateOptions.includes(ts)} onClick=${() => addOption(ts)}><${Icon} name="plus" />${l} <span class="tnum va-dim">${fmtTime(ts)}</span></button>`)}</div>
          <div class="input-group">
            <input class="input" type="datetime-local" aria-label=${t('Date and time')} value=${optVal} onInput=${(e) => setOptVal(e.target.value)} />
            <button class="btn btn-secondary" disabled=${!optVal} onClick=${() => { addOption(fromInput(optVal)); setOptVal(''); }}><${Icon} name="plus" size=${18} />${t('Add')}</button>
          </div>
          ${f.dateOptions.length ? html`<div class="group mt-3">${f.dateOptions.map((ts) => html`
            <div class="group-row">
              <${Tile} icon="calendar-days" tint="var(--info)" size="sm" />
              <span class="grow t-strong">${whenText(ts)}</span>
              <button class="icon-btn sm" aria-label=${t('Remove')} onClick=${() => set({ dateOptions: f.dateOptions.filter((x) => x !== ts) })}><${Icon} name="x" size=${18} /></button>
            </div>`)}</div>`
          : html`<p class="field-hint mt-3">${t('No dates added yet')}</p>`}`}
      </section>

      <section class="card mt-3">
        <div class="field">
          <label class="field-label" for="ne-details">${t('Details (optional)')}</label>
          <textarea id="ne-details" maxlength="3000" placeholder=${t('Anything people should know: tickets link, what to wear, plan B…')} value=${f.description} onInput=${(e) => set({ description: e.target.value })}></textarea>
        </div>
      </section>

      <details class="disclosure mt-3" open=${more} onToggle=${(e) => setMore(e.currentTarget.open)}>
        <summary>
          <${Tile} icon="sliders-horizontal" tint="var(--text-2)" size="sm" />
          <div class="grow"><div>${t('More options')}</div><div class="t-xs t-muted" style="font-weight:400">${t('People limits, cost, deadline, who gets notified')}</div></div>
          <${Icon} name="chevron-down" size=${18} class="chev" />
        </summary>
        <div class="body">
          <div class="grid-2">
            <div class="field"><label class="field-label" for="ne-min">${t('Min. people')}</label>
              <input id="ne-min" type="number" inputmode="numeric" min="1" max="200" placeholder="—" value=${f.minPeople} onInput=${(e) => set({ minPeople: e.target.value })} /></div>
            <div class="field"><label class="field-label" for="ne-max">${t('Max. people')}</label>
              <input id="ne-max" type="number" inputmode="numeric" min="1" max="500" placeholder="—" value=${f.maxPeople} onInput=${(e) => set({ maxPeople: e.target.value })} /></div>
          </div>
          <p class="field-hint mt-2">${t('Min: the plan is confirmed ("It\'s on!") automatically when enough people say yes. Max: extra people go to a waitlist and move up automatically.')}</p>
          <div class="field mt-4"><label class="field-label" for="ne-cost">${t('Cost')}</label>
            <input id="ne-cost" type="text" maxlength="120" placeholder=${t('e.g. ~12 € per person, skates included')} value=${f.costNote} onInput=${(e) => set({ costNote: e.target.value })} /></div>
          <div class="mt-4">
            <div class="field"><label class="field-label" for="ne-deadline">${t('Answer by (deadline)')}</label>
              <input id="ne-deadline" type="datetime-local" value=${toInput(f.rsvpDeadline)} onInput=${(e) => set({ rsvpDeadline: fromInput(e.target.value) })} /></div>
            <div class="field"><label class="field-label" for="ne-ends">${t('Ends at (optional)')}</label>
              <input id="ne-ends" type="datetime-local" value=${toInput(f.endsAt)} onInput=${(e) => set({ endsAt: fromInput(e.target.value) })} /></div>
          </div>
          ${!editId ? html`<div class="field mt-4">
            <span class="field-label">${t('Who gets notified')}</span>
            <${Segmented} value=${!!f.inviteIds} onChange=${(v) => set({ inviteIds: v ? [] : null })}
              options=${[{ value: false, label: t('Everyone'), icon: 'users' }, { value: true, label: t('Pick people'), icon: 'user-plus' }]} />
            ${f.inviteIds ? html`
              <div class="chips wrap mt-2">${others.map((u) => html`
                <button class=${`chip va-split-chip ${f.inviteIds.includes(u.id) ? 'active' : ''}`} aria-pressed=${f.inviteIds.includes(u.id)} onClick=${() => toggleInvite(u.id)}>
                  <${Avatar} user=${u} size="xs" />${u.displayName}
                </button>`)}</div>
              <p class="field-hint">${t('Everyone can still see the plan; only these people get a push.')}</p>` : null}
          </div>` : null}
        </div>
      </details>

      <div class="va-footer">
        <button class="btn btn-primary btn-lg btn-block" disabled=${busy} onClick=${submit}>
          <${Icon} name=${editId ? 'check' : 'send'} size=${18} />${editId ? t('Save changes') : t('Send to the crew')}
        </button>
      </div>
    </main>`;
}

/** Bottom sheet to pick a place from the catalogue. Calls onPick(place). */
export function pickPlace(onPick) {
  openSheet((close) => {
    const P = () => {
      const [list, setList] = useState(null);
      const [q, setQ] = useState('');
      const [cat, setCat] = useState(null);
      useEffect(() => { loadPlaces().then(setList).catch(errToast); }, []);
      const ql = q.trim().toLowerCase();
      const shown = list ? list.filter((p) => (!cat || p.category === cat) && (!ql || `${p.name.bg} ${p.name.en} ${p.address || ''}`.toLowerCase().includes(ql))).slice(0, 60) : [];
      const cats = list ? [...new Set(list.map((p) => p.category))] : [];
      return html`<div class="col gap-3 va-fit">
        <div class="input-icon">
          <${Icon} name="search" size=${18} />
          <input class="input" type="search" aria-label=${t('Search…')} placeholder=${t('Search…')} value=${q} onInput=${(e) => setQ(e.target.value)} />
        </div>
        ${list ? html`
          <div class="chips">
            <button class=${`chip ${!cat ? 'active' : ''}`} onClick=${() => setCat(null)}>${t('All')}</button>
            ${cats.map((c) => html`<button class=${`chip ${cat === c ? 'active' : ''}`} onClick=${() => setCat(cat === c ? null : c)}><${Icon} name=${catIcon(c)} />${catLabel(c)}</button>`)}
          </div>
          ${shown.length ? html`<div class="group">${shown.map((p) => {
            const st = hoursStatus(p);
            return html`<button class="group-row" onClick=${() => { onPick(p); close(); }}>
              <${Tile} icon=${catIcon(p.category)} tint=${catColor(p.category)} size="sm" />
              <div class="grow">
                <div class="t-strong ellipsis">${pName(p)}</div>
                <div class="t-xs t-muted ellipsis">${catLabel(p.category)}${p.address ? ` · ${p.address}` : ''}</div>
              </div>
              <span class="row gap-1 t-xs none"><span class=${`status-dot ${st.open ? 'open' : 'closed'}`}></span><span class=${`open-text ${st.open ? 'open' : 'closed'}`}>${st.open ? t('Open') : t('Closed')}</span></span>
            </button>`;
          })}</div>`
          : html`<${Empty} icon="search" title=${t('Nothing found')} />`}`
        : html`<${Skeleton} h=${56} n=${5} />`}
      </div>`;
    };
    return html`<${P} />`;
  }, { title: t('Pick a place') });
}
