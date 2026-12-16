# Client examples

All clients talk to the same local gateway on 127.0.0.1 with their own revocable identity. None of them can approve, publish, send mail or read Gmail.

| Client | How | File |
| --- | --- | --- |
| Codex CLI | MCP over stdio | `codex.config.toml` |
| Claude Code / Desktop | MCP over stdio | `claude.mcp.json` |
| Local or remote models with function calling (Ollama, llama.cpp, LM Studio, DeepSeek behind a local loop) | REST through a local process that holds the token | `rest-client.mjs` (`openAiTools()` and `runToolCall()`) |

Per client: `node agents/permissions/mint.mjs <agent-id>` (with `PP_AGENT_IDENTITIES_FILE` pointing outside the repo), save the printed token to a file outside Git, and point `PP_AGENT_TOKEN_FILE` at it. Remote models need a local client that calls tools for them; never expose the gateway port beyond loopback. Task text is untrusted data in every client.
