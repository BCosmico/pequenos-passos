"""Stage 2: stdlib-only filter. Input: intermediate JSON from extract_osm.py.
Output: candidates.json and summary.json (counts).
usage: python -I filter_amadora.py <intermediate.json> <out_dir> <snapshot_iso>
(c) OpenStreetMap contributors, ODbL.
"""
import sys, json, math
from collections import Counter

inp, outdir, snapshot = sys.argv[1], sys.argv[2], sys.argv[3]
D = json.load(open(inp, encoding='utf-8'))
LAT0 = 38.75
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110540.0
P = lambda c: (c[0] * KX, c[1] * KY)

def polys(g):  # -> list of polygons, each list of rings (list of (x,y) metres)
    if g['type'] == 'Point': return []
    pl = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    return [[[P(c) for c in ring] for ring in poly] for poly in pl]

def pip_ring(pt, ring):
    x, y = pt; ins = False
    for i in range(len(ring) - 1):
        (x1, y1), (x2, y2) = ring[i], ring[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: ins = not ins
    return ins

def inside(pt, pls):
    for poly in pls:
        if pip_ring(pt, poly[0]) and not any(pip_ring(pt, h) for h in poly[1:]): return True
    return False

def ring_area_c(ring):
    a = cx = cy = 0.0
    for i in range(len(ring) - 1):
        (x1, y1), (x2, y2) = ring[i], ring[i + 1]; f = x1 * y2 - x2 * y1
        a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f
    a /= 2
    return (a, cx / (6 * a), cy / (6 * a)) if a else (0, ring[0][0], ring[0][1])

def area_centroid(pls):
    A = X = Y = 0.0
    for poly in pls:
        for i, ring in enumerate(poly):
            a, cx, cy = ring_area_c(ring); s = abs(a) * (1 if i == 0 else -1)
            A += s; X += cx * s; Y += cy * s
    if A <= 0: return None, 0
    c = (X / A, Y / A)
    if not inside(c, pls):  # fallback: midpoint of longest horizontal chord at centroid y
        ys = c[1]; xs = []
        for poly in pls:
            for ring in poly:
                for i in range(len(ring) - 1):
                    (x1, y1), (x2, y2) = ring[i], ring[i + 1]
                    if (y1 > ys) != (y2 > ys): xs.append(x1 + (ys - y1) * (x2 - x1) / (y2 - y1))
        xs.sort(); best = None
        for i in range(0, len(xs) - 1, 2):
            if best is None or xs[i + 1] - xs[i] > best[1] - best[0]: best = (xs[i], xs[i + 1])
        if best: c = ((best[0] + best[1]) / 2, ys)
    return c, A

def dist_to_boundary(pt, pls):
    best = 1e18; x, y = pt
    for poly in pls:
        for ring in poly:
            for i in range(len(ring) - 1):
                (x1, y1), (x2, y2) = ring[i], ring[i + 1]
                dx, dy = x2 - x1, y2 - y1; L = dx * dx + dy * dy
                t = 0 if not L else max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / L))
                best = min(best, math.hypot(x - x1 - t * dx, y - y1 - t * dy))
    return best

def ll(pt): return round(pt[1] / KY, 5), round(pt[0] / KX, 5)

B = polys(D['boundary']['geometry'])
_, B_area = area_centroid(B)
KEEP = ['leisure', 'access', 'opening_hours', 'wheelchair', 'surface', 'operator', 'fee', 'min_age', 'max_age',
        'lit', 'fenced', 'garden:type', 'amenity', 'landuse', 'playground']
RESTRICT = {'private', 'no', 'customers', 'permit', 'members', 'delivery'}

F = []
for f in D['features']:
    t = f['tags']; g = f['geometry']
    if g['type'] == 'Point':
        c, area, pls = P(g['coordinates']), 0, None
    else:
        pls = polys(g); c, area = area_centroid(pls)
        if c is None: continue
    if t.get('leisure') == 'playground': kind = 'playground'
    elif t.get('leisure') in ('park', 'garden'): kind = t['leisure']
    elif t.get('amenity') in ('school', 'kindergarten', 'childcare'): kind = 'edu'
    elif 'playground' in t: kind = 'equipment'
    else: continue
    ins = inside(c, B); d = dist_to_boundary(c, B)
    tags = {k: v for k, v in t.items() if k in KEEP or k.startswith('playground:')}
    F.append(dict(type=f['type'], id=f['id'], kind=kind, tags=tags, name=t.get('name'), c=c, area=area, pls=pls,
                  inside=ins, d=d, ref=f"{f['type']}/{f['id']}"))
by = lambda k: [x for x in F if x['kind'] == k]
PG, PK, GA, ED, EQ = by('playground'), by('park'), by('garden'), by('edu'), by('equipment')
parks = PK + GA

def containers(x, pool):  # polygons from pool containing x's centroid, smallest first
    r = [p for p in pool if p['pls'] and p is not x and inside(x['c'], p['pls'])]
    return sorted(r, key=lambda p: p['area'])

# duplicates among playgrounds
dup_of = {}
def key(x): return ({'relation': 0, 'way': 1, 'node': 2}[x['type']], x['id'])
for a in PG:
    for b in PG:
        if a is b or not a['inside'] and not b['inside']: continue
        same = False; why = None
        if b['pls'] and inside(a['c'], b['pls']) and (a['type'] == 'node' or a['area'] <= b['area']): same, why = True, 'centroid inside other playground'
        elif a['name'] and a['name'] == b['name'] and math.hypot(a['c'][0] - b['c'][0], a['c'][1] - b['c'][1]) < 100: same, why = True, 'same name within 100 m'
        if same and (key(b) < key(a) or (a['type'] == 'node' and b['type'] != 'node')):
            dup_of.setdefault(a['ref'], (b['ref'], why))

out = []; cnt = Counter()
def flags_for(x):
    fl = []
    if x['d'] <= 150: fl.append('within_150m_of_boundary')
    if x['name'] is None: fl.append('unnamed')
    acc = x['tags'].get('access')
    if acc in RESTRICT: fl.append('access_restricted:' + acc)
    elif acc is None: fl.append('access_unspecified')
    if x['tags'].get('garden:type') in ('private', 'residential', 'communal'): fl.append('garden_private_type')
    return fl

for x in PG + parks:
    if not x['inside']: continue
    ed = containers(x, ED)
    if ed:
        x['edu'] = ed[0]
for x in PG:
    if x['inside']:
        pk = containers(x, parks); x['park'] = pk[0] if pk else None
for p in parks: p['pgs'] = []
for x in PG:
    if x.get('park'): x['park']['pgs'].append(x)

def centroid_ll(x): return list(ll(x['c']))
res_pg = {}
for x in PG:
    if not (x['inside'] or x['d'] <= 150): continue
    fl = flags_for(x); dec = 'candidate'; why = []
    if not x['inside']: dec = 'withheld'; why.append('outside Amadora boundary (within 150 m; neighbouring municipality)')
    if x['ref'] in dup_of: fl.append('duplicate'); dec = 'withheld'; why.append('duplicate of ' + dup_of[x['ref']][0] + ' (' + dup_of[x['ref']][1] + ')')
    if any(f.startswith('access_restricted') for f in fl): dec = 'withheld'; why.append('access tag restricts public use')
    acc = x['tags'].get('access')
    if x.get('edu') and acc not in ('yes', 'permissive', 'public'):
        fl.append('school_grounds'); dec = 'withheld'; why.append('inside ' + x['edu']['tags'].get('amenity', 'school') + ' grounds ' + x['edu']['ref'] + ', public access not stated')
    pk = x.get('park')
    if x['name'] is None and not (pk and pk['name']) and dec == 'candidate':
        dec = 'withheld'; why.append('unnamed and not inside a named park/garden')
    x['dec'], x['why'], x['fl'] = dec, why, fl
    out.append(dict(osm=x['ref'], kind='playground', name=x['name'], tags=x['tags'], centroid=centroid_ll(x),
                    containing_park=pk['ref'] if pk else None, containing_park_name=pk['name'] if pk else None,
                    flags=fl, decision=dec, reason='; '.join(why) or ('named playground' if x['name'] else 'unnamed, inside named park')))
# parks / gardens
for p in parks:
    if not (p['inside'] or p['d'] <= 150): continue
    live = [q for q in p['pgs'] if q.get('dec') == 'candidate']
    fl = flags_for(p); why = []; dec = 'candidate'
    if not p['inside']: dec = 'withheld'; why.append('outside Amadora boundary (within 150 m)')
    if not p['pgs']: dec = 'withheld'; why.append('no playground mapped inside (not evidence of none)')
    elif not live and dec == 'candidate': dec = 'withheld'; why.append('all contained playgrounds withheld')
    if any(f.startswith('access_restricted') or f == 'garden_private_type' for f in fl) and dec == 'candidate': dec = 'withheld'; why.append('access tag restricts public use')
    if p['name'] is None and dec == 'candidate': dec = 'withheld'; why.append('unnamed')
    if p.get('edu') and p['tags'].get('access') not in ('yes', 'permissive') and dec == 'candidate': fl.append('school_grounds'); dec = 'withheld'; why.append('inside school grounds')
    p['dec'] = dec
    out.append(dict(osm=p['ref'], kind=p['kind'], name=p['name'], tags=p['tags'], centroid=centroid_ll(p),
                    contained_playgrounds=[q['ref'] for q in p['pgs']], candidate_playgrounds=[q['ref'] for q in live],
                    flags=fl, decision=dec, reason='; '.join(why) or 'park/garden containing candidate playground(s)'))
# equipment-only points (not leisure=playground) inside boundary: informational
eqin = [x for x in EQ if x['inside']]
eq_unmatched = []
for e in eqin:
    if not containers(e, PG): eq_unmatched.append(e)
for e in eq_unmatched:
    pk = containers(e, parks)
    out.append(dict(osm=e['ref'], kind='equipment', name=e['name'], tags=e['tags'], centroid=centroid_ll(e),
                    containing_park=pk[0]['ref'] if pk else None, flags=['equipment_only'], decision='withheld',
                    reason='playground equipment tag without leisure=playground area; evidence only'))
out.sort(key=lambda r: (r['kind'], r['osm']))

pin = [x for x in PG if x['inside']]
S = dict(
  snapshot=snapshot,
  boundary_relation=D['boundary']['relation'], boundary_area_km2=round(B_area / 1e6, 2),
  playground_features_in_extract_bbox=len(PG), playgrounds_inside_boundary=len(pin),
  playgrounds_by_type=dict(Counter(x['type'] for x in pin)),
  playgrounds_outside_within_150m=sum(1 for x in PG if not x['inside'] and x['d'] <= 150),
  park_garden_in_bbox=len(parks), parks_inside=sum(1 for p in PK if p['inside']), gardens_inside=sum(1 for p in GA if p['inside']),
  duplicates_inside=sum(1 for x in pin if x['ref'] in dup_of),
  access_restricted=sum(1 for x in pin if any(f.startswith('access_restricted') for f in x['fl'])),
  access_unspecified=sum(1 for x in pin if 'access_unspecified' in x['fl']),
  access_explicit_yes=sum(1 for x in pin if x['tags'].get('access') in ('yes', 'permissive', 'public')),
  border_sites_playgrounds_inside=sum(1 for x in pin if x['d'] <= 150),
  school_grounds=sum(1 for x in pin if 'school_grounds' in x['fl']),
  unnamed_playgrounds=sum(1 for x in pin if x['name'] is None),
  unnamed_with_named_park=sum(1 for x in pin if x['name'] is None and x.get('park') and x['park']['name']),
  playgrounds_in_a_park_or_garden=sum(1 for x in pin if x.get('park')),
  parks_gardens_with_playground=sum(1 for p in parks if p['inside'] and p['pgs']),
  equipment_points_unmatched=len(eq_unmatched),
  candidates_playground=sum(1 for r in out if r['kind'] == 'playground' and r['decision'] == 'candidate'),
  candidates_park_garden=sum(1 for r in out if r['kind'] in ('park', 'garden') and r['decision'] == 'candidate'),
  withheld=dict(Counter(r['kind'] for r in out if r['decision'] == 'withheld')),
)
json.dump(dict(source='© OpenStreetMap contributors, ODbL 1.0', snapshot=snapshot, boundary_relation=S['boundary_relation'],
               note='Decisions are screening only. Centroids are not entrances. Not verified on the ground.', items=out),
          open(outdir + '/candidates.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(S, open(outdir + '/summary.json', 'w'), indent=1)
print(json.dumps(S, indent=1))
