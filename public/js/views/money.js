import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api, emit } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, LoadState, Empty, Avatar, Avatars, AppBar, Icon, Skeleton, SectionHead, userOf, store, toast, errToast, openSheet, confirmSheet,
} from '../ui.js';
import { money, parseMoney, relTime, fmtDay } from '../util.js';

const canManage = (...ids) => ids.includes(store.me.id) || store.me.role === 'admin';

export default function Money() {
  const s = useStore();
  const q = useData('/money', ['money']);
  return html`
    <${AppBar} title=${html`<span class="va-bar-title">${t('Money')}</span>`} back="/more" actions=${html`
      <button class="btn btn-tonal btn-sm" onClick=${() => addExpenseSheet({})}><${Icon} name="plus" size=${16} />${t('Add cost')}</button>`} />
    <main class="page">
      <header class="page-header">
        <h1 class="t-display">${t('Money')}</h1>
        <p class="t-muted">${t('Who paid, who owes — no awkward math.')}</p>
      </header>
      <${LoadState} q=${q} skeleton=${html`<div class="col gap-4"><div class="skeleton" style="height:150px"></div><${Skeleton} h=${64} n=${3} /></div>`}>${(d) => {
        const myNet = d.net[s.me.id] || 0;
        const mine = d.transfers.filter((x) => x.from === s.me.id || x.to === s.me.id);
        const others = d.transfers.filter((x) => !mine.includes(x));
        const delExpense = async (x) => {
          if (await confirmSheet(t('Delete this expense?'), { danger: true, ok: t('Delete') })) { await api.del(`/expenses/${x.id}`).catch(errToast); q.reload(); }
        };
        const undo = async (x) => { await api.del(`/settlements/${x.id}`).catch(errToast); q.reload(); };
        return html`
          <section class="card balance">
            <div class="t-overline">${t('Your balance')}</div>
            <div class=${`amount ${myNet > 0 ? 'pos' : myNet < 0 ? 'neg' : ''}`}>${myNet > 0 ? '+' : ''}${money(myNet)}</div>
            <div class="t-sm t-muted mt-1">${myNet > 0 ? t('People owe you') : myNet < 0 ? t('You owe the crew') : t('All square')}</div>
          </section>

          ${mine.length ? html`<section class="section">
            <${SectionHead} title=${t('Your transfers')} />
            <div class="group">${mine.map((x) => html`<${Transfer} x=${x} reload=${q.reload} />`)}</div>
          </section>` : null}
          ${others.length ? html`<section class="section">
            <${SectionHead} title=${t('Others')} />
            <div class="group">${others.map((x) => html`<${Transfer} x=${x} reload=${q.reload} />`)}</div>
          </section>` : null}
          ${d.transfers.length ? html`<p class="t-xs t-faint mt-2 row gap-1"><${Icon} name="info" size=${14} />${t('Debts are simplified so the crew needs the fewest possible transfers.')}</p>` : null}

          <section class="section">
            <${SectionHead} title=${t('Expenses')} />
            ${d.expenses.length ? html`<div class="group">${d.expenses.map((x) => html`
              <div class="group-row" style="align-items:flex-start">
                <${Avatar} user=${x.payerId} />
                <div class="grow">
                  <div class="row between top gap-3">
                    <span class="t-strong">${x.description}</span>
                    <span class="t-strong tnum none">${money(x.amountCents)}</span>
                  </div>
                  <div class="t-xs t-muted">${t('{name} paid', { name: userOf(x.payerId).displayName })} · ${relTime(x.createdAt)}</div>
                  ${x.eventTitle ? html`<a class="t-xs row gap-1 mt-1" href=${`#/event/${x.eventId}`}><${Icon} name="calendar-days" size=${13} /><span class="ellipsis">${x.eventEmoji} ${x.eventTitle}</span></a>` : null}
                  <div class="row between mt-2">
                    <div class="row gap-2">
                      <${Avatars} ids=${x.shares.map((sh) => sh.userId)} max=${6} size="xs" />
                      <span class="t-xs t-muted">${t('your share')}: <span class="tnum">${money(x.shares.find((sh) => sh.userId === s.me.id)?.cents || 0)}</span></span>
                    </div>
                    ${canManage(x.payerId, x.createdBy) ? html`<button class="icon-btn sm" aria-label=${t('Delete')} onClick=${() => delExpense(x)}><${Icon} name="trash-2" size=${17} /></button>` : null}
                  </div>
                </div>
              </div>`)}</div>`
            : html`<div class="card"><${Empty} icon="receipt" tint="var(--success)" title=${t('No expenses yet')}>
                <p>${t('Someone bought the tickets? Add it here.')}</p>
                <button class="btn btn-primary mt-4" onClick=${() => addExpenseSheet({})}><${Icon} name="plus" size=${18} />${t('Add cost')}</button>
              <//></div>`}
          </section>

          ${d.settlements.length ? html`<section class="section">
            <${SectionHead} title=${t('Payments')} />
            <div class="group">${d.settlements.map((x) => html`
              <div class="group-row">
                <${Avatars} ids=${[x.from, x.to]} size="sm" />
                <div class="grow">
                  <div class="row gap-1 t-sm t-strong"><span class="ellipsis">${userOf(x.from).displayName}</span><${Icon} name="arrow-right" size=${14} class="t-faint" /><span class="ellipsis">${userOf(x.to).displayName}</span></div>
                  <div class="t-xs t-muted">${relTime(x.createdAt)}</div>
                </div>
                <span class="t-strong tnum">${money(x.cents)}</span>
                ${canManage(x.createdBy) ? html`<button class="icon-btn sm" aria-label=${t('Undo')} title=${t('Undo')} onClick=${() => undo(x)}><${Icon} name="rotate-ccw" size=${17} /></button>` : null}
              </div>`)}</div>
          </section>` : null}`;
      }}<//>
    </main>`;
}

function Transfer({ x, reload }) {
  const me = store.me.id;
  const from = userOf(x.from); const to = userOf(x.to);
  const iPay = x.from === me; const iGet = x.to === me;
  const pay = async () => {
    if (!(await confirmSheet(t('Mark {amount} from {from} to {to} as paid?', { amount: money(x.cents), from: from.displayName, to: to.displayName })))) return;
    try { await api.post('/settlements', { fromUserId: x.from, toUserId: x.to, amountCents: x.cents }); toast(t('Settled')); reload(); } catch (e) { errToast(e); }
  };
  return html`<div class="group-row">
    ${iPay ? html`<${Avatar} user=${to} />` : iGet ? html`<${Avatar} user=${from} />` : html`<${Avatars} ids=${[x.from, x.to]} size="sm" />`}
    <div class="grow">
      <div class="t-strong ellipsis">${iPay ? t('You pay {name}', { name: to.displayName }) : iGet ? t('{name} pays you', { name: from.displayName })
        : html`<span class="row gap-1"><span class="ellipsis">${from.displayName}</span><${Icon} name="arrow-right" size=${14} class="t-faint" /><span class="ellipsis">${to.displayName}</span></span>`}</div>
      <div class=${`t-sm t-strong tnum ${iPay ? 't-danger' : iGet ? 't-success' : 't-muted'}`}>${money(x.cents)}</div>
    </div>
    ${iPay || iGet || store.me.role === 'admin' ? html`<button class="btn btn-success btn-sm" onClick=${pay}><${Icon} name="check" size=${16} stroke=${2.4} />${t('Paid')}</button>` : null}
  </div>`;
}

export function addExpenseSheet({ eventId = null, participantIds = null }) {
  openSheet((close) => {
    const F = () => {
      const s = useStore();
      const [amount, setAmount] = useState('');
      const [desc, setDesc] = useState('');
      const [payer, setPayer] = useState(s.me.id);
      const [ids, setIds] = useState(participantIds?.length ? participantIds : s.users.map((u) => u.id));
      const [ev, setEv] = useState(eventId);
      const [events, setEvents] = useState([]);
      const [busy, setBusy] = useState(false);
      useEffect(() => { api.get('/events?scope=past').then((p) => api.get('/events').then((u) => setEvents([...u, ...p].filter((e) => e.startsAt).slice(0, 30)))).catch(() => {}); }, []);
      const cents = parseMoney(amount);
      const toggle = (id) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
      const submit = async () => {
        if (!cents) return toast(t('Enter an amount'), 'error');
        setBusy(true);
        try {
          await api.post('/expenses', { amountCents: cents, description: desc || t('Expense'), payerId: payer, participantIds: ids, eventId: ev });
          close(); toast(t('Added — everyone sees their share')); emit('live:money', {}); if (ev) emit('live:event', { id: ev });
        } catch (x) { errToast(x); setBusy(false); }
      };
      return html`<div class="va-fit">
        <div class="field">
          <label class="field-label" for="exp-amount">${t('Amount (€)')}</label>
          <div class="input-icon">
            <${Icon} name="euro" size=${20} />
            <input id="exp-amount" class="amount-input" type="text" inputmode="decimal" placeholder="0.00" value=${amount} onInput=${(e) => setAmount(e.target.value)} />
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="exp-desc">${t('For what')}</label>
          <input id="exp-desc" type="text" maxlength="100" placeholder=${t('Tickets, pizza…')} value=${desc} onInput=${(e) => setDesc(e.target.value)} />
        </div>
        <div class="field">
          <label class="field-label" for="exp-payer">${t('Paid by')}</label>
          <select id="exp-payer" value=${payer} onChange=${(e) => setPayer(Number(e.target.value))}>${s.users.map((u) => html`<option value=${u.id}>${u.emoji} ${u.displayName}${u.id === s.me.id ? ` (${t('me')})` : ''}</option>`)}</select>
        </div>
        <div class="field">
          <label class="field-label" for="exp-plan">${t('Plan (optional)')}</label>
          <select id="exp-plan" value=${ev || ''} onChange=${(e) => setEv(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            ${events.map((e) => html`<option value=${e.id}>${e.emoji} ${e.title} · ${fmtDay(e.startsAt)}</option>`)}
          </select>
        </div>
        <div class="field">
          <div class="row between">
            <span class="field-label">${t('Split between')} · ${ids.length}</span>
            <div class="row gap-1">
              <button class="btn btn-ghost btn-sm" onClick=${() => setIds(s.users.map((u) => u.id))}>${t('All')}</button>
              <button class="btn btn-ghost btn-sm" onClick=${() => setIds([])}>${t('None')}</button>
            </div>
          </div>
          <div class="chips wrap">${s.users.map((u) => html`
            <button class=${`chip va-split-chip ${ids.includes(u.id) ? 'active' : ''}`} aria-pressed=${ids.includes(u.id)} onClick=${() => toggle(u.id)}>
              <${Avatar} user=${u} size="xs" />${u.displayName}
            </button>`)}</div>
        </div>
        ${cents && ids.length ? html`<div class="banner info mt-4">
          <${Icon} name="coins" size=${20} style="color:var(--info)" />
          <span class="grow t-sm">${t('Each pays')}</span>
          <b class="tnum">${money(Math.ceil(cents / ids.length))}</b>
        </div>` : null}
        <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy} onClick=${submit}><${Icon} name="plus" size=${18} />${t('Add cost')}</button>
      </div>`;
    };
    return html`<${F} />`;
  }, { title: t('Add a cost') });
}
