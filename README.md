# Tepeta — „От може би до среща“

A private Progressive Web App for a group of 10–15 friends in Plovdiv to stop organizing hangouts through
copy-pasted messages. Post one plan, everyone gets a push notification, answers with one tap, and you can see at a
glance who's in. It also includes a map and list of things to do in Plovdiv, with opening hours and filters.

*Tepeta (тепетата) are Plovdiv's hills.* The UI is in Bulgarian and English and follows each person's setting.

---

## What it does

### Design
Light and dark themes (Auto follows the phone, or pick one in Settings), Inter typeface, Lucide icons, a bottom tab bar on phones and a side navigation on desktop.

### Core
| | |
|---|---|
| **Plans** | Title, emoji, place (picked from the Plovdiv list or typed), time, details, cost. Everyone gets a push notification. |
| **One-tap RSVP** | ✅ Going / 🤔 Maybe / ❌ Can't, plus "+1 guests" and a note ("only if after 19:00"). On Android and desktop you can answer **straight from the notification buttons**. |
| **Who's coming** | Live lists of going, maybe, can't, waitlist, and who **hasn't answered yet**. |
| **Places** | 89 curated activities in and around Plovdiv (cinemas, the seasonal Ice Park rink, bowling, escape rooms, climbing, karting, billiards, the hills, parks, museums, theatre, nightlife, food, and 12 day trips), on a full-screen **vector map** (MapLibre GL + OpenFreeMap tiles: free, no API key) with a Google-Maps-style search bar, category pins, a draggable bottom sheet for results and place details, and a side panel on desktop. Filters: *open now*, *tonight after 18:00*, *after 22:00*, *tomorrow evening*, *this weekend*, category, indoor (for rainy days) or outdoor, free/cheap, big group, crew wishlist, and sort by distance from you. Each place shows its weekly hours, price, phone, website, and Google Maps or Waze directions. |
| **Push notifications** | Standard Web Push (VAPID). The keys are created automatically on first start, and there is no Firebase or other third-party account to set up. |
| **Accounts & invites** | The first person to open the app becomes the admin. The admin creates **one invite link** for the group chat (with a usage limit and an expiry), or creates accounts with temporary passwords. |

### Extras that help a group this size
1. **📅 Date polls.** Not sure when? Add 2–5 date options and everyone votes ✅/🤔/❌. The best date is highlighted. When you **lock** the winner, everyone who voted ✅ is automatically marked as going.
2. **👥 Minimum and maximum people.** "Happens if at least 4 come." When enough people say yes, everyone gets **"✅ It's on!"**. With a maximum, extra people go to a **waitlist** and move up automatically, with a push, when someone drops out.
3. **🆘 Rescue pings.** About 20 hours before a plan that still hasn't reached its minimum, everyone who hasn't answered gets "needs 2 more people".
4. **👀 Nudge.** One button pings only the people who haven't answered. It's limited to once every 2 hours so it doesn't turn into spam.
5. **⏰ Automatic reminders.** 24 hours and 2 hours before the plan, plus a "last call" before an answer deadline.
6. **🔥 "Who's up right now?"** A spontaneous plan in two taps (beer, coffee, a walk around Kapana…) for last-minute hangouts.
7. **📅 Who's free.** Everyone marks their free days and evenings for the next 3 weeks, and the app shows the **best days for the crew**, with a "Plan" button on each.
8. **🎲 Can't decide?** Spin a wheel over the currently filtered places.
9. **⭐ Crew wishlist.** Star the places you want to try. Polls can be filled automatically from the wishlist.
10. **📊 Polls.** "What should we do on Saturday?" Options can be places, and the winner becomes a plan in one tap.
11. **🚗 Car pooling.** "I'm driving, 3 seats, leaving from Trakia" and others join a car.
12. **🧺 Who brings what.** A checklist for picnics and house parties.
13. **💸 Splitting costs.** Add who paid for what and the app splits it equally. It **simplifies the debts** to the fewest possible transfers, and you mark payments as done.
14. **⚡ Day-of updates.** "On my way", "10 min late", "I'm here" buttons that push to everyone going.
15. **💬 Chat per plan**, with live updates (Server-Sent Events).
16. **🌦️ Weather forecast** on each plan and on outdoor places (Open-Meteo, no API key needed).
17. **📆 Calendar sync.** A personal subscribe link (webcal) puts every plan you join into Google, Apple or Outlook calendar automatically. Single `.ics` downloads and Google Calendar links also work.
18. **🎂 Birthdays.** A reminder to everyone on the day, a banner a week before, and a one-tap "plan a party".
19. **🏆 Crew stats.** Top organizer, longest streak, "professional maybe", the "last-minute escape artist" award for late cancellations, hangouts per month, and favourite activities.
20. **🌙 Quiet hours** and **per-type notification settings**.
21. **🔔 In-app inbox.** Everything that was pushed is also inside the app, so people who don't have push enabled still see it.
22. **📤 Share into the app.** On Android you can share a link (for example a Facebook event or cinema tickets) *to* Tepeta, and it opens a pre-filled new plan (Web Share Target). The share button on a plan produces a ready message for Viber or WhatsApp.
23. **Works offline.** The app shell, the last loaded data and map tiles are cached, and the app icon shows a badge count.

---

## Running it

Requirements: **Node.js 22.13+** (it uses the built-in `node:sqlite`, so there are no native build steps). Docker is optional.

```bash
npm install          # also copies the browser libraries into public/vendor
npm start            # http://localhost:3000
```

Open http://localhost:3000. The first screen asks you to create the **admin (organizer) account**. Then go to
**Още → Админ → Линк за покана** and send the generated message to your group chat.

### Configuration (`.env`, see `.env.example`)
| Var | Meaning |
|---|---|
| `PORT` | default `3000` |
| `PUBLIC_URL` | your public `https://` address (used in calendar links) |
| `VAPID_SUBJECT` | `mailto:you@…`, the contact address push services can use to reach the operator |
| `DATA_DIR` | where `app.db` lives (default `./storage`). **Back this folder up.** It holds all data and the push keys. |

---

## Deploying (HTTPS is required)

Browsers only allow service workers and push notifications on **HTTPS** (or on `localhost`). Pick one of these:

**A. Tailscale Funnel (easiest for a homelab, free, no domain needed)**
```bash
docker compose up -d                 # app on 127.0.0.1:3000
sudo tailscale funnel --bg 3000      # gives https://<machine>.<tailnet>.ts.net publicly
```
Set `PUBLIC_URL` to that address. Friends don't need Tailscale installed; Funnel makes the address public.

**B. Cloudflare Tunnel.** `cloudflared tunnel --url http://localhost:3000`, or a named tunnel on your domain.

**C. Your own domain + Caddy (automatic Let's Encrypt).** Point DNS at the server, open ports 80 and 443, put the
domain in the `Caddyfile`, then:
```bash
cp .env.example .env   # edit it
docker compose --profile caddy up -d
```

Data is stored in `./storage` (mounted as `/data` in Docker).

**First admin on a public URL.** Create the admin from the command line before anyone can reach the setup screen:
`docker compose exec app node scripts/create-admin.mjs <username> "<Name>"`. It prints a temporary password, and the app asks for a new one at the first login.

### Continuous delivery (GitHub Actions + homelab auto-deploy)
Every push to `main` goes through `.github/workflows/container.yml`:
1. **Test:** starts the server on a fresh database, runs the end-to-end UI test in headless Chromium and the API logic tests, and validates the Compose files.
2. **Build and publish:** builds the Docker image and pushes `ghcr.io/azsumtoshko/tepeta:latest` (plus a `sha-…` tag) to GitHub Container Registry.
3. **Deploy:** on the homelab, Watchtower (in `deploy/homelab/compose.yml`) checks GHCR every 3 minutes. When a new `:latest` appears, it pulls the image and restarts the app. Data in `./storage` is kept.

Server layout (`~/tepeta` on the homelab):
```
compose.yml            # copy of deploy/homelab/compose.yml
.env                   # PUBLIC_URL, VAPID_SUBJECT, HOST_PORT (see deploy/homelab/.env.example)
cloudflared/           # tunnel "tepeta" config + credentials (mode 600, never committed)
storage/               # SQLite database + push keys, back this up
```
Manual commands: `docker compose pull && docker compose up -d` (force an update) and `docker compose logs -f watchtower` (see deploys).
Live at **https://tepeta.sdobrinski.cloud**. The app also listens on the server at `127.0.0.1:3420`.

---

## Installing on phones (also shown inside the app under 📲)

| Device | Steps |
|---|---|
| **iPhone / iPad** (iOS 16.4+) | Safari → Share ⬆️ → *Add to Home Screen* → open the app **from the icon** → Settings → 🔔 Turn on → Allow. *On iPhone, push only works when the app is opened from the Home Screen.* |
| **Android (Chrome)** | The *Install* button in the app, or ⋮ → *Install app*. Open it, then allow notifications. On Xiaomi, Huawei and similar phones, set the battery mode to *Unrestricted* for Chrome. |
| **Samsung Internet** | The install icon in the address bar, or ≡ → *Add page to → Home screen*. |
| **Windows / Mac / Linux (Chrome, Edge)** | The install icon in the address bar, or menu → *Install*. |
| **Mac Safari 17+** | File → *Add to Dock*. |
| **Firefox desktop** | It can't install web apps, but push works from a pinned tab. |

In the app, **Settings → "Send me a test notification"** checks whether push works on that device. **Admin** shows how many
people have push enabled on at least one device.

---

## Project layout
```
server/            Express 5 API + node:sqlite + web-push + scheduler (reminders, birthdays…)
  index.js         app, static files, dynamic manifest, share target
  api-core.js      auth, invites, profile, push subscribe, inbox, admin
  api-events.js    plans, RSVP/waitlist, date polls, chat, rides, bring list, nudge, .ics
  api-misc.js      places + wishlist, money, polls, availability, stats, calendar feed
  scheduler.js     every minute: reminders, rescue pings, deadlines, birthdays, cleanup
public/            no-build front end (Preact + htm as ES modules, MapLibre GL, Inter, Lucide icons)
  css/app.css      design system: light/dark tokens + components
  sw.js            service worker: offline cache, tile cache, push, notification actions
  js/views/*.js    one file per screen
  js/i18n-bg.js    Bulgarian strings
data/places.json   curated Plovdiv activities
brand.json         name, tagline and colours (logo and icons in public/icons, designed by Codex)
scripts/e2e.mjs    end-to-end test that drives the real UI in headless Chrome
scripts/shots.mjs  screenshots every screen in light/dark/desktop (after seed-demo.mjs)
```

### Testing
```bash
DATA_DIR=/tmp/tepeta-test PORT=3100 npm start      # fresh database
node scripts/e2e.mjs http://localhost:3100          # setup → invite → plan → RSVP → chat → all pages
node scripts/api-test.mjs http://localhost:3100     # waitlist, auto-confirm, date lock, money, security
# visual check on another fresh DB:
node scripts/seed-demo.mjs http://localhost:3101 && node scripts/shots.mjs http://localhost:3101
```
