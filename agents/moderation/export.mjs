// Minimal export: placeId, Lisbon date, approved text. Output format matches data/comments.json.
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { exportBlocker } from './review.mjs';

const LISBON_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });
/** UTC instant → Lisbon calendar date (YYYY-MM-DD). Correct across both DST changes. */
export function lisbonDate(utcIso) {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) throw new Error('invalid timestamp');
  return LISBON_DATE.format(d);
}

/**
 * @param approved review records (see review.mjs) with approvedAtUtc in `decidedAtUtc`
 * @param placeIds Set of IDs in public/data/places.json
 * @param removals RemovalRegistry (suspended places are skipped, never partially)
 */
export function buildExport({ approved, placeIds, removals, existing = {} }) {
  const comments = {}, rejected = [], suspended = new Set();
  const sus = removals?.suspendedPlaces?.() ?? new Set();
  const gone = new Set(removals?.toWithdraw?.() ?? []);   // removal resolved as "removed": the place's earlier comments are withdrawn
  for (const rec of approved) {
    const cut = gone.has(rec.placeId) ? removals.withdrawnAt(rec.placeId) : null;
    if (rec.withdrawn || (cut !== null && String(rec.decidedAtUtc) <= cut)) { rejected.push({ taskId: rec.taskId, reason: 'withdrawn' }); continue; }
    const why = exportBlocker(rec);
    if (why) { rejected.push({ taskId: rec.taskId, reason: why }); continue; }
    if (!placeIds.has(rec.placeId)) { rejected.push({ taskId: rec.taskId, reason: 'unknown_place' }); continue; }
    if (sus.has(rec.placeId)) { suspended.add(rec.placeId); rejected.push({ taskId: rec.taskId, reason: 'removal_pending' }); continue; }
    pushUnique((comments[rec.placeId] ??= []), { date: lisbonDate(rec.decidedAtUtc), text: rec.finalText });
  }
  // Places with an open removal also lose already-published comments from the proposed file.
  const merged = {};
  for (const [id, list] of Object.entries(existing)) {
    if (sus.has(id) || !placeIds.has(id) || gone.has(id)) continue;
    const kept = []; for (const e of list) pushUnique(kept, { ...e });
    merged[id] = kept;
  }
  for (const id of sus) if (existing[id]?.length) suspended.add(id);
  for (const [id, list] of Object.entries(comments)) { const into = (merged[id] ??= []); for (const e of list) pushUnique(into, e); }
  for (const list of Object.values(merged)) list.sort((a, b) => b.date.localeCompare(a.date) || a.text.localeCompare(b.text));
  for (const id of Object.keys(merged)) if (!merged[id].length) delete merged[id];
  return { comments: merged, added: comments, rejected, suspended: [...suspended].sort(), withdrawn: [...gone].sort(), diff: diffComments(existing, merged) };
}

const sameEntry = (x, y) => x.date === y.date && x.text === y.text;
function pushUnique(list, entry) { if (!list.some(e => sameEntry(e, entry))) list.push(entry); }

/** Count-aware: an entry present twice before and once after is one removal. */
export function diffComments(before, after) {
  const count = obj => { const m = new Map(); for (const [id, l] of Object.entries(obj)) for (const e of l) { const k = `${id}|${e.date}|${e.text}`; m.set(k, (m.get(k) ?? 0) + 1); } return m; };
  const b = count(before), a = count(after);
  const delta = (x, y) => [...x].flatMap(([k, n]) => Array(Math.max(0, n - (y.get(k) ?? 0))).fill(k));
  return { added: delta(a, b), removed: delta(b, a) };
}

/** Writes a proposal for the owner to diff. Never writes into data/ itself. */
export function writeExportFile(path, comments) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(comments, null, 2) + '\n');
  renameSync(tmp, path);
}
