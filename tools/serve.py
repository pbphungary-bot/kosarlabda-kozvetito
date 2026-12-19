"""Server for the graphics studio and the live overlays (no caching of files).
Usage: python3 tools/serve.py [port] [--host 0.0.0.0] [--token SECRET]
  then open http://localhost:8000/graphics/ (studio), /graphics/live.html (link maker for OBS), /graphics/overlay.html?... (the OBS browser source).

The one central computer of the broadcast runs this (behind a tunnel, see docs/live-system.md): it relays the MKOSZ live feed at /live and caches it,
so any number of OBS browser sources (any number of games) cost one request per game and refresh to the feed server, not one per source.
With --token (or the LIVE_TOKEN environment variable) /live only answers requests that carry &token=SECRET: nobody else can use this machine as a relay.
"""
import http.server, sys, os, re, time, threading, gzip, json, hmac, subprocess, urllib.request, urllib.parse
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mkosz_names, statbuilt, sb_actions
GAME = re.compile(r'^w?hun[a-z0-9]*_\d{3,8}$')
CACHE_TTL = {'full': 1.0, 'last': 1.5}  # seconds a fetched feed is reused: one upstream request per game and second at most (owner 2026-12-09: as often as possible, the scoreboard shows the score); the feed itself changes about every 5 s
STALE_OK = 60.0                         # if the feed server fails, a copy younger than this is still served (marked with X-Live-Stale)
_names = {}                             # game -> {'t': time, 'body': bytes}: the official player names from the mkosz.hu match page (10 minutes)
_cache = {}                             # (game, kind) -> {'t': time, 'body': bytes, 'gz': bytes}
_locks = {}
_glock = threading.Lock()
TOKEN = os.environ.get('LIVE_TOKEN', '')
STATE_FILE = os.environ.get('LIVE_STATE_FILE', '.live-state.json')  # what is on air per game (survives a restart; not committed)
_state = {}                                                         # game -> {'rev': n, 'state': {...}}
_slock = threading.Lock()
try: _state = json.load(open(STATE_FILE, encoding='utf-8'))
except Exception: _state = {}

# The ONE global look of the team comparison (owner 2026-11-30): commentators cannot change it, only the owner through the admin key.
LOOKS = ('outline', 'fill', 'numbers', 'soft', 'clear', 'bars')  # exactly TEAM_LOOKS of graphics/js/templates.js (a test keeps them equal)
CONFIG_FILE = os.environ.get('LIVE_CONFIG_FILE', '.live-config.json')
ADMIN_KEY = os.environ.get('LIVE_ADMIN_KEY', '')  # from the private .live-server.json via the launcher; empty = nobody can change the look
# The owner's default ticks (2026-12-02): what the owner last ticked in the admin builder is the starting point of EVERY game that has no ticks of its own yet (all graphics, all games);
# a commentator's own ticks are saved per game (/live-state) and win over it. Lists of statistic keys per tick group; a missing group = the built-in package.
DEFAULT_GROUPS = ('teamStats', 'xStats', 'leaderStats', 'stats')  # team comparison, advanced stats, three leaders, player insert
KEY = re.compile(r'^[a-z0-9]{1,12}$')
def clean_defaults(d):
    """Only the four known groups, each a list of at most 20 short keys; an empty / missing / broken group is dropped (= the built-in package)."""
    out = {}
    for g in DEFAULT_GROUPS:
        v = (d or {}).get(g) if isinstance(d, dict) else None
        if isinstance(v, list):
            keys = [k for k in v if isinstance(k, str) and KEY.match(k)][:20]
            if keys: out[g] = keys
    return out
# The ONE global background of all live graphics (owner 2026-12-02): the court picture in colour (default) or in black and white.
BACKGROUNDS = ('color', 'bw')
def clean_keys(v):
    """A list of at most 120 short statistic keys (the advanced-stats rows the owner switched off); anything else is dropped."""
    return sorted({k for k in v if isinstance(k, str) and KEY.match(k)})[:120] if isinstance(v, list) else []
# The partner logo of each live graphic (owner 2026-12-08, per graphic since 2026-12-12): only the admin key changes it (the commentators cannot touch it). x / y = the middle of the logo in the 1920x1080 picture, w = its width in px.
LOGO_KINDS = ('tippmix', 'trio')
LOGO0 = {'on': False, 'kind': 'tippmix', 'x': 1740, 'y': 70, 'w': 260}
def clean_logo(v):
    """A valid logo setting: unknown / out-of-range fields fall back to the defaults (a logo off, Tippmix only, top right)."""
    v = v if isinstance(v, dict) else {}
    def num(k, lo, hi):
        x = v.get(k, LOGO0[k]); return int(x) if isinstance(x, (int, float)) and not isinstance(x, bool) and lo <= x <= hi else LOGO0[k]
    return {'on': v.get('on') is True, 'kind': v['kind'] if v.get('kind') in LOGO_KINDS else LOGO0['kind'], 'x': num('x', 0, 1920), 'y': num('y', 0, 1080), 'w': num('w', 40, 1200)}
LOGO_GRAPHICS = ('livestat', 'liveteam', 'liveleaders', 'livex', 'livestart', 'livecourt', 'livescore', 'livebox')  # the live graphics; each has its OWN logo setting (owner 2026-12-12: "if I switch it on for one, it must not be on the others")
HIDDEN_G0 = ['livecourt']  # graphics hidden from the commentators' page (owner 2026-12-12: Statisztika visible, Pálya hidden); the admin link always sees all. A stored ['livebox'] is the OLD default (box score admin-only) and becomes the new one
def clean_hidden_g(v):
    return [g for g in LOGO_GRAPHICS if g in v] if isinstance(v, list) else list(HIDDEN_G0)
def clean_logos(v):
    """The logo settings per graphic. An old flat setting (one logo for all) is copied to every graphic once, so the picture on air does not change."""
    if isinstance(v, dict) and any(k in v for k in ('on', 'kind', 'x', 'y', 'w')): v = {g: v for g in LOGO_GRAPHICS}
    v = v if isinstance(v, dict) else {}
    return {g: clean_logo(v.get(g)) for g in LOGO_GRAPHICS}
# The owner's defaults for the per-game look options of every graphic (owner 2026-12-12): a game that never had a choice starts from these, a commentator may change them for that game only. Same flat keys as the builder's state; only whitelisted keys, JSON values, small.
OPT_KEYS = ('scoreMode', 'startTeam', 'courtMode', 'courtScale', 'courtLogos', 'courtFit', 'startOutlineOn', 'startOutlineSize', 'startOutlineColor', 'courtOutlineOn', 'courtOutlineSize', 'courtOutlineColor', 'startPhotoScale', 'startPtsScale', 'startPoints', 'leaderColors', 'leaderOutlineOn', 'leaderOutlineSize', 'statOutlineOn', 'statOutlineSize', 'statOutlineColor', 'leaderShadowOn', 'leaderShadowSize', 'leaderTextShadow', 'leaderRound')
def clean_opt_defaults(v):
    if not isinstance(v, dict): return {}
    out = {k: v[k] for k in OPT_KEYS if k in v and isinstance(v[k], (bool, int, float, str, dict, list)) and len(json.dumps(v[k])) <= 1500}
    return out if len(json.dumps(out)) <= 8000 else {}
COURT_LOGO0 = {'on': False, 'opacity': 60, 'white': False}  # the Tippmix logo inside the centre circle of the court on every live graphic (owner 2026-12-12): ONE global option, opacity in percent, optionally the whole circle white
def clean_court_logo(v):
    v = v if isinstance(v, dict) else {}
    o = v.get('opacity', COURT_LOGO0['opacity'])
    return {'on': v.get('on') is True, 'opacity': int(o) if isinstance(o, (int, float)) and not isinstance(o, bool) and 10 <= o <= 100 else COURT_LOGO0['opacity'], 'white': v.get('white') is True}
BOX_KEYS = ('on', 'off', 'shadow', 'head', 'line')  # the owner's colours of the live box score "Statisztika" (2026-12-12): players on the floor / the others / text outline / column heads / the line under the team ('' = the built-in colour)
def clean_box_style(v):
    v = v if isinstance(v, dict) else {}
    return {k: (v[k].lower() if isinstance(v.get(k), str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v[k]) else '') for k in BOX_KEYS}
REFEREE_CHANGES_URL = os.environ.get('REFEREE_CHANGES_URL', 'https://raw.githubusercontent.com/pbphungary-bot/kosarlabda-kozvetito/main/data/referee_changes.json')  # '' = only the local file
_ref_cache = {'body': None, 'at': 0}
_hidden_g_set = False  # True once the owner has chosen the visible graphics himself (kept in the config file only, not in the answer)
CORNER_X_MAX = 380000  # characters of the saved corner box (a QR picture is a small data URL; a big photo does not belong here)
def clean_corner_x(v):
    """The corner box (QR code etc.) that comes up with the advanced statistics (owner 2026-12-19): None = none, else the corner page's own config (a dict) without any video; anything else / too big = None."""
    if not isinstance(v, dict): return None
    c = dict(v); ct = dict(c.get('content') if isinstance(c.get('content'), dict) else {})
    if ct.get('kind') not in ('qr', 'image'): return None  # a video cannot be kept on the server
    for k in ('vid', 'vdur', 'name'): ct.pop(k, None)
    c['content'] = ct; c.pop('sound', None)
    try:
        if len(json.dumps(c, ensure_ascii=False)) > CORNER_X_MAX: return None
    except Exception: return None
    return c
_config = {'look': 'outline', 'rev': 0, 'defaults': {}, 'background': 'color', 'hiddenX': [], 'logo': clean_logos(None), 'boxStyle': clean_box_style(None), 'courtLogo': dict(COURT_LOGO0), 'optDefaults': {}, 'hiddenG': list(HIDDEN_G0)}  # hiddenX: advanced-stat rows the owner switched off for everybody (owner 2026-12-02)
_clock = threading.Lock()
try:
    _c = json.load(open(CONFIG_FILE, encoding='utf-8'))
    _config = {'look': _c['look'] if _c.get('look') in LOOKS else 'outline', 'rev': int(_c.get('rev', 0)), 'defaults': clean_defaults(_c.get('defaults')), 'background': _c['background'] if _c.get('background') in BACKGROUNDS else 'color', 'hiddenX': clean_keys(_c.get('hiddenX')), 'logo': clean_logos(_c.get('logo')), 'boxStyle': clean_box_style(_c.get('boxStyle')), 'courtLogo': clean_court_logo(_c.get('courtLogo')), 'optDefaults': clean_opt_defaults(_c.get('optDefaults')), 'hiddenG': clean_hidden_g(list(HIDDEN_G0) if (not _c.get('hiddenGSet') and _c.get('hiddenG') == ['livebox']) else _c.get('hiddenG'))}
    if _c.get('cornerXHidden') is True: _config['cornerXHidden'] = True
    if clean_corner_x(_c.get('cornerX')): _config['cornerX'] = clean_corner_x(_c.get('cornerX'))  # present in the answer only when a box is saved
    _hidden_g_set = bool(_c.get('hiddenGSet'))  # False + a stored ['livebox'] = the OLD default (never chosen by the owner): the new default applies
except Exception: pass

def is_admin(key):
    """True only for the right admin key (constant-time compare); with no admin key configured nobody is admin."""
    return bool(ADMIN_KEY) and hmac.compare_digest(str(key or '').encode('utf-8'), ADMIN_KEY.encode('utf-8'))

def get_config():
    with _clock: return dict(_config)

def _save_config():
    try:
        tmp = CONFIG_FILE + '.tmp'
        json.dump({**_config, 'hiddenGSet': _hidden_g_set}, open(tmp, 'w', encoding='utf-8')); os.replace(tmp, CONFIG_FILE)
    except Exception: pass  # the setting still works from memory

def set_look(look):
    """Stores the global look (written atomically, survives a restart). Returns the new config, or None for a look that does not exist."""
    if look not in LOOKS: return None
    with _clock:
        _config['look'] = look; _config['rev'] += 1
        _save_config()
        return dict(_config)

def set_background(bg):
    """Stores the global court background ('color' | 'bw'). Returns the new config, or None for a value that does not exist."""
    if bg not in BACKGROUNDS: return None
    with _clock:
        if _config['background'] != bg: _config['background'] = bg; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_hidden_x(keys):
    """Stores which advanced-stat rows are switched off for everybody (the complete list). Returns the new config, or None when the value is not a list."""
    if not isinstance(keys, list): return None
    new = clean_keys(keys)
    with _clock:
        if new != _config['hiddenX']: _config['hiddenX'] = new; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_logo(logo):
    """Stores the partner logo of ONE graphic: {graphic, ...fields}; the fields given replace the stored ones. Returns the new config, or None when the value is bad."""
    if not isinstance(logo, dict) or logo.get('graphic') not in LOGO_GRAPHICS: return None
    g = logo['graphic']
    with _clock:
        new = clean_logo({**_config['logo'][g], **{k: v for k, v in logo.items() if k != 'graphic'}})
        if new != _config['logo'][g]: _config['logo'] = {**_config['logo'], g: new}; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_corner_x(v):
    """Stores (or, with None, removes) the corner box of the advanced statistics. Returns the new config, or None when the value is bad."""
    new = None if v is None else clean_corner_x(v)
    if v is not None and new is None: return None
    with _clock:
        if new != _config.get('cornerX'):
            if new is None: _config.pop('cornerX', None)
            else: _config['cornerX'] = new
            _config['rev'] += 1; _save_config()
        return dict(_config)

def set_corner_x_hidden(v):
    """Hides / shows the saved corner box without deleting it (the key is in the answer only while hidden). Returns the new config, or None when the value is not a boolean."""
    if not isinstance(v, bool): return None
    with _clock:
        if v != bool(_config.get('cornerXHidden')):
            if v: _config['cornerXHidden'] = True
            else: _config.pop('cornerXHidden', None)
            _config['rev'] += 1; _save_config()
        return dict(_config)

def set_court_logo(patch):
    """Stores the global court-centre logo option (the fields given replace the stored ones). Returns the new config, or None when the value is not an object."""
    if not isinstance(patch, dict): return None
    with _clock:
        new = clean_court_logo({**_config['courtLogo'], **patch})
        if new != _config['courtLogo']: _config['courtLogo'] = new; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_hidden_g(v):
    """Replaces the list of graphics hidden from the commentators. Returns the new config, or None when the value is not a list."""
    if not isinstance(v, list): return None
    with _clock:
        global _hidden_g_set
        new = clean_hidden_g(v); _hidden_g_set = True
        if new != _config['hiddenG']: _config['hiddenG'] = new; _config['rev'] += 1
        _save_config()
        return dict(_config)

def set_opt_defaults(v):
    """Replaces the owner's option defaults (the builder sends the complete set). Returns the new config, or None when the value is not an object."""
    if not isinstance(v, dict): return None
    with _clock:
        new = clean_opt_defaults(v)
        if new != _config['optDefaults']: _config['optDefaults'] = new; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_box_style(patch):
    """Stores the box score colours (the fields given replace the stored ones; '' or an invalid colour clears one). Returns the new config, or None when the value is not an object."""
    if not isinstance(patch, dict): return None
    with _clock:
        new = clean_box_style({**_config['boxStyle'], **{k: patch[k] for k in BOX_KEYS if k in patch}})
        if new != _config['boxStyle']: _config['boxStyle'] = new; _config['rev'] += 1; _save_config()
        return dict(_config)

def set_defaults(defaults):
    """Stores the owner's default ticks (the groups given replace the stored ones; a group sent empty is cleared). Returns the new config, or None when nothing valid was sent."""
    if not isinstance(defaults, dict) or not any(g in defaults for g in DEFAULT_GROUPS): return None
    with _clock:
        new = dict(_config['defaults'])
        for g in DEFAULT_GROUPS:
            if g in defaults:
                c = clean_defaults({g: defaults[g]}).get(g)
                if c: new[g] = c
                else: new.pop(g, None)
        if new != _config['defaults']: _config['defaults'] = new; _config['rev'] += 1; _save_config()
        return dict(_config)

# Version stamp and "Update now" (owner 2026-11-30): the builder shows which code runs; the owner's admin link can pull the newest code and restart the server.
SUPERVISED = os.environ.get('LIVE_SUPERVISED') == '1'      # set by tools/live_server.py: it starts this server again when it exits
NO_FETCH = os.environ.get('LIVE_NO_GIT_FETCH') == '1'      # tests: never touch the network
DRY_UPDATE = os.environ.get('LIVE_UPDATE_DRYRUN') == '1'   # tests: the update button changes nothing
_ver = {'behind': None, 'checked': 0.0}
_vlock = threading.Lock()

def git(*args, timeout=60):
    """Runs git in the project folder; returns (ok, text). Never raises (git missing / not a clone = not ok)."""
    try:
        r = subprocess.run(['git', *args], capture_output=True, text=True, timeout=timeout)
        return r.returncode == 0, ((r.stdout or '') + (r.stderr or '')).strip()
    except Exception as e:
        return False, str(e)

def _refresh_behind():
    """How many commits origin/main has that this clone lacks (None when it cannot be told); looked up at most every 10 minutes, in the background."""
    ok, _ = (True, '') if NO_FETCH else git('fetch', '--quiet', 'origin', 'main', timeout=40)
    behind = None
    if ok and not NO_FETCH:
        ok2, out = git('rev-list', '--count', 'HEAD..origin/main')
        if ok2 and out.isdigit(): behind = int(out)
    with _vlock: _ver['behind'] = behind; _ver['checked'] = time.time()

def get_version():
    """{'head': short commit, 'date': commit date, 'behind': n or None, 'supervised': bool}: what runs here and whether a newer version exists."""
    ok, head = git('rev-parse', '--short', 'HEAD'); ok2, date = git('log', '-1', '--format=%cs')
    with _vlock:
        stale = time.time() - _ver['checked'] > 600
        if stale: _ver['checked'] = time.time()  # one background check at a time
        behind = _ver['behind']
    if stale: threading.Thread(target=_refresh_behind, daemon=True).start()
    return {'head': head if ok else None, 'date': date if ok2 else None, 'behind': behind, 'supervised': SUPERVISED}

def run_update():
    """The owner's "Update now": git pull --ff-only; when the code changed and the launcher supervises this server, the server exits a moment later and is started again with the new code."""
    if DRY_UPDATE: return {'ok': True, 'changed': False, 'restarting': False, 'message': 'próba: nem történt változás'}
    ok, before = git('rev-parse', 'HEAD')
    if not ok: return {'ok': False, 'changed': False, 'restarting': False, 'message': 'A mappa nem git-másolat, nem frissíthető innen.'}
    ok, out = git('pull', '--ff-only', timeout=90)
    if not ok: return {'ok': False, 'changed': False, 'restarting': False, 'message': 'A frissítés nem sikerült: ' + out[-300:]}
    ok2, after = git('rev-parse', 'HEAD')
    changed = ok2 and after != before
    with _vlock: _ver['checked'] = 0.0; _ver['behind'] = 0 if changed else _ver['behind']
    restarting = changed and SUPERVISED
    if restarting: threading.Timer(1.5, lambda: os._exit(0)).start()  # the reply goes out first; the launcher restarts the server within seconds
    return {'ok': True, 'changed': changed, 'restarting': restarting, 'message': ('Frissítve, a szerver újraindul.' if restarting else 'Frissítve, de a szervert kézzel kell újraindítani (nem a megszokott indítóval fut).') if changed else 'Már a legfrissebb változat fut.'}

def get_state(game):
    """What the builder put on air for a game: {'rev': n, 'state': {...}} (rev 0 = nothing chosen yet)."""
    with _slock: return dict(_state.get(game) or {'rev': 0, 'state': {}})

def set_state(game, state):
    """The builder's choice (graphic + settings) of a game; the overlay in OBS follows it. rev rises with every change."""
    with _slock:
        rev = int((_state.get(game) or {}).get('rev', 0)) + 1
        _state[game] = {'rev': rev, 'state': state}
        while len(_state) > 300: _state.pop(next(iter(_state)))  # the oldest games go
        try:
            tmp = STATE_FILE + '.tmp'
            json.dump(_state, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False); os.replace(tmp, STATE_FILE)
        except Exception: pass  # the choice still works from memory
        return dict(_state[game])


# The self-controlled / mixed scoreboard (owner 2026-12-11, graphics/scoreboard.html): one state per game, changed by PATCHES (a control click touches only its own keys),
# the clock and shot clock are stamped with THIS machine's time so every browser (control page, OBS) counts from the same moment.
SB_FILE = os.environ.get('LIVE_SCOREBOARD_FILE', '.live-scoreboard.json')
SB_KEYS = ('src', 'score', 'fouls', 'timeouts', 'period', 'names', 'clock', 'shot', 'opts')
_sb = {}
_sblock = threading.RLock()  # re-entrant: a dock action reads the state and patches it under one lock
try: _sb = json.load(open(SB_FILE, encoding='utf-8'))
except Exception: _sb = {}

def get_sb(game):
    """{'rev': n, 'now': server time, 'state': {...}} of a game's scoreboard (rev 0 = never touched)."""
    with _sblock: e = _sb.get(game) or {'rev': 0, 'state': {}}
    return {'rev': e['rev'], 'now': time.time(), 'state': e['state']}

def patch_sb(game, patch):
    """Merge a patch (only the known top-level keys, each replaced as a whole) and stamp the clock keys with the server time."""
    now = time.time()
    with _sblock:
        e = _sb.get(game) or {'rev': 0, 'state': {}}
        for k in SB_KEYS:
            if k not in patch: continue
            v = patch[k]
            if k in ('clock', 'shot') and isinstance(v, dict): v = dict(v, at=now)
            e['state'][k] = v
        e['rev'] += 1
        _sb[game] = e
        while len(_sb) > 300: _sb.pop(next(iter(_sb)))
        try:
            tmp = SB_FILE + '.tmp'
            json.dump(_sb, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False); os.replace(tmp, SB_FILE)
        except Exception: pass
    return get_sb(game)


# Hardware key pad (Stream Dock, owner 2026-12-19): a key calls /scoreboard-action?dock=<name>&do=<action>. The DOCK (any short name, one per person / place) points at the game
# it controls (/dock-game), so the keys never change from match to match; the pointer and the last command are kept in .live-docks.json (gitignored).
DOCK_FILE = os.environ.get('LIVE_DOCKS_FILE', '.live-docks.json')
DOCK = re.compile(r'^[A-Za-z0-9_-]{1,24}$')
_docks = {}
try: _docks = json.load(open(DOCK_FILE, encoding='utf-8'))
except Exception: _docks = {}

def _save_docks():
    try:
        tmp = DOCK_FILE + '.tmp'
        json.dump(_docks, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False); os.replace(tmp, DOCK_FILE)
    except Exception: pass

def dock_info(dock):
    with _sblock: d = dict(_docks.get(dock) or {})
    return {'dock': dock, 'game': d.get('game') or '', 'last': d.get('last')}

def dock_set_game(dock, game):
    with _sblock:
        _docks.setdefault(dock, {})['game'] = game
        while len(_docks) > 100: _docks.pop(next(iter(_docks)))
        _save_docks()
    return dock_info(dock)

def run_action(game, do, dock=None, now=None):
    """Apply one key press to a game's scoreboard -> (ok, message, answer-of-the-state or None). Nothing changes when an item is automatic (see sb_actions)."""
    now = time.time() if now is None else now
    with _sblock:
        patch, msg = sb_actions.apply((_sb.get(game) or {}).get('state') or {}, do, now)
        ans = patch_sb(game, patch) if patch else None
        if dock:
            _docks.setdefault(dock, {})['last'] = {'do': do, 'ok': bool(patch), 'msg': msg, 'at': now, 'game': game}
            _save_docks()
    return bool(patch), msg, ans


def fetch_feed(game, kind):
    """The feed text of one game (cached; one upstream request at a time per game and kind). Returns (body, gz, stale)."""
    key = (game, kind)
    with _glock: lock = _locks.setdefault(key, threading.Lock())
    with lock:
        hit = _cache.get(key)
        if hit and time.time() - hit['t'] < CACHE_TTL[kind]: return hit['body'], hit['gz'], False
        try:
            req = urllib.request.Request(f'https://netcasting4.webpont.com/storage/{kind}{game}.html', headers={'User-Agent': 'kosarlabda-kozvetito-live-relay'})
            with urllib.request.urlopen(req, timeout=10) as r: body = r.read(3_000_000)
            _cache[key] = hit = {'t': time.time(), 'body': body, 'gz': gzip.compress(body, 4)}
            return hit['body'], hit['gz'], False
        except Exception:
            if hit and time.time() - hit['t'] < STALE_OK: return hit['body'], hit['gz'], True
            raise

def official_names(game):
    """{player number: correctly spelled name} of a game (the feed writes ő / ű as '?'), cached; a copy up to 6 hours old is served when mkosz.hu does not answer."""
    hit = _names.get(game)
    if hit and time.time() - hit['t'] < 600: return hit['body']
    try:
        body = json.dumps({'names': mkosz_names.fetch_names(game)}, ensure_ascii=False).encode('utf-8')
        _names[game] = {'t': time.time(), 'body': body}
        return body
    except Exception:
        if hit and time.time() - hit['t'] < 21600: return hit['body']
        raise

class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)): return  # a client that hung up is normal (2026-12-07: WinError 10053 tracebacks filled the window)
        super().handle_error(request, client_address)

class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        # /live?game=whun_135563&kind=full|last[&token=..] : relay of the public MKOSZ live boxscore feed (the feed server sends no CORS header,
        # so a browser cannot read it directly, and it refuses cloud networks; this machine's own connection is accepted). Only that one URL shape is fetched.
        u = urllib.parse.urlparse(self.path)
        if u.path == '/mkosz': return self._mkosz(u)
        if u.path == '/referee-changes': return self._referee_changes(u)
        if u.path == '/live-state': return self._state_get(u)
        if u.path == '/scoreboard-state': return self._sb_get(u)
        if u.path == '/scoreboard-action': return self._sb_action(u)
        if u.path == '/dock-game': return self._dock_game(u)
        if u.path == '/live-config': return self._config_get(u)
        if u.path == '/live-version': return self._version_get(u)
        if u.path == '/stat': return self._stat(u)
        if u.path != '/live': return super().do_GET()
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]; kind = (q.get('kind') or ['full'])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game) or kind not in CACHE_TTL: return self._reply(400, b'bad request')
        try: body, gz, stale = fetch_feed(game, kind)
        except Exception as e: return self._reply(502, f'upstream unreachable: {e}'.encode('utf-8', 'replace')[:300])  # only the FETCH is guarded: a client that left while we answered is not "upstream unreachable"
        self._reply(200, body, gz if 'gzip' in (self.headers.get('Accept-Encoding') or '') else None, stale)
    def do_POST(self):
        # /live-state?game=..[&token=..] with a JSON body {"state": {...}}: the builder puts a graphic on air for a game
        u = urllib.parse.urlparse(self.path)
        if u.path == '/live-config': return self._config_post(u)
        if u.path == '/live-update': return self._update_post(u)
        if u.path == '/scoreboard-state': return self._sb_post(u)
        if u.path == '/dock-game': return self._dock_game(u)
        if u.path != '/live-state': return self._reply(404, b'not found')
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game): return self._reply(400, b'bad request')
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > 4096: return self._reply(400, b'bad size')
            state = json.loads(self.rfile.read(n).decode('utf-8')).get('state')
            if not isinstance(state, dict): return self._reply(400, b'bad state')
        except Exception: return self._reply(400, b'bad json')
        self._reply(200, json.dumps(set_state(game, state), ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def do_OPTIONS(self):
        self.send_response(204); self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); self.send_header('Access-Control-Allow-Headers', 'Content-Type'); self.send_header('Content-Length', '0'); self.end_headers()
    def _state_get(self, u):
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game): return self._reply(400, b'bad request')
        self._reply(200, json.dumps(get_state(game), ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _sb_get(self, u):
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game): return self._reply(400, b'bad request')
        self._reply(200, json.dumps(get_sb(game), ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _sb_post(self, u):
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game): return self._reply(400, b'bad request')
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > 4096: return self._reply(400, b'bad size')
            patch = json.loads(self.rfile.read(n).decode('utf-8')).get('patch')
            if not isinstance(patch, dict): return self._reply(400, b'bad patch')
        except Exception: return self._reply(400, b'bad json')
        self._reply(200, json.dumps(patch_sb(game, patch), ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _dock_game(self, u):
        # GET /dock-game?dock=<name>[&token=..] : which game the dock controls and its last command ; POST … &game=<code> : point the dock at a game
        q = urllib.parse.parse_qs(u.query); dock = (q.get('dock') or [''])[0]; game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not DOCK.match(dock): return self._reply(400, b'bad dock name')
        if self.command == 'POST':
            if not GAME.match(game): return self._reply(400, b'bad game code')
            info = dock_set_game(dock, game)
        else: info = dock_info(dock)
        self._reply(200, json.dumps(info, ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _sb_action(self, u):
        # GET /scoreboard-action?dock=<name>|game=<code>&do=<action>[&token=..] : one key press of the hardware pad (see tools/sb_actions.py)
        q = urllib.parse.parse_qs(u.query); dock = (q.get('dock') or [''])[0]; game = (q.get('game') or [''])[0]; do = (q.get('do') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if dock:
            if not DOCK.match(dock): return self._reply(400, b'bad dock name')
            game = dock_info(dock)['game']
            if not game: return self._reply(409, json.dumps({'ok': False, 'msg': 'ennek a docknak még nincs meccse – az eredményjelző oldalon állítsd be'}, ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
        if not GAME.match(game): return self._reply(400, b'bad request')
        ok, msg, ans = run_action(game, do, dock or None)
        self._reply(200 if ok else 409, json.dumps({'ok': ok, 'msg': msg, 'game': game}, ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _version_get(self, u):
        # /live-version[?token=..] : which code runs here (short commit, date), whether a newer one exists, and whether the launcher restarts the server by itself
        q = urllib.parse.parse_qs(u.query)
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        self._reply(200, json.dumps(get_version()).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _update_post(self, u):
        # POST /live-update?admin=<key>[&token=..] : only the owner; pulls the newest code and restarts the server
        q = urllib.parse.parse_qs(u.query)
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not is_admin((q.get('admin') or [''])[0]): return self._reply(403, b'admin key missing or wrong')
        self._reply(200, json.dumps(run_update(), ensure_ascii=False).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _config_get(self, u):
        # /live-config[?token=..][&admin=..] : the global team comparison look; with &admin=<key> the answer also says whether that key is the right one (the builder shows the look controls only then)
        q = urllib.parse.parse_qs(u.query)
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        out = get_config()
        if q.get('admin'): out['admin'] = is_admin(q['admin'][0])
        self._reply(200, json.dumps(out).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _config_post(self, u):
        # POST /live-config?admin=<key>[&token=..] with {"look": "outline"}: only the owner (admin key) changes the look; everybody else gets 403
        q = urllib.parse.parse_qs(u.query)
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not is_admin((q.get('admin') or [''])[0]): return self._reply(403, b'admin key missing or wrong')
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > CORNER_X_MAX + 4096: return self._reply(400, b'bad size')
            body = json.loads(self.rfile.read(n).decode('utf-8'))
            if not isinstance(body, dict): return self._reply(400, b'bad json')
            if n > 4096 and 'cornerX' not in body: return self._reply(400, b'bad size')
        except Exception: return self._reply(400, b'bad json')
        if not any(k in body for k in ('cornerX', 'cornerXHidden', 'look', 'defaults', 'background', 'hiddenX', 'logo', 'boxStyle', 'courtLogo', 'optDefaults', 'hiddenG')): return self._reply(400, b'nothing to set')
        cfg = None
        if 'look' in body:
            cfg = set_look(body['look'])
            if cfg is None: return self._reply(400, b'unknown look')
        if 'background' in body:
            cfg = set_background(body['background'])
            if cfg is None: return self._reply(400, b'unknown background')
        if 'hiddenX' in body:
            cfg = set_hidden_x(body['hiddenX'])
            if cfg is None: return self._reply(400, b'bad hiddenX')
        if 'logo' in body:
            cfg = set_logo(body['logo'])
            if cfg is None: return self._reply(400, b'bad logo')
        if 'hiddenG' in body:
            cfg = set_hidden_g(body['hiddenG'])
            if cfg is None: return self._reply(400, b'bad hiddenG')
        if 'optDefaults' in body:
            cfg = set_opt_defaults(body['optDefaults'])
            if cfg is None: return self._reply(400, b'bad optDefaults')
        if 'cornerX' in body:
            cfg = set_corner_x(body['cornerX'])
            if cfg is None: return self._reply(400, b'bad cornerX')
        if 'cornerXHidden' in body:
            cfg = set_corner_x_hidden(body['cornerXHidden'])
            if cfg is None: return self._reply(400, b'bad cornerXHidden')
        if 'courtLogo' in body:
            cfg = set_court_logo(body['courtLogo'])
            if cfg is None: return self._reply(400, b'bad courtLogo')
        if 'boxStyle' in body:
            cfg = set_box_style(body['boxStyle'])
            if cfg is None: return self._reply(400, b'bad boxStyle')
        if 'defaults' in body:
            cfg = set_defaults(body['defaults'])
            if cfg is None: return self._reply(400, b'bad defaults')
        self._reply(200, json.dumps(cfg).encode('utf-8'), ctype='application/json; charset=utf-8')
    def _stat(self, u):
        # /stat?gid=723615[&token=..] : the statbuilt advanced-stats JSON of one game (FullField game id); fetched with the secret statbuilt token, cached, at most one upstream request per game every 5 s (tools/statbuilt.py)
        q = urllib.parse.parse_qs(u.query); gid = (q.get('gid') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not statbuilt.GID.match(gid): return self._reply(400, b'bad request')
        try:
            body, gz, stale = statbuilt.fetch(gid)
            self._reply(200, body, gz if 'gzip' in (self.headers.get('Accept-Encoding') or '') else None, stale, ctype='application/json; charset=utf-8')
        except statbuilt.Unavailable as e: self._reply(424, f'statbuilt: {e}'.encode('utf-8', 'replace')[:200])  # 424, not 502: Cloudflare replaces an origin 502 with its own page and the reason would be lost
        except Exception as e: self._reply(424, f'statbuilt: unexpected error ({type(e).__name__})'.encode('utf-8', 'replace')[:200])
    def _referee_changes(self, u):
        # /referee-changes[?token=..]: the recent changes of already known referees / controllers (data/referee_changes.json, written by scripts/update_referees.py every 30 minutes on GitHub).
        # The central computer's own clone is only as fresh as its last git pull, so the newest file is read from GitHub (cached 60 s); the local file is the fallback.
        q = urllib.parse.parse_qs(u.query)
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        body, now = None, time.time()
        if REFEREE_CHANGES_URL:
            if _ref_cache['body'] is not None and now - _ref_cache['at'] < 60: body = _ref_cache['body']
            else:
                try:
                    req = urllib.request.Request(REFEREE_CHANGES_URL, headers={'User-Agent': 'BasketballDashboard/1.0'})
                    with urllib.request.urlopen(req, timeout=8) as r: body = r.read()
                    json.loads(body); _ref_cache.update(body=body, at=now)
                except Exception: body = _ref_cache['body']
        if body is None:
            try: body = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'referee_changes.json'), 'rb').read()
            except Exception: body = b'{"updated_at": null, "changes": []}'
        self._reply(200, body, ctype='application/json; charset=utf-8')
    def _mkosz(self, u):
        # /mkosz?game=whunu18_142813[&token=..] : the official spelling of the players' names (JSON), see tools/mkosz_names.py
        q = urllib.parse.parse_qs(u.query); game = (q.get('game') or [''])[0]
        if TOKEN and (q.get('token') or [''])[0] != TOKEN: return self._reply(403, b'token missing or wrong')
        if not GAME.match(game): return self._reply(400, b'bad request')
        try: self._reply(200, official_names(game), ctype='application/json; charset=utf-8')
        except Exception as e: self._reply(502, f'mkosz.hu unreachable: {e}'.encode('utf-8', 'replace')[:300])
    def _reply(self, code, body, gz=None, stale=False, ctype='text/plain; charset=utf-8'):
        try:
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Access-Control-Allow-Origin', '*')
            if stale: self.send_header('X-Live-Stale', '1')
            if gz is not None: self.send_header('Content-Encoding', 'gzip'); body = gz
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (ConnectionError, TimeoutError):
            pass  # the client (OBS, a browser, the tunnel) went away while we answered: nothing to send to, nothing to report
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass

if __name__ == '__main__':
    args = sys.argv[1:]
    host = '127.0.0.1'
    if '--host' in args: i = args.index('--host'); host = args[i + 1]; del args[i:i + 2]
    if '--admin-key' in args: i = args.index('--admin-key'); ADMIN_KEY = args[i + 1]; del args[i:i + 2]
    if '--token' in args: i = args.index('--token'); TOKEN = args[i + 1]; del args[i:i + 2]
    port = int(args[0]) if args else 8000
    H.extensions_map.update({'.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.js': 'text/javascript', '.mjs': 'text/javascript', '.otf': 'font/otf'})
    print(f'Grafika Stúdió: http://localhost:{port}/graphics/   Élő linkek: http://localhost:{port}/graphics/live.html' + ('   (token kötelező az élő lekéréshez)' if TOKEN else ''))
    Server((host, port), H).serve_forever()
