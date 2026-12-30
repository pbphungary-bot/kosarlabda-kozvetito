// Youth graphics: the pure data side (no DOM). Input = one collected file data/youth_<code>.json (scripts/update_youth.py).
// Nothing is invented: a missing value is null and the graphic flags it. Owner 2026-12-29: the intro shows the WHOLE season's
// record and the place the team qualified from; "Következik" shows the phase of the final tournament.

const isPlayed = g => Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore);

/** Every game with a score of one team over the whole season (all phases), once per game id (the result matrix and the phase page can list the same game). */
export function teamGames(doc, teamId) {
  const seen = new Set(), out = [];
  for (const p of doc.phases || []) for (const g of p.games || []) {
    if (g.home !== teamId && g.away !== teamId) continue;
    const key = g.game || `${p.name}|${g.date}|${g.home}|${g.away}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...g, phase: p.name });
  }
  return out;
}

/** The whole-season record of a team: wins, losses, played games, points for / against (ties count as neither; youth games never end level). */
export function seasonRecord(doc, teamId) {
  const r = { wins: 0, losses: 0, played: 0, scored: 0, conceded: 0 };
  for (const g of teamGames(doc, teamId)) {
    if (!isPlayed(g)) continue;
    const mine = g.home === teamId ? g.homeScore : g.awayScore, theirs = g.home === teamId ? g.awayScore : g.homeScore;
    r.played++; r.scored += mine; r.conceded += theirs;
    if (mine > theirs) r.wins++; else if (mine < theirs) r.losses++;
  }
  return r;
}

/** The phase the team qualified from for the final: the LAST phase before the final that has a standings table with the team (Piros / Fehér group, the last Főtábla group of U14) and its place there. null when there is none. */
export function qualifiedFrom(doc, teamId) {
  let hit = null;
  for (const p of doc.phases || []) {
    if (p.final || /döntő/i.test(p.name)) continue;
    for (const grp of p.groups || []) { // a phase page keeps its tables in groups[].standings
      const row = (grp.standings || []).find(s => s.team === teamId);
      if (row) hit = { phase: grp.name ? `${p.name} ${grp.name}` : p.name, rank: row.rank };
    }
  }
  return hit;
}

/** "Rájátszás - Piros csoport" → "Piros csoport"; names are cleaned for the picture, the raw name stays in the data. */
export function shortPhase(name) {
  return String(name || '').replace(/^Rájátszás\s*-\s*/i, '').replace(/^Alapszakasz\s*-\s*/i, '').replace(/"/g, '').replace(/\s+/g, ' ').trim();
}

/** Intro line of the team: "Piros csoport 2. hely". */
export function qualifiedLabel(q) { return q ? `${shortPhase(q.phase)} ${q.rank}. hely` : null; }

// ─────────────── the phase names of the final tournament ───────────────
// 3-day finals (U21, U19, U18, U16; annex V.1): the 12 games are listed in bracket order by the site, so the NAME comes from the place in the list:
// day 1 = four quarter-finals; day 2 = two games of the losers (5.-8. place) then the two semi-finals; day 3 = 7th place, 5th place, bronze, final.
// (Checked against the complete 2025/26 finals of all four age groups: every pairing is the winners / losers of the games named here.)
const KNOCKOUT = ['Negyeddöntő', 'Negyeddöntő', 'Negyeddöntő', 'Negyeddöntő', 'Az 5–8. helyért', 'Az 5–8. helyért', 'Elődöntő', 'Elődöntő', 'A 7. helyért', 'Az 5. helyért', 'A 3. helyért', 'Döntő'];
// U14 (4 days; annexes III / IV): the site names the group games and the placement games itself; the crossover (day 3) is E, F (the 5.-8. place) and G, H (the semi-finals),
// the last day is 7th place, 5th place, 3rd place, final.
const U14_CROSS = ['Az 5–8. helyért', 'Az 5–8. helyért', 'Elődöntő', 'Elődöntő'];
const U14_LAST = ['A 7. helyért', 'Az 5. helyért', 'A 3. helyért', 'Döntő'];

const phaseKey = g => `${g.date || ''}`;

/** The games of the final tournament in the site's order, each with `name` (the round) and `index`. `ageGroup` U14 uses the 4-day structure. */
export function finalGames(doc, comp) {
  const fp = (doc.phases || []).find(p => p.final);
  if (!fp?.games?.length) return [];
  const games = fp.games.map((g, index) => ({ ...g, index, venue: g.venue || fp.venue?.name || null }));
  if (comp?.ageGroup === 'U14' || games.some(g => /csoport|Keresztjáték|Helyosztók/i.test(g.round || ''))) {
    let c = 0, l = 0;
    return games.map(g => {
      if (/csoport/i.test(g.round || '')) return { ...g, name: g.round.replace(/\s+/g, ' ').trim() };
      if (/Keresztjáték/i.test(g.round || '')) return { ...g, name: U14_CROSS[c++] || g.round };
      if (/Helyosztók/i.test(g.round || '')) return { ...g, name: U14_LAST[l++] || g.round };
      return { ...g, name: g.round || null };
    });
  }
  return games.map(g => ({ ...g, name: KNOCKOUT[g.index] || null }));
}

/** The next game to be played: the first game of the final without a score, in the site's order; null when everything is played or nothing is listed. */
export function nextGame(doc, comp) {
  const all = finalGames(doc, comp);
  return all.find(g => !isPlayed(g)) || null;
}

export const _internal = { isPlayed, phaseKey };
