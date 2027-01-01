#!/usr/bin/env python3
"""Fetch the photos approved in data/photos.json, crop them to 640 x 394 WebP and write public/img/photos (plan 013).

data/photos.json is the source of truth and this script never writes it. Originals are cached outside the repo,
so a rerun downloads nothing new. --offline builds from the cache only.
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

SIZE = (640, 394)
THUMB_WIDTH = 1280
MAX_FILE_BYTES = 60_000
MAX_TOTAL_BYTES = 4_000_000
QUALITIES = range(80, 19, -5)  # Detailed foliage can require stronger compression.
API = 'https://commons.wikimedia.org/w/api.php'
IMAGE_HOSTS = ('upload.wikimedia.org', 'thumb.wikimedia.org')  # originals, thumbnails
USER_AGENT = 'place-photo-importer/1.0'
PAUSE_SECONDS = 2.0
TRIES = 5
BATCH = 40
MAX_RETRY_WAIT = 600
MAX_DOWNLOAD_BYTES = 40 * 1024 * 1024
ID_RE = re.compile(r'^[a-z0-9-]+$')
LICENCE_INTRO = """# Photo credits

These photos were cropped and resized to 640 x 394 pixels. Each photo stays under the licence listed in its row.
CC BY-SA photos remain under the same licence after these changes.

"""


class PhotoError(Exception):
    pass


class Retry(Exception):
    """A transient failure (429, 503, maxlag, network). `delay` is the server's Retry-After in seconds, if any."""

    def __init__(self, message, delay=None):
        super().__init__(message)
        self.delay = delay


_last_request = {'at': None}


def pace():
    # One request at a time, PAUSE_SECONDS apart.
    if _last_request['at'] is not None:
        wait = _last_request['at'] + PAUSE_SECONDS - time.monotonic()
        if wait > 0:
            time.sleep(wait)
    _last_request['at'] = time.monotonic()


def retry_after(headers):
    value = headers.get('Retry-After') if headers is not None else None
    if value and value.strip().isdigit():
        return int(value)
    return None


def get(url):
    """One paced GET. Returns (body, final_url, headers). Raises Retry on 429, 503 and network errors."""
    pace()
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            body = response.read(MAX_DOWNLOAD_BYTES + 1)
            final = response.geturl()
            headers = response.headers
    except urllib.error.HTTPError as err:
        if err.code in (429, 503):
            raise Retry(f'HTTP {err.code}', retry_after(err.headers)) from None
        raise PhotoError(f'HTTP {err.code} for {url}') from None
    except (urllib.error.URLError, TimeoutError) as err:
        raise Retry(f'network error: {err}') from None
    if len(body) > MAX_DOWNLOAD_BYTES:
        raise PhotoError(f'response too large: {url}')
    return body, final, headers


def fetch(what, action):
    """Run action() with up to TRIES attempts, waiting as the server asks (or 4, 8, 16, 32 s)."""
    for attempt in range(1, TRIES + 1):
        try:
            return action()
        except Retry as err:
            if attempt == TRIES:
                raise PhotoError(f'{what}: giving up after {TRIES} tries ({err})') from None
            delay = err.delay if err.delay is not None else min(60, 4 * 2 ** (attempt - 1))
            if delay > MAX_RETRY_WAIT:
                raise PhotoError(f'{what}: server asked to wait {delay} s') from None
            print(f'  {what}: {err}; waiting {delay} s', file=sys.stderr)
            time.sleep(delay)
    raise AssertionError('unreachable')


def api_query(titles):
    params = {
        'action': 'query', 'prop': 'imageinfo', 'iiprop': 'url|size|mime|sha1',
        'iiurlwidth': THUMB_WIDTH, 'format': 'json', 'maxlag': 5, 'titles': '|'.join(titles),
    }
    url = API + '?' + urllib.parse.urlencode(params)

    def attempt():
        body, _, headers = get(url)
        try:
            data = json.loads(body.decode('utf-8'))
        except ValueError:
            raise PhotoError('Commons API did not return JSON') from None
        error = data.get('error')
        if isinstance(error, dict) and error.get('code') == 'maxlag':
            raise Retry('server lagging (maxlag)', retry_after(headers) or 5)
        if error:
            raise PhotoError(f"Commons API error: {error.get('code')}")
        return data

    return fetch('API request', attempt)


def _key(title):
    return title.replace('_', ' ')


def match_imageinfo(titles, data):
    """Map each requested "File:..." title to its imageinfo, following the API's normalisation and redirects."""
    query = data.get('query') or {}
    normalized = {n['from']: n['to'] for n in query.get('normalized', [])}
    redirects = {r['from']: r['to'] for r in query.get('redirects', [])}
    pages = {}
    for page in (query.get('pages') or {}).values():
        if 'missing' in page or 'invalid' in page:
            continue
        infos = page.get('imageinfo') or []
        if infos:
            pages[_key(page['title'])] = infos[0]
    matched = {}
    for title in titles:
        name = normalized.get(title, title)
        name = redirects.get(name, name)
        info = pages.get(_key(name))
        if info is None:
            raise PhotoError(f'Commons has no image for {title}')
        matched[title] = info
    return matched


def check_image_url(url):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != 'https' or parts.hostname not in IMAGE_HOSTS:
        raise PhotoError(f'refusing a non-Wikimedia image URL: {url}')


def image_url(info, title):
    mime = info.get('mime') or ''
    if not mime.startswith('image/') or mime == 'image/svg+xml':
        raise PhotoError(f'{title}: not a raster image ({mime or "no type"})')
    if info.get('width', 0) < THUMB_WIDTH:
        url = info.get('url')  # the original is narrower than the thumbnail
    else:
        url = info.get('thumburl')
    if not url:
        raise PhotoError(f'{title}: Commons gave no download URL')
    check_image_url(url)
    return url


def cache_path(cache, file_name):
    return cache / (hashlib.sha256(file_name.encode('utf-8')).hexdigest() + '.img')


def download(title, info, path):
    url = image_url(info, title)

    def attempt():
        body, final, _ = get(url)
        check_image_url(final)  # redirects must stay on Wikimedia
        return body

    body = fetch(f'download {title}', attempt)
    try:
        with Image.open(io.BytesIO(body)) as image:
            image.verify()
    except Exception:
        raise PhotoError(f'{title}: the download is not a readable image') from None
    # Write under a temporary name, so an interrupted download never looks cached.
    tmp = path.with_name(path.name + '.part')
    try:
        tmp.write_bytes(body)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def fetch_missing(cache, files):
    missing = [f for f in files if not cache_path(cache, f).is_file()]
    for start in range(0, len(missing), BATCH):
        chunk = missing[start:start + BATCH]
        titles = ['File:' + f for f in chunk]
        infos = match_imageinfo(titles, api_query(titles))
        for file_name, title in zip(chunk, titles):
            download(file_name, infos[title], cache_path(cache, file_name))
            print(f'downloaded {file_name}')


def render(source, focus):
    """WebP bytes for one photo: orientation applied, cropped around focus to SIZE, within MAX_FILE_BYTES."""
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened)
        if image.width < SIZE[0] or image.height < SIZE[1]:
            raise PhotoError(f'{source.name}: {image.width} x {image.height} is smaller than 640 x 394')
        rgb = image.convert('RGB')
    fitted = ImageOps.fit(rgb, SIZE, method=Image.Resampling.LANCZOS, centering=focus)
    # A fresh image drops any metadata carried by the source.
    clean = Image.frombytes('RGB', fitted.size, fitted.tobytes())
    for quality in QUALITIES:
        buffer = io.BytesIO()
        clean.save(buffer, 'WEBP', quality=quality, method=6)
        if len(buffer.getvalue()) <= MAX_FILE_BYTES:
            return buffer.getvalue()
    raise PhotoError(f'{source.name}: still over {MAX_FILE_BYTES} bytes at quality {QUALITIES[-1]}')


def parse_focus(value, pid):
    ok = isinstance(value, list) and len(value) == 2 and all(
        isinstance(n, (int, float)) and not isinstance(n, bool) and 0 <= n <= 1 for n in value)
    if not ok:
        raise PhotoError(f'photo "{pid}": focus must be two numbers from 0 to 1')
    return tuple(float(n) for n in value)


def table_cell(value):
    text = str(value).replace('\r\n', ' ').replace('\r', ' ').replace('\n', ' ')
    return text.replace('|', '\\|')


def licence_markdown(photos):
    rows = ['| File | Title | Author | Licence | Source | Year |', '| --- | --- | --- | --- | --- | --- |']
    for pid in sorted(photos):
        p = photos[pid]
        taken = p.get('taken')
        rows.append('| ' + ' | '.join([
            table_cell(f'{pid}.webp'),
            table_cell(p['file']),
            table_cell(p.get('author') or 'Not stated'),
            f"[{table_cell(p['licence'])}]({p['licenceUrl']})",
            f"[Commons](<{p['source']}>)",  # file names may contain parentheses
            table_cell(taken[:4] if taken else 'Unknown'),
        ]) + ' |')
    return LICENCE_INTRO + '\n'.join(rows) + '\n'


def write_file(path, data):
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_bytes(data)
    os.replace(tmp, path)


def run(root, cache, offline):
    doc = json.loads((root / 'data' / 'photos.json').read_text(encoding='utf-8'))
    if not isinstance(doc, dict) or doc.get('schema') != 1 or not isinstance(doc.get('photos'), dict):
        raise PhotoError('data/photos.json: expected schema 1 with a photos object')
    photos = doc['photos']
    for pid, p in photos.items():
        if not ID_RE.match(pid) or not isinstance(p, dict) or not isinstance(p.get('file'), str):
            raise PhotoError(f'photo "{pid}": needs an ID matching {ID_RE.pattern} and a file name')
    files = sorted({p['file'] for p in photos.values()})

    if offline:
        missing = [f for f in files if not cache_path(cache, f).is_file()]
        if missing:
            raise PhotoError('offline: not in the cache: ' + ', '.join(missing))
    else:
        cache.mkdir(parents=True, exist_ok=True)
        fetch_missing(cache, files)

    rendered = {}
    for pid in sorted(photos):
        p = photos[pid]
        rendered[pid] = render(cache_path(cache, p['file']), parse_focus(p.get('focus'), pid))
        print(f'processed {pid}')
    total = sum(len(data) for data in rendered.values())
    if total > MAX_TOTAL_BYTES:
        raise PhotoError(f'photos total {total} bytes, over {MAX_TOTAL_BYTES}')

    # Every image is ready, so public/ changes only from here on.
    out = root / 'public' / 'img' / 'photos'
    out.mkdir(parents=True, exist_ok=True)
    for pid, data in rendered.items():
        write_file(out / f'{pid}.webp', data)
    keep = {f'{pid}.webp' for pid in photos}
    for stale in out.glob('*.webp'):
        if stale.name not in keep:
            stale.unlink()
    write_file(out / 'LICENCE.md', licence_markdown(photos).encode('utf-8'))
    print(f'wrote {len(rendered)} photos, {total} bytes')


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='replace')
    parser = argparse.ArgumentParser(description='Build public/img/photos from data/photos.json.')
    parser.add_argument('--cache', required=True, type=Path, help='download cache folder, outside the repo')
    parser.add_argument('--offline', action='store_true', help='use only the cache; fail if a file is missing')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parent.parent,
                        help='repository root (default: this repository)')
    args = parser.parse_args(argv)
    root = args.root.resolve()
    cache = args.cache.resolve()
    try:
        if cache == root or root in cache.parents:
            raise PhotoError('--cache must be outside the repository')
        run(root, cache, args.offline)
    except Exception as err:  # any failure: say what happened, write nothing more, exit 1
        print(f'error: {err}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
