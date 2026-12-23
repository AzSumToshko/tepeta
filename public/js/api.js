// Fetch wrapper + live updates (SSE) + tiny pub/sub.
const listeners = new Map();
export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type).delete(fn);
}
export function emit(type, data) {
  for (const fn of listeners.get(type) || []) { try { fn(data); } catch (e) { console.error(e); } }
}

export class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

export async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`/api${path}`, opts);
  } catch {
    throw new ApiError('offline', 0);
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') emit('logged-out');
    throw new ApiError(data?.error || 'server_error', res.status);
  }
  return data;
}
api.get = (p) => api(p);
api.post = (p, body = {}) => api(p, { method: 'POST', body });
api.patch = (p, body = {}) => api(p, { method: 'PATCH', body });
api.put = (p, body = {}) => api(p, { method: 'PUT', body });
api.del = (p) => api(p, { method: 'DELETE' });

let es = null;
export function connectLive() {
  if (es) return;
  es = new EventSource('/api/stream');
  for (const t of ['event', 'users', 'money', 'polls', 'availability', 'places', 'inbox']) {
    es.addEventListener(t, (e) => emit(`live:${t}`, JSON.parse(e.data || '{}')));
  }
  es.onerror = () => {
    // Browser auto-reconnects; when back, refetch everything once.
    es._wasDown = true;
  };
  es.onopen = () => { if (es._wasDown) { es._wasDown = false; emit('live:resync'); } };
}
export function disconnectLive() { es?.close(); es = null; }
