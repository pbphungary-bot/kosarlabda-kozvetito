#!/usr/bin/env python3
"""LED-board logos of the shot-flow animation from the owner's own files (graphics/assets/partners/*.png, uploaded 2026-12-04).
Each source is trimmed to its visible pixels and scaled to at most 640 px wide into graphics/assets/partners/board/, and
graphics/assets/partners/partners.json (what the page reads) is written. The originals are never changed. Add a logo = add
its file to the folder and one line to PARTNERS, then run this script."""
import json, re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / 'graphics' / 'assets' / 'partners'
# display name, source file in the folder (the owner's names)
PARTNERS = [
    ('Hunbasket', 'HUNBASKET_logo_hor_white_01.png'),
    ('Tippmix', 'Tippmix-logo6 másolat.png'),
    ('Telekom', 'Deutsche_Telekom_2022.svg.png'),
    ('Best Western', 'best western.png'),
    ('Market', 'market_logo-w másolat.png'),
    ('MOL', 'mol log másolat.png'),
    ('Teva', 'teva png.png'),
    ('Totisport', 'TotiSport másolat.png'),
]


def main():
    (DIR / 'board').mkdir(exist_ok=True)
    out = []
    for name, src in PARTNERS:
        im = Image.open(DIR / src).convert('RGBA')
        bbox = im.getchannel('A').getbbox()
        if bbox:
            im = im.crop(bbox)
        k = min(1, 640 / im.width)
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        fn = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') + '.png'
        im.save(DIR / 'board' / fn, optimize=True)
        out.append({'name': name, 'file': 'board/' + fn, 'w': im.width, 'h': im.height})
        print(name, im.size)
    (DIR / 'partners.json').write_text(json.dumps({'source': 'owner files', 'partners': out}, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
