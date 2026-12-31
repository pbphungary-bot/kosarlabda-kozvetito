"""Test of tools/docs_postmerge.py. Run: python3 tests/docs_postmerge.test.py"""
import importlib.util
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
spec = importlib.util.spec_from_file_location('docs_postmerge', ROOT / 'tools' / 'docs_postmerge.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class T(unittest.TestCase):
    def test_documented_pr_is_quiet(self):
        self.assertEqual(m.findings('5', 'Feature', 'Left open: nothing', ['graphics/js/app.js', 'MANIFEST.md', 'docs/graphics.md']), [])

    def test_no_docs_skip_is_flagged(self):
        r = m.findings('5', 'Fix [no-docs]', '', ['graphics/js/app.js'])
        self.assertEqual(len(r), 1); self.assertIn('[no-docs]', r[0])

    def test_code_without_docs_and_without_open_items(self):
        r = m.findings('5', 'Feature', '', ['scripts/x.py'])
        self.assertEqual(len(r), 2)

    def test_missing_open_items_only(self):
        r = m.findings('5', 'Feature', 'text', ['scripts/x.py', 'MANIFEST.md'])
        self.assertEqual(len(r), 1); self.assertIn('leaves open', r[0])

    def test_stale_pr_open_marker(self):
        man = '- Something (REVIEW, PR open #231)\n- Other (merged #230)\n'
        self.assertEqual(len(m.findings('231', 'T', 'Left open: nothing', ['MANIFEST.md'], man)), 1)
        self.assertEqual(m.findings('230', 'T', 'Left open: nothing', ['MANIFEST.md'], man), [])
        self.assertEqual(m.findings('23', 'T', 'Left open: nothing', ['MANIFEST.md'], man), [])

    def test_docs_only_pr_is_quiet(self):
        self.assertEqual(m.findings('7', 'Docs', '', ['docs/youth.md']), [])


if __name__ == '__main__':
    unittest.main()
