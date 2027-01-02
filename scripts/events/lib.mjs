// Shared rules for event sources: a fetcher that obeys robots.txt and the request limits, and text helpers.
export const UA = 'pequenos-passos-importer';

// Rules of the groups for `*` (or for this client). Returns [{allow, path}].
export function parseRobots(text) {
  const rules = [];
  let agents = [], inRules = false;
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const field = m[1].toLowerCase(), value = m[2];
    if (field === 'user-agent') {
      if (inRules) { agents = []; inRules = false; }
      agents.push(value.toLowerCase());
    } else if (field === 'allow' || field === 'disallow') {
      inRules = true;
      if (value && (agents.includes('*') || agents.includes(UA))) rules.push({ allow: field === 'allow', path: value });
    }
  }
  return rules;
}

// Longest matching rule wins and Allow wins a tie. `*` is any run of characters, a final `$` ends the path.
export function robotsAllows(rules, path) {
  let best = null;
  for (const r of rules) {
    const pattern = r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
    if (!new RegExp(`^${pattern}`).test(path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

function decodeBody(bytes, type) {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 200));
  const charset = type?.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ?? 'utf-8';
  try { return new TextDecoder(charset).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

// One per run. `fetcher({counted})` returns fetchText(url). A refusal blocks the host for the rest of the run.
export function createFetcher({
  fetch = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), limit = 150, gapMs = 1000, timeoutMs = 15000,
} = {}) {
  const last = new Map(), robots = new Map(), blocked = new Set();
  let used = 0;

  async function request(url, counted) {
    if (blocked.has(url.host)) throw new Error(`${url.host} refused an earlier request`);
    if (counted && used >= limit) throw new Error(`request limit of ${limit} reached`);
    if (counted) used++;
    const wait = (last.get(url.host) ?? 0) + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    last.set(url.host, Date.now());
    const res = await fetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': UA } });
    if (res.status === 403 || res.status === 429) blocked.add(url.host);
    return res;
  }

  async function follow(start, counted, allowed) {
    let url = new URL(start);
    for (let hop = 0; hop < 4; hop++) {
      if (allowed) await allowed(url, counted);
      const res = await request(url, counted);
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!location) return { res, url };
      url = new URL(location, url);
      if (/queue/i.test(url.host + url.pathname)) throw new Error(`${url.host}: sent to a waiting queue`);
    }
    throw new Error(`${start}: too many redirects`);
  }

  async function checkRobots(url, counted) {
    if (!/^https?:$/.test(url.protocol)) throw new Error(`${url.href}: not a web address`);
    if (!robots.has(url.origin)) {
      robots.set(url.origin, (async () => {
        const { res } = await follow(new URL('/robots.txt', url.origin), counted, null);
        if (res.status === 404) return [];
        if (res.status !== 200) throw new Error(`${url.host}: robots.txt answered ${res.status}, not reading`);
        return parseRobots(await res.text());
      })());
    }
    if (!robotsAllows(await robots.get(url.origin), url.pathname + url.search)) throw new Error(`${url.href}: disallowed by robots.txt`);
  }

  return ({ counted = true } = {}) => async function fetchText(address) {
    const { res, url } = await follow(address, counted, checkRobots);
    if (res.status !== 200) throw new Error(`${url.href}: HTTP ${res.status}`);
    return decodeBody(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type'));
  };
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', ordm: 'º', ordf: 'ª', deg: '°', laquo: '«', raquo: '»', euro: '€', middot: '·' };
const MARKS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', uml: '\u0308' };

export function decodeEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    const accent = name.match(/^([a-z])(acute|grave|circ|tilde|cedil|uml)$/i);
    if (accent) return (accent[1] + MARKS[accent[2].toLowerCase()]).normalize('NFC');
    return NAMED[name] ?? all;
  });
}

// Markup to one line of plain text.
export const plainText = (html) => decodeEntities(String(html ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' '))
  .replace(/\s+/g, ' ').trim();

// For comparing names and titles: no accents, case or punctuation.
export const normalise = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

export const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

// Instant (ISO text or epoch milliseconds) -> YYYY-MM-DD in Europe/Lisbon.
export function lisbonDay(instant) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(instant));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
