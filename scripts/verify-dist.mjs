// Re-hashes dist/data/*.json against dist/data/release.json after the build, before the Pages upload.
// Usage: node scripts/verify-dist.mjs [distDir]. Exits non-zero on any doubt.
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RecoveryError, REQUIRED_FILES, verifyRelease } from './recovery.mjs';

export async function verifyDist(dir) {
  const base = pathToFileURL(resolve(dir, 'data') + sep);
  let release;
  try { release = JSON.parse(await readFile(new URL('release.json', base), 'utf8')); } catch (e) {
    throw new RecoveryError('manifest-invalid', `dist/data/release.json unreadable: ${e.message}`);
  }
  const fetched = {};
  for (const name of Object.keys(release?.files ?? {})) {
    try { fetched[name] = await readFile(new URL(name, base)); } catch { /* verifyRelease reports it */ }
  }
  for (const name of REQUIRED_FILES) if (!release?.files?.[name]) throw new RecoveryError('manifest-invalid', `${name} is not listed`);
  verifyRelease(release, fetched, { id: release.runId }); // identity is checked against the manifest itself here
  return release;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(pathToFileURL(process.argv[1]))) {
  try {
    const r = await verifyDist(process.argv[2] ?? 'dist');
    console.log(`dist/data verified against release.json (run ${r.runId}, ${Object.keys(r.files).length} files)`);
  } catch (e) {
    console.error(`verify-dist failed: ${e.message}`);
    process.exit(1);
  }
}
