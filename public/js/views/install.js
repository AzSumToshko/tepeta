import { html, useState } from '../../vendor/preact-htm.js';
import { t } from '../i18n.js';
import { useStore, setStore, store, toast, Icon, Tile, Badge, AppBar, SectionHead } from '../ui.js';
import { platform, isStandalone } from '../util.js';
import { permission, enablePush, pushSupported } from '../push.js';

const K = ({ children }) => html`<span class="kbd">${children}</span>`;
const Step = ({ children }) => html`<li class="step"><div>${children}</div></li>`;
const Steps = ({ children }) => html`<ol class="steps" style="margin:0;padding:0;list-style:none">${children}</ol>`;
const Note = ({ icon = 'info', children }) => html`<div class="row top gap-2 t-sm t-muted mt-4"><${Icon} name=${icon} size=${16} class="t-faint" style="margin-top:2px" /><div class="grow">${children}</div></div>`;
/** "Settings → Turn on → Allow" as UI-label chips. */
const TurnOn = ({ allow = true }) => html`<${K}>${t('Settings')}<//> → <${K}>${t('Turn on')}<//>${allow ? html` → <${K}>${t('Allow')}<//>` : null}`;

function guides() {
  const name = store.boot?.brand?.name || 'Tepeta';
  return [
    {
      id: 'ios', icon: 'smartphone', tint: '#0EA5E9', title: 'iPhone / iPad (Safari)',
      body: html`
        <div class="banner info mb-4"><${Icon} name="info" size=${18} class="none" /><div class="t-sm">${t('iPhone needs iOS 16.4 or newer for notifications, and they only work when the app is opened from the Home Screen icon.')}</div></div>
        <${Steps}>
          <${Step}>${t('Open this site in')} <b>Safari</b>.<//>
          <${Step}>${t('Tap the Share button')} <${K}><${Icon} name="external-link" size=${13} />${t('Share')}<//> ${t('(bottom bar on iPhone, top on iPad).')}<//>
          <${Step}>${t('Scroll down and tap')} <${K}><${Icon} name="plus" size=${13} />${t('Add to Home Screen')}<//>, ${t('then')} <${K}>${t('Add')}<//>.<//>
          <${Step}>${t('Close Safari and open {name} from the new icon on your Home Screen.', { name })}<//>
          <${Step}>${t('Log in, go to')} <${TurnOn} allow=${false} /> ${t('and tap')} <${K}>${t('Allow')}<//>.<//>
        <//>
        <${Note}>${t('Chrome/Edge on iPhone (iOS 16.4+): tap the Share icon in the address bar → Add to Home Screen. Same steps afterwards.')}<//>
        <${Note} icon="bell-off">${t('Not getting pings? Settings app → Notifications → {name} → Allow. Check that Focus / Do Not Disturb is off.', { name })}<//>`,
    },
    {
      id: 'android', icon: 'smartphone', tint: '#12945F', title: 'Android (Chrome)',
      body: html`
        <${Steps}>
          <${Step}>${t('Open this site in')} <b>Chrome</b>.<//>
          <${Step}>${t('Tap the')} <b>${t('Install')}</b> ${t('button on this page, or the menu')} <${K}>⋮<//> → <${K}>${t('Install app')}<//> / <${K}>${t('Add to Home screen')}<//>.<//>
          <${Step}>${t('Open the app from your home screen / app drawer and log in.')}<//>
          <${Step}>${t('When asked about notifications, tap')} <${K}>${t('Allow')}<//>. ${t('Or go to')} <${TurnOn} allow=${false} />.<//>
        <//>
        <${Note} icon="triangle-alert">${t('Xiaomi / Huawei / Oppo / Samsung battery savers can delay notifications: Settings → Apps → Chrome → Battery → Unrestricted (and allow Autostart).')}<//>
        <${Note} icon="bell-off">${t('Blocked by mistake? Chrome → ⋮ → Settings → Site settings → Notifications → find the site → Allow.')}<//>`,
    },
    {
      id: 'samsung', icon: 'smartphone', tint: '#4F46E5', title: 'Samsung Internet',
      body: html`<${Steps}>
        <${Step}>${t('Tap the install icon in the address bar, or the menu')} <${K}><${Icon} name="menu" size=${13} /><//> → <${K}>${t('Add page to')}<//> → <${K}>${t('Home screen')}<//>.<//>
        <${Step}>${t('Open the app from the icon, log in and allow notifications:')} <${TurnOn} />.<//>
      <//>`,
    },
    {
      id: 'android-firefox', icon: 'smartphone', tint: '#EA580C', title: 'Firefox (Android)',
      body: html`<${Steps}>
        <${Step}>${t('Menu')} <${K}>⋮<//> → <${K}>${t('Install')}<//> ${t('or')} <${K}>${t('Add to Home screen')}<//>.<//>
        <${Step}>${t('Open from the icon, log in, then')} <${TurnOn} />.<//>
      <//>`,
    },
    {
      id: 'desktop', icon: 'monitor', tint: '#7C3AED', title: 'Windows / Mac / Linux (Chrome, Edge)',
      body: html`<${Steps}>
        <${Step}>${t('Click the install icon at the right end of the address bar')} <${K}><${Icon} name="download" size=${13} /><//>, ${t('or menu')} <${K}>⋮<//> → <${K}>${t('Cast, save and share')}<//> → <${K}>${t('Install page as app')}<//>. ${t('In Edge: menu')} <${K}><${Icon} name="ellipsis" size=${13} /><//> → <${K}>${t('Apps')}<//> → <${K}>${t('Install this site as an app')}<//>.<//>
        <${Step}>${t('The app opens in its own window and can be pinned to the taskbar / Dock.')}<//>
        <${Step}><${TurnOn} />. ${t('On Windows, also check Focus Assist; on Mac, System Settings → Notifications → your browser.')}<//>
      <//>`,
    },
    {
      id: 'mac-safari', icon: 'monitor', tint: '#0284C7', title: 'Mac (Safari 17+)',
      body: html`<${Steps}>
        <${Step}>${t('Menu')} <${K}>${t('File')}<//> → <${K}>${t('Add to Dock')}<//> (${t('or the Share button → Add to Dock')}).<//>
        <${Step}>${t('Open from the Dock and log in, then')} <${TurnOn} />.<//>
      <//>`,
    },
    {
      id: 'desktop-firefox', icon: 'monitor', tint: '#EA580C', title: 'Firefox (desktop)',
      body: html`<p class="t-sm">${t('Firefox desktop can\'t install web apps, but notifications work: keep a pinned tab open, then')} <${TurnOn} />.</p>`,
    },
  ];
}

function Welcome({ perm, onEnable }) {
  const s = useStore();
  const installed = isStandalone();
  const notifOn = perm === 'granted';
  const canEnable = !notifOn && s.me && pushSupported() && perm !== 'denied';
  return html`<div class="card mb-4">
    <div class="row gap-3">
      <${Tile} icon="party-popper" tint="var(--primary)" />
      <div class="grow"><div class="t-h2">${t('Welcome to the crew!')}</div><div class="t-sm t-muted">${t('Four quick things and you\'re all set.')}</div></div>
    </div>
    <div class="checklist mt-3">
      <div class=${installed ? 'done' : ''}><span class="tick">${installed ? html`<${Icon} name="check" size=${15} stroke=${3} />` : '1'}</span><span class="label grow">${t('Install the app on your phone (steps below)')}</span></div>
      ${canEnable
        ? html`<button onClick=${onEnable}><span class="tick">2</span><span class="label grow">${t('Turn on notifications')}</span><span class="btn btn-primary btn-sm">${t('Turn on')}</span></button>`
        : html`<div class=${notifOn ? 'done' : ''}><span class="tick">${notifOn ? html`<${Icon} name="check" size=${15} stroke=${3} />` : '2'}</span><span class="label grow">${t('Turn on notifications')}</span></div>`}
      <a href="#/me"><span class="tick">3</span><span class="label grow">${t('Add your birthday & avatar')}</span><${Icon} name="chevron-right" size=${18} class="t-faint" /></a>
      <a href="#/free"><span class="tick">4</span><span class="label grow">${t('Mark the days you\'re free')}</span><${Icon} name="chevron-right" size=${18} class="t-faint" /></a>
    </div>
  </div>`;
}

export default function Install({ route }) {
  const s = useStore();
  const p = platform();
  const mine = p === 'ios-other' ? 'ios' : p;
  const [perm, setPerm] = useState(permission());
  const welcome = route.query?.welcome;
  const list = guides();
  const sorted = [...list.filter((g) => g.id === mine), ...list.filter((g) => g.id !== mine)];
  const myGuide = list.find((g) => g.id === mine);
  const installed = isStandalone();
  const canPrompt = !!s.installEvt && !installed;
  const iosNeedsInstall = p.startsWith('ios') && !installed;

  const install = async () => { const evt = s.installEvt; evt.prompt(); await evt.userChoice; setStore({ installEvt: null }); };
  const enable = async () => {
    try { await enablePush(s.boot.vapidPublicKey); toast(t('Notifications on!')); } catch { toast(t('Notifications were not allowed'), 'error'); }
    setPerm(permission());
  };

  let notifStatus; let notifAction = null;
  if (!pushSupported()) notifStatus = html`<span class="t-xs t-muted">${iosNeedsInstall ? t('Install the app first, then turn them on') : t('Not supported in this browser')}</span>`;
  else if (perm === 'granted') notifStatus = html`<${Badge} kind="success" icon="circle-check">${t('On')}<//>`;
  else if (perm === 'denied') notifStatus = html`<${Badge} kind="danger" icon="ban">${t('Blocked in browser settings')}<//>`;
  else {
    notifStatus = html`<${Badge}>${t('Off')}<//>`;
    notifAction = s.me ? html`<button class="btn btn-primary btn-sm" onClick=${enable}><${Icon} name="bell-ring" size=${16} />${t('Turn on')}</button>`
      : html`<span class="t-xs t-muted t-right" style="max-width:110px">${t('Log in first')}</span>`;
  }

  return html`<${AppBar} title=${t('Install the app')} back=${s.me ? '/more' : '/'} actions=${!s.me ? html`<a class="btn btn-secondary btn-sm" href="#/">${t('Log in')}</a>` : null} />
  <main class="page">
    ${welcome ? html`<${Welcome} perm=${perm} onEnable=${enable} />` : null}

    <p class="t-muted mb-4">${t('2 minutes, then you\'ll never miss a plan.')}</p>

    <div class="t-overline group-title">${t('This device')}${myGuide ? ` · ${myGuide.title}` : ''}</div>
    <div class="group">
      <div class="group-row">
        <${Tile} icon=${installed ? 'badge-check' : 'download'} tint=${installed ? 'var(--success)' : '#0EA5E9'} size="sm" />
        <div class="grow">
          <div class="t-strong">${t('App')}</div>
          <div class="t-xs t-muted">${installed ? t('Installed — you\'re using the app') : t('Opened in the browser')}</div>
        </div>
        ${canPrompt ? html`<button class="btn btn-primary btn-sm" onClick=${install}><${Icon} name="download" size=${16} />${t('Install')}</button>`
          : installed ? html`<${Badge} kind="success" icon="circle-check">${t('Installed')}<//>` : null}
      </div>
      <div class="group-row">
        <${Tile} icon=${perm === 'granted' ? 'bell-ring' : 'bell'} tint=${perm === 'granted' ? 'var(--success)' : '#D97706'} size="sm" />
        <div class="grow">
          <div class="t-strong">${t('Notifications')}</div>
          <div class="mt-1">${notifStatus}</div>
        </div>
        ${notifAction}
      </div>
    </div>
    ${!installed && !canPrompt ? html`<p class="t-xs t-faint mt-2">${t('No install button? Follow the steps for your device below.')}</p>` : null}

    <section class="section">
      <${SectionHead} title=${t('Step by step')} />
      ${sorted.map((g) => html`<details class="disclosure" open=${g.id === mine}>
        <summary>
          <${Tile} icon=${g.icon} tint=${g.tint} size="sm" />
          <span class="grow">${g.title}</span>
          ${g.id === mine ? html`<${Badge} kind="success">${t('your device')}<//>` : null}
          <${Icon} name="chevron-down" size=${18} class="chev" />
        </summary>
        <div class="body">${g.body}</div>
      </details>`)}
    </section>

    <section class="section">
      <${SectionHead} title=${t('Still no notifications?')} />
      <div class="card">
        <${Steps}>
          <${Step}>${t('Open Settings in the app and press "Send me a test notification".')}<//>
          <${Step}>${t('If it says 0 devices — turn notifications off and on again on this device.')}<//>
          <${Step}>${t('Check the phone\'s Do Not Disturb / Focus mode and battery saver.')}<//>
          <${Step}>${t('iPhone: it must be opened from the Home Screen icon, not from Safari.')}<//>
          <${Step}>${t('Everything you were pinged about is also in the Notifications inbox inside the app.')}<//>
        <//>
      </div>
    </section>
  </main>`;
}
