"""Screen websites: robots.txt, terms of use, events page, machine-readable signals.
Usage: python probe.py targets.json out.json   (targets: {"name": ["url", ...]})
Honest client, no disguise, at most ~9 requests per site, sequential per site.
"""
import json, re, html, sys, subprocess, urllib.robotparser
from urllib.parse import urljoin, urlparse
from concurrent.futures import ThreadPoolExecutor

UA = 'pequenos-passos-research'
CURL = 'C:/Windows/System32/curl.exe'


def get(url, t=20):
    try:
        p = subprocess.run([CURL, '-sSL', '--compressed', '--max-time', str(t), '--max-redirs', '6', '-b', '', '-A', UA,
                            '--max-filesize', '4000000', '-w', '\n__M__%{http_code} %{url_effective}', url],
                           capture_output=True, timeout=t + 10)
    except Exception as e:
        return 0, url, '', str(e)[:80]
    raw = p.stdout
    try:
        s = raw.decode('utf-8')
    except UnicodeDecodeError:
        s = raw.decode('latin-1')
    body, _, meta = s.rpartition('\n__M__')
    parts = meta.split(' ', 1)
    code = int(parts[0]) if parts and parts[0].isdigit() else 0
    final = parts[1].strip() if len(parts) > 1 else url
    err = p.stderr.decode('utf-8', 'replace')[:80] if p.returncode else ''
    return code, final, body if code else '', err


def text(b):
    b = re.sub(r'(?is)<(script|style|noscript).*?</\1>', ' ', b)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', b)))


def links(b, base):
    out = []
    for href, label in re.findall(r'(?is)<a\b[^>]*?href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', b):
        label = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', label))).strip()
        u = urljoin(base, html.unescape(href.strip()))
        if u.startswith('http'):
            out.append((u, label[:80]))
    return out


def same_site(u, base):
    a, b = urlparse(u).netloc.replace('www.', ''), urlparse(base).netloc.replace('www.', '')
    return a == b or a.endswith('.' + b) or b.endswith('.' + a)


BAN = r'(?:vedad[oa]s?|proibid[oa]s?|pro[ií]be(?:-se)?|n[ãa]o (?:é|e|são) permitid[oa]s?|interdit[oa]s?|n[ãa]o (?:pode|podem|deve|devem|poder[áa]|poder[ãa]o)|sem (?:a )?(?:pr[ée]via )?(?:e )?(?:expressa )?autoriza[çc][ãa]o)'
AUTO = r'(?:rob[ôo]ts?|rob[ôo]s|meios autom[áa]tic|autom[áa]tic[oa]s? (?:de )?(?:extra|recolha)|forma autom|scrap|crawl|spider|data ?min|prospe[çc][ãa]o de (?:textos|dados))'
REUSE = r'(?:reprodu|c[óo]pia|copiad|reutiliza|redistribu|distribui[çc]|extra[cç][ãa]o|extra[íi]d|republic|fins comerciais|utiliza[çc][ãa]o comercial|transcri)'
KID = r'(?i)crian[çc]as?|beb[ée]s?|infantil|fam[íi]lias?|mi[úu]dos|pequen[oa]s artistas'


def hits(t, a, b, span=220):
    found = []
    for rx in (a + r'[^.]{0,%d}?' % span + b, b + r'[^.]{0,%d}?' % span + a):
        for m in re.finditer(rx, t, re.I):
            found.append(t[max(0, m.start() - 80):m.end() + 80])
            if len(found) >= 2:
                return found
    return found


def probe(item):
    name, url = item
    r = {'name': name, 'url': url}
    base = url.rstrip('/') + '/'
    code, final, body, err = get(urljoin(base, '/robots.txt'), 15)
    rp = None
    if code == 200 and not body.lstrip().startswith('<'):
        rp = urllib.robotparser.RobotFileParser()
        rp.parse(body.splitlines())
    r['robots'] = code

    def allowed(u):
        return rp is None or not same_site(u, base) or rp.can_fetch(UA, u)

    if not allowed(base):
        r['verdict_access'] = 'robots-disallow'
        return r
    code, final, home, err = get(url, 25)
    if not home and url.startswith('https://'):
        code, final, home, err = get('http://' + url[8:], 20)
    r.update(status=code, final=final, err=err)
    if code >= 400 or code == 0 or len(home) < 500:
        r['verdict_access'] = 'refused' if code in (401, 403, 429) else 'unreachable'
        return r
    r['verdict_access'] = 'ok'
    low = home.lower()
    r['platform'] = [k for k, s in [('wordpress', 'wp-content'), ('wiremaze', 'wiremaze'), ('joomla', 'joomla'),
                                     ('drupal', 'drupal'), ('liferay', 'liferay'), ('wix', 'wixstatic')] if s in low]
    ls = links(home, final)

    # terms of use
    tc = []
    for u, label in ls:
        s = (u + ' ' + label).lower()
        if re.search(r'termos|condi[cç][oõ]es|condicoes|aviso.?legal|avisos.?legais|informa[cç][aã]o.?legal|direitos.?de.?autor|propriedade.?intelectual|ficha.?t[eé]cnica', s) \
                and not re.search(r'concurso|venda|bilhet|candidatura|procedimento|contrata', s):
            score = 0 if re.search(r'termos|utiliza|aviso.?legal', s) else 1
            tc.append((score, u))
    seen, terms = set(), []
    for _, u in sorted(tc):
        if u not in seen:
            seen.add(u)
            terms.append(u)
    auto, reuse, read = [], [], []
    for u in terms[:2]:
        if not allowed(u):
            continue
        c, f, b, _ = get(u)
        if c == 200 and len(b) > 500:
            t = text(b)
            read.append(f)
            auto += hits(t, BAN, AUTO)
            reuse += hits(t, BAN, REUSE)
    th = text(home)
    r['terms_read'] = read
    r['ban_auto'] = auto[:2]
    r['ban_reuse'] = reuse[:2]
    r['rights_reserved'] = bool(re.search(r'(?i)todos os direitos reservados|all rights reserved', th))

    # events page
    ag = []
    for u, label in ls:
        if not same_site(u, final):
            if not re.search(r'agenda|cultur', urlparse(u).netloc, re.I):
                continue
        s = (label + ' ' + urlparse(u).path + ' ' + urlparse(u).netloc).lower()
        if re.search(r'agenda|eventos|programa[cç][aã]o', s) and not re.search(r'agenda.?(21|2030|xxi|digital|local)|reuni|assembleia|\.pdf', s):
            score = 0 if 'agenda' in s else 1
            ag.append((score, len(u), u))
    page, pageurl = home, final
    for _, _, u in sorted(ag)[:2]:
        if not allowed(u):
            r['agenda_robots_blocked'] = u
            continue
        c, f, b, _ = get(u)
        if c == 200 and len(b) > 1000:
            page, pageurl = b, f
            r['agenda'] = f
            break
    pt = text(page)
    r['kid_words'] = len(re.findall(KID, pt))
    feeds = []
    if re.search(r'"@type"\s*:\s*\[?\s*"(?:\w*Event|Festival)"', page):
        feeds.append('jsonld')
    if re.search(r'schema\.org/\w*Event', page):
        feeds.append('microdata')
    if re.search(r'(?i)href=["\'][^"\']*(?:\.ics\b|ical=|webcal:)', page):
        feeds.append('ical')
    if re.search(r'(?i)type=["\']application/(?:rss|atom)\+xml', page):
        feeds.append('rss')
    if 'wordpress' in r['platform']:
        u = urljoin(pageurl, '/wp-json/tribe/events/v1/events?per_page=1')
        if allowed(u):
            c, f, b, _ = get(u, 15)
            if c == 200 and '"events"' in b:
                feeds.append('tribe-api')
    r['feeds'] = feeds
    return r


def main():
    targets = json.load(open(sys.argv[1], encoding='utf-8'))
    items = [(n, u) for n, us in targets.items() for u in (us[:1] if len(us) < 2 or len({urlparse(x).netloc.replace('www.', '') for x in us}) < 2 else us[:2])]
    out = []
    def safe(it):
        try:
            return probe(it)
        except Exception as e:
            return {'name': it[0], 'url': it[1], 'verdict_access': 'error', 'err': str(e)[:120]}
    with ThreadPoolExecutor(24) as ex:
        for i, r in enumerate(ex.map(safe, items), 1):
            out.append(r)
            if i % 25 == 0:
                print(i, '/', len(items), flush=True)
                json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('done', len(out))


main()
