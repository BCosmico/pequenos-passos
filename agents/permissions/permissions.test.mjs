import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IdentityStore, mintIdentity, revokeIdentity, hashToken, isInsideRepo } from './identities.mjs';
import { can } from './policy.mjs';

const file = () => join(mkdtempSync(join(tmpdir(), 'pp-id-')), 'identities.json');

test('minted tokens authenticate; only the hash is stored; unknown tokens fail', () => {
  const f = file();
  const token = mintIdentity(f, { agentId: 'agent-a', role: 'moderator' });
  assert.match(token, /^pp_[A-Za-z0-9_-]{43}$/);
  const raw = readFileSync(f, 'utf8');
  assert.ok(!raw.includes(token));
  assert.ok(raw.includes(hashToken(token)));
  const store = new IdentityStore(f);
  const id = store.authenticate(token);
  assert.equal(id.agentId, 'agent-a');
  assert.ok(can(id, 'claim_contribution'));
  for (const bad of [null, undefined, '', 'short', token + 'x', token.slice(0, -1), 'pp_' + 'A'.repeat(43), 12345]) assert.equal(store.authenticate(bad), null);
});

test('revocation applies on the next call without restarting; expiry is honoured', () => {
  const f = file();
  const token = mintIdentity(f, { agentId: 'agent-a' });
  const store = new IdentityStore(f);
  assert.ok(store.authenticate(token));
  assert.equal(revokeIdentity(f, 'agent-a'), 1);
  const bump = new Date(Date.now() + 5000); // make mtime differ on coarse file systems
  import('node:fs').then(fs => fs.utimesSync(f, bump, bump));
  const data = JSON.parse(readFileSync(f, 'utf8')); writeFileSync(f, JSON.stringify(data));
  assert.equal(store.authenticate(token), null);
  const g = file(); const t2 = mintIdentity(g, { agentId: 'agent-b', expiresAt: '2026-01-01T00:00:00Z' });
  assert.equal(new IdentityStore(g, { clock: () => new Date('2025-12-31T23:59:59Z') }).authenticate(t2).agentId, 'agent-b');
  assert.equal(new IdentityStore(g, { clock: () => new Date('2026-01-01T00:00:00Z') }).authenticate(t2), null);
});

test('roles: reader cannot write; nothing grants approval; invalid input to mint is refused', () => {
  const f = file();
  const store = new IdentityStore(f);
  const t = mintIdentity(f, { agentId: 'reader-1', role: 'reader' });
  const id = store.authenticate(t);
  assert.ok(can(id, 'list_pending_contributions') && can(id, 'get_operation'));
  for (const w of ['claim_contribution', 'propose_place_update', 'flag_comment', 'submit_for_review', 'draft_reply']) assert.ok(!can(id, w), w);
  assert.ok(!can(id, 'approve_contribution'), 'unknown tools are never allowed');
  assert.throws(() => mintIdentity(f, { agentId: 'Bad Id!' }), /agentId/);
  assert.throws(() => mintIdentity(f, { agentId: 'x-agent', role: 'owner' }), /unknown role/);
  assert.throws(() => mintIdentity(f, { agentId: 'reader-1' }), /already exists/);
});

test('identity files inside the repository are refused', () => {
  assert.ok(isInsideRepo('agents/permissions/x.json'));
  assert.throws(() => mintIdentity(new URL('./inside.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), { agentId: 'agent-z' }), /inside the repository/);
});

test('isActive: true only for a non-revoked, non-expired identity', () => {
  const now = new Date('2026-05-10T10:00:00Z');
  const store = new IdentityStore([
    { agentId: 'live-agent', role: 'moderator', tokenSha256: 'a'.repeat(64) },
    { agentId: 'gone-agent', role: 'moderator', tokenSha256: 'b'.repeat(64), revoked: true },
    { agentId: 'old-agent', role: 'moderator', tokenSha256: 'c'.repeat(64), expiresAt: '2026-05-01T00:00:00Z' },
    { agentId: 'bad-role', role: 'root', tokenSha256: 'd'.repeat(64) }], { clock: () => now });
  assert.deepEqual(['live-agent', 'gone-agent', 'old-agent', 'bad-role', 'nobody'].map(a => store.isActive(a)), [true, false, false, false, false]);
});
