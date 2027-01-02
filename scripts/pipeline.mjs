import { thumbnail } from '../src/thumbnails.mjs';
// Import pipeline without I/O: decides per source whether to advance or fall back, and builds the four files.
// Plan 009 design sections 3-5. import.mjs does the fetching, reading and writing around it.
import { auditPlaces, selectEvents } from './audit.mjs';
import {
  CatalogueError, applyMappings, assertPublicSafe, assertUniqueIds, catalogueRows, emptyRegister, lisbonDate, loadCatalogue, loadRegister,
  partitionByLicence, sourceGate,
} from './catalogue.mjs';
import { buildRelease, decideSource, nextSourceState } from './recovery.mjs';
import { sourceOf } from './events/index.mjs';

const toIso = (now) => {
  const v = typeof now === 'function' ? now() : now ?? new Date();
  return (v instanceof Date ? v : new Date(v)).toISOString();
};

const dropMessage = (state, dec, candidates, eligible) => {
  const last = state.lastGood;
  return dec.reason === 'candidate-drop' ? `record count fell ${last.candidates} -> ${candidates}`
    : dec.reason === 'eligible-drop' ? `record count fell ${last.eligible} -> ${eligible}` : dec.reason;
};

// Prior rows may only come back if the register still allows their source and licences.
function rowEligible(row, reg) {
  if (!row.catalogue && !row.licences) return true;
  if (!reg.sources[row.source] || sourceGate(reg, row.source)) return false;
  const ok = new Set(Object.entries(reg.sources).filter(([k]) => !sourceGate(reg, k)).map(([, s]) => s.licence.id));
  return (row.licences ?? []).every((l) => ok.has(l));
}

// Prior rows came from a verified release, so their own prefix/municipality pairs are the trusted baseline
// when the catalogue that produced them cannot be loaded.
const prefixesOf = (rows) => Object.fromEntries(rows.filter((r) => r.catalogue === 1).map((r) => [String(r.id).split('-')[0], r.municipality]));

// Defence in depth: a feed row with a missing, non-finite or out-of-range coordinate is never published.
const goodCoord = (n, max) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
function auditFeed(rows) {
  const ok = [];
  const bad = {};
  for (const r of rows) {
    if (goodCoord(r.lat, 90) && goodCoord(r.lon, 180)) ok.push(r);
    else bad[r.id] = 'invalid';
  }
  const out = auditPlaces(ok);
  return { places: out.places, withheld: { ...out.withheld, ...bad } };
}

// A feed added in this release has no rows in the live one. If it cannot be fetched either, start it from the
// committed rows instead of publishing nothing. Feeds the live release already has are left alone.
export function seedNewFeeds(previous, committed, keys) {
  const live = new Set(previous.places.map((p) => p.source));
  const added = committed.places.filter((p) => keys.includes(p.source) && !live.has(p.source));
  return added.length ? { ...previous, places: [...previous.places, ...added] } : previous;
}

// A feed that Actions cannot reach is repaired by a local import: these are its committed rows when they were loaded
// more recently than the previous ones. No date means oldest. They pass the same checks, and never when they would
// empty the source or leave less than half of the previous rows.
function newerCommitted(committed, key, prior, keptRows, reg) {
  const lastGood = committed?.coverage?.sources?.[key]?.lastGood;
  if (!lastGood?.at || lastGood.at <= (prior?.lastGood?.at ?? '')) return null;
  const audit = auditFeed(committed.places.filter((p) => p.source === key && rowEligible(p, reg)));
  if (!audit.places.length || audit.places.length < keptRows * 0.5) return null;
  return { ...audit, lastGood };
}

export async function runPipeline({ previous, committed = null, adapters, catalogues = [], register, run, now, catalogueFiles = {}, registerBytes = null }) {
  const nowIso = toIso(now);
  const prev = { kind: 'committed', places: [], events: [], coverage: null, release: null, ...previous };
  const reg = loadRegister(register ?? emptyRegister(), { today: lisbonDate(nowIso) });
  // Catalogue files without a register are a broken checkout, not a takedown: fail instead of withdrawing every row.
  if ((catalogues.length || Object.keys(catalogueFiles).length) && !Object.keys(reg.sources).length) {
    throw new CatalogueError('data/catalogue/sources.json is missing or empty while catalogue files exist');
  }
  const report = {
    generatedAt: nowIso, sources: {},
    previous: { kind: prev.kind, runId: prev.release?.runId ?? null, ...(prev.note && { note: prev.note }) },
  };
  const states = {};
  let places = [];

  const priorFor = (key, derive) => {
    const rs = prev.release?.sources?.[key];
    if (rs) return { lastGood: rs.lastGood ?? null, consecutiveFailures: rs.consecutiveFailures ?? 0, lastFailure: rs.lastFailure ?? null };
    return derive();
  };
  const finish = (key, dec, entry, review = []) => {
    states[key] = dec.state;
    report.sources[key] = {
      ...entry,
      status: dec.state.status,
      fallbackReason: dec.reason,
      lastGood: dec.state.lastGood,
      consecutiveFailures: dec.state.consecutiveFailures,
      lastFailure: dec.state.lastFailure,
      review,
    };
  };

  // 1. Feed sources. Each is decided independently, so one failure never blocks another.
  for (const [key, load] of Object.entries(adapters.sources ?? {})) {
    const priorCov = prev.coverage?.sources?.[key];
    const prevRows = prev.places.filter((p) => p.source === key);
    // Apply current publication rules even to a fallback from an older release.
    const fallback = auditFeed(prevRows);
    const prior = priorFor(key, () => (!priorCov && !prevRows.length ? null : {
      lastGood: {
        candidates: priorCov?.candidates ?? prevRows.length, eligible: fallback.places.length,
        at: prev.coverage?.generatedAt ?? null, runId: null,
      },
      consecutiveFailures: priorCov?.consecutiveFailures ?? 0,
      lastFailure: priorCov?.lastFailure ?? null,
    }));
    let dec;
    let entry;
    try {
      const loaded = await load();
      const result = auditFeed(loaded.rows);
      dec = decideSource({
        prior, candidates: loaded.rows.length, eligible: result.places.length,
        rebaseline: reg.sources[key]?.rebaseline, now: nowIso, run,
      });
      if (dec.action === 'advance') {
        places.push(...result.places);
        entry = {
          ok: true, records: loaded.records, candidates: loaded.rows.length,
          kept: result.places.length, license: loaded.license, withheld: result.withheld,
        };
      } else {
        throw Object.assign(new Error(dropMessage(prior, dec, loaded.rows.length, result.places.length)), { decided: true });
      }
    } catch (e) {
      if (!e.decided) dec = decideSource({ prior, fetchError: e, now: nowIso, run });
      const newer = newerCommitted(committed, key, prior, fallback.places.length, reg);
      // The release records when these rows were loaded, so the next run compares the right date.
      if (newer) dec = { ...dec, state: { ...dec.state, lastGood: newer.lastGood } };
      const kept = newer ?? fallback;
      places.push(...kept.places);
      entry = {
        ok: false, error: e.message, keptPrevious: kept.places.length,
        candidates: dec.state.lastGood?.candidates ?? prevRows.length,
        withheld: { ...priorCov?.withheld, ...kept.withheld },
        ...(newer && { keptFrom: 'committed' }),
      };
    }
    finish(key, dec, entry);
  }

  // 2. Catalogue sources (reviewed inputs overlaid on the feeds).
  const feedRows = places.slice();
  const handled = new Set();
  const aliasChecks = []; // { key, aliases }: targets are verified once all rows are known
  for (const raw of catalogues) {
    let cat = null;
    let invalid = null;
    try { cat = loadCatalogue(raw, reg); } catch (e) { invalid = e; }
    const key = cat?.source ?? raw?.source ?? `${raw?.idPrefix ?? 'unknown'}Catalogue`;
    handled.add(key);
    const priorCov = prev.coverage?.sources?.[key];
    const prevRows = prev.places.filter((p) => p.source === key);
    const prior = priorFor(key, () => (!priorCov && !prevRows.length ? null : {
      lastGood: {
        candidates: priorCov?.candidates ?? prevRows.length, eligible: priorCov?.kept ?? priorCov?.keptPrevious ?? prevRows.length,
        at: prev.coverage?.generatedAt ?? null, runId: null,
      },
      consecutiveFailures: priorCov?.consecutiveFailures ?? 0,
      lastFailure: priorCov?.lastFailure ?? null,
    }));
    let dec;
    let entry;
    let review = [];
    let withheld = {};
    let current = [];
    let candidates = 0;
    if (cat) {
      const loaded = catalogueRows(cat, reg, { now: nowIso });
      const audit = auditPlaces(loaded.rows, {
        reviewed: new Set(loaded.rows.map((r) => r.id)), municipalities: { [cat.idPrefix]: cat.municipality },
      });
      const merged = applyMappings(audit.places, feedRows, cat.mappings);
      current = merged.rows.slice(feedRows.length);
      review = merged.review;
      withheld = { ...loaded.withheld, ...audit.withheld, ...merged.withheld };
      candidates = loaded.rows.length;
      dec = decideSource({ prior, candidates, eligible: current.length, rebaseline: reg.sources[key]?.rebaseline, now: nowIso, run });
      if (dec.action === 'advance') {
        places.push(...current);
        aliasChecks.push({ key, aliases: cat.aliases });
        const licence = reg.sources[key]?.licence?.id ?? null;
        entry = { ok: true, records: cat.places.length, candidates, kept: current.length, license: licence, withheld, catalogue: 1 };
      } else {
        invalid = Object.assign(new Error(dropMessage(prior, dec, candidates, current.length)), { decided: true });
      }
    } else {
      dec = decideSource({ prior, fetchError: Object.assign(invalid, { code: 'catalogue-invalid' }), now: nowIso, run });
    }
    if (invalid) {
      // Never resurrect: current withdrawals, withheld IDs, alias duplicates and register changes still apply.
      const blocked = new Set([...Object.keys(withheld), ...Object.keys(cat?.aliases ?? {})]);
      const rows = prevRows.filter((r) => !blocked.has(r.id) && rowEligible(r, reg));
      const fb = auditPlaces(rows, {
        reviewed: new Set(rows.filter((r) => r.catalogue === 1).map((r) => r.id)),
        municipalities: cat ? { [cat.idPrefix]: cat.municipality } : prefixesOf(rows),
      });
      places.push(...fb.places);
      entry = {
        ok: false, error: invalid.message, keptPrevious: fb.places.length,
        candidates: prior?.lastGood?.candidates ?? prevRows.length,
        withheld: { ...priorCov?.withheld, ...withheld, ...fb.withheld }, catalogue: 1,
      };
      if (cat) aliasChecks.push({ key, aliases: cat.aliases });
    }
    finish(key, dec, entry, review);
  }
  // A catalogue that disappeared must not silently drop its published rows.
  for (const key of new Set(prev.places.filter((r) => r.catalogue === 1 && !handled.has(r.source)).map((r) => r.source))) {
    const priorCov = prev.coverage?.sources?.[key];
    const prevRows = prev.places.filter((p) => p.source === key);
    const prior = priorFor(key, () => ({
      lastGood: { candidates: priorCov?.candidates ?? prevRows.length, eligible: prevRows.length, at: prev.coverage?.generatedAt ?? null, runId: null },
      consecutiveFailures: priorCov?.consecutiveFailures ?? 0, lastFailure: priorCov?.lastFailure ?? null,
    }));
    const rows = prevRows.filter((r) => rowEligible(r, reg));
    const fb = auditPlaces(rows, { reviewed: new Set(rows.map((r) => r.id)), municipalities: prefixesOf(rows) });
    places.push(...fb.places);
    finish(key, decideSource({ prior, fetchError: Object.assign(new Error('catalogue file missing'), { code: 'catalogue-invalid' }), now: nowIso, run }), {
      ok: false, error: 'catalogue file missing', keptPrevious: fb.places.length,
      candidates: prior.lastGood.candidates, withheld: { ...priorCov?.withheld, ...fb.withheld }, catalogue: 1,
    });
  }

  assertUniqueIds(places);
  // An alias whose target is not published is reported, not fatal: a takedown must still deploy.
  const published = new Set(places.map((p) => p.id));
  for (const { key, aliases } of aliasChecks) {
    for (const [from, to] of Object.entries(aliases)) {
      if (!published.has(to)) report.sources[key].review.push({ id: from, field: 'alias-target-unpublished', with: to });
    }
  }
  places = places.map(place => ({ ...place, thumb: thumbnail(place) }));
  assertPublicSafe(places, reg);

  // 3. Events: each source already fell back on its own (events/index.mjs). This checks the whole list.
  let loadedEvents = null;
  let eventsError;
  try { loadedEvents = await adapters.events({ previous: prev }); } catch (e) { eventsError = e.message; }
  const today = lisbonDate(nowIso);
  // Only events still to come, from sources still switched on, count as the baseline or may be kept.
  const enabled = loadedEvents?.enabled && new Set(loadedEvents.enabled);
  const upcoming = prev.events.filter((e) => (e.dates?.length ? e.dates : [e.start]).some((d) => d >= today)
    && (!enabled || enabled.has(sourceOf(e))));
  const selected = loadedEvents ? selectEvents(loadedEvents.events, upcoming) : { ok: false, events: upcoming };
  const { ok, events: finalEvents } = selected;
  const unique = new Set((loadedEvents?.events ?? []).map((e) => e.id)).size;
  const priorEv = priorFor('events', () => null) ?? (prev.events.length ? { lastGood: null, consecutiveFailures: 0, lastFailure: null } : null);
  const evAction = ok ? 'advance' : 'fallback';
  const evReason = ok ? null : loadedEvents ? 'eligible-drop' : 'fetch-failed';
  finish('events', {
    action: evAction, reason: evReason,
    state: nextSourceState({ prior: priorEv, action: evAction, reason: evReason, candidates: unique, eligible: finalEvents.length, now: nowIso, run }),
  }, {
    ok, familyEvents: finalEvents.length, horizonDays: loadedEvents?.horizonDays,
    ...(eventsError && { error: eventsError }), keptPrevious: ok ? undefined : finalEvents.length,
    bySource: loadedEvents?.bySource ?? prev.coverage?.sources?.events?.bySource,
  });

  // 4. Files and release manifest, from the exact bytes that will be written.
  const placesText = JSON.stringify(places);
  const eventsText = JSON.stringify(finalEvents);
  const coverageText = JSON.stringify(report, null, 2);
  // ODbL 4.4/4.6 (design section 6): the OSM-derived rows on their own. Listed in the manifest, so its checksum is covered.
  const odbl = partitionByLicence(places).odbl;
  // One snapshot date per source that has rows here: each OSM extract is taken on its own day.
  const snapshots = Object.fromEntries([...new Set(odbl.map((r) => r.source))].sort()
    .map((key) => [key, reg.sources[key]?.snapshot?.date ?? null]));
  const odblText = JSON.stringify({
    licence: 'ODbL-1.0',
    licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    attribution: '© OpenStreetMap contributors',
    attributionUrl: 'https://www.openstreetmap.org/copyright',
    snapshots,
    method: 'Reviewed catalogue data/catalogue/*.json, review logs in workstreams/amadora/osm/ and workstreams/osm-source/, loader scripts/catalogue.mjs. See LICENCE.md next to this file.',
    rows: odbl,
  });
  const release = buildRelease({
    run: { ...run, generatedAt: nowIso },
    files: {
      'places.json': { bytes: placesText, count: places.length },
      'events.json': { bytes: eventsText, count: finalEvents.length },
      'coverage.json': { bytes: coverageText },
      'odbl-extract.json': { bytes: odblText, count: odbl.length },
    },
    catalogue: { ...(registerBytes != null && { 'sources.json': registerBytes }), ...catalogueFiles },
    sources: states,
    previous: { runId: prev.release?.runId ?? null, kind: prev.kind },
  });
  return {
    places, events: finalEvents, coverage: report, release,
    // Write order: data files first, the manifest last.
    files: { 'places.json': placesText, 'events.json': eventsText, 'coverage.json': coverageText, 'odbl-extract.json': odblText, 'release.json': `${JSON.stringify(release, null, 2)}\n` },
  };
}
