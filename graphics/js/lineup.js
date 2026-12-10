// Starting five (Kezdő 5): who starts, and in which order the cards stand. Pure functions, no DOM.
// Starters come from the netcasting feed only (`player.starter`, the "on court at the start" flag); nothing is guessed: no flag = no card.
// Default order (owner 2026-12-09): by position (1 = PG … 5 = C); equal position → the SHORTER player first; equal height / unknown → jersey number.
// The commentator can shuffle the order (builder, ↑ / ↓); a saved order wins, players it does not know are appended in the default order.

/** Position text of the Hunbasket roster ("2-3", "5", "4-5") → a number 1…5 (the mean of the listed positions, 2-3 = 2.5), or null when unknown. */
export function positionRank(pos) {
  const n = String(pos ?? '').split('-').map(s => Number(s.trim())).filter(v => Number.isFinite(v) && v >= 1 && v <= 5);
  return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
}
/** "198 cm" → 198 (null when the roster has no height). */
export function heightCm(h) { const m = String(h ?? '').match(/\d{2,3}/); return m ? Number(m[0]) : null; }
/** The label of the position under the number: 1 PG, 2 SG, 3 SF, 4 PF, 5 C; a mixed position shows the first of its numbers ("2-3" → SG). */
export const POS_LABELS = { 1: 'PG', 2: 'SG', 3: 'SF', 4: 'PF', 5: 'C' };
export function positionLabel(pos) { const f = Number(String(pos ?? '').split('-')[0]); return POS_LABELS[f] || ''; }

/** The default order of starters. `info(p)` gives { pos, height } of a player from the roster (or {} when he is not on it). */
export function defaultOrder(players, info = () => ({})) {
  const key = p => { const i = info(p) || {}; return { r: positionRank(i.pos), h: heightCm(i.height), n: parseInt(p.number, 10) }; };
  const cmp = (a, b) => {
    const A = key(a), B = key(b);
    if ((A.r === null) !== (B.r === null)) return A.r === null ? 1 : -1; // unknown position goes last
    if (A.r !== B.r && A.r !== null) return A.r - B.r;
    if ((A.h === null) !== (B.h === null)) return A.h === null ? 1 : -1;
    if (A.h !== B.h && A.h !== null) return A.h - B.h; // the shorter first
    return (Number.isFinite(A.n) ? A.n : 999) - (Number.isFinite(B.n) ? B.n : 999) || String(a.code).localeCompare(String(b.code));
  };
  return players.slice().sort(cmp);
}
/** The starters of one side of a parsed game (feed order), with the order applied: `saved` = the commentator's list of player codes (or empty). */
export function startersOf(game, side, info = () => ({}), saved = []) {
  const list = game ? game.players.filter(p => p.side === side && p.starter) : [];
  const def = defaultOrder(list, info), by = new Map(def.map(p => [p.code, p]));
  const out = []; for (const c of Array.isArray(saved) ? saved : []) if (by.has(c)) { out.push(by.get(c)); by.delete(c); }
  return [...out, ...def.filter(p => by.has(p.code))];
}
/** Moves one card: dir −1 = earlier, +1 = later; returns the NEW full list of codes (the same list when the move is not possible). */
export function moveCode(codes, code, dir) {
  const a = codes.slice(), i = a.indexOf(code), j = i + dir;
  if (i < 0 || j < 0 || j >= a.length) return a;
  [a[i], a[j]] = [a[j], a[i]]; return a;
}

// ── Points on the Kezdő 5 graphic (owner 2026-12-09): each starter's points, the starters' total per team, and KISPADOK = everyone who did not start ──
/** Has the game begun? (some player has court time or a score is on the board); before that the graphic stays exactly as it was. */
export function gameBegun(game) {
  if (!game) return false;
  return !!game.finished || (Number(game.score?.home) || 0) + (Number(game.score?.away) || 0) > 0 || (game.players || []).some(p => (p.seconds ?? 0) > 0);
}
const ptsOf = p => Number(p?.stat?.pts) || 0;
/** Points of the starters (their total and each one) and of the bench of one side. `bench.played` = a non-starter has been on court or acted: until then the KISPADOK card is not shown. */
export function sidePoints(game, side) {
  const all = game ? game.players.filter(p => p.side === side) : [];
  const starters = all.filter(p => p.starter), bench = all.filter(p => !p.starter);
  const acted = p => (p.seconds ?? 0) > 0 || Object.values(p.stat || {}).some(v => Number(v) > 0);
  return { starters: starters.reduce((a, p) => a + ptsOf(p), 0), bench: bench.reduce((a, p) => a + ptsOf(p), 0), benchPlayed: bench.some(acted), of: p => ptsOf(p) };
}
