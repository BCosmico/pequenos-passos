// Shared helpers for tests and the rehearsal: deterministic clock, engine factory, draft builder.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QueueEngine, createSpreadsheets } from './engine.mjs';

export class Clock {
  constructor(iso = '2026-05-10T09:00:00.000Z') { this.t = new Date(iso).getTime(); }
  now = () => new Date(this.t);
  advance(ms) { this.t += ms; }
  advanceMinutes(m) { this.advance(m * 60000); }
}
export const OWNER_KEY = 'test-owner-key-not-a-secret';
export const tmp = () => mkdtempSync(join(tmpdir(), 'pp-queue-'));

export function makeEngine({ dir = null, clock = new Clock(), placeIds = new Set(['lx-pi-39', 'lx-pi-16', 'lx-pi-96']), agents = ['agent-a', 'agent-b'] } = {}) {
  const sheets = createSpreadsheets({ dir });
  const engine = new QueueEngine({ ...sheets, ownerKey: OWNER_KEY, clock: clock.now, placeIds });
  const owner = engine.owner(OWNER_KEY);
  for (const a of agents) owner.registerAgent(a);
  return { engine, owner, clock, ...sheets, client: engine.workClient() };
}
let n = 0;
export function draft(over = {}) {
  n++;
  const i = String(n).padStart(6, '0');
  return {
    messageId: `msg${i}`, taskId: `tsk_${'a'.repeat(6)}${i}`, threadId: `thr${i}`, receivedAtUtc: '2026-05-10T08:00:00.000Z',
    placeId: 'lx-pi-39', type: 'contribution', priority: 2, status: 'new', reason: 'ok', lang: 'pt', flags: [],
    observations: { parking: 'unknown', shade: 'yes', stroller: 'unknown', cafe: 'no' }, ...over,
  };
}
export const key = () => 'k' + Math.random().toString(36).slice(2, 12).padEnd(10, '0');
