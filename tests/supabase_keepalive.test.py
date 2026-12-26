"""The Supabase keep-alive reads its project URL and public key from index.html (one place), and the workflow runs it on a schedule shorter than the 7-day pause limit."""
import re, sys, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import supabase_keepalive as k


class KeepAlive(unittest.TestCase):
    def test_config_comes_from_index_html(self):
        url, key = k.config()
        self.assertTrue(url.startswith('https://') and url.endswith('.supabase.co'))
        self.assertTrue(key.startswith('sb_publishable_'), 'only the PUBLIC key is ever used, never a secret one')

    def test_workflow_runs_often_enough(self):
        wf = (ROOT / '.github/workflows/supabase-keepalive.yml').read_text(encoding='utf-8')
        self.assertIn('scripts/supabase_keepalive.py', wf)
        m = re.search(r"cron:\s*'\d+ \d+ \*/(\d+) \* \*'", wf)
        self.assertTrue(m and int(m.group(1)) <= 5, 'at least every 5 days (Supabase pauses after 7 days without activity)')


if __name__ == '__main__':
    unittest.main()
