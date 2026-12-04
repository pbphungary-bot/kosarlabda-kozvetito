#!/usr/bin/env python3
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import update_zone_estimates as ue

NAMES = ['Gyűrű', 'Közeli 2 pontos bal', 'Távoli 2 pontos közép', '3 pontos bal', '3 pontos közép']
REAL = {'2022/2023': [{'zone': 'Gyűrű', 'made': 60, 'att': 100}, {'zone': 'Közeli 2 pontos bal', 'made': 20, 'att': 50}, {'zone': 'Távoli 2 pontos közép', 'made': 15, 'att': 50}, {'zone': '3 pontos bal', 'made': 10, 'att': 30}, {'zone': '3 pontos közép', 'made': 20, 'att': 70}]}


class T(unittest.TestCase):
    def test_totals_are_kept(self):
        est = ue.estimate(NAMES, REAL, {'2015/2016': (40, 90, 12, 40)})['2015/2016']
        two = [z for z in est if not z['zone'].startswith('3')]; three = [z for z in est if z['zone'].startswith('3')]
        self.assertEqual((sum(z['made'] for z in two), sum(z['att'] for z in two)), (40, 90))
        self.assertEqual((sum(z['made'] for z in three), sum(z['att'] for z in three)), (12, 40))
        self.assertTrue(all(z['made'] <= z['att'] for z in est))

    def test_pattern_is_the_players_own(self):
        est = {z['zone']: z['att'] for z in ue.estimate(NAMES, REAL, {'2015/2016': (50, 100, 10, 40)})['2015/2016']}
        self.assertEqual(est['Gyűrű'], 50); self.assertEqual(est['3 pontos közép'], 28)

    def test_too_little_pattern_gives_nothing(self):
        small = {'2022/2023': [{'zone': 'Gyűrű', 'made': 5, 'att': 10}]}
        self.assertEqual(ue.estimate(NAMES, small, {'2015/2016': (4, 9, 1, 3)}), {})


if __name__ == '__main__':
    unittest.main()
