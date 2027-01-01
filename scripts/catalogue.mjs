// Reviewed catalogue: validation, source-register gating and public-row construction.
// Plan 009 design sections 1, 2 and 5 (workstreams/amadora/design.md). Pure functions, Node built-ins only.
// Public rows are built field by field from an allow-list; a catalogue record is never spread into output.
import { BANDS } from '../src/ages.mjs';

export const PUBLIC_PLACE_FIELDS = Object.freeze([
  'name', 'address', 'lat', 'lon', 'setting', 'ages', 'ageNote', 'equipment', 'website', 'note', 'updated',
]);

// Every key a published place row may carry (feed rows and catalogue rows).
export const PUBLIC_ROW_KEYS = Object.freeze([
  'id', 'municipality', 'kind', 'source', 'credit', 'sourcePage', 'licences', 'catalogue', 'thumb', ...PUBLIC_PLACE_FIELDS,
]);

// Closed set. `duplicate-of:<id>` carries the surviving ID.
export const WITHHOLD_REASONS = Object.freeze([
  'invalid', 'no-reusable-name', 'no-reusable-coordinates', 'outside-municipality', 'withdrawn',
  'source-quarantined', 'source-withdrawn', 'licence-not-redistributable', 'evidence-mismatch', 'duplicate-of:<id>',
]);
export const isWithholdReason = (r) =>
  typeof r === 'string' && (WITHHOLD_REASONS.includes(r) || /^duplicate-of:\S+$/.test(r));

export class CatalogueError extends Error {
  constructor(message) { super(message); this.name = 'CatalogueError'; }
}
export class PublicSafetyError extends Error {
  constructor(message) { super(message); this.name = 'PublicSafetyError'; }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const clone = (v) => structuredClone(v);
const fail = (msg) => { throw new CatalogueError(msg); };
const sorted = (xs) => [...new Set(xs)].sort();
const round5 = (n) => Math.round(n * 1e5) / 1e5;

function onlyKeys(obj, allowed, where) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail(`${where}: unknown key "${k}"`);
}

// ---------------------------------------------------------------------------------------------
// Register

const REGISTER_STATUS = ['active', 'quarantined', 'withdrawn'];

// Calendar date in Europe/Lisbon (YYYY-MM-DD), the zone every review and rebaseline date uses.
export const lisbonDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));

export function loadRegister(json, { today = lisbonDate() } = {}) {
  if (!isObj(json) || json.schema !== 1) fail('register: schema must be 1');
  if (!isObj(json.sources)) fail('register: sources must be an object');
  const sources = {};
  for (const [key, s] of Object.entries(json.sources)) {
    const where = `register.${key}`;
    if (!isObj(s)) fail(`${where}: must be an object`);
    if (!isStr(s.publisher)) fail(`${where}: publisher required`);
    if (!isObj(s.licence) || !isStr(s.licence.id) || !isStr(s.licence.class)) fail(`${where}: licence {id, class} required`);
    if (typeof s.redistribution !== 'boolean' || typeof s.commercial !== 'boolean') {
      fail(`${where}: redistribution and commercial must be booleans`);
    }
    if (!REGISTER_STATUS.includes(s.status)) fail(`${where}: status must be one of ${REGISTER_STATUS.join(', ')}`);
    if (s.status === 'active' && !isStr(s.credit)) fail(`${where}: credit required for an active source`);
    if (s.restrictedHosts !== undefined
      && !(Array.isArray(s.restrictedHosts) && s.restrictedHosts.every(isStr))) fail(`${where}: restrictedHosts must be strings`);
    if (s.rebaseline != null && !(isObj(s.rebaseline) && isDate(s.rebaseline.date) && isStr(s.rebaseline.reason))) {
      fail(`${where}: rebaseline must be null or {date, reason}`);
    }
    // A future date would bypass the volume rule on every run until it arrives.
    if (s.rebaseline != null && s.rebaseline.date > today) fail(`${where}: rebaseline.date ${s.rebaseline.date} is later than today (${today})`);
    if (s.snapshot != null) {
      if (!isObj(s.snapshot) || (s.snapshot.date != null && !isDate(s.snapshot.date))) fail(`${where}: invalid snapshot`);
    }
    sources[key] = clone(s);
  }
  return { schema: 1, sources };
}

// Best-effort source key for a catalogue file that does not parse, so coverage reports the real source as
// catalogue-invalid instead of a made-up key. Order: a "source" value in the text that the register knows,
// then a unique register key that starts with the file name, then `<stem>Catalogue`.
export function guessCatalogueSource(fileName, text, register) {
  const keys = Object.keys(register?.sources ?? {});
  const stem = String(fileName).replace(/\.json$/i, '');
  const named = /"source"\s*:\s*"([^"]+)"/.exec(String(text ?? ''))?.[1];
  if (named && keys.includes(named)) return named;
  const byName = keys.filter((k) => k.toLowerCase().startsWith(stem.toLowerCase()));
  return byName.length === 1 ? byName[0] : `${stem}Catalogue`;
}

export const emptyRegister = () => ({ schema: 1, sources: {} });

// null when the source may feed public rows, otherwise the withhold reason.
export function sourceGate(register, key) {
  const s = register.sources[key];
  if (!s) return 'evidence-mismatch';
  if (s.status === 'quarantined') return 'source-quarantined';
  if (s.status === 'withdrawn') return 'source-withdrawn';
  if (!s.redistribution || !s.commercial || s.licence.class === 'restricted') return 'licence-not-redistributable';
  return null;
}

const restrictedHosts = (register) => Object.values(register.sources).flatMap((s) => s.restrictedHosts ?? []);

// ---------------------------------------------------------------------------------------------
// Catalogue

const KIND_BY_TYPE = { pi: 'playground', jd: 'park', bb: 'library', mu: 'museum', an: 'animals' };
const EVIDENCE_FIELDS = [...PUBLIC_PLACE_FIELDS.filter((f) => f !== 'lat' && f !== 'lon'), 'location', 'kind'];
const EVIDENCE_KEYS = ['source', 'url', 'originalId', 'licence', 'credit', 'changes', 'providerUpdated', 'snapshot', 'reviewed'];
const PLACE_KEYS = ['id', 'status', 'kind', 'ids', 'values', 'evidence', 'rejected', 'reviewed'];
const TOP_KEYS = ['schema', 'municipality', 'idPrefix', 'source', 'idSeq', 'bbox', 'boundary', 'evidence', 'places', 'mappings', 'withdrawn', 'aliases'];

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}
const hostRestricted = (host, hosts) => hosts.some((h) => host === h || host.endsWith(`.${h}`));

export function loadCatalogue(json, register) {
  if (!isObj(json) || json.schema !== 1) fail('catalogue: schema must be 1');
  onlyKeys(json, TOP_KEYS, 'catalogue');
  if (!isStr(json.municipality)) fail('catalogue: municipality required');
  if (!isStr(json.idPrefix) || !/^[a-z]{2,4}$/.test(json.idPrefix)) fail('catalogue: idPrefix must be 2-4 lowercase letters');
  const idSeq = json.idSeq;
  if (!isObj(idSeq) || !['pi', 'jd'].every((k) => Number.isInteger(idSeq[k]) && idSeq[k] >= 0)) {
    fail('catalogue: idSeq {pi, jd} must be non-negative integers');
  }
  const b = json.bbox;
  if (!isObj(b) || !['minLon', 'maxLon', 'minLat', 'maxLat'].every((k) => Number.isFinite(b[k])) || !(b.minLon < b.maxLon) || !(b.minLat < b.maxLat)) {
    fail('catalogue: bbox {minLon, maxLon, minLat, maxLat} required');
  }
  const evidence = json.evidence ?? {};
  if (!isObj(evidence)) fail('catalogue: evidence must be an object');
  const hosts = restrictedHosts(register);
  for (const [key, e] of Object.entries(evidence)) {
    const where = `evidence.${key}`;
    if (!isObj(e)) fail(`${where}: must be an object`);
    onlyKeys(e, EVIDENCE_KEYS, where);
    if (!isStr(e.source) || !register.sources[e.source]) fail(`${where}: source "${e.source}" is not in the register`);
    if (!isStr(e.url)) fail(`${where}: url required`);
    if (hostRestricted(hostOf(e.url), hosts)) fail(`${where}: evidence from a restricted host is not allowed`);
    if (!isStr(e.licence) || !isStr(e.credit)) fail(`${where}: licence and credit required`);
    for (const f of ['providerUpdated', 'snapshot', 'reviewed']) {
      if (e[f] != null && !isDate(e[f])) fail(`${where}: ${f} must be YYYY-MM-DD`);
    }
    if (e.originalId != null && !(isObj(e.originalId) && isStr(e.originalId.type) && e.originalId.id != null)) {
      fail(`${where}: originalId must be {type, id}`);
    }
  }
  const prefix = json.idPrefix;
  const idRe = new RegExp(`^${prefix}-(pi|jd|bb|mu|an)-([1-9]\\d*)$`);
  const places = json.places ?? [];
  if (!Array.isArray(places)) fail('catalogue: places must be an array');
  const seen = new Set();
  const objectRefs = new Set();
  for (const p of places) {
    if (!isObj(p)) fail('place: must be an object');
    const where = `place ${p.id}`;
    onlyKeys(p, PLACE_KEYS, where);
    const m = typeof p.id === 'string' ? idRe.exec(p.id) : null;
    if (!m) fail(`${where}: id must match ${prefix}-(pi|jd)-<n>`);
    if (seen.has(p.id)) fail(`${where}: duplicate id`);
    seen.add(p.id);
    if (Number(m[2]) > idSeq[m[1]]) fail(`${where}: id exceeds idSeq.${m[1]} (${idSeq[m[1]]})`);
    if (p.kind !== KIND_BY_TYPE[m[1]]) fail(`${where}: kind must be ${KIND_BY_TYPE[m[1]]}`);
    if (!['active', 'withdrawn'].includes(p.status)) fail(`${where}: status must be active or withdrawn`);
    if (!isDate(p.reviewed)) fail(`${where}: reviewed must be YYYY-MM-DD`);
    if (!Array.isArray(p.ids ?? [])) fail(`${where}: ids must be an array`);
    for (const r of p.ids ?? []) {
      if (!isObj(r) || !register.sources[r.source] || !isStr(r.type) || r.id == null || typeof r.retired !== 'boolean') {
        fail(`${where}: ids entries need {source, type, id, retired}`);
      }
      const ref = `${r.source}/${r.type}/${r.id}`;
      if (objectRefs.has(ref)) fail(`${where}: source object ${ref} is mapped twice`);
      objectRefs.add(ref);
    }
    if (!isObj(p.values)) fail(`${where}: values must be an object`);
    for (const k of Object.keys(p.values)) {
      if (!PUBLIC_PLACE_FIELDS.includes(k)) fail(`${where}: values.${k} is not a public field`);
    }
    if (!isObj(p.evidence ?? {})) fail(`${where}: evidence must be an object`);
    for (const [f, keys] of Object.entries(p.evidence ?? {})) {
      if (!EVIDENCE_FIELDS.includes(f)) fail(`${where}: evidence.${f} is not a field`);
      if (!Array.isArray(keys) || !keys.length) fail(`${where}: evidence.${f} must be a non-empty array`);
      for (const k of keys) if (!Object.hasOwn(evidence, k)) fail(`${where}: evidence.${f} references unknown evidence "${k}"`);
    }
    for (const r of p.rejected ?? []) {
      if (!isObj(r) || !PUBLIC_PLACE_FIELDS.includes(r.field) || !isStr(r.reason)) fail(`${where}: rejected entries need {field, reason}`);
    }
  }
  const known = new Set(seen);
  const withdrawn = json.withdrawn ?? [];
  if (!Array.isArray(withdrawn)) fail('catalogue: withdrawn must be an array');
  for (const w of withdrawn) {
    const m = isObj(w) && typeof w.id === 'string' ? idRe.exec(w.id) : null;
    if (!m) fail(`withdrawn: id must match ${prefix}-(pi|jd)-<n>`);
    if (Number(m[2]) > idSeq[m[1]]) fail(`withdrawn ${w.id}: id exceeds idSeq.${m[1]}`);
    if (!isDate(w.at) || !isStr(w.reason)) fail(`withdrawn ${w.id}: needs at (YYYY-MM-DD) and reason`);
    known.add(w.id);
  }
  const aliases = json.aliases ?? {};
  if (!isObj(aliases)) fail('catalogue: aliases must be an object');
  for (const [from, to] of Object.entries(aliases)) {
    if (!known.has(from)) fail(`alias ${from}: not a catalogue ID`);
    if (typeof to !== 'string' || !to) fail(`alias ${from}: target required`);
    if (from === to) fail(`self alias ${from}`);
    if (Object.hasOwn(aliases, to)) fail(`alias ${from} -> ${to} is itself an alias (chain or cycle)`);
  }
  const mappings = json.mappings ?? [];
  if (!Array.isArray(mappings)) fail('catalogue: mappings must be an array');
  for (const m of mappings) {
    if (!isObj(m) || !known.has(m.app) || !isStr(m.feed) || !['same', 'distinct'].includes(m.relation) || !isDate(m.decided)) {
      fail(`mapping ${m?.app}: needs a catalogue app ID, feed ID, relation same|distinct and decided date`);
    }
  }
  if (json.boundary != null) {
    if (!isObj(json.boundary) || !Object.hasOwn(evidence, json.boundary.ev)) fail('catalogue: boundary.ev must reference evidence');
  }
  if (json.source != null && !register.sources[json.source]) fail(`catalogue: source "${json.source}" is not in the register`);
  const source = json.source ?? Object.values(evidence)[0]?.source ?? `${prefix}Catalogue`;
  return {
    schema: 1,
    municipality: json.municipality,
    idPrefix: prefix,
    source,
    idSeq: clone(idSeq),
    bbox: clone(b),
    boundary: json.boundary == null ? null : clone(json.boundary),
    evidence: clone(evidence),
    places: clone(places),
    mappings: clone(mappings),
    withdrawn: clone(withdrawn),
    aliases: clone(aliases),
  };
}

// ---------------------------------------------------------------------------------------------
// Public rows

const SETTINGS = ['outdoor', 'indoor', 'unknown'];

function fieldValid(field, v) {
  switch (field) {
    case 'name': return isStr(v);
    case 'address': case 'note': return v === null || isStr(v);
    case 'setting': return SETTINGS.includes(v);
    case 'ages': return Array.isArray(v) && v.every((a) => Object.hasOwn(BANDS, a));
    case 'ageNote': return isObj(v);
    case 'equipment': return Array.isArray(v) && v.every(isStr);
    case 'website': return v === null || (typeof v === 'string' && /^https?:\/\//.test(v));
    case 'updated': return v === null || isDate(v);
    default: return false;
  }
}

const inBox = (lat, lon, b) => lon >= b.minLon && lon <= b.maxLon && lat >= b.minLat && lat <= b.maxLat;

// Evaluates the evidence for one value group. Returns the eligible evidence keys or the reason none is.
function evidenceFor(place, evField, cat, register) {
  const keys = place.evidence?.[evField] ?? [];
  if (!keys.length) return { keys: [], reason: null };
  const ok = [];
  let reason = null;
  for (const k of keys) {
    const gate = sourceGate(register, cat.evidence[k].source);
    if (gate) { reason ??= gate; continue; }
    ok.push(k);
  }
  return { keys: ok, reason };
}

function mismatch(place, cat, register) {
  for (const keys of Object.values(place.evidence ?? {})) {
    for (const k of keys) {
      const e = cat.evidence[k];
      const s = register.sources[e.source];
      if (sourceGate(register, e.source)) continue; // gated sources are handled per field
      if (e.licence !== s.licence.id || e.credit !== s.credit) return true;
    }
  }
  return false;
}

export function catalogueRows(cat, register, { now } = {}) {
  void now; // reserved: review dates are Europe/Lisbon calendar dates and are not compared with the clock
  const withheld = {};
  const rows = [];
  const withdrawn = new Map((cat.withdrawn ?? []).map((w) => [w.id, w.reason]));
  for (const [id, reason] of withdrawn) withheld[id] = reason.startsWith('duplicate-of:') ? reason : 'withdrawn';
  for (const p of cat.places) {
    if (withdrawn.has(p.id) || p.status !== 'active') { withheld[p.id] ??= 'withdrawn'; continue; }
    const result = buildRow(p, cat, register);
    if (result.reason) withheld[p.id] = result.reason;
    else rows.push(result.row);
  }
  return { source: cat.source, records: cat.places.length, rows, withheld, review: [] };
}

function buildRow(p, cat, register) {
  if (mismatch(p, cat, register)) return { reason: 'evidence-mismatch' };
  const rejected = new Set((p.rejected ?? []).map((r) => r.field));
  const used = new Set();
  const take = (field, evField = field) => {
    if (rejected.has(field) || !Object.hasOwn(p.values, field)) return { has: false };
    const v = p.values[field];
    const ev = evidenceFor(p, evField, cat, register);
    if (!ev.keys.length) return { has: false, reason: ev.reason, value: v, hadEvidence: ev.reason !== null };
    ev.keys.forEach((k) => used.add(k));
    return { has: true, value: v };
  };
  const name = take('name');
  if (!name.has) return { reason: name.reason ?? 'no-reusable-name' };
  if (!fieldValid('name', name.value)) return { reason: 'no-reusable-name' };
  const lat = take('lat', 'location');
  const lon = take('lon', 'location');
  if (!lat.has || !lon.has) return { reason: lat.reason ?? lon.reason ?? 'no-reusable-coordinates' };
  if (![lat.value, lon.value].every((n) => typeof n === 'number' && Number.isFinite(n))
    || Math.abs(lat.value) > 90 || Math.abs(lon.value) > 180) return { reason: 'invalid' };
  if (!inBox(lat.value, lon.value, cat.bbox)) return { reason: 'outside-municipality' };
  const optional = {};
  for (const f of ['address', 'setting', 'ages', 'ageNote', 'equipment', 'website', 'note', 'updated']) {
    const t = take(f);
    if (!t.has) continue;
    if (!fieldValid(f, t.value)) return { reason: 'invalid' };
    optional[f] = t.value;
  }
  if (Object.hasOwn(optional, 'website') && optional.website === null) delete optional.website;
  const evs = [...used].map((k) => cat.evidence[k]);
  const first = cat.evidence[p.evidence.name.find((k) => used.has(k))];
  const row = {
    id: p.id,
    name: name.value.trim(),
    address: optional.address ?? null,
    municipality: cat.municipality,
    kind: p.kind,
    setting: optional.setting ?? 'unknown',
    ages: optional.ages ?? [],
  };
  if (optional.ageNote) row.ageNote = optional.ageNote;
  if (optional.equipment) row.equipment = optional.equipment;
  if (optional.note) row.note = optional.note;
  if (optional.website) row.website = optional.website;
  if (optional.updated) row.updated = optional.updated;
  Object.assign(row, {
    lat: round5(lat.value), lon: round5(lon.value),
    source: cat.source,
    credit: sorted(evs.map((e) => e.credit)).join('; '),
    sourcePage: first.url,
    licences: sorted(evs.map((e) => e.licence)),
    catalogue: 1,
  });
  return { row };
}

// ---------------------------------------------------------------------------------------------
// Merges with feeds

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function metres(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Explicit decisions only. A `same` pair keeps the feed row (its ID is in favourites) and withdraws the catalogue
// row, so no catalogue value is copied into a feed row and licence classes never merge.
// Unmapped near-duplicates (50 m or same normalised name) are only flagged for review.
export function applyMappings(catalogueRowsIn, feedRows, mappings = []) {
  const feedById = new Map(feedRows.map((r) => [r.id, r]));
  const decided = new Map(mappings.map((m) => [m.app, m]));
  const withheld = {};
  const review = [];
  const kept = [];
  for (const row of catalogueRowsIn) {
    const m = decided.get(row.id);
    const feed = m && feedById.get(m.feed);
    if (m?.relation === 'same' && feed) {
      withheld[row.id] = `duplicate-of:${feed.id}`;
      if (norm(row.name) !== norm(feed.name)) review.push({ id: row.id, field: 'name', with: feed.id });
      if (metres(row, feed) > 50) review.push({ id: row.id, field: 'location', with: feed.id });
      continue;
    }
    kept.push(row);
    if (m) continue; // decided as distinct, or the feed row is absent
    for (const f of feedRows) {
      if (f.kind === row.kind && (metres(row, f) <= 50 || norm(f.name) === norm(row.name))) {
        review.push({ id: row.id, field: 'duplicate-candidate', with: f.id });
      }
    }
  }
  review.sort((a, b) => `${a.id}|${a.field}|${a.with}`.localeCompare(`${b.id}|${b.field}|${b.with}`));
  return { rows: [...feedRows, ...kept], review, withheld };
}

// Escape hatch from design section 6: split OSM-licensed rows from the rest.
export function partitionByLicence(rows) {
  const odbl = rows.filter((r) => r.licences?.includes('ODbL-1.0'));
  return { odbl, other: rows.filter((r) => !odbl.includes(r)) };
}

// ---------------------------------------------------------------------------------------------
// Safety checks on final output

function* strings(v) {
  if (typeof v === 'string') yield v;
  else if (Array.isArray(v)) for (const x of v) yield* strings(x);
  else if (isObj(v)) for (const x of Object.values(v)) yield* strings(x);
}

export function assertPublicSafe(rows, register) {
  const eligibleLicences = new Set(Object.keys(register.sources)
    .filter((k) => !sourceGate(register, k)).map((k) => register.sources[k].licence.id));
  const hosts = restrictedHosts(register).map((h) => h.toLowerCase());
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (!PUBLIC_ROW_KEYS.includes(k)) throw new PublicSafetyError(`${r.id}: key "${k}" is not public`);
    }
    for (const l of r.licences ?? []) {
      if (!eligibleLicences.has(l)) throw new PublicSafetyError(`${r.id}: licence ${l} is not from an active, redistributable source`);
    }
    if (r.catalogue) {
      if (!r.licences?.length) throw new PublicSafetyError(`${r.id}: catalogue row without licences`);
      if (!register.sources[r.source] || sourceGate(register, r.source)) throw new PublicSafetyError(`${r.id}: source ${r.source} is not eligible`);
    }
    for (const s of strings(r)) {
      const low = s.toLowerCase();
      const hit = hosts.find((h) => low.includes(h));
      if (hit) throw new PublicSafetyError(`${r.id}: text contains restricted host ${hit}`);
    }
  }
}

export function assertUniqueIds(rows) {
  const seen = new Set();
  const dup = new Set();
  for (const r of rows) (seen.has(r.id) ? dup : seen).add(r.id);
  if (dup.size) throw new Error(`duplicate place ID across sources: ${[...dup].join(', ')}`);
}

// ---------------------------------------------------------------------------------------------
// Tables (shape of the future D1 schema; no provisioning in plan 009)

export function toTables(cat, register) {
  const t = {
    catalogue_meta: [{
      schema: cat.schema, municipality: cat.municipality, idPrefix: cat.idPrefix, source: cat.source,
      idSeq: clone(cat.idSeq), bbox: clone(cat.bbox), boundary: cat.boundary == null ? null : clone(cat.boundary),
    }],
    places: [], place_values: [], field_evidence: [], place_ids: [], place_rejected: [],
    evidence: [], aliases: [], withdrawals: [], mappings: [],
  };
  if (register) {
    t.sources = Object.entries(register.sources).map(([key, s]) => ({
      key, publisher: s.publisher, licence_id: s.licence.id, class: s.licence.class, credit: s.credit ?? null,
      redistribution: s.redistribution, commercial: s.commercial, status: s.status, rebaseline: s.rebaseline ?? null,
    }));
  }
  for (const p of cat.places) {
    t.places.push({ id: p.id, municipality: cat.municipality, kind: p.kind, status: p.status, reviewed: p.reviewed });
    for (const [field, value] of Object.entries(p.values)) {
      t.place_values.push({ place_id: p.id, field, value_json: JSON.stringify(value) });
    }
    for (const [field, keys] of Object.entries(p.evidence ?? {})) {
      for (const k of keys) t.field_evidence.push({ place_id: p.id, field, evidence_key: k });
    }
    for (const r of p.ids ?? []) {
      t.place_ids.push({ place_id: p.id, source_key: r.source, type: r.type, id: r.id, retired: r.retired });
    }
    for (const r of p.rejected ?? []) t.place_rejected.push({ place_id: p.id, field: r.field, reason: r.reason });
  }
  for (const [key, e] of Object.entries(cat.evidence)) {
    t.evidence.push({
      key, source_key: e.source, url: e.url, original_type: e.originalId?.type ?? null, original_id: e.originalId?.id ?? null,
      licence: e.licence, credit: e.credit, changes: e.changes ?? null, provider_updated: e.providerUpdated ?? null,
      snapshot: e.snapshot ?? null, reviewed: e.reviewed ?? null,
    });
  }
  for (const [from, to] of Object.entries(cat.aliases)) t.aliases.push({ from_id: from, to_id: to });
  for (const w of cat.withdrawn) t.withdrawals.push({ id: w.id, at: w.at, reason: w.reason });
  for (const m of cat.mappings) t.mappings.push({ app: m.app, feed: m.feed, relation: m.relation, decided: m.decided });
  return t;
}

export function fromTables(t) {
  const meta = clone(t.catalogue_meta[0]);
  const evidence = {};
  for (const e of t.evidence) {
    const rec = { source: e.source_key, url: e.url };
    if (e.original_type != null) rec.originalId = { type: e.original_type, id: e.original_id };
    rec.licence = e.licence;
    rec.credit = e.credit;
    for (const [k, col] of [['changes', 'changes'], ['providerUpdated', 'provider_updated'], ['snapshot', 'snapshot'], ['reviewed', 'reviewed']]) {
      if (e[col] != null) rec[k] = e[col];
    }
    evidence[e.key] = rec;
  }
  const places = t.places.map((p) => {
    const values = {};
    for (const v of t.place_values.filter((x) => x.place_id === p.id)) values[v.field] = JSON.parse(v.value_json);
    const ev = {};
    for (const x of t.field_evidence.filter((y) => y.place_id === p.id)) (ev[x.field] ??= []).push(x.evidence_key);
    return {
      id: p.id, status: p.status, kind: p.kind,
      ids: t.place_ids.filter((x) => x.place_id === p.id).map((x) => ({ source: x.source_key, type: x.type, id: x.id, retired: x.retired })),
      values, evidence: ev,
      rejected: t.place_rejected.filter((x) => x.place_id === p.id).map((x) => ({ field: x.field, reason: x.reason })),
      reviewed: p.reviewed,
    };
  });
  return {
    schema: meta.schema, municipality: meta.municipality, idPrefix: meta.idPrefix, source: meta.source,
    idSeq: meta.idSeq, bbox: meta.bbox, boundary: meta.boundary, evidence, places,
    mappings: t.mappings.map((m) => ({ app: m.app, feed: m.feed, relation: m.relation, decided: m.decided })),
    withdrawn: t.withdrawals.map((w) => ({ id: w.id, at: w.at, reason: w.reason })),
    aliases: Object.fromEntries(t.aliases.map((a) => [a.from_id, a.to_id])),
  };
}
