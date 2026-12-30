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

/** One team's final position per season, oldest first: { key, label, pos (1..8 | null), status } (pos null = not in the A final, or no result). */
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
  return [`logos/youth/${id}.png`, rep(logos.files?.[id]), rep(logos.mapped?.[id]), k ? `https://hunbasketimg.webpont.com/art/logo/${k}-${id}.gif` : null].filter(Boolean);
}
/** Every team id that is shown by the medal table. */
export const medalTeamIds = (hist, max = 10) => [...new Set(medalRows(hist, max).flatMap(r => [r.gold, r.silver, r.bronze]).filter(Boolean).map(x => x.id))];
