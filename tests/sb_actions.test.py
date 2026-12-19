import sys, os, json, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))
os.environ['LIVE_SCOREBOARD_FILE'] = os.path.join(tempfile.mkdtemp(), 'sb.json'); os.environ['LIVE_DOCKS_FILE'] = os.path.join(tempfile.mkdtemp(), 'docks.json')
import sb_actions, serve

def apply(state, do, now=1000.0): return sb_actions.apply(state, do, now)
man = {'src': {'score': 'manual', 'period': 'manual', 'fouls': 'manual', 'timeouts': 'manual'}}

# automatic items are never changed by a key
p, msg = apply({}, 'home-plus2'); assert p is None and 'KÉZIRE' in msg, msg
# score / fouls
p, _ = apply({**man, 'score': {'home': 10, 'away': 4}}, 'home-plus3'); assert p['score'] == {'home': 13, 'away': 4}
p, _ = apply({**man, 'score': {'home': 0, 'away': 0}}, 'away-minus1'); assert p['score']['away'] == 0
p, _ = apply({**man}, 'home-foul'); assert p['fouls']['home'] == 1
p, _ = apply({**man, 'fouls': {'home': 0, 'away': 0}}, 'home-foul-undo'); assert p['fouls']['home'] == 0
# timeouts: first half allows 2, second 3, overtime 1 (like the buttons)
p, _ = apply({**man, 'period': 1, 'timeouts': {'home': 2, 'away': 0}}, 'home-timeout'); assert p['timeouts']['home'] == 2
p, _ = apply({**man, 'period': 3, 'timeouts': {'home': 2, 'away': 0}}, 'home-timeout'); assert p['timeouts']['home'] == 3
p, _ = apply({**man, 'period': 5, 'timeouts': {'home': 0, 'away': 0}}, 'away-timeout'); assert p['timeouts']['away'] == 1
p, _ = apply({**man, 'src': {**man['src'], 'period': 'auto'}}, 'home-timeout'); assert p is None
# clock: toggle starts from what is left, nudge keeps running, shot clock follows the game clock
p, _ = apply({'clock': {'secs': 600, 'running': False, 'at': 0}}, 'clock-toggle'); assert p['clock'] == {'secs': 600, 'running': True}
p, _ = apply({'clock': {'secs': 600, 'running': True, 'at': 990.0}}, 'clock-toggle', 1000.0); assert abs(p['clock']['secs'] - 590) < 1e-6 and p['clock']['running'] is False
p, _ = apply({'clock': {'secs': 100, 'running': True, 'at': 1000.0}}, 'clock-minus1'); assert p['clock']['secs'] == 99 and p['clock']['running'] is True
p, _ = apply({'clock': {'secs': 100, 'running': True, 'at': 1000.0}}, 'shot-14'); assert p['shot'] == {'on': True, 'secs': 14, 'running': True}
p, _ = apply({}, 'shot-off'); assert p['shot']['on'] is False
# period: new period clears fouls, sets the clock, resets timeouts when the half changes
p, _ = apply({**man, 'period': 2, 'fouls': {'home': 4, 'away': 3}}, 'period-next')
assert p['period'] == 3 and p['fouls'] == {'home': 0, 'away': 0} and p['timeouts'] == {'home': 0, 'away': 0} and p['clock'] == {'secs': 600, 'running': False}
p, _ = apply({**man, 'period': 4}, 'period-next'); assert p['period'] == 5 and p['clock']['secs'] == 300
p, _ = apply({**man, 'period': 1}, 'period-prev'); assert p is None
assert apply({}, 'nonsense')[0] is None

# server side: a dock points at a game, the key acts on it, the last command is remembered
G = 'whun_135563'
assert serve.dock_info('d1')['game'] == ''
serve.dock_set_game('d1', G); assert serve.dock_info('d1')['game'] == G
serve.patch_sb(G, {'src': man['src'], 'score': {'home': 5, 'away': 5}})
ok, msg, ans = serve.run_action(G, 'home-plus2', 'd1'); assert ok and ans['state']['score']['home'] == 7, (ok, msg)
ok, msg, _ = serve.run_action(G, 'clock-toggle', 'd1'); assert ok
last = serve.dock_info('d1')['last']; assert last['do'] == 'clock-toggle' and last['ok']
ok, msg, ans = serve.run_action('whun_999999', 'home-plus1', 'd2'); assert not ok and ans is None  # nothing stored yet for that game: still automatic
assert serve.DOCK.match('Dock-1_a') and not serve.DOCK.match('bad name!')
print('ok sb_actions')

# the key files made by the browser use exactly the actions the server knows
import re
src = open(os.path.join(os.path.dirname(__file__), '..', 'graphics', 'js', 'dock-files.js'), encoding='utf-8').read()
js_ids = re.findall(r"\['([a-z0-9-]+)', '[^']*'\]", src)
assert js_ids == sb_actions.IDS, (js_ids, sb_actions.IDS)
print('ok dock-files ids match')
