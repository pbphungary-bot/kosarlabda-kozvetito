#!/usr/bin/env python3
"""Team shooting zones per season for the shot-flow animation (data/zone_history_teams_<league>.json).
For every club of data/team_pages_<league>.json the team page of each season code (x1718 … x2627 in the URL) is asked; a season
the club did not play (or a page without zone data) is skipped. 2 s between requests; finished seasons are kept (the current one is refreshed).
Usage: update_zone_history_teams.py [--league=men|women]"""
import json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from update_team_pages import get, parse_team_page  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FIRST = 17  # season 2017/18 (code x1718)
_t = time.gmtime()
LAST = (_t.tm_year if _t.tm_mon >= 8 else _t.tm_year - 1) - 2000  # the ongoing season (2026/27 = code x2627); it is the one that is read again on every run


def split(ma):
    m = re.match(r'(\d+)/(\d+)', ma or '')
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)


def main():
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--league=')), None)
    for league in ('men', 'women'):
        if only and league != only:
            continue
        tp = json.loads((ROOT / 'data' / f'team_pages_{league}.json').read_text(encoding='utf-8'))['teams']
        path = ROOT / 'data' / f'zone_history_teams_{league}.json'
        out = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'teams': {}}
        for t in tp:
            ent = out['teams'].setdefault(t['club_id'], {'name': t['name'], 'seasons': {}})
            for y in range(FIRST, LAST + 1):
                lab = f'20{y}/20{y + 1}'
                if lab in ent['seasons'] and y != LAST:
                    continue
                url = re.sub(r'/x\d{4}/', f'/x{y}{y + 1}/', t['team_url'])
                try:
                    zs = parse_team_page(get(url))['zones']
                except Exception as e:  # the club did not play that season (404) or the page changed
                    print('skip', t['name'], lab, str(e)[:40]); time.sleep(2); continue
                zz = [{'zone': z['zone'], 'made': split(z['made_att'])[0], 'att': split(z['made_att'])[1]} for z in zs]
                if sum(z['att'] for z in zz):
                    ent['seasons'][lab] = zz
                print(t['name'], lab, sum(z['att'] for z in zz)); time.sleep(2)
            path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
        out['updated_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()); out['source'] = 'hunbasket.hu'
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == "__main__":
    main()
