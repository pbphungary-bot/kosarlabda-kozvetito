// Youth competitions: the history of the "A" finals (owner 2026-12-30) from data/youth_history_<code>.json (scripts/update_youth_history.py). Pure functions, no DOM.
// Real data only: a season without a read final is flagged ("covid", "format", "unread"), never filled in.

/** "17/18" style short label of a season key ('x1718'). */
export const shortSeason = key => `${String(key).slice(1, 3)}/${String(key).slice(3, 5)}`;
export const seasonKeys = (hist, max = 10) => Object.keys(hist?.seasons || {}).sort().slice(-max);
const nameOf = (hist, id) => (id != null ? hist?.teams?.[id] || null : null);
/** The score of a game winner-first ("65–34"), from the stored [home, away]. */
export function scoreText(game) {
  if (!game?.score || game.score.length !== 2) return '';
  const [h, a] = game.score, w = game.winner === game.home || h > a ? [h, a] : [a, h];
  return `${w[0]}–${w[1]}`;
}
const REASON = { covid: 'NEM VOLT DÖNTŐ (COVID)', format: 'MÁS FORMÁTUM – NEM OLVASHATÓ', unread: 'NEM OLVASHATÓ', no_result: 'A DÖNTŐ EREDMÉNYE HIÁNYZIK' };

/** Medal table rows, newest season first: the three medallists with their names and the final's / bronze game's score, or the reason a season has none. */
export function medalRows(hist, max = 10) {
  return seasonKeys(hist, max).reverse().map(k => {
    const s = hist.seasons[k], m = s.medals, ok = m && m.gold != null;
    return {
      key: k, label: s.label || shortSeason(k), status: s.status, reason: ok ? '' : (REASON[s.status] || ''),
      gold: ok ? { id: m.gold, name: nameOf(hist, m.gold) } : null,
      silver: ok && m.silver != null ? { id: m.silver, name: nameOf(hist, m.silver) } : null,
      bronze: ok && m.bronze != null ? { id: m.bronze, name: nameOf(hist, m.bronze) } : null,
      finalScore: ok ? scoreText(m.final) : '', bronzeScore: ok && m.bronze != null ? scoreText(m.bronzeGame) : '',
    };
  });
}

// ───────── clubs (owner 2026-12-30: "Darazsak has its forerunner", "Csata DSE had A and B teams") ─────────
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** The club behind a team name of any season: the A / B / C / D team letter, a birth-year "2010/C" and an age label (U16 Leány) are dropped; renames come from `aliases` ({ plain old name: plain current name }, data/youth_lineage.json). */
export function baseName(name) {
  return String(name ?? '').replace(/\s*\/\s*[A-Da-d]\s*$/, '').replace(/\s+\d{4}\s*$/, '').replace(/\s+U\s?\d\d.*$/i, '').replace(/\s*\/\s*[A-Da-d]\s*$/, '').trim();
}
export const clubKey = (name, aliases = {}) => { const k = plain(baseName(name)); return aliases[k] || k; };
/** The letter of a team ("/B" → "B"), or '' */
export const teamLetter = name => (/\/\s*([A-Da-d])\s*$/.exec(String(name ?? '')) || [])[1]?.toUpperCase() || '';
/** The name an id had in a season (older data: the latest name). */
const seasonName = (hist, k, id) => hist.seasons[k].names?.[id] || hist.teams?.[id] || '';

/** One CLUB's final place in each season, oldest first (all its teams together: the A and the B team, a renamed forerunner via the aliases).
 *  { key, label, status, readable, pos (best place 1..16: 1–8 the A final, 9–16 the B final = 8 + its place), kind 'A'|'B'|null, inA, inB, others: [{ id, name, letter, pos, kind }] }. */
export function clubStrip(hist, club, aliases = {}, max = 10) {
  return seasonKeys(hist, max).map(k => {
    const s = hist.seasons[k], mine = [];
    const ids = new Set([...(s.aTeams || []), ...(s.bTeams || []), ...Object.keys(s.positions || {}), ...Object.keys(s.bPositions || {})].map(String));
    for (const id of ids) {
      if (clubKey(seasonName(hist, k, id), aliases) !== club) continue;
      const a = s.positions?.[id] ?? null, b = s.bPositions?.[id] ?? null, inA = a != null || (s.aTeams || []).map(String).includes(id), inB = b != null || (s.bTeams || []).map(String).includes(id);
      mine.push({ id, name: seasonName(hist, k, id), letter: teamLetter(seasonName(hist, k, id)), pos: a ?? b, kind: inA ? 'A' : inB ? 'B' : null, inA, inB });
    }
    mine.sort((x, y) => (x.pos ?? 99) - (y.pos ?? 99) || (x.kind === 'A' ? -1 : 1));
    const best = mine[0] || null;
    return { key: k, label: s.label || shortSeason(k), status: s.status, readable: s.status === 'ok' || s.status === 'no_result', pos: best?.pos ?? null, kind: best?.kind ?? null, inA: mine.some(m => m.inA), inB: mine.some(m => m.inB), others: mine.slice(1) };
  });
}
/** "8 A-FINALS · 4 MEDALS" style counters of a club strip. */
export function clubTotals(strip) {
  const fin = strip.filter(x => x.inA), best = x => (x.pos != null && x.kind === 'A' ? x.pos : 99);
  return { finals: fin.length, bFinals: strip.filter(x => !x.inA && x.inB).length, gold: strip.filter(x => best(x) === 1).length, silver: strip.filter(x => best(x) === 2).length, bronze: strip.filter(x => best(x) === 3).length, medals: strip.filter(x => best(x) <= 3).length, seasons: strip.filter(x => x.readable).length };
}
/** One team's final position per season by team id only (kept for the old callers / tests). */
export function teamStrip(hist, id, max = 10) {
  return seasonKeys(hist, max).map(k => {
    const s = hist.seasons[k], pos = s.positions?.[id] ?? null, inA = pos != null || (s.aTeams || []).includes(String(id));
    return { key: k, label: s.label || shortSeason(k), status: s.status, pos, inA, readable: s.status === 'ok' || s.status === 'no_result' };
  });
}
/** "8 DÖNTŐ · 3 ÉREM" style counters of a strip. */
export function stripTotals(strip) {
  const fin = strip.filter(x => x.inA), medals = fin.filter(x => x.pos <= 3);
  return { finals: fin.length, gold: fin.filter(x => x.pos === 1).length, silver: fin.filter(x => x.pos === 2).length, bronze: fin.filter(x => x.pos === 3).length, medals: medals.length, seasons: strip.filter(x => x.readable).length };
}
/** The latest season a team appears in (for the site's crest picture of that season). */
export function latestSeasonOf(hist, id) {
  const ks = Object.keys(hist?.seasons || {}).sort().reverse();
  const has = (k, f) => (hist.seasons[k][f] || []).map(String).includes(String(id));
  return ks.find(k => hist.seasons[k].positions?.[id] != null || has(k, 'aTeams') || has(k, 'bTeams')) || null;
}
/** Logo URL candidates of a history team (relative to graphics/): the owner's file, the hand list, the club mapping, then the site's picture of its latest season. */
export function historyLogoCandidates(hist, id, logos = {}) {
  const rep = p => (p ? p.replace(/^graphics\//, '') : null), k = latestSeasonOf(hist, id);
  const gender = String(hist?.code || '').startsWith('w') ? 'girls' : 'boys';
  const names = [hist?.teams?.[id], ...Object.values(hist?.seasons || {}).map(s => s.names?.[id])].filter(Boolean); // every name the team had (the club's crest by its name pattern covers a renamed forerunner)
  const byName = [...new Set(names.flatMap(n => Object.values(logos.clubs || {}).filter(c => c.match && (!c.gender || c.gender === gender) && new RegExp(c.match, 'i').test(n)).map(c => rep(c.file))))];
  return [`logos/youth/${id}.png`, rep(logos.files?.[id]), rep(logos.mapped?.[id]), ...byName, k ? `https://hunbasketimg.webpont.com/art/logo/${k}-${id}.gif` : null].filter(Boolean);
}
/** Every team id that is shown by the medal table. */
export const medalTeamIds = (hist, max = 10) => [...new Set(medalRows(hist, max).flatMap(r => [r.gold, r.silver, r.bronze]).filter(Boolean).map(x => x.id))];
