#!/usr/bin/env python3
"""Hunbasket partner logos for the shot-flow animation's LED boards (graphics/assets/partners/web/ + partners.web.json).
Reads the "Partnereink" block of https://hunbasket.hu/ (plus the Hunbasket logo itself) and stores every logo as a PNG of at most 480 px.
Used with the owner's permission (2026-12-04: "we can use Hunbasket and all its partners"). Run by hand when the partner list changes."""
import io, json, re, sys, urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlparse
sys.path.insert(0, str(Path(__file__).parent))
from update_player_pages import get  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'graphics' / 'assets' / 'partners' / 'web'  # the web-sized logos of the Hunbasket page; the boards use the owner's own files (prepare_partners.py)
BASE = 'https://hunbasket.hu/'


def fetch_bytes(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; kosarlabda-kozvetito logo sync; polite)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


LABELS = {'Hunbasket': 'Hunbasket', 'tippmixpro.hu': 'Tippmix Pro', 'wing.hu': 'Wing', 'kh.hu': 'K&H', 'snickersmagyarorszag': 'Snickers', 'erstebank.hu': 'Erste Bank', 'leier.eu': 'Leier', 'volkswagen.hu': 'Volkswagen', 'ursa.hu': 'URSA', 'teva.hu': 'Teva', 'market.hu': 'Market', 'lakeside.accenthotels.com': 'Lakeside (Accent Hotels)', 'mol.hu': 'MOL', 'vantagetowers.com': 'Vantage Towers', 'cib.hu': 'CIB', 'totisport.hu': 'Totisport', 'masusz.hu': 'masusz.hu', 'sportmerchandise.hu': 'Sport Merchandise', 'telekom.hu': 'Telekom'}  # display names for the tick list


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    html = get(BASE)
    seg = html[html.find('home-logos'):][:30000]
    found = [('Hunbasket', BASE, urljoin(BASE, '/img/hunbaskettv_logo_2.png'))]
    for m in re.finditer(r'<a[^>]*href="([^"]*)"[^>]*>\s*<img[^>]*src="([^"]*sponsors[^"]*)"', seg):
        u = urlparse(m.group(1)); host = u.netloc.replace('www.', '') or m.group(1)
        if host == 'facebook.com': host = u.path.strip('/').split('/')[-1] or host  # a partner that only has a Facebook page (Snickers)
        found.append((host, m.group(1), urljoin(BASE, m.group(2))))
    out = []
    for i, (name, link, src) in enumerate(found):
        try:
            im = Image.open(io.BytesIO(fetch_bytes(src))).convert('RGBA')
        except Exception as e:
            print('skip', name, e); continue
        for corner in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)):  # a logo on an opaque white background: the white that touches the border becomes transparent (the LED boards are black)
            r, g, b, al = im.getpixel(corner)
            if al > 250 and min(r, g, b) > 235:
                ImageDraw.floodfill(im, corner, (0, 0, 0, 0), thresh=40)
        bbox = im.getchannel('A').getbbox() or (0, 0) + im.size
        im = im.crop(bbox)  # trim the empty margin
        k = min(1, 480 / max(im.size)); im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        fn = f'{i:02d}-{re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")}.png'
        im.save(OUT / fn, optimize=True)
        out.append({'name': LABELS.get(name, name), 'link': link, 'file': fn, 'w': im.width, 'h': im.height})
        print(fn, im.size)
    (OUT / 'partners.web.json').write_text(json.dumps({'source': BASE, 'partners': out}, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
