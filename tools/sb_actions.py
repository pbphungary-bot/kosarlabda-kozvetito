"""One-press actions of the own scoreboard (graphics/scoreboard.html) for a hardware key pad (Stream Dock, owner 2026-12-19).

Pure rules, no I/O: they mirror graphics/js/scoreboard-state.js (clockPatch, periodPatch) and the buttons of the control page, so a key does exactly what the
matching button does. Only items set to MANUAL can be changed (an automatic item comes from the netcasting feed, which the server does not decode): the answer
then says so, and nothing is changed. apply(state, do, now) -> (patch, message) ; patch is None when nothing may be changed.
"""
import time

# id, Hungarian label of the key (the order is the suggested order on the pad)
ACTIONS = [
    ('home-plus1', 'HAZAI +1'), ('home-plus2', 'HAZAI +2'), ('home-plus3', 'HAZAI +3'), ('home-minus1', 'HAZAI −1'),
    ('home-foul', 'HAZAI HIBA +'), ('home-foul-undo', 'HAZAI HIBA −'), ('home-timeout', 'HAZAI IDŐKÉRÉS'), ('home-timeout-undo', 'HAZAI IDŐKÉRÉS VISSZA'),
    ('away-plus1', 'VENDÉG +1'), ('away-plus2', 'VENDÉG +2'), ('away-plus3', 'VENDÉG +3'), ('away-minus1', 'VENDÉG −1'),
    ('away-foul', 'VENDÉG HIBA +'), ('away-foul-undo', 'VENDÉG HIBA −'), ('away-timeout', 'VENDÉG IDŐKÉRÉS'), ('away-timeout-undo', 'VENDÉG IDŐKÉRÉS VISSZA'),
    ('clock-toggle', 'ÓRA INDÍT / ÁLL'), ('clock-plus1', 'ÓRA +1 mp'), ('clock-minus1', 'ÓRA −1 mp'),
    ('shot-24', 'TÁMADÓIDŐ 24'), ('shot-14', 'TÁMADÓIDŐ 14'), ('shot-off', 'TÁMADÓIDŐ KI'),
    ('period-next', 'KÖVETKEZŐ NEGYED'), ('period-prev', 'ELŐZŐ NEGYED'),
]
IDS = [a for a, _ in ACTIONS]
SRC_NAMES = {'score': 'a pontszám', 'fouls': 'a csapathiba', 'timeouts': 'az időkérés', 'period': 'a negyed'}

def _num(v, d=0):
    try:
        if v is None or v == '': return d
        return float(v)
    except (TypeError, ValueError): return d

def _side(o): return {'home': int(_num((o or {}).get('home'))), 'away': int(_num((o or {}).get('away')))}

def full_state(s):
    s = s or {}
    d_clock = {'secs': 600, 'running': False, 'at': 0}; d_shot = {'secs': 24, 'running': False, 'at': 0, 'on': False}
    return {
        'src': {'score': 'auto', 'period': 'auto', 'fouls': 'auto', 'timeouts': 'auto', **(s.get('src') or {})},
        'score': _side(s.get('score')), 'fouls': _side(s.get('fouls')), 'timeouts': _side(s.get('timeouts')),
        'period': max(1, min(12, int(round(_num(s.get('period'), 1))))),
        'clock': {**d_clock, **(s.get('clock') or {})}, 'shot': {**d_shot, **(s.get('shot') or {})},
    }

def secs_left(c, now):
    secs = _num(c.get('secs'))
    return max(0.0, secs - max(0.0, now - (_num(c.get('at')) or now)) if c.get('running') else secs)

def timeout_allowance(period): return 2 if period <= 2 else 3 if period <= 4 else 1
def period_secs(period): return 600 if period <= 4 else 300

def period_patch(s, p):
    """Same as periodPatch in scoreboard-state.js: a new period starts without team fouls, the clock at the period's length, the timeouts again when the half changes."""
    p = max(1, min(12, int(p)))
    patch = {'period': p, 'fouls': {'home': 0, 'away': 0}}
    if timeout_allowance(p) != timeout_allowance(s['period']) or p > 4 or (p <= 2) != (s['period'] <= 2): patch['timeouts'] = {'home': 0, 'away': 0}
    patch['clock'] = {'secs': period_secs(p), 'running': False}
    if s['shot'].get('on'): patch['shot'] = {**s['shot'], 'secs': 24, 'running': False}
    return patch

def _need(s, *items):
    bad = [k for k in items if s['src'].get(k) != 'manual']
    return None if not bad else 'Az eredményjelzőn ' + ' és '.join(SRC_NAMES[k] for k in bad) + ' most automatikus – állítsd KÉZIRE a Beállításokban, különben a gomb nem vezérli.'

def apply(state, do, now=None):
    """-> (patch or None, message). `state` = the stored state of the game (may be empty)."""
    now = time.time() if now is None else now
    s = full_state(state)
    if do not in IDS: return None, 'ismeretlen parancs'
    parts = do.split('-')
    if parts[0] in ('home', 'away'):
        side, what = parts[0], parts[1]
        if what in ('plus1', 'plus2', 'plus3', 'minus1'):
            err = _need(s, 'score')
            if err: return None, err
            n = int(what[-1]) * (1 if what.startswith('plus') else -1)
            return {'score': {**s['score'], side: max(0, s['score'][side] + n)}}, f"{side} pontszám {s['score'][side]} → {max(0, s['score'][side] + n)}"
        if what == 'foul':
            err = _need(s, 'fouls')
            if err: return None, err
            d = -1 if len(parts) > 2 else 1
            return {'fouls': {**s['fouls'], side: max(0, s['fouls'][side] + d)}}, f"{side} csapathiba {s['fouls'][side]} → {max(0, s['fouls'][side] + d)}"
        if what == 'timeout':
            err = _need(s, 'timeouts', 'period')
            if err: return None, err
            d = -1 if len(parts) > 2 else 1; allow = timeout_allowance(s['period'])
            used = {**s['timeouts']}; used[side] = max(0, min(allow, used[side] + d))
            return {'timeouts': used}, f"{side} időkérés (felhasznált) {s['timeouts'][side]} → {used[side]}"
    if parts[0] == 'clock':
        left, shot_left = secs_left(s['clock'], now), secs_left(s['shot'], now)
        if do == 'clock-toggle':
            run = not s['clock'].get('running')
            patch = {'clock': {'secs': left, 'running': run}}
            if s['shot'].get('on'): patch['shot'] = {'on': True, 'secs': shot_left, 'running': run}
            return patch, 'óra ' + ('indul' if run else 'áll')
        d = 1 if do == 'clock-plus1' else -1
        return {'clock': {'secs': max(0, left + d), 'running': bool(s['clock'].get('running'))}}, f'óra {d:+d} mp'
    if parts[0] == 'shot':
        if do == 'shot-off': return {'shot': {'on': False, 'secs': 24, 'running': False}}, 'támadóidő ki'
        secs = int(parts[1])
        return {'shot': {'on': True, 'secs': secs, 'running': bool(s['clock'].get('running'))}}, f'támadóidő {secs}'
    if parts[0] == 'period':
        err = _need(s, 'period')
        if err: return None, err
        p = s['period'] + (1 if do == 'period-next' else -1)
        if p < 1 or p > 12: return None, 'nincs ilyen negyed'
        return period_patch(s, p), f'negyed {p}'
    return None, 'ismeretlen parancs'
