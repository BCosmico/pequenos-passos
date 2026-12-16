import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRehearsal } from './rehearsal.mjs';

const agentsDir = fileURLToPath(new URL('..', import.meta.url));

test('end-to-end rehearsal with synthetic data passes every step', async () => {
  const report = await runRehearsal();
  assert.ok(report.steps.length >= 8);
  assert.ok(report.checks >= 25);
});

test('verified costs and permissions: no dependencies, no secrets, no real endpoints in the repo files', () => {
  const pkg = JSON.parse(readFileSync(join(agentsDir, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined); assert.equal(pkg.devDependencies, undefined);
  const root = JSON.parse(readFileSync(join(agentsDir, '../package.json'), 'utf8'));
  assert.ok(!JSON.stringify(root).includes('agents'), 'root package.json untouched by this work');
  const files = [];
  const walk = d => { for (const n of readdirSync(d)) { if (n === 'node_modules' || n === '.data') continue; const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk(agentsDir);
  for (const f of files.filter(x => /\.(mjs|cjs|gs|json|toml|md)$/.test(x) && !/e2e\.test|contracts\.test|text-safety/.test(x))) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/AKIA[0-9A-Z]{16}|ya29\.[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|pp_[A-Za-z0-9_-]{43}/.test(s), `secret-like text in ${f}`);
    assert.ok(!/ola\.pequenospassos@gmail\.com/.test(s), `mailbox address committed in ${f}`);
    assert.ok(!/^\s*(import|const .*=\s*await import)\b.*https?:\/\//m.test(s), `remote import in ${f}`);
  }
});
