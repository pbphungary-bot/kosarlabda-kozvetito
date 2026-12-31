"""Tests for scripts/update_youth.py (youth collector) and data/youth_competitions.json (config completeness).
The parser runs on saved copies of REAL mkosz.hu pages (tests/fixtures/youth, scripts / styles / ranking tables removed):
whunu16 2025/26 (complete: phase list, a group phase + its result matrix, the Keresztjáték, the Döntő), whunu16 2026/27
(Döntő still empty = "not yet known") and the U21 MFB league page (hunu20_ply, no phase list).
Run: python3 tests/youth.test.py"""
import importlib.util
import json
import re
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIX = ROOT / 'tests' / 'fixtures' / 'youth'
spec = importlib.util.spec_from_file_location('update_youth', ROOT / 'scripts' / 'update_youth.py')
y = importlib.util.module_from_spec(spec)
spec.loader.exec_module(y)


def fx(name):
    return (FIX / name).read_text(encoding='utf-8')


CONFIG = json.loads((ROOT / 'data' / 'youth_competitions.json').read_text(encoding='utf-8'))
OWNER_COLORS = {'hunu20_ply': '#c61611', 'hunu18': '#cc7610', 'whunu18': '#962267', 'hunu16': '#25aae2',
                'whunu16': '#df1f91', 'hunu14': '#039445', 'whunu14': '#059d90'}


class Config(unittest.TestCase):
    def test_all_seven_complete(self):
        comps = CONFIG['competitions']
        self.assertEqual({c['code'] for c in comps}, set(OWNER_COLORS))
        self.assertEqual(len(comps), 7)
        self.assertRegex(CONFIG['season'], r'^x\d{4}$')
        for c in comps:
            for key in ('code', 'kind', 'label', 'name', 'gender', 'ageGroup', 'color', 'logoFolder', 'finalPhase', 'finalDays'):
                self.assertTrue(c.get(key), f"{c.get('code')} lacks {key}")
            self.assertRegex(c['color'], r'^#[0-9a-f]{6}$')
            self.assertEqual(c['color'], OWNER_COLORS[c['code']], c['code'])
            self.assertIn(c['gender'], ('boys', 'girls'))
            self.assertIn(c['kind'], ('phases', 'league'))
            self.assertEqual(c['gender'] == 'girls', c['code'].startswith('w'), c['code'])  # w-prefix = girls
            self.assertTrue((ROOT / 'logos' / c['logoFolder']).is_dir(), c['logoFolder'])

    def test_colours_and_labels_unique(self):
        comps = CONFIG['competitions']
        self.assertEqual(len({c['color'] for c in comps}), 7)
        self.assertEqual(len({c['label'] for c in comps}), 7)
        self.assertEqual(len({c['logoFolder'] for c in comps}), 7)


class Parsing(unittest.TestCase):
    def test_phase_list_by_name(self):
        ph = y.parse_phase_list(fx('whunu16_x2526_comp.html'), 'whunu16')
        names = [p['name'] for p in ph]
        self.assertEqual(len(ph), 17)
        self.assertEqual(names[0], 'Előselejtező')
        self.assertEqual(names[-2:], ['"B" Döntő', 'Döntő'])
        self.assertEqual({p['name']: p['id'] for p in ph}['Döntő'], '9642')  # the id is only the address, found BY NAME
        self.assertEqual(len({p['id'] for p in ph}), 17)
        # the next season has other ids and a different list; the name still finds the final
        n = {p['name']: p['id'] for p in y.parse_phase_list(fx('whunu16_x2627_comp.html'), 'whunu16')}
        self.assertEqual(n['Döntő'], '10187')
        self.assertNotIn('Eredménymátrix', n)

    def test_final_teams_games_venue(self):
        d = y.parse_phase(fx('whunu16_x2526_donto.html'), 'whunu16')
        self.assertEqual(sorted(d['teams']), ['2198', '2200', '2205', '2213', '2254', '51137', '66', '90033'])
        self.assertEqual(d['teams']['2198'], 'UNI GYŐR NKA TSE/A')  # name is only a label
        self.assertEqual(len(d['games']), 12)
        self.assertEqual(d['venue'], {'name': 'DVTK Multifunkciós Sportcsarnok Centerpálya',
                                      'address': '3533 Miskolc, Vanger Vilmos utca 6/A.'})
        g = d['games'][0]
        self.assertEqual((g['home'], g['away'], g['date'], g['homeScore'], g['awayScore'], g['game']),
                         ('90033', '2205', '2026-05-22', 84, 67, 'whunu16_132430'))
        self.assertTrue(all(x['homeScore'] is not None for x in d['games']))
        self.assertIn('döntő', d['games'][0]['round'])

    def test_group_standings_and_matrix(self):
        p = y.parse_phase(fx('whunu16_x2526_piros.html'), 'whunu16')
        self.assertEqual(len(p['groups']), 1)
        self.assertIsNone(p['groups'][0]['name'])
        self.assertEqual(len(p['groups'][0]['standings']), 6)
        self.assertEqual(p['groups'][0]['standings'][0], {'rank': 1, 'team': '51137', 'played': 10, 'points': 20, 'wins': 10,
                                             'losses': 0, 'scored': 822, 'conceded': 402})
        self.assertEqual(len(p['games']), 6)  # the phase page lists only the latest round
        m = y.parse_matrix(fx('whunu16_x2526_piros_matrix.html'), 'whunu16')
        self.assertEqual(len(m), 30)  # 6 teams, home and away
        full = y.merge_games(p['games'], m)
        self.assertEqual(len(full), 30)
        self.assertEqual(len({g['game'] for g in full}), 30)
        dated = [g for g in full if g['date']]
        self.assertEqual(len(dated), 6)  # a date the site did not give stays null, never guessed
        # the standings agree with the games (points scored)
        for row in p['groups'][0]['standings']:
            scored = sum(g['homeScore'] if g['home'] == row['team'] else g['awayScore'] for g in full if row['team'] in (g['home'], g['away']))
            self.assertEqual(scored, row['scored'], row['team'])

    def test_crossover_blocks(self):
        k = y.parse_phase(fx('whunu16_x2526_kj.html'), 'whunu16')
        self.assertEqual(len(k['games']), 12)
        self.assertTrue(all(g['round'].startswith('Keresztjáték') for g in k['games']))
        self.assertEqual(k['venue'], None)

    def test_empty_final_is_not_known(self):
        e = y.parse_phase(fx('whunu16_x2627_donto.html'), 'whunu16')
        self.assertEqual((e['teams'], e['groups'], e['games'], e['venue']), ({}, [], [], None))
        comp = next(c for c in CONFIG['competitions'] if c['code'] == 'whunu16')
        info = {'id': '10187', 'name': 'Döntő'}
        ph = y.build_phase(info, e, 'phases')
        ph['final'] = True
        doc = y.build_competition(comp, 'x2627', [ph], {}, 'now')
        self.assertEqual(doc['phases'][0]['status'], 'empty')
        self.assertFalse(doc['final']['known'])
        self.assertEqual(doc['final']['note'], 'not yet known')
        self.assertEqual(doc['final']['teams'], [])

    def test_league_page(self):
        l = y.parse_phase(fx('hunu20_ply_x2526_league.html'), 'hunu20_ply')
        self.assertEqual(len(l['groups'][0]['standings']), 10)
        self.assertEqual([r['rank'] for r in l['groups'][0]['standings']], list(range(1, 11)))
        self.assertTrue(all(g['home'] in l['teams'] and g['away'] in l['teams'] for g in l['games']))
        self.assertTrue(all(g['date'] for g in l['games']))

    def test_date(self):
        self.assertEqual(y.parse_date('2026. május 22.  péntek'), '2026-05-22')
        self.assertEqual(y.parse_date('2026. december 3.'), '2026-12-03')
        self.assertIsNone(y.parse_date('hamarosan'))


class Writing(unittest.TestCase):
    def doc(self, code='whunu16', season='x2526'):
        comp = next(c for c in CONFIG['competitions'] if c['code'] == code)
        pages = {'whunu16': ('9642', 'whunu16_x2526_donto.html')}
        info = {'id': pages[code][0], 'name': 'Döntő'}
        ph = y.build_phase(info, y.parse_phase(fx(pages[code][1]), code), 'phases')
        ph['final'] = True
        return y.build_competition(comp, season, [ph], {}, 'x')

    def test_team_id_is_the_key(self):
        d = self.doc()
        self.assertEqual(sorted(d['teams'], key=int), ['66', '2198', '2200', '2205', '2213', '2254', '51137', '90033'])
        self.assertEqual(d['teams']['2198']['logo'], 'https://hunbasketimg.webpont.com/art/logo/x2526-2198.gif')
        self.assertTrue(d['final']['known'])
        self.assertEqual(d['final']['venue']['name'], 'DVTK Multifunkciós Sportcsarnok Centerpálya')

    def test_written_only_on_change(self):
        now = datetime(2026, 12, 28, 8, 0, tzinfo=timezone.utc)
        new = self.doc()
        doc, changed = y.merge_for_write(new, None, now)
        self.assertTrue(changed)
        self.assertEqual(doc['updated_at'], doc['checked'])
        later = now + timedelta(hours=8)
        doc2, changed2 = y.merge_for_write(self.doc(), doc, later)
        self.assertFalse(changed2)  # same content: no write, no commit
        self.assertEqual(doc2['updated_at'], doc['updated_at'])
        beat, changed3 = y.merge_for_write(self.doc(), doc, now + timedelta(hours=25))
        self.assertTrue(changed3)  # heartbeat: only `checked` moves
        self.assertEqual(beat['updated_at'], doc['updated_at'])
        self.assertNotEqual(beat['checked'], doc['checked'])
        other = self.doc()
        other['final']['teams'] = other['final']['teams'][:7]
        doc4, changed4 = y.merge_for_write(other, doc, later)
        self.assertTrue(changed4)
        self.assertEqual(doc4['updated_at'], later.isoformat(timespec='seconds'))

    def test_collect_with_fake_site(self):
        comp = next(c for c in CONFIG['competitions'] if c['code'] == 'whunu16')
        pages = {'/utanpotlas/x2526/whunu16/': 'whunu16_x2526_comp.html',
                 '/9642': 'whunu16_x2526_donto.html', '/9644': 'whunu16_x2526_piros.html', '/9646': 'whunu16_x2526_kj.html',
                 '/tabella-matrix/x2526/whunu16/9644': 'whunu16_x2526_piros_matrix.html'}
        calls = []

        def fake(url):
            calls.append(url)
            for key, name in sorted(pages.items(), key=lambda kv: -len(kv[0])):
                if url.endswith(key):
                    return fx(name)
            if '/9650' in url:
                raise OSError('boom')  # one phase unreadable: its data stays, the run goes on
            return '<html><body>nothing</body></html>'
        doc, errors = y.collect(comp, 'x2526', None, datetime(2026, 12, 28, tzinfo=timezone.utc), fetcher=fake)
        self.assertEqual(len(doc['phases']), 17)
        self.assertTrue(doc['final']['known'])
        piros = next(p for p in doc['phases'] if p['name'] == 'Rájátszás - Piros csoport')
        self.assertEqual(len(piros['games']), 30)
        self.assertTrue(any('Kiemelt Regionális csoport - Nyugat' in e for e in errors))
        west = next(p for p in doc['phases'] if p['name'].endswith('Nyugat'))
        self.assertEqual(west['status'], 'unread')
        self.assertIn('error', west)
        empty = next(p for p in doc['phases'] if p['name'] == 'Előselejtező')
        self.assertEqual(empty['status'], 'empty')
        self.assertTrue(all(u.startswith('https://mkosz.hu/') for u in calls))


def stat_page(players):
    rows = ''.join(f'<tr><td class="players_result_img"><a href="https://mkosz.hu/jatekos/x2627/whunu16/{pid}/x" title="{name}"></a></td>'
                   f'<td class="name"><a href="https://mkosz.hu/jatekos/x2627/whunu16/{pid}/x" title="{name}">{name}</a></td><td>{games}</td><td>5</td></tr>'
                   for pid, name, games in players)
    return f'<table class="boxscore_table"><tr><th>x</th></tr><tr><th>y</th></tr>{rows}</table>'


class LeagueSources(unittest.TestCase):
    def test_u21_reads_three_league_tables_plus_the_final_page(self):
        comp = next(c for c in CONFIG['competitions'] if c['code'] == 'hunu20_ply')
        self.assertEqual([s['key'] for s in comp['sources']], ['A', 'P', 'Z', 'F'])
        league = fx('hunu20_ply_x2526_league.html').replace('/hunu20_ply/', '/hunu20/')  # any league page will do for the structure
        calls = []

        def fake(url):
            calls.append(url)
            if 'tabella-matrix' in url:
                return '<table class="box-table"><thead><tr><th></th></tr></thead><tbody></tbody></table>'
            return league
        doc, errors = y.collect(comp, 'x2627', None, datetime(2026, 12, 28, tzinfo=timezone.utc), fetcher=fake)
        self.assertEqual([p['key'] for p in doc['phases']], ['A', 'P', 'Z', 'F'])
        self.assertEqual([p['final'] for p in doc['phases']], [False, False, False, True])
        self.assertTrue(any('/bajnoksag/x2627/hun2au20' in u for u in calls) and any('/bajnoksag/x2627/hun2bu20' in u for u in calls))
        self.assertEqual(doc['final']['phase'], 'Morgen Ferdinánd Emlékbajnokság')


class SecondTeams(unittest.TestCase):
    def test_round_pages_give_the_dates_the_matrix_lacks(self):
        # owner 2026-12-31: the older rounds of a group phase had no date (the result matrix has none); the schedule's round pages do
        html = (FIX / 'pages' / 'schedule_hunu16_x2627_round1.html').read_text(encoding='utf-8')
        self.assertEqual(y.round_options(html)[:2], [('0_1', '1. forduló'), ('0_2', '2. forduló')])
        self.assertEqual(y.parse_round_page(html)['hunu16_145447'], {'date': '2026-10-10', 'time': '12:00'})
        games = [{'game': 'hunu16_145447', 'date': None, 'time': None}, {'game': 'hunu16_999', 'date': '2026-11-01', 'time': None}]
        asked = []
        def fetcher(url):
            asked.append(url); return html
        used = y.fill_dates(games, [], 'https://mkosz.hu/bajnoksag-musor/x2627/hunu16/phase/10131', fetcher)
        self.assertEqual(games[0]['date'], '2026-10-10'); self.assertEqual(games[0]['round'], '1. forduló')
        self.assertEqual(used, 2, 'the schedule page + the first round only: reading stops when nothing is missing')
        self.assertTrue(asked[1].endswith('/fordulo/0_1'))
        # nothing missing, or the date known from the last run: no request at all
        self.assertEqual(y.fill_dates([{'game': 'a', 'date': '2026-10-10'}], [], 'u', fetcher), 0)
        g2 = [{'game': 'hunu16_145447', 'date': None, 'time': None}]
        self.assertEqual(y.fill_dates(g2, [{'game': 'hunu16_145447', 'date': '2026-10-10', 'time': '12:00', 'round': '1. forduló'}], 'u', fetcher), 0)
        self.assertEqual(g2[0]['date'], '2026-10-10')

    def test_parse_team_players(self):
        got = y.parse_team_players(stat_page([('11', 'Anna', 7), ('12', 'Bea', 0)]))
        self.assertEqual(got, {'11': {'name': 'Anna', 'games': 7}, '12': {'name': 'Bea', 'games': 0}})

    def test_sibling_pairs_only_second_teams_of_a_club_with_an_A_team(self):
        names = {'1': 'Csata DSE/A', '2': 'Csata DSE/B', '3': 'Solo/B', '4': 'ETO Basket', '5': 'BEAC-Újbuda KA/A', '6': 'BEAC-Újbuda KA/M'}
        self.assertEqual(y.sibling_pairs(names, {'1', '2', '3', '4', '5', '6'}), {'2': '1', '6': '5'})
        self.assertEqual(y.sibling_pairs(names, {'2'}), {'2': '1'})  # only the relevant ones
        self.assertEqual(y.sibling_pairs(names, {'1'}), {})

    def test_shared_player_needs_a_game_for_both(self):
        pages = {'/10': stat_page([('1', 'A1', 5), ('2', 'A2', 0), ('3', 'A3', 4)]),
                 '/20': stat_page([('2', 'A2', 3), ('3', 'A3', 0), ('9', 'B9', 6)]),
                 '/21': stat_page([('1', 'A1', 2)])}
        fetch = lambda url: next(v for k, v in pages.items() if url.endswith(k))
        # nobody played for both teams: A2 played only for B, A3 only for A
        self.assertEqual(y.second_team_check('20', '10', 'x2627', 'whunu16', fetch, {})['shared'], [])
        # A1 played for both
        got = y.second_team_check('21', '10', 'x2627', 'whunu16', fetch, {})
        self.assertEqual([(s['player'], s['games']) for s in got['shared']], [('1', [5, 2])])
        self.assertEqual(got['first'], '10')


if __name__ == '__main__':
    unittest.main()
