#!/usr/bin/env node
// Local gateway entry point.
//   PP_AGENT_IDENTITIES_FILE  identities JSON outside the repo (required)
//   PP_GATEWAY_PORT           default 4777
//   --mock (default)          in-memory adapter with one synthetic task
//   --sim                     C simulator in memory, processed every second (demo only; owner console is not exposed)
import { IdentityStore } from '../permissions/identities.mjs';
import { createService } from './service.mjs';
import { createGateway } from './server.mjs';
import { createMockAdapter } from './adapters/mock.mjs';

const file = process.env.PP_AGENT_IDENTITIES_FILE;
if (!file) { console.error('Set PP_AGENT_IDENTITIES_FILE (outside the repository). See agents/ACTIVATION.md.'); process.exit(2); }
const identities = new IdentityStore(file);
let adapter = createMockAdapter([{ taskId: 'tsk_mock00000001', placeId: 'lx-pi-39', type: 'contribution', priority: 2,
  observations: { parking: 'unknown', shade: 'yes', stroller: 'unknown', cafe: 'unknown' }, text: null, status: 'available', version: 2 }]);
if (process.argv.includes('--sheets')) {
  if (process.argv.includes('--sim') || process.argv.includes('--mock')) throw new Error('Choose one backend');
  const { createSheetsAdapter } = await import('./adapters/sheets.mjs');
  const { readFile, realpath } = await import('node:fs/promises');
  const { relative, isAbsolute, sep } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
  const tokenPath = process.env.PP_SHEETS_TOKEN_FILE;
  if (!tokenPath || !isAbsolute(tokenPath)) throw new Error('Set PP_SHEETS_TOKEN_FILE outside Git');
  adapter = createSheetsAdapter({ sheetId: process.env.PP_WORK_SHEET_ID, token: async () => {
    const file = await realpath(tokenPath);
    const rel = relative(root, file);
    if (!isAbsolute(rel) && !rel.startsWith('..' + sep)) throw new Error('Token file must be outside Git');
    return (await readFile(file, 'utf8')).trim();
  } });
} else if (process.argv.includes('--sim')) {
  const { randomBytes } = await import('node:crypto');
  const { QueueEngine, createSpreadsheets } = await import('../queue/engine.mjs');
  const { createQueueAdapter } = await import('./adapters/queue.mjs');
  const { readFileSync } = await import('node:fs');
  const places = JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8'));
  const placeIds = new Set((Array.isArray(places) ? places : places.places).map(p => p.id));
  const engine = new QueueEngine({ ...createSpreadsheets(), ownerKey: randomBytes(24).toString('hex'), placeIds,
    identityCheck: id => identities.isActive(id) });   // a revocation in the identities file also stops operations already queued
  const owner = engine.owner(engine._ownerKey);
  for (const i of identities.list()) if (identities.isActive(i.agentId)) owner.registerAgent(i.agentId);   // never register revoked or expired identities
  engine.ingest([{ messageId: 'sim00000001', taskId: 'tsk_sim000000001', threadId: 'sim00000001', receivedAtUtc: new Date().toISOString(), placeId: 'lx-pi-39',
    type: 'contribution', priority: 2, status: 'new', reason: 'ok', lang: 'pt', flags: [], observations: { parking: 'unknown', shade: 'yes', stroller: 'unknown', cafe: 'unknown' } }]);
  setInterval(() => engine.process().catch(e => console.error('process failed:', e.name)), 1000).unref();
  adapter = createQueueAdapter(engine);
}
const gw = createGateway({ service: createService({ adapter }), identities, port: Number(process.env.PP_GATEWAY_PORT ?? 4777),
  log: e => console.error(JSON.stringify(e)) });
const addr = await gw.listen();
console.error(`pequenos-passos gateway listening on http://${addr.address}:${addr.port} (loopback only)`);
