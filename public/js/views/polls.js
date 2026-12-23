import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, LoadState, Empty, Avatars, Avatar, AppBar, Icon, Badge, Switch, Skeleton, userOf, store, toast, errToast, openSheet, openMenu, confirmSheet,
} from '../ui.js';
import { relTime, pName, toInput, fromInput, vibrate } from '../util.js';
import { pickPlace } from './new-event.js';

export default function Polls({ route }) {
  useStore();
  const q = useData('/polls', ['polls']);
  useEffect(() => {
    if (route.params.id && q.data) setTimeout(() => document.getElementById(`poll-${route.params.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
  }, [route.params.id, !!q.data]);
  return html`
    <${AppBar} title=${html`<span class="va-bar-title">${t('Polls')}</span>`} back="/more" actions=${html`
      <button class="btn btn-tonal btn-sm" onClick=${() => newPoll(q.reload)}><${Icon} name="plus" size=${16} />${t('New poll')}</button>`} />
    <main class="page">
      <header class="page-header">
        <h1 class="t-display">${t('Polls')}</h1>
        <p class="t-muted">${t('Can\'t agree? Vote.')}</p>
      </header>
      <${LoadState} q=${q} skeleton=${html`<${Skeleton} h=${220} n=${2} />`}>${(list) => list.length
        ? html`<div class="stack">${list.map((p) => html`<${Poll} key=${p.id} p=${p} reload=${q.reload} highlight=${String(p.id) === route.params.id} />`)}</div>`
        : html`<div class="card"><${Empty} icon="vote" tint="var(--info)" title=${t('No polls yet')}>
            <p>${t('Ask the crew: "What should we do Saturday?"')}</p>
            <button class="btn btn-primary mt-4" onClick=${() => newPoll(q.reload)}><${Icon} name="plus" size=${18} />${t('Create a poll')}</button>
          <//></div>`}<//>
    </main>`;
}

function Poll({ p, reload, highlight }) {
  const me = store.me.id;
  const [local, setLocal] = useState(p);
  useEffect(() => setLocal(p), [p]);
  const total = local.voterCount || 0;
  const maxVotes = Math.max(0, ...local.options.map((o) => o.voters.length));
  const vote = async (oid) => {
    if (local.closed) return;
    const mine = local.options.filter((o) => o.voters.includes(me)).map((o) => o.id);
    const next = mine.includes(oid) ? mine.filter((x) => x !== oid) : local.multi ? [...mine, oid] : [oid];
    try { setLocal(await api.post(`/polls/${p.id}/vote`, { optionIds: next })); vibrate(); } catch (x) { errToast(x); }
  };
  const addOption = () => openSheet((close) => {
    const F = () => {
      const [label, setLabel] = useState('');
      const [busy, setBusy] = useState(false);
      const save = async () => {
        if (!label.trim()) return;
        setBusy(true);
        try { setLocal(await api.post(`/polls/${p.id}/options`, { label: label.trim() })); close(); } catch (x) { errToast(x); setBusy(false); }
      };
      return html`<div class="va-fit">
        <div class="field">
          <label class="field-label" for="poll-new-opt">${local.question}</label>
          <input id="poll-new-opt" type="text" maxlength="100" placeholder=${t('Option')} value=${label} ref=${(el) => el && setTimeout(() => el.focus(), 50)}
            onInput=${(e) => setLabel(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') save(); }} />
        </div>
        <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy || !label.trim()} onClick=${save}><${Icon} name="plus" size=${18} />${t('Add option')}</button>
      </div>`;
    };
    return html`<${F} />`;
  }, { title: t('New option') });
  const closePoll = async () => { try { setLocal(await api.post(`/polls/${p.id}/close`)); } catch (x) { errToast(x); } };
  const del = async () => {
    if (await confirmSheet(t('Delete this poll?'), { danger: true, ok: t('Delete') })) { await api.del(`/polls/${p.id}`).catch(errToast); reload(); }
  };
  const menu = () => openMenu([
    !local.closed && { icon: 'circle-plus', label: t('Add option'), onClick: addOption },
    !local.closed && { icon: 'lock', label: t('Close poll'), onClick: closePoll },
    { sep: true },
    { icon: 'trash-2', label: t('Delete poll'), danger: true, onClick: del },
  ]);
  const leader = maxVotes ? local.options.find((o) => o.voters.length === maxVotes) : null;
  const target = local.closed ? leader : maxVotes ? leader : null;
  const planHref = target ? `#/new?title=${encodeURIComponent(target.label)}${target.placeId ? `&placeId=${target.placeId}` : ''}` : null;
  const creator = userOf(p.creatorId);

  return html`<article class=${`card ${highlight ? 'accent' : ''}`} id=${`poll-${p.id}`}>
    <div class="row top gap-3">
      <${Avatar} user=${creator} size="sm" />
      <div class="grow">
        <h2 class="t-h3">${local.question}</h2>
        <div class="t-xs t-muted mt-1">${creator.displayName} · ${relTime(p.createdAt)} · ${local.multi ? t('multiple choice') : t('single choice')}${local.closesAt && !local.closed ? ` · ${t('closes')} ${relTime(local.closesAt)}` : ''}</div>
      </div>
      ${local.closed ? html`<${Badge} icon="lock">${t('Closed')}<//>` : null}
      ${local.canEdit ? html`<button class="icon-btn sm" style="margin:-4px -6px 0 0" aria-label=${t('More')} onClick=${menu}><${Icon} name="ellipsis" size=${18} /></button>` : null}
    </div>

    <div class="mt-4" role="group" aria-label=${local.question}>${local.options.map((o) => {
      const mine = o.voters.includes(me);
      const pct = total ? Math.round((o.voters.length / total) * 100) : 0;
      const lead = maxVotes > 0 && o.voters.length === maxVotes;
      return html`<button class=${`poll-opt ${mine ? 'mine' : ''} ${lead ? 'lead' : ''}`} disabled=${local.closed} aria-pressed=${mine} onClick=${() => vote(o.id)}>
        <span class="fill" style=${`width:${pct}%`}></span>
        <span class=${`poll-check ${local.multi ? 'multi' : ''}`}><${Icon} name="check" size=${14} stroke=${3} /></span>
        <span class="label">${o.label}</span>
        ${o.placeId ? html`<${Icon} name="map-pin" size=${15} class="t-faint" />` : null}
        ${lead && total ? html`<${Icon} name="crown" size=${16} class="t-warning" />` : null}
        <${Avatars} ids=${o.voters} max=${3} size="xs" />
        <span class="pct">${pct}%</span>
      </button>`;
    })}</div>

    <div class="row between mt-3">
      <span class="row gap-1 t-xs t-muted"><${Icon} name="users" size=${14} />${t('{n} voted', { n: total })}</span>
      ${!local.closed ? html`<button class="btn btn-ghost btn-sm" onClick=${addOption}><${Icon} name="plus" size=${16} />${t('Option')}</button>` : null}
    </div>
    ${planHref ? html`<a class="btn btn-tonal btn-block mt-3" href=${planHref}><${Icon} name="calendar-plus" size=${18} />${t('Make the winner a plan')}</a>` : null}
  </article>`;
}

function newPoll(onDone) {
  openSheet((close) => {
    const F = () => {
      const [question, setQuestion] = useState('');
      const [options, setOptions] = useState([{ label: '' }, { label: '' }]);
      const [multi, setMulti] = useState(true);
      const [closesAt, setClosesAt] = useState(null);
      const [busy, setBusy] = useState(false);
      const setOpt = (i, patch) => setOptions((cur) => cur.map((o, j) => (j === i ? { ...o, ...patch } : o)));
      const fromWishlist = async () => {
        try {
          const d = await api.get('/places');
          const top = d.places.map((p) => ({ p, n: (d.wishes[p.id] || []).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 6);
          if (!top.length) return toast(t('The wishlist is empty — star some places first'), 'error');
          setOptions(top.map(({ p }) => ({ label: pName(p), placeId: p.id })));
          if (!question) setQuestion(t('Where should we go next?'));
        } catch (x) { errToast(x); }
      };
      const submit = async () => {
        setBusy(true);
        try {
          await api.post('/polls', { question, options: options.filter((o) => o.label.trim()), multi, closesAt });
          close(); onDone(); toast(t('Poll sent!'));
        } catch (x) { errToast(x); setBusy(false); }
      };
      const suggestions = [t('What should we do this weekend?'), t('Which movie?'), t('Where for dinner?'), t('Which day works?')];
      return html`<div class="va-fit">
        <div class="field">
          <label class="field-label" for="poll-q">${t('Question')}</label>
          <input id="poll-q" type="text" maxlength="160" placeholder=${t('What should we do this weekend?')} value=${question} onInput=${(e) => setQuestion(e.target.value)} />
          <div class="chips wrap mt-1">${suggestions.map((s) => html`<button class=${`chip ${question === s ? 'active' : ''}`} onClick=${() => setQuestion(s)}>${s}</button>`)}</div>
        </div>

        <div class="field">
          <span class="field-label">${t('Options')}</span>
          ${options.map((o, i) => html`<div class="input-group">
            <input type="text" maxlength="100" aria-label=${`${t('Option')} ${i + 1}`} placeholder=${`${t('Option')} ${i + 1}`} value=${o.label} onInput=${(e) => setOpt(i, { label: e.target.value, placeId: null })} />
            <button class="icon-btn filled" style=${o.placeId ? 'color:var(--primary)' : ''} aria-label=${t('Pick a place')} title=${t('Pick a place')}
              onClick=${() => pickPlace((p) => setOpt(i, { label: pName(p), placeId: p.id }))}><${Icon} name="map-pin" size=${18} /></button>
            ${options.length > 2 ? html`<button class="icon-btn" aria-label=${t('Remove')} onClick=${() => setOptions(options.filter((_, j) => j !== i))}><${Icon} name="x" size=${18} /></button>` : null}
          </div>`)}
          <div class="row wrap gap-2">
            <button class="btn btn-ghost btn-sm" onClick=${() => setOptions([...options, { label: '' }])}><${Icon} name="plus" size=${16} />${t('Add option')}</button>
            <button class="btn btn-ghost btn-sm" onClick=${fromWishlist}><${Icon} name="star" size=${16} />${t('Fill options from the crew wishlist')}</button>
          </div>
        </div>

        <div class="group mt-4">
          <div class="group-row">
            <div class="grow"><div class="t-strong">${t('Allow multiple choices')}</div><div class="t-xs t-muted">${t('People can vote for more than one option')}</div></div>
            <${Switch} checked=${multi} onChange=${setMulti} label=${t('Allow multiple choices')} />
          </div>
        </div>

        <div class="field mt-4">
          <label class="field-label" for="poll-closes">${t('Closes at (optional)')}</label>
          <input id="poll-closes" type="datetime-local" value=${toInput(closesAt)} onInput=${(e) => setClosesAt(fromInput(e.target.value))} />
        </div>

        <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy} onClick=${submit}><${Icon} name="send" size=${18} />${t('Send poll')}</button>
      </div>`;
    };
    return html`<${F} />`;
  }, { title: t('New poll') });
}
