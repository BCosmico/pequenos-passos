// Cross-checked with the BLX family area and branch directory on 2026-12-15.
// Match both keys so that an old code reused for another institution fails closed.
const familyBranches = new Map([
  ['170', 'Biblioteca de Belém'],
  ['209', 'Biblioteca Camões'],
  ['234', 'Biblioteca | Espaço Cultural Cinema Europa'],
  ['250', 'Biblioteca São Lázaro'],
  ['266', 'Biblioteca da Penha de França'],
  ['292', 'Biblioteca de Marvila'],
  ['297', 'Biblioteca Palácio Galveias'],
  ['320', 'Biblioteca dos Coruchéus'],
  ['340', 'Biblioteca Orlando Ribeiro'],
  ['343', 'Biblioteca dos Olivais'],
  ['347', 'Biblioteca Natália Correia'],
  ['349', 'Biblioteca David Mourão-Ferreira'],
  ['353', 'Biblioteca Maria Keil'],
  ['0202001007001', 'Biblioteca de Alcântara'],
  ['34961', 'Casa do Jardim da Estrela'],
].map(([code, name]) => [`lx-bib-${code}`, name]));

const familyArea = 'https://blx.cm-lisboa.pt/servicos/comunidade/espaco-familia/';
const duplicates = new Map([
  ['lx-jd-4158', 'lx-jd-4157'], // Alvito
  ['lx-jd-4209', 'lx-jd-4208'], // Quinta da Granja, phase 1
  ['lx-jd-4217', 'lx-jd-4199'], // Bela Vista, same address, different pin
  ['lx-jd-4237', 'lx-jd-4238'], // Keep the row with the address
]);
const accessUnclear = new Set([
  'lx-jd-4112', 'lx-jd-4115', 'lx-jd-4127', 'lx-jd-4219', 'lx-jd-4228',
]);

function reason(p, ids) {
  if (!p.name?.trim() || !/-\d+$/.test(p.id)) return 'invalid';
  if (p.kind === 'library') {
    if (familyBranches.get(p.id) !== p.name) return 'family-area-unverified';
  } else if (p.kind === 'playground') {
    if (/\bda (escola|eb\d*)\b/i.test(p.name)) return 'school-access-unverified';
    if (!/^(Parque (Infantil|Juvenil|Aventura|Intergeracional)|P\.?\s*I\s*\.? |Espaço Lúdico)/i.test(p.name)
      && !p.ages.length && !p.equipment?.length) return 'play-unverified';
  } else if (p.kind === 'park') {
    if (ids.has(duplicates.get(p.id))) return 'duplicate';
    if (accessUnclear.has(p.id)) return 'access-unverified';
    if (!/^(Jardim|Jardins|Parque|Tapada|Mata|Eucaliptal|Quinta Pedagógica|Palácio Pimenta - Jardim)/i.test(p.name)) {
      return 'park-unverified';
    }
  } else return 'unknown-kind';
}

export function auditPlaces(rows) {
  const ids = new Set(rows.map(p => p.id));
  if (ids.size !== rows.length) throw new Error('duplicate place ID');
  const places = [];
  const withheld = {};
  for (const p of rows) {
    const why = reason(p, ids);
    if (why) withheld[p.id] = why;
    else places.push(p.kind === 'library' ? { ...p, website: familyArea } : p);
  }
  return { places, withheld };
}

export function checkVolume(count, previousCount) {
  if (count < previousCount * 0.5) throw new Error(`record count fell ${previousCount} -> ${count}`);
}

export function selectEvents(events, previous, pagesOk, pagesFailed) {
  const unique = [...new Map(events.map(event => [event.id, event])).values()];
  const ok = pagesOk > 0 && !pagesFailed && unique.length >= previous.length * 0.5;
  return { ok, events: ok || !previous.length ? unique : previous };
}
