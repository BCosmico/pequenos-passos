import { toolByName } from '../contracts/index.mjs';
/** Capability check used by REST and MCP alike. */
export function can(identity, toolName) {
  const tool = toolByName(toolName);
  return !!tool && !!identity && Array.isArray(identity.capabilities) && identity.capabilities.includes(tool.capability);
}
