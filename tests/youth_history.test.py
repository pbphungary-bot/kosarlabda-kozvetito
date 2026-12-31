"""Tests for scripts/update_youth_history.py (the past finals of the youth competitions). The parser runs on a trimmed copy of the REAL 2017/18 U16 girls
full-season schedule page (the final weekend, 26-27 May 2018, two halls). Run: python3 tests/youth_history.test.py"""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIX = ROOT / 'tests' / 'fixtures' / 'youth' / 'pages'


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / f'{name}.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


h = load('update_youth_history')
html = (FIX / 'schedule_whunu16_x1718_final.html').read_text(encoding='utf-8')
games, names = h.parse_schedule(html, 'whunu16')


class History(unittest.TestCase):
    def test_schedule_rows(self):
        self.assertEqual(len(games), 16)
        g = games[-1]
        self.assertEqual((g['date'], g['time'], g['homeScore'], g['awayScore']), ('2018-05-27', '15:00', 69, 59))
        self.assertIn('Széchenyi KA', names.values())

    def test_not_played_game_has_no_score(self):
        nr = [g for g in games if g['homeScore'] is None]
        self.assertEqual(len(nr), 1)
        self.assertEqual(nr[0]['time'], '09:00')

    def test_final_window_is_the_last_days(self):
        self.assertEqual([g['date'] for g in h.final_window(games)][0], '2018-05-26')

    def test_two_halls_split_into_eights(self):
        grp = h.hall_split(h.final_window(games), games)
        self.assertEqual(len(grp), 8)

    def test_positions_from_the_last_four_games(self):
        win = h.final_window(games)
        halls = {}
        for g in win:
            halls.setdefault(g['hall'], set()).update([g['home'], g['away']])
        a = next(t for k, t in halls.items() if 'Gab' in k)
        pos, medals, status, notes = h.positions([g for g in win if g['home'] in a and g['away'] in a], a)
        self.assertEqual(status, 'ok')
        self.assertEqual(names[medals['gold']], 'Csata DSE')
        self.assertEqual(names[medals['silver']], 'Vasas Akadémia/A')
        self.assertEqual(names[medals['bronze']], 'DVTK Akadémia/A')
        self.assertEqual(medals['final']['score'], [54, 62])
        self.assertEqual(medals['bronzeGame']['score'], [63, 60])
        self.assertEqual(sorted(pos.values()), [1, 2, 3, 4, 5, 6])  # the 7th place game has no result: left open, not guessed
        self.assertTrue(any('7th' in n for n in notes))

    def test_b_final_is_read_like_the_a_final_and_counts_as_places_9_to_16(self):
        win = h.final_window(games)
        halls = {}
        for g in win:
            halls.setdefault(g['hall'], set()).update([g['home'], g['away']])
        b = next(t for k, t in halls.items() if 'MTK' in k)
        pos, medals, status, notes = h.positions([g for g in win if g['home'] in b and g['away'] in b], b)
        self.assertEqual(status, 'ok')
        self.assertEqual(names[medals['gold']], 'Széchenyi KA')  # the B final of 27 May 2018: 69 - 59 against MTK Budapest
        self.assertEqual({t: v + 8 for t, v in pos.items()}[medals['gold']], 9)  # the B final's winner = 9th in the country, its 5th = 13th

    def test_covid_season_is_marked(self):
        self.assertEqual(h.NO_FINAL['x1920'], 'covid')
        self.assertEqual(h.season_label('x1718'), '2017/18')


if __name__ == '__main__':
    unittest.main()
