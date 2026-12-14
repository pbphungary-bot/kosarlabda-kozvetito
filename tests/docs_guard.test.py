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
        self.assertTrue(m.check(['graphics/js/app.js', 'docs/live-system.md'])[0])
        self.assertTrue(m.check(['scripts/x.py', 'MANIFEST.md'])[0])

    def test_no_code_passes(self):
        self.assertTrue(m.check(['data/x.json', 'tests/e2e.mjs'])[0])
        self.assertTrue(m.check(['docs/a.md'])[0])

    def test_override(self):
        self.assertTrue(m.check(['graphics/js/app.js'], 'Fix typo [no-docs]')[0])


if __name__ == '__main__':
    unittest.main()
