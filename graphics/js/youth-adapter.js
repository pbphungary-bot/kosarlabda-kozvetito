// Youth competitions as "leagues" of the graphics studio (owner 2026-12-30: the youth entry is the SAME studio with youth teams).
// Pure, no DOM: turns one collected data/youth_<code>.json into the files the studio's Store reads (fixtures, standings, referees) and the club table.
// Nothing is invented: a team without a logo / a game without a score stays so. Team id (the site's) is the key, the name is only a label.
import { normalizeTeamName } from './clubs.js';
import { seasonRecord, qualifiedFrom, finalGames, shortPhase } from './youth-data.js';
import { finalists } from './youth-final.js';

const pad = n => String(n).padStart(2, '0');
const huDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${y}. ${m}. ${d}.`; };

/** studio club id of a site team id */
export const clubKey = id => `y${id}`;
export const teamOfClub = key => String(key).replace(/^y/, '');

/** Short label of a team: the name without a "/A" suffix when the club has only that one team in the competition. */
function shortName(name) { return String(name || '').replace(/\s+/g, ' ').trim(); }

/** The teams that are qualified for sure (owner 2026-12-30: only these get pickers, statistics and squads): the fixed spots of the fixed-or-open view, or the Döntő page's eight. */
export function qualifiedIds(doc) {
  try { return finalists(doc).fixedTeams || []; } catch { return []; }
}

/** The club table of a competition: every team the collector knows, id = `y<team id>`; `match` is the exact normalised name (no fuzzy matching across teams). */
export function clubTable(doc, comp) {
  const table = {}, used = new Map(), fin = new Set(qualifiedIds(doc));
  for (const [id, t] of Object.entries(doc.teams || {})) {
    const name = shortName(t.name) || id, n = normalizeTeamName(name);
    if (used.has(n)) { // two teams with the same label: the site id keeps them apart
      const other = used.get(n);
      table[clubKey(other)].official = `${table[clubKey(other)].official} (${other})`; table[clubKey(other)].match = [new RegExp(`^${normalizeTeamName(table[clubKey(other)].official)}$`)];
      continue;
    }
    used.set(n, id);
    table[clubKey(id)] = { official: name, short: name, brand: comp.color, match: [new RegExp(`^${n}$`)], finalist: fin.has(id) };
  }
  return table;
}

/** All games of the competition, once per game id, with the round line of the final's games named by their place in the bracket. */
export function allGames(doc, comp) {
  const names = new Map(finalGames(doc, comp).map(g => [g.game || `${g.home}|${g.away}|${g.date}`, g]));
  const seen = new Set(), out = [];
  (doc.phases || []).forEach((p, phaseIdx) => { for (const g of p.games || []) {
    const key = g.game || `${p.name}|${g.date}|${g.home}|${g.away}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fin = names.get(key);
    out.push({ ...g, key, phaseName: p.name, phaseIdx, round: fin?.name || (p.final ? null : shortPhase(p.name)), venue: g.venue || (p.final ? p.venue?.name : null) || null, isFinal: !!p.final }); } });
  return out;
}

const seasonLabel = doc => (/^x\d{4}$/.test(doc.season || '') ? `20${doc.season.slice(1, 3)}/${doc.season.slice(3, 5)}` : '');

/** `men.json` / `women.json` shape. Every game goes into `matches` (the whole season, all phases); the round is the phase name, the final's games carry the bracket name. */
export function fixturesFile(doc, comp) {
  const nm = id => shortName(doc.teams?.[id]?.name);
  const matches = allGames(doc, comp).filter(g => nm(g.home) && nm(g.away)).map(g => {
    const played = Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore);
    return { round: g.round || '', home: nm(g.home), away: nm(g.away), result: played ? `${g.homeScore}–${g.awayScore}` : 'Előzetes', date: huDate(g.date), time: g.time || '', status: played ? 'finished' : 'scheduled', url: `youth:${comp.code}:${g.key}`, youth: { t1: comp.name.toUpperCase(), t2: `${comp.label} ${seasonLabel(doc)}`, ph: g.isFinal ? 'Döntő' : shortPhase(g.phaseName), pi: g.isFinal ? 9999 : g.phaseIdx }, venue: g.venue || null };
  });
  return { competition: comp.label, source: `https://mkosz.hu/utanpotlas/${doc.season}/${comp.code}/`, matches, extra: [], updated_at: doc.updated_at || null };
}

/** `standings_*.json` shape: rank = the place in the group the team qualified from (the last group before the final), wins / losses = the WHOLE season (owner 2026-12-29). */
export function standingsFile(doc) {
  const rows = [];
  for (const id of Object.keys(doc.teams || {})) {
    const r = seasonRecord(doc, id), q = qualifiedFrom(doc, id);
    if (!r.played) continue;
    rows.push({ rank: q?.rank ?? null, name: shortName(doc.teams[id].name), played: r.played, points: r.wins * 2 + r.losses, wins: r.wins, losses: r.losses, scored: r.scored, conceded: r.conceded, group: q ? shortPhase(q.phase) : null });
  }
  return { competition: doc.label, source: 'mkosz.hu', updated_at: doc.updated_at || null, checked_at: doc.checked || null, standings: rows };
}

/** `referees_*.json` shape: venue and the three referees of the final's games (the Döntő page lists them; no controller on the youth pages), keyed like the fixtures' url. */
export function refereesFile(doc, comp) {
  const matches = {};
  for (const g of allGames(doc, comp)) if (g.venue || g.referees?.length) matches[`youth:${comp.code}:${g.key}`] = { home: shortName(doc.teams?.[g.home]?.name), away: shortName(doc.teams?.[g.away]?.name), venue: g.venue, referees: g.referees || [], controller: null };
  return { league: comp.label, season: doc.season, updated_at: doc.updated_at || null, matches };
}

// ─────────────── statistics, squads (data/youth_stats_<code>.json, scripts/update_youth_stats.py) ───────────────
const f1 = x => (x == null || !Number.isFinite(x) ? '' : String(Math.round(x * 10) / 10));
const pct = (s, k) => (k > 0 ? Math.round((s / k) * 1000) / 10 : null);
const SUM_COLS = ['m', 'k', 'p', 'c_s', 'c_k', 'mid_s', 'mid_k', 'far_s', 'far_k', 'ft_s', 'ft_k', 'reb_d', 'reb_o', 'reb', 'stl', 'tov', 'pf', 'fd', 'ast', 'blk', 'blka', 'val', 'min'];
const sumRows = rows => { const o = {}; for (const c of SUM_COLS) o[c] = rows.reduce((a, r) => a + (Number.isFinite(r[c]) ? r[c] : 0), 0); return o; };

/** Games of a team (with a score) in the phases the statistics cover; falls back to the most games any player played. */
function statGames(doc, id, entry) {
  const names = new Set((entry.phases || []).map(p => p.name));
  const g = new Set();
  for (const p of doc.phases || []) if (names.has(p.name)) for (const x of p.games || []) if ((x.home === id || x.away === id) && Number.isFinite(x.homeScore)) g.add(x.game || `${p.name}|${x.date}|${x.home}|${x.away}`);
  return g.size || Math.max(0, ...(entry.phases || []).flatMap(p => (p.players || []).map(r => r.m || 0)));
}

/** Team season totals (the sum over the phases) → per game; percentages from the summed makes / attempts, never averaged (docs/youth.md section 2). */
export function teamSeason(doc, id, entry) {
  const t = sumRows((entry.phases || []).map(p => p.team || {})), games = statGames(doc, id, entry);
  if (!games) return null;
  const opp = (() => { let o = 0, n = 0; for (const p of doc.phases || []) if ((entry.phases || []).some(q => q.name === p.name)) for (const x of p.games || []) if (Number.isFinite(x.homeScore) && (x.home === id || x.away === id)) { o += x.home === id ? x.awayScore : x.homeScore; n++; } return n ? o / n : null; })();
  const pg = v => Math.round((v / games) * 10) / 10;
  return { games, ppg: pg(t.p), opp_ppg: opp == null ? null : Math.round(opp * 10) / 10, fg2_pct: pct(t.c_s + t.mid_s, t.c_k + t.mid_k), fg3_pct: pct(t.far_s, t.far_k), ft_pct: pct(t.ft_s, t.ft_k),
    reb: pg(t.reb), ast: pg(t.ast), stl: pg(t.stl), tov: pg(t.tov), val: pg(t.val), totals: t };
}

const PLAYER_COLUMNS = ['#', 'Játékos', 'M.', 'K.', 'P.', 'Idő', '2P S', '2P K', '2P %', 'Középtáv S', 'Középtáv K', 'Középtáv %', '3P S', '3P K', '3P %', 'BT S', 'BT K', 'BT %', 'VLP', 'TLP', 'ÖLP', 'SZL', 'EL', 'Fault', 'Kih. fault', 'GP', 'Blokk', 'Kapott blokk', 'VAL'];
/** One row per player: the totals of every phase summed, then per game (M. = games played, K. = starts, percentages from the summed makes / attempts). */
export function playerRows(entry) {
  const by = new Map(), num = new Map((entry.squad || []).map(p => [p.id, p.number]));
  for (const ph of entry.phases || []) for (const r of ph.players || []) { const k = r.id || r.name; (by.get(k) || by.set(k, { id: r.id, name: r.name, rows: [] }).get(k)).rows.push(r); }
  const out = [];
  for (const { id, name, rows } of by.values()) {
    const t = sumRows(rows), g = t.m;
    if (!g) continue;
    const a = v => f1(v / g);
    out.push([num.get(id) ?? '', name, String(g), String(t.k), a(t.p), a(t.min), a(t.c_s), a(t.c_k), f1(pct(t.c_s, t.c_k)), a(t.mid_s), a(t.mid_k), f1(pct(t.mid_s, t.mid_k)), a(t.far_s), a(t.far_k), f1(pct(t.far_s, t.far_k)),
      a(t.ft_s), a(t.ft_k), f1(pct(t.ft_s, t.ft_k)), a(t.reb_d), a(t.reb_o), a(t.reb), a(t.stl), a(t.tov), a(t.pf), a(t.fd), a(t.ast), a(t.blk), a(t.blka), a(t.val)]);
  }
  return out.sort((x, y) => Number(y[4]) - Number(x[4]));
}

/** The site fills an unset jersey number with 0 for the whole team: the same number on every player = no numbers entered, shown as missing (never an invented 0). */
const unsetNumbers = squad => squad.length > 1 && new Set(squad.map(p => p.number)).size === 1;

/** `team_stats_*`, `player_stats_*`, `team_pages_*` shapes for the studio from the stats file; teams without statistics are simply absent (flagged by the studio). */
export function statsFiles(doc, stats, comp) {
  const teamStats = [], players = [], pages = [];
  for (const [id, entry] of Object.entries(stats?.teams || {})) {
    const name = shortName(doc.teams?.[id]?.name || entry.name);
    const season = teamSeason(doc, id, entry);
    if (season) teamStats.push({ name, periods: { season } });
    const rows = playerRows(entry);
    if (rows.length) players.push({ club_id: id, name, source_url: `https://mkosz.hu/csapat-statisztika/${doc.season}/${comp.code}/${id}`, columns: PLAYER_COLUMNS, players: rows });
    if (entry.squad?.length || entry.staff?.length) pages.push({ club_id: id, name, stats_url: null, team_url: `https://mkosz.hu/csapat/${doc.season}/${comp.code}/${id}/x`, columns: PLAYER_COLUMNS, stats: [], hall: entry.hall || null,
      roster: (entry.squad || []).map(p => ({ number: unsetNumbers(entry.squad) ? null : p.number, name: p.name, url: p.id ? `https://mkosz.hu/jatekos/${doc.season}/${comp.code}/${p.id}` : null, nationality: null, flag: null, birth_year: p.birth_year, position: p.position, height: p.height, weight: p.weight })),
      coaches: entry.staff || [], zones: [], team_records: [], player_records: [] });
  }
  const upd = stats?.updated_at || null;
  return {
    teamStats: { league: comp.label, source: 'hunbasket', source_url: 'https://mkosz.hu/', updated_at: upd, teams: teamStats, categories: { season: 'Összes mérkőzés' }, metrics: [] },
    players: { league: comp.label, source: 'mkosz.hu', season: doc.season, stat_type: 'average', updated_at: upd, teams: players },
    teamPages: { league: comp.label, updated_at: upd, teams: pages },
  };
}

/** Logo URL candidates of a team (relative to graphics/): the owner's file by id, the hand list, the club mapping, then the site's GIF (only works when the browser may read it). */
export function logoCandidates(id, doc, logos = {}) {
  const rep = p => (p ? p.replace(/^graphics\//, '') : null);
  return [`logos/youth/${id}.png`, rep(logos.files?.[id]), rep(logos.mapped?.[id]), doc.teams?.[id]?.logo].filter(Boolean);
}

/** Everything the studio needs for one competition. */
export function buildYouth(doc, comp, stats = null) {
  const sf = stats ? statsFiles(doc, stats, comp) : null;
  return { clubs: clubTable(doc, comp), files: { fixtures: fixturesFile(doc, comp), standings: standingsFile(doc), referees: refereesFile(doc, comp), ...(sf ? { teamStats: sf.teamStats, players: sf.players, teamPages: sf.teamPages } : {}) } };
}
