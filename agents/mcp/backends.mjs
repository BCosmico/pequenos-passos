// Backends for the MCP server. Both return {status, body}, exactly what REST returns.
import { readFileSync } from 'node:fs';
import { toolByName, validate } from '../contracts/index.mjs';

/** Same service object the REST gateway uses, with a fixed identity from the credential. */
export const createInProcessBackend = ({ service, identity }) => ({
  call: (toolName, input) => service.call(identity, toolName, input),
});

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function readToken(env = process.env) {
  if (env.PP_AGENT_TOKEN_FILE) return readFileSync(env.PP_AGENT_TOKEN_FILE, 'utf8').trim();
  if (env.PP_AGENT_TOKEN) return env.PP_AGENT_TOKEN.trim();
  throw new Error('Set PP_AGENT_TOKEN_FILE (preferred) or PP_AGENT_TOKEN. Never put a token in a file tracked by Git.');
}

/** Forwards to the local REST gateway. Refuses non-loopback URLs so a token never leaves the machine. */
export function createRestBackend({ baseUrl = 'http://127.0.0.1:4777', token, fetchImpl = fetch, prevalidate = true }) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'http:' || !LOOPBACK_HOSTS.has(base.hostname)) throw new Error('PP_GATEWAY_URL must be http on 127.0.0.1, localhost or [::1]');
  return {
    async call(toolName, input) {
      const tool = toolByName(toolName);
      if (!tool) return { status: 404, body: { error: { code: 'unknown_tool', message: 'Unknown tool' } } };
      // Same schema as the gateway, applied early so errors are identical and no request is wasted.
      const problems = (input && typeof input === 'object' && !Array.isArray(input)) ? validate(tool.inputSchema, input) : ['$: expected object'];
      if (prevalidate && problems.length) return { status: 400, body: { error: { code: 'invalid_input', message: 'Input rejected by schema', details: problems.slice(0, 5) } } };
      if (!input || typeof input !== 'object' || Array.isArray(input)) return { status: 400, body: { error: { code: 'invalid_input', message: 'Input must be an object' } } };
      const rest = { ...input };
      const path = tool.path.replace(/\{(\w+)\}/g, (_, n) => { const v = encodeURIComponent(rest[n]); delete rest[n]; return v; });
      const url = new URL(path, base);
      const init = { method: tool.method, headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(15000) };
      if (tool.method === 'GET') for (const [k, v] of Object.entries(rest)) url.searchParams.set(k, String(v));
      else { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(rest); }
      try {
        const res = await fetchImpl(url, init);
        return { status: res.status, body: await res.json() };
      } catch {
        return { status: 502, body: { error: { code: 'gateway_unreachable', message: 'Local gateway is not reachable' } } };
      }
    },
  };
}
