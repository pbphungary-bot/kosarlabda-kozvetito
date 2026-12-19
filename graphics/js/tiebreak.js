// Head-to-head mini table for teams of the owner's choosing (owner 2026-12-08). Pure functions, no DOM.
// Rule (owner, corrected 2026-12-08): teams are ordered by wins; clubs level on wins (two or more) are decided by the point difference of THEIR MINI TABLE
// (only the games among them), then the points scored in it. Inside the mini table the WINS come first; the point difference decides only between clubs level on mini-table wins. Nothing is invented: a missing standing is flagged.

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
  for (const r of rows) { r.allW = r.h2hW; r.allL = r.h2hL; r.allDiff = r.h2hFor - r.h2hAgainst; } // the games among ALL chosen clubs (shown in the mini-table column, owner 2026-12-19); the ranking below still uses the tied group's own mini table
  const order = [...rows].sort((a, b) => b.wins - a.wins), out = [];
  for (let i = 0; i < order.length;) {
    let j = i; while (j < order.length && order[j].wins === order[i].wins) j++;
    const grp = order.slice(i, j);
    if (grp.length > 1) { // the mini table of the clubs level on wins: ONLY the games among them count (owner 2026-12-08)
      const inGrp = new Set(grp.map(r => r.id));
      for (const r of grp) { r.h2hW = r.h2hL = r.h2hFor = r.h2hAgainst = 0; for (const [oppId, list] of Object.entries(r.results)) { if (!inGrp.has(oppId)) continue; for (const x of list) { r.h2hFor += x.own; r.h2hAgainst += x.opp; if (x.own > x.opp) r.h2hW++; else if (x.own < x.opp) r.h2hL++; } } r.h2hDiff = r.h2hFor - r.h2hAgainst; }
      grp.sort((x, y) => (y.h2hW - x.h2hW) || (y.h2hDiff - x.h2hDiff) || (y.h2hFor - x.h2hFor) || (y.diff - x.diff)); // wins INSIDE the mini table first; the point difference only separates clubs with the same mini-table wins (owner 2026-12-08), then points scored in it (then, our assumption, the overall difference)
      const sameW = grp.every(r => r.h2hW === grp[0].h2hW), sameD = grp.every(r => r.h2hDiff === grp[0].h2hDiff);
      const crit = !sameW ? 'A MINI TABELLA GYŐZELMEI (egyenlőségnél a pontkülönbsége)' : !sameD ? 'A MINI TABELLA PONTKÜLÖNBSÉGE' : grp.every(r => r.h2hFor === grp[0].h2hFor) ? 'ÖSSZESÍTETT PONTKÜLÖNBSÉG' : 'A MINI TABELLA DOBOTT PONTJAI';
      grp.forEach(r => { r.crit = crit; });
    }
    out.push(...grp); i = j;
  }
  return { rows: out, games };
}
