// scripts/community.mjs reads its data files relative to the process working directory when imported.
// This loader imports it from the repository root regardless of where tests are started (e.g. npm --prefix agents).
import { fileURLToPath } from 'node:url';
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export async function loadPrepareCommunity() {
  const previous = process.cwd();
  process.chdir(repoRoot);
  try { return (await import('../../scripts/community.mjs')).prepareCommunity; }
  finally { process.chdir(previous); }
}
