"""Backtest of the projected end score "HA ÍGY FOLYTATJUK" on FINISHED games (owner 2026-12-02): which blend of pace, efficiency and the teams' pre-game knowledge
would have been closest to the real final score at 5 / 10 / ... / 35 minutes?  Run locally:  python3 tools/backtest_projection.py <folder with statbuilt game JSONs>
(the raw statbuilt JSON is never committed: public repo, the developer's data).  Pre-game knowledge = the season rows of data/team_stats_<league>.json with the tested game taken OUT
(leave-one-out, so the game cannot predict itself).  Regulation time only: games that went to overtime are skipped."""
import glob, json, os, statistics, sys
from itertools import product

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECK = (5, 10, 15, 20, 25, 30, 35)

def load_results(lg):
    """finished games of the league from Hunbasket: [(home, away, home pts, away pts)] (the one source both leagues have: points for / against)"""
    out = []
    for m in json.load(open(f'{ROOT}/data/{lg}.json'))['matches']:
        if m.get('status') == 'finished' and '–' in str(m.get('result', '')):
            h, a = str(m['result']).split('–')
            try: out.append((m['home'], m['away'], int(h), int(a)))
            except ValueError: pass
    return out

SHRINK = 6.0  # a team's points for / against count as much as this many league-average games (small samples are pulled to the league)
def team_priors(results, skip):
    """per team: games, points for / against per game, WITHOUT the game `skip` (leave-one-out: the tested game cannot predict itself); league averages"""
    rows = [r for r in results if r[:2] != skip]; allp = [x for r in rows for x in r[2:]]; lgavg = statistics.mean(allp)
    home = statistics.mean(r[2] for r in rows); away = statistics.mean(r[3] for r in rows)
    pf, pa, n = {}, {}, {}
    for h, a, hp, ap in rows:
        for t, f, c in ((h, hp, ap), (a, ap, hp)): pf.setdefault(t, []).append(f); pa.setdefault(t, []).append(c); n[t] = n.get(t, 0) + 1
    sh = lambda v, k: (sum(v) + SHRINK * lgavg) / (len(v) + SHRINK)
    return dict(lgavg=lgavg, home_edge=(home - away) / 2, pf={t: sh(v, 0) for t, v in pf.items()}, pa={t: sh(v, 0) for t, v in pa.items()})

def clock_left(c):
    m, s = str(c).split(':'); return int(m) * 60 + int(s)

def timeline(d):
    """[(elapsed minutes, {h|a: {pts, poss}})] after every event of regulation time, oldest first; None for an overtime game."""
    ev = [e for e in reversed(d['feed']) if e.get('per')]
    if any(not str(e['per']).startswith('Q') for e in ev): return None
    c = {s: dict(pts=0, fga=0, fta=0, oreb=0, tov=0) for s in 'ha'}; out = [(0.0, {s: (0, 0.0) for s in 'ha'})]
    for e in ev:
        s = e.get('side')
        if s in c:
            k = e.get('kind')
            if k in ('p2m', 'p2x', 'tpm', 'tpx'): c[s]['fga'] += 1
            if k in ('ftm', 'ftx'): c[s]['fta'] += 1
            if k == 'oreb': c[s]['oreb'] += 1
            if k == 'tov': c[s]['tov'] += 1
            c[s]['pts'] += int(e.get('pts') or 0)
        q = int(str(e['per'])[1]); el = (q - 1) * 10 + (600 - clock_left(e['clock'])) / 60
        out.append((el, {s: (c[s]['pts'], c[s]['fga'] + 0.44 * c[s]['fta'] - c[s]['oreb'] + c[s]['tov']) for s in 'ha'}))
    return out

def at(tl, e):
    last = tl[0]
    for t in tl:
        if t[0] <= e: last = t
        else: break
    return last

def games(folder):
    res = {lg: load_results(lg) for lg in ('men', 'women')}; names = {}
    sb = json.load(open(f'{ROOT}/data/statbuilt_games.json'))['leagues']
    for lg in sb: names[lg] = {int(i): t['hunbasket'] for i, t in sb[lg]['teams'].items()}
    raw = []
    for f in sorted(glob.glob(folder + '/games/*.json')):
        d = json.load(open(f)); lg = d.get('_league')
        if not lg or not d['state'].get('final'): continue
        tl = timeline(d)
        if not tl: continue
        T = d['info']['teams']; nm = {s: names[lg].get(T[s]['id']) for s in 'ha'}; box = d['box']['team']
        poss = {s: box[s]['fga'] + 0.44 * box[s]['fta'] - box[s]['oreb'] + box[s]['to'] for s in 'ha'}
        raw.append(dict(lg=lg, gid=d['info']['game']['id'], tl=tl, nm=nm, fin={s: d['state'][s] for s in 'ha'}, gposs=(poss['h'] + poss['a']) / 2))
    pace = {lg: statistics.mean(g['gposs'] for g in raw if g['lg'] == lg) for lg in ('men', 'women') if any(g['lg'] == lg for g in raw)}
    for g in raw:
        pr = team_priors(res[g['lg']], (g['nm']['h'], g['nm']['a']))
        if not all(g['nm'][s] in pr['pf'] for s in 'ha'): continue
        # points expected before the game: own attack + the opponent's defence - league average, home edge on top
        P = {'h': pr['pf'][g['nm']['h']] + pr['pa'][g['nm']['a']] - pr['lgavg'] + pr['home_edge'], 'a': pr['pf'][g['nm']['a']] + pr['pa'][g['nm']['h']] - pr['lgavg'] - pr['home_edge']}
        g['prior'] = P; g['lgavg'] = pr['lgavg']; g['pace0'] = pace[g['lg']]
        yield g

# ── the models: projected final score of both teams at e minutes ──
def naive(g, e, st, **k): return {s: st[s][0] * 40 / e for s in 'ha'}

def prior_exp(g, use_teams=True):
    """expected possessions per 40 minutes and points per possession of each side before the game"""
    if not use_teams: return g['pace0'], {s: g['lgavg'] / g['pace0'] for s in 'ha'}
    return g['pace0'], {s: g['prior'][s] / g['pace0'] for s in 'ha'}

KP, KE = 10.0, 60.0  # the chosen blending times (minutes): pace settles quickly, efficiency is mostly shooting luck and stays close to the pre-game value for long
def blend(g, e, st, kp=KP, ke=KE, teams=True, **k):
    pace0, org = prior_exp(g, teams); r = 40 - e
    poss_now = (st['h'][1] + st['a'][1]) / 2
    wp, we = e / (e + kp), e / (e + ke)
    pace = wp * (poss_now / e * 40) + (1 - wp) * pace0               # possessions per 40 minutes, blended
    out = {}
    for s in 'ha':
        ppp_now = st[s][0] / st[s][1] if st[s][1] > 0 else org[s]
        ppp = we * ppp_now + (1 - we) * org[s]
        out[s] = st[s][0] + pace * r / 40 * ppp
    return out

def league_only(g, e, st, **k):
    """no live information at all: the pre-game expectation (what a bookmaker's opening line would be, in effect)"""
    return {s: g['prior'][s] for s in 'ha'}

def pts_blend(g, e, st, k=12.0, teams=True, **kw):
    pace0, org = prior_exp(g, teams); w = e / (e + k)
    return {s: st[s][0] + (40 - e) * (w * st[s][0] / e + (1 - w) * pace0 * org[s] / 40) for s in 'ha'}

def score(gs, model, **kw):
    """mean absolute error of the projected TOTAL and of each team's score, per checkpoint"""
    res = {e: [] for e in CHECK}; each = {e: [] for e in CHECK}
    for g in gs:
        for e in CHECK:
            st = at(g['tl'], e)[1]; pr = model(g, e, st, **kw)
            res[e].append(abs(pr['h'] + pr['a'] - g['fin']['h'] - g['fin']['a'])); each[e] += [abs(pr[s] - g['fin'][s]) for s in 'ha']
    return {e: statistics.mean(v) for e, v in res.items()}, {e: statistics.mean(v) for e, v in each.items()}

def main(folder):
    gs = list(games(folder)); print(len(gs), 'finished regulation games (men', sum(g['lg'] == 'men' for g in gs), ', women', sum(g['lg'] == 'women' for g in gs), ')')
    avg = lambda d: statistics.mean(d.values())
    print('mean absolute error of the projected TOTAL points (lower is better), by minutes played:')
    print(f"{'model':<44}" + ''.join(f'{e:>7}' for e in CHECK) + '   mean')
    rows = [('pre-game expectation only (no live data)', league_only, {}), ('straight pace (score x 40 / minutes)', naive, {}), ('points blend, league prior only (k=12)', pts_blend, dict(teams=False)), ('points blend, with teams (k=12)', pts_blend, dict(teams=True)),
            ('pace x PPP, league prior only', blend, dict(teams=False)), ('pace x PPP, with teams (CHOSEN: 10 / 60 min)', blend, dict(teams=True))]
    for name, m, kw in rows:
        t, _ = score(gs, m, **kw); print(f'{name:<44}' + ''.join(f'{t[e]:>7.1f}' for e in CHECK) + f'  {avg(t):5.2f}')
    print('\ngrid search of the blending times (pace x PPP with teams; mean over the checkpoints 10-30):')
    best = []
    for kp, ke in product((2, 4, 6, 10, 15, 25), (12, 20, 30, 45, 70, 120)):
        t, _ = score(gs, blend, kp=kp, ke=ke); best.append((statistics.mean(t[e] for e in (10, 15, 20, 25, 30)), kp, ke))
    for m, kp, ke in sorted(best)[:8]: print(f'  pace {kp:>2} min, efficiency {ke:>2} min -> {m:.2f}')
    t, each = score(gs, blend)
    pace0 = {lg: round(statistics.mean(g['gposs'] for g in gs if g['lg'] == lg), 1) for lg in ('men', 'women') if any(g['lg'] == lg for g in gs)}
    print('\nchosen model by league (mean absolute error of the total):')
    for lg in pace0:
        sub = [g for g in gs if g['lg'] == lg]; tl, _ = score(sub, blend); print(f'  {lg:<6} ({len(sub)} games, pace {pace0[lg]})' + ''.join(f'{tl[e]:>7.1f}' for e in CHECK))
    if len(sys.argv) > 2 and sys.argv[2] == '--write':
        out = f'''// GENERATED by tools/backtest_projection.py (do not edit by hand): the constants of the projected end score "HA ÍGY FOLYTATJUK".
// Tuned on {len(gs)} finished regulation games of the 2026-27 regular season (men {sum(g['lg'] == 'men' for g in gs)}, women {sum(g['lg'] == 'women' for g in gs)}); the raw game data is not stored in the repository.
export const PROJECTION = {{
  generated: '{__import__('datetime').date.today().isoformat()}', games: {len(gs)},
  shrink: {SHRINK}, kp: {KP}, ke: {KE},            // a team's points for / against count as {SHRINK:g} league-average games; blending times (minutes) of pace and of efficiency
  pace0: {json.dumps(pace0)},          // possessions per 40 minutes of an average game of the league (the pre-game pace expectation)
  from: 5, to: 38,                                // shown from the 5th to the 38th minute of regulation time only
  mae: {json.dumps({str(e): round(t[e], 1) for e in CHECK})},  // mean absolute error of the projected TOTAL, by minutes played (this very test set)
}};
'''
        open(os.path.join(ROOT, 'graphics/js/projection-params.js'), 'w').write(out); print('written graphics/js/projection-params.js')
    return gs

if __name__ == '__main__': main(sys.argv[1])
