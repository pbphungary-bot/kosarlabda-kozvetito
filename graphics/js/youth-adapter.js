// Youth competitions as "leagues" of the graphics studio (owner 2026-12-30: the youth entry is the SAME studio with youth teams).
// Pure, no DOM: turns one collected data/youth_<code>.json into the files the studio's Store reads (fixtures, standings, referees) and the club table.
// Nothing is invented: a team without a logo / a game without a score stays so. Team id (the site's) is the key, the name is only a label.
import { normalizeTeamName } from './clubs.js';
import { seasonRecord, qualifiedFrom, finalGames, shortPhase } from './youth-data.js';

const pad = n => String(n).padStart(2, '0');
const huDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${y}. ${m}. ${d}.`; };

/** studio club id of a site team id */
export const clubKey = id => `y${id}`;
export const teamOfClub = key => String(key).replace(/^y/, '');

/** Short label of a team: the name without a "/A" suffix when the club has only that one team in the competition. */
function shortName(name) { return String(name || '').replace(/\s+/g, ' ').trim(); }

/** The club table of a competition: every team the collector knows, id = `y<team id>`; `match` is the exact normalised name (no fuzzy matching across teams). */
export function clubTable(doc, comp) {
  const table = {}, used = new Map();
  for (const [id, t] of Object.entries(doc.teams || {})) {
    const name = shortName(t.name) || id, n = normalizeTeamName(name);
    if (used.has(n)) { // two teams with the same label: the site id keeps them apart
      const other = used.get(n);
      table[clubKey(other)].official = `${table[clubKey(other)].official} (${other})`; table[clubKey(other)].match = [new RegExp(`^${normalizeTeamName(table[clubKey(other)].official)}$`)];
      continue;
    }
    used.set(n, id);
    table[clubKey(id)] = { official: name, short: name, brand: comp.color, match: [new RegExp(`^${n}$`)] };
  }
  return table;
}

/** All games of the competition, once per game id, with the round line of the final's games named by their place in the bracket. */
export function allGames(doc, comp) {
  const names = new Map(finalGames(doc, comp).map(g => [g.game || `${g.home}|${g.away}|${g.date}`, g]));
  const seen = new Set(), out = [];
  for (const p of doc.phases || []) for (const g of p.games || []) {
    const key = g.game || `${p.name}|${g.date}|${g.home}|${g.away}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fin = names.get(key);
    out.push({ ...g, key, phaseName: p.name, round: fin?.name || (p.final ? null : shortPhase(p.name)), venue: g.venue || (p.final ? p.venue?.name : null) || null, isFinal: !!p.final });
  }
  return out;
}

const seasonLabel = doc => (/^x\d{4}$/.test(doc.season || '') ? `20${doc.season.slice(1, 3)}/${doc.season.slice(3, 5)}` : '');

/** `men.json` / `women.json` shape. Every game goes into `matches` (the whole season, all phases); the round is the phase name, the final's games carry the bracket name. */
export function fixturesFile(doc, comp) {
  const nm = id => shortName(doc.teams?.[id]?.name);
  const matches = allGames(doc, comp).filter(g => nm(g.home) && nm(g.away)).map(g => {
    const played = Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore);
    return { round: g.round || '', home: nm(g.home), away: nm(g.away), result: played ? `${g.homeScore}–${g.awayScore}` : 'Előzetes', date: huDate(g.date), time: g.time || '', status: played ? 'finished' : 'scheduled', url: `youth:${comp.code}:${g.key}`, youth: { t1: comp.name.toUpperCase(), t2: `${comp.label} ${seasonLabel(doc)}` }, venue: g.venue || null };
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

/** `referees_*.json` shape: only the venue of the final's games (referees are not collected yet – open item), keyed like the fixtures' url. */
export function refereesFile(doc, comp) {
  const matches = {};
  for (const g of allGames(doc, comp)) if (g.venue) matches[`youth:${comp.code}:${g.key}`] = { home: shortName(doc.teams?.[g.home]?.name), away: shortName(doc.teams?.[g.away]?.name), venue: g.venue, referees: [], controller: null };
  return { league: comp.label, season: doc.season, updated_at: doc.updated_at || null, matches };
}

/** Logo URL candidates of a team (relative to graphics/): the owner's file by id, the hand list, the club mapping, then the site's GIF (only works when the browser may read it). */
export function logoCandidates(id, doc, logos = {}) {
  const rep = p => (p ? p.replace(/^graphics\//, '') : null);
  return [`logos/youth/${id}.png`, rep(logos.files?.[id]), rep(logos.mapped?.[id]), doc.teams?.[id]?.logo].filter(Boolean);
}

/** Everything the studio needs for one competition. */
export function buildYouth(doc, comp) {
  return { clubs: clubTable(doc, comp), files: { fixtures: fixturesFile(doc, comp), standings: standingsFile(doc), referees: refereesFile(doc, comp) } };
}
