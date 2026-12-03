#!/usr/bin/env python3
"""Players of PAST seasons (not in today's rosters) for the shot-flow animation: their zone history goes into data/zone_history_<league>.json
next to the current players. Step 1: the roster of every club's past-season team page (x1718 … x2526) gives the players and a player-page URL;
step 2: for every player not yet in the file the career table gives the seasons, and each season's player page the zones (as update_zone_history.py).
2 s between requests; progress is saved after every player. Usage: update_zone_history_alumni.py [--league=men|women]"""
import json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from update_team_pages import get as get_team, parse_team_page  # noqa: E402
from update_player_pages import get, parse_player_page  # noqa: E402
from update_zone_history import split  # noqa: E402  (importing runs nothing: main() is guarded there)

ROOT = Path(__file__).resolve().parent.parent
LABEL = re.compile(r'^(\d{4})/(\d{4})$')


def roster_players(league):
    """pid → {name, url (of the newest season seen)} from the past-season team pages."""
    cache = ROOT / 'data' / f'.alumni_roster_{league}.json'  # working file, not committed (gitignored below if needed)
    found = json.loads(cache.read_text(encoding='utf-8')) if cache.exists() else {'done': [], 'players': {}}
    tp = json.loads((ROOT / 'data' / f'team_pages_{league}.json').read_text(encoding='utf-8'))['teams']
    for t in tp:
        for y in range(17, 26):
            key = f"{t['club_id']}:{y}"
            if key in found['done']:
                continue
            url = re.sub(r'/x\d{4}/', f'/x{y}{y + 1}/', t['team_url'])
            try:
                for p in parse_team_page(get_team(url))['roster']:
                    m = re.search(r'/([A-Z]\d+)/', p.get('url') or '')
                    if m:
                        found['players'][m.group(1)] = {'name': p['name'], 'url': p['url'], 'y': y}
            except Exception as e:
                print('skip team', t['name'], y, str(e)[:40])
            found['done'].append(key); cache.write_text(json.dumps(found, ensure_ascii=False), encoding='utf-8'); time.sleep(2)
    return found['players']


def main():
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--league=')), None)
    for league in ('men', 'women'):
        if only and league != only:
            continue
        players = roster_players(league)
        path = ROOT / 'data' / f'zone_history_{league}.json'
        out = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'players': {}}
        chk = ROOT / 'data' / f'.alumni_roster_{league}_checked.json'  # players already looked at (also those without zone data), so a restart does not repeat them
        checked = set(json.loads(chk.read_text(encoding='utf-8'))) if chk.exists() else set()
        todo = [(pid, p) for pid, p in players.items() if pid not in out['players'] and pid not in checked]
        print(league, len(players), 'in past rosters,', len(todo), 'new')
        for pid, p in todo:
            try:
                d = parse_player_page(get(p['url'])); time.sleep(2)
            except Exception as e:
                print('skip', pid, str(e)[:40]); time.sleep(2); continue
            rows = [r for r in d['career'].get('regular', []) if LABEL.match(r['label']) and int(r['label'][:4]) >= 2016]
            teams = {}
            for r in rows:
                teams[r['label']] = r.get('team') or teams.get(r['label'])
            ent = {'name': p['name'], 'seasons': {}, 'teams': {}}
            for lab in sorted(teams):
                code = 'x' + lab[2:4] + lab[7:9]
                try:
                    zs = parse_player_page(get(re.sub(r'/x\d{4}/', f'/{code}/', p['url'])))['zones']
                except Exception as e:
                    print('skip', pid, lab, str(e)[:40]); time.sleep(2); continue
                zz = [{'zone': z['zone'], 'made': split(z['made_att'])[0], 'att': split(z['made_att'])[1]} for z in zs]
                if sum(z['att'] for z in zz):
                    ent['seasons'][lab] = zz; ent['teams'][lab] = teams[lab]
                time.sleep(2)
            if ent['seasons']:
                out['players'][pid] = ent
            print(pid, p['name'], len(ent['seasons']))
            checked.add(pid); chk.write_text(json.dumps(sorted(checked)), encoding='utf-8')
            out['updated_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()); out['source'] = 'hunbasket.hu'
            path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == "__main__":
    main()
