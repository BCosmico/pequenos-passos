#!/usr/bin/env node
// Usage: PP_AGENT_IDENTITIES_FILE=/path/outside/repo/identities.json node agents/permissions/mint.mjs <agent-id> [role]
//        ... node agents/permissions/mint.mjs --revoke <agent-id>
// The token is printed once on stdout. Store it in the client's secret store, never in Git or chat.
import { mintIdentity, revokeIdentity } from './identities.mjs';
const file = process.env.PP_AGENT_IDENTITIES_FILE;
if (!file) { console.error('Set PP_AGENT_IDENTITIES_FILE to a path outside the repository.'); process.exit(2); }
const [a, b, c] = process.argv.slice(2);
try {
  if (a === '--revoke') console.error(`revoked ${revokeIdentity(file, b)} identity`);
  else console.log(mintIdentity(file, { agentId: a, role: b ?? 'moderator' }));
} catch (e) { console.error(e.message); process.exit(1); }
