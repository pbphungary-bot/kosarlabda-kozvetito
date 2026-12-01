"""tools/statbuilt.py: one upstream request per game every 10 s at most, the token never leaves the server, stale copy on failure."""
import os, sys, json, io, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
os.environ['STATBUILT_TOKEN'] = 'TESTTOKEN-not-real'
import statbuilt

class Resp(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): pass

class Fake:
    def __init__(self): self.calls = []; self.fail = False; self.body = b'{"state":{"h":1,"a":2}}'
    def __call__(self, req, timeout=0, **kw):
        self.calls.append(req.full_url)
        if self.fail: raise OSError('boom ' + req.full_url)
        return Resp(self.body)

class T(unittest.TestCase):
    def setUp(self): statbuilt._cache.clear()
    def test_cache_window(self):
        f = Fake(); t = [1000.0]; now = lambda: t[0]
        statbuilt.fetch('723615', now, f); t[0] += 9.9; statbuilt.fetch('723615', now, f)
        self.assertEqual(len(f.calls), 1, 'inside 10 s: no second upstream request')
        t[0] += 0.2; statbuilt.fetch('723615', now, f)
        self.assertEqual(len(f.calls), 2, 'after 10 s: fetched again')
        statbuilt.fetch('723616', now, f); self.assertEqual(len(f.calls), 3, 'another game is its own cache entry')
    def test_failure_is_not_retried_inside_the_window_and_stale_is_served(self):
        f = Fake(); t = [1000.0]; now = lambda: t[0]
        statbuilt.fetch('723615', now, f); f.fail = True; t[0] += 10.5
        body, gz, stale = statbuilt.fetch('723615', now, f); self.assertTrue(stale); self.assertEqual(len(f.calls), 2)
        t[0] += 3; statbuilt.fetch('723615', now, f); self.assertEqual(len(f.calls), 2, 'a failed attempt also waits 10 s')
        t[0] += 200
        with self.assertRaises(statbuilt.Unavailable): statbuilt.fetch('723615', now, f)
    def test_no_copy_and_upstream_down(self):
        f = Fake(); f.fail = True
        with self.assertRaises(statbuilt.Unavailable) as c: statbuilt.fetch('723615', lambda: 5.0, f)
        self.assertNotIn('TESTTOKEN', str(c.exception)); self.assertNotIn('boom', str(c.exception))
    def test_reason_names_the_kind_of_failure_without_secrets(self):
        import ssl, socket, urllib.error
        w = lambda e: statbuilt.why(e, 'TESTTOKEN-not-real')
        self.assertIn('SSLCertVerificationError', w(urllib.error.URLError(ssl.SSLCertVerificationError('certificate verify failed: unable to get local issuer certificate'))))
        self.assertIn('pip install certifi', w(urllib.error.URLError(ssl.SSLCertVerificationError('certificate verify failed: certificate has expired'))))
        self.assertIn('getaddrinfo failed', w(urllib.error.URLError(socket.gaierror(11001, 'getaddrinfo failed'))))
        self.assertEqual(w(urllib.error.HTTPError('http://x/?token=TESTTOKEN-not-real', 403, 'no', {}, None)), 'HTTP 403')
        self.assertNotIn('TESTTOKEN', w(urllib.error.URLError('bad TESTTOKEN-not-real')))
        self.assertNotIn('boom', w(OSError('boom http://x/?token=TESTTOKEN-not-real')))
    def test_token_only_upstream_and_bad_ids(self):
        f = Fake(); statbuilt.fetch('723615', lambda: 1.0, f)
        self.assertIn('token=TESTTOKEN-not-real', f.calls[0]); self.assertIn('gid=723615', f.calls[0])
        for bad in ('', 'abc', '12', '1/../2', '12345678901'):
            with self.assertRaises(statbuilt.Unavailable): statbuilt.fetch(bad, lambda: 1.0, f)
    def test_not_json_is_an_error(self):
        f = Fake(); f.body = b'<html>login</html>'
        with self.assertRaises(statbuilt.Unavailable): statbuilt.fetch('723615', lambda: 1.0, f)

if __name__ == '__main__': unittest.main()
