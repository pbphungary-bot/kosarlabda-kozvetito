// Loads the NB I/A Közvetítőhub data files (../data/*.json) – the same files the
// dashboard reads – and indexes them per league by club id. Nothing is invented:
// a value that is not in the data stays null and is reported as missing.
import { clubId, club, CLUBS, clubIdStrict, historyClubId } from './clubs.js';

/** Competition of a Hunbasket match url: 'playoff' (…/whun_ply/…), 'playout' (…/hun_plo/…, women …/whun_plya/…, the relegation round), 'cup' (…/whun_cup/…), otherwise 'rs' (regular season). */
const PHASE_LABEL = { playoff: 'Playoff', playout: 'Play-out', cup: 'Magyar Kupa' };
const compOfUrl = url => { const m = String(url || '').match(/\/(?:w?hun)(_plya|_ply|_plo|_cup)\//); return m ? (m[1] === '_ply' ? 'playoff' : m[1] === '_plo' || m[1] === '_plya' ? 'playout' : 'cup') : 'rs'; };

export const LEAGUES = {
  men: { label: 'Férfi NB I/A', short: 'Férfi' },
  women: { label: 'Női NB I/A', short: 'Női' },
};

export const SOURCES = {
  fixtures: { men: 'men.json', women: 'women.json', label: 'Menetrend és eredmények (Hunbasket)' },
  standings: { men: 'standings_men.json', women: 'standings_women.json', label: 'Tabella (Hunbasket)' },
  referees: { men: 'referees_men.json', women: 'referees_women.json', label: 'Játékvezetők, ellenőr, helyszín (Hunbasket)' },
  cups: { men: 'cups_men.json', women: 'cups_women.json', label: 'Európai / kupameccsek (FIBA)', optional: true },
  kupa: { men: 'magyar_kupa_men.json', women: 'magyar_kupa_women.json', label: 'Magyar Kupa párosítások (kézzel vezetett)', optional: true },
  kupaw: { men: 'magyar_kupa_winners_men.json', women: 'magyar_kupa_winners_women.json', label: 'Magyar Kupa – korábbi győztesek (kézzel vezetett)', optional: true },
  kupaq: { men: 'kupa_qualification_men.json', women: 'kupa_qualification_women.json', label: 'Magyar Kupa kisokos – feltételek (kézzel vezetett)', optional: true },
  playerPages: { men: 'player_pages_men.json', women: 'player_pages_women.json', label: 'Játékosoldalak (Hunbasket)', optional: true, lazy: true },
  previews: { men: 'previews.json', women: 'previews.json', label: 'Előzetes-nyilatkozatok (BB1)', optional: true, lazy: true },
  h2h: { men: 'h2h_hunbasket.json', women: 'h2h_hunbasket.json', label: 'Egymás elleni meccsek (Hunbasket, 2020/21–)', optional: true, lazy: true },
  teamPages: { men: 'team_pages_men.json', women: 'team_pages_women.json', label: 'Keretek (Hunbasket)', optional: true },
  teamStats: { men: 'team_stats_men.json', women: 'team_stats_women.json', label: 'Csapatstatisztika' },
  players: { men: 'player_stats_men.json', women: 'player_stats_women.json', label: 'Játékosstatisztika (Hunbasket)' },
};

export const STALE_HOURS = 48;

/** "2027.01.15-17." for a window inside one month, "2027.01.30-02.01." across two months, "2027.03.27-28." (the Hungarian Cup rounds whose exact day is not known yet). */
export function windowText(from, to) {
  if (!from) return null;
  const a = from.split('-'), b = (to || from).split('-');
  if (!to || to === from) return `${a[0]}.${a[1]}.${a[2]}.`;
  return a[0] === b[0] && a[1] === b[1] ? `${a[0]}.${a[1]}.${a[2]}-${b[2]}.` : `${a[0]}.${a[1]}.${a[2]}-${a[0] === b[0] ? '' : b[0] + '.'}${b[1]}.${b[2]}.`;
}

/** Stable identity of a game (used to remember which games the operator picked). */
export const gameKey = m => m.url || `${m.date}|${m.home}|${m.away}`;

/** "2026. 09. 25." → "2026-09-25" */
export function parseHuDate(s) {
  const m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}

export function parseScore(result) {
  const m = String(result || '').match(/^\s*(\d{1,3})\s*[-–—:]\s*(\d{1,3})\s*$/);
  return m ? { home: +m[1], away: +m[2] } : null;
}

function num(v) {
  if (v === null || v === undefined || v === '' || v === '-' || v === '—') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const EXCEL_PARTS = ['Team', 'Players', 'Cups']; // team statistics / player statistics / cup games of an Excel import

export class Store {
  constructor(raw, now = new Date()) {
    this.now = now;
    this.errors = raw.errors || [];
    this.unresolved = [];
    this.excel = { men: null, women: null }; // imported Excel/CSV data, see importer.js
    this.leagues = {};
    for (const lg of Object.keys(LEAGUES)) this.leagues[lg] = this.#index(lg, raw[lg] || {});
  }

  #resolve(lg, name, where) {
    const id = clubId(lg, name);
    if (!id) this.unresolved.push({ league: lg, name, where });
    return id;
  }

  #index(lg, r) {
    const L = { updated: {}, fixtures: [], extra: [], standings: {}, teamStats: {}, players: {}, referees: {}, cups: [], checked: {}, teamPages: {}, playerPages: {}, h2h: [], statSource: null };
    if (r.fixtures) {
      L.updated.fixtures = r.fixtures.updated_at || null;
      const today = this.now.toISOString().slice(0, 10);
      L.fixtures = (r.fixtures.matches || []).map((m, i) => {
        const date = parseHuDate(m.date);
        const score = m.status === 'finished' ? parseScore(m.result) : null;
        return {
          idx: i, round: m.round, roundNo: parseInt(m.round, 10) || null,
          home: m.home, away: m.away,
          homeId: this.#resolve(lg, m.home, 'fixtures'), awayId: this.#resolve(lg, m.away, 'fixtures'),
          date, time: m.time || null, status: m.status, score, url: m.url, youth: m.youth || undefined, venue: m.venue || undefined, // youth: titles of the competition (graphics/js/youth-adapter.js)
         
          // past date but no final result in the data: never shown as a result
          resultMissing: m.status !== 'finished' && !!date && date < today,
          finishedWithoutScore: m.status === 'finished' && !score,
        };
      }).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '') || a.idx - b.idx);
      // the other phases of the season (owner 2026-12-20): playoff, play-out, Hunbasket's Magyar Kupa page – the same shape as a fixture, `phase` + `competition` say which; empty until the phase starts.
      // Kept out of `fixtures` (= the regular season: mini tables, cup rules, projection count only that) and added by allFixtures().
      L.extra = (r.fixtures.extra || []).map((m, i) => {
        const date = parseHuDate(m.date), score = m.status === 'finished' ? parseScore(m.result) : null;
        return {
          idx: 100000 + i, round: m.round, roundNo: null, phase: m.phase, competition: PHASE_LABEL[m.phase] || m.phase,
          home: m.home, away: m.away, homeId: this.#resolve(lg, m.home, 'fixtures'), awayId: this.#resolve(lg, m.away, 'fixtures'),
          date, time: m.time || null, status: m.status, score, url: m.url,
          resultMissing: m.status !== 'finished' && !!date && date < today, finishedWithoutScore: m.status === 'finished' && !score,
        };
      }).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '') || a.idx - b.idx);
    }
    if (r.referees) {
      L.updated.referees = r.referees.updated_at || null;
      L.referees = r.referees.matches || {};
    }
    if (r.playerPages) {
      L.updated.playerPages = r.playerPages.updated_at || null;
      L.playerPages = r.playerPages.players || {};
    }
    if (r.teamPages) {
      L.updated.teamPages = r.teamPages.updated_at || null;
      for (const t of r.teamPages.teams || []) { const id = this.#resolve(lg, t.name, 'teamPages'); if (id) L.teamPages[id] = t; }
    }
    if (r.cups) {
      L.updated.cups = r.cups.updated_at || null;
      L.cups = (r.cups.games || []).filter(g => g.date && (g.homeId || g.awayId));
    }
    if (r.kupaw) L.kupaw = r.kupaw; // hand-kept list of the former cup winners (Magyar Kupa – korábbi győztesek)
    if (r.kupaq) L.kupaq = r.kupaq; // hand-kept qualification conditions (kupaqual.js); no freshness entry
    if (r.kupa) { // the Hungarian Cup draw, a hand-kept file (owner 2026-12-18): one game per pairing, dated by the round's window until the exact day is entered
      L.kupa = r.kupa; // no freshness entry: a hand-kept file never goes stale
      for (const rd of r.kupa.rounds || []) for (const [i, t] of (rd.ties || []).entries()) {
        if (!t.homeId && !t.awayId) continue;
        L.cups.push({ key: `kupa:${rd.key}:${i}`, date: t.date || rd.from, dateText: t.date ? null : windowText(rd.from, rd.to), time: t.time || null, competition: `Magyar Kupa – ${rd.name}`, compKey: '', home: t.home, away: t.away, homeId: t.homeId || null, awayId: t.awayId || null, status: t.score ? 'finished' : 'scheduled', score: t.score || null, venue: t.venue || null, round: rd.name });
      }
    }
    if (r.standings) {
      L.updated.standings = r.standings.updated_at || null;
      L.checked.standings = r.standings.checked_at || null; // last time the collector looked (the data may simply not have changed)
      for (const s of r.standings.standings || []) {
        const id = this.#resolve(lg, s.name, 'standings');
        if (id) L.standings[id] = { ...s };
      }
    }
    if (r.teamStats) {
      L.updated.teamStats = r.teamStats.updated_at || null;
      L.statSource = r.teamStats.source || null;
      L.statSourceUrl = r.teamStats.source_url || null;
      for (const t of r.teamStats.teams || []) {
        const id = this.#resolve(lg, t.name, 'teamStats');
        if (id) L.teamStats[id] = { name: t.name, season: t.periods?.season || {} };
      }
    }
    if (r.players) {
      L.updated.players = r.players.updated_at || null;
      for (const t of r.players.teams || []) {
        const id = this.#resolve(lg, t.name, 'players');
        if (!id) continue;
        L.players[id] = {
          name: t.name, sourceUrl: t.source_url,
          players: (t.players || []).map(row => Object.fromEntries(t.columns.map((c, i) => [c, row[i]]))),
        };
      }
    }
    return L;
  }

  league(lg) { return this.leagues[lg]; }

  clubs(lg) {
    const L = this.leagues[lg];
    return Object.keys(CLUBS[lg]).map(id => club(lg, id))
      .map(c => ({ ...c, rank: L.standings[c.id]?.rank ?? null }))
      .sort((a, b) => a.official.localeCompare(b.official, 'hu'));
  }

  /** The regular season plus the playoff / play-out / Hunbasket cup games (owner 2026-12-20): everything a match can be picked from and every team list shows. */
  allFixtures(lg) {
    const L = this.leagues[lg];
    return L.extra?.length ? [...L.fixtures, ...L.extra].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '') || a.idx - b.idx) : L.fixtures;
  }

  /** Matches not yet played (status scheduled and date today or later). */
  upcoming(lg) {
    const today = this.now.toISOString().slice(0, 10);
    return this.allFixtures(lg).filter(m => m.status !== 'finished' && m.date && m.date >= today);
  }

  /** NB I/A games from the dashboard data plus uploaded cup / European games of the team, by date. */
  teamFixtures(lg, id) {
    const base = this.allFixtures(lg).filter(m => m.homeId === id || m.awayId === id);
    // a hand-kept / uploaded Magyar Kupa row that Hunbasket now lists itself (same day, same pair) is dropped: Hunbasket's own game wins
    const hb = new Set(base.filter(m => m.phase === 'cup').map(m => `${m.date}|${m.homeId}|${m.awayId}`));
    const cups = this.cupFixtures(lg, id).filter(c => !hb.has(`${c.date}|${c.homeId}|${c.awayId}`));
    if (!cups.length) return base;
    return [...base, ...cups].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
  }

  /** Uploaded cup / European games (sheet import), in the same shape as dashboard fixtures. */
  cupFixtures(lg, id) {
    const today = this.now.toISOString().slice(0, 10);
    const k = g => `${g.date}|${g.homeId || g.home}|${g.awayId || g.away}`;
    const all = {};
    for (const g of this.leagues[lg].cups) all[k(g)] = { ...g, auto: true }; // automatic (FIBA) …
    const x = this.#excelOn(lg, 'Cups');
    if (x?.cups) for (const [key, g] of Object.entries(x.cups)) all[key] = g; // … the operator's own entry wins
    // The same game can arrive twice under different keys: FIBA writes the opponent as "KKZ Crvena Zvezda" (no club id), a pasted / typed entry as "Crvena Zvezda" and/or a day off (late kick-off, time zone) – the key differs, so the Menetrend showed two lines (owner 2026-12-10: DVTK, Sopron). One club plays one game per day in Europe: an own entry replaces the automatic one of the same club, same side, within a day.
    const day = d => Date.parse(`${d}T12:00:00Z`) / 864e5;
    for (const [key, g] of Object.entries(all)) {
      if (g.auto || !g.date) continue;
      for (const [k2, a] of Object.entries(all)) {
        if (k2 === key || !a.auto || !a.date) continue;
        const sameSide = (g.homeId && g.homeId === a.homeId) || (g.awayId && g.awayId === a.awayId);
        if (sameSide && Math.abs(day(g.date) - day(a.date)) <= 1) delete all[k2];
      }
    }
    return Object.entries(all).filter(([, g]) => g.homeId === id || g.awayId === id).map(([cupKey, g]) => ({
      cupKey, idx: -1, round: null, roundNo: null, home: g.home, away: g.away, homeId: g.homeId, awayId: g.awayId,
      date: g.date, time: g.time, status: g.status, score: g.score, url: null, venue: g.venue || null,
      cup: true, auto: !!g.auto, competition: g.competition, compKey: g.compKey, dateText: g.dateText || null,
      resultMissing: g.status !== 'finished' && g.date < today, finishedWithoutScore: false,
    }));
  }

  /** Adds one game by hand (the "+ Kupa-/európai meccs" form). Stored with the other Excel data. */
  addCup(lg, g) {
    const x = this.excel[lg] || { team: {}, players: {}, cups: {}, enabled: true, meta: { files: [] } };
    x.cups = x.cups || {};
    x.cups[`${g.date}|${g.homeId || g.home}|${g.awayId || g.away}`] = g;
    Store.#reenable(x, ['Cups']); // adding a game switches the cup games on, the other parts keep their state
    x.meta = x.meta || { files: [] };
    const name = 'Kézzel hozzáadott meccsek';
    x.meta.files = [...(x.meta.files || []).filter(f => f.name !== name), { name, modified: new Date().toISOString(), importedAt: new Date().toISOString() }];
    this.excel[lg] = x;
  }

  removeCup(lg, cupKey) {
    const x = this.excel[lg];
    if (x?.cups) delete x.cups[cupKey];
  }

  /** All played games of the team with a score (NB I/A + uploaded cup/European games), oldest first. */
  playedGames(lg, id) {
    return this.teamFixtures(lg, id).filter(m => m.status === 'finished' && m.score);
  }

  /** All games still to play (today or later), soonest first. */
  upcomingGames(lg, id) {
    const today = this.now.toISOString().slice(0, 10);
    return this.teamFixtures(lg, id).filter(m => m.status !== 'finished' && m.date && m.date >= today);
  }

  /** Most recent finished games with a valid score, oldest first. */
  lastResults(lg, id, n) {
    const done = this.teamFixtures(lg, id).filter(m => m.status === 'finished' && m.score);
    return done.slice(-n);
  }

  /** The next n unplayed games of a club; `skip` = the game being covered (it is the graphic's subject, so it is not in the list, as in the Menetrend). */
  nextGames(lg, id, n, skip = null) {
    const today = this.now.toISOString().slice(0, 10), same = m => !!skip && (skip.url && m.url ? skip.url === m.url : m.date === skip.date && m.homeId === skip.homeId && m.awayId === skip.awayId);
    return this.teamFixtures(lg, id).filter(m => m.status !== 'finished' && m.date && m.date >= today && !same(m)).slice(0, n);
  }

  /** Played matches in the window that have no result in the data (stale feed). */
  missingResults(lg, id) {
    return this.teamFixtures(lg, id).filter(m => m.resultMissing);
  }

  /** Arena, referees and MKOSZ controller of a dashboard fixture (by match URL), or null. */
  matchStaff(lg, m) {
    return (m && m.url && this.leagues[lg].referees[m.url]) || null;
  }

  standing(lg, id) { return this.leagues[lg].standings[id] || null; }

  /** Attach an Excel import: { team: {id: {key: value}}, players: {id: [row]}, meta: {file, modified, importedAt}, enabled } */
  setExcel(lg, data) { this.excel[lg] = data; }

  /** Merge one imported file into the league's Excel data (team stats per field, players per team). */
  mergeExcel(lg, imp, file) {
    const x = this.excel[lg] || { team: {}, players: {}, cups: {}, enabled: true, meta: { files: [] } };
    for (const [id, v] of Object.entries(imp.team || {})) x.team[id] = { ...(x.team[id] || {}), ...v };
    Object.assign(x.players, imp.players || {});
    x.cups = x.cups || {};
    for (const g of imp.cups || []) x.cups[`${g.date}|${g.homeId || g.home}|${g.awayId || g.away}`] = g;
    x.meta = x.meta || { files: [] };
    x.meta.files = [...(x.meta.files || []).filter(f => f.name !== file.name), { name: file.name, modified: file.modified || null, importedAt: new Date().toISOString() }];
    Store.#reenable(x, [['Team', imp.team && Object.keys(imp.team).length], ['Players', imp.players && Object.keys(imp.players).length], ['Cups', (imp.cups || []).length]].filter(([, n]) => n).map(([p]) => p)); // the parts this file brings are switched on, the others keep their own switch
    this.excel[lg] = x;
  }

  /** The uploaded Excel data when it is switched on for this PART ('Team' statistics, 'Players', 'Cups'): the three parts have their own switches (owner 2026-11-25: team and player Excels are different files). A part without its own flag follows the old single `enabled` flag. */
  #excelOn(lg, part) {
    const x = this.excel[lg];
    return x && Store.excelPartOn(x, part) ? x : null;
  }
  static excelPartOn(x, part) { const f = x['enabled' + part]; return f !== undefined ? f : x.enabled !== false; }
  /** Writes every part's effective state into its own flag (so a later change of one part does not move the others). */
  static #materialise(x) { for (const p of EXCEL_PARTS) x['enabled' + p] = Store.excelPartOn(x, p); }
  /** An upload / a hand-added game switches the parts it touches on; the parts it does not touch keep their state (old data with only the single `enabled` flag is converted first). */
  static #reenable(x, parts) {
    if (x.enabled === false || EXCEL_PARTS.some(p => x['enabled' + p] !== undefined)) { Store.#materialise(x); for (const p of parts) x['enabled' + p] = true; }
    x.enabled = true;
  }
  /** Switches one part of a league's uploaded Excel data on / off. */
  setExcelPart(lg, part, on) {
    const x = this.excel[lg];
    if (!x) return;
    Store.#materialise(x);
    x['enabled' + part] = !!on;
  }

  stat(lg, id, key) {
    const x = this.#excelOn(lg, 'Team')?.team?.[id]?.[key];
    if (x !== undefined && x !== null) return num(x);
    return num(this.leagues[lg].teamStats[id]?.season?.[key]);
  }

  /** 'excel' when the value comes from the imported file, 'dashboard' otherwise. */
  statSource(lg, id, key) {
    const x = this.#excelOn(lg, 'Team')?.team?.[id]?.[key];
    return x !== undefined && x !== null ? 'excel' : 'dashboard';
  }

  /** Competition rank (1 = best) of a team within its league for one stat. */
  statRank(lg, id, key, lowerIsBetter = false) {
    const mine = this.stat(lg, id, key);
    if (mine === null) return null;
    const all = Object.keys(this.leagues[lg].teamStats).map(t => this.stat(lg, t, key)).filter(v => v !== null);
    return 1 + all.filter(v => (lowerIsBetter ? v < mine : v > mine)).length;
  }

  players(lg, id) {
    const x = this.#excelOn(lg, 'Players')?.players?.[id];
    const d = this.leagues[lg].players[id];
    if (x && x.length) {
      // the Excel wins, but a column it does not have (e.g. 2P % / 3P % / BT %) is completed from the Hunbasket row of the same player
      const tok = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
      const hb = (d?.players || []).map(p => ({ p, t: tok(p['Játékos']) }));
      const merged = x.map(row => {
        const w = tok(row['Játékos']);
        const m = w.length ? hb.find(h => w.every(t => h.t.includes(t)) || h.t.every(t => w.includes(t))) : null;
        if (!m) return row;
        const out = { ...row }, filled = [];
        for (const [k, v] of Object.entries(m.p)) if (!(k in out) || out[k] === '' || out[k] === null) { out[k] = v; filled.push(k); }
        return filled.length ? Object.defineProperty(out, 'filledFromHunbasket', { value: filled, enumerable: false }) : out;
      });
      return { name: club(lg, id)?.official, sourceUrl: null, source: 'excel', players: merged };
    }
    return d ? { ...d, source: 'dashboard' } : null;
  }

  /** Is the uploaded Excel switched on and does it hold team statistics (any team) / this team? */
  excelTeams(lg) { const x = this.#excelOn(lg, 'Team'); return x?.team ? Object.keys(x.team).filter(id => Object.keys(x.team[id] || {}).length) : []; }
  excelHasTeam(lg, id) { return this.excelTeams(lg).includes(id); }

  /** Loads the lazy sources (player pages) of a league into the store; fetchJson(file) as for loadDashboard. */
  async loadLazy(lg, key, fetchJson) {
    const def = SOURCES[key];
    if (!def || this.lazyLoaded?.[lg + key]) return;
    (this.lazyLoaded ||= {})[lg + key] = true;
    try {
      const j = await fetchJson(def[lg]);
      if (key === 'previews') { this.previews = { items: j.items || [], updated_at: j.updated_at || null }; } // one file for both leagues
      if (key === 'h2h') this.leagues[lg].h2h = (j.matches || []).filter(m => m.league === lg); // the file holds both leagues
      if (key === 'playerPages') { this.leagues[lg].playerPages = j.players || {}; this.leagues[lg].updated.playerPages = j.updated_at || null; }
    } catch (e) { this.errors.push({ league: lg, dataset: key, file: def[lg], error: String(e.message || e) }); }
  }

  /**
   * Pre-match coach statements (collected from the preview articles of BB1.hu, data/previews.json) of one club, newest first:
   * [{ speaker, club, text, title, url, published_at, source }]. The club of a statement is matched by its name; when a name is a short form
   * we do not know, the one statement left over in a two-team article belongs to the team that no other statement claimed.
   */
  previewStatements(lg, clubIdWanted) {
    const out = [];
    for (const it of this.previews?.items || []) {
      if ((it.league || lg) !== lg) continue;
      const tagIds = (it.teams || []).map(t => clubIdStrict(lg, String(t).split('|')[1] || '')).filter(Boolean);
      const ids = (it.statements || []).map(s => clubIdStrict(lg, s.club) || null);
      const claimed = new Set(ids.filter(Boolean)), free = tagIds.filter(i => !claimed.has(i));
      const unknown = ids.filter(i => !i).length;
      (it.statements || []).forEach((s, k) => {
        const id = ids[k] || (unknown === 1 && free.length === 1 ? free[0] : null);
        if (id === clubIdWanted) out.push({ speaker: s.speaker, club: s.club, text: s.text, title: it.title, url: it.url, published_at: it.published_at, source: it.source });
      });
    }
    return out.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  }

  /** Games between two clubs (newest first): the collected Hunbasket history plus the played games of the current schedule; no duplicates. */
  h2hGames(lg, idA, idB) {
    const out = new Map(), L = this.leagues[lg];
    const add = (date, homeId, awayId, h, a, season, url, comp) => {
      if (!date || !Number.isFinite(h) || !Number.isFinite(a)) return;
      if (!((homeId === idA && awayId === idB) || (homeId === idB && awayId === idA))) return;
      out.set(`${date}|${homeId}|${awayId}`, { date, homeId, awayId, home: h, away: a, season, url, comp: comp || compOfUrl(url) });
    };
    this.h2hIds ||= new Map();
    const idOf = name => { const k = lg + name; if (!this.h2hIds.has(k)) this.h2hIds.set(k, historyClubId(lg, name) || null); return this.h2hIds.get(k); };
    for (const m of L.h2h || []) {
      const sc = String(m.score || '').match(/(\d+)\s*[–-]\s*(\d+)/);
      if (sc) add(m.date, idOf(m.home), idOf(m.away), +sc[1], +sc[2], m.season, m.url, m.competition);
    }
    for (const g of L.fixtures || []) if (g.score && g.date) add(String(g.date).slice(0, 10), g.homeId, g.awayId, g.score.home, g.score.away, 'idei', null);
    return [...out.values()].sort((a, b) => b.date.localeCompare(a.date));
  }

  /** Season / game log / career of a player from the Hunbasket player page (null when not collected). */
  playerPage(lg, id) { return this.leagues[lg].playerPages[id] || null; }

  /** Roster, coaches, records … of a club from the Hunbasket team page (null when not collected). */
  teamPage(lg, id) { return this.leagues[lg].teamPages[id] || null; }

  excelInfo(lg) {
    const x = this.excel[lg];
    if (!x) return null;
    const m = x.meta || {};
    const files = m.files || (m.file ? [{ name: m.file, modified: m.modified }] : []);
    const times = files.map(f => f.modified).filter(Boolean).sort();
    return {
      enabled: EXCEL_PARTS.some(p => Store.excelPartOn(x, p)), enabledTeam: Store.excelPartOn(x, 'Team'), enabledPlayers: Store.excelPartOn(x, 'Players'), enabledCups: Store.excelPartOn(x, 'Cups'), files, file: files.map(f => f.name).join(', ') || '—', modified: times.at(-1) || null,
      teams: Object.keys(x.team || {}).length, playerTeams: Object.keys(x.players || {}).length, cups: Object.keys(x.cups || {}).length,
    };
  }

  /** Age in hours of each dataset, plus a stale flag. */
  freshness(lg) {
    const out = {};
    for (const [k, v] of Object.entries(this.leagues[lg].updated)) {
      const checked = this.leagues[lg].checked[k];
      const t = v ? Date.parse(v) : NaN;
      const tc = checked ? Date.parse(checked) : NaN;
      // a source that was checked recently is fresh even when its content did not change (e.g. the table during a break)
      const fresh = Number.isFinite(tc) ? Math.max(Number.isFinite(t) ? t : 0, tc) : t;
      const hours = Number.isFinite(fresh) ? (this.now - fresh) / 36e5 : null;
      out[k] = { updated_at: v, checked_at: checked || null, hours, stale: hours === null || hours > STALE_HOURS };
    }
    return out;
  }
}

/** fetchJson(fileName) must return parsed JSON or throw. */
export async function loadDashboard(fetchJson, now = new Date()) {
  const raw = { men: {}, women: {}, errors: [] };
  const jobs = [];
  for (const [key, def] of Object.entries(SOURCES)) {
    if (def.lazy) continue; // big files are loaded when a graphic needs them (loadLazy)
    for (const lg of Object.keys(LEAGUES)) {
      jobs.push(fetchJson(def[lg]).then(j => { raw[lg][key] = j; })
        .catch(e => def.optional || raw.errors.push({ league: lg, dataset: key, file: def[lg], error: String(e.message || e) })));
    }
  }
  await Promise.all(jobs);
  return new Store(raw, now);
}

export { num };
