// Small validation helpers. Throwing HttpError gives a clean JSON error response.
export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export const bad = (code = 'bad_request') => new HttpError(400, code);
export const forbidden = (code = 'forbidden') => new HttpError(403, code);
export const notFound = (code = 'not_found') => new HttpError(404, code);

export function str(v, max = 200, { required = false, name = 'field' } = {}) {
  if (v === undefined || v === null) {
    if (required) throw bad(`${name}_required`);
    return '';
  }
  const s = String(v).trim();
  if (required && !s) throw bad(`${name}_required`);
  if (s.length > max) throw bad(`${name}_too_long`);
  return s;
}

export function int(v, { min = -Infinity, max = Infinity, nullable = true, name = 'number' } = {}) {
  if (v === undefined || v === null || v === '') {
    if (nullable) return null;
    throw bad(`${name}_required`);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw bad(`${name}_invalid`);
  return n;
}

export function num(v, { min = -Infinity, max = Infinity } = {}) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad('number_invalid');
  return n;
}

export function oneOf(v, options, name = 'value') {
  if (!options.includes(v)) throw bad(`${name}_invalid`);
  return v;
}

export const parseJSON = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// Plovdiv-local YYYY-MM-DD for a timestamp
export function localDay(ts = Date.now(), tz = 'Europe/Sofia') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
}
export function localHM(ts = Date.now(), tz = 'Europe/Sofia') {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
}
