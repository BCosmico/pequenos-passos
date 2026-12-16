// Minimal JSON-Schema subset validator shared by REST, MCP, queue and tests.
// Supported: type, enum, const, pattern, minLength, maxLength, minimum, maximum,
// required, properties, additionalProperties:false, items, minItems, maxItems.
// Every string is also rejected if it contains control characters or bidi overrides.
const BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}
const typeOk = (want, v) => {
  const got = typeOf(v);
  return want === got || (want === 'number' && got === 'integer');
};

export function validate(schema, value, path = '$', errors = []) {
  const push = msg => errors.push(`${path}: ${msg}`);
  if (schema.nullableString) { if (value === null) return errors; if (typeof value !== 'string') { push('expected string or null'); return errors; } }
  if (schema.type && !typeOk(schema.type, value)) { push(`expected ${schema.type}`); return errors; }
  if (own(schema, 'const') && value !== schema.const) push(`must equal ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) push(`must be one of ${schema.enum.join('|')}`);
  if (typeof value === 'string') {
    if (BAD_CHARS.test(value)) push('contains control characters');
    if (schema.minLength !== undefined && value.length < schema.minLength) push(`shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) push(`longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) push('does not match pattern');
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) push(`below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) push(`above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) push(`fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) push(`more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => validate(schema.items, v, `${path}[${i}]`, errors));
  }
  if (typeOf(value) === 'object') {
    const props = schema.properties ?? {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) { push(`forbidden key ${key}`); continue; }
      if (own(props, key)) validate(props[key], value[key], `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) push(`unknown field ${key}`);
    }
    for (const key of schema.required ?? []) if (!own(value, key)) push(`missing ${key}`);
  }
  return errors;
}

export const check = (schema, value) => {
  const errors = validate(schema, value);
  return { ok: errors.length === 0, errors };
};
