"""The self-controlled scoreboard state (tools/serve.py get_sb / patch_sb). Run: python3 tests/scoreboard_server.test.py"""
import importlib.util, json, os, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ['LIVE_SCOREBOARD_FILE'] = str(Path(tempfile.mkdtemp()) / 'sb.json')
spec = importlib.util.spec_from_file_location('serve', ROOT / 'tools' / 'serve.py')
mod = importlib.util.module_from_spec(spec)
os.chdir(ROOT)
spec.loader.exec_module(mod)


class Scoreboard(unittest.TestCase):
    def test_untouched_game(self):
        g = mod.get_sb('whun_1')
        self.assertEqual((g['rev'], g['state']), (0, {}))

    def test_patches_merge_by_key_and_raise_the_revision(self):
        mod.patch_sb('whun_2', {'score': {'home': 2, 'away': 0}})
        r = mod.patch_sb('whun_2', {'fouls': {'home': 1, 'away': 0}})
        self.assertEqual(r['rev'], 2)
        self.assertEqual(r['state']['score'], {'home': 2, 'away': 0}, 'a patch of fouls leaves the score alone')
        self.assertEqual(r['state']['fouls']['home'], 1)
        self.assertEqual(mod.get_sb('whun_3')['rev'], 0, 'games do not share a state')

    def test_unknown_keys_are_dropped_and_the_clock_gets_the_server_time(self):
        r = mod.patch_sb('whun_4', {'evil': 1, 'clock': {'secs': 600, 'running': True}})
        self.assertNotIn('evil', r['state'])
        self.assertAlmostEqual(r['state']['clock']['at'], r['now'], delta=5)
        r2 = mod.patch_sb('whun_4', {'score': {'home': 1, 'away': 1}})
        self.assertEqual(r2['state']['clock']['at'], r['state']['clock']['at'], 'a score click does not restamp the clock')

    def test_saved_to_the_file(self):
        mod.patch_sb('whun_5', {'period': 3})
        self.assertEqual(json.load(open(os.environ['LIVE_SCOREBOARD_FILE'], encoding='utf-8'))['whun_5']['state']['period'], 3)


if __name__ == '__main__':
    unittest.main()
