#!/usr/bin/env python3
"""Youth competitions: team statistics per phase (player + team TOTALS), squads, head coach and hall, from the mkosz.hu team pages.
Real data only (a value the page does not have stays null); a team that cannot be read keeps its old entry.

Per team: the team page (squad, coach, hall) + the statistics page (it lists the phases the team has statistics in, `select#phase-filter`)
+ one statistics page per phase (table "Összes" = the totals; the "Összesen" row = the team total). The per-game averages are NOT taken from the
site (its "Átlag" total row is all zeros, docs/youth.md section 2): the studio computes them from the totals, percentages from the summed makes / attempts.
Output: data/youth_stats_<code>.json (written only when something changed, `checked` heartbeat like update_youth.py).
One request every 1.5 s. Only the teams that are QUALIFIED FOR SURE for the A final are read (owner 2026-12-30: "only the teams that are qualified for sure,
not each team's database per age and sex category"): the fixed spots of the fixed-or-open view (scripts/youth_fixed.mjs, needs node); --all = the main table's teams."""
import argparse, json, re, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
CONFIG = DATA / 'youth_competitions.json'
BASE = 'https://mkosz.hu'
USER_AGENT = 'Mozilla/5.0 (compatible; BasketballDashboard/1.0; youth stats collector)'
REQUEST_GAP = 1.5
HEARTBEAT = timedelta(hours=24)
# the 27 numbers after the player name in a statistics row (header: M. K. P. | Közeli S K % | Középtávoli S K % | Távoli S K % | Büntető S K % | Lepattanó V T Ö | Labda SZ EL | Fault SA KI | Gp | Blokk SA KA | VAL | Idő)
COLS = ['m', 'k', 'p', 'c_s', 'c_k', 'c_pct', 'mid_s', 'mid_k', 'mid_pct', 'far_s', 'far_k', 'far_pct', 'ft_s', 'ft_k', 'ft_pct',
        'reb_d', 'reb_o', 'reb', 'stl', 'tov', 'pf', 'fd', 'ast', 'blk', 'blka', 'val', 'min']
# qualifier phases are not read by default (hundreds of teams the finals never see)
QUALIFIER = re.compile(r'^(Előselejtező|Selejtező|Regionális|Kiemelt Regionális)', re.I)


def clean(x):
    return re.sub(r'\s+', ' ', (x or '').replace('\xa0', ' ')).strip()


def num(x):
    x = clean(x).replace(',', '.')
    try:
        return float(x) if '.' in x else int(x)
    except ValueError:
        return None


def parse_phase_options(html):
    """[{'id', 'name'}] of the phases a team has statistics in (select#phase-filter; the value is the page address)."""
    soup = BeautifulSoup(html, 'html.parser')
    out = []
    for o in soup.select('select#phase-filter option'):
        m = re.search(r'/(\d+)/?$', o.get('value') or '')
        if m:
            out.append({'id': m.group(1), 'name': clean(o.get_text(' '))})
    return out


def parse_totals(html):
    """The 'Összes' table (the second statistics table) -> {'team': {col: n}, 'players': [{id, name, col: n}]}; None when the page has no such table."""
    soup = BeautifulSoup(html, 'html.parser')
    tabs = soup.select('table.boxscore_table')
    if len(tabs) < 2:
        return None
    team, players = None, []
    for tr in tabs[1].find_all('tr'):
        tds = tr.find_all(['td', 'th'])  # the 'Összesen' row is made of th cells
        if len(tds) < 2 + len(COLS) or tr.find('th', string=re.compile('JÁTÉKOS', re.I)) or clean(tds[1].get_text(' ')) in ('S', 'JÁTÉKOS'):
            continue
        name = clean(tds[1].get_text(' '))
        nums = [num(td.get_text(' ')) for td in tds[2:2 + len(COLS)]]
        row = dict(zip(COLS, nums))
        if name.lower() == 'összesen':
            team = row
            continue
        a = tds[1].find('a', href=re.compile(r'/jatekos/'))
        pid = re.search(r'/jatekos/[^/]+/[^/]+/(\d+)', a['href']) if a else None
        players.append({'id': pid.group(1) if pid else None, 'name': clean((a.get('title') if a else None) or name), **row})
    return {'team': team, 'players': players}


def parse_team_page(html):
    """Squad (number, name, id, birth year, position, height, weight), the staff ('Személyzet': role + name), the hall and the club's legal name."""
    soup = BeautifulSoup(html, 'html.parser')
    squad = []
    tab = soup.select_one('table.team-players')
    for tr in (tab.find_all('tr') if tab else [])[1:]:
        tds = tr.find_all('td')
        if len(tds) < 6:
            continue
        a = tds[1].find('a', href=re.compile(r'/jatekos/'))
        pid = re.search(r'/jatekos/[^/]+/[^/]+/(\d+)', a['href']) if a else None
        squad.append({'number': clean(tds[0].get_text(' ')) or None, 'name': clean(tds[1].get_text(' ')), 'id': pid.group(1) if pid else None,
                      'birth_year': clean(tds[2].get_text(' ')) or None, 'position': clean(tds[3].get_text(' ')) or None,
                      'height': clean(tds[4].get_text(' ')) or None, 'weight': clean(tds[5].get_text(' ')) or None})
    staff, hall, club = [], None, None
    for block in soup.select('.team-szervezet-block'):
        h4 = block.find('h4')
        title = clean(h4.get_text(' ')) if h4 else ''
        if title == 'Személyzet':
            for h5 in block.find_all('h5'):
                p = h5.find_next_sibling('p')
                m = re.search(r'Neve:\s*(.+)', clean(p.get_text(' '))) if p else None
                if m:
                    staff.append({'role': clean(h5.get_text(' ')), 'name': m.group(1).strip()})
        elif title == 'Terem':
            h5 = block.find('h5')
            hall = clean(h5.get_text(' ')) if h5 else None
        elif title == 'Sportszervezet':
            h5 = block.find('h5')
            club = clean(h5.get_text(' ')) if h5 else None
    return {'squad': squad, 'staff': staff, 'hall': hall, 'club': club}


def fixed_teams(data_dir):
    """{competition code: [team ids]} of the teams that are fixed for an A final, plus (U21 MFB, owner 2026-12-31) the teams of the
    "as if the season ended today" table, which has no fixed place yet (node scripts/youth_fixed.mjs)."""
    res = subprocess.run(['node', str(ROOT / 'scripts' / 'youth_fixed.mjs'), str(data_dir)], capture_output=True, text=True, check=True)
    data = json.loads(res.stdout)
    out = {}
    for f in data['fixed']:
        out.setdefault(f['code'], []).append(f['team'])
    for code, ids in (data.get('field') or {}).items():
        out[code] = sorted(set(out.get(code, [])) | set(ids), key=int)
    return out


# U21 MFB (owner 2026-12-31): statistics for the first 7 of NB I. A, the first 4 of B Piros and the first 3 of B Zöld by the CURRENT league tables
# (a team that crawls into those places is picked up by the next run; the owner adds / changes the numbers here).
U21_TOP = {'A': 7, 'P': 4, 'Z': 3}


def u21_top_teams(doc, top=U21_TOP):
    """Team ids of the first N places of each U21 league table in `doc` (phases keyed A / P / Z), in table order."""
    ids = []
    for p in doc.get('phases', []):
        n = top.get(p.get('key'))
        rows = [r for g in p.get('groups') or [] for r in g.get('standings') or []]
        if n and rows:
            ids += [str(r['team']) for r in sorted(rows, key=lambda r: r['rank'])[:n]]
    return ids


def league_code_of(doc, tid, default):
    """U21: a team page lives under the code of the team's own league (hunu20 = NB I. A, hun2au20 = B Piros, hun2bu20 = B Zöld), not under the final's code."""
    for p in doc.get('phases', []):
        if p.get('key') in ('A', 'P', 'Z') and str(tid) in [str(x) for x in (p.get('teams') or [])]:
            return p.get('id') or default
    return default


def relevant_teams(doc, fixed=None, everyone=False):
    """Team ids to read: the fixed finalists (`fixed`), or with --all the teams of the main table and later phases."""
    if not everyone:
        return sorted(set(fixed or []), key=int)
    ids = set()
    for p in doc.get('phases', []):
        if not QUALIFIER.match(p['name']):
            ids.update(p.get('teams') or [])
    return sorted(ids, key=int)


def collect_team(season, code, tid, fetcher):  # `code` = the league code of the team (the competition's, or its own league for U21)
    page = parse_team_page(fetcher(f'{BASE}/csapat/{season}/{code}/{tid}/x'))
    first = fetcher(f'{BASE}/csapat-statisztika/{season}/{code}/{tid}')
    phases = []
    for opt in parse_phase_options(first):
        tot = parse_totals(fetcher(f'{BASE}/csapat-statisztika/{season}/{code}/{tid}/{opt["id"]}'))
        if tot and tot['players']:
            phases.append({'id': opt['id'], 'name': opt['name'], **tot})
    phases.sort(key=lambda p: int(p['id']))
    return {**page, 'phases': phases}


def collect(comp, season, doc, old, fetcher, fixed=None, everyone=False, errors=None):
    want = relevant_teams(doc, fixed, everyone)
    teams = {t: e for t, e in ((old or {}).get('teams') or {}).items() if t in want}  # a team that is no longer wanted is dropped
    for tid in want:
        try:
            entry = collect_team(season, league_code_of(doc, tid, comp['code']) if comp.get('kind') == 'league' else comp['code'], tid, fetcher)
        except Exception as exc:  # noqa: BLE001 - keep the old entry
            if errors is not None:
                errors.append(f'{tid}: {exc}')
            continue
        entry['name'] = (doc.get('teams', {}).get(tid) or {}).get('name') or tid
        teams[tid] = entry
    return {'code': comp['code'], 'season': season, 'label': comp['label'], 'source': f'{BASE}/csapat-statisztika/{season}/{comp["code"]}/<team id>/<phase id>', 'columns': COLS, 'teams': dict(sorted(teams.items(), key=lambda kv: int(kv[0])))}


def same_content(a, b):
    strip = lambda d: {k: v for k, v in (d or {}).items() if k not in ('updated_at', 'checked')}
    return strip(a) == strip(b)


def merge_for_write(new, old, now):
    if old and same_content(new, old):
        try:
            stale = now - datetime.fromisoformat(old.get('checked')) >= HEARTBEAT
        except (TypeError, ValueError):
            stale = True
        if not stale:
            return old, False
        doc = dict(old)
        doc['checked'] = now.isoformat(timespec='seconds')
        return doc, True
    doc = dict(new)
    doc['updated_at'] = now.isoformat(timespec='seconds')
    doc['checked'] = doc['updated_at']
    return doc, True


_last = [0.0]


def fetch(url, retries=1):
    for attempt in range(retries + 1):
        wait = REQUEST_GAP - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(req, timeout=40) as res:
                return res.read().decode('utf-8', 'replace')
        except Exception as exc:  # noqa: BLE001
            if attempt == retries:
                raise
            print(f'  retry after {exc}', file=sys.stderr)
            time.sleep(5)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='one competition code')
    ap.add_argument('--season', help='override the season of the config (e.g. x2526)')
    ap.add_argument('--out', help='output folder (default data/)')
    ap.add_argument('--all', action='store_true', help='also the qualifier teams')
    args = ap.parse_args(argv)
    cfg = json.loads(CONFIG.read_text(encoding='utf-8'))
    season = args.season or cfg['season']
    out = Path(args.out) if args.out else DATA
    now = datetime.now(timezone.utc)
    failed = 0
    fixed = {} if args.all else fixed_teams(out if (out / 'youth_competitions.json').exists() else DATA)
    for comp in cfg['competitions']:
        if args.only and comp['code'] != args.only:
            continue
        src = out / f"youth_{comp['code']}.json"
        if not src.exists():
            src = DATA / f"youth_{comp['code']}.json"
        doc = json.loads(src.read_text(encoding='utf-8'))
        path = out / f"youth_stats_{comp['code']}.json"
        old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else None
        if old and old.get('season') != season:
            old = None
        errors = []
        wanted = u21_top_teams(doc) if comp.get('kind') == 'league' and not args.all else fixed.get(comp['code'], [])
        new = collect(comp, season, doc, old, fetch, wanted, args.all, errors)
        for e in errors:
            print(f"{comp['code']}: team not read: {e}", file=sys.stderr)
        failed += bool(errors)
        merged, changed = merge_for_write(new, old, now)
        if changed:
            path.write_text(json.dumps(merged, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        print(f"{comp['code']}: {'written' if changed else 'unchanged'} - {len(merged['teams'])} teams")
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
