// "HA ÍGY FOLYTATJUK" (owner 2026-12-02): a playful projected end score of a live game. Pure functions (no DOM); constants come from graphics/js/projection-params.js,
// which tools/backtest_projection.py tunes on finished games. The model (checked against the plain pace formula in that test):
//   points expected before the game = own attack + the opponent's defence - league average, home edge on top (Hunbasket results, small samples pulled to the league);
//   pace (possessions) and efficiency (points per possession) each blend that pre-game value with the live game: the weight of the live game = minutes / (minutes + k),
//   k is short for pace (a game's tempo shows early) and long for efficiency (a hot hand is mostly luck);  projection = points now + possessions to come x blended points per possession.
import { PROJECTION } from './projection-params.js';

const parseResult = r => { const m = String(r || '').match(/^(\d+)\s*[–-]\s*(\d+)$/); return m ? [Number(m[1]), Number(m[2])] : null; };
/** [{home, away, hp, ap}] of the finished games (Hunbasket names): from the raw schedule file (data/<league>.json `matches`) */
export function resultsFromMatches(matches) {
  const out = [];
  for (const m of matches || []) { const s = m.status === 'finished' ? parseResult(m.result) : null; if (s) out.push({ home: m.home, away: m.away, hp: s[0], ap: s[1] }); }
  return out;
}
/** the same from the studio's Store (store.leagues[lg].fixtures) */
export function resultsFromStore(store, lg) {
  const out = [];
  for (const m of store?.leagues?.[lg]?.fixtures || []) if (m.status === 'finished' && m.score) out.push({ home: m.home, away: m.away, hp: m.score.home, ap: m.score.away });
  return out;
}
/** per team points for / against per game (shrunk to the league average), the league average and the home edge */
export function teamPriors(results, shrink = PROJECTION.shrink) {
  if (!results.length) return null;
  const all = results.flatMap(r => [r.hp, r.ap]), lgavg = all.reduce((a, b) => a + b, 0) / all.length;
  const mean = v => v.reduce((a, b) => a + b, 0) / v.length, homeEdge = (mean(results.map(r => r.hp)) - mean(results.map(r => r.ap))) / 2;
  const f = {}, c = {};
  for (const r of results) for (const [t, pf, pa] of [[r.home, r.hp, r.ap], [r.away, r.ap, r.hp]]) { (f[t] ||= []).push(pf); (c[t] ||= []).push(pa); }
  const sh = v => (v.reduce((a, b) => a + b, 0) + shrink * lgavg) / (v.length + shrink);
  return { lgavg, homeEdge, pf: Object.fromEntries(Object.entries(f).map(([t, v]) => [t, sh(v)])), pa: Object.fromEntries(Object.entries(c).map(([t, v]) => [t, sh(v)])) };
}
/** points each side is expected to score before the game (a team not in the results counts as a league-average team) */
export function expectedPoints(pr, home, away) {
  if (!pr) return null;
  const pf = t => pr.pf[t] ?? pr.lgavg, pa = t => pr.pa[t] ?? pr.lgavg;
  return { h: pf(home) + pa(away) - pr.lgavg + pr.homeEdge, a: pf(away) + pa(home) - pr.lgavg - pr.homeEdge };
}
/** minutes of regulation time played, from the feed's period ("Q3") and the clock left ("4:07"); null in overtime / before the start */
export function elapsedMinutes(x) {
  const st = x?.state || {}, pm = Number(x?.info?.game?.period_minutes) || 10, np = Number(x?.info?.game?.periods) || 4, m = String(st.period || '').match(/^Q(\d)$/), c = String(st.clock || '').match(/^(\d+):(\d{2})$/);
  if (!m || !c || !st.live) return null;
  const q = Number(m[1]); if (q > np) return null;
  return (q - 1) * pm + pm - (Number(c[1]) + Number(c[2]) / 60);
}
/** the projected final score { h, a } (whole points), or null when it is not meaningful (not live, overtime, too early, the last 2 minutes) */
export function projectLive(x, expected, league, P = PROJECTION) {
  const e = elapsedMinutes(x); if (e === null || !expected) return null;
  const total = (Number(x.info?.game?.periods) || 4) * (Number(x.info?.game?.period_minutes) || 10), scale = total / 40, r = total - e;
  if (e < P.from * scale || e > P.to * scale) return null;
  const pts = { h: Number(x.state.h), a: Number(x.state.a) }, poss = {};
  for (const s of ['h', 'a']) { const b = x.box?.team?.[s] || {}; poss[s] = Number(x.ppp?.[s]?.poss) || (b.fga + 0.44 * b.fta - b.oreb + b.to); }
  if (![pts.h, pts.a, poss.h, poss.a].every(Number.isFinite)) return null;
  const pace0 = (P.pace0[league] ?? Object.values(P.pace0)[0]) * scale, wp = e / (e + P.kp), we = e / (e + P.ke);
  const pace = wp * ((poss.h + poss.a) / 2 / e * total) + (1 - wp) * pace0, out = {};
  for (const s of ['h', 'a']) {
    const pre = expected[s] / pace0, now = poss[s] > 0 ? pts[s] / poss[s] : pre;
    out[s] = Math.round(pts[s] + pace * r / total * (we * now + (1 - we) * pre));
  }
  return out;
}
/** what the stat rows need besides the feed: { proj: [home, away] } (empty when nothing can be projected). names: FullField team id -> Hunbasket name */
export function projectionCtx(x, results, names = {}, league = 'men') {
  try {
    const T = x?.info?.teams || {}, nm = s => names[T[s]?.id] || T[s]?.full_name || T[s]?.name || '', p = projectLive(x, expectedPoints(teamPriors(results), nm('h'), nm('a')), league);
    return p ? { proj: [p.h, p.a] } : {};
  } catch { return {}; }
}
