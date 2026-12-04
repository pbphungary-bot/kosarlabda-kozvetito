#!/usr/bin/env python3
"""Estimated zone seasons for the shot-flow animation (data/zone_history_<league>.json, key `est`).
Hunbasket has no zone shooting before about 2017/18 (and some later seasons are empty), but the career table of a
player page has REAL season totals (2-point and 3-point made / attempted). For a player who has real zone seasons we
spread those real totals over the zones with the player's own pattern (the nearest real zone seasons pooled):
the 2-point total over rim / close 2 / far 2 zones, the 3-point total over the 3-point zones. The totals are real,
only the spread over the zones is estimated; such seasons are listed in `est` and shown with a * in the graphic.
Offline (reads data/player_pages_<league>.json + zone_history_<league>.json), deterministic, safe to re-run."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LABEL = re.compile(r'^(\d{4})/(\d{4})$')
MIN_PATTERN = 150  # pooled real attempts needed before a pattern is trusted


def group(zone):
    return 3 if zone.startswith('3 pontos') else 2


def alloc(total, weights, caps=None):
    """Integer split of `total` by `weights` (largest remainder), never above `caps`."""
    n = len(weights); out = [0] * n; caps = caps or [10 ** 9] * n
    total = min(total, sum(caps)); open_ = set(range(n))
    while total > 0 and open_:
        wsum = sum(weights[i] for i in open_) or float(len(open_))
        raw = {i: total * ((weights[i] or (1.0 if wsum == len(open_) else 0)) / wsum) for i in open_}
        base = {i: min(int(raw[i]), caps[i] - out[i]) for i in open_}
        for i in open_: out[i] += base[i]
        left = total - sum(base.values())
        for i in sorted(open_, key=lambda i: (-(raw[i] - int(raw[i])), i)):
            if left <= 0: break
            if out[i] < caps[i]: out[i] += 1; left -= 1
        total = left; open_ = {i for i in open_ if out[i] < caps[i]}
        if left == total and left > 0 and not open_: break
    return out


def estimate(zone_names, real, rows):
    """real: {label: [{zone,made,att}]} real zone seasons; rows: {label: (m2, a2, m3, a3)} season totals → {label: zones}."""
    out = {}
    if not real: return out
    for lab, (m2, a2, m3, a3) in rows.items():
        y = int(lab[:4]); near = sorted(real, key=lambda l: (abs(int(l[:4]) - y), l))[:3]
        att = {z: 0 for z in zone_names}; made = {z: 0 for z in zone_names}
        for l in near:
            for z in real[l]:
                if z['zone'] in att: att[z['zone']] += z['att']; made[z['zone']] += z['made']
        if sum(att.values()) < MIN_PATTERN: continue
        zs = {z: {'zone': z, 'made': 0, 'att': 0} for z in zone_names}
        for g, M, A in ((2, m2, a2), (3, m3, a3)):
            names = [z for z in zone_names if group(z) == g]
            if not A or not sum(att[z] for z in names): continue
            a_al = alloc(A, [att[z] for z in names]); m_al = alloc(M, [made[z] + 0.5 for z in names], a_al)
            for z, a, m in zip(names, a_al, m_al): zs[z]['att'] = a; zs[z]['made'] = m
        if sum(z['att'] for z in zs.values()): out[lab] = list(zs.values())
    return out


def season_rows(player):
    """Real season totals of the career table, one entry per season label (several clubs / leagues summed; cups left out)."""
    rows = {}
    summ = player['career'].get('summary')  # every series of a season together (regular + play-off + cup) = the games the zone shooting counts; older data files only have the regular season
    for r in (summ or player['career'].get('regular', [])):
        if not LABEL.match(r['label']) or int(r['label'][:4]) < 2000: continue
        if not summ and re.search(r'kupa|cup|szuper', r.get('league') or '', re.I): continue
        t = r.get('total') or []
        if len(t) < 12: continue
        try: v = [int(x) for x in (t[4], t[5], t[7], t[8])]
        except ValueError: continue
        o = rows.setdefault(r['label'], [0, 0, 0, 0, {}])
        for i in range(4): o[i] += v[i]
        o[4][r.get('team') or ''] = o[4].get(r.get('team') or '', 0) + v[1] + v[3]
    return {l: (o[0], o[1], o[2], o[3]) for l, o in rows.items()}, {l: max(o[4], key=o[4].get) for l, o in rows.items()}


def main():
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--league=')), None)
    for league in ('men', 'women'):
        if only and league != only: continue
        pp = json.loads((ROOT / 'data' / f'player_pages_{league}.json').read_text(encoding='utf-8'))['players']
        path = ROOT / 'data' / f'zone_history_{league}.json'; zh = json.loads(path.read_text(encoding='utf-8'))
        names = None; added = 0; players = 0
        for pid, ent in zh['players'].items():
            for l in ent.get('est', []): ent['seasons'].pop(l, None); ent.get('teams', {}).pop(l, None)  # re-derived below
            ent.pop('est', None)
            if pid not in pp or not ent['seasons']: continue
            if names is None: names = [z['zone'] for z in next(iter(ent['seasons'].values()))]
            rows, teams = season_rows(pp[pid]); rows = {l: v for l, v in rows.items() if l not in ent['seasons']}
            est = estimate(names, ent['seasons'], rows)
            if est:
                players += 1; added += len(est); ent['est'] = sorted(est)
                for l, z in est.items(): ent['seasons'][l] = z; ent.setdefault('teams', {})[l] = teams.get(l)
                ent['seasons'] = dict(sorted(ent['seasons'].items()))
        path.write_text(json.dumps(zh, ensure_ascii=False, indent=1), encoding='utf-8')
        print(league, players, 'players,', added, 'estimated seasons')


if __name__ == '__main__':
    main()
