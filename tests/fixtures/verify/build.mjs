// Synthetic register and catalogue for tests/plan009-verify.spec.mjs. Nothing here is real data.
// Prefix "zv", municipality "Verifyland", box lon -9.3..-9.2, lat 38.7..38.8.

export function register() {
  return {
    schema: 1,
    sources: {
      zvOsm: {
        publisher: 'Verify Mappers', licence: { id: 'ODbL-1.0', class: 'odbl' }, credit: 'Verify OSM (ODbL)',
        redistribution: true, commercial: true, shareAlike: true, status: 'active', rebaseline: null,
      },
      zvOp: {
        publisher: 'Verify Operator', licence: { id: 'CC-BY-4.0', class: 'ccby' }, credit: 'Verify Operator (CC BY 4.0)',
        redistribution: true, commercial: true, status: 'active', rebaseline: null,
      },
      zvCouncil: {
        publisher: 'Verify Council', licence: { id: 'non-profit-only', class: 'restricted' },
        redistribution: false, commercial: false, status: 'quarantined', reason: 'synthetic',
        restrictedHosts: ['council.example.invalid'],
      },
    },
  };
}

const ev = (source, url, extra = {}) => ({
  source, url, licence: source === 'zvOsm' ? 'ODbL-1.0' : source === 'zvOp' ? 'CC-BY-4.0' : 'non-profit-only',
  credit: source === 'zvOsm' ? 'Verify OSM (ODbL)' : source === 'zvOp' ? 'Verify Operator (CC BY 4.0)' : 'Verify Council',
  changes: 'Synthetic.', snapshot: '2026-12-10', reviewed: '2026-12-17', ...extra,
});

const osmPlace = (id, n, over = {}) => ({
  id, status: 'active', kind: id.includes('-jd-') ? 'park' : 'playground',
  ids: [{ source: 'zvOsm', type: 'way', id: 910000000 + n, retired: false }],
  values: { name: id.includes('-jd-') ? `Jardim Verify ${n}` : `Parque Verify ${n}`, lat: 38.74 + n / 1000, lon: -9.25, setting: 'outdoor' },
  evidence: { name: [`ev-${n}`], location: [`ev-${n}`], kind: [`ev-${n}`], setting: [`ev-${n}`] },
  rejected: [], reviewed: '2026-12-17', ...over,
});

export function catalogue() {
  const evidence = { 'ev-boundary': ev('zvOsm', 'https://osm.example.invalid/relation/910000100') };
  for (let n = 1; n <= 8; n++) evidence[`ev-${n}`] = ev('zvOsm', `https://osm.example.invalid/way/${910000000 + n}`, { originalId: { type: 'way', id: 910000000 + n } });
  evidence['ev-op'] = ev('zvOp', 'https://operator.example.invalid/equipment');
  evidence['ev-council'] = ev('zvCouncil', 'https://other.example.invalid/ages');
  const pi2 = osmPlace('zv-pi-2', 2, {
    values: { name: 'Parque Verify 2', lat: 38.742, lon: -9.25, setting: 'indoor', ages: ['toddler'] },
    evidence: { name: ['ev-2'], location: ['ev-2'], kind: ['ev-2'], setting: ['ev-council'], ages: ['ev-council'] },
  });
  const pi3 = osmPlace('zv-pi-3', 3, {
    values: { name: 'Parque Verify 3', lat: 38.743, lon: -9.25, setting: 'outdoor', equipment: ['baloiços'] },
    evidence: { name: ['ev-3'], location: ['ev-3'], kind: ['ev-3'], setting: ['ev-3'], equipment: ['ev-op'] },
  });
  return {
    schema: 1, municipality: 'Verifyland', idPrefix: 'zv', source: 'zvOsm', idSeq: { pi: 8, jd: 2 },
    bbox: { minLon: -9.3, maxLon: -9.2, minLat: 38.7, maxLat: 38.8 },
    boundary: { ev: 'ev-boundary', checked: '2026-12-17' },
    evidence,
    places: [
      osmPlace('zv-pi-1', 1),
      pi2,
      pi3,
      osmPlace('zv-pi-4', 4, { values: { name: 'Parque Verify 4', lat: 38.9, lon: -9.25, setting: 'outdoor' } }), // outside box
      osmPlace('zv-pi-5', 5, { values: { name: 'Parque Verify 5', lat: 200, lon: -9.25, setting: 'outdoor' } }), // invalid
      osmPlace('zv-pi-6', 6, { evidence: { name: ['ev-6'], kind: ['ev-6'] } }), // no location evidence
      osmPlace('zv-jd-1', 7),
      osmPlace('zv-jd-2', 8, { status: 'withdrawn' }),
    ],
    mappings: [{ app: 'zv-pi-1', feed: 'lx-pi-900', relation: 'same', decided: '2026-12-17' }],
    withdrawn: [], aliases: {},
  };
}
