"""Stage 1 (extraction only; needs `pip install osmium`). Reads a Geofabrik PBF and writes a
small intermediate JSON: the Amadora boundary plus candidate feature geometries inside its bbox.
Stage 2 (filter_amadora.py) is stdlib-only.

usage: python -I extract_osm.py <portugal.osm.pbf> <out_intermediate.json> [boundary_relation_id]
"""
import sys, json
import osmium

pbf, out = sys.argv[1], sys.argv[2]
rel_id = int(sys.argv[3]) if len(sys.argv) > 3 else None

# Pass A: list admin_level=7 relations named like Amadora (verification).
cands = []
for r in osmium.FileProcessor(pbf, osmium.osm.RELATION):
    t = r.tags
    if t.get('boundary') == 'administrative' and 'Amadora' in (t.get('name', '') + t.get('official_name', '')):
        cands.append({'id': r.id, 'tags': {k: v for k, v in t}})
print('relations named Amadora:', [(c['id'], c['tags'].get('admin_level'), c['tags'].get('name')) for c in cands])
if rel_id is None:
    m = [c for c in cands if c['tags'].get('admin_level') == '7' and c['tags'].get('name') == 'Amadora']
    assert len(m) == 1, m
    rel_id = m[0]['id']
bt = next(c for c in cands if c['id'] == rel_id)

gf = osmium.geom.GeoJSONFactory()
boundary = None
feats = []
WANT_LEISURE = {'playground', 'park', 'garden'}
WANT_AMENITY = {'school', 'kindergarten', 'childcare'}

def interesting(t):
    return (t.get('leisure') in WANT_LEISURE or t.get('amenity') in WANT_AMENITY
            or 'playground' in t)

# Pass B: build boundary + all candidate geometries in Portugal (filtered later by bbox).
fp = osmium.FileProcessor(pbf).with_locations().with_areas()
tmp = []
for o in fp:
    if o.is_area():
        t = o.tags
        if o.from_way():
            oid = o.orig_id(); typ = 'way'
        else:
            oid = o.orig_id(); typ = 'relation'
        if typ == 'relation' and oid == rel_id:
            boundary = json.loads(gf.create_multipolygon(o))
            continue
        if interesting(t) and typ and not (t.get('boundary') == 'administrative'):
            tmp.append((typ, oid, {k: v for k, v in t}, json.loads(gf.create_multipolygon(o))))
    elif o.is_node():
        t = o.tags
        if interesting(t):
            tmp.append(('node', o.id, {k: v for k, v in t}, json.loads(gf.create_point(o))))
assert boundary, 'boundary not built'

def coords(g):
    if g['type'] == 'Point': yield g['coordinates']
    elif g['type'] == 'Polygon':
        for ring in g['coordinates']:
            yield from ring
    else:
        for p in g['coordinates']:
            for ring in p: yield from ring
bb = [c for c in coords(boundary)]
x0, x1 = min(c[0] for c in bb) - .01, max(c[0] for c in bb) + .01
y0, y1 = min(c[1] for c in bb) - .01, max(c[1] for c in bb) + .01
for typ, oid, t, g in tmp:
    cs = list(coords(g))
    if any(x0 <= c[0] <= x1 and y0 <= c[1] <= y1 for c in cs):
        feats.append({'type': typ, 'id': oid, 'tags': t, 'geometry': g})
json.dump({'boundary': {'relation': rel_id, 'tags': bt['tags'], 'geometry': boundary},
           'all_amadora_named_relations': [{'id': c['id'], 'tags': c['tags']} for c in cands],
           'features': feats}, open(out, 'w'))
print('features in bbox:', len(feats))
