// Youth Final Eight: the All Star five and the MVP (owner rules 2026-12-29, docs/youth.md section 13). Pure functions, no DOM: used by the live OBS page, the studio graphics and the tests.
// Points of a player = the sum of the player's VAL per game x the weight of the game (ordinary 1.0, semi-final and 3rd-place game 1.25, the final 1.5), over every game of the final tournament,
// a game that is still running counts with its VAL so far (real time). All Star five = the 5 best by those points, but the teams that finish 1st / 2nd / 3rd must each have at least one player in it:
// the best player of a missing medal team replaces the LOWEST-ranked of the five (repeat). MVP = the best VAL in the final game alone, from either team; none before the final has started.
//
// A game record (what is stored in data/youth_allstar_<code>.json and what the live page builds from the feed):
//   { game, round, date, finished, home: {id, name}, away: {id, name}, score: [home, away], players: [{ c: code, n: name, no: number, s: 'h'|'a', v: VAL, p: points, m: seconds }] } (only players who played)

export const WEIGHT = { normal: 1, semi: 1.25, third: 1.25, final: 1.5 };
const norm = s => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('hu');

/** The kind of a round name of the final tournament ("Döntő", "A 3. helyért", "Elődöntő", "Negyeddöntő", "Az 5. helyért" …). */
export function roundKind(round) {
  const r = norm(round);
  if (r === 'döntő') return 'final';
  if (/^a 3\. helyért$/.test(r)) return 'third';
  if (r === 'elődöntő') return 'semi';
  if (r === 'negyeddöntő') return 'quarter';
  return 'normal';
}
export const roundWeight = round => WEIGHT[roundKind(round)] ?? WEIGHT.normal;

const started = g => !!g && (g.finished || (g.players || []).length > 0);
/** Winner side of a game: 'home' | 'away' | null (a running game: the one that leads now; a tie / not started: null). */
export function leader(g) {
  if (!started(g) || !g.score) return null;
  const [h, a] = g.score;
  return h > a ? 'home' : a > h ? 'away' : null;
}
const teamOf = (g, side) => (side ? g[side] : null);

/** Every player with the weighted points over the games given (running games included), best first. */
export function tally(games) {
  const by = new Map();
  for (const g of games || []) {
    if (!started(g)) continue;
    const w = roundWeight(g.round);
    for (const p of g.players || []) {
      const t = p.s === 'h' ? g.home : g.away, key = `${t.id}:${p.c}`;
      const row = by.get(key) || { key, code: p.c, name: p.n, number: p.no, teamId: t.id, teamName: t.name, points: 0, val: 0, games: 0, pts: 0, live: false, last: null };
      row.points += (p.v || 0) * w; row.val += p.v || 0; row.pts += p.p || 0; row.games += 1; row.live = row.live || !g.finished; row.name = p.n || row.name; row.number = p.no || row.number; row.last = g.game;
      by.set(key, row);
    }
  }
  return [...by.values()].sort((a, b) => b.points - a.points || b.val - a.val || b.pts - a.pts || a.name.localeCompare(b.name, 'hu'));
}

/** What the bracket says about the medals so far. `locked` = teams that are certain of a medal (winners of semi-finals already played, finalists, the 3rd place winner); `projected` = gold / silver / bronze
 *  as far as the final / 3rd place game (even a running one: the team that leads now) tells; `contenders` = winners of the quarter-finals played. */
export function bracket(games) {
  const of = k => (games || []).filter(g => roundKind(g.round) === k);
  const semis = of('semi'), [fin] = of('final'), [third] = of('third');
  const locked = new Set(), projected = { gold: null, silver: null, bronze: null }, contenders = new Set();
  for (const g of of('quarter')) if (g.finished) { const w = teamOf(g, leader(g)); if (w) contenders.add(w.id); }
  for (const g of semis) if (g.finished) { const w = teamOf(g, leader(g)); if (w) locked.add(w.id); }
  if (fin && started(fin)) {
    const w = leader(fin);
    if (w) { projected.gold = teamOf(fin, w).id; projected.silver = teamOf(fin, w === 'home' ? 'away' : 'home').id; }
    if (fin.finished) { locked.add(projected.gold); locked.add(projected.silver); }
    else for (const side of ['home', 'away']) locked.add(fin[side].id);
  }
  if (third && started(third)) {
    const w = leader(third);
    if (w) projected.bronze = teamOf(third, w).id;
    if (third.finished && projected.bronze) locked.add(projected.bronze);
  }
  const required = new Set([...locked, ...Object.values(projected).filter(Boolean)]);
  return { locked, projected, contenders, required, finalStarted: started(fin), finalDone: !!fin?.finished, thirdDone: !!third?.finished };
}

/** The All Star five: top 5 by points, then the medal-team condition. Rows come back best first, each { player, forced, medal }: `forced` = brought in by the condition, `medal` = the (best) pick of a medal team
 *  (the "fixed places"), the rest are the free places. */
export function allStar(players, required = new Set(), size = 5) {
  const ranked = players.slice(), five = ranked.slice(0, size), forced = new Set();
  const has = id => five.some(p => p.teamId === id);
  for (const id of required) {
    if (has(id)) continue;
    const best = ranked.find(p => p.teamId === id && !five.includes(p));
    if (!best) continue;
    // replace the lowest-ranked of the five whose removal does not take away another required team's only player
    let idx = -1;
    for (let i = five.length - 1; i >= 0; i--) { const t = five[i].teamId; if (!required.has(t) || five.filter(p => p.teamId === t).length > 1) { idx = i; break; } }
    if (idx < 0) continue;
    five.splice(idx, 1, best); forced.add(best.key);
  }
  five.sort((a, b) => b.points - a.points || b.val - a.val || a.name.localeCompare(b.name, 'hu'));
  const medalPick = new Map();
  for (const p of five) if (required.has(p.teamId) && !medalPick.has(p.teamId)) medalPick.set(p.teamId, p.key);
  return five.map(player => ({ player, forced: forced.has(player.key), medal: medalPick.get(player.teamId) === player.key }));
}

/** MVP = the best VAL of the final game alone (either team). null until the final has started; `final` says whether it is over. */
export function mvp(games) {
  const fin = (games || []).find(g => roundKind(g.round) === 'final');
  if (!started(fin) || !fin.players?.length) return null;
  const best = fin.players.slice().sort((a, b) => (b.v || 0) - (a.v || 0) || (b.p || 0) - (a.p || 0) || String(a.n).localeCompare(String(b.n), 'hu'))[0], t = best.s === 'h' ? fin.home : fin.away;
  return { player: { code: best.c, name: best.n, number: best.no, teamId: t.id, teamName: t.name }, val: best.v || 0, pts: best.p || 0, game: fin, final: !!fin.finished, score: fin.score };
}

/** Everything one graphic needs from the games of a final tournament. */
export function summary(games, { total } = {}) {
  const players = tally(games), br = bracket(games), five = allStar(players, br.required);
  const played = (games || []).filter(started), done = played.filter(g => g.finished).length;
  return { players, bracket: br, five, mvp: mvp(games), games: { total: total ?? (games || []).length, started: played.length, finished: done }, live: played.some(g => !g.finished) };
}
/** One honest line about how final the picture is: the finished tournament, or "standing so far" with the number of games behind it. */
export function statusLine(sum) {
  const g = sum.games;
  if (!g.started) return 'MÉG NEM KEZDŐDÖTT EL A DÖNTŐ';
  if (g.total && g.finished === g.total) return 'VÉGLEGES ÁLLÁS';
  return `ÁLLÁS EDDIG – ${g.finished}/${g.total} MECCS${sum.live ? ' + ÉLŐ MECCS' : ''}`;
}
/** The tag of an All Star row: a medal team's fixed place or a free place (only once a medal team is known); before that nothing. */
export function rowTag(sum, row) {
  if (!sum.bracket.required.size) return sum.bracket.contenders.has(row.player.teamId) ? 'ÉRMESÉLYES' : '';
  return row.medal ? 'ÉRMES CSAPAT' : 'SZABAD HELY';
}

/** The feed writes ő / ű as "?" (handled by live.js applyOfficialNames) and sometimes as the wrong letters õ / û: those two are put right here. */
export const fixHu = s => String(s ?? '').replace(/õ/g, 'ő').replace(/Õ/g, 'Ő').replace(/û/g, 'ű').replace(/Û/g, 'Ű');

/** A game record from a parsed live feed (live.js parseGame): only players who played, VAL = the netcasting VAL (`eff`). `round` comes from the bracket list of the competition; `ids` ({home, away}) and
 *  `names` ({team id: clean name}) replace what the feed lacks (older feeds carry no team ids; the feed spells the team names with "?"). */
export function recordFromGame(pg, round = null, ids = {}, names = {}) {
  const played = p => (p.seconds ?? 0) > 0 || Object.values(p.stat || {}).some(v => v > 0);
  const team = side => { const id = String(ids[side] ?? pg.teams[side].hunbasketId ?? ''); return { id, name: fixHu(names[id] || pg.teams[side].name) }; };
  return {
    game: pg.id, round, date: pg.date || null, finished: !!pg.finished,
    home: team('home'), away: team('away'),
    score: [pg.score.home, pg.score.away],
    players: pg.players.filter(p => p.inRoster !== false && played(p)).map(p => ({ c: p.code, n: fixHu(p.name), no: p.number, s: p.side === 'home' ? 'h' : 'a', v: p.eff, p: p.stat.pts, m: p.seconds ?? 0 })),
  };
}

/** Every team id that appears in the stored games (their crests are loaded by the studio). */
export const teamIds = doc => [...new Set(Object.values(doc?.seasons || {}).flatMap(s => s.games.flatMap(g => [g.home.id, g.away.id])).filter(Boolean))];
