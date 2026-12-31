#!/usr/bin/env python3
"""Youth competitions: the history of the "A" finals of the past seasons (owner 2026-12-30: winners, runners-up, bronze medallists, the final and the
bronze-game scores, and every team's position over the years) from the FULL-SEASON schedule page
`https://mkosz.hu/bajnoksag-musor/<season>/<code>/` (no phase id: every game of the season in one table, found by the owner).
Real data only: a season without a final (2019/20 = Covid, owner), another format or an unread page is flagged, never guessed.

The final tournament = the last run of consecutive days of the season. Its "A" teams = the teams of the upper play-off group
(Piros / Felsőház; the Döntő phase page when it lists teams); the other teams there play the "B" final (owner 2026-12-30: "the A final is the hall of the upper
play-off teams"). The A games in time order: the LAST FOUR are 7th place, 5th place, bronze, final (3-day knockout and 4-day tournament alike); a game
without a result (0 - 0) leaves its two positions open (flagged). Writes data/youth_history_<code>.json only on change (heartbeat like update_youth.py);
run rarely (the past does not change): once a season, `--season-from` / `--season-to` to limit."""
import argparse, json, re, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_youth as y  # noqa: E402  (fetch, parse_date, parse_phase_list, parse_phase, merge_for_write, clean)

DATA = y.DATA
SEASONS = ['x1617', 'x1718', 'x1819', 'x1920', 'x2021', 'x2122', 'x2223', 'x2324', 'x2425', 'x2526']  # the past ten seasons (the current one is not history yet)
NO_FINAL = {'x1920': 'covid'}  # owner 2026-12-30: 2019/20 = Covid, no final held
UPPER = re.compile(r'Fels[őo]h[áa]z|Piros', re.I)
SCORE = re.compile(r'^(\d+)\s*-\s*(\d+)$')


def season_label(s):
    return f'20{s[1:3]}/{s[3:5]}'


def parse_schedule(html, code):
    """Every game of the season: [{game, home, away, date, time, homeScore, awayScore, hall}] (a score 0 - 0 = no result entered -> scores None)."""
    soup = BeautifulSoup(html, 'html.parser')
    games, names = [], {}
    for tr in soup.select('table.box-table tbody tr'):
        link = tr.find('a', href=re.compile(r'/merkozes/'))
        teams = [y.team_ref(a, code) for a in tr.select('a.hasLogo')]
        tds = tr.find_all('td')
        if not link or len(teams) != 2 or not all(teams) or len(tds) < 5:
            continue
        m = SCORE.match(y.clean(link.get_text(' ')))
        hs, as_ = (int(m.group(1)), int(m.group(2))) if m else (None, None)
        if hs == 0 and as_ == 0:
            hs = as_ = None  # nothing entered
        tm = re.search(r'\b(\d{1,2}:\d{2})\b', y.clean(tds[3].get_text(' ')))
        hall = tds[5].get('title') or y.clean(tds[5].get_text(' ')) if len(tds) > 5 else None
        gid = re.search(r'/merkozes/[^/]+/[^/]+/([^/?#]+)', link['href'])
        for tid, name in teams:
            names[tid] = name
        games.append({'game': gid.group(1) if gid else None, 'home': teams[0][0], 'away': teams[1][0], 'date': y.parse_date(tds[2].get_text(' ')),
                      'time': tm.group(1) if tm else None, 'homeScore': hs, 'awayScore': as_, 'hall': y.clean(hall) if hall else None})
    return games, names


def final_window(games):
    """The games of the last run of consecutive days (gap of one day at most), in time order."""
    dated = sorted((g for g in games if g['date']), key=lambda g: (g['date'], g['time'] or ''))
    if not dated:
        return []
    days = sorted({g['date'] for g in dated})
    start = days[-1]
    for d in reversed(days[:-1]):
        if (datetime.fromisoformat(start) - datetime.fromisoformat(d)).days <= 1:
            start = d
        else:
            break
    return [g for g in dated if g['date'] >= start]


def positions(window, a_teams):
    """A final from the window: the A games in time order, the last four = 7th, 5th, bronze, final. -> (positions, medals, status, notes)"""
    a_games = [g for g in window if g['home'] in a_teams and g['away'] in a_teams]
    if len(a_games) < 4:
        return {}, None, 'format', ['fewer than 4 games between the A teams']
    seven, five, bronze, final = a_games[-4:]
    if len({t for g in (seven, five, bronze, final) for t in (g['home'], g['away'])}) != 8:
        return {}, None, 'format', ['the last four A games are not four different pairs']
    pos, notes = {}, []

    def settle(g, first, second, label):
        if g['homeScore'] is None:
            notes.append(f'{label}: no result entered')
            return None
        w, l = (g['home'], g['away']) if g['homeScore'] > g['awayScore'] else (g['away'], g['home'])
        pos[w], pos[l] = first, second
        return {'winner': w, 'loser': l, 'home': g['home'], 'away': g['away'], 'score': [g['homeScore'], g['awayScore']], 'date': g['date']}
    fin, bro = settle(final, 1, 2, 'final'), settle(bronze, 3, 4, 'bronze game')
    settle(five, 5, 6, '5th place game'); settle(seven, 7, 8, '7th place game')
    medals = {'gold': fin and fin['winner'], 'silver': fin and fin['loser'], 'bronze': bro and bro['winner'], 'fourth': bro and bro['loser'], 'final': fin, 'bronzeGame': bro}
    return pos, medals, 'ok' if fin else 'no_result', notes


def hall_split(window, games):
    """Old two-hall final (A and B played in parallel): the two groups of teams by hall, and the stronger one (by the season's win rate) = A."""
    by_hall = {}
    for g in window:
        by_hall.setdefault(g['hall'], set()).update([g['home'], g['away']])
    groups = [t for t in by_hall.values() if len(t) == 8]
    if len(groups) != 2 or groups[0] & groups[1]:
        return None
    wins, played = {}, {}
    for g in games:
        if g['homeScore'] is None:
            continue
        for t, mine, theirs in ((g['home'], g['homeScore'], g['awayScore']), (g['away'], g['awayScore'], g['homeScore'])):
            played[t] = played.get(t, 0) + 1
            wins[t] = wins.get(t, 0) + (mine > theirs)
    rate = lambda grp: sum(wins.get(t, 0) / max(played.get(t, 0), 1) for t in grp) / 8
    return max(groups, key=rate)


def collect_season(code, season, fetcher):
    html = fetcher(f'{y.BASE}/bajnoksag-musor/{season}/{code}/')
    games, names = parse_schedule(html, code)
    if not games:
        return {'season': season, 'label': season_label(season), 'status': 'unread', 'note': 'the schedule page lists no games'}, {}
    phases = y.parse_phase_list(fetcher(f'{y.BASE}/utanpotlas/{season}/{code}/'), code)
    donto = next((p for p in phases if p['name'].strip() == 'Döntő'), None)
    got = y.parse_phase(fetcher(f"{y.BASE}/utanpotlas/{season}/{code}/{donto['id']}"), code) if donto else {'games': [], 'teams': {}}
    note, final_list = None, None
    if len(got['games']) >= 4 and len(got['teams']) == 8:
        # the Döntő phase page lists the eight A teams and the dates of the A final
        a_teams = set(got['teams'])
        final_list = [{k: g.get(k) for k in ('game', 'home', 'away', 'date', 'homeScore', 'awayScore', 'round')} for g in got['games']]  # the Döntő page's games in the site's (bracket) order: the All Star / MVP collector names the rounds from it
        start = min(g['date'] for g in got['games'] if g['date'])
        window = [g for g in sorted((g for g in games if g['date']), key=lambda g: (g['date'], g['time'] or '')) if g['date'] >= start and g['home'] in a_teams and g['away'] in a_teams]
    else:
        # old page layout (4-day tournaments): the last days of the season; two halls = A and B final in parallel
        window = final_window(games)
        in_window = {t for g in window for t in (g['home'], g['away'])}
        if len(in_window) == 8:
            a_teams = in_window
        else:
            a_teams = hall_split(window, games) or set()
            note = 'A hall = the hall of the teams with the better season record' if a_teams else None
    if a_teams:
        pos, medals, status, notes = positions([g for g in window if g['home'] in a_teams and g['away'] in a_teams], a_teams)
        if note:
            notes.append(note)
    else:
        pos, medals, status, notes = {}, None, 'format', ['the eight A teams could not be told apart']
    # the "B" final (owner 2026-12-30: the 5th place of the B final = 13th in the country): the same four last games among the eight B teams, places 9 - 16
    b_teams, b_games = set(), []
    bph = next((p for p in phases if re.fullmatch(r'"?B"?\s*D[öo]nt[őo]', p['name'].strip(), re.I)), None)
    gotb = y.parse_phase(fetcher(f"{y.BASE}/utanpotlas/{season}/{code}/{bph['id']}"), code) if bph and len(got['games']) >= 4 else {'games': [], 'teams': {}}
    if len(gotb['games']) >= 4 and len(gotb['teams']) == 8:
        b_teams = set(gotb['teams']) - a_teams
        startb = min(g['date'] for g in gotb['games'] if g['date'])
        b_games = [g for g in sorted((g for g in games if g['date']), key=lambda g: (g['date'], g['time'] or '')) if g['date'] >= startb and g['home'] in b_teams and g['away'] in b_teams]
    elif a_teams and len(got['games']) < 4:  # old layout: the other hall of the same days
        b_teams = {t for g in window for t in (g['home'], g['away'])} - a_teams
        b_games = [g for g in window if g['home'] in b_teams and g['away'] in b_teams]
    b_pos = {}
    if len(b_teams) == 8:
        bp, _, bstat, bnotes = positions(b_games, b_teams)
        b_pos = {t: v + 8 for t, v in bp.items()}
        if bstat == 'format':
            notes.append('B final: ' + '; '.join(bnotes))
    else:
        b_teams = set()
    in_all = {t for g in window for t in (g['home'], g['away'])} | a_teams | b_teams
    out = {'season': season, 'label': season_label(season), 'status': status, 'notes': notes, 'days': [window[0]['date'], window[-1]['date']] if window else None,
           'hall': next((g['hall'] for g in window if g['home'] in a_teams and g['hall']), None), 'medals': medals, 'positions': pos, 'aTeams': sorted(a_teams, key=int), 'finalGames': final_list,
           'bTeams': sorted(b_teams, key=int), 'bPositions': b_pos, 'names': {t: names.get(t, t) for t in sorted(in_all, key=int)}}
    return out, {t: names.get(t, t) for t in in_all}


def collect(comp, fetcher, seasons, old):
    out = dict((old or {}).get('seasons') or {}); teams = dict((old or {}).get('teams') or {})
    for s in seasons:
        if s in NO_FINAL:
            out[s] = {'season': s, 'label': season_label(s), 'status': NO_FINAL[s], 'note': 'no final was held (Covid)'}
            continue
        try:
            res, names = collect_season(comp['code'], s, fetcher)
        except Exception as exc:  # noqa: BLE001 - keep the old entry
            print(f"{comp['code']} {s}: not read ({exc})", file=sys.stderr)
            continue
        out[s] = res
        teams.update(names)
    return {'code': comp['code'], 'label': comp['label'], 'source': f'{y.BASE}/bajnoksag-musor/<season>/{comp["code"]}/', 'seasons': dict(sorted(out.items())), 'teams': dict(sorted(teams.items(), key=lambda kv: int(kv[0])))}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--out')
    ap.add_argument('--season-from')
    ap.add_argument('--season-to')
    args = ap.parse_args(argv)
    cfg = json.loads(y.CONFIG.read_text(encoding='utf-8'))
    out = Path(args.out) if args.out else DATA
    seasons = [s for s in SEASONS if (not args.season_from or s >= args.season_from) and (not args.season_to or s <= args.season_to)]
    now = datetime.now(timezone.utc)
    for comp in cfg['competitions']:
        if (args.only and comp['code'] != args.only) or comp.get('kind') == 'league':
            continue
        path = out / f"youth_history_{comp['code']}.json"
        old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else None
        new = collect(comp, y.fetch, seasons, old)
        doc, changed = y.merge_for_write(new, old, now)
        if changed:
            path.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        print(f"{comp['code']}: {'written' if changed else 'unchanged'} - " + ', '.join(f"{k[1:]}:{v['status']}" for k, v in doc['seasons'].items()))
    return 0


if __name__ == '__main__':
    sys.exit(main())
