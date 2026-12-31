#!/usr/bin/env python3
"""Youth partner strip (owner 2026-12-27: "the competition's own wide badge (LOGO_COLOR_FINAL) · Play By Play – no Hunbasket logo, no Tippmix").
Renders the owner's vector badge PDFs (logos/<folder>/LOGO_COLOR_FINAL*.pdf, read-only) to transparent PNG with pdftocairo and composes, per competition,
graphics/assets/youth/badge-<code>.png (the badge alone, trimmed) and strip-<code>.png (badge | Play By Play, the picture the studio's "Logósor" tick shows).
Needs poppler (pdftocairo) and pillow. Run by hand when a badge changes: python3 scripts/youth_badges.py [--only <code>]"""
import argparse, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'graphics' / 'assets' / 'youth'
PBP = ROOT / 'graphics' / 'assets' / 'partners' / 'board' / 'playbyplay.png'
BADGES = {  # competition code -> the owner's wide badge
    'hunu14': 'logos/U14_fiu/LOGO_COLOR_FINAL.pdf', 'whunu14': 'logos/U14_leany/LOGO_COLOR_FINAL.pdf',
    'hunu16': 'logos/U16_fiu/LOGO_COLOR_FINAL.pdf', 'whunu16': 'logos/U16_leany/LOGO_COLOR_FINAL.pdf',
    'whunu18': 'logos/U18_leany/LOGO_COLOR_FINAL.pdf', 'hunu18': 'logos/U19_fiu/LOGO_COLOR_u19_final.pdf',
    'hunu20_ply': 'logos/U21/U21_LOGO_COLOR_FINAL.pdf',
}
BADGE_H, PBP_H, GAP = 220, 170, 70  # strip pixels: the badge is the star, Play By Play beside it


def render(pdf):
    with tempfile.TemporaryDirectory() as d:
        base = Path(d) / 'b'
        subprocess.run(['pdftocairo', '-png', '-transp', '-singlefile', '-r', '220', str(pdf), str(base)], check=True)
        return Image.open(f'{base}.png').convert('RGBA')


def make(code, pdf):
    im = render(ROOT / pdf)
    im = im.crop(im.split()[3].getbbox())
    badge = im.resize((round(im.width * BADGE_H / im.height), BADGE_H), Image.LANCZOS)
    badge.save(OUT / f'badge-{code}.png', optimize=True)
    pbp = Image.open(PBP).convert('RGBA')
    pbp = pbp.resize((round(pbp.width * PBP_H / pbp.height), PBP_H), Image.LANCZOS)
    strip = Image.new('RGBA', (badge.width + GAP + pbp.width, BADGE_H), (0, 0, 0, 0))
    strip.alpha_composite(badge, (0, 0)); strip.alpha_composite(pbp, (badge.width + GAP, (BADGE_H - PBP_H) // 2))
    strip.save(OUT / f'strip-{code}.png', optimize=True)
    return strip.size


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only')
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for code, pdf in BADGES.items():
        if args.only and args.only != code: continue
        print(code, make(code, pdf))
    return 0


if __name__ == '__main__':
    sys.exit(main())
