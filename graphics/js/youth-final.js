// Youth "A" finals: who is FIXED and which places are still OPEN (owner idea 2026-12-27, built 2026-12-28).
// Pure functions, no DOM. Input: one collected file data/youth_<code>.json (scripts/update_youth.py). Rules: the owner's
// Versenykiírás 2026/2027 (docs/youth.md sections 1 and 9). Nothing is invented:
//  * a spot is `fixed` only when NO outcome of the remaining games can change it; otherwise it is `open` with its candidates;
//  * the bounds are conservative (a tie at the cut line counts against the team until the group is finished); once a group is
//    complete the owner's tiebreak decides (tiebreak.js: teams level on wins -> the mini table of the tied teams only);
//  * a Piros / Fehér / Döntő page that lists its teams overrides the computation (the site's own answer);
//  * the two-leg Keresztjáték winner = total points of the two legs; the second leg is played on until the aggregate differs by at least 1 point (owner 2026-12-28), so it can never end level.
import { miniTable } from './tiebreak.js';

const FINAL_SIZE = 8;

// Rules per competition code. Sources: 'A1' = Alapszakasz group A, place 1; 'KJ1w' / 'KJ1l' = winner / loser of crossover tie KJ1.
// kj: the pairs (sources) of the Keresztjáték. feherTop: how many of the Fehér group go to the final.
const PLAYOFF = {
  junior: { piros: ['A1', 'B1', 'A2', 'B2', 'KJ1w'], feher: ['KJ1l', 'A4', 'B4', 'KJ2w', 'KJ3w'], feherTop: 3, kj: { KJ1: ['A3', 'B3'], KJ2: ['A5', 'C1'], KJ3: ['B5', 'D1'] } },
  cadet: { piros: ['A1', 'B1', 'A2', 'B2', 'A3', 'B3'], feher: ['A4', 'B4', 'A5', 'B5', 'KJ1w', 'KJ2w'], feherTop: 2, kj: { KJ1: ['A6', 'C1'], KJ2: ['B6', 'D1'] } },
};
export const YOUTH_RULES = {
  hunu18: { kind: 'playoff', ...PLAYOFF.junior },
  whunu18: { kind: 'playoff', ...PLAYOFF.junior },
  hunu16: { kind: 'playoff', ...PLAYOFF.cadet },
  whunu16: { kind: 'playoff', ...PLAYOFF.cadet },
  // U14: the last Főtábla round has the groups; every spot is "group X, the best N" (rules 12 / 15, annexes I-IV)
  whunu14: { kind: 'groups', phase: /^Főtábla III\.?$/, legs: 1, slots: [{ group: 'I', take: 4 }, { group: 'J', take: 2 }, { group: 'K', take: 2 }] },
  hunu14: { kind: 'groups', phase: /^Országos Főtábla - 6\. forduló$/, legs: 1, slots: [{ group: 'FA', take: 4 }, { group: 'FB', take: 2 }, { group: 'FC', take: 2 }] },
  // U21 MFB (rule 17, annex VI): NB I. A places 1-4, B Piros places 1-2, the winners of KJ1 (A 5th - Zöld 1st) and KJ2 (A 6th - Piros 3rd).
  // The groups are the league tables the collector stores as phases with key A / P / Z; the quarter-finals are FBP1-FA4, FA1-KJ2, FBP2-FA3, FA2-KJ1.
  hunu20_ply: { kind: 'mfb', picks: ['A1', 'A2', 'A3', 'A4', 'P1', 'P2', 'KJ1w', 'KJ2w'], kj: { KJ1: ['A5', 'Z1'], KJ2: ['A6', 'P3'] },
    labels: { A1: 'NB I. A 1.', A2: 'NB I. A 2.', A3: 'NB I. A 3.', A4: 'NB I. A 4.', P1: 'NB I. B Piros 1.', P2: 'NB I. B Piros 2.', KJ1w: 'KJ1 győztes', KJ2w: 'KJ2 győztes' } },
};

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const phaseNamed = (doc, test) => (doc.phases || []).find(p => (test instanceof RegExp ? test.test(p.name) : p.name === test));
const teamName = (doc, id) => doc.teams?.[id]?.name || id;
// Rule 4.16 (owner 2026-12-28): a "B" team cannot reach the A final when it shares at least one player with the club's A team who played at
// least one game for both (seen on the two teams' statistics pages; the collector stores it in `secondTeams`). Three answers:
//   'barred'  - a shared player exists: the B team is out of Piros / the final (the next place of its group takes the spot),
//   'clear'   - the check was made and found no shared player: the team is treated like any other,
//   'unknown' - a /B-type team whose check is missing: never reported as certain (flagged, not guessed).
const isSecond = (doc, id) => /\/[B-Z]\s*$/i.test(doc.teams?.[id]?.name || '');
const secondState = (doc, id) => {
  if (!isSecond(doc, id)) return 'clear';
  const c = doc.secondTeams?.[id];
  return !c ? 'unknown' : c.shared.length ? 'barred' : 'clear';
};
const SECOND_TEAM_NOTE = 'a /B team: whether it shares a player with the A team is not checked yet (rule 4.16) - not certain until the Piros page lists it';
const BARRED_NOTE = 'the /B team shares a player with the A team (rule 4.16), so the next place takes the spot';

/** The played games (with a score) among the given teams, each game once. */
function playedAmong(games, ids) {
  const set = new Set(ids), seen = new Set(), out = [];
  for (const g of games || []) {
    if (g.homeScore == null || g.awayScore == null || !set.has(g.home) || !set.has(g.away) || g.home === g.away) continue;
    const key = g.game || `${g.home}-${g.away}-${g.date}-${g.homeScore}-${g.awayScore}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push(g);
  }
  return out;
}

/** One round-robin group: per team the best / worst place it can still finish in (+ the exact place once the group is finished).
 *  legs = how many times each pair meets (2 = home and away, 1 = single tournament).
 *  → { complete, teams: { id: { wins, played, remaining, best, worst, place|null } }, crit|null } */
export function analyseGroup(ids, games, legs, standings = []) {
  const n = ids.length, played = playedAmong(games, ids);
  const st = new Map(standings.map(r => [r.team, r]));
  const info = {};
  for (const id of ids) info[id] = { wins: 0, losses: 0, scored: 0, conceded: 0, played: 0 };
  for (const g of played) {
    const h = info[g.home], a = info[g.away];
    h.played++; a.played++; h.scored += g.homeScore; h.conceded += g.awayScore; a.scored += g.awayScore; a.conceded += g.homeScore;
    if (g.homeScore > g.awayScore) { h.wins++; a.losses++; } else if (g.homeScore < g.awayScore) { a.wins++; h.losses++; }
  }
  if (!played.length) for (const id of ids) { const r = st.get(id); if (r && r.played != null) Object.assign(info[id], { wins: r.wins ?? 0, losses: r.losses ?? 0, scored: r.scored ?? 0, conceded: r.conceded ?? 0, played: r.played }); }
  const total = legs * (n - 1);
  const rows = {};
  for (const id of ids) rows[id] = { ...info[id], remaining: Math.max(0, total - info[id].played), best: 1, worst: n, place: null };
  const complete = n > 1 && ids.every(id => rows[id].remaining === 0);
  let crit = null;
  if (complete) {
    const fixtures = played.map(g => ({ homeId: g.home, awayId: g.away, score: { home: g.homeScore, away: g.awayScore }, date: g.date || '' }));
    const mt = miniTable(fixtures, ids, id => rows[id]);
    mt.rows.forEach((r, i) => { rows[r.id].place = rows[r.id].best = rows[r.id].worst = i + 1; if (r.crit) crit = r.crit; });
  } else {
    for (const id of ids) {
      const me = rows[id];
      me.best = 1 + ids.filter(u => u !== id && rows[u].wins > me.wins + me.remaining).length;
      me.worst = n - ids.filter(u => u !== id && rows[u].wins + rows[u].remaining < me.wins).length;
      if (me.best === me.worst) me.place = me.best;
    }
  }
  return { complete, teams: rows, crit };
}

/** Who can still finish in place p? → { team|null (fixed), candidates[] } */
function placeSource(an, p) {
  const cands = Object.keys(an.teams).filter(id => an.teams[id].best <= p && p <= an.teams[id].worst);
  const fixed = cands.filter(id => an.teams[id].place === p);
  if (fixed.length === 1 && cands.length === 1) return { team: fixed[0], candidates: fixed, how: an.complete ? 'group finished' : 'cannot change any more' };
  return { team: null, candidates: cands, how: 'open' };
}

/** 'in' | 'out' | 'maybe' for "finishes in the best k" */
function topStatus(an, id, k) {
  const t = an.teams[id];
  return t.worst <= k ? 'in' : t.best > k ? 'out' : 'maybe';
}

function mainGroups(doc) {
  const out = {};
  for (const ph of doc.phases || []) {
    const m = /^Alapszakasz\b.*"([A-D])"\s*csoport/.exec(ph.name);
    if (!m) continue;
    const ids = ph.teams || [];
    out[m[1]] = { phase: ph, ids, an: ids.length ? analyseGroup(ids, ph.games, 2, ph.groups?.[0]?.standings) : null };
  }
  return out;
}

/** Two-leg crossover (Keresztjáték) between two resolved teams: winner by total points. */
function crossover(doc, a, b) {
  const kj = phaseNamed(doc, 'Keresztjáték');
  const legs = playedAmong(kj?.games, [a, b]);
  if (legs.length < 2) return { done: false, legs: legs.length };
  const pts = { [a]: 0, [b]: 0 };
  for (const g of legs) { pts[g.home] += g.homeScore; pts[g.away] += g.awayScore; }
  if (pts[a] === pts[b]) return { done: false, level: true, legs: legs.length };
  return { done: true, winner: pts[a] > pts[b] ? a : b, loser: pts[a] > pts[b] ? b : a, total: pts };
}

function keyGroups(doc) { // league tables stored with a `key` (U21): A, P, Z
  const out = {};
  for (const ph of doc.phases || []) if (ph.key && ph.key !== 'F') { const ids = ph.teams || []; out[ph.key] = { phase: ph, ids, an: ids.length ? analyseGroup(ids, ph.games, 2, ph.groups?.[0]?.standings) : null }; }
  return out;
}

function resolveSources(doc, rule) {
  const groups = rule.kind === 'mfb' ? keyGroups(doc) : mainGroups(doc);
  const memo = {};
  const resolve = src => {
    if (memo[src]) return memo[src];
    let r;
    const gp = /^([A-Z])(\d+)$/.exec(src), kj = /^(KJ\d)([wl])$/.exec(src);
    if (gp) {
      const g = groups[gp[1]];
      r = !g || !g.an ? { team: null, candidates: [], how: 'group not read' } : placeSource(g.an, Number(gp[2]));
      if (g?.an?.crit && r.team) r.decidedBy = { group: gp[1], crit: g.an.crit };
    } else if (kj) {
      const [sa, sb] = rule.kj[kj[1]].map(resolve);
      if (sa.team && sb.team) {
        const x = crossover(doc, sa.team, sb.team);
        if (x.done) r = { team: kj[2] === 'w' ? x.winner : x.loser, candidates: [kj[2] === 'w' ? x.winner : x.loser], how: `${kj[1]} decided (total points)` };
        else r = { team: null, candidates: [sa.team, sb.team], how: x.level ? `${kj[1]} level on total points (cannot be: the second leg goes on)` : `${kj[1]} not finished` };
      } else r = { team: null, candidates: [...new Set([...sa.candidates, ...sb.candidates])], how: `${kj[1]} not decided` };
    } else r = { team: null, candidates: [], how: 'unknown source' };
    return (memo[src] = r);
  };
  return { resolve, groups };
}

const listed = (phase, size) => (phase && phase.teams && phase.teams.length >= size ? phase.teams : null);

function playoffView(doc, rule, label) {
  const spots = [], notes = [], decided = [];
  const assumptions = [];
  const { resolve } = resolveSources(doc, rule);
  const rPiros = phaseNamed(doc, /^Rájátszás - Piros/), rFeher = phaseNamed(doc, /^Rájátszás - Fehér/);
  const pirosList = listed(rPiros, rule.piros.length), feherList = listed(rFeher, rule.feher.length), extraFeher = [];
  // Piros: every member goes to the final
  if (pirosList) pirosList.forEach((id, i) => spots.push({ id: `piros-${i + 1}`, group: 'Piros', status: 'fixed', team: id, candidates: [id], how: 'Piros phase page' }));
  else rule.piros.forEach(src => {
    let r = resolve(src), how = r.how;
    const gp = /^([A-Z])(\d+)$/.exec(src);
    // a barred /B team never takes a Piros spot: the next place of its group does (as the site did in 2025/26)
    for (let k = 1; gp && r.team && secondState(doc, r.team) === 'barred' && k < 4; k++) { r = resolve(gp[1] + (Number(gp[2]) + k)); how = BARRED_NOTE; }
    if (r.decidedBy) decided.push(r.decidedBy);
    if (r.team && secondState(doc, r.team) === 'unknown') { // the next place takes the spot if this /B team turns out to be barred
      const next = gp ? resolve(gp[1] + (Number(gp[2]) + 1)) : null;
      r = { team: null, candidates: [r.team, ...(next ? next.candidates : [])], how: SECOND_TEAM_NOTE };
    }
    if (!r.team) extraFeher.push(...r.candidates);
    spots.push({ id: `piros-${src}`, group: 'Piros', source: src, status: r.team ? 'fixed' : 'open', team: r.team, candidates: r.candidates, how: r.team ? how : r.how });
  });
  // Fehér: the best feherTop of the group go to the final
  const members = feherList || null;
  if (feherList && rFeher.groups?.[0] && (rFeher.games || []).length) {
    const an = analyseGroup(feherList, rFeher.games, 2, rFeher.groups[0].standings);
    if (an.crit) decided.push({ group: 'Fehér', crit: an.crit });
    const st = id => { const s = topStatus(an, id, rule.feherTop), q = secondState(doc, id); return q === 'barred' ? 'out' : s === 'in' && q === 'unknown' ? 'maybe' : s; }; // a barred /B team in Fehér is ranked last (rule 4.16)
    const ins = feherList.filter(id => st(id) === 'in');
    const maybe = feherList.filter(id => st(id) === 'maybe');
    ins.forEach((id, i) => spots.push({ id: `feher-in-${i + 1}`, group: 'Fehér', status: 'fixed', team: id, candidates: [id], how: an.complete ? 'Fehér group finished' : 'cannot drop out of the best ' + rule.feherTop }));
    for (let i = ins.length; i < rule.feherTop; i++) spots.push({ id: `feher-open-${i + 1}`, group: 'Fehér', status: 'open', team: null, candidates: maybe, how: 'Fehér group running' });
  } else {
    const cand = new Set(); let fixedMembers = 0;
    (members || rule.feher.map(s => { const r = resolve(s); if (r.team) fixedMembers++; return r; })).forEach(x => { if (typeof x === 'string') { cand.add(x); fixedMembers++; } else x.candidates.forEach(c => cand.add(c)); });
    extraFeher.forEach(c => cand.add(c));
    for (let i = 0; i < rule.feherTop; i++) spots.push({ id: `feher-open-${i + 1}`, group: 'Fehér', status: 'open', team: null, candidates: [...cand], how: members ? 'Fehér group not started' : 'Fehér group not formed yet' });
    notes.push(`Fehér group: ${fixedMembers} of ${rule.feher.length} members known; the best ${rule.feherTop} go to the final.`);
  }
  return finish(doc, label, spots, notes, assumptions, decided);
}

/** The order of a group RIGHT NOW (as if the season ended today): wins, then the owner's mini table among teams level on wins. */
export function rankNow(ids, games, standings = []) {
  const played = playedAmong(games, ids), st = new Map(standings.map(r => [r.team, r]));
  const info = {};
  for (const id of ids) info[id] = { wins: 0, losses: 0, scored: 0, conceded: 0 };
  for (const g of played) {
    const h = info[g.home], a = info[g.away];
    h.scored += g.homeScore; h.conceded += g.awayScore; a.scored += g.awayScore; a.conceded += g.homeScore;
    if (g.homeScore > g.awayScore) { h.wins++; a.losses++; } else if (g.homeScore < g.awayScore) { a.wins++; h.losses++; }
  }
  if (!played.length) for (const id of ids) { const r = st.get(id); if (r) Object.assign(info[id], { wins: r.wins ?? 0, losses: r.losses ?? 0, scored: r.scored ?? 0, conceded: r.conceded ?? 0 }); }
  const fixtures = played.map(g => ({ homeId: g.home, awayId: g.away, score: { home: g.homeScore, away: g.awayScore }, date: g.date || '' }));
  const mt = miniTable(fixtures, ids, id => info[id]);
  return { order: mt.rows.map(r => r.id), crit: mt.rows.find(r => r.crit)?.crit || null };
}

/** U21 MFB: spots by the rules + the table "if the season ended today" (owner 2026-12-28). */
function mfbView(doc, rule, label) {
  const { resolve, groups } = resolveSources(doc, rule);
  const spots = [], decided = [], today = [];
  const nowCache = {};
  const nowTeam = src => { // the team on that place today
    const m = /^([A-Z])(\d+)$/.exec(src), g = groups[m[1]];
    if (!g || !g.ids.length) return null;
    const r = (nowCache[m[1]] ||= rankNow(g.ids, g.phase.games, g.phase.groups?.[0]?.standings));
    if (r.crit && !decided.some(d => d.group === m[1])) decided.push({ group: m[1], crit: r.crit });
    return r.order[Number(m[2]) - 1] || null;
  };
  for (const src of rule.picks) {
    const kj = /^(KJ\d)w$/.exec(src), r = resolve(src), lab = rule.labels[src];
    spots.push({ id: `mfb-${src}`, group: lab, source: src, status: r.team ? 'fixed' : 'open', team: r.team, candidates: r.candidates, how: r.how });
    if (kj) { const [a, b] = rule.kj[kj[1]]; today.push({ label: lab, team: null, pending: [nowTeam(a), nowTeam(b)], pendingLabels: [rule.labels[a] || a, rule.labels[b] || b] }); }
    else today.push({ label: lab, team: nowTeam(src), pending: null });
  }
  const out = finish(doc, label, spots, [], [], decided);
  out.today = today;
  out.notes = ['U21: the league tables are the three NB I. U21 groups; the Keresztjáték games are not on the site before the regular season ends.'];
  return out;
}

function groupsView(doc, rule, label) {
  const ph = phaseNamed(doc, rule.phase);
  const spots = [], notes = [], decided = [];
  for (const slot of rule.slots) {
    const grp = ph?.groups?.find(g => new RegExp(`^${slot.group}\\b`).test(clean(g.name)));
    if (!grp) { for (let i = 0; i < slot.take; i++) spots.push({ id: `${slot.group}-${i + 1}`, group: slot.group, status: 'open', team: null, candidates: [], how: 'group not formed yet' }); continue; }
    const ids = grp.standings.map(r => r.team);
    const games = (ph.games || []).filter(g => clean(g.round).startsWith(slot.group));
    const an = analyseGroup(ids, games, rule.legs, grp.standings);
    if (an.crit) decided.push({ group: slot.group, crit: an.crit });
    const ins = ids.filter(id => topStatus(an, id, slot.take) === 'in');
    const maybe = ids.filter(id => topStatus(an, id, slot.take) === 'maybe');
    ins.forEach((id, i) => spots.push({ id: `${slot.group}-in-${i + 1}`, group: slot.group, status: 'fixed', team: id, candidates: [id], how: an.complete ? 'group finished' : `cannot drop out of the best ${slot.take}` }));
    for (let i = ins.length; i < slot.take; i++) spots.push({ id: `${slot.group}-open-${i + 1}`, group: slot.group, status: 'open', team: null, candidates: maybe, how: 'group running' });
  }
  return finish(doc, label, spots, notes, [], decided);
}

function finish(doc, label, spots, notes, assumptions, decidedBy) {
  const fixedTeams = spots.filter(s => s.status === 'fixed').map(s => s.team);
  return { code: doc.code, label, expected: FINAL_SIZE, source: 'rules', spots, fixedTeams, fixedCount: fixedTeams.length, openCount: spots.length - fixedTeams.length, complete: spots.length === fixedTeams.length && spots.length === FINAL_SIZE, notes, assumptions, decidedBy };
}

/** The view for one competition file. Never throws on thin data; says why a spot is open. */
export function finalists(doc, rules = YOUTH_RULES) {
  const label = doc.label || doc.code, rule = rules[doc.code];
  const final = (doc.phases || []).find(p => p.final);
  if (final && final.teams && final.teams.length >= FINAL_SIZE) { // the site's own final page lists the field: that is the answer
    const spots = final.teams.map((id, i) => ({ id: `final-${i + 1}`, group: 'Döntő', status: 'fixed', team: id, candidates: [id], how: 'Döntő page' }));
    return { ...finish(doc, label, spots, [], [], []), source: 'final page' };
  }
  if (!rule) return { code: doc.code, label, expected: FINAL_SIZE, source: 'none', spots: [], fixedTeams: [], fixedCount: 0, openCount: FINAL_SIZE, complete: false, notes: ['no qualification rule modelled for this competition'], assumptions: [], decidedBy: [] };
  return rule.kind === 'playoff' ? playoffView(doc, rule, label) : rule.kind === 'mfb' ? mfbView(doc, rule, label) : groupsView(doc, rule, label);
}

export const _internal = { placeSource, topStatus, crossover, teamName };
