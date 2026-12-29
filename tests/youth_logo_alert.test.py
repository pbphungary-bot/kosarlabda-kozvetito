"""Test of scripts/youth_logo_alert.py: which fixed teams open an issue, no duplicates, closing when the logo exists.
Run: python3 tests/youth_logo_alert.test.py"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('youth_logo_alert', ROOT / 'scripts' / 'youth_logo_alert.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

F = [{'code': 'whunu16', 'label': 'U16 leány', 'team': '2200', 'name': 'BEAC-Újbuda KA/A', 'spot': 'Piros · group finished'},
     {'code': 'whunu16', 'label': 'U16 leány', 'team': '51137', 'name': 'Csata DSE/A', 'spot': 'Piros · group finished'},
     {'code': 'hunu16', 'label': 'U16 fiú', 'team': '2200', 'name': 'BEAC-Újbuda KA/A', 'spot': 'Piros · KJ1 decided'}]


class T(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / m.FOLDER).mkdir(parents=True)
        (self.root / 'x.png').write_bytes(b'x')

    def tearDown(self):
        self.tmp.cleanup()

    def test_missing_logo_opens_one_issue_per_team(self):
        p = m.plan(F, {}, [], 'x2627', self.root)
        self.assertEqual(len(p['create']), 2)  # 2200 is fixed in two competitions: still one issue
        title, body = p['create'][0]
        self.assertEqual(title, 'Missing logo: BEAC-Újbuda KA/A (U16 leány, team id 2200)')
        self.assertIn('U16 leány, U16 fiú', body)
        self.assertIn('graphics/logos/youth/2200.png', body)

    def test_logo_file_mapping_and_covered_list_suppress(self):
        (self.root / m.FOLDER / '2200.png').write_bytes(b'x')
        cfg = {'files': {'51137': 'x.png'}}
        self.assertEqual(m.plan(F, cfg, [], 'x2627', self.root)['create'], [])
        self.assertEqual(m.plan(F, {'covered': {'2200': 'a', '51137': 'b'}}, [], 'x2627', self.root)['create'], [])
        self.assertFalse(m.has_logo('999', {'files': {'999': 'does/not/exist.png'}}, self.root))  # a mapping to a missing file is no logo

    def test_no_duplicate_while_the_issue_is_open_and_it_closes_with_the_logo(self):
        title = 'Missing logo: BEAC-Újbuda KA/A (U16 leány, team id 2200)'
        open_issues = [{'number': 7, 'title': title}, {'number': 8, 'title': '🚨 GRAPHICS CHANGE: x'}]
        p = m.plan(F, {}, open_issues, 'x2627', self.root)
        self.assertEqual([t for t, _ in p['create']], ['Missing logo: Csata DSE/A (U16 leány, team id 51137)'])
        self.assertEqual(p['close'], [])
        (self.root / m.FOLDER / '2200.png').write_bytes(b'x')
        p = m.plan(F, {}, open_issues, 'x2627', self.root)
        self.assertEqual([n for n, _ in p['close']], [7])

    def test_only_fixed_teams_are_listed_by_the_node_script(self):
        import json
        import subprocess
        out = subprocess.run(['node', 'scripts/youth_fixed.mjs'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stderr)
        data = json.loads(out.stdout)
        self.assertRegex(data['season'], r'^x\d{4}$')
        for f in data['fixed']:
            self.assertTrue(f['team'].isdigit() and f['name'])

    def test_mapped_logo_counts(self):
        (self.root / 'x.png').write_bytes(b'x')
        self.assertTrue(m.has_logo('5', {'mapped': {'5': 'x.png'}}, self.root))
        self.assertFalse(m.has_logo('5', {'mapped': {'5': 'gone.png'}}, self.root))

    def test_config_is_consistent(self):
        cfg = m.logo_config()
        for key in ('files', 'mapped'):
            self.assertTrue(all(k.isdigit() for k in cfg[key]))
            self.assertTrue(all((ROOT / f).exists() for f in cfg[key].values()), key)
        self.assertTrue(all(k.isdigit() for k in cfg['covered']))
        self.assertTrue(all((ROOT / c['file']).exists() for c in cfg['clubs'].values()))
        self.assertFalse(set(cfg['covered']) & set(cfg['mapped']))  # a covered team that has a logo now is not "covered" any more


if __name__ == '__main__':
    unittest.main()
