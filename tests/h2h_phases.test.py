"""Both leagues have a play-out, under different Hunbasket codes (men hun_plo, women whun_plya): the head-to-head collector must know both (owner 2026-12-20)."""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import update_h2h as h


class H2HPhases(unittest.TestCase):
    def test_play_out_codes_of_both_leagues(self):
        self.assertEqual(h.competition_of('https://hunbasket.hu/merkozes/x2425/whun_plya/whun_plya_117801'), 'playout')
        self.assertEqual(h.competition_of('https://hunbasket.hu/merkozes/x2526/hun_plo/hun_plo_134341'), 'playout')
        self.assertEqual(h.competition_of('https://hunbasket.hu/merkozes/x2526/hun_ply/hun_ply_1'), 'playoff')
        self.assertEqual(h.competition_of('https://hunbasket.hu/merkozes/x2526/whun_cup/whun_cup_69'), 'cup')
        self.assertEqual(h.competition_of('https://hunbasket.hu/merkozes/x2627/whun/whun_135603'), 'rs')
        for u in ('/merkozes/x2425/whun_plya/whun_plya_117801', '/merkozes/x2526/hun_plo/hun_plo_134341'):
            self.assertTrue(h.URL_RE.search(u), u)
        self.assertEqual({s for s, c in h.COMPETITIONS if c == 'playout'}, {'_plo', '_plya'})


if __name__ == '__main__':
    unittest.main()
