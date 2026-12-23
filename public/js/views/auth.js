import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../api.js';
import { t, lang, setLang } from '../i18n.js';
import { store, useStore, errText, Avatar, Icon, Tile, Segmented, toast } from '../ui.js';
import { afterLogin, logout } from '../app.js';

function LangSwitch() {
  useStore();
  return html`<div class="row mt-6" style="justify-content:center">
    <div style="width:180px"><${Segmented} value=${lang()} onChange=${setLang} options=${[{ value: 'bg', label: 'БГ' }, { value: 'en', label: 'EN' }]} /></div>
  </div>`;
}

function Brand({ compact = false }) {
  const b = store.boot.brand;
  return html`<div class=${`t-center ${compact ? 'mb-4' : 'mb-6'}`}>
    <img class="auth-logo" src="/icons/icon-512.png" alt="" />
    <h1 class="t-display">${b.name}</h1>
    ${b.tagline?.[lang()] ? html`<p class="t-muted mt-1">${b.tagline[lang()]}</p>` : null}
  </div>`;
}

const FormError = ({ err }) => (err ? html`<div class="form-error mt-4" role="alert"><${Icon} name="circle-x" size=${16} />${err}</div>` : null);

function Field({ id, label, hint, ...input }) {
  return html`<div class="field">
    <label class="field-label" for=${id}>${label}</label>
    <input id=${id} ...${input} />
    ${hint ? html`<span class="field-hint">${hint}</span>` : null}
  </div>`;
}

export function AuthGate() {
  useStore();
  if (store.boot.needsSetup) return html`<${Setup} />`;
  return html`<${Login} />`;
}

function Login() {
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { const r = await api.post('/login', f); await afterLogin(r.user); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return html`<main class="auth">
    <${Brand} />
    <form class="card pad-lg" onSubmit=${submit}>
      <h2 class="t-h2 mb-4">${t('Log in')}</h2>
      <${Field} id="login-user" label=${t('Username')} type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required
        value=${f.username} onInput=${(e) => setF({ ...f, username: e.target.value })} />
      <${Field} id="login-pass" label=${t('Password')} type="password" autocomplete="current-password" required
        value=${f.password} onInput=${(e) => setF({ ...f, password: e.target.value })} />
      <${FormError} err=${err} />
      <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy}>${busy ? t('Logging in…') : t('Log in')}</button>
    </form>
    <p class="t-sm t-muted t-center mt-4">${t('No account? Ask the organizer for an invite link.')}</p>
    <div class="row mt-2" style="justify-content:center">
      <a class="btn btn-ghost btn-sm" href="#/install"><${Icon} name="smartphone" size=${16} />${t('How to install the app')}</a>
    </div>
    <${LangSwitch} />
  </main>`;
}

function Setup() {
  const [f, setF] = useState({ displayName: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await api.post('/setup', { ...f, lang: lang() });
      store.boot.needsSetup = false;
      await afterLogin(r.user);
      location.hash = '/admin';
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  return html`<main class="auth">
    <${Brand} compact />
    <div class="banner info mb-4">
      <${Tile} icon="crown" tint="var(--info)" />
      <div class="t-sm grow">${t('First start! Create the organizer (admin) account. Then invite your friends from the Admin page.')}</div>
    </div>
    <form class="card pad-lg" onSubmit=${submit}>
      <${Field} id="setup-name" label=${t('Your name (shown to friends)')} type="text" required maxlength="40" autocomplete="name"
        value=${f.displayName} onInput=${(e) => setF({ ...f, displayName: e.target.value })} />
      <${Field} id="setup-user" label=${t('Username (for login)')} type="text" autocapitalize="none" spellcheck="false" autocomplete="username" required
        hint=${t('Username: 2–32 latin letters, digits, . _ -')} value=${f.username} onInput=${(e) => setF({ ...f, username: e.target.value })} />
      <${Field} id="setup-pass" label=${t('Password')} type="password" autocomplete="new-password" required minlength="6"
        hint=${t('At least 6 characters')} value=${f.password} onInput=${(e) => setF({ ...f, password: e.target.value })} />
      <${FormError} err=${err} />
      <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy}>${t('Create & start')}</button>
    </form>
    <${LangSwitch} />
  </main>`;
}

export function Invite({ route }) {
  const code = route.params.code;
  const [info, setInfo] = useState(null);
  const [bad, setBad] = useState(false);
  const [f, setF] = useState({ displayName: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useStore();
  useEffect(() => { api.get(`/invites/${code}`).then(setInfo).catch(() => setBad(true)); }, [code]);

  if (store.me) {
    return html`<main class="auth t-center">
      <div class="row" style="justify-content:center"><${Tile} icon="circle-check" tint="var(--success)" size="xl" /></div>
      <h2 class="t-title mt-4">${t('You are already logged in')}</h2>
      <a class="btn btn-primary btn-lg btn-block mt-6" href="#/">${t('Open the app')}</a>
    </main>`;
  }
  if (bad) {
    return html`<main class="auth">
      <${Brand} compact />
      <div class="card pad-lg t-center">
        <div class="row" style="justify-content:center"><${Tile} icon="ticket" tint="var(--danger)" size="lg" /></div>
        <h2 class="t-h2 mt-4">${t('This invite link is invalid or expired')}</h2>
        <p class="t-sm t-muted mt-2">${t('Ask for a new one.')}</p>
        <a class="btn btn-secondary btn-block mt-6" href="#/">${t('Log in')}</a>
      </div>
    </main>`;
  }
  if (!info) {
    return html`<main class="auth"><${Brand} compact /><div class="skeleton" style="height:120px"></div><div class="skeleton mt-3" style="height:280px"></div></main>`;
  }

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    const username = f.username || f.displayName.toLowerCase().normalize('NFKD').replace(/[^\w.-]/g, '');
    try {
      const r = await api.post(`/invites/${code}/redeem`, { ...f, username, lang: lang() });
      await afterLogin(r.user);
      toast(t('Welcome to the crew!'));
      location.hash = '/install?welcome=1';
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  const members = info.members || [];

  return html`<main class="auth">
    <${Brand} compact />
    <div class="card mb-3">
      ${info.invitedBy ? html`<div class="row gap-3">
        <${Avatar} user=${info.invitedBy} size="lg" />
        <div class="grow"><div class="t-h3">${info.invitedBy.displayName}</div><div class="t-sm t-muted">${t('invites you to join the crew')}</div></div>
      </div>` : html`<div class="t-h3">${t('You\'re invited to join the crew')}</div>`}
      ${info.note ? html`<div class="msg-preview mt-3">„${info.note}“</div>` : null}
      ${members.length ? html`<div class="row between mt-3">
        <div class="avatars">${members.slice(0, 8).map((u) => html`<${Avatar} user=${u} size="sm" />`)}${members.length > 8 ? html`<span class="more">+${members.length - 8}</span>` : null}</div>
        <span class="t-xs t-muted">${t('{n} members', { n: members.length })}</span>
      </div>` : null}
    </div>
    <form class="card pad-lg" onSubmit=${submit}>
      <h2 class="t-h2 mb-4">${t('Create your account')}</h2>
      <${Field} id="inv-name" label=${t('Your name (shown to friends)')} type="text" required maxlength="40" autocomplete="name"
        value=${f.displayName} onInput=${(e) => setF({ ...f, displayName: e.target.value })} />
      <${Field} id="inv-user" label=${t('Username (for login, latin letters)')} type="text" autocapitalize="none" spellcheck="false" autocomplete="username" placeholder="ivan" required
        value=${f.username} onInput=${(e) => setF({ ...f, username: e.target.value })} />
      <${Field} id="inv-pass" label=${t('Password')} type="password" autocomplete="new-password" required minlength="6"
        hint=${t('At least 6 characters')} value=${f.password} onInput=${(e) => setF({ ...f, password: e.target.value })} />
      <${FormError} err=${err} />
      <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy}>${t('Join')}</button>
    </form>
    <${LangSwitch} />
  </main>`;
}

export function ForcePassword() {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await api.post('/me/password', { next: pw });
      store.me.mustChangePassword = false;
      toast(t('Password saved'));
      location.hash = '/install?welcome=1';
      location.reload();
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  return html`<main class="auth">
    <${Brand} compact />
    <form class="card pad-lg" onSubmit=${submit}>
      <div class="row gap-3 mb-4">
        <${Avatar} user=${store.me} size="lg" />
        <div class="grow"><h2 class="t-h2">${t('Hi')} ${store.me.displayName}!</h2><p class="t-sm t-muted">${t('You logged in with a temporary password. Choose your own:')}</p></div>
      </div>
      <${Field} id="force-pass" label=${t('New password')} type="password" autocomplete="new-password" required minlength="6"
        hint=${t('At least 6 characters')} value=${pw} onInput=${(e) => setPw(e.target.value)} />
      <${FormError} err=${err} />
      <button class="btn btn-primary btn-lg btn-block mt-6" disabled=${busy}>${t('Save')}</button>
      <button type="button" class="btn btn-ghost btn-block mt-2" onClick=${logout}>${t('Log out')}</button>
    </form>
  </main>`;
}
