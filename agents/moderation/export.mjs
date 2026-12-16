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
  for (const rec of approved) {
    const why = exportBlocker(rec);
    if (why) { rejected.push({ taskId: rec.taskId, reason: why }); continue; }
    if (!placeIds.has(rec.placeId)) { rejected.push({ taskId: rec.taskId, reason: 'unknown_place' }); continue; }
    if (sus.has(rec.placeId)) { suspended.add(rec.placeId); rejected.push({ taskId: rec.taskId, reason: 'removal_pending' }); continue; }
    (comments[rec.placeId] ??= []).push({ date: lisbonDate(rec.decidedAtUtc), text: rec.finalText });
  }
  // Places with an open removal also lose already-published comments from the proposed file.
  const merged = {};
  for (const [id, list] of Object.entries(existing)) if (!sus.has(id) && placeIds.has(id)) merged[id] = list.map(e => ({ ...e }));
  for (const id of sus) if (existing[id]?.length) suspended.add(id);
  for (const [id, list] of Object.entries(comments)) (merged[id] ??= []).push(...list);
  for (const list of Object.values(merged)) list.sort((a, b) => b.date.localeCompare(a.date) || a.text.localeCompare(b.text));
  return { comments: merged, added: comments, rejected, suspended: [...suspended].sort(), diff: diffComments(existing, merged) };
}

export function diffComments(before, after) {
  const key = (id, e) => `${id}|${e.date}|${e.text}`;
  const b = new Set(Object.entries(before).flatMap(([id, l]) => l.map(e => key(id, e))));
  const a = new Set(Object.entries(after).flatMap(([id, l]) => l.map(e => key(id, e))));
  return { added: [...a].filter(k => !b.has(k)), removed: [...b].filter(k => !a.has(k)) };
}

/** Writes a proposal for the owner to diff. Never writes into data/ itself. */
export function writeExportFile(path, comments) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(comments, null, 2) + '\n');
  renameSync(tmp, path);
}
