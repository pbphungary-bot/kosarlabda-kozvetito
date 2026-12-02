// Test replay of a FINISHED game as if it were live at minute N (owner 2026-12-02): overlay link `&at=25` (livex only). Partial on purpose: the score, the quarter, the clock, the possessions
// and the box counts are rebuilt from the play-by-play, so the header, the basic box rows (PTS, REB, AST, FG, 3P, 1P, eFG%, TS%…) and HA ÍGY FOLYTATJUK are right for that minute; every other advanced row keeps the FINAL values of the game (the feed has no snapshots of them).
// Never touches a live game: only a finished game, only regulation time, only when the link asks for it.

const left = c => { const m = String(c || '').match(/^(\d+):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const fmt = sec => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

const ZERO = () => ({ pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 });
/** what one play-by-play event adds to a team's box counts (kind = the feed's own code) */
function add(s, kind) {
  if (kind === 'p2m') { s.fgm++; s.fga++; } else if (kind === 'p2x') s.fga++;
  else if (kind === 'tpm') { s.fgm++; s.fga++; s.tpm++; s.tpa++; } else if (kind === 'tpx') { s.fga++; s.tpa++; }
  else if (kind === 'ftm') { s.ftm++; s.fta++; } else if (kind === 'ftx') s.fta++;
  else if (['oreb', 'dreb', 'ast', 'stl', 'blk', 'pf'].includes(kind)) s[kind]++;
  else if (kind === 'tov') s.tov++;
}
/** [{ at: minutes played, c: { h|a: box counts } }] after every event of regulation time, oldest first; null for a game with overtime or no feed */
export function replayTimeline(x) {
  const ev = [...(x?.feed || [])].reverse().filter(e => e.per);
  if (!ev.length || ev.some(e => !/^Q\d$/.test(e.per))) return null;
  const pm = Number(x.info?.game?.period_minutes) || 10, c = { h: ZERO(), a: ZERO() };
  const out = [{ at: 0, c: JSON.parse(JSON.stringify(c)) }];
  for (const e of ev) {
    const s = c[e.side];
    if (s) { add(s, e.kind); s.pts += Number(e.pts) || 0; }
    const l = left(e.clock); if (l === null) continue;
    out.push({ at: (Number(e.per[1]) - 1) * pm + (pm * 60 - l) / 60, c: JSON.parse(JSON.stringify(c)) });
  }
  return out;
}

/** A copy of the finished game's feed JSON that looks live at `minutes` of regulation time, or null when that is not possible (not finished, overtime, no feed, minutes out of 0–40). */
export function replayAt(x, minutes) {
  const m = Number(minutes);
  if (!x?.state?.final || !Number.isFinite(m) || m < 0 || m > (Number(x.info?.game?.periods) || 4) * (Number(x.info?.game?.period_minutes) || 10)) return null;
  const tl = replayTimeline(x); if (!tl) return null;
  let at = tl[0]; for (const t of tl) { if (t.at <= m) at = t; else break; }
  const pm = Number(x.info?.game?.period_minutes) || 10, np = Number(x.info?.game?.periods) || 4, q = Math.min(np, Math.max(1, Math.ceil(m / pm))), clock = fmt(Math.max(0, q * pm * 60 - m * 60));
  const y = JSON.parse(JSON.stringify(x)), poss = {};
  y.state = { ...y.state, h: at.c.h.pts, a: at.c.a.pts, period: `Q${q}`, clock, live: true, final: false };
  y.info.teams.h.score = at.c.h.pts; y.info.teams.a.score = at.c.a.pts;
  y.box = y.box || { team: {} }; y.box.team = y.box.team || {}; y.ppp = y.ppp || {};
  for (const s of ['h', 'a']) {
    const k = at.c[s]; poss[s] = k.fga + 0.44 * k.fta - k.oreb + k.tov;
    y.box.team[s] = { ...(y.box.team[s] || {}), pts: k.pts, fgm: k.fgm, fga: k.fga, tpm: k.tpm, tpa: k.tpa, ftm: k.ftm, fta: k.fta, oreb: k.oreb, dreb: k.dreb, ast: k.ast, stl: k.stl, blk: k.blk, to: k.tov, pf: k.pf };
    y.ppp[s] = { ...(y.ppp[s] || {}), pts: k.pts, poss: Math.round(poss[s]), ppp: poss[s] > 0 ? Math.round(100 * k.pts / poss[s]) / 100 : 0 };
  }
  return y;
}
