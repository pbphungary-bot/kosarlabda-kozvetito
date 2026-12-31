"""Tests for scripts/update_youth_stats.py (youth team statistics, squads, coach) and the referees of the Döntő page in scripts/update_youth.py.
Parsers run on trimmed copies of REAL mkosz.hu pages (tests/fixtures/youth/pages). Run: python3 tests/youth_stats.test.py"""
import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIX = ROOT / 'tests' / 'fixtures' / 'youth' / 'pages'


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / f'{name}.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


s, y = load('update_youth_stats'), load('update_youth')
fx = lambda n: (FIX / n).read_text(encoding='utf-8')


class Parsers(unittest.TestCase):
    def test_phase_options_are_the_phases_with_statistics(self):
        self.assertEqual([o['name'] for o in s.parse_phase_options(fx('stats_whunu16_x2526_66.html'))],
                         ['Döntő', 'Rájátszás - Piros csoport', 'Alapszakasz - Főtábla "A" csoport'])
        self.assertEqual(s.parse_phase_options(fx('stats_whunu16_x2526_66.html'))[0]['id'], '9642')

    def test_totals_table_team_row_is_the_sum_of_the_players(self):
        t = s.parse_totals(fx('stats_whunu16_x2526_66.html'))
        self.assertEqual(len(t['players']), 12)
        for col in ('p', 'val', 'c_s', 'c_k', 'ft_s', 'reb', 'ast', 'min'):
            self.assertEqual(sum(p[col] or 0 for p in t['players']), t['team'][col], col)
        self.assertEqual(t['team']['p'], 165)
        self.assertEqual(t['team']['reb'], t['team']['reb_d'] + t['team']['reb_o'])
        self.assertTrue(all(p['id'] for p in t['players']))

    def test_the_site_total_row_of_the_average_table_is_never_read(self):
        # the "Átlag" table's Összesen row is all zeros on the site (docs/youth.md section 2): only the totals table (second) is parsed
        t = s.parse_totals(fx('stats_whunu16_x2627_66_phase.html'))
        self.assertEqual(t['team']['p'], 744)
        self.assertEqual(t['players'][0]['m'], 10)

    def test_team_page_squad_staff_hall(self):
        p = s.parse_team_page(fx('team_whunu16_x2627_66.html'))
        self.assertEqual(len(p['squad']), 15)
        self.assertEqual(p['squad'][0], {'number': '0', 'name': 'BAGóCSI Hanna', 'id': '211427', 'birth_year': '2011', 'position': '4', 'height': '175 cm', 'weight': '68 kg'})
        self.assertEqual(p['staff'], [{'role': 'Vezetőedző', 'name': 'Seres Éva'}])
        self.assertEqual((p['hall'], p['club']), ('Novomatic Aréna', 'Darazsak Sportakadémia Kft.'))

    def test_referees_of_the_final_page(self):
        r = y.parse_phase(fx('donto_whunu16_x2526_referees.html'), 'whunu16')
        self.assertEqual(r['games'][0]['referees'], ['Sellei Dalma Laura', 'Dr. Szűcs Sándor', 'Jánkfalvi Máté Péter'])
        self.assertTrue(all(len(g['referees']) == 3 for g in r['games']))


class Collect(unittest.TestCase):
    def fake(self, url):
        if '/csapat-statisztika/' in url:
            return fx('stats_whunu16_x2526_66.html')  # the option list and every phase page (same totals here: enough for the plumbing)
        return fx('team_whunu16_x2627_66.html')

    def test_collect_reads_relevant_teams_only_and_keeps_old_entries_on_error(self):
        doc = {'phases': [{'name': 'Selejtező', 'teams': ['1']}, {'name': 'Rájátszás - Piros csoport', 'teams': ['66', '70']}], 'teams': {'66': {'name': 'Darazsak'}, '70': {'name': 'Kaszások'}, '1': {'name': 'X'}}}
        comp = {'code': 'whunu16', 'label': 'U16 leány'}
        self.assertEqual(s.relevant_teams(doc, ['70', '66']), ['66', '70'])  # only the teams qualified for sure
        self.assertEqual(s.relevant_teams(doc, []), [])
        self.assertEqual(s.relevant_teams(doc, None, True), ['66', '70'])  # --all: the main table, not the qualifier
        self.assertEqual(s.relevant_teams({'phases': [{'name': 'Selejtező', 'teams': ['1']}]}, None, True), [])
        errors = []
        calls = []

        def fetcher(url):
            calls.append(url)
            if '/70' in url:
                raise OSError('boom')
            return self.fake(url)
        old = {'teams': {'70': {'name': 'old', 'phases': []}, '99': {'name': 'no longer wanted', 'phases': []}}}
        out = s.collect(comp, 'x2627', doc, old, fetcher, ['66', '70'], False, errors)
        self.assertEqual(sorted(out['teams']), ['66', '70'])  # 99 was dropped
        self.assertEqual(out['teams']['70']['name'], 'old')  # the old entry survives
        self.assertEqual(len(errors), 1)
        self.assertEqual(len(out['teams']['66']['phases']), 3)
        self.assertTrue(any(u.endswith('/66/9642') for u in calls))

    def test_u21_team_pages_live_under_the_teams_own_league(self):
        # owner 2026-12-31: U21 MFB statistics – the team page code is the league (hunu20 / hun2au20 / hun2bu20), not the final's code hunu20_ply
        doc = {'phases': [{'key': 'A', 'id': 'hunu20', 'teams': ['1', '2']}, {'key': 'P', 'id': 'hun2au20', 'teams': ['3']}, {'key': 'F', 'id': 'hunu20_ply', 'teams': []}]}
        self.assertEqual(s.league_code_of(doc, '2', 'hunu20_ply'), 'hunu20')
        self.assertEqual(s.league_code_of(doc, 3, 'hunu20_ply'), 'hun2au20')
        self.assertEqual(s.league_code_of(doc, '9', 'hunu20_ply'), 'hunu20_ply')
        asked = []
        def fetcher(url):
            asked.append(url); return fx('stats_whunu16_x2526_66.html')
        s.collect({'code': 'hunu20_ply', 'label': 'U21', 'kind': 'league'}, 'x2627', doc, None, fetcher, ['3'], False, [])
        self.assertTrue(any('/hun2au20/3' in u for u in asked), asked)

    def test_u21_wanted_teams_are_the_top_places_of_the_three_tables(self):
        # owner 2026-12-31: first 7 of NB I. A, first 4 of B Piros, first 3 of B Zöld (current tables)
        row = lambda i: {'rank': i, 'team': str(100 + i)}
        mk = lambda key, n: {'key': key, 'groups': [{'standings': [row(i) for i in range(n, 0, -1)]}]}
        doc = {'phases': [mk('A', 10), {**mk('P', 8)}, mk('Z', 9), {'key': 'F', 'groups': []}]}
        ids = s.u21_top_teams(doc)
        self.assertEqual(len(ids), 7 + 4 + 3)
        self.assertEqual(ids[:7], [str(100 + i) for i in range(1, 8)], 'in table order whatever the order of the rows')
        self.assertEqual(s.u21_top_teams(doc, {'A': 2}), ['101', '102'])

    def test_write_only_on_change_with_heartbeat(self):
        now = datetime(2026, 12, 30, 12, tzinfo=timezone.utc)
        new = {'teams': {'1': {'a': 1}}}
        doc, changed = s.merge_for_write(new, None, now)
        self.assertTrue(changed)
        same, ch2 = s.merge_for_write(dict(new), doc, now + timedelta(hours=1))
        self.assertFalse(ch2)
        beat, ch3 = s.merge_for_write(dict(new), doc, now + timedelta(hours=25))
        self.assertTrue(ch3)
        self.assertEqual(beat['updated_at'], doc['updated_at'])
        self.assertNotEqual(beat['checked'], doc['checked'])


if __name__ == '__main__':
    unittest.main()
