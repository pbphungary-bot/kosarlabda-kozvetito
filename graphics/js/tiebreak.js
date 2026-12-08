// Head-to-head mini table for teams of the owner's choosing (owner 2026-12-08). Pure functions, no DOM.
// Rule (owner): teams are ordered by wins; of teams level on wins, TWO teams are decided by the point difference of their meetings
// (head to head), THREE OR MORE by the overall point difference and then the points scored. Nothing is invented: a missing standing is flagged.

/** Games between the chosen clubs only (finished, with a score). */
export function meetings(fixtures, ids) {
  const set = new Set(ids);
  return fixtures.filter(g => g.score && g.homeId && g.awayId && g.homeId !== g.awayId && set.has(g.homeId) && set.has(g.awayId));
}

/** Groups of chosen clubs that are level on wins (size ≥ 2), best first; `standing(id)` → { wins, losses, scored, conceded } or null. */
export function levelGroups(ids, standing) {
  const by = new Map();
  for (const id of ids) { const s = standing(id); if (!s) continue; (by.get(s.wins) || by.set(s.wins, []).get(s.wins)).push(id); }
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(e => e[1]).filter(g => g.length > 1);
}

/** The mini table: one row per chosen club in the final order, plus the deciding criterion of each level group.
 *  row = { id, wins, losses, diff (overall), scored, h2hW, h2hL, h2hFor, h2hAgainst, h2hDiff, results: { [oppId]: [{ own, opp, home, date }] }, crit, missing } */
export function miniTable(fixtures, ids, standing) {
  const games = meetings(fixtures, ids);
  const rows = ids.map(id => {
    const s = standing(id), r = { id, missing: !s, wins: s?.wins ?? 0, losses: s?.losses ?? 0, scored: s?.scored ?? 0, diff: s ? s.scored - s.conceded : 0, h2hW: 0, h2hL: 0, h2hFor: 0, h2hAgainst: 0, results: {}, crit: '' };
    for (const g of games) {
      if (g.homeId !== id && g.awayId !== id) continue;
      const home = g.homeId === id, own = home ? g.score.home : g.score.away, opp = home ? g.score.away : g.score.home, oppId = home ? g.awayId : g.homeId;
      (r.results[oppId] ||= []).push({ own, opp, home, date: g.date || '' });
      r.h2hFor += own; r.h2hAgainst += opp; if (own > opp) r.h2hW++; else if (own < opp) r.h2hL++;
    }
    for (const k of Object.keys(r.results)) r.results[k].sort((a, b) => a.date.localeCompare(b.date));
    r.h2hDiff = r.h2hFor - r.h2hAgainst;
    return r;
  });
  const order = [...rows].sort((a, b) => b.wins - a.wins);
  const out = [];
  for (let i = 0; i < order.length;) {
    let j = i; while (j < order.length && order[j].wins === order[i].wins) j++;
    const grp = order.slice(i, j);
    if (grp.length === 2) { // two teams: their own meetings (the group's two only), then overall difference, then points scored
      const [a, b] = grp, d = (x, y) => { let s = 0; for (const g of games) { if ((g.homeId === x.id && g.awayId === y.id)) s += g.score.home - g.score.away; else if (g.homeId === y.id && g.awayId === x.id) s += g.score.away - g.score.home; } return s; };
      const hd = d(a, b);
      grp.sort((x, y) => (d(y, x) - d(x, y)) || (y.diff - x.diff) || (y.scored - x.scored));
      const crit = hd !== 0 ? 'EGYMÁS ELLENI PONTKÜLÖNBSÉG' : a.diff !== b.diff ? 'ÖSSZESÍTETT PONTKÜLÖNBSÉG' : 'DOBOTT PONTOK';
      grp.forEach(r => { r.crit = crit; });
    } else if (grp.length > 2) { // three or more: overall difference, then points scored
      grp.sort((x, y) => (y.diff - x.diff) || (y.scored - x.scored));
      const crit = grp.every(r => r.diff === grp[0].diff) ? 'DOBOTT PONTOK' : 'ÖSSZESÍTETT PONTKÜLÖNBSÉG';
      grp.forEach(r => { r.crit = crit; });
    }
    out.push(...grp); i = j;
  }
  return { rows: out, games };
}
