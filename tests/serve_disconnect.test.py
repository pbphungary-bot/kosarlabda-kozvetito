#!/usr/bin/env python3
"""A client that hangs up while the relay answers (OBS / the tunnel cancelled the request) must be silent: no traceback, no bogus 502 on a dead socket."""
import io, sys, unittest, contextlib
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import serve


class Dead:
    def write(self, b): raise ConnectionAbortedError(10053, 'connection aborted')


class T(unittest.TestCase):
    def test_reply_to_a_client_that_left_is_silent(self):
        h = object.__new__(serve.H)
        h.wfile = Dead(); h.request_version = 'HTTP/1.1'; h.requestline = 'GET / HTTP/1.1'; h.command = 'GET'; h.client_address = ('127.0.0.1', 1)
        h._headers_buffer = []; h.close_connection = True
        h.send_response = lambda *a, **k: None; h.send_header = lambda *a, **k: None
        h.end_headers = lambda: Dead().write(b'x')  # the headers already fail
        h._reply(200, b'feed')  # must not raise

    def test_server_ignores_connection_errors_but_not_real_ones(self):
        srv = serve.Server(('127.0.0.1', 0), serve.H, bind_and_activate=False)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            try: raise ConnectionAbortedError(10053, 'x')
            except ConnectionAbortedError: srv.handle_error(None, ('127.0.0.1', 1))
        self.assertEqual(err.getvalue(), '')
        with contextlib.redirect_stderr(err):
            try: raise ValueError('a real bug')
            except ValueError: srv.handle_error(None, ('127.0.0.1', 1))
        self.assertIn('ValueError', err.getvalue())


if __name__ == '__main__':
    unittest.main()
