// Events that may be shown beside ads (plan 018): sources that forbid commercial use are left out.
import { readFile, writeFile } from 'node:fs/promises';
import { sha256 } from '../recovery.mjs';

export function adSafeEvents(events, register) {
  const barred = new Set(register.filter((s) => s.commercialUse === 'no').map((s) => s.key));
  return events.filter((e) => !barred.has(e.source));
}

// Rewrites the built data/events.json (`dir` is a file URL of dist/) and its line in data/release.json,
// so that `npm run verify-dist` still matches.
export async function adSafeDist(dir, register) {
  const file = new URL('data/events.json', dir), manifest = new URL('data/release.json', dir);
  const events = adSafeEvents(JSON.parse(await readFile(file, 'utf8')), register);
  const bytes = Buffer.from(JSON.stringify(events));
  const release = JSON.parse(await readFile(manifest, 'utf8'));
  const line = release.files['events.json'];
  release.files['events.json'] = { ...line, sha256: sha256(bytes), bytes: bytes.length, ...(line.count != null && { count: events.length }) };
  await writeFile(file, bytes);
  await writeFile(manifest, JSON.stringify(release, null, 2));
}
