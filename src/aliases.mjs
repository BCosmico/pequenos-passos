// Old place ID -> canonical ID. These records were published in v0.1.0 and later merged into
// the canonical record (same name, address and pin; see docs/audit.md, plan 002).
// Favourites saved under an old ID resolve to the canonical ID when the app loads.
import * as amadora from '../data/catalogue/amadora.json' with { type: 'json' };

const legacyAliases = {
  'lx-jd-4158': 'lx-jd-4157', // Parque Recreativo do Alvito
  'lx-jd-4209': 'lx-jd-4208', // Quinta da Granja, phase 1
  'lx-jd-4217': 'lx-jd-4199', // Bela Vista, same address, different pin
  'lx-jd-4237': 'lx-jd-4238', // Keep the row with the address
};

// Catalogue aliases (plan 009) are merged here so the app keeps one runtime source.
// A new municipality adds one import and one spread. Collisions fail at load.
// Vite exposes each top-level JSON key as a named export and drops the rest, so only the aliases map reaches the
// browser bundle (withdrawn reasons and review notes stay out). Node exposes the whole file as `default` only.
const amadoraAliases = (import.meta.env ? amadora.aliases : amadora.default.aliases) ?? {};
for (const k of Object.keys(amadoraAliases)) {
  if (Object.hasOwn(legacyAliases, k)) throw new Error(`alias ID clash: ${k}`);
}
export const idAliases = Object.freeze({ ...legacyAliases, ...amadoraAliases });

// Throws when a map has a self-alias, a missing target or a chain/cycle (alias pointing at an alias).
export function checkAliases(aliases, knownIds) {
  for (const [from, to] of Object.entries(aliases)) {
    if (from === to) throw new Error(`self alias ${from}`);
    if (!knownIds.has(to)) throw new Error(`alias ${from} -> missing target ${to}`);
    if (Object.hasOwn(aliases, to)) throw new Error(`alias ${from} -> ${to} is itself an alias (chain or cycle)`);
  }
}

// Resolve, dedupe and keep order. Tolerates bad stored values.
export function resolveIds(ids, aliases = idAliases) {
  if (!Array.isArray(ids)) return [];
  const out = new Set();
  for (const id of ids) {
    if (typeof id !== 'string') continue;
    out.add(Object.hasOwn(aliases, id) ? aliases[id] : id);
  }
  return [...out];
}
