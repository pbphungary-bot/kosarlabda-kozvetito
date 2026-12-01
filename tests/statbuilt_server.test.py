"""tools/serve.py /stat against a fake statbuilt upstream: access key rule, one upstream request per 10 s, the secret token never reaches the client. Run: python3 tests/statbuilt_server.test.py"""
import json, os, socket, subprocess, sys, threading, time, unittest, urllib.error, urllib.request, http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY, SECRET = 'access-key', 'SECRET-statbuilt-token-for-tests'
BODY = json.dumps({'state': {'h': 3, 'a': 2}, 'info': {'game': {'id': 700001}}}).encode()
hits = []

class Fake(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        ok = f'token={SECRET}' in self.path
        self.send_response(200 if ok else 401); self.send_header('Content-Length', str(len(BODY) if ok else 2)); self.end_headers(); self.wfile.write(BODY if ok else b'no')
    def log_message(self, *a): pass

def free_port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.up = http.server.HTTPServer(('127.0.0.1', free_port()), Fake); threading.Thread(target=cls.up.serve_forever, daemon=True).start()
        cls.port = free_port()
        env = {**os.environ, 'STATBUILT_BASE': f'http://127.0.0.1:{cls.up.server_port}/api.php', 'STATBUILT_TOKEN': SECRET, 'LIVE_STATE_FILE': '/tmp/statbuilt_test.state'}
        cls.p = subprocess.Popen([sys.executable, str(ROOT / 'tools' / 'serve.py'), str(cls.port), '--token', KEY], env=env, stdout=subprocess.DEVNULL)
        for _ in range(50):
            try: socket.create_connection(('127.0.0.1', cls.port), 0.2).close(); break
            except OSError: time.sleep(0.1)
    @classmethod
    def tearDownClass(cls): cls.p.terminate(); cls.p.wait(5); cls.up.shutdown()
    def get(self, q):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{self.port}/stat{q}', timeout=5) as r: return r.status, r.read()
        except urllib.error.HTTPError as e: return e.code, e.read()
    def test_everything(self):
        self.assertEqual(self.get('?gid=700001')[0], 403, 'the access key is required')
        self.assertEqual(self.get(f'?gid=700001&token=wrong')[0], 403)
        self.assertEqual(self.get(f'?gid=abc&token={KEY}')[0], 400)
        self.assertEqual(len(hits), 0, 'nothing was asked upstream so far')
        s, b = self.get(f'?gid=700001&token={KEY}'); self.assertEqual(s, 200); self.assertEqual(json.loads(b)['state']['h'], 3)
        for _ in range(5): self.get(f'?gid=700001&token={KEY}')
        self.assertEqual(len(hits), 1, 'six client requests, one upstream request (10 s cache)')
        self.assertIn(f'gid=700001&token={SECRET}', hits[0], 'the secret goes upstream only')
        self.get(f'?gid=700002&token={KEY}'); self.assertEqual(len(hits), 2, 'another game is another upstream request')
        self.assertNotIn(SECRET.encode(), b)
    def test_no_token_means_424_with_the_reason_never_502(self):
        # a server of its own, started WITHOUT any statbuilt token and with no private file: the answer names the reason (Cloudflare would hide the text of a 502)
        port = free_port(); env = {k: v for k, v in os.environ.items() if k != 'STATBUILT_TOKEN'}; env.update(LIVE_SERVER_FILE='/nonexistent/.live-server.json', LIVE_STATE_FILE='/tmp/statbuilt_test2.state')
        p = subprocess.Popen([sys.executable, str(ROOT / 'tools' / 'serve.py'), str(port), '--token', KEY], env=env, stdout=subprocess.DEVNULL)
        try:
            for _ in range(50):
                try: socket.create_connection(('127.0.0.1', port), 0.2).close(); break
                except OSError: time.sleep(0.1)
            with self.assertRaises(urllib.error.HTTPError) as c: urllib.request.urlopen(f'http://127.0.0.1:{port}/stat?gid=700001&token={KEY}', timeout=5)
            self.assertEqual(c.exception.code, 424); self.assertIn(b'no statbuilt token', c.exception.read())
        finally: p.terminate(); p.wait(5)

if __name__ == '__main__': unittest.main()
