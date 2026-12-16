#!/usr/bin/env node
// Prints the place IDs of the catalogue, one per line, for pasting into the control sheet's "Places" tab.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const places = JSON.parse(readFileSync(fileURLToPath(new URL('../../public/data/places.json', import.meta.url)), 'utf8'));
console.log((Array.isArray(places) ? places : places.places).map(p => p.id).sort().join('\n'));
