// Simulated spreadsheet files. Models what matters for the design: per-principal access,
// formula neutralisation on write, non-atomic multi-write operations and injectable failures.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { textSafety as ts } from '../contracts/index.mjs';

export class Forbidden extends Error { constructor(m) { super(m); this.name = 'Forbidden'; this.code = 'forbidden'; } }
export class SimulatedFailure extends Error { constructor() { super('simulated sheet write failure'); this.name = 'SimulatedFailure'; } }

const deep = (v, f) => Array.isArray(v) ? v.map(x => deep(x, f)) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : f(v);
const neutralise = v => deep(v, ts.neutraliseCell);
const unneutralise = v => deep(v, ts.unneutraliseCell);

export class Spreadsheet {
  /** @param acl principals allowed to open the file, e.g. ['owner','appsscript'] */
  constructor({ name, acl, file = null }) {
    this.name = name; this.acl = new Set(acl); this.file = file; this.tabs = {};
    this.failIn = null;           // fail the write after N successful writes
    this.writes = 0;
    if (file && existsSync(file)) this.tabs = JSON.parse(readFileSync(file, 'utf8'));
  }
  grant(p) { this.acl.add(p); }
  revoke(p) { this.acl.delete(p); }
  failAfter(n) { this.failIn = n; }
  open(principal) {
    if (!this.acl.has(principal)) throw new Forbidden(`${principal} cannot open ${this.name}`);
    return new Handle(this, principal);
  }
  /** Raw stored cells, for tests only. */
  rawTab(tab) { return structuredClone(this.tabs[tab] ?? []); }
  _persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.tabs));
    renameSync(`${this.file}.tmp`, this.file);
  }
  _write(apply) {
    if (this.failIn !== null) {
      if (this.failIn <= 0) { this.failIn = null; throw new SimulatedFailure(); }
      this.failIn--;
    }
    apply(); this.writes++; this._persist();
  }
}

class Handle {
  constructor(sheet, principal) { this.sheet = sheet; this.principal = principal; }
  _guard() { if (!this.sheet.acl.has(this.principal)) throw new Forbidden(`${this.principal} access revoked`); }
  rows(tab) { this._guard(); return unneutralise(structuredClone(this.sheet.tabs[tab] ?? [])); }
  append(tab, row) { this._guard(); this.sheet._write(() => { (this.sheet.tabs[tab] ??= []).push(neutralise(structuredClone(row))); }); }
  /** Merge `patch` into the first row matching `match` (object of equalities). Returns false if none. */
  update(tab, match, patch) {
    this._guard();
    const rows = this.sheet.tabs[tab] ?? [];
    const row = rows.find(r => Object.entries(match).every(([k, v]) => r[k] === v));
    if (!row) return false;
    this.sheet._write(() => Object.assign(row, neutralise(structuredClone(patch))));
    return true;
  }
  /** Merge `patch` into EVERY row matching `match`. Returns how many rows changed. */
  updateAll(tab, match, patch) {
    this._guard();
    const rows = (this.sheet.tabs[tab] ?? []).filter(r => Object.entries(match).every(([k, v]) => r[k] === v));
    for (const row of rows) this.sheet._write(() => Object.assign(row, neutralise(structuredClone(patch))));
    return rows.length;
  }
  replaceAll(tab, newRows) { this._guard(); this.sheet._write(() => { this.sheet.tabs[tab] = neutralise(structuredClone(newRows)); }); }
}
