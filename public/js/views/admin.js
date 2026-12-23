import { html, useState } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, LoadState, Avatar, Badge, Icon, Tile, Empty, Skeleton, AppBar, SectionHead, store, toast, errToast,
  openSheet, openMenu, confirmSheet, refreshUsers,
} from '../ui.js';
import { relTime, copy, share, fmtDay } from '../util.js';

const inviteUrl = (code) => `${location.origin}/#/invite/${code}`;

function inviteMessage(code) {
  const b = store.boot.brand;
  return t('Hey! 👋 I made an app for our crew so we stop losing plans in chats. Join here (takes 30 sec): {url}\n\nAfter joining, add it to your home screen and turn on notifications 🔔', { url: inviteUrl(code), name: b.name });
}

function ShareLinks({ text }) {
  return html`<div class="grid-2">
    <button class="btn btn-secondary" onClick=${() => share({ title: store.boot.brand.name, text }).then((r) => r === 'copied' && toast(t('Copied!')))}><${Icon} name="share-2" size=${18} />${t('Share')}</button>
    <button class="btn btn-secondary" onClick=${() => { copy(text); toast(t('Copied!')); }}><${Icon} name="copy" size=${18} />${t('Copy')}</button>
    <a class="btn btn-secondary" href=${`viber://forward?text=${encodeURIComponent(text)}`}><${Icon} name="messages-square" size=${18} style="color:#7360F2" />Viber</a>
    <a class="btn btn-secondary" target="_blank" rel="noopener" href=${`https://wa.me/?text=${encodeURIComponent(text)}`}><${Icon} name="message-circle" size=${18} style="color:#25D366" />WhatsApp</a>
  </div>`;
}

/** Success header used at the top of "done" sheets. */
function Done({ icon = 'circle-check', title, children }) {
  return html`<div class="row gap-3">
    <${Tile} icon=${icon} tint="var(--success)" />
    <div class="grow"><div class="t-h2">${title}</div>${children ? html`<div class="t-sm t-muted mt-1">${children}</div>` : null}</div>
  </div>`;
}

// ---------- sheets ----------
function InviteForm({ close, onCreated }) {
  const [f, setF] = useState({ maxUses: 15, days: 14, note: '' });
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(false);
  if (code) {
    const msg = inviteMessage(code);
    return html`<div class="col gap-4">
      <${Done} title=${t('Invite link ready')}>${t('Send this message to your group chat — each friend creates their own account.')}<//>
      <div class="input-group">
        <input class="input" type="text" readonly aria-label=${t('Invite link')} value=${inviteUrl(code)} onFocus=${(e) => e.target.select()} />
        <button class="btn btn-secondary" aria-label=${t('Copy')} onClick=${() => { copy(inviteUrl(code)); toast(t('Copied!')); }}><${Icon} name="copy" size=${18} /></button>
      </div>
      <div class="msg-preview">${msg}</div>
      <${ShareLinks} text=${msg} />
      <button class="btn btn-ghost btn-block" onClick=${close}>${t('Done')}</button>
    </div>`;
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { const r = await api.post('/admin/invites', f); setCode(r.code); onCreated(); } catch (x) { errToast(x); }
    setBusy(false);
  };
  return html`<form class="col gap-4" onSubmit=${submit}>
    <p class="t-sm t-muted">${t('One link for the whole group chat is easiest. Set how many people can use it.')}</p>
    <div class="grid-2">
      <div class="field"><label class="field-label" for="inv-uses">${t('How many people')}</label>
        <input id="inv-uses" type="number" inputmode="numeric" min="1" max="50" value=${f.maxUses} onInput=${(e) => setF({ ...f, maxUses: Number(e.target.value) })} /></div>
      <div class="field" style="margin-top:0"><label class="field-label" for="inv-days">${t('Valid for (days)')}</label>
        <input id="inv-days" type="number" inputmode="numeric" min="1" max="90" value=${f.days} onInput=${(e) => setF({ ...f, days: Number(e.target.value) })} /></div>
    </div>
    <div class="field"><label class="field-label" for="inv-note">${t('Note (shown on the invite page)')}</label>
      <input id="inv-note" type="text" maxlength="80" placeholder=${t('e.g. For the Saturday crew 🍻')} value=${f.note} onInput=${(e) => setF({ ...f, note: e.target.value })} /></div>
    <button class="btn btn-primary btn-lg btn-block" disabled=${busy}><${Icon} name="link" size=${18} />${t('Create link')}</button>
  </form>`;
}

function UserForm({ close, onCreated }) {
  const [f, setF] = useState({ displayName: '', username: '' });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  if (res) {
    const msg = t('Your account for {app}: {url}\nUsername: {u}\nTemporary password: {p}\n(you\'ll choose your own after logging in)', { app: store.boot.brand.name, url: location.origin, u: res.username, p: res.tempPassword });
    return html`<div class="col gap-4">
      <${Done} title=${t('Account created')}>${t('Send them these login details. They\'ll pick their own password after logging in.')}<//>
      <div class="msg-preview">${msg}</div>
      <${ShareLinks} text=${msg} />
      <button class="btn btn-ghost btn-block" onClick=${close}>${t('Done')}</button>
    </div>`;
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { const r = await api.post('/admin/users', f); setRes(r); onCreated(); } catch (x) { errToast(x); }
    setBusy(false);
  };
  return html`<form class="col gap-4" onSubmit=${submit}>
    <p class="t-sm t-muted">${t('For friends who won\'t use an invite link. You get a temporary password to send them.')}</p>
    <div>
      <div class="field"><label class="field-label" for="nu-name">${t('Name')}</label>
        <input id="nu-name" type="text" maxlength="40" required value=${f.displayName} onInput=${(e) => setF({ ...f, displayName: e.target.value })} /></div>
      <div class="field"><label class="field-label" for="nu-user">${t('Username (latin)')}</label>
        <input id="nu-user" type="text" autocapitalize="none" autocomplete="off" spellcheck="false" required value=${f.username} onInput=${(e) => setF({ ...f, username: e.target.value })} />
        <span class="field-hint">${t('Username: 2–32 latin letters, digits, . _ -')}</span></div>
    </div>
    <button class="btn btn-primary btn-lg btn-block" disabled=${busy}><${Icon} name="user-plus" size=${18} />${t('Create')}</button>
  </form>`;
}

function BroadcastForm({ close }) {
  const [f, setF] = useState({ title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/admin/broadcast', f); close(); toast(t('Sent')); } catch (x) { errToast(x); setBusy(false); }
  };
  return html`<form class="col gap-4" onSubmit=${submit}>
    <p class="t-sm t-muted">${t('Goes to everyone as a push notification and lands in their inbox. Ignores quiet hours, so use it sparingly.')}</p>
    <div>
      <div class="field"><label class="field-label" for="bc-title">${t('Title')}</label>
        <input id="bc-title" type="text" maxlength="80" required value=${f.title} onInput=${(e) => setF({ ...f, title: e.target.value })} /></div>
      <div class="field"><label class="field-label" for="bc-body">${t('Message')}</label>
        <textarea id="bc-body" maxlength="300" value=${f.body} onInput=${(e) => setF({ ...f, body: e.target.value })}></textarea>
        <span class="field-hint t-right tnum">${f.body.length}/300</span></div>
    </div>
    <button class="btn btn-primary btn-lg btn-block" disabled=${busy || !f.title.trim()}><${Icon} name="send" size=${18} />${t('Send push to everyone')}</button>
  </form>`;
}

// ---------- page ----------
export default function Admin() {
  const s = useStore();
  const users = useData('/admin/users', ['users']);
  const invites = useData('/admin/invites', []);
  if (s.me.role !== 'admin') {
    return html`<${AppBar} title=${t('Admin')} back="/more" /><main class="page"><div class="card"><${Empty} icon="shield" title=${t('Admins only')} /></div></main>`;
  }

  const newInvite = () => openSheet((close) => html`<${InviteForm} close=${close} onCreated=${invites.reload} />`, { title: t('New invite link') });
  const newUser = () => openSheet((close) => html`<${UserForm} close=${close} onCreated=${() => { users.reload(); refreshUsers(); }} />`, { title: t('Create an account for a friend') });
  const broadcast = () => openSheet((close) => html`<${BroadcastForm} close=${close} />`, { title: t('Announcement to everyone') });

  const resetPassword = async (u) => {
    try {
      const r = await api.post(`/admin/users/${u.id}/reset-password`);
      users.reload();
      openSheet((close) => html`<div class="col gap-4">
        <p class="t-sm t-muted">${t('{name} has been logged out everywhere. Send them this password — they\'ll choose a new one after logging in.', { name: u.displayName })}</p>
        <div class="code-box">${r.tempPassword}</div>
        <${ShareLinks} text=${t('Your new temporary password for {app} (@{u}): {p}', { app: store.boot.brand.name, u: u.username, p: r.tempPassword })} />
        <button class="btn btn-ghost btn-block" onClick=${close}>${t('Done')}</button>
      </div>`, { title: t('New temporary password') });
    } catch (x) { errToast(x); }
  };
  const toggleAdmin = async (u) => {
    try { await api.patch(`/admin/users/${u.id}`, { role: u.role === 'admin' ? 'member' : 'admin' }); users.reload(); refreshUsers(); } catch (x) { errToast(x); }
  };
  const deleteUser = async (u) => {
    if (!await confirmSheet(t('Delete {name}\'s account? This removes their answers and votes.', { name: u.displayName }), { danger: true, ok: t('Delete') })) return;
    try { await api.del(`/admin/users/${u.id}`); users.reload(); refreshUsers(); } catch (x) { errToast(x); }
  };
  const userMenu = (u) => openMenu([
    { icon: 'key-round', label: t('Reset password'), onClick: () => resetPassword(u) },
    { icon: 'shield', label: u.role === 'admin' ? t('Remove admin') : t('Make admin'), onClick: () => toggleAdmin(u) },
    { sep: true },
    { icon: 'trash-2', label: t('Delete account'), danger: true, onClick: () => deleteUser(u) },
  ], { title: `${u.emoji} ${u.displayName}` });

  const deleteInvite = async (i) => {
    if (!await confirmSheet(t('Delete this invite link?'), { danger: true, ok: t('Delete'), detail: t('People who already joined keep their accounts.') })) return;
    await api.del(`/admin/invites/${i.code}`).catch(errToast);
    invites.reload();
  };

  const actions = [
    ['ticket', 'var(--primary)', t('Invite link'), t('One link for the whole group chat'), newInvite],
    ['user-plus', '#4F46E5', t('Create account'), t('With a temporary password'), newUser],
    ['send', '#D97706', t('Announcement'), t('Push a message to everyone'), broadcast],
  ];

  return html`<${AppBar} title=${t('Admin')} back="/more" />
  <main class="page">
    <p class="t-sm t-muted mb-4">${t('Invite people & manage accounts')}</p>
    <div class="group">
      ${actions.map(([icon, tint, title, sub, onClick]) => html`<button class="group-row" onClick=${onClick}>
        <${Tile} icon=${icon} tint=${tint} size="sm" />
        <div class="grow"><div class="t-strong">${title}</div><div class="t-xs t-muted">${sub}</div></div>
        <${Icon} name="chevron-right" size=${18} class="chev" />
      </button>`)}
      <a class="group-row" href="#/install">
        <${Tile} icon="smartphone" tint="#0EA5E9" size="sm" />
        <div class="grow"><div class="t-strong">${t('Install guide')}</div><div class="t-xs t-muted">${t('Send it to anyone who is stuck')}</div></div>
        <${Icon} name="chevron-right" size=${18} class="chev" />
      </a>
    </div>

    <section class="section">
      <${SectionHead} title=${t('Members')} action=${html`<button class="btn btn-tonal btn-sm" onClick=${newUser}><${Icon} name="user-plus" size=${16} />${t('Add')}</button>`} />
      <${LoadState} q=${users} skeleton=${html`<${Skeleton} h=${64} n=${4} />`}>${(list) => {
        const withPush = list.filter((u) => u.devices).length;
        return html`
          <div class="card tight mb-3">
            <div class="row between t-sm"><span class="row gap-2 t-muted"><${Icon} name="bell-ring" size=${16} />${t('{n} of {m} have notifications on at least one device', { n: withPush, m: list.length })}</span></div>
            <div class="progress mt-2"><i style=${`width:${list.length ? Math.round((withPush / list.length) * 100) : 0}%`}></i></div>
          </div>
          <div class="group">${list.map((u) => html`<div class="group-row">
            <${Avatar} user=${u} />
            <div class="grow">
              <div class="t-strong ellipsis">${u.displayName}</div>
              <div class="t-xs t-muted ellipsis">@${u.username} · ${u.lastSeen ? `${t('seen')} ${relTime(u.lastSeen)}` : t('never logged in')}</div>
              <div class="row gap-1 wrap mt-2">
                ${u.role === 'admin' ? html`<${Badge} kind="info" icon="shield">${t('Admin')}<//>` : null}
                ${u.devices ? html`<${Badge} kind="success" icon="bell">${u.devices}<//>` : html`<${Badge} icon="bell-off">${t('no push')}<//>`}
                ${u.mustChangePassword ? html`<${Badge} kind="warning" icon="key-round">${t('temp password')}<//>` : null}
              </div>
            </div>
            ${u.id !== s.me.id ? html`<button class="icon-btn" aria-label=${t('Actions for {name}', { name: u.displayName })} onClick=${() => userMenu(u)}><${Icon} name="ellipsis" size=${20} /></button>` : null}
          </div>`)}</div>`;
      }}<//>
    </section>

    <section class="section">
      <${SectionHead} title=${t('Invite links')} action=${html`<button class="btn btn-tonal btn-sm" onClick=${newInvite}><${Icon} name="plus" size=${16} />${t('New')}</button>`} />
      <${LoadState} q=${invites} skeleton=${html`<${Skeleton} h=${60} n=${2} />`}>${(list) => list.length
        ? html`<div class="group">${list.map((i) => html`<div class="group-row">
            <${Tile} icon="ticket" tint=${i.active ? 'var(--primary)' : 'var(--text-3)'} size="sm" />
            <div class="grow">
              <div class=${`t-strong ellipsis ${i.active ? '' : 't-faint'}`}>${i.note || i.code}</div>
              <div class="t-xs t-muted">${t('{u}/{m} used', { u: i.uses, m: i.maxUses })} · ${i.active ? `${t('valid until')} ${fmtDay(i.expiresAt)}` : t('expired')}</div>
            </div>
            ${i.active ? html`<button class="icon-btn" aria-label=${t('Share')} onClick=${() => openSheet(() => html`<div class="col gap-4">
              <div class="msg-preview">${inviteMessage(i.code)}</div>
              <${ShareLinks} text=${inviteMessage(i.code)} />
            </div>`, { title: i.note || t('Invite link') })}><${Icon} name="share-2" size=${19} /></button>` : null}
            <button class="icon-btn" aria-label=${t('Delete')} onClick=${() => deleteInvite(i)}><${Icon} name="trash-2" size=${19} /></button>
          </div>`)}</div>`
        : html`<div class="card"><${Empty} icon="ticket" title=${t('No invite links yet.')}>
            <button class="btn btn-primary mt-2" onClick=${newInvite}><${Icon} name="plus" size=${18} />${t('Invite link')}</button><//></div>`}<//>
    </section>
  </main>`;
}
