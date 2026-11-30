"""The version stamp and the admin's "Update now" (tools/serve.py /live-version, /live-update, run_update). Run: python3 tests/live_update.test.py"""
import importlib.util, json, os, shutil, socket, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY, ADMIN = 'access-key', 'owner-admin-key'


def free_port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def call(port, path, method='GET'):
    req = urllib.request.Request(f'http://127.0.0.1:{port}{path}', data=b'{}' if method == 'POST' else None, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, e.read().decode()


class Endpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = free_port(); tmp = tempfile.mkdtemp()
        env = {**os.environ, 'LIVE_CONFIG_FILE': tmp + '/c.json', 'LIVE_STATE_FILE': tmp + '/s.json', 'LIVE_ADMIN_KEY': ADMIN, 'LIVE_NO_GIT_FETCH': '1', 'LIVE_UPDATE_DRYRUN': '1', 'LIVE_SUPERVISED': '1'}
        cls.p = subprocess.Popen([sys.executable, str(ROOT / 'tools' / 'serve.py'), str(cls.port), '--token', KEY], env=env, stdout=subprocess.DEVNULL)
        for _ in range(50):
            try: socket.create_connection(('127.0.0.1', cls.port), 0.2).close(); break
            except OSError: time.sleep(0.1)
    @classmethod
    def tearDownClass(cls): cls.p.terminate(); cls.p.wait(5)

    def test_version_needs_the_access_key_and_names_the_commit(self):
        self.assertEqual(call(self.port, '/live-version')[0], 403)
        code, v = call(self.port, f'/live-version?token={KEY}')
        self.assertEqual(code, 200); self.assertTrue(v['supervised']); self.assertIn('behind', v)
        if shutil.which('git') and (ROOT / '.git').exists(): self.assertRegex(v['head'], r'^[0-9a-f]{7,}$'); self.assertRegex(v['date'], r'^\d{4}-\d\d-\d\d$')

    def test_only_the_admin_can_update(self):
        self.assertEqual(call(self.port, f'/live-update?token={KEY}', 'POST')[0], 403, 'no admin key')
        self.assertEqual(call(self.port, f'/live-update?token={KEY}&admin=wrong', 'POST')[0], 403, 'wrong admin key')
        self.assertEqual(call(self.port, f'/live-update?admin={ADMIN}', 'POST')[0], 403, 'the access key is still needed')
        code, r = call(self.port, f'/live-update?token={KEY}&admin={ADMIN}', 'POST')
        self.assertEqual(code, 200); self.assertTrue(r['ok']); self.assertFalse(r['restarting'], 'the test run changes nothing')


class Pull(unittest.TestCase):
    """run_update on a real throw-away clone: it pulls, reports the change, and says when the server has to be restarted by hand."""
    def setUp(self):
        if not shutil.which('git'): self.skipTest('git missing')
        self.tmp = tempfile.mkdtemp(); self.old = os.getcwd()
        g = lambda cwd, *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=cwd, check=True, capture_output=True)
        self.g = g
        g(self.tmp, 'init', '-q', '-b', 'main', 'origin'); self.origin = f'{self.tmp}/origin'
        Path(self.origin, 'a.txt').write_text('1'); g(self.origin, 'add', '.'); g(self.origin, 'commit', '-qm', 'one')
        g(self.tmp, 'clone', '-q', self.origin, 'clone'); self.clone = f'{self.tmp}/clone'
        os.environ['LIVE_CONFIG_FILE'] = self.tmp + '/c.json'; os.environ.pop('LIVE_ADMIN_KEY', None)
        spec = importlib.util.spec_from_file_location('serve_u', ROOT / 'tools' / 'serve.py'); self.m = importlib.util.module_from_spec(spec); spec.loader.exec_module(self.m)
        os.chdir(self.clone)
    def tearDown(self): os.chdir(self.old); shutil.rmtree(self.tmp, ignore_errors=True)

    def newer_commit(self):
        Path(self.origin, 'a.txt').write_text('2'); self.g(self.origin, 'commit', '-qam', 'two')

    def test_behind_counts_the_missing_commits(self):
        self.m.NO_FETCH = False; self.m._refresh_behind(); self.assertEqual(self.m.get_version()['behind'], 0)
        self.newer_commit(); self.m._refresh_behind(); self.assertEqual(self.m.get_version()['behind'], 1)

    def test_update_pulls_and_asks_for_a_manual_restart_when_unsupervised(self):
        self.newer_commit(); self.m.SUPERVISED = False
        r = self.m.run_update()
        self.assertTrue(r['ok'] and r['changed']); self.assertFalse(r['restarting']); self.assertIn('kézzel', r['message'])
        self.assertEqual(Path(self.clone, 'a.txt').read_text(), '2')
        r2 = self.m.run_update(); self.assertTrue(r2['ok']); self.assertFalse(r2['changed']); self.assertIn('legfrissebb', r2['message'])

    def test_a_failed_pull_is_reported_not_hidden(self):
        Path(self.clone, 'a.txt').write_text('local'); self.g(self.clone, 'commit', '-qam', 'local')   # diverged: not a fast-forward
        self.newer_commit(); self.m.SUPERVISED = False
        r = self.m.run_update(); self.assertFalse(r['ok']); self.assertFalse(r['changed']); self.assertIn('nem sikerült', r['message'])

    def test_not_a_git_clone(self):
        os.chdir(tempfile.mkdtemp()); r = self.m.run_update(); self.assertFalse(r['ok']); self.assertIn('nem git-másolat', r['message'])


if __name__ == '__main__':
    unittest.main()
