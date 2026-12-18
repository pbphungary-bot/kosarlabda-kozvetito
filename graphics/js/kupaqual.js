// Magyar Kupa qualification marks (owner 2026-12-18): a hand-kept table of conditions per club (win / loss -> qualifies, out, or "at least n of these clubs lose").
// Pure functions, no DOM. Nothing is invented: a club whose own game (or a game the rule depends on) is not decided stays 'pending'.

/** 'W' / 'L' / null for every club of the rules: a hand-entered result wins over the finished game of the round. */
export function roundResults(cfg, fixtures, manual = {}) {
  const out = {};
  for (const id of Object.keys(cfg?.teams || {})) {
    if (manual[id] === 'W' || manual[id] === 'L') { out[id] = manual[id]; continue; }
    const g = (fixtures || []).find(f => f.roundNo === cfg.roundNo && f.status === 'finished' && f.score && (f.homeId === id || f.awayId === id));
    if (!g) { out[id] = null; continue; }
    const own = g.homeId === id ? g.score.home : g.score.away, opp = g.homeId === id ? g.score.away : g.score.home;
    out[id] = own > opp ? 'W' : own < opp ? 'L' : null;
  }
  return out;
}

/** 'in' | 'out' | 'pending' for one condition given the results. */
export function evalCond(cond, res) {
  if (cond === true) return 'in';
  if (cond === false) return 'out';
  if (!cond || !Array.isArray(cond.lose)) return 'pending';
  const lost = cond.lose.filter(id => res[id] === 'L').length, unknown = cond.lose.filter(id => !res[id]).length;
  if (lost >= cond.atLeast) return 'in';
  if (lost + unknown < cond.atLeast) return 'out';
  return 'pending';
}

/** { [clubId]: { result, state } } – state 'in' (qualified: green name + *), 'out' or 'pending' (the club's own result is not known yet). */
export function kupaStatus(cfg, fixtures, manual = {}) {
  const res = roundResults(cfg, fixtures, manual), out = {};
  for (const [id, rule] of Object.entries(cfg?.teams || {})) out[id] = { result: res[id], state: res[id] ? evalCond(res[id] === 'W' ? rule.win : rule.loss, res) : 'pending' };
  return out;
}
