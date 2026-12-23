// Places: full-screen vector map (MapLibre GL + OpenFreeMap) with a Google-Maps-style
// floating search, filter chips, clustered category pins and a draggable bottom sheet
// (side panel on desktop) holding the results list and the place details.
import { html, useState, useEffect, useRef, useMemo } from '../../vendor/preact-htm.js';
import * as maplibregl from '../../vendor/maplibre/maplibre-gl.mjs';
import { ICONS } from '../../vendor/icons.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  useData, useStore, Empty, Avatars, Icon, Badge, Skeleton, toast, errToast, openSheet, currentTheme, go,
} from '../ui.js';
import {
  CATEGORIES, catIcon, catColor, catLabel, pName, pText, isOpenNow, openAfter, openOnDay, hoursStatus, weekHours, distanceKm, fmtKm,
  PLOVDIV, directionsLink, mapsLink, localParts, weatherForecast, weatherDay, relTime, vibrate, share,
} from '../util.js';

if (!document.querySelector('link[href$="maplibre-gl.css"]')) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/maplibre/maplibre-gl.css'; document.head.appendChild(l);
}

const STYLE = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
const PRICE = ['Free', '€', '€€', '€€€'];
const WHEN = [
  ['now', 'Open now', 'clock'], ['tonight', 'Tonight', 'moon'], ['late', 'After 22:00', 'moon-star'], ['tomorrow', 'Tomorrow evening', 'calendar'], ['weekend', 'This weekend', 'calendar-days'],
];
const TOGGLES = [['indoor', 'Indoor', 'umbrella'], ['outdoor', 'Outdoor', 'sun'], ['cheap', 'Free / cheap', 'coins'], ['big', 'Big group OK', 'users'], ['wish', 'Crew wishlist', 'star']];
const PEEK = 148;

// ---------- filtering ----------
function weekendOk(p) {
  const toSat = { mon: 5, tue: 4, wed: 3, thu: 2, fri: 1, sat: 0, sun: -1 }[localParts().wd];
  if (toSat < 0) return openOnDay(p, 0);
  return openOnDay(p, toSat) || openOnDay(p, toSat + 1);
}
function applyFilters(data, f, pos) {
  const ql = f.q.trim().toLowerCase();
  let list = data.places.filter((p) => {
    if (f.cats.length && !f.cats.includes(p.category)) return false;
    if (ql && !`${p.name.bg} ${p.name.en} ${p.address} ${p.description?.bg} ${p.description?.en} ${catLabel(p.category)}`.toLowerCase().includes(ql)) return false;
    if (f.indoor && !p.indoor) return false;
    if (f.outdoor && p.indoor) return false;
    if (f.cheap && p.price > 1) return false;
    if (f.big && !(p.tags || []).includes('big-group')) return false;
    if (f.wish && !(data.wishes[p.id] || []).length) return false;
    switch (f.when) {
      case 'now': return isOpenNow(p);
      case 'tonight': return openAfter(p, 18 * 60, 0);
      case 'late': return openAfter(p, 22 * 60, 0);
      case 'tomorrow': return openAfter(p, 18 * 60, 1);
      case 'weekend': return weekendOk(p);
      default: return true;
    }
  });
  if (pos) list = list.map((p) => ({ ...p, _km: distanceKm(pos, p) })).sort((a, b) => a._km - b._km);
  else list = [...list].sort((a, b) => (data.wishes[b.id]?.length || 0) - (data.wishes[a.id]?.length || 0) || (isOpenNow(b) - isOpenNow(a)) || pName(a).localeCompare(pName(b)));
  return list;
}

// ---------- marker images (SVG → image → map sprite) ----------
const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const glyph = (name, x, y, size, stroke = 2.2) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
function dotSvg(color, icon) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-opacity=".35"/></filter></defs>
    <circle cx="32" cy="31" r="24" fill="${color}" stroke="#fff" stroke-width="4" filter="url(#s)"/>${glyph(icon, 19, 18, 26)}</svg>`;
}
function pinSvg(color, icon) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="104" viewBox="0 0 84 104"><defs><filter id="s" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".4"/></filter></defs>
    <path d="M42 100c-3-10-13-22-22-33C11 56 6 48 6 38a36 36 0 0 1 72 0c0 10-5 18-14 29-9 11-19 23-22 33z" fill="${color}" stroke="#fff" stroke-width="4" filter="url(#s)"/>${glyph(icon, 24, 20, 36, 2.1)}</svg>`;
}
function loadImg(src) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src; });
}
async function addImages(map) {
  await Promise.all(Object.entries(CATEGORIES).flatMap(([id, c]) => [
    loadImg(svgUrl(dotSvg(c.c, c.i))).then((img) => { if (!map.hasImage(`dot-${id}`)) map.addImage(`dot-${id}`, img, { pixelRatio: 2 }); }),
    loadImg(svgUrl(pinSvg(c.c, c.i))).then((img) => { if (!map.hasImage(`pin-${id}`)) map.addImage(`pin-${id}`, img, { pixelRatio: 2 }); }),
  ]));
}

function geojson(list) {
  return {
    type: 'FeatureCollection',
    features: list.map((p) => ({
      type: 'Feature', id: undefined, geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { id: p.id, name: pName(p), category: CATEGORIES[p.category] ? p.category : 'walk', open: isOpenNow(p) ? 1 : 0 },
    })),
  };
}

// ---------- main view ----------
export default function Places({ route }) {
  useStore();
  const q = useData('/places', ['places']);
  const [f, setF] = useState(() => ({ q: '', when: null, cats: [], indoor: false, outdoor: false, cheap: false, big: false, wish: false, ...JSON.parse(sessionStorage.getItem('placeFilters') || '{}'), q: '' }));
  const [pos, setPos] = useState(() => JSON.parse(sessionStorage.getItem('geo') || 'null'));
  const [snap, setSnap] = useState('peek');
  const selectedId = route.params.placeId || null;
  const set = (patch) => { const n = { ...f, ...patch }; setF(n); sessionStorage.setItem('placeFilters', JSON.stringify({ ...n, q: '' })); };

  const data = q.data;
  const filtered = useMemo(() => (data ? applyFilters(data, f, pos) : []), [data, f, pos]);
  const selected = data && selectedId ? data.places.find((p) => p.id === selectedId) : null;
  const activeCount = (f.when ? 1 : 0) + f.cats.length + f.indoor + f.outdoor + f.cheap + f.big + f.wish;

  useEffect(() => { if (selected) setSnap('half'); }, [selectedId]);
  useEffect(() => {
    if (data && route.query?.random) setTimeout(() => randomSheet(filtered.length ? filtered : data.places), 300);
  }, [!!data]);

  const locate = () => {
    if (!navigator.geolocation) return toast(t('Location not available'), 'error');
    navigator.geolocation.getCurrentPosition((p) => {
      const v = { lat: p.coords.latitude, lng: p.coords.longitude };
      sessionStorage.setItem('geo', JSON.stringify(v)); setPos(v);
    }, () => toast(t('Location not available'), 'error'), { timeout: 10_000, maximumAge: 300_000 });
  };

  return html`<div class="map-page">
    <${MapCanvas} list=${filtered} selected=${selected} pos=${pos} snap=${snap} onSelect=${(id) => go(`/place/${id}`)} />

    <div class="map-top">
      <div class="map-search">
        <${Icon} name="search" size=${20} />
        <input type="search" placeholder=${t('Search places, e.g. bowling')} value=${f.q} aria-label=${t('Search')}
          onInput=${(e) => { setF({ ...f, q: e.target.value }); if (snap === 'peek') setSnap('half'); }} onFocus=${() => selected && go('/places')} />
        ${f.q ? html`<button class="icon-btn sm" aria-label=${t('Clear')} onClick=${() => setF({ ...f, q: '' })}><${Icon} name="x" size=${18} /></button>` : null}
        <button class="icon-btn" aria-label=${t('Filters')} onClick=${() => filterSheet(f, set, data)} style="position:relative">
          <${Icon} name="sliders-horizontal" size=${20} />${activeCount ? html`<span class="dot-badge">${activeCount}</span>` : null}</button>
      </div>
      <div class="map-chips">
        ${WHEN.map(([k, l, icon]) => html`<button class=${`chip ${f.when === k ? 'active' : ''}`} onClick=${() => set({ when: f.when === k ? null : k })}><${Icon} name=${icon} />${t(l)}</button>`)}
        ${Object.entries(CATEGORIES).filter(([id]) => data?.places.some((p) => p.category === id)).map(([id, c]) => html`
          <button class=${`chip ${f.cats.includes(id) ? 'active' : ''}`} onClick=${() => set({ cats: f.cats.includes(id) ? f.cats.filter((x) => x !== id) : [...f.cats, id] })}>
            <${Icon} name=${c.i} style=${f.cats.includes(id) ? '' : `color:${c.c}`} />${catLabel(id)}</button>`)}
      </div>
    </div>

    <${MapFabs} snap=${snap} pos=${pos} onLocate=${locate} onRandom=${() => data && randomSheet(filtered.length ? filtered : data.places)} />

    <${Sheet} snap=${snap} setSnap=${setSnap}
      head=${selected
        ? html`<div class="row between"><button class="btn btn-ghost btn-sm" style="margin-left:-8px" onClick=${() => go('/places')}><${Icon} name="arrow-left" size=${18} />${t('All places')}</button>
            <button class="icon-btn filled sm" aria-label=${t('Close')} onClick=${() => go('/places')}><${Icon} name="x" size=${17} /></button></div>`
        : html`<div class="row between">
            <div><div class="t-h3">${data ? t('{n} places', { n: filtered.length }) : t('Places')}</div>
              <div class="t-xs t-muted">${pos ? t('Sorted by distance from you') : t('Plovdiv & around')}</div></div>
            ${activeCount ? html`<button class="btn btn-ghost btn-sm" onClick=${() => set({ when: null, cats: [], indoor: false, outdoor: false, cheap: false, big: false, wish: false })}>${t('Clear filters')}</button>` : null}
          </div>`}>
      ${!data ? html`<${Skeleton} h=${64} n=${5} />`
        : selected ? html`<${PlaceDetail} key=${selected.id} p=${selected} data=${data} pos=${pos} reload=${q.reload} />`
        : filtered.length ? html`<div>${filtered.map((p) => html`<${PlaceItem} p=${p} data=${data} onClick=${() => go(`/place/${p.id}`)} />`)}</div>
          <p class="t-xs t-faint t-center mt-4">${t('Hours can change (holidays, seasons). Check Google Maps before you go.')}</p>`
        : html`<${Empty} icon="search" title=${t('Nothing matches these filters')} />`}
    <//>
  </div>`;
}

// ---------- map ----------
function MapCanvas({ list, selected, pos, snap, onSelect }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const ready = useRef(false);
  const latest = useRef({ list, selected });
  latest.current = { list, selected };
  const meMarker = useRef(null);

  const sync = () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    map.getSource('places')?.setData(geojson(latest.current.list));
    map.setFilter('place-selected', ['==', ['get', 'id'], latest.current.selected?.id || '']);
    map.setFilter('place-dots', ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'id'], latest.current.selected?.id || '']]);
  };

  const addLayers = async () => {
    const map = mapRef.current;
    const dark = currentTheme() === 'dark';
    // Calm the base map: hide its own POI icons so our pins stand out.
    for (const l of map.getStyle().layers) if (/^poi|^aeroway|airport/.test(l.id)) map.setLayoutProperty(l.id, 'visibility', 'none');
    await addImages(map);
    if (map.getSource('places')) return;
    map.addSource('places', { type: 'geojson', data: geojson(latest.current.list), cluster: true, clusterRadius: 46, clusterMaxZoom: 11 });
    map.addLayer({ id: 'clusters', type: 'circle', source: 'places', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#E5452A', 'circle-radius': ['step', ['get', 'point_count'], 17, 8, 21, 20, 26], 'circle-stroke-width': 3, 'circle-stroke-color': '#fff', 'circle-opacity': 0.95 } });
    map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'places', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-allow-overlap': true },
      paint: { 'text-color': '#fff' } });
    map.addLayer({ id: 'place-dots', type: 'symbol', source: 'places', filter: ['!', ['has', 'point_count']],
      layout: {
        // Google-Maps-like: colliding pins hide until you zoom in (open places win), full list is in the sheet.
        'icon-image': ['concat', 'dot-', ['get', 'category']], 'icon-allow-overlap': ['step', ['zoom'], false, 16, true], 'icon-padding': 1,
        'symbol-sort-key': ['-', 0, ['get', 'open']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.72, 15, 0.95, 17, 1.05],
        'text-field': ['step', ['zoom'], '', 14, ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-anchor': 'left', 'text-offset': [1.35, 0],
        'text-optional': true, 'text-max-width': 10,
      },
      paint: {
        'icon-opacity': ['case', ['==', ['get', 'open'], 1], 1, 0.6],
        'text-color': dark ? '#E7E9EE' : '#1F2433', 'text-halo-color': dark ? '#0A0D16' : '#FFFFFF', 'text-halo-width': 1.6,
      } });
    map.addLayer({ id: 'place-selected', type: 'symbol', source: 'places', filter: ['==', ['get', 'id'], ''],
      layout: { 'icon-image': ['concat', 'pin-', ['get', 'category']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'], 'text-size': 13.5, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-allow-overlap': true },
      paint: { 'text-color': dark ? '#FFFFFF' : '#111827', 'text-halo-color': dark ? '#0A0D16' : '#FFFFFF', 'text-halo-width': 2 } });
    ready.current = true;
    sync();
  };

  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current, style: STYLE[currentTheme()] || STYLE.light, center: [24.7487, 42.1445], zoom: isDesktop() ? 13.8 : 13.3,
      attributionControl: { compact: true }, maxPitch: 60, fadeDuration: 0,
    });
    mapRef.current = map;
    map.on('style.load', () => { ready.current = false; addLayers(); });
    map.on('click', 'place-dots', (e) => { vibrate(8); onSelect(e.features[0].properties.id); });
    map.on('click', 'place-selected', (e) => onSelect(e.features[0].properties.id));
    map.on('click', 'clusters', async (e) => {
      const feat = e.features[0];
      const zoom = await map.getSource('places').getClusterExpansionZoom(feat.properties.cluster_id);
      map.easeTo({ center: feat.geometry.coordinates, zoom: zoom + 0.3 });
    });
    for (const layer of ['place-dots', 'clusters', 'place-selected']) {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
    }
    const onTheme = (ev) => { ready.current = false; map.setStyle(STYLE[ev.detail]); };
    window.addEventListener('themechange', onTheme);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    return () => { window.removeEventListener('themechange', onTheme); ro.disconnect(); map.remove(); };
  }, []);

  // data / selection changes
  useEffect(() => {
    sync();
    const map = mapRef.current;
    if (!map) return;
  }, [list, selected?.id]);

  // fly to selection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;
    map.flyTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.getZoom(), 15), padding: padding('half'), duration: 900, essential: true });
  }, [selected?.id]);

  // keep map padding in sync with the sheet
  useEffect(() => { mapRef.current?.easeTo({ padding: padding(snap), duration: 300 }); }, [snap]);

  // my location marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pos) return;
    if (!meMarker.current) {
      const dot = document.createElement('div'); dot.className = 'me-marker';
      meMarker.current = new maplibregl.Marker({ element: dot }).setLngLat([pos.lng, pos.lat]).addTo(map);
    } else meMarker.current.setLngLat([pos.lng, pos.lat]);
    map.flyTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), 14), padding: padding(), duration: 900 });
  }, [pos?.lat, pos?.lng]);

  return html`<div class="map-canvas" ref=${el}></div>`;
}

const isDesktop = () => matchMedia('(min-width: 1000px)').matches;
function padding(snap = 'peek') {
  if (isDesktop()) return { top: 110, bottom: 40, left: 440, right: 60 };
  const h = window.innerHeight;
  return { top: 140, right: 40, left: 40, bottom: snap === 'half' ? Math.round(h * 0.42) : snap === 'full' ? 40 : PEEK + 10 };
}

function MapFabs({ snap, pos, onLocate, onRandom }) {
  const [h, setH] = useState(window.innerHeight);
  useEffect(() => { const f = () => setH(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const bottom = snap === 'half' ? Math.round(h * 0.45) + 12 : PEEK + 12;
  if (snap === 'full' && !isDesktop()) return null;
  return html`<div class="map-fabs" style=${`bottom:${bottom}px`}>
    <button class="icon-btn float" aria-label=${t('Can\'t decide? Spin!')} onClick=${onRandom}><${Icon} name="dices" size=${21} /></button>
    <button class=${`icon-btn float ${pos ? 'active' : ''}`} aria-label=${t('Show my location')} onClick=${onLocate}><${Icon} name="locate-fixed" size=${21} /></button>
  </div>`;
}

// ---------- draggable bottom sheet ----------
function Sheet({ snap, setSnap, head, children }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(() => setH(ref.current?.offsetHeight || 0));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const vh = () => ref.current?.parentElement?.offsetHeight || window.innerHeight;
  const visible = (s) => (s === 'full' ? h : s === 'half' ? Math.round(vh() * 0.45) : PEEK);
  const ty = Math.max(0, h - visible(snap));

  const down = (e) => { if (isDesktop() || e.target.closest('button, a, input')) return; drag.current = { y: e.clientY, t0: ty, time: Date.now() }; ref.current.classList.add('dragging'); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    if (!drag.current) return;
    const y = Math.min(h - PEEK + 40, Math.max(0, drag.current.t0 + (e.clientY - drag.current.y)));
    ref.current.style.transform = `translateY(${y}px)`;
    drag.current.cur = y;
  };
  const up = (e) => {
    if (!drag.current) return;
    const { y, t0, time, cur = t0 } = drag.current;
    drag.current = null;
    ref.current.classList.remove('dragging');
    ref.current.style.transform = '';
    const v = (e.clientY - y) / Math.max(1, Date.now() - time); // px/ms, + = down
    const visibleNow = h - cur;
    const order = ['peek', 'half', 'full'];
    let next;
    if (Math.abs(v) > 0.5) {
      const i = order.indexOf(snap);
      next = order[Math.max(0, Math.min(2, i + (v > 0 ? -1 : 1)))];
    } else {
      next = order.reduce((best, s) => (Math.abs(visible(s) - visibleNow) < Math.abs(visible(best) - visibleNow) ? s : best), 'peek');
    }
    if (Math.abs(e.clientY - y) < 6) next = snap === 'peek' ? 'half' : snap; // tap on handle
    setSnap(next);
  };
  const handlers = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  return html`<div class="map-sheet" ref=${ref} style=${h ? `transform:translateY(${ty}px)` : 'visibility:hidden'}>
    <div class="sheet-handle" ...${handlers}></div>
    <div class="map-sheet-head" ...${handlers}>${head}</div>
    <div class="map-sheet-body">${children}</div>
  </div>`;
}

// ---------- list item ----------
function PlaceItem({ p, data, onClick }) {
  const st = hoursStatus(p);
  const wishers = data.wishes[p.id] || [];
  return html`<button class="place-item" onClick=${onClick}>
    <span class="tile" style=${`--tint:${catColor(p.category)}`}><${Icon} name=${catIcon(p.category)} size=${20} /></span>
    <div class="grow">
      <div class="row between top"><div class="t-h3 grow">${pName(p)}</div>${p._km != null ? html`<span class="t-xs t-muted none tnum">${fmtKm(p._km)}</span>` : null}</div>
      <div class="place-meta">
        <span>${catLabel(p.category)}</span><span class="sep"></span><span>${t(PRICE[p.price] || '')}</span><span class="sep"></span>
        <span class=${`open-text ${st.open ? 'open' : 'closed'}`}>${st.text}</span>
      </div>
      ${wishers.length || data.visits[p.id] ? html`<div class="row gap-2 mt-2">
        ${wishers.length ? html`<${Avatars} ids=${wishers} max=${4} size="xs" /><span class="t-xs t-muted">${t('{n} want to go', { n: wishers.length })}</span>` : null}
        ${data.visits[p.id] ? html`<${Badge} icon="check">${t('Been {n}×', { n: data.visits[p.id].n })}<//>` : null}
      </div>` : null}
    </div>
  </button>`;
}

// ---------- place details (Google-Maps-like card) ----------
function PlaceDetail({ p, data, pos, reload }) {
  const s = useStore();
  const [wishers, setWishers] = useState(data.wishes[p.id] || []);
  const [wx, setWx] = useState(null);
  const [showHours, setShowHours] = useState(false);
  useEffect(() => { if (!p.indoor) weatherForecast().then(setWx); }, [p.id]);
  const st = hoursStatus(p);
  const wh = weekHours(p);
  const todayWd = localParts().wd;
  const wished = wishers.includes(s.me.id);
  const visits = data.visits[p.id];
  const today = wx ? weatherDay(wx, localParts().day) : null;
  const km = pos ? distanceKm(pos, p) : null;
  const toggleWish = async () => {
    try {
      const r = await api.post(`/places/${p.id}/wish`);
      const n = r.wished ? [...wishers, s.me.id] : wishers.filter((x) => x !== s.me.id);
      setWishers(n); data.wishes[p.id] = n; vibrate();
      toast(r.wished ? t('Added to the crew wishlist') : t('Removed from wishlist'));
    } catch (x) { errToast(x); }
  };
  const dayNames = { mon: t('Monday'), tue: t('Tuesday'), wed: t('Wednesday'), thu: t('Thursday'), fri: t('Friday'), sat: t('Saturday'), sun: t('Sunday') };
  const todayHours = wh?.find((r) => r.d === todayWd)?.text;
  return html`<div class="col gap-4">
    <div>
      <h2 class="t-title">${pName(p)}</h2>
      <div class="place-meta" style="font-size:14px">
        <span class="row gap-1"><${Icon} name=${catIcon(p.category)} size=${15} style=${`color:${catColor(p.category)}`} />${catLabel(p.category)}</span>
        <span class="sep"></span><span>${t(PRICE[p.price] || '')}</span>
        ${km != null ? html`<span class="sep"></span><span class="tnum">${fmtKm(km)}</span>` : null}
      </div>
      <div class="row gap-2 mt-2 t-sm">
        <span class=${`open-text ${st.open ? 'open' : 'closed'}`}>${st.text}</span>
        ${today ? html`<span class="t-faint">·</span><span class="row gap-1 t-muted"><${Icon} name=${today.icon} size=${15} />${today.max}°${today.rain >= 30 ? ` · ${today.rain}%` : ''}</span>` : null}
      </div>
    </div>

    <div class="actions-row">
      <a class="action primary" target="_blank" rel="noopener" href=${directionsLink(p.lat, p.lng)}><span class="circle"><${Icon} name="navigation" size=${19} /></span>${t('Directions')}</a>
      <a class="action" href=${`#/new?placeId=${p.id}`}><span class="circle"><${Icon} name="calendar-plus" size=${19} /></span>${t('Plan it')}</a>
      <button class=${`action ${wished ? 'on' : ''}`} onClick=${toggleWish}><span class="circle"><${Icon} name=${wished ? 'bookmark-check' : 'bookmark'} size=${19} /></span>${wished ? t('Saved') : t('Want to go')}</button>
      <button class="action" onClick=${() => share({ title: pName(p), text: `${pName(p)} — ${pText(p.description)}`, url: `${location.origin}/#/place/${p.id}` }).then((r) => r === 'copied' && toast(t('Copied!')))}><span class="circle"><${Icon} name="share-2" size=${19} /></span>${t('Share')}</button>
      ${p.phone ? html`<a class="action" href=${`tel:${p.phone.replace(/\s/g, '')}`}><span class="circle"><${Icon} name="phone" size=${19} /></span>${t('Call')}</a>` : null}
    </div>

    ${pText(p.description) ? html`<p class="t-body" style="color:var(--text-2)">${pText(p.description)}</p>` : null}

    <div class="group">
      ${p.address ? html`<a class="group-row" target="_blank" rel="noopener" href=${mapsLink(p.lat, p.lng, pName(p))}><${Icon} name="map-pin" class="t-primary" /><span class="grow t-sm">${p.address}</span><${Icon} name="external-link" size=${16} class="chev" /></a>` : null}
      <button class="group-row" onClick=${() => setShowHours(!showHours)} aria-expanded=${showHours}>
        <${Icon} name="clock" class="t-primary" />
        <div class="grow t-sm"><span class=${`open-text ${st.open ? 'open' : 'closed'}`}>${st.open ? t('Open') : t('Closed')}</span>
          ${todayHours ? html`<span class="t-muted"> · ${t('today')} ${todayHours}</span>` : pText(p.hoursNote) ? html`<span class="t-muted"> · ${pText(p.hoursNote)}</span>` : null}</div>
        ${wh ? html`<${Icon} name=${showHours ? 'chevron-up' : 'chevron-down'} size=${18} class="chev" />` : null}
      </button>
      ${showHours && wh ? html`<div style="padding:0 16px 12px 52px"><table class="hours-table"><tbody>
        ${wh.map((r) => html`<tr class=${r.d === todayWd ? 'today' : ''}><td>${dayNames[r.d]}</td><td>${r.text}</td></tr>`)}</tbody></table>
        ${pText(p.hoursNote) ? html`<p class="t-xs t-faint mt-2">${pText(p.hoursNote)}</p>` : null}
        ${p.verified === 'estimate' ? html`<p class="t-xs t-warning mt-2">${t('Hours are an estimate — check before going')}</p>` : null}</div>` : null}
      ${p.website ? html`<a class="group-row" target="_blank" rel="noopener" href=${p.website}><${Icon} name="globe" class="t-primary" /><span class="grow t-sm ellipsis">${p.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span><${Icon} name="external-link" size=${16} class="chev" /></a>` : null}
      ${p.phone ? html`<a class="group-row" href=${`tel:${p.phone.replace(/\s/g, '')}`}><${Icon} name="phone" class="t-primary" /><span class="grow t-sm tnum">${p.phone}</span></a>` : null}
      ${pText(p.priceNote) ? html`<div class="group-row"><${Icon} name="wallet" class="t-primary" /><span class="grow t-sm">${pText(p.priceNote)}</span></div>` : null}
      ${p.seasonal ? html`<div class="group-row"><${Icon} name="calendar-days" class="t-primary" /><span class="grow t-sm">${t('Seasonal')}: ${p.seasonal.from.split('-').reverse().join('.')} – ${p.seasonal.to.split('-').reverse().join('.')}</span></div>` : null}
      ${p.bookingRequired ? html`<div class="group-row"><${Icon} name="ticket" class="t-primary" /><span class="grow t-sm">${t('Book ahead')}</span></div>` : null}
    </div>

    <div class="card flat">
      <div class="row between">
        <div><div class="t-h3">${t('Crew wishlist')}</div><div class="t-sm t-muted">${wishers.length ? t('{n} want to go', { n: wishers.length }) : t('Nobody yet — be the first')}</div></div>
        <${Avatars} ids=${wishers} max=${5} size="sm" />
      </div>
      ${visits ? html`<div class="row gap-2 t-sm t-muted mt-3"><${Icon} name="badge-check" size=${16} class="t-success" />${t('Been here {n}× together · last {when}', { n: visits.n, when: relTime(visits.last) })}</div>` : null}
    </div>

    <a class="btn btn-primary btn-lg btn-block" href=${`#/new?placeId=${p.id}`}><${Icon} name="calendar-plus" size=${19} />${t('Plan it with the crew')}</a>
  </div>`;
}

// ---------- filters sheet ----------
function filterSheet(f, set, data) {
  openSheet((close) => {
    const F = () => {
      const [x, setX] = useState(f);
      const cats = Object.entries(CATEGORIES).filter(([id]) => data?.places.some((p) => p.category === id));
      return html`<div class="col gap-5">
        <div><div class="t-overline mb-2">${t('When')}</div>
          <div class="chips wrap">${[[null, 'Any time', 'circle-dashed'], ...WHEN].map(([k, l, icon]) => html`<button class=${`chip ${x.when === k ? 'active' : ''}`} onClick=${() => setX({ ...x, when: k })}><${Icon} name=${icon} />${t(l)}</button>`)}</div></div>
        <div><div class="t-overline mb-2">${t('Type')}</div>
          <div class="chips wrap">${TOGGLES.map(([k, l, icon]) => html`<button class=${`chip ${x[k] ? 'active' : ''}`} onClick=${() => setX({ ...x, [k]: !x[k], ...(k === 'indoor' && !x[k] ? { outdoor: false } : {}), ...(k === 'outdoor' && !x[k] ? { indoor: false } : {}) })}><${Icon} name=${icon} />${t(l)}</button>`)}</div></div>
        <div><div class="t-overline mb-2">${t('Category')}</div>
          <div class="chips wrap">${cats.map(([id, c]) => html`<button class=${`chip ${x.cats.includes(id) ? 'active' : ''}`} onClick=${() => setX({ ...x, cats: x.cats.includes(id) ? x.cats.filter((y) => y !== id) : [...x.cats, id] })}><${Icon} name=${c.i} style=${x.cats.includes(id) ? '' : `color:${c.c}`} />${catLabel(id)}</button>`)}</div></div>
        <div class="btn-row">
          <button class="btn btn-secondary" onClick=${() => setX({ ...x, when: null, cats: [], indoor: false, outdoor: false, cheap: false, big: false, wish: false })}>${t('Reset')}</button>
          <button class="btn btn-primary" onClick=${() => { set(x); close(); }}>${t('Show {n} places', { n: data ? applyFilters(data, x, null).length : 0 })}</button>
        </div>
      </div>`;
    };
    return html`<${F} />`;
  }, { title: t('Filters') });
}

// ---------- random picker ----------
function randomSheet(pool) {
  if (!pool.length) return toast(t('Nothing to pick from'), 'error');
  openSheet((close) => {
    const R = () => {
      const [rot, setRot] = useState(0);
      const [pick, setPick] = useState(null);
      const [spinning, setSpinning] = useState(false);
      const spin = () => {
        if (spinning) return;
        setSpinning(true); setPick(null); vibrate(30);
        setRot((r) => r + 1440 + Math.floor(Math.random() * 360));
        setTimeout(() => { setPick(pool[Math.floor(Math.random() * pool.length)]); setSpinning(false); vibrate([20, 40, 20]); }, 3200);
      };
      useEffect(() => { spin(); }, []);
      return html`<div class="col gap-4">
        <p class="t-sm t-muted t-center">${t('Picking from {n} places that match your filters', { n: pool.length })}</p>
        <div class="wheel-wrap"><div class="wheel-pointer"></div><div class="wheel" style=${`transform:rotate(${rot}deg)`}></div>
          <div class="wheel-hub">${pick ? html`<${Icon} name=${catIcon(pick.category)} size=${40} style=${`color:${catColor(pick.category)}`} />` : html`<${Icon} name="dices" size=${40} />`}</div></div>
        ${pick ? html`<div class="card flat t-center">
            <div class="t-xs t-muted">${catLabel(pick.category)}</div>
            <h3 class="t-h2 mt-1">${pName(pick)}</h3>
            <p class="t-sm t-muted mt-2 clamp-2">${pText(pick.description)}</p>
            <div class="mt-2"><span class=${`open-text t-sm ${hoursStatus(pick).open ? 'open' : 'closed'}`}>${hoursStatus(pick).text}</span></div>
          </div>
          <div class="btn-row"><button class="btn btn-secondary" onClick=${spin}><${Icon} name="refresh-cw" size=${17} />${t('Spin again')}</button>
            <a class="btn btn-primary" href=${`#/new?placeId=${pick.id}`} onClick=${close}><${Icon} name="calendar-plus" size=${17} />${t('Plan it')}</a></div>
          <a class="btn btn-ghost btn-block" href=${`#/place/${pick.id}`} onClick=${close}>${t('Show on map')}</a>`
          : html`<p class="t-center t-muted">${t('Spinning…')}</p>`}
      </div>`;
    };
    return html`<${R} />`;
  }, { title: t('Can\'t decide? Let fate choose') });
}
