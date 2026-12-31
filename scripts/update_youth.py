"""Collect the youth ("utánpótlás") competitions from the mkosz.hu pages into data/youth_<code>.json.

Config: data/youth_competitions.json (the only place the 7 competitions are written down).
Per competition the collector
  * reads the phase list of the competition page BY NAME (phase ids differ every season, never hard-coded),
  * reads every phase page: teams (keyed by the site's team id; the name is only a label), standings,
    games with date, score and game link, and the venue of the final's page,
  * writes data/youth_<code>.json - only when something changed (a heartbeat rewrite every 24 h keeps
    `checked` fresh without a commit on every run).
Missing data is flagged, never invented: a phase without games or standings is `status: empty`; the final
phase without teams is `final.known: false` ("not yet known"). A phase that cannot be read keeps its last
good data and carries `error`.
Polite: identifies itself, one request every REQUEST_GAP seconds, one retry, no parallel requests.
"""
import argparse
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
CONFIG = DATA / 'youth_competitions.json'
BASE = 'https://mkosz.hu'
LOGO = 'https://hunbasketimg.webpont.com/art/logo/{season}-{id}.gif'
USER_AGENT = 'Mozilla/5.0 (compatible; BasketballDashboard/1.0; youth collector)'
REQUEST_GAP = 1.5
HEARTBEAT = timedelta(hours=24)
MONTHS = {'január': 1, 'február': 2, 'március': 3, 'április': 4, 'május': 5, 'június': 6, 'július': 7,
          'augusztus': 8, 'szeptember': 9, 'október': 10, 'november': 11, 'december': 12}
SCORE = re.compile(r'(\d+)\s*-\s*(\d+)')


def clean(text):
    return re.sub(r'\s+', ' ', text or '').strip()


# ---------------------------------------------------------------- parsing (pure, tested on saved pages)

def team_ref(a, code):
    """(team id, name) from a /csapat/<season>/<code>/<id>/<slug> link, else None."""
    m = re.search(r'/csapat/[^/]+/' + re.escape(code) + r'/(\d+)', a.get('href', '') or '')
    if not m:
        return None
    return m.group(1), clean(a.get('title') or a.get_text(' '))


def parse_phase_list(html, code):
    """[{'id', 'name'}] of the phases of a competition page, in page order, deduplicated by id.
    Read from the phase selector (option value = phase address); the page's link list is the fallback."""
    soup = BeautifulSoup(html, 'html.parser')
    pat = re.compile(r'/utanpotlas/[^/]+/' + re.escape(code) + r'/(\d+)/?$')
    pairs = [(o.get('value', ''), o.get_text(' ')) for o in soup.select('select#phase-filter option')]
    if not pairs:
        pairs = [(a['href'], a.get_text(' ')) for a in soup.find_all('a', href=True)]
    out, seen = [], set()
    for href, text in pairs:
        m = pat.search(href)
        name = clean(text)
        if not m or not name or m.group(1) in seen:
            continue
        seen.add(m.group(1))
        out.append({'id': m.group(1), 'name': name})
    return out


def parse_date(text):
    """ISO date from '2026. május 22.  péntek' (None when it does not read as a date)."""
    m = re.search(r'(\d{4})\.\s*([a-záéíóöőúüű]+)\s+(\d{1,2})\.', clean(text).lower())
    if not m or m.group(2) not in MONTHS:
        return None
    return '%s-%02d-%02d' % (m.group(1), MONTHS[m.group(2)], int(m.group(3)))


def parse_game_cells(clubs_td, date_td, point_td, code, round_name=None):
    refs = [r for r in (team_ref(a, code) for a in clubs_td.find_all('a')) if r]
    if len(refs) != 2:
        return None
    date_text = clean(date_td.get_text(' ')) if date_td else ''
    iso = None
    if date_td:
        m = re.search(r'GDATE:\s*(\d{4}-\d{2}-\d{2})', str(date_td))
        iso = m.group(1) if m else parse_date(date_text)
    tm = re.search(r'\b(\d{1,2}:\d{2})\b', date_text)
    point_text = clean(point_td.get_text(' ')) if point_td else ''
    sm = SCORE.search(point_text)
    link = point_td.find('a', href=True) if point_td else None
    gid = None
    if link:
        gm = re.search(r'/merkozes/[^/]+/[^/]+/([^/?#]+)', link['href'])
        gid = gm.group(1) if gm else None
    game = {'home': refs[0][0], 'away': refs[1][0], 'date': iso, 'time': tm.group(1) if tm else None,
            'homeScore': int(sm.group(1)) if sm else None, 'awayScore': int(sm.group(2)) if sm else None,
            'game': gid}
    if round_name:
        game['round'] = round_name
    return game, refs


def parse_standings(tab, code):
    """Rows of ONE standings table (header names decide the columns)."""
    head, rows = None, []
    for tr in tab.find_all('tr'):
        ths = tr.find_all('th')
        if ths and head is None:
            head = [clean(re.sub(r'\d+$', '', clean(th.get_text(' ')))) for th in ths]
            continue
        tds = tr.find_all('td')
        if head is None or len(tds) < 5:
            continue
        ref = None
        for a in tr.find_all('a'):
            ref = team_ref(a, code)
            if ref:
                break
        if not ref:
            continue
        cell = {head[i]: clean(td.get_text(' ')) for i, td in enumerate(tds) if i < len(head)}

        def num(key):
            v = cell.get(key, '')
            return int(v) if re.fullmatch(r'\d+', v) else None
        rank = clean(tds[0].get_text(' '))
        rows.append({'rank': int(rank) if rank.isdigit() else len(rows) + 1, 'team': ref[0], 'played': num('M'),
                     'points': num('Pt'), 'wins': num('Gy'), 'losses': num('V'),
                     'scored': num('Dob'), 'conceded': num('Kap')})
    return rows


def parse_groups(soup, code):
    """[{'name', 'standings'}]: every standings table of the page. A tournament phase (U14 Főtábla) has several, each
    right after its box-table whose title is the group name ('I csoport'); a plain group phase has one, name None."""
    out = []
    for tab in soup.select('table.champ_tabella'):
        rows = parse_standings(tab, code)
        if not rows:
            continue
        box = tab.find_previous('table', class_='box-table')
        th = box.select_one('thead th') if box else None
        out.append({'name': clean(th.get_text(' ')) if th else None, 'standings': rows})
    return out


def parse_phase(html, code):
    """One phase (or league) page -> {'teams': {id: name}, 'groups', 'games', 'venue'} (empty lists when nothing)."""
    soup = BeautifulSoup(html, 'html.parser')
    teams, games, venue = {}, [], None

    def add(refs):
        for tid, name in refs:
            if name or tid not in teams:
                teams[tid] = name or teams.get(tid, '')
    # group / league pages: table.games, one game per row with the round in the first cell
    for tr in soup.select('table.games tr'):
        clubs = tr.select_one('.champ_round_table_clubs')
        if not clubs:
            continue
        rnd = tr.select_one('.champ_round_table_round')
        got = parse_game_cells(clubs, tr.select_one('.champ_round_table_date'),
                               tr.select_one('.champ_round_table_point'), code, clean(rnd.get_text(' ')) if rnd else None)
        if got:
            games.append(got[0])
            add(got[1])
    # final / crossover pages: one box-table per block, title + venue in the head
    for tab in soup.select('table.box-table'):
        ths = tab.select('thead th')
        block = clean(ths[0].get_text(' ')) if ths else None
        v = None
        if len(ths) > 1:
            link = ths[1].find('a')
            address = clean(link.get_text(' ')) if link else None
            hall = clean(ths[1].get_text(' ').split('(')[0])
            if hall:
                v = {'name': hall, 'address': address}
        for tr in tab.select('tbody tr'):
            clubs = tr.select_one('td.champ_round_table_clubs')
            if not clubs:
                continue
            got = parse_game_cells(clubs, tr.select_one('.champ_round_table_date'),
                                   tr.select_one('.champ_round_table_point'), code, block)
            if got:
                game = got[0]
                if v:
                    game['venue'] = v['name']
                ref = tr.select_one('td.champ_round_table_referee')  # the final's page lists the three referees of each game
                names = [clean(x) for x in clean(ref.get_text(' ')).split(',')] if ref else []
                if any(names):
                    game['referees'] = [x for x in names if x]
                games.append(game)
                add(got[1])
        if v and venue is None:
            venue = v
    # standings (names + ids) and the team list of the page ("Csapatok - <phase>")
    groups = parse_groups(soup, code)
    for row in soup.select('table.champ_tabella a[title]'):
        ref = team_ref(row, code)
        if ref:
            add([ref])
    for a in soup.select('a.champ_round_table_clubs'):
        ref = team_ref(a, code)
        if ref:
            add([ref])
    for g in groups:
        for r in g['standings']:
            teams.setdefault(r['team'], '')
    return {'teams': teams, 'groups': groups, 'games': games, 'venue': venue}


def parse_matrix(html, code):
    """Full result matrix of a group phase (home team in the row, away team in the column) -> game list.
    The phase page itself lists only the latest round; the matrix has every played game (score + game id, no date)."""
    soup = BeautifulSoup(html, 'html.parser')
    tab = soup.select_one('table.box-table')
    if not tab:
        return []
    cols = []
    for th in tab.select('thead th'):
        a = th.find('a')
        ref = team_ref(a, code) if a else None
        if ref:
            cols.append(ref[0])
    games = []
    for tr in tab.select('tbody tr'):
        cells = tr.find_all(['td', 'th'])
        if not cells:
            continue
        a = cells[0].find('a')
        ref = team_ref(a, code) if a else None
        if not ref:
            continue
        for i, td in enumerate(cells[1:]):
            m = SCORE.search(clean(td.get_text(' ')))
            if not m or i >= len(cols) or cols[i] == ref[0]:
                continue
            link = td.find('a', href=True)
            gm = re.search(r'/merkozes/[^/]+/[^/]+/([^/?#]+)', link['href']) if link else None
            games.append({'home': ref[0], 'away': cols[i], 'date': None, 'time': None,
                          'homeScore': int(m.group(1)), 'awayScore': int(m.group(2)),
                          'game': gm.group(1) if gm else None})
    return games


def round_options(html):
    """Round selector values of a schedule page (`bajnoksag-musor/...`): [('0_1', '1. forduló'), ...] (the placeholder and the month / team selectors are not rounds)."""
    sel = BeautifulSoup(html, 'html.parser').find('select', id='byround')
    return [(o['value'], clean(o.get_text(' '))) for o in (sel.find_all('option') if sel else []) if re.fullmatch(r'\d+_\d+', o.get('value', ''))]


def parse_round_page(html):
    """{game id: {date, time, round}} of one round of the schedule page `bajnoksag-musor/<season>/<code>/phase/<id>/fordulo/<n>` (owner 2026-12-31:
    the result matrix has no dates; this page lists every game of the round with its day). A round heading is the selected option, so the caller passes it."""
    out = {}
    for tr in BeautifulSoup(html, 'html.parser').find_all('tr'):
        a = tr.find('a', href=re.compile(r'/merkozes/[^/]+/[^/]+/[^/?#]+'))
        b = tr.find('b')
        iso = parse_date(b.get_text(' ')) if b else None
        if not a or not iso:
            continue
        gid = re.search(r'/merkozes/[^/]+/[^/]+/([^/?#]+)', a['href']).group(1)
        tm = next((clean(td.get_text(' ')) for td in tr.find_all('td') if re.fullmatch(r'\d{1,2}:\d{2}', clean(td.get_text(' ')))), None)
        out[gid] = {'date': iso, 'time': tm}
    return out


def fill_dates(games, old_games, schedule_url, fetcher):
    """Games without a date (older rounds of a group phase: the matrix has none) get it from the last run, then from the round pages of the schedule.
    Rounds are read oldest first and only while a game is still missing; returns the number of requests used (0 = nothing to do)."""
    prev = {g['game']: g for g in old_games or [] if g.get('game') and g.get('date')}
    for g in games:
        if g.get('game') and not g.get('date') and g['game'] in prev:
            o = prev[g['game']]
            g['date'], g['time'] = o['date'], o.get('time')
            if o.get('round') and not g.get('round'):
                g['round'] = o['round']
    todo = {g['game'] for g in games if g.get('game') and not g.get('date')}
    if not todo:
        return 0
    used = 1
    opts = round_options(fetcher(schedule_url))
    by_id = {g['game']: g for g in games if g.get('game')}
    for value, label in opts:
        if not todo:
            break
        found = parse_round_page(fetcher(f"{schedule_url.rstrip('/')}/fordulo/{value}"))
        used += 1
        for gid, info in found.items():
            if gid in todo:
                by_id[gid]['date'], by_id[gid]['time'] = info['date'], info['time']
                by_id[gid].setdefault('round', label)
                todo.discard(gid)
    games.sort(key=lambda g: (g['date'] is None, g['date'] or '', g['game'] or ''))
    return used


def merge_games(page_games, matrix_games):
    """Matrix games (complete) enriched with date / round of the same game id from the phase page; page-only games kept."""
    by_id = {g['game']: g for g in page_games if g.get('game')}
    out, used = [], set()
    for g in matrix_games:
        extra = by_id.get(g['game']) if g.get('game') else None
        if extra:
            used.add(g['game'])
            g = dict(g, date=extra.get('date'), time=extra.get('time'), **({'round': extra['round']} if extra.get('round') else {}))
        out.append(g)
    out.extend(g for g in page_games if g.get('game') not in used)
    out.sort(key=lambda g: (g['date'] is None, g['date'] or '', g['game'] or ''))
    return out


# ---------------------------------------------------------------- building the file

def parse_team_players(html):
    """{player id: games played} of a team statistics page (the last table = all phases together)."""
    soup = BeautifulSoup(html, 'html.parser')
    tabs = soup.select('table.boxscore_table')
    out = {}
    for tr in (tabs[-1].find_all('tr') if tabs else []):
        a = tr.find('a', href=re.compile(r'/jatekos/'))
        tds = tr.find_all('td')
        if not a or len(tds) < 3:
            continue
        pid = re.search(r'/jatekos/[^/]+/[^/]+/(\d+)', a['href'])
        games = re.sub(r'\D', '', tds[2].get_text())
        if pid:
            out[pid.group(1)] = {'name': clean(a.get('title') or a.get_text(' ')), 'games': int(games or 0)}
    return out


def sibling_pairs(names, relevant):
    """{second team id: first ('/A') team id} for the relevant teams: same club name before the slash, suffix other than /A."""
    club = lambda n: re.sub(r'\s*/\s*[A-Z]\s*$', '', n or '').strip().lower()
    firsts = {club(n): tid for tid, n in names.items() if re.search(r'/\s*A\s*$', n or '')}
    return {tid: firsts[club(n)] for tid, n in names.items()
            if tid in relevant and re.search(r'/\s*[B-Z]\s*$', n or '') and club(n) in firsts}


def second_team_check(second, first, season, code, fetcher, cache):
    """Rule 4.16 (owner 2026-12-28): a B team cannot reach the A final when it shares at least one player with the club's A team
    and that player played at least one game for both. Compared on the teams' statistics pages (player id = the key)."""
    for tid in (second, first):
        if tid not in cache:
            cache[tid] = parse_team_players(fetcher(f"{BASE}/csapat-statisztika/{season}/{code}/{tid}"))
    shared = [{'player': pid, 'name': cache[first][pid]['name'], 'games': [cache[first][pid]['games'], cache[second][pid]['games']]}
              for pid in cache[second] if pid in cache[first] and cache[second][pid]['games'] > 0 and cache[first][pid]['games'] > 0]
    return {'first': first, 'shared': shared}


def build_phase(info, parsed, kind):
    teams = sorted(parsed['teams'], key=lambda t: int(t))
    has = bool(parsed['games'] or parsed['groups'])
    return {'id': info['id'], 'name': info['name'], 'status': 'has_data' if has else 'empty',
            'teams': teams, 'groups': parsed['groups'], 'games': parsed['games'],
            'venue': parsed['venue']}


def build_competition(comp, season, phases_in, names, now_iso):
    """phases_in: list of finished phase dicts (with 'final' flag already set)."""
    teams = {}
    for ph in phases_in:
        for tid in ph['teams']:
            t = teams.setdefault(tid, {'name': names.get(tid, ''), 'logo': LOGO.format(season=season, id=tid), 'phases': []})
            if names.get(tid) and not t['name']:
                t['name'] = names[tid]
            t['phases'].append(ph['name'])
    final = next((p for p in phases_in if p.get('final')), None)
    final_block = {'phase': comp['finalPhase'], 'found': final is not None,
                   'known': bool(final and final['teams']),
                   'teams': final['teams'] if final else [],
                   'venue': final['venue'] if final else None,
                   'note': None if final and final['teams'] else 'not yet known'}
    return {'code': comp['code'], 'season': season, 'label': comp['label'], 'gender': comp['gender'],
            'ageGroup': comp['ageGroup'], 'source': source_url(comp, season),
            'phases': phases_in, 'teams': dict(sorted(teams.items(), key=lambda kv: int(kv[0]))),
            'final': final_block}


def source_url(comp, season):
    if comp['kind'] == 'league':
        return f"{BASE}/bajnoksag/{season}/{comp['code']}"
    return f"{BASE}/utanpotlas/{season}/{comp['code']}/"


def same_content(a, b):
    strip = lambda d: {k: v for k, v in (d or {}).items() if k not in ('updated_at', 'checked')}
    return strip(a) == strip(b)


def merge_for_write(new, old, now):
    """Return (document, changed). updated_at moves only with the content; checked on a heartbeat."""
    if old and same_content(new, old):
        checked = old.get('checked')
        try:
            stale = now - datetime.fromisoformat(checked) >= HEARTBEAT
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


# ---------------------------------------------------------------- network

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
        except Exception as exc:  # noqa: BLE001 - report and retry once
            if attempt == retries:
                raise
            print(f'  retry after {exc}', file=sys.stderr)
            time.sleep(5)


def collect(comp, season, old, now, fetcher=fetch):
    """Read one competition. Raises when the phase list cannot be read; a single phase failure keeps its old data."""
    code = comp['code']
    old_phases = {p['id']: p for p in (old or {}).get('phases', [])}
    if comp['kind'] == 'league':  # no phase list: every source is one league page (U21: the NB I. A / B Piros / B Zöld tables + the MFB final page)
        srcs = comp.get('sources') or [{'key': 'F', 'code': code, 'name': comp['finalPhase']}]
        infos = [{'id': s['code'], 'name': s['name'], 'key': s['key'], 'code': s['code']} for s in srcs]
        urls = {s['code']: f"{BASE}/bajnoksag/{season}/{s['code']}" for s in srcs}
    else:
        infos = parse_phase_list(fetcher(source_url(comp, season)), code)
        if not infos:
            raise RuntimeError(f'{code}: no phases on the competition page')
        urls = {i['id']: f"{BASE}/utanpotlas/{season}/{code}/{i['id']}" for i in infos}
    phases, names, errors = [], {}, []
    for info in infos:
        try:
            page = fetcher(urls[info['id']])
            parsed = parse_phase(page, info.get('code', code))
            if comp['kind'] == 'league':  # the page lists only the latest round; the result matrix has every played game
                try:
                    mlink = BeautifulSoup(page, 'html.parser').find('a', href=re.compile(r'tabella-matrix'))
                    full = parse_matrix(fetcher(mlink['href']), info['code']) if mlink else []
                    if full:
                        parsed['games'] = merge_games(parsed['games'], full)
                except Exception as exc:  # noqa: BLE001
                    errors.append(f"{info['name']} (result matrix): {exc}")
                try:  # older rounds have no date in the matrix: the schedule's round pages give it (owner 2026-12-31)
                    fill_dates(parsed['games'], (old_phases.get(info['id']) or {}).get('games'), f"{BASE}/bajnoksag-musor/{season}/{info['code']}/", fetcher)  # the league page needs the trailing slash (500 without)
                except Exception as exc:  # noqa: BLE001 - the games stay without a date
                    errors.append(f"{info['name']} (round dates): {exc}")
            elif len(parsed['groups']) == 1 and parsed['groups'][0]['name'] is None:
                try:
                    full = parse_matrix(fetcher(f"{BASE}/tabella-matrix/{season}/{code}/{info['id']}"), code)
                    if full:
                        parsed['games'] = merge_games(parsed['games'], full)
                except Exception as exc:  # noqa: BLE001 - the page's own games stay
                    errors.append(f"{info['name']} (result matrix): {exc}")
                try:  # older rounds have no date in the matrix: the schedule's round pages give it (owner 2026-12-31)
                    fill_dates(parsed['games'], (old_phases.get(info['id']) or {}).get('games'), f"{BASE}/bajnoksag-musor/{season}/{code}/phase/{info['id']}", fetcher)
                except Exception as exc:  # noqa: BLE001 - the games stay without a date
                    errors.append(f"{info['name']} (round dates): {exc}")
            ph = build_phase(info, parsed, comp['kind'])
            for tid, name in parsed['teams'].items():
                if name:
                    names[tid] = name
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{info['name']}: {exc}")
            ph = dict(old_phases.get(info['id']) or {'id': info['id'], 'name': info['name'], 'status': 'unread',
                                                     'teams': [], 'groups': [], 'games': [], 'venue': None})
            ph['error'] = str(exc)[:200]
        ph['final'] = info['name'] == comp['finalPhase']
        if info.get('key'):
            ph['key'] = info['key']
        phases.append(ph)
    for tid, t in ((old or {}).get('teams') or {}).items():  # keep a known name when this run did not see one
        names.setdefault(tid, t.get('name', ''))
    doc = build_competition(comp, season, phases, names, now.isoformat(timespec='seconds'))
    # second teams that can matter for the A final (they play the main groups A / B, the crossover, Piros, Fehér or the final)
    relevant = set()
    for ph in phases:
        if re.search(r'"[AB]"\s*csoport|^Keresztjáték|^Rájátszás - (Piros|Fehér)|^Döntő$', ph['name']):
            relevant.update(ph['teams'])
    second, cache, old_second = {}, {}, (old or {}).get('secondTeams') or {}
    for tid, first in sibling_pairs({k: v['name'] for k, v in doc['teams'].items()}, relevant).items():
        try:
            second[tid] = second_team_check(tid, first, season, code, fetcher, cache)
        except Exception as exc:  # noqa: BLE001 - keep the last good answer, say so
            errors.append(f'second team {tid}: {exc}')
            if tid in old_second:
                second[tid] = old_second[tid]
    if second:
        doc['secondTeams'] = second
    return doc, errors


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='one competition code')
    ap.add_argument('--season', help='override the season of the config (e.g. x2526)')
    ap.add_argument('--out', help='output folder (default data/)')
    args = ap.parse_args(argv)
    cfg = json.loads(CONFIG.read_text(encoding='utf-8'))
    season = args.season or cfg['season']
    out = Path(args.out) if args.out else DATA
    now = datetime.now(timezone.utc)
    failed = 0
    for comp in cfg['competitions']:
        if args.only and comp['code'] != args.only:
            continue
        path = out / f"youth_{comp['code']}.json"
        old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else None
        if old and old.get('season') != season:
            old = None
        try:
            doc, errors = collect(comp, season, old, now)
        except Exception as exc:  # noqa: BLE001
            print(f"{comp['code']}: NOT READ ({exc}) - file kept", file=sys.stderr)
            failed += 1
            continue
        for e in errors:
            print(f"{comp['code']}: phase not read: {e}", file=sys.stderr)
        doc, changed = merge_for_write(doc, old, now)
        if changed:
            path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print(f"{comp['code']}: {'written' if changed else 'unchanged'} - {len(doc['phases'])} phases, "
              f"final {'known' if doc['final']['known'] else 'not yet known'}")
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
