// Revocable agent identities. Tokens are random secrets held by the client; only their SHA-256
// is stored, in a file OUTSIDE the repository (PP_AGENT_IDENTITIES_FILE). The file is re-read when
// it changes, so revocation takes effect on the next request without restarting anything.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capabilitiesFor, ROLES } from '../contracts/index.mjs';

export const hashToken = token => createHash('sha256').update(String(token), 'utf8').digest('hex');
const REPO_ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const AGENT_ID = /^[a-z0-9][a-z0-9-]{1,31}$/;

export function isInsideRepo(path) {
  const rel = relative(REPO_ROOT, resolve(path));
  return !rel.startsWith('..') && !isAbsolute(rel);
}

export class IdentityStore {
  /** @param source path to a JSON file, or an array of entries (tests) */
  constructor(source, { clock = () => new Date() } = {}) {
    this.source = source; this.clock = clock; this._mtime = -1; this._entries = Array.isArray(source) ? source : [];
  }
  _load() {
    if (Array.isArray(this.source)) return this._entries;
    if (!existsSync(this.source)) return (this._entries = []);
    const m = statSync(this.source).mtimeMs;
    if (m !== this._mtime) {
      const data = JSON.parse(readFileSync(this.source, 'utf8'));
      this._entries = Array.isArray(data.identities) ? data.identities : [];
      this._mtime = m;
    }
    return this._entries;
  }
  /** Returns {agentId, role, capabilities} or null. Compares every entry in constant time. */
  authenticate(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const presented = Buffer.from(hashToken(token), 'hex');
    let match = null;
    for (const e of this._load()) {
      const stored = Buffer.from(String(e.tokenSha256 ?? '').padEnd(64, '0').slice(0, 64), 'hex');
      if (stored.length === presented.length && timingSafeEqual(stored, presented)) match = e;
    }
    if (!match || match.revoked || !AGENT_ID.test(match.agentId ?? '')) return null;
    if (match.expiresAt && new Date(match.expiresAt) <= this.clock()) return null;
    if (!ROLES[match.role]) return null;
    return { agentId: match.agentId, role: match.role, capabilities: capabilitiesFor(match.role) };
  }
  /** True if some identity with this agentId is currently usable (not revoked, not expired, known role). */
  isActive(agentId) {
    return this._load().some(e => e.agentId === agentId && !e.revoked && ROLES[e.role] && !(e.expiresAt && new Date(e.expiresAt) <= this.clock()));
  }
  list() { return this._load().map(({ agentId, role, revoked, expiresAt }) => ({ agentId, role, revoked: !!revoked, expiresAt })); }
}

/** Create an identity. Returns the token ONCE; only its hash goes into the file. */
export function mintIdentity(file, { agentId, role = 'moderator', expiresAt = null }) {
  if (!AGENT_ID.test(agentId)) throw new Error('agentId must match ^[a-z0-9][a-z0-9-]{1,31}$');
  if (!ROLES[role]) throw new Error('unknown role');
  if (isInsideRepo(file)) throw new Error('refusing to store identities inside the repository');
  const token = 'pp_' + randomBytes(32).toString('base64url');
  const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { schemaVersion: 1, identities: [] };
  if (data.identities.some(e => e.agentId === agentId && !e.revoked)) throw new Error('active identity already exists');
  data.identities.push({ agentId, role, tokenSha256: hashToken(token), revoked: false, expiresAt });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return token;
}

export function revokeIdentity(file, agentId) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let n = 0;
  for (const e of data.identities) if (e.agentId === agentId && !e.revoked) { e.revoked = true; n++; }
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return n;
}
