#!/usr/bin/env python3
"""Zone shooting per past season for the shot-flow animation (data/zone_history_<league>.json).
Reads each player's season list from data/player_pages_<league>.json (career labels like '2022/2023') and asks the
player page of every season (season code x2223 in the URL). Polite: 2 s between requests, only players given
on the command line (ids) or, with --all, everyone. Existing seasons are kept (a finished season never changes)."""
import json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from update_player_pages import get, parse_player_page  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LABEL = re.compile(r'^(\d{4})/(\d{4})$')


def current_label(now=None):
    """The ongoing season's label ('2026/2027'): a season starts in August / September."""
    t = now or time.gmtime(); y = t.tm_year if t.tm_mon >= 8 else t.tm_year - 1
    return f'{y}/{y + 1}'


def split(ma):
    m = re.match(r'(\d+)/(\d+)', ma or '')
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--league=')), None)
    for league in ('men', 'women'):
        if only and league != only:
            continue
        pp = json.loads((ROOT / 'data' / f'player_pages_{league}.json').read_text(encoding='utf-8'))['players']
        path = ROOT / 'data' / f'zone_history_{league}.json'
        out = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'players': {}}
        cur = current_label() if '--current' in sys.argv else None  # --current: every player of the page data, and the ONGOING season is read again (finished seasons are kept)
        ids = [i for i in pp if '--all' in sys.argv or '--current' in sys.argv or i in args]
        for n, pid in enumerate(ids):
            if n % 3 == 2:
                path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')  # keep progress
            pl = pp[pid]
            known = pid in out['players']  # --current: a player that is already in the file only gets the ONGOING season read again; a new one gets every season
            ent = out['players'].setdefault(pid, {'name': pl['name'], 'seasons': {}})
            rows = [r for r in pl['career'].get('regular', []) if LABEL.match(r['label']) and int(r['label'][:4]) >= 2016]  # Hunbasket has no zone data before about 2017/18
            labels = sorted({r['label'] for r in rows})
            teams = {}
            for r in rows:
                teams[r['label']] = r.get('team') or teams.get(r['label'])  # a season with two clubs: the later row (the club he ended it at)
            for lab in labels:
                if cur and known and lab != cur:  # (without this the estimated / empty seasons of every player were asked again on every run: thousands of requests, hours)
                    continue
                if lab in ent['seasons'] and lab not in ent.get('est', []) and lab != cur:  # an estimated season is replaced as soon as real zone data exists
                    ent.setdefault('teams', {})[lab] = teams.get(lab)
                    continue
                code = 'x' + lab[2:4] + lab[7:9]
                url = re.sub(r'/x\d{4}/', f'/{code}/', pl['url'])
                try:
                    d = parse_player_page(get(url))
                except Exception as e:
                    print('skip', pid, lab, e); time.sleep(2); continue
                zs = [{'zone': z['zone'], 'made': split(z['made_att'])[0], 'att': split(z['made_att'])[1]} for z in d['zones']]
                if sum(z['att'] for z in zs):
                    ent['seasons'][lab] = zs; ent.setdefault('teams', {})[lab] = teams.get(lab); ent['est'] = [x for x in ent.get('est', []) if x != lab]
                print(pid, lab, sum(z['att'] for z in zs)); time.sleep(2)
        out['players'] = {k: v for k, v in out['players'].items() if v['seasons']}  # nobody without a single zone season stays in the file
        out['updated_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()); out['source'] = 'hunbasket.hu'
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == "__main__":
    main()
