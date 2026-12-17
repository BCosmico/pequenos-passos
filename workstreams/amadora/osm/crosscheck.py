"""Gap check between OSM candidates and the council directory slugs (names/ids only; no council text).
usage: python -I crosscheck.py candidates.json council_directory_refs.json -> gaps.json
"""
import sys, json, re, unicodedata
def norm(s):
    s = unicodedata.normalize('NFD', s.lower().replace('-', ' '))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return ' '.join(w for w in re.findall(r'[a-z0-9]+', s) if w not in {'parque','jardim','urbano','de','da','do','dos','das','e','infantil','a','o'})
items = json.load(open(sys.argv[1], encoding='utf-8'))['items']
council = json.load(open(sys.argv[2]))
osm_named = [(norm(i['name']), i) for i in items if i.get('name') and i['kind'] in ('park','garden','playground')]
res = []
for c in council:
    n = norm(c['slug'])
    hits = [i for k, i in osm_named if k and (k == n or k in n or n in k)]
    # also match by contained playground names
    res.append({'article': c['article'], 'slug': c['slug'], 'council_play_signal': c['council_play_signal'],
                'osm_name_matches': [{'osm': h['osm'], 'name': h['name'], 'kind': h['kind'], 'decision': h['decision'],
                                      'playgrounds': h.get('contained_playgrounds', [])} for h in hits]})
# Reviewed manual matches (name variants the automatic matcher misses; 'weak' = inferred from names only)
MANUAL = {'714': ['way/470077940'], '700': ['way/626853989', 'way/626853993'], '892': ['way/113045626']}
WEAK = {'892'}
byref = {i['osm']: i for i in items}
for r in res:
    for ref in MANUAL.get(r['article'], []):
        if ref in byref and not any(m['osm'] == ref for m in r['osm_name_matches']):
            i = byref[ref]; r['osm_name_matches'].append({'osm': ref, 'name': i['name'], 'kind': i['kind'], 'decision': i['decision'],
                'playgrounds': i.get('contained_playgrounds', []), 'manual': True, 'weak': r['article'] in WEAK})
    # false positives from the loose matcher: drop matches whose name does not really equal the council name
    if r['article'] in ('671',): r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'way/100444567']
    if r['article'] == '666': r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'way/100720308']
    if r['article'] == '699': r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'way/1092674267']
    if r['article'] == '9724': r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'way/1501117284']
    if r['article'] == '704': r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'relation/18108492']
    if r['article'] == '701': r['osm_name_matches'] = [m for m in r['osm_name_matches'] if m['osm'] == 'way/776510438']
used = {m['osm'] for r in res for m in r['osm_name_matches']}
osm_only = [{'osm': i['osm'], 'name': i['name']} for i in items if i['kind'] in ('park','garden') and i['decision']=='candidate' and i['osm'] not in used]
json.dump({'council_without_osm_name_match': [r for r in res if not r['osm_name_matches']],
           'council_with_match': [r for r in res if r['osm_name_matches']],
           'osm_candidate_parks_without_council_name_match': osm_only}, open('gaps.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
# Shortlist: named, candidate, with positive public evidence (explicit access=yes OR listed in council directory)
council_by_ref = {}
for r in res:
    for m in r['osm_name_matches']:
        council_by_ref.setdefault(m['osm'], []).append(r)
short = []
for i in items:
    if i['decision'] != 'candidate' or not i.get('name'): continue
    if i['kind'] == 'playground' and i.get('containing_park') and byref.get(i['containing_park'], {}).get('decision') == 'candidate': continue  # covered by the park entry
    cm = council_by_ref.get(i['osm'], [])
    acc = i['tags'].get('access')
    if i['kind'] in ('park', 'garden') and not i.get('candidate_playgrounds'): continue
    if not (acc in ('yes', 'permissive') or cm): continue
    short.append({'osm': i['osm'], 'name': i['name'], 'kind': i['kind'], 'centroid': i['centroid'],
        'candidate_playgrounds': i.get('candidate_playgrounds', [i['osm']] if i['kind']=='playground' else []),
        'osm_access_tag': acc, 'osm_tags': {k: v for k, v in i['tags'].items() if k in ('operator','opening_hours','wheelchair','surface','min_age','max_age','fee')},
        'flags': i['flags'], 'council_directory': [{'article': r['article'], 'slug': r['slug'], 'play_signal_from_text_screen_2026-12-16': r['council_play_signal'],
           'match': 'manual-weak' if any(m.get('weak') for m in r['osm_name_matches'] if m['osm']==i['osm']) else 'name'} for r in cm],
        'unknown': ['entrance','ages','shade','toilets','opening status']})
json.dump(short, open('shortlist.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('shortlist', len(short))
print('council', len(res), 'matched', sum(1 for r in res if r['osm_name_matches']))
