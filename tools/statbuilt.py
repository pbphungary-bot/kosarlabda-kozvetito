"""The statbuilt advanced-stats feed: ONE game's JSON, fetched on the server and cached (owner 2026-12-01, developer's rules).

* The token is a secret and the same for every game: it lives only in the private, gitignored `.live-server.json` (key `statbuilt_token`) or in the
  environment variable STATBUILT_TOKEN; it is never written into a URL the browser sees, never logged, never part of an error text.
* Rate rule: the upstream of ONE game is asked at most once every 5 seconds (MIN_GAP; 10 s until 2026-12-18, then the developer allowed 5 s), counted from the last ATTEMPT, so a failing upstream is not hammered
  either. Every client (any number of OBS sources and builders) reads the cached copy. A request that finds the copy older than 5 s fetches again.
* If the upstream fails, the last good copy is served (marked stale) up to STALE_OK seconds; after that the error is passed on.
"""
import json, os, re, socket, ssl, threading, time, urllib.error, urllib.request

MIN_GAP = 5.0          # seconds between two upstream requests of the same game (the developer allowed 5 s on 2026-12-18; before that 10 s). Do NOT go lower: the source itself refreshes every 5 s
STALE_OK = 120.0       # a copy this old is still served when the upstream fails
MAX_GAMES = 60         # cached games kept (the oldest go)
GID = re.compile(r'^\d{4,9}$')
BASE = os.environ.get('STATBUILT_BASE', 'https://statbuilt.com/commendator/api.php')  # tests point this at a local fake server
_cache = {}            # gid -> {'t': last attempt, 'ok': time of the last good copy, 'body': bytes, 'gz': bytes, 'err': text or ''}
_locks = {}
_glock = threading.Lock()

def token():
    """The secret: environment first, then the private file; empty when there is none (the feed is then simply unavailable)."""
    t = os.environ.get('STATBUILT_TOKEN', '')
    if t: return t
    try: return str(json.load(open(os.environ.get('LIVE_SERVER_FILE', '.live-server.json'), encoding='utf-8')).get('statbuilt_token') or '')
    except Exception: return ''

class Unavailable(Exception): pass

def tls_context():
    """The certificate list for the https request: the `certifi` package when it is installed (a clean, current list), else None = Python's own (the system store). Needed on a Windows computer whose
    store still holds an expired root (error 'certificate has expired'); `python -m pip install certifi` fixes it. Verification is never switched off."""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception: return None

def why(e, tok=''):
    """A short, secret-free reason of a failed request: the error class and, for network / certificate errors, their own text (these never contain the URL); the token is scrubbed anyway."""
    if isinstance(e, urllib.error.HTTPError): out = f'HTTP {e.code}'
    else:
        r = e.reason if isinstance(e, urllib.error.URLError) else e
        out = f'{type(e).__name__}: {type(r).__name__}' if r is not e else type(e).__name__
        if isinstance(r, (ssl.SSLError, socket.gaierror, TimeoutError, ConnectionError)): out += f': {str(r)[:110]}'
    if 'CERTIFICATE_VERIFY_FAILED' in out or 'SSLCertVerificationError' in out: out += ' - fix: python -m pip install certifi, then restart'
    return out.replace(tok, '***') if tok else out

def fetch(gid, now=time.time, opener=urllib.request.urlopen):
    """(body, gz, stale) of one game. Raises Unavailable (text without any secret) when there is no usable copy."""
    import gzip
    if not GID.match(str(gid)): raise Unavailable('bad game id')
    gid = str(gid)
    with _glock: lock = _locks.setdefault(gid, threading.Lock())
    with lock:
        hit = _cache.get(gid); t = now()
        if hit and t - hit['t'] < MIN_GAP:  # inside the 5 s window: never ask upstream, even when the last attempt failed
            if hit['body'] and (not hit['err'] or t - hit['ok'] < STALE_OK): return hit['body'], hit['gz'], bool(hit['err'])
            raise Unavailable(hit['err'] or 'no data yet')
        tok = token()
        if not tok: raise Unavailable('no statbuilt token configured on this server')
        entry = hit or {'t': 0, 'ok': 0, 'body': b'', 'gz': b'', 'err': ''}
        entry['t'] = t
        try:
            req = urllib.request.Request(f'{BASE}?gid={gid}&token={tok}', headers={'User-Agent': 'kosarlabda-kozvetito-statbuilt-relay', 'Accept': 'application/json'})
            ctx = tls_context()
            with opener(req, timeout=10, **({'context': ctx} if ctx else {})) as r: body = r.read(3_000_000)
            json.loads(body.decode('utf-8'))  # must be JSON
            entry.update(ok=t, body=body, gz=gzip.compress(body, 4), err='')
        except Exception as e:
            entry['err'] = f'upstream failed ({why(e, tok)})'  # a scrubbed reason, never the raw text (a URL with the token could be in it)
            if not entry['body'] or t - entry['ok'] >= STALE_OK:
                _cache[gid] = entry; raise Unavailable(entry['err'])
        _cache[gid] = entry
        with _glock:
            while len(_cache) > MAX_GAMES: _cache.pop(next(iter(_cache)))
        return entry['body'], entry['gz'], bool(entry['err'])
