"""Test of scripts/referee_alert.py (issue text and which entries are new). Run: python3 tests/referee_alert.test.py"""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('referee_alert', ROOT / 'scripts' / 'referee_alert.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

C = {'id': 'g1|referees|t', 'kind': 'referees', 'league': 'men', 'home': 'DVTK', 'away': 'Vasas', 'old': ['A', 'B', 'C'], 'new': ['A', 'B', 'D'],
     'removed': ['C'], 'added': ['D'], 'at': 't', 'url': 'https://x/g1'}


class T(unittest.TestCase):
    def test_new_only(self):
        d = dict(C, id='g2|controller|t', kind='controller')
        self.assertEqual(mod.new_entries([C], [C, d]), [d])
        self.assertEqual(mod.new_entries([C], [C]), [])

    def test_issue_text(self):
        title, body = mod.issue_for(C)
        self.assertIn('🚨 GRAPHICS CHANGE', title)
        self.assertIn('REFEREE CHANGED', title)
        self.assertIn('Out: C', body)
        self.assertIn('In: D', body)

    def test_bad_json(self):
        self.assertEqual(mod.load('nope'), [])


if __name__ == '__main__':
    unittest.main()
