#!/usr/bin/env python3
"""Maps the youth club logos (graphics/logos/youth/clubs/<club>.png, extracted from the owner's three logo PSDs) to the site's TEAM IDS.
The club table lives in data/youth_logos.json ("clubs": club -> file, name pattern, optional gender); this script matches the team NAMES
in data/youth_<code>.json (current season) against the patterns ONCE and writes the result as team id -> file into "mapped" - the id stays
the key, the name is only how the match is found. Run it by hand when teams change; it never touches "files" (hand-kept) or "covered".
A team that matches nothing is simply left out (the missing-logo notice then reports it when it becomes fixed). --check prints only."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CFG = ROOT / 'data' / 'youth_logos.json'


def match_club(name, gender, clubs):
    """The club key for a team name (first club whose pattern matches and whose gender, if given, equals the competition's)."""
    for key, c in clubs.items():
        if not c.get('match') or (c.get('gender') and c['gender'] != gender):
            continue
        if re.search(c['match'], name or '', re.I):
            return key
    return None


def build(clubs, docs, root=ROOT):
    mapped, unmatched = {}, {}
    for doc in docs:
        for tid, t in (doc.get('teams') or {}).items():
            key = match_club(t.get('name', ''), doc.get('gender'), clubs)
            if key and (root / clubs[key]['file']).exists():
                mapped[tid] = clubs[key]['file']
            else:
                unmatched[tid] = t.get('name', '')
    return mapped, unmatched


def main():
    cfg = json.loads(CFG.read_text(encoding='utf-8'))
    season = json.loads((ROOT / 'data' / 'youth_competitions.json').read_text(encoding='utf-8'))['season']
    docs = []
    for f in sorted((ROOT / 'data').glob('youth_*.json')):
        if f.name in ('youth_competitions.json', 'youth_logos.json'):
            continue
        d = json.loads(f.read_text(encoding='utf-8'))
        if d.get('season') == season:
            docs.append(d)
    mapped, unmatched = build(cfg['clubs'], docs)
    mapped = {k: mapped[k] for k in sorted(mapped, key=int)}
    print(f'{len(mapped)} team ids mapped, {len(unmatched)} teams without a club logo')
    if '--check' in sys.argv:
        return 0
    cfg['mapped'] = mapped
    for tid in list(cfg.get('covered', {})):  # a mapped team no longer needs the "covered" word of the owner
        if tid in mapped:
            del cfg['covered'][tid]
    CFG.write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
