#!/usr/bin/env node
// Minimal REST client for adapters around local or remote models that can call functions
// (Ollama, llama.cpp, LM Studio, DeepSeek via a local tool-calling loop...).
// The model never sees the token: this process holds it and sends requests to 127.0.0.1.
//   PP_GATEWAY_URL=http://127.0.0.1:4777 PP_AGENT_TOKEN_FILE=/path/outside/repo/token node rest-client.mjs list
import { pathToFileURL } from 'node:url';
import { TOOLS } from '../contracts/index.mjs';
import { createRestBackend, readToken } from '../mcp/backends.mjs';

/** OpenAI-compatible `tools` array, derived from the same registry as REST and MCP. */
export const openAiTools = () => TOOLS.map(t => ({ type: 'function', function: {
  name: t.name, description: t.description,
  parameters: JSON.parse(JSON.stringify(t.inputSchema)) } }));

/** Execute a model's tool call. Returns a string for the next `tool` message. Never throws on bad input. */
export async function runToolCall(backend, name, rawArguments) {
  let args;
  try { args = typeof rawArguments === 'string' ? JSON.parse(rawArguments || '{}') : rawArguments; }
  catch { return JSON.stringify({ error: { code: 'invalid_json', message: 'Arguments are not valid JSON' } }); }
  const { status, body } = await backend.call(name, args);
  return JSON.stringify({ status, ...body });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const backend = createRestBackend({ baseUrl: process.env.PP_GATEWAY_URL, token: readToken() });
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'tools') console.log(JSON.stringify(openAiTools(), null, 2));
  else if (cmd === 'list') console.log(await runToolCall(backend, 'list_pending_contributions', {}));
  else if (cmd === 'call') console.log(await runToolCall(backend, rest[0], rest[1] ?? '{}'));
  else console.error('usage: rest-client.mjs tools | list | call <tool> <json-arguments>');
}
