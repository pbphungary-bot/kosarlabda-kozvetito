"""Test of tools/docs_guard.py. Run: python3 tests/docs_guard.test.py"""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('docs_guard', ROOT / 'tools' / 'docs_guard.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class T(unittest.TestCase):
    def test_code_only_fails(self):
        self.assertFalse(m.check(['graphics/js/app.js', 'tests/e2e.mjs'])[0])
        self.assertFalse(m.check(['graphics/live.html'])[0])
        self.assertFalse(m.check(['.github/workflows/referees.yml'])[0])

    def test_with_docs_passes(self):
        self.assertTrue(m.check(['graphics/js/app.js', 'docs/live-system.md', 'docs/open-items.md'])[0])
        self.assertTrue(m.check(['scripts/x.py', 'MANIFEST.md'], '', 'Left open: nothing')[0])

    def test_open_items_must_be_accounted_for(self):
        # owner 2026-12-26: a merged change says what was done AND what is left open (option or task)
        ok, msg = m.check(['graphics/js/app.js', 'MANIFEST.md'])
        self.assertFalse(ok); self.assertIn('leaves open', msg)
        self.assertFalse(m.check(['graphics/js/app.js', 'MANIFEST.md'], '', 'Done: a lot\nLeft open:\n')[0], 'an empty "Left open:" does not count')
        self.assertTrue(m.check(['graphics/js/app.js', 'MANIFEST.md'], '', '## Summary\nLeft open: the women\'s table (task)')[0])
        self.assertTrue(m.check(['graphics/js/app.js', 'MANIFEST.md'], '', '- **Left open:** nothing')[0])
        self.assertTrue(m.check(['graphics/js/app.js', 'MANIFEST.md', 'docs/open-items.md'])[0], 'open-items.md changed')

    def test_no_code_passes(self):
        self.assertTrue(m.check(['data/x.json', 'tests/e2e.mjs'])[0])
        self.assertTrue(m.check(['docs/a.md'])[0])

    def test_override(self):
        self.assertTrue(m.check(['graphics/js/app.js'], 'Fix typo [no-docs]')[0])


if __name__ == '__main__':
    unittest.main()
