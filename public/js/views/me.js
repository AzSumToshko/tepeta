import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t, lang, setLang } from '../i18n.js';
import {
  useStore, setStore, toast, errToast, Avatar, Icon, Tile, Badge, Switch, Segmented, AppBar, SectionHead, openSheet, confirmSheet,
  applyTheme, themePref,
} from '../ui.js';
import { permission, enablePush, disablePush, currentSubscription, pushSupported } from '../push.js';
import { copy, isStandalone, platform } from '../util.js';
import { logout } from '../app.js';

const EMOJIS = ['😎', '🦊', '🐼', '🐸', '🦄', '🐙', '🐯', '🐨', '🦁', '🐵', '🐧', '🦉', '🐢', '🐳', '🦖', '👽', '🤠', '🥷', '🧙', '🧛', '🤖', '👻', '🍕', '🌵', '🔥', '⚡', '🌈', '🍉', '🎸', '⚽', '🏀', '🎮'];
const COLORS = ['#ff5a3d', '#ffb400', '#4cf2b1', '#00a699', '#7b61ff', '#ff7eb6', '#4cc9f0', '#f77f00', '#e63946', '#90be6d', '#c77dff', '#f9c74f'];
const TYPE_LABELS = {
  newEvent: 'New plans & date polls', spontaneous: 'Spontaneous "who\'s up now?" pings', rsvp: 'Answers to plans I organize', comments: 'Chat messages in my plans',
  reminders: 'Reminders, nudges & last calls', polls: 'New polls', money: 'Costs & payments', birthdays: 'Birthdays', updates: 'Plan changes, cancellations & news',
};
const TYPE_ICONS = {
  newEvent: 'calendar-plus', spontaneous: 'zap', rsvp: 'circle-check', comments: 'message-circle', reminders: 'clock',
  polls: 'chart-column', money: 'wallet', birthdays: 'cake', updates: 'info',
};

export default function Me() {
  const s = useStore();
  const me = s.me;
  const save = async (patch, msg = t('Saved')) => {
    try { const r = await api.patch('/me', patch); setStore({ me: r.user }); if (patch.lang) setLang(patch.lang); toast(msg); return true; } catch (x) { errToast(x); return false; }
  };
  return html`<${AppBar} title=${t('Settings')} back="/more" />
  <main class="page">
    <${Profile} me=${me} save=${save} />
    <${Appearance} save=${save} />
    <${Notifications} me=${me} save=${save} />
    <${Calendar} me=${me} />
    <${Account} />
    <p class="t-xs t-faint t-center mt-8">${s.boot.brand.name} · @${me.username}</p>
  </main>`;
}

// ---------- profile ----------
function AvatarPicker({ save, close }) {
  const { me } = useStore();
  return html`<div class="col gap-4">
    <div class="row gap-3"><${Avatar} user=${me} size="xl" /><p class="t-sm t-muted grow">${t('Pick an emoji and a colour — this is how the crew sees you.')}</p></div>
    <div>
      <div class="field-label mb-2">${t('Emoji')}</div>
      <div class="emoji-grid">${EMOJIS.map((e) => html`<button class=${e === me.emoji ? 'active' : ''} aria-label=${e} aria-pressed=${e === me.emoji} onClick=${() => save({ emoji: e })}>${e}</button>`)}</div>
    </div>
    <div>
      <div class="field-label mb-2">${t('Color')}</div>
      <div class="swatches">${COLORS.map((c) => html`<button class=${c === me.color ? 'active' : ''} style=${`--c:${c}`} aria-label=${c} aria-pressed=${c === me.color} onClick=${() => save({ color: c })}>
        ${c === me.color ? html`<${Icon} name="check" size=${18} stroke=${2.6} />` : null}</button>`)}</div>
    </div>
    <button class="btn btn-primary btn-block" onClick=${close}>${t('Done')}</button>
  </div>`;
}

function Profile({ me, save }) {
  const [name, setName] = useState(me.displayName);
  const [bday, setBday] = useState(me.birthday ? me.birthday.split('-') : ['', '']); // [MM, DD]
  const [phone, setPhone] = useState(me.phone || '');
  const [busy, setBusy] = useState(false);
  const bdayVal = bday[0] && bday[1] ? `${bday[0]}-${bday[1]}` : null;
  const patch = {};
  if (name.trim() !== me.displayName) patch.displayName = name.trim();
  if (bdayVal !== (me.birthday || null)) patch.birthday = bdayVal;
  if (phone.trim() !== (me.phone || '')) patch.phone = phone.trim();
  const dirty = Object.keys(patch).length > 0 && name.trim();
  const monthName = (m) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-GB' : 'bg-BG', { month: 'long' }).format(new Date(2024, Number(m) - 1, 1));
  const pickAvatar = () => openSheet((close) => html`<${AvatarPicker} save=${(p) => save(p)} close=${close} />`, { title: t('Pick your avatar') });

  return html`
    <div class="card row gap-4">
      <button class="avatar-edit" aria-label=${t('Change avatar')} onClick=${pickAvatar}>
        <${Avatar} user=${me} size="xl" />
        <span class="pen"><${Icon} name="pencil" size=${13} stroke=${2.2} /></span>
      </button>
      <div class="grow">
        <div class="t-title ellipsis">${me.displayName}</div>
        <div class="t-sm t-muted">@${me.username}${me.role === 'admin' ? ` · ${t('Admin')}` : ''}</div>
        <button class="btn btn-tonal btn-sm mt-2" onClick=${pickAvatar}><${Icon} name="palette" size=${16} />${t('Change avatar')}</button>
      </div>
    </div>

    <section class="section">
      <${SectionHead} title=${t('Profile')} />
      <form class="card" onSubmit=${async (e) => { e.preventDefault(); if (!dirty) return; setBusy(true); await save(patch); setBusy(false); }}>
        <div class="field">
          <label class="field-label" for="me-name">${t('Display name')}</label>
          <input id="me-name" type="text" maxlength="40" required value=${name} onInput=${(e) => setName(e.target.value)} />
        </div>
        <div class="field">
          <span class="field-label">${t('Birthday')}</span>
          <div class="grid-2">
            <select aria-label=${t('Day')} value=${bday[1]} onChange=${(e) => setBday([bday[0], e.target.value])}>
              <option value="">${t('Day')}</option>
              ${Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => html`<option value=${d}>${Number(d)}</option>`)}
            </select>
            <select aria-label=${t('Month')} value=${bday[0]} onChange=${(e) => setBday([e.target.value, bday[1]])}>
              <option value="">${t('Month')}</option>
              ${Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => html`<option value=${m}>${monthName(m)}</option>`)}
            </select>
          </div>
          <span class="field-hint">${t('The crew gets a reminder before your birthday.')}</span>
        </div>
        <div class="field">
          <label class="field-label" for="me-phone">${t('Phone')}</label>
          <input id="me-phone" type="tel" maxlength="30" autocomplete="tel" placeholder=${t('Optional')} value=${phone} onInput=${(e) => setPhone(e.target.value)} />
          <span class="field-hint">${t('Visible to the crew, handy for calls on the day.')}</span>
        </div>
        <button class="btn btn-primary btn-block mt-4" disabled=${!dirty || busy}>${t('Save changes')}</button>
      </form>
    </section>`;
}

// ---------- appearance & language ----------
function Appearance({ save }) {
  const [theme, setTheme] = useState(themePref());
  return html`<section class="section">
    <${SectionHead} title=${t('Appearance')} />
    <div class="card">
      <div class="field">
        <span class="field-label">${t('Theme')}</span>
        <${Segmented} value=${theme} onChange=${(v) => { applyTheme(v); setTheme(v); }} options=${[
          { value: 'auto', label: t('Auto'), icon: 'sun-moon' },
          { value: 'light', label: t('Light'), icon: 'sun' },
          { value: 'dark', label: t('Dark'), icon: 'moon' },
        ]} />
        <span class="field-hint">${t('Auto follows your device setting.')}</span>
      </div>
      <div class="field">
        <span class="field-label">${t('Language')}</span>
        <${Segmented} value=${lang()} onChange=${(v) => v !== lang() && save({ lang: v }, v === 'bg' ? 'Запазено' : 'Saved')} options=${[
          { value: 'bg', label: 'Български' },
          { value: 'en', label: 'English' },
        ]} />
      </div>
    </div>
  </section>`;
}

// ---------- notifications ----------
function Notifications({ me, save }) {
  const s = useStore();
  const [perm, setPerm] = useState(permission());
  const [subbed, setSubbed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [quiet, setQuiet] = useState({ start: me.quietStart || '', end: me.quietEnd || '' });
  useEffect(() => { currentSubscription().then((x) => setSubbed(!!x)).catch(() => setSubbed(false)); }, []);
  const prefs = me.notifPrefs || {};
  const on = async () => {
    setBusy(true);
    try { await enablePush(s.boot.vapidPublicKey); setSubbed(true); toast(t('Notifications on!')); } catch (e) {
      toast(e.message === 'denied' ? t('Blocked in browser settings — see the guide') : e.message === 'unsupported' ? t('This browser can\'t do push — install the app first') : t('Notifications were not allowed'), 'error', 4000);
    }
    setPerm(permission()); setBusy(false);
  };
  const off = async () => { setBusy(true); await disablePush(); setSubbed(false); setBusy(false); toast(t('Notifications off on this device')); };
  const test = async () => { try { const r = await api.post('/push/test'); toast(r.devices ? t('Sent to {n} device(s) — check it!', { n: r.devices }) : t('No device has notifications on yet'), r.devices ? 'ok' : 'error'); } catch (x) { errToast(x); } };
  const iosNeedsInstall = platform().startsWith('ios') && !isStandalone();
  const quietDirty = quiet.start !== (me.quietStart || '') || quiet.end !== (me.quietEnd || '');

  return html`<section class="section">
    <${SectionHead} title=${t('Notifications')} />
    ${iosNeedsInstall ? html`<div class="banner warn mb-3">
      <${Tile} icon="smartphone" tint="var(--warning)" />
      <div class="grow t-sm">${t('On iPhone, notifications only work after you add the app to the Home Screen and open it from there.')}</div>
      <a class="btn btn-secondary btn-sm" href="#/install">${t('How?')}</a>
    </div>` : null}
    ${!pushSupported() && !iosNeedsInstall ? html`<div class="banner warn mb-3">
      <${Tile} icon="triangle-alert" tint="var(--warning)" />
      <div class="grow t-sm">${t('This browser doesn\'t support push notifications. Try Chrome, Edge, Firefox, Samsung Internet or Safari 16.4+.')}</div>
    </div>` : null}

    <div class="group">
      ${pushSupported() ? html`<div class="group-row">
        <${Tile} icon=${subbed ? 'bell-ring' : 'bell-off'} tint=${subbed ? 'var(--success)' : 'var(--text-3)'} size="sm" />
        <div class="grow">
          <div class="t-strong">${t('This device')}</div>
          <div class="mt-1">${perm === 'denied' ? html`<${Badge} kind="danger" icon="ban">${t('Blocked in browser settings')}<//>`
            : subbed ? html`<${Badge} kind="success" icon="circle-check">${t('On')}<//>` : html`<${Badge}>${t('Off')}<//>`}</div>
        </div>
        ${subbed ? html`<button class="btn btn-secondary btn-sm" disabled=${busy} onClick=${off}>${t('Turn off')}</button>`
          : html`<button class="btn btn-primary btn-sm" disabled=${busy || subbed === null || perm === 'denied'} onClick=${on}>${t('Turn on')}</button>`}
      </div>` : null}
      <button class="group-row" onClick=${test}>
        <${Tile} icon="send" tint="#0EA5E9" size="sm" />
        <div class="grow"><div class="t-strong">${t('Send me a test notification')}</div><div class="t-xs t-muted">${t('Checks every device you turned on')}</div></div>
        <${Icon} name="chevron-right" size=${18} class="chev" />
      </button>
    </div>

    <div class="t-overline group-title mt-6">${t('Notify me about')}</div>
    <div class="group">
      ${Object.entries(TYPE_LABELS).map(([k, l]) => html`<div class="group-row">
        <span class="t-muted none"><${Icon} name=${TYPE_ICONS[k]} size=${19} /></span>
        <span class="grow t-sm">${t(l)}</span>
        <${Switch} checked=${prefs[k] !== false} label=${t(l)} onChange=${(v) => save({ notifPrefs: { ...prefs, [k]: v } })} />
      </div>`)}
    </div>

    <div class="t-overline group-title mt-6">${t('Quiet hours')}</div>
    <div class="card">
      <div class="row top gap-3">
        <${Tile} icon="moon-star" tint="#6366F1" size="sm" />
        <p class="t-sm t-muted grow">${t('No buzzing during these hours. Urgent reminders still come through.')}</p>
      </div>
      <div class="time-range mt-4">
        <input class="input" type="time" aria-label=${t('From')} value=${quiet.start} onInput=${(e) => setQuiet({ ...quiet, start: e.target.value })} />
        <${Icon} name="arrow-right" size=${18} class="t-faint" />
        <input class="input" type="time" aria-label=${t('To')} value=${quiet.end} onInput=${(e) => setQuiet({ ...quiet, end: e.target.value })} />
      </div>
      <div class="btn-row mt-3">
        ${me.quietStart || me.quietEnd ? html`<button class="btn btn-ghost btn-sm" onClick=${async () => { if (await save({ quietStart: null, quietEnd: null })) setQuiet({ start: '', end: '' }); }}>${t('Turn off')}</button>` : null}
        <button class="btn btn-secondary btn-sm" disabled=${!quietDirty} onClick=${() => save({ quietStart: quiet.start || null, quietEnd: quiet.end || null })}>${t('Save')}</button>
      </div>
    </div>
  </section>`;
}

// ---------- calendar ----------
function Calendar({ me }) {
  const [tok, setTok] = useState(me.calToken);
  const httpsUrl = `${location.origin}/cal/${tok}.ics`;
  const webcal = httpsUrl.replace(/^https?:/, 'webcal:');
  const reset = async () => {
    if (!await confirmSheet(t('Reset the calendar link?'), { ok: t('Reset link'), danger: true, detail: t('Calendars subscribed with the old link will stop updating.') })) return;
    try { const r = await api.post('/me/calendar-token'); setTok(r.calToken); toast(t('New link created')); } catch (x) { errToast(x); }
  };
  return html`<section class="section">
    <${SectionHead} title=${t('Calendar')} />
    <details class="disclosure">
      <summary>
        <${Tile} icon="calendar-check" tint="#12945F" size="sm" />
        <div class="grow"><div>${t('Sync plans to my phone calendar')}</div><div class="t-xs t-muted" style="font-weight:400">Google · Apple · Outlook</div></div>
        <${Icon} name="chevron-down" size=${18} class="chev" />
      </summary>
      <div class="body col gap-3">
        <p class="t-sm t-muted">${t('Subscribe once and every plan you join appears in your Google/Apple/Outlook calendar automatically.')}</p>
        <a class="btn btn-secondary btn-block" href=${webcal}><${Icon} name="calendar-plus" size=${18} />${t('Subscribe (iPhone / Mac / Outlook)')}</a>
        <a class="btn btn-secondary btn-block" target="_blank" rel="noopener" href=${`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}><${Icon} name="external-link" size=${18} />${t('Add to Google Calendar')}</a>
        <div class="field">
          <span class="field-label">${t('Private link')}</span>
          <div class="input-group">
            <input class="input" type="text" readonly aria-label=${t('Private link')} value=${httpsUrl} onFocus=${(e) => e.target.select()} />
            <button class="btn btn-secondary" aria-label=${t('Copy')} onClick=${() => { copy(httpsUrl); toast(t('Copied!')); }}><${Icon} name="copy" size=${18} /></button>
          </div>
          <span class="field-hint">${t('This link is private. If you shared it by accident, reset it.')}</span>
        </div>
        <div><button class="btn btn-ghost btn-sm" onClick=${reset}><${Icon} name="refresh-cw" size=${16} />${t('Reset link')}</button></div>
      </div>
    </details>
  </section>`;
}

// ---------- account ----------
function Password() {
  const [f, setF] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/me/password', f); setF({ current: '', next: '' }); toast(t('Password saved')); } catch (x) { errToast(x); }
    setBusy(false);
  };
  return html`<details class="disclosure">
    <summary>
      <${Tile} icon="key-round" tint="#D97706" size="sm" />
      <span class="grow">${t('Change password')}</span>
      <${Icon} name="chevron-down" size=${18} class="chev" />
    </summary>
    <form class="body" onSubmit=${submit}>
      <div class="field">
        <label class="field-label" for="pw-cur">${t('Current password')}</label>
        <input id="pw-cur" type="password" autocomplete="current-password" value=${f.current} onInput=${(e) => setF({ ...f, current: e.target.value })} required />
      </div>
      <div class="field">
        <label class="field-label" for="pw-new">${t('New password')}</label>
        <input id="pw-new" type="password" autocomplete="new-password" value=${f.next} onInput=${(e) => setF({ ...f, next: e.target.value })} minlength="6" required />
        <span class="field-hint">${t('At least 6 characters')}</span>
      </div>
      <button class="btn btn-primary btn-block mt-4" disabled=${busy || !f.current || f.next.length < 6}>${t('Save')}</button>
    </form>
  </details>`;
}

function Account() {
  return html`<section class="section">
    <${SectionHead} title=${t('Account')} />
    <${Password} />
    <div class="group mt-3">
      <a class="group-row" href="#/install">
        <${Tile} icon="smartphone" tint="#0EA5E9" size="sm" />
        <span class="grow t-strong">${t('Install & notifications guide')}</span>
        <${Icon} name="chevron-right" size=${18} class="chev" />
      </a>
      <button class="group-row" onClick=${logout}>
        <${Tile} icon="log-out" tint="var(--danger)" size="sm" />
        <span class="grow t-strong t-danger">${t('Log out')}</span>
      </button>
    </div>
  </section>`;
}
