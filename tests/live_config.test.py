"""The global look of the team comparison and its admin lock (tools/serve.py /live-config, tools/live_server.py admin key). Run: python3 tests/live_config.test.py"""
import json, os, re, socket, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request, importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY, ADMIN = 'access-key', 'owner-admin-key'
LOGO1 = {'on': False, 'kind': 'tippmix', 'x': 1740, 'y': 70, 'w': 260}
GR = ('livestat', 'liveteam', 'liveleaders', 'livex', 'livestart', 'livecourt', 'livescore', 'livebox')
LOGO0 = {g: dict(LOGO1) for g in GR}
COURT0 = {'on': False, 'opacity': 60, 'white': False}
BOX0 = {'on': '', 'off': '', 'shadow': '', 'head': '', 'line': ''}


def free_port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def call(port, query='', body=None, path='/live-config'):
    req = urllib.request.Request(f'http://127.0.0.1:{port}{path}{query}', data=None if body is None else json.dumps(body).encode(), method='GET' if body is None else 'POST')
    try:
        with urllib.request.urlopen(req, timeout=5) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, e.read().decode()


class Server:
    def __init__(self, cfg, admin=ADMIN):
        self.port = free_port()
        env = {**os.environ, 'LIVE_CONFIG_FILE': cfg, 'LIVE_STATE_FILE': cfg + '.state'}
        env['REFEREE_CHANGES_URL'] = ''  # tests never reach GitHub: the local data file answers
        env.pop('LIVE_ADMIN_KEY', None)
        if admin: env['LIVE_ADMIN_KEY'] = admin
        self.p = subprocess.Popen([sys.executable, str(ROOT / 'tools' / 'serve.py'), str(self.port), '--token', KEY], env=env, stdout=subprocess.DEVNULL)
        for _ in range(50):
            try: socket.create_connection(('127.0.0.1', self.port), 0.2).close(); return
            except OSError: time.sleep(0.1)
        raise RuntimeError('server did not start')
    def stop(self): self.p.terminate(); self.p.wait(5)


class LiveConfig(unittest.TestCase):
    def setUp(self):
        self.cfg = str(Path(tempfile.mkdtemp()) / 'config.json'); self.s = Server(self.cfg)
    def tearDown(self): self.s.stop()

    def test_default_is_outline_and_needs_the_access_key(self):
        self.assertEqual(call(self.s.port, f'?token={KEY}'), (200, {'look': 'outline', 'rev': 0, 'defaults': {}, 'background': 'color', 'hiddenX': [], 'logo': LOGO0, 'boxStyle': BOX0, 'courtLogo': COURT0, 'optDefaults': {}, 'hiddenG': ['livecourt']}))
        self.assertEqual(call(self.s.port)[0], 403)

    def test_only_the_right_admin_key_changes_the_look(self):
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'look': 'soft'})[0], 403, 'no admin key')
        self.assertEqual(call(self.s.port, f'?token={KEY}&admin=wrong', {'look': 'soft'})[0], 403, 'wrong admin key')
        self.assertEqual(call(self.s.port, f'?admin={ADMIN}', {'look': 'soft'})[0], 403, 'the access key is still needed')
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['look'], 'outline', 'nothing changed so far')
        self.assertEqual(call(self.s.port, f'?token={KEY}&admin={ADMIN}', {'look': 'soft'}), (200, {'look': 'soft', 'rev': 1, 'defaults': {}, 'background': 'color', 'hiddenX': [], 'logo': LOGO0, 'boxStyle': BOX0, 'courtLogo': COURT0, 'optDefaults': {}, 'hiddenG': ['livecourt']}))
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['look'], 'soft')

    def test_only_known_looks(self):
        for look in ('nope', '', None, 5): self.assertEqual(call(self.s.port, f'?token={KEY}&admin={ADMIN}', {'look': look})[0], 400)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['look'], 'outline')

    def test_default_ticks_are_the_owners_only_and_survive_a_restart(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'defaults': {'xStats': ['efg']}})[0], 403, 'a commentator cannot set them')
        c, j = call(self.s.port, adm, {'defaults': {'teamStats': ['fg', 'reb'], 'xStats': ['efg', 'ppp']}})
        self.assertEqual((c, j['defaults'], j['rev']), (200, {'teamStats': ['fg', 'reb'], 'xStats': ['efg', 'ppp']}, 1))
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['defaults']['xStats'], ['efg', 'ppp'], 'everybody reads them')
        # one group replaced, one cleared (= back to the built-in package); unknown groups and bad keys never get in; the look is untouched
        c, j = call(self.s.port, adm, {'defaults': {'teamStats': [], 'leaderStats': ['pts', 'bad key!', 5], 'evil': ['x']}})
        self.assertEqual(j['defaults'], {'xStats': ['efg', 'ppp'], 'leaderStats': ['pts']}); self.assertEqual(j['look'], 'outline')
        before = j['rev']; self.assertEqual(call(self.s.port, adm, {'defaults': {'xStats': ['efg', 'ppp']}})[1]['rev'], before, 'no change, no new revision')
        self.assertEqual(call(self.s.port, adm, {'defaults': 5})[0], 400); self.assertEqual(call(self.s.port, adm, {'defaults': {'evil': ['x']}})[0], 400); self.assertEqual(call(self.s.port, adm, {})[0], 400)
        both = call(self.s.port, adm, {'look': 'soft', 'defaults': {'stats': ['pts']}})[1]; self.assertEqual((both['look'], both['defaults']['stats']), ('soft', ['pts']))
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['defaults'], {'xStats': ['efg', 'ppp'], 'leaderStats': ['pts'], 'stats': ['pts']})

    def test_background_is_one_global_admin_only_setting(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['background'], 'color', 'the coloured court is the default')
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'background': 'bw'})[0], 403, 'a commentator cannot change it')
        c, j = call(self.s.port, adm, {'background': 'bw'}); self.assertEqual((c, j['background'], j['look'], j['rev']), (200, 'bw', 'outline', 1))
        self.assertEqual(call(self.s.port, adm, {'background': 'bw'})[1]['rev'], 1, 'no change, no new revision')
        for bad in ('grey', '', None, 3): self.assertEqual(call(self.s.port, adm, {'background': bad})[0], 400)
        self.s.stop(); self.s = Server(self.cfg); self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['background'], 'bw', 'survives a restart')
        self.assertEqual(call(self.s.port, adm, {'background': 'color', 'look': 'soft'})[1]['background'], 'color')

    def test_hidden_advanced_stat_rows_are_the_owners_global_list(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenX'], [])
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'hiddenX': ['ppp']})[0], 403, 'a commentator cannot hide rows')
        c, j = call(self.s.port, adm, {'hiddenX': ['ppp', 'z3h', 'bad key!', 7, 'ppp']}); self.assertEqual((c, j['hiddenX'], j['rev']), (200, ['ppp', 'z3h'], 1))
        self.assertEqual(call(self.s.port, adm, {'hiddenX': ['z3h', 'ppp']})[1]['rev'], 1, 'no change, no new revision')
        self.assertEqual(call(self.s.port, adm, {'hiddenX': 'ppp'})[0], 400)
        self.s.stop(); self.s = Server(self.cfg); self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenX'], ['ppp', 'z3h'])
        self.assertEqual(call(self.s.port, adm, {'hiddenX': []})[1]['hiddenX'], [], 'an empty list shows everything again')

    def test_admin_check_and_no_admin_key_leak(self):
        self.assertTrue(call(self.s.port, f'?token={KEY}&admin={ADMIN}')[1]['admin'])
        self.assertFalse(call(self.s.port, f'?token={KEY}&admin=wrong')[1]['admin'])
        self.assertNotIn('admin', call(self.s.port, f'?token={KEY}')[1])

    def test_survives_a_restart(self):
        call(self.s.port, f'?token={KEY}&admin={ADMIN}', {'look': 'clear'}); self.s.stop()
        self.assertEqual(json.load(open(self.cfg, encoding='utf-8'))['look'], 'clear')
        self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1], {'look': 'clear', 'rev': 1, 'defaults': {}, 'background': 'color', 'hiddenX': [], 'logo': LOGO0, 'boxStyle': BOX0, 'courtLogo': COURT0, 'optDefaults': {}, 'hiddenG': ['livecourt']})

    def test_without_an_admin_key_nobody_can_change_it(self):
        self.s.stop(); self.s = Server(self.cfg, admin='')
        self.assertEqual(call(self.s.port, f'?token={KEY}&admin=', {'look': 'soft'})[0], 403)
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'look': 'soft'})[0], 403)

    def test_looks_equal_the_studios_list(self):
        js = (ROOT / 'graphics' / 'js' / 'templates.js').read_text(encoding='utf-8')
        m = re.search(r"TEAM_LOOKS\s*=\s*\[([^\]]*)\]", js)
        spec = importlib.util.spec_from_file_location('serve_x', ROOT / 'tools' / 'serve.py'); mod = importlib.util.module_from_spec(spec)
        os.environ['LIVE_CONFIG_FILE'] = self.cfg + '.x'; os.chdir(ROOT); spec.loader.exec_module(mod)
        self.assertEqual(re.findall(r"'(\w+)'", m.group(1)), list(mod.LOOKS))


class LauncherKey(unittest.TestCase):
    def test_admin_key_is_generated_once_and_kept_private(self):
        spec = importlib.util.spec_from_file_location('live_server_x', ROOT / 'tools' / 'live_server.py'); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        mod.STATE = str(Path(tempfile.mkdtemp()) / 'ls.json')
        a = mod.load_admin_key(); self.assertGreaterEqual(len(a), 12)
        self.assertEqual(mod.load_admin_key(), a, 'stable across restarts')
        self.assertNotEqual(a, mod.load_token(''), 'not the access key')
        import io, contextlib
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf): mod.show('https://x.example', 'tok')
        self.assertNotIn(a, buf.getvalue())


class LogoSetting(LiveConfig):
    def test_logo_is_off_by_default_and_only_the_admin_key_sets_it(self):
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['logo'], LOGO0)
        body = {'logo': {'graphic': 'livestat', 'on': True, 'kind': 'trio', 'x': 960, 'y': 1000, 'w': 480}}
        self.assertEqual(call(self.s.port, f'?token={KEY}', body)[0], 403, 'no admin key: a commentator cannot set it')
        self.assertEqual(call(self.s.port, f'?token={KEY}&admin=wrong', body)[0], 403)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['logo'], LOGO0, 'nothing changed')
        st, cfg = call(self.s.port, f'?token={KEY}&admin={ADMIN}', body)
        self.assertEqual((st, cfg['rev']), (200, 1))
        want = {**LOGO0, 'livestat': {'on': True, 'kind': 'trio', 'x': 960, 'y': 1000, 'w': 480}}
        self.assertEqual(cfg['logo'], want, 'only that graphic has the logo, every other one stays as it was')
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['logo'], want, 'everybody reads it')
    def test_logo_fields_are_validated_merged_and_survive_a_restart(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, adm, {'logo': 'x'})[0], 400)
        self.assertEqual(call(self.s.port, adm, {'logo': {'on': True}})[0], 400, 'a graphic is needed')
        self.assertEqual(call(self.s.port, adm, {'logo': {'graphic': 'nope', 'on': True}})[0], 400)
        cfg = call(self.s.port, adm, {'logo': {'graphic': 'liveteam', 'on': True, 'kind': 'nope', 'x': 99999, 'w': 5}})[1]['logo']
        self.assertEqual(cfg['liveteam'], {**LOGO1, 'on': True}, 'unknown kind / out-of-range numbers fall back to the defaults')
        self.assertEqual(call(self.s.port, adm, {'logo': {'graphic': 'liveteam', 'x': 300}})[1]['logo']['liveteam'], {**LOGO1, 'on': True, 'x': 300}, 'only the given fields change')
        self.assertEqual(call(self.s.port, adm, {'logo': {'graphic': 'livebox', 'on': True}})[1]['logo']['liveteam']['x'], 300, 'another graphic does not touch it')
        self.s.stop(); self.s = Server(self.cfg)
        got = call(self.s.port, f'?token={KEY}')[1]['logo']
        self.assertEqual((got['liveteam'], got['livebox']['on'], got['livestat']['on']), ({**LOGO1, 'on': True, 'x': 300}, True, False))
    def test_an_old_single_logo_setting_is_copied_to_every_graphic(self):
        self.s.stop()
        json.dump({'look': 'outline', 'rev': 3, 'logo': {'on': True, 'kind': 'trio', 'x': 100, 'y': 200, 'w': 300}}, open(self.cfg, 'w'))
        self.s = Server(self.cfg)
        got = call(self.s.port, f'?token={KEY}')[1]['logo']
        self.assertEqual(got, {g: {'on': True, 'kind': 'trio', 'x': 100, 'y': 200, 'w': 300} for g in GR})

    def test_box_style_is_admin_only_validated_merged_and_persistent(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'boxStyle': {'on': '#ffffff'}})[0], 403)
        self.assertEqual(call(self.s.port, adm, {'boxStyle': 'x'})[0], 400)
        st = call(self.s.port, adm, {'boxStyle': {'on': '#FFD700', 'off': 'nope', 'line': '#123456'}})[1]['boxStyle']
        self.assertEqual(st, {'on': '#ffd700', 'off': '', 'shadow': '', 'head': '', 'line': '#123456'})
        st = call(self.s.port, adm, {'boxStyle': {'shadow': '#000000'}})[1]['boxStyle']
        self.assertEqual(st['on'], '#ffd700')
        self.assertEqual(st['shadow'], '#000000')
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['boxStyle'], st)


    def test_court_logo_is_admin_only_validated_merged_and_persistent(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'courtLogo': {'on': True}})[0], 403)
        self.assertEqual(call(self.s.port, adm, {'courtLogo': 'x'})[0], 400)
        c = call(self.s.port, adm, {'courtLogo': {'on': True, 'opacity': 5, 'white': True}})[1]['courtLogo']
        self.assertEqual(c, {'on': True, 'opacity': 60, 'white': True}, 'an out-of-range opacity falls back to 60')
        self.assertEqual(call(self.s.port, adm, {'courtLogo': {'opacity': 80}})[1]['courtLogo'], {'on': True, 'opacity': 80, 'white': True})
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['courtLogo'], {'on': True, 'opacity': 80, 'white': True})

    def test_option_defaults_are_admin_only_whitelisted_replaced_and_persistent(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'optDefaults': {'leaderRound': True}})[0], 403)
        self.assertEqual(call(self.s.port, adm, {'optDefaults': 'x'})[0], 400)
        d = call(self.s.port, adm, {'optDefaults': {'leaderRound': True, 'leaderTextShadow': 5, 'evil': 1, 'startTeam': 'name'}})[1]['optDefaults']
        self.assertEqual(d, {'leaderRound': True, 'leaderTextShadow': 5, 'startTeam': 'name'}, 'unknown keys are dropped')
        d = call(self.s.port, adm, {'optDefaults': {'courtMode': 'circle'}})[1]['optDefaults']
        self.assertEqual(d, {'courtMode': 'circle'}, 'the complete set replaces the old one')
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['optDefaults'], {'courtMode': 'circle'})

    def test_corner_box_for_the_advanced_stat_is_admin_only_validated_and_persistent(self):
        adm = f'?token={KEY}&admin={ADMIN}'; box = {'corner': 'bl', 'title': {'line1': 'QR'}, 'content': {'kind': 'qr', 'qrImage': 'data:image/png;base64,AAAA', 'vid': 'x', 'vdur': 3}, 'sound': {'a': 1}}
        self.assertNotIn('cornerX', call(self.s.port, f'?token={KEY}')[1], 'nothing saved: not in the answer')
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'cornerX': box})[0], 403, 'a commentator cannot set it')
        c, j = call(self.s.port, adm, {'cornerX': box}); self.assertEqual(c, 200)
        self.assertEqual(j['cornerX']['content'], {'kind': 'qr', 'qrImage': 'data:image/png;base64,AAAA'}, 'video fields are dropped'); self.assertNotIn('sound', j['cornerX']); self.assertEqual(j['rev'], 1)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['cornerX']['title'], {'line1': 'QR'}, 'everybody reads it')
        self.assertEqual(call(self.s.port, adm, {'cornerX': {**box, 'content': {'kind': 'video'}}})[0], 400, 'a video cannot be kept')
        self.assertEqual(call(self.s.port, adm, {'cornerX': {**box, 'title': {'line1': 'x' * 400000}}})[0], 400, 'too big')
        self.assertEqual(call(self.s.port, adm, {'cornerX': 'no'})[0], 400)
        self.s.stop(); self.s = Server(self.cfg); self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['cornerX']['corner'], 'bl', 'survives a restart')
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'cornerXHidden': True})[0], 403, 'hiding is admin only')
        self.assertEqual(call(self.s.port, adm, {'cornerXHidden': 'yes'})[0], 400)
        j = call(self.s.port, adm, {'cornerXHidden': True})[1]; self.assertEqual((j['cornerXHidden'], 'cornerX' in j), (True, True), 'hidden but still saved')
        self.s.stop(); self.s = Server(self.cfg); self.assertTrue(call(self.s.port, f'?token={KEY}')[1]['cornerXHidden'], 'hidden survives a restart')
        self.assertNotIn('cornerXHidden', call(self.s.port, adm, {'cornerXHidden': False})[1])
        c, j = call(self.s.port, adm, {'cornerX': None}); self.assertEqual((c, 'cornerX' in j), (200, False))

    def test_hidden_graphics_are_admin_only_validated_replaced_and_persistent(self):
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenG'], ['livecourt'], 'Pálya is hidden from the commentators by default, the box score is visible')
        self.assertEqual(call(self.s.port, f'?token={KEY}', {'hiddenG': []})[0], 403)
        self.assertEqual(call(self.s.port, adm, {'hiddenG': 'x'})[0], 400)
        self.assertEqual(call(self.s.port, adm, {'hiddenG': ['livecourt', 'nope', 'livebox']})[1]['hiddenG'], ['livecourt', 'livebox'], 'unknown graphics are dropped')
        self.assertEqual(call(self.s.port, adm, {'hiddenG': []})[1]['hiddenG'], [], 'an empty list shows everything')
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenG'], [])

    def test_an_old_stored_default_is_replaced_but_the_owners_own_choice_is_kept(self):
        self.s.stop()
        json.dump({'look': 'outline', 'rev': 2, 'hiddenG': ['livebox']}, open(self.cfg, 'w'))  # saved by the old code: never chosen by the owner
        self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenG'], ['livecourt'], 'the old default becomes the new one')
        adm = f'?token={KEY}&admin={ADMIN}'
        self.assertEqual(call(self.s.port, adm, {'hiddenG': ['livebox']})[1]['hiddenG'], ['livebox'], 'the owner may hide just the box score')
        self.s.stop(); self.s = Server(self.cfg)
        self.assertEqual(call(self.s.port, f'?token={KEY}')[1]['hiddenG'], ['livebox'], 'his own choice survives a restart')

    def test_referee_changes_come_from_the_data_file_behind_the_access_key(self):
        self.assertEqual(call(self.s.port, '', path='/referee-changes')[0], 403, 'no key, no answer')
        st, body = call(self.s.port, f'?token={KEY}', path='/referee-changes')
        self.assertEqual(st, 200); self.assertIsInstance(body['changes'], list)

if __name__ == '__main__':
    unittest.main()
