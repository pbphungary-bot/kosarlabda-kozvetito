// Binders turn dashboard data into template field values.
// Each field gets {text|src|color, source, missing, note}. A value that is not
// in the data is never filled in: it renders as "—" and is flagged `missing`
// until the operator types an override.
import { club, clubIdStrict, logoKeyFor, FORMER_LOGOS } from './clubs.js';
import { playedPlayers, topByEff, mmss } from './live.js';
import { startersOf, gameBegun, sidePoints } from './lineup.js';
import { timeoutsLeft, teamFouls, periodText, teamCode, scoreMode } from './scoreboard.js';
import { SB_COLORS, LB_COLORS, LB_MAX_ROWS, LB, LNS, liveBoxSize, liveBoxLineLayout, liveBoxNameCol, liveBoxLogos, lgTextWidth, LB_PM } from './templates.js';
import { miniTable } from './tiebreak.js';
import { medalRows, clubStrip, clubTotals, clubKey, baseName, shortSeason } from './youth-history.js';
import { summary, statusLine, rowTag } from './youth-allstar.js';
import { kupaStatus } from './kupaqual.js';
import { CB, SOFT_FILL, liveBarsLayout, liveBarBox, trioBox, TRIO_GAP, TB_PANEL, tbWidth, tbHeight, CD_PANEL, cdHeight, CUP_TITLES, CW_PANEL, cwPitch, cwHeight, CQ_PANEL, cqHeight, liveDims, liveKeys, LIVE_LEADER_TITLE, liveLeaderCells, liveLeaderSize, liveTeamKeys, liveTeamSize, liveTeamSizeN, teamLook, LIVE_TEAM_STATS, LIVE_TEAM_COLORS, coachLook, H2H_PANEL, H2H_COMP_LIFT, STAT_ROWS, PS_STATS, PS_SMALL, TEAMSTAT_COLS, liveStartTextWidth, startCardGeom, startCardOrigin, startPhotoScale, startPtsScale, LS, courtMode, courtScale, courtLogoPos, GREEN, RED, WIN, WHITE_TXT } from './templates.js';
import { num, gameKey, windowText } from './data.js';
import { projectionCtx, resultsFromStore } from './projection.js';
import { xVisibleKeys, xStat, xRow, xHeaderGame, xPeriodLabel, xTimeLabel } from './statbuilt.js';

export const MISSING = '—';

export const COMPETITIONS = {
  '': 'NB I/A (nincs logó)',
  'comp/euroleague-women': 'EuroLeague Women',
  'comp/eurocup-women': 'EuroCup Women',
  'comp/bcl': 'Basketball Champions League',
};

// Venues that appear in the designs; any other venue is entered once and remembered.
export const KNOWN_VENUES = {
  'men/sopron': 'Novomatic Aréna',
  'women/sercounigyor': 'Olimpiai Sport Park',
};

export const fmtDate = iso => (iso ? iso.replace(/-/g, '.') + '.' : null);

function fmt1(v) {
  if (v === null) return null;
  return Math.abs(v) < 1e-9 ? '0' : v.toFixed(1);
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Title colour + outline for the team-stat header (DVTK: red + white outline, Falco: yellow + dark outline). */
export function titleColors(c) {
  return { color: c.brand, outline: { size: 3, color: luminance(c.brand) > 0.35 ? '#1a1819' : '#ffffff', dx: 0, dy: 0 } };
}

const field = (text, source, extra = {}) => (text === null || text === undefined || text === ''
  ? { text: MISSING, source, missing: true, ...extra }
  : { text: String(text), source, ...extra });

export const SRC_COLOR = '#37b3fd'; // default colour of the data-source name (FULLFIELD.INFO / HUNBASKET.HU) in the subtitle
const trio = (lg, extra = {}) => ({ src: `strip/playercompare-${lg}`, source: 'Fix logósor (Hunbasket · Tippmix · MKOSZ)', ...extra });
const logo = (lg, id) => ({ src: `${lg}/${id}`, source: 'Logó a "logók 26-27" PSD-ből' });

// ───────────────────────── comparison ─────────────────────────
export function bindComparison(store, lg, homeId, awayId, srcColor) {
  const L = store.league(lg);
  const fromExcel = STAT_ROWS.some(s => store.statSource(lg, homeId, s.key) === 'excel' || store.statSource(lg, awayId, s.key) === 'excel');
  const srcName = L.statSource === 'kosarstat' ? 'KosárStat' : 'Hunbasket';
  const site = fromExcel ? 'FULLFIELD.INFO' : (L.statSource === 'kosarstat' ? 'KOSARSTAT.HU' : 'HUNBASKET.HU');
  const excelOn = store.excelTeams(lg).length > 0;
  const missingFromExcel = excelOn ? [homeId, awayId].filter(id => !store.excelHasTeam(lg, id)).map(id => club(lg, id)?.official || id) : [];
  const v = {
    subtitle: {
      runs: [{ text: 'A mérkőző felek idei teljesítménye, statisztikai átlagszámokban - via ' }, { text: site, color: srcColor || SRC_COLOR }],
      text: 'A mérkőző felek idei teljesítménye, statisztikai átlagszámokban - via ' + site,
      source: fromExcel ? 'FullField.info Excel (feltöltve)' : 'Adatforrás: ' + srcName,
      note: missingFromExcel.length ? `Nem szerepel a feltöltött FullField Excelben: ${missingFromExcel.join(', ')} – az ő értékei a ${srcName}-adatokból jönnek, ellenőrizd a feliratot.` : undefined,
    },
    'home.logo': logo(lg, homeId),
    'away.logo': logo(lg, awayId),
  };
  for (const s of STAT_ROWS) {
    const h = store.stat(lg, homeId, s.key), a = store.stat(lg, awayId, s.key);
    const f = x => (x === null ? null : x.toFixed(1) + (s.pct ? '%' : ''));
    let hc = WHITE_TXT, ac = WHITE_TXT;
    if (h !== null && a !== null) {
      const hb = s.lowerIsBetter ? h <= a : h >= a, ab = s.lowerIsBetter ? a <= h : a >= h;
      hc = hb ? GREEN : RED; ac = ab ? GREEN : RED;
    }
    const missingNote = x => (store.statSource(lg, x, s.key) === 'excel' ? undefined : (s.key === 'val'
      ? (lg === 'women' ? 'EFF: nincs a FullField Excelben ennél a csapatnál – a Hunbasket csapat-VAL szerepel (más képlettel)' : 'EFF: nincs a FullField Excelben ennél a csapatnál, és a KosárStat adatcsomagban sincs – töltsd fel Excelből, vagy írd be kézzel')
      : undefined));
    const note = missingNote(homeId) || missingNote(awayId);
    const lab = id => (store.statSource(lg, id, s.key) === 'excel' ? `Excel – ${s.label}` : `${srcName} – ${s.label}`);
    v[`home.${s.key}`] = field(f(h), lab(homeId), { color: hc, note });
    v[`away.${s.key}`] = field(f(a), lab(awayId), { color: ac, note });
    const hr = store.statRank(lg, homeId, s.key, s.lowerIsBetter), ar = store.statRank(lg, awayId, s.key, s.lowerIsBetter);
    const rankSrc = `Ligahelyezés ${Object.keys(L.teamStats).length} csapatból${s.lowerIsBetter ? ' (kevesebb = jobb)' : ''}`;
    v[`home.rank.${s.key}`] = field(hr === null ? null : `(${hr}.)`, rankSrc);
    v[`away.rank.${s.key}`] = field(ar === null ? null : `(${ar}.)`, rankSrc);
  }
  return v;
}

// ───────────────────────── team stats ─────────────────────────
/** Players in display order and which ones fit the design's rows. */
/** Rows of the player table, sorted by jersey number: the operator's own numbers (`numOv`: {playerKey: text}, typed in the player list) win; a data number shared by several
 *  players of the team (the feed lists many as 0) is unknown and sorts last, so typing the missing numbers in puts the squad in number order. */
export function teamstatPlayers(store, lg, teamId, rows, selected, numOv = {}, hide = []) {
  const P = store.players(lg, teamId);
  if (!P) return { all: [], shown: [] };
  const count = {};
  for (const p of P.players) count[p['#']] = (count[p['#']] || 0) + 1;
  const all = P.players.map((p, i) => {
    const key = `${p['#']}|${p['Játékos']}`, ov = String(numOv?.[key] ?? '').trim();
    const own = ov !== '', unique = count[p['#']] === 1;
    const text = own ? ov : unique ? String(p['#']) : null; // what the table shows (null = missing, flagged)
    return { key, idx: i, p, numText: text, numOwn: own, numShared: !own && !unique, sortNum: text === null ? null : num(text) }; // a data 0 is a real jersey number (owner 2026-12-04): it sorts first; several players sharing a number are still flagged
  }).sort((a, b) => (a.sortNum ?? 999) - (b.sortNum ?? 999) || a.p['Játékos'].localeCompare(b.p['Játékos'], 'hu'));
  let shown;
  const pool = all.filter(x => !(hide || []).includes(x.key)); // players the operator switched off for this team (left the team, still on the page) stay out
  if (selected) shown = all.filter(x => selected.includes(x.key));
  else if (pool.length <= rows) shown = pool;
  else {
    // more players than rows: keep the ones with most minutes per game
    const keep = new Set([...pool].sort((a, b) => (num(b.p['Idő']) ?? 0) - (num(a.p['Idő']) ?? 0)).slice(0, rows).map(x => x.key));
    shown = all.filter(x => keep.has(x.key));
  }
  return { all, shown: shown.slice(0, rows) };
}

/** Captain mark (owner 2026-12-31, no data source has it): the operator ticks a player, kept in the same per-team map as the own jersey numbers under the key `cap|<player key>`. */
export const isCaptain = (numOv, key) => !!numOv?.[`cap|${key}`];
export const withCaptain = (name, numOv, key) => (isCaptain(numOv, key) ? `${name} (C)` : name);

/** The name of a player of the statistics table the way the designs write it: a FOREIGN player (nationality from the team page's roster) as "Given SURNAME", everyone else as the table has it ("Surname Given"). Matching by name words (accents ignored); a player who is not on the roster keeps the table's spelling. */
const nameWords = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
export function teamstatName(roster, statName) {
  const w = nameWords(statName);
  if (!w.length) return statName;
  const m = roster.find(r => { const t = nameWords(r.name); return t.length && (w.every(x => t.includes(x)) || t.every(x => w.includes(x))); });
  return m && isForeign(m) ? displayName(m) : statName;
}

export function bindTeamstats(store, lg, teamId, tpl, measure, selected, numOv = {}, hide = []) {
  const c = club(lg, teamId);
  const cols = TEAMSTAT_COLS[lg];
  const g = tpl.geometry;
  const { all, shown } = teamstatPlayers(store, lg, teamId, tpl.rows, selected, numOv, hide);
  const v = { 'team.logo': logo(lg, teamId) };
  v['team.name'] = { text: c.official, source: 'Hivatalos csapatnév (Hunbasket)', color: '#000000', outline: { size: 4, color: '#ffffff', dx: 0, dy: 0 } }; // owner 2026-12-04: the team name is black with a white edge by default (it was the club colour)
  // centre logo + name as a group, like the designs
  const nameEl = tpl.elements.find(e => e.id === 'team.name');
  const nameW = Math.min(measure(nameEl, c.official.toLocaleUpperCase('hu-HU')), g.nameMax);
  const [, ly, lw, lh] = g.logoBox;
  const groupCenter = lg === 'men' ? 927.5 : 936.5;
  const start = groupCenter - (lw + g.logoGap + nameW) / 2;
  v['team.logo'].geom = { box: [start + lw / 2, ly, lw, lh] };
  v['team.name'].geom = { x: start + lw + g.logoGap };
  for (const e of tpl.elements) if (e.defaultText) v[e.id] = { text: e.defaultText, source: 'Fix felirat a PSD-ből' };

  const P0 = store.players(lg, teamId);
  const src = P0?.source === 'excel' ? 'Excel – játékosstatisztika (meccsenkénti átlag)' : 'Hunbasket játékosstatisztika (meccsenkénti átlag)';
  const best = {};
  for (const col of cols) {
    const vals = shown.map(x => num(x.p[col.key])).filter(x => x !== null);
    if (col.best || col.worst) best[col.key] = vals.length ? Math.max(...vals) : null;
  }
  // jersey numbers: the feed repeats numbers (many players listed as 0) – a
  // number shared by several players of the team is not shown as fact
  const rosterList = rosterPlayers(store, lg, teamId);
  shown.forEach((x, r) => {
    v[`r${r}.num`] = x.numOwn ? { text: x.numText, source: 'Kézzel megadott mezszám' }
      : field(x.numText, src, x.numShared ? { note: `A mezszám („${x.p['#']}”) az adatokban több játékosnál is szerepel – add meg a játékos-listában (a sorrend is ez alapján áll össze).` } : {});
    v[`r${r}.name`] = field(withCaptain(teamstatName(rosterList, x.p['Játékos']), numOv, x.key), src);
    for (const col of cols) {
      const n = num(x.p[col.key]);
      const text = col.key === 'M.' ? (n === null ? null : String(Math.round(n))) : fmt1(n);
      let color = '#ffffff';
      if (n !== null && n > 0 && best[col.key] !== null && n === best[col.key]) color = col.worst ? RED : WIN;
      v[`r${r}.${col.key}`] = field(text, src, { color });
    }
  });
  for (let r = shown.length; r < tpl.rows; r++) {
    for (const e of tpl.elements) if (e.id.startsWith(`r${r}.`)) v[e.id] = { text: '', source: 'Üres sor' };
  }
  return { values: v, players: all, shown, hidden: all.length - shown.length };
}

// ───────────────────────── row lists (results / schedule) ─────────────────────────
function matchName(lg, m) {
  const h = club(lg, m.homeId), a = club(lg, m.awayId);
  return `${h ? h.short : m.home} - ${a ? a.short : m.away}`;
}

/** `selected`: optional list of game keys the operator picked (otherwise the latest / next games). */
export function bindRowList(store, lg, teamId, tpl, selected = null, customs = []) {
  const c = club(lg, teamId);
  const type = tpl.type;
  const suffix = type === 'schedule' ? (lg === 'men' ? 'MENETRENDJE' : 'Következő MÉRKŐZÉSEI') : 'Eredményei';
  const v = {
    title: { text: `A ${c.official}\n${suffix}`, source: 'Hivatalos csapatnév (Hunbasket)' },
    'team.logo.left': logo(lg, teamId),
    'team.logo.right': logo(lg, teamId),
  };
  const candidates = type === 'schedule' ? store.upcomingGames(lg, teamId) : store.playedGames(lg, teamId);
  let games;
  if (selected) {
    // the operator's own list, in the operator's order: games of the data and free-text rows ("custom:…" keys)
    const byKey = new Map([...candidates, ...customs.map(c => ({ ...c, custom: true, url: c.key }))].map(m => [gameKey(m), m]));
    games = selected.map(k => byKey.get(k)).filter(Boolean).slice(0, tpl.rows);
  }
  else if (type === 'schedule') {
    // the very next game is usually the one the graphic is made for: the default list starts with the game after it
    // (it stays in the candidate list and can be ticked); with fewer than 5 games left after it, it is kept
    const start = candidates.length - 1 >= 5 ? 1 : 0;
    games = candidates.slice(start, start + tpl.rows);
  } else games = candidates.slice(-tpl.rows);
  const src = 'Hunbasket menetrend (NB I/A)';
  for (let r = 0; r < tpl.rows; r++) {
    const m = games[r];
    if (!m) {
      for (const e of tpl.elements) if (e.id.startsWith(`r${r}.`)) v[e.id] = e.type === 'image' ? { src: '' } : { text: '', source: 'Üres sor (nincs több mérkőzés az adatokban)' };
      continue;
    }
    if (type === 'schedule') {
      v[`r${r}.date`] = field(m.time ? `${m.dateText || fmtDate(m.date)} - ${m.time}` : (m.dateText || fmtDate(m.date)), src); // dateText: a window (Magyar Kupa round, exact day not known yet)
    } else {
      v[`r${r}.date`] = field(fmtDate(m.date), src);
    }
    if (m.custom) { // free-text row typed by the operator: shown exactly as typed
      const own = 'Kézzel beírt sor';
      v[`r${r}.date`] = { text: m.dateText || '', source: own };
      v[`r${r}.comp`] = { src: m.compKey || '', source: own };
      v[`r${r}.match`] = { text: m.matchText || '', source: own };
      if (type !== 'schedule') {
        const color = type === 'resultrows' ? WHITE_TXT : undefined;
        v[`r${r}.score`] = { text: m.scoreText || '', source: own, ...(color ? { color } : {}) };
        if (type === 'resultrows') { v[`r${r}.match`].color = WHITE_TXT; v[`r${r}.date`].color = WHITE_TXT; }
      }
      continue;
    }
    const cup = !!m.cup;
    const rsrc = cup ? `Feltöltött kupa-/európai meccs${m.competition ? ' – ' + m.competition : ''}` : src;
    if (cup) {
      v[`r${r}.date`].source = rsrc;
      v[`r${r}.comp`] = { src: m.compKey || '', source: m.compKey ? rsrc : 'Nincs logó ehhez a sorozathoz' + (m.competition ? ` (${m.competition})` : ''), ...(m.compKey ? {} : { note: 'Ehhez a sorozathoz nincs logó a PSD-kben – a sor logó nélkül jelenik meg (kézzel választható).' }) };
    } else v[`r${r}.comp`] = { src: '', source: 'NB I/A mérkőzés' };
    v[`r${r}.match`] = field(matchName(lg, m), rsrc);
    if (type !== 'schedule') {
      const won = m.homeId === teamId ? m.score.home > m.score.away : m.score.away > m.score.home;
      const color = won ? WIN : RED;
      v[`r${r}.score`] = field(`${m.score.home}-${m.score.away}`, rsrc, { color });
      if (type === 'resultrows') {
        v[`r${r}.match`].color = color;
        v[`r${r}.score`].color = color;
        v[`r${r}.date`].color = WHITE_TXT;
      }
    }
  }
  const missing = store.missingResults(lg, teamId).map(m => `${fmtDate(m.date)} ${matchName(lg, m)}`);
  return { values: v, games, candidates, missingResults: missing };
}

// ───────────────────────── intro ─────────────────────────
/** The win–loss record of a club in the regular season up to and including round `n` (the halftime the cup draw is seeded on, owner 2026-12-26: "the halftime win loss and the position"), counted from the schedule's played games – null when there is no such game. */
export function halfRecord(store, lg, id, n) {
  if (!n) return null;
  let w = 0, l = 0;
  for (const g of store.league(lg).fixtures) {
    if (!g.score || !(g.roundNo >= 1 && g.roundNo <= n) || (g.homeId !== id && g.awayId !== id)) continue;
    const own = g.homeId === id ? g.score.home : g.score.away, opp = g.homeId === id ? g.score.away : g.score.home;
    if (own > opp) w++; else if (own < opp) l++;
  }
  return w + l ? { w, l } : null;
}
export function bindIntro(store, lg, m, venues = {}) {
  const h = club(lg, m.homeId), a = club(lg, m.awayId);
  const time = m.time ? m.time.replace(':', '.') : null;
  // the phase and round line: regular season "Alapszakasz - 13. forduló"; playoff "Rájátszás - Negyeddöntő"; play-out "Play-out - Playout 3."; Hunbasket cup "Magyar Kupa - 2. forduló" (owner 2026-12-20)
  const phase = { playoff: 'Rájátszás', playout: 'Play-out', cup: 'Magyar Kupa' }[m.phase], rnd = m.phase === 'cup' && /^\d+\.?$/.test(m.round || '') ? `${parseInt(m.round, 10)}. forduló` : (m.round || null);
  // a pairing of the Magyar Kupa tab (m.cup): the round's name, the day / time of the draw file, or the round's window until the day is entered – never invented, a missing part is left out
  const parts = m.youth ? [m.round || null, m.date ? fmtDate(m.date) : null, time] // youth (owner 2026-12-30): the phase of the tournament (Negyeddöntő … Döntő), day, time
    : m.cup ? ['Magyar Kupa', m.round || null, m.date ? fmtDate(m.date) : (m.dateText || null), time]
    : [phase || 'Alapszakasz', phase ? rnd : (m.roundNo ? `${m.roundNo}. forduló` : null), fmtDate(m.date), time];
  const venueKey = `${lg}/${m.homeId}`;
  const dataVenue = m.venue || store.matchStaff(lg, m)?.venue || null; // arena of this very game (neutral courts, moved games)
  const venue = dataVenue ?? venues[venueKey] ?? KNOWN_VENUES[venueKey] ?? null;
  const rank = id => {
    if (m.cup) { // the draw's seed = the position at halftime (owner's rule) and the record up to that round, from the regular-season schedule
      const sd = id === m.homeId ? m.homeSeed : m.awaySeed, rec = halfRecord(store, lg, id, m.halfRound);
      return sd != null ? `(${sd}. hely${rec ? ` - ${rec.w}-${rec.l}` : ''})` : null;
    }
    const s = store.standing(lg, id);
    if (m.youth) return s ? `(${s.group ? s.group + ' ' : ''}${s.rank != null ? s.rank + '. hely - ' : ''}${s.wins}-${s.losses})` : null; // youth (owner 2026-12-29): the group and place it qualified from + the WHOLE season's record
    return s ? `(${s.rank}. hely - ${s.wins}-${s.losses})` : null;
  };
  const cupTitle = CUP_TITLES[lg] || ['', ''];
  return {
    title1: field(m.youth?.t1 ?? cupTitle[0], 'A verseny hivatalos neve (MKOSZ)'), title2: field(m.youth?.t2 ?? cupTitle[1], 'A verseny hivatalos neve (MKOSZ)'),
    round: field(m.cup || m.youth ? parts.filter(Boolean).join(' - ') : parts.includes(null) ? null : parts.join(' - '), m.cup ? 'Magyar Kupa sorsolás (kézzel vezetett fájl)' : 'Hunbasket menetrend', { note: 'A szakasz és a forduló a Hunbasket oldalából jön (alapszakasz / rájátszás / play-out / Magyar Kupa); szükség esetén írd át.' }),
    venue: field(venue, dataVenue ? 'Hunbasket teljes menetrend (helyszín)' : venue ? (venues[venueKey] ? 'Mentett helyszín' : 'Helyszín a PSD-ből') : 'Nincs helyszín-adat',
      dataVenue ? {} : { note: 'Ehhez a meccshez nincs helyszín az adatokban. A beírt helyszínt a stúdió a hazai csapathoz menti.' }),
    'home.name': field(h.intro, 'Csapatnév'),
    'away.name': field(a.intro, 'Csapatnév'),
    'home.logo': logo(lg, m.homeId),
    'away.logo': logo(lg, m.awayId),
    'home.rank': field(rank(m.homeId), 'Hunbasket tabella'),
    'away.rank': field(rank(m.awayId), 'Hunbasket tabella'),
    ...(m.youth ? { strip: { ...trio(lg), visible: false } } : {}), // no Tippmix / Hunbasket strip on any youth graphic (owner 2026-12-27); the competition badge comes later
  };
}

// ───────────────────────── next match ("Következik") ─────────────────────────
export function bindNextMatch(store, lg, m) {
  const time = m.time ? m.time.replace(':', '.') : null; // "12:30" → "12.30" as in the design
  return {
    title: { text: 'Következik', source: 'Fix felirat a PSD-ből' },
    time: field(time, 'Hunbasket menetrend', { note: 'A kezdési időpont nincs az adatokban – kézzel add meg.' }),
    phase: field(m.youth ? m.round || null : null, 'A döntő rendje (a mérkőzések sorrendje)'),
    'home.logo': logo(lg, m.homeId),
    'away.logo': logo(lg, m.awayId),
    frame: { src: 'nextmatch/frame', source: 'A PSD rejtett „TOP keret” rétege (alapból ki van kapcsolva)' },
    strip: trio(lg),
  };
}

// ───────────────────────── referees ─────────────────────────
/** Referees + MKOSZ controller of a dashboard fixture from the Hunbasket full schedule; missing → flagged, manual. */
export function bindReferees(store, lg, m) {
  const staff = m && !m.custom ? store.matchStaff(lg, m) : null;
  const src = staff ? 'Hunbasket teljes menetrend (játékvezetők, ellenőr)' : 'Kézi bevitel';
  const why = !m ? 'Nincs kiválasztott mérkőzés.'
    : m.custom ? 'Egyéni párosításhoz nincs játékvezető-adat – kézzel add meg.'
      : !staff ? 'Ehhez a meccshez nincs játékvezető-adat.'
        : 'A Hunbasket még nem tett közzé játékvezetőt ennél a meccsnél.';
  const refs = staff?.referees || [];
  const v = {
    'controller.label': { text: 'MKOSZ Ellenőr:', source: 'Fix felirat a PSD-ből' },
    controller: field(staff?.controller || null, src, staff?.controller ? {} : { note: why }),
  };
  for (let i = 0; i < 3; i++) v[`ref${i + 1}`] = field(refs[i] || null, src, refs[i] ? {} : { note: why });
  return v;
}

// ───────────────────────── star-player comparison ─────────────────────────
// player table column of every comparison row (see STAT_ROWS)
export const PLAYER_COLS = { ppg: 'P.', fg2_pct: '2P %', fg3_pct: '3P %', ft_pct: 'BT %', reb: 'ÖLP', ast: 'GP', stl: 'SZL', tov: 'EL', val: 'VAL' };
const ATTEMPTS = { fg2_pct: '2P K', fg3_pct: '3P K', ft_pct: 'BT K' }; // a percentage counts in the ranking from 1 attempt / game

/** Default height (px) of an uploaded key-players photo: it stands on the panel's bottom edge; resizable in the layout editor. */
const RANK_SIZE = 74.6667; // size of a rank text (templates.js `common`)
export const UPLOAD_PHOTO_H = 900;
/** Widest an uploaded key-players photo may be by default (px): about one half of the panel, so an ordinary landscape photo on one side can no longer cover the other side's photo (2026-11-28). */
export const UPLOAD_PHOTO_W = 600;

const pKey = p => `${p['#']}|${p['Játékos']}`;

/** Players of a team, best scorer first (the first one is the default "star"). */
export function playerOptions(store, lg, teamId) {
  const P = store.players(lg, teamId);
  return (P?.players || []).map(p => ({ key: pKey(p), name: p['Játékos'], p }))
    .sort((a, b) => (num(b.p['P.']) ?? -1) - (num(a.p['P.']) ?? -1) || a.name.localeCompare(b.name, 'hu'));
}

/** League-wide ranking pool: players with at least half of the games of the most active player. */
function rankPool(store, lg) {
  const all = [];
  for (const id of Object.keys(store.league(lg).players)) for (const x of playerOptions(store, lg, id)) all.push(x.p);
  const maxM = Math.max(0, ...all.map(p => num(p['M.']) ?? 0));
  const minM = Math.max(3, Math.round(maxM / 2));
  return { pool: all.filter(p => (num(p['M.']) ?? 0) >= minM), minM };
}

/** The chosen player, or by default the best scorer among players with enough games (so the ranking works). */
export function pickPlayer(store, lg, id, key, minM = rankPool(store, lg).minM) {
  const opts = playerOptions(store, lg, id);
  return opts.find(o => o.key === key) || opts.find(o => (num(o.p['M.']) ?? 0) >= minM) || opts[0] || null;
}

/** The two players of the graphic. Both sides may be the SAME team (owner 2026-11-28): then the second side starts with the next best player instead of the same one (an explicit choice is always kept). */
export function pickPair(store, lg, homeId, awayId, sel = {}, minM = rankPool(store, lg).minM) {
  const hp = pickPlayer(store, lg, homeId, sel.home, minM);
  let ap = pickPlayer(store, lg, awayId, sel.away, minM);
  if (hp && ap && homeId === awayId && hp.key === ap.key && !sel.away) {
    const opts = playerOptions(store, lg, awayId).filter(o => o.key !== hp.key);
    ap = opts.find(o => (num(o.p['M.']) ?? 0) >= minM) || opts[0] || ap;
  }
  return [hp, ap];
}

export function bindPlayerCompare(store, lg, homeId, awayId, sel = {}) {
  const { pool, minM } = rankPool(store, lg);
  const site = (store.players(lg, homeId)?.source === 'excel' || store.players(lg, awayId)?.source === 'excel') ? 'FULLFIELD.INFO' : 'HUNBASKET.HU';
  const [hp, ap] = pickPair(store, lg, homeId, awayId, sel, minM);
  const nm = x => (x ? x.name : '—');
  // owner 2026-12-10: every side can compare the season average OR the last N games / last season / all series (from the Hunbasket player page); only the season average has league ranks
  const srcOf = side => sel.src?.[side] || { kind: 'season' };
  const sideMap = (side, p, tid) => {
    const { kind, n } = srcOf(side);
    if (kind === 'season' || !p) return { map: p?.p || null, note: '', desc: 'idei átlagok' };
    const pid = playerIdFor(store, lg, tid, p.name), page = pid ? store.playerPage(lg, pid) : null;
    if (kind === 'last') { const m = lastGamesMap(page, n || 3); return { map: m, note: m ? `az utolsó ${m['M.']} meccs átlaga` : 'nincs meccsnapló-adat', desc: m ? `utolsó ${m['M.']} meccs` : 'nincs adat' }; }
    if (kind === 'range') { // owner 2026-12-16: games X–Y in the order they were played (e.g. the first six against the last two on the other side)
      const rg = gamesRange(page, srcOf(side).from ?? 1, srcOf(side).to), m = rg.total ? rangeGamesMap(page, rg.from, rg.to) : null;
      return { map: m, note: m ? `a(z) ${rg.from}.–${rg.to}. meccs átlaga (a játékos ${rg.total} meccse közül, lejátszás sorrendben)` : 'nincs meccsnapló-adat', desc: m ? (rg.from === rg.to ? `${rg.from}. meccs` : `${rg.from}.–${rg.to}. meccs`) : 'nincs adat' };
    }
    const r = seasonRowMap(page, kind === 'seasonAll' ? 'summary' : 'regular', kind === 'prev' ? 1 : 0);
    const lab = { seasonAll: 'idei átlagok (minden sorozat)', prev: 'előző szezon' }[kind];
    return { map: r?.map || null, note: r ? `${r.label}${kind === 'seasonAll' ? ', minden sorozat együtt' : ', alapszakasz'}` : 'nincs adat erről a szezonról', desc: r ? lab : 'nincs adat' };
  };
  const SM = { home: sideMap('home', hp, homeId), away: sideMap('away', ap, awayId) };
  const descText = SM.home.desc === SM.away.desc ? SM.home.desc : `${SM.home.desc} / ${SM.away.desc}`;
  const v = {
    title: { text: 'KULCSJÁTÉKOSOK', source: 'Fix felirat (a PSD-ben „Csapatok összevetése” állt)' },
    subtitle: {
      runs: [{ text: nm(hp), color: GREEN }, { text: ' – ' }, { text: nm(ap), color: RED }, { text: ` – ${descText}, via ` }, { text: site, color: sel.srcColor || SRC_COLOR }],
      text: `${nm(hp)} – ${nm(ap)} – ${descText}, via ${site}`,
      source: 'Kiválasztott játékosok', note: !hp || !ap ? 'Az egyik csapathoz nincs játékosstatisztika az adatokban.' : (!SM.home.map || !SM.away.map ? 'Az egyik játékosnak nincs adata a választott forráshoz (a mező hiányzik, nem pótoljuk).' : undefined),
    },
    'home.logo': logo(lg, homeId),
    'away.logo': logo(lg, awayId),
    strip: { src: `strip/playercompare-${lg}`, source: 'Fix logósor (Hunbasket · Tippmix · MKOSZ)' },
  };
  // photos of the two players instead of the club logos (Hunbasket photos; a player without a photo keeps his club's logo)
  const photoGeom = { fit: 'contain', area: undefined, anchor: 'bottom', logoOutline: false, opacity: sel.photoOpacity ?? 0.6 };
  for (const [side, p, tid] of [['home', hp, homeId], ['away', ap, awayId]]) {
    if (sel.uploads?.[side]) { v[`${side}.logo`] = { src: `upload/pc${side === 'home' ? 'Home' : 'Away'}`, source: 'Feltöltött fotó', geom: { ...photoGeom, stand: UPLOAD_PHOTO_H, wide: UPLOAD_PHOTO_W } }; continue; } // the owner's own photo always wins
    if (sel.mode === 'logo') continue;
    const pid = p ? playerIdFor(store, lg, tid, p.name) : null;
    if (pid && sel.photoIds?.has(pid)) v[`${side}.logo`] = { src: `photo/${pid}`, source: 'Hunbasket fotó (' + p.name + ')', geom: photoGeom };
  }
  // ranking: among the league's players with enough games (and, for a shooting percentage, at least 1 attempt / game of that shot)
  const few = p => (num(p?.['M.']) ?? 0) < minM;
  // owner 2026-12-11: a player BELOW EITHER MINIMUM (games or shots) has no official rank; `hypo` computes the place the value would take among the qualified players
  const rankOf = (p, col, s, hypo = false) => {
    if (!p || num(p[col]) === null) return null;
    const val = num(p[col]);
    if ((num(p['M.']) ?? 0) < 1) return null; // did not play: nothing to rank
    const att = ATTEMPTS[s.key] ? num(p[ATTEMPTS[s.key]]) ?? 0 : 1;
    if (att <= 0) return null; // no attempt at all: nothing to compare
    if (!hypo && (att < 1 || few(p))) return null;
    const rivals = pool.filter(q => num(q[col]) !== null && (!ATTEMPTS[s.key] || (num(q[ATTEMPTS[s.key]]) ?? 0) >= 1));
    return 1 + rivals.filter(q => (s.lowerIsBetter ? num(q[col]) < val : num(q[col]) > val)).length;
  };
  for (const s of STAT_ROWS) {
    const col = PLAYER_COLS[s.key];
    const h = SM.home.map ? num(SM.home.map[col]) : null, a = SM.away.map ? num(SM.away.map[col]) : null;
    const f = x => (x === null ? null : x.toFixed(1) + (s.pct ? '%' : ''));
    let hc = WHITE_TXT, ac = WHITE_TXT;
    if (h !== null && a !== null) {
      const hb = s.lowerIsBetter ? h <= a : h >= a, ab = s.lowerIsBetter ? a <= h : a >= h;
      hc = hb ? GREEN : RED; ac = ab ? GREEN : RED;
    }
    v[`label.${s.key}`] = { text: s.label, source: 'Sor felirata (átírható)' };
    const fromHb = (p, side) => (srcOf(side).kind === 'season' && p?.p.filledFromHunbasket?.includes(col) ? ' (Hunbasket – az Excelben nincs ilyen oszlop)' : '');
    const sn = side => (SM[side].note ? ` – ${SM[side].note}` : '');
    v[`home.${s.key}`] = field(f(h), `${nm(hp)} – ${s.label}${fromHb(hp, 'home')}${sn('home')}`, { color: hc });
    v[`away.${s.key}`] = field(f(a), `${nm(ap)} – ${s.label}${fromHb(ap, 'away')}${sn('away')}`, { color: ac });
    const hr = rankOf(hp?.p, col, s), ar = rankOf(ap?.p, col, s);
    const src = `Helyezés a liga ${pool.length} játékosa közül (min. ${minM} meccs${ATTEMPTS[s.key] ? ', min. 1 kísérlet/meccs' : ''}${s.lowerIsBetter ? '; kevesebb = jobb' : ''})`;
    const srcFor = () => src;
    // a whole rank column can be switched off (owner 2026-11-28): nothing is drawn and no missing-data warning is raised for it
    const off = { text: '', visible: false, source: 'A helyezés-oszlop ki van kapcsolva' };
    // below a minimum: the dash stays where the official rank would be, the rank the value would have among the qualified players sits next to it in smaller type (like the % after made / attempted elsewhere)
    const rankField = (r, p, s) => {
      if (r !== null) return field(`(${r}.)`, src);
      const hr = rankOf(p, PLAYER_COLS[s.key], s, true);
      if (hr === null) return field(null, src);
      const small = 40, t = `(${hr}.)`; // owner 2026-12-11: a space and a * in normal size follow it and mark the would-be rank
      const why = [few(p) ? `kevés meccs (${num(p?.['M.']) ?? 0} < ${minM})` : '', ATTEMPTS[s.key] && (num(p?.[ATTEMPTS[s.key]]) ?? 0) < 1 ? 'kevesebb mint 1 kísérlet/meccs' : ''].filter(Boolean).join(' és ');
      return { text: `– ${t} *`, runs: [{ text: '– ' }, { text: t, size: small, dy: -(RANK_SIZE - small) * 0.365 }, { text: ' *' }], source: `Kevés meccs / dobás alatt (${why}): nincs hivatalos helyezés; kisebb betűvel az a hely, ahol az értéke a feltételeket teljesítők között állna` };
    };
    const noRank = { ...off, source: 'A helyezés csak az idei átlagnál értelmezett (a másik forrásnak nincs ligasorrendje)' };
    v[`home.rank.${s.key}`] = srcOf('home').kind !== 'season' ? { ...noRank } : sel.ranks?.home === false ? { ...off } : rankField(hr, hp?.p, s);
    v[`away.rank.${s.key}`] = srcOf('away').kind !== 'season' ? { ...noRank } : sel.ranks?.away === false ? { ...off } : rankField(ar, ap?.p, s);
  }
  return v;
}

// ───────────────────────── player special ─────────────────────────
// column names of the Hunbasket player page (season / career tables and the game log), see scripts/update_player_pages.py
const PP_SEASON = ['M.', 'K.', 'P.', 'Idő', '2P S', '2P K', '2P %', '3P S', '3P K', '3P %', 'BT S', 'BT K', 'BT %', 'VLP', 'TLP', 'ÖLP', 'SZL', 'EL', 'Fault', 'Kih. fault', 'GP', 'Blokk', 'Kapott blokk', 'VAL'];
const PP_GAME = ['K.', 'P.', 'Idő', '2P S', '2P K', '2P %', '3P S', '3P K', '3P %', 'BT S', 'BT K', 'BT %', 'VLP', 'TLP', 'ÖLP', 'SZL', 'EL', 'Fault', 'Kih. fault', 'GP', 'Blokk', 'Kapott blokk', 'VAL'];
const normTok = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

/** Hunbasket player id of a player of the player-statistics list (matched by the words of the name within the team's roster). */
export function playerIdFor(store, lg, teamId, name) {
  const want = normTok(name);
  if (!want.length) return null;
  for (const p of rosterPlayers(store, lg, teamId)) {
    const have = normTok(p.name);
    if (want.every(w => have.includes(w))) return idOf(p.url);
  }
  return null;
}

/** The player's games in the order they were PLAYED (owner 2026-12-16: "if round 8 was played earlier than round 10 it counts as the earlier game"): by date, the log's own order breaks ties. */
export function chronoLog(page) {
  const key = x => { const d = String(x.date || '').match(/\d+/g) || []; return d.length >= 3 ? +d[0] * 10000 + +d[1] * 100 + +d[2] : 0; };
  return (page?.gamelog || []).map((x, i) => [x, i]).sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1]).map(e => e[0]);
}
/** Did the player's team win this game-log row? Decided from the real match score (the collector's own win / loss flags are NOT reliable: every row came out as a win), true / false / null (game not in the schedule data = not counted, nothing invented).
 *  `fixtures` = the league's schedule; the player's side is the one that is NOT the logged opponent (works after a transfer too), `teamId` is the fallback. */
export function gameWon(g, fixtures, teamId) {
  const f = (fixtures || []).find(x => x.url && g.game_url && x.url === g.game_url);
  if (!f || f.status !== 'finished' || !f.score) return null;
  const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(), opp = norm(g.opponent);
  const home = norm(f.home) === opp ? false : norm(f.away) === opp ? true : f.homeId === teamId ? true : f.awayId === teamId ? false : null;
  if (home === null) return null;
  const own = home ? f.score.home : f.score.away, other = home ? f.score.away : f.score.home;
  return own === other ? null : own > other;
}
/** Average of the player's games his team won (win = true) or lost (win = false); null when there is none (owner 2026-12-19). */
export function resultGamesMap(page, win, fixtures, teamId) { return gamesMap((page?.gamelog || []).filter(g => gameWon(g, fixtures, teamId) === win)); }
/** Average of a list of game-log rows, as a map of the season column names (percentages from the sums); null for an empty list. */
function gamesMap(g) {
  if (!g.length) return null;
  const col = c => g.map(x => num(x.stats[PP_GAME.indexOf(c)]));
  const sum = c => col(c).reduce((a, b) => a + (b ?? 0), 0);
  const avg = c => sum(c) / g.length;
  const m = { 'M.': String(g.length), 'K.': String(g.filter(x => x.stats[0] === '*').length) };
  for (const c of ['P.', 'Idő', '2P S', '2P K', '3P S', '3P K', 'BT S', 'BT K', 'VLP', 'TLP', 'ÖLP', 'SZL', 'EL', 'Fault', 'Kih. fault', 'GP', 'Blokk', 'Kapott blokk', 'VAL']) m[c] = String(avg(c));
  for (const [pc, sc, kc] of [['2P %', '2P S', '2P K'], ['3P %', '3P S', '3P K'], ['BT %', 'BT S', 'BT K']]) m[pc] = sum(kc) ? String(100 * sum(sc) / sum(kc)) : null;
  return m;
}
/** Average of the last n games of the game log. */
export function lastGamesMap(page, n) { return gamesMap(chronoLog(page).slice(-n)); }
/** The games a range selects: from … to, counted from 1 in playing order, both included; a silly / swapped / too big number is put right (to empty = up to the last game).
 *  Returns { from, to, total } with the values actually used (0 / 0 when the player has no game log). */
export function gamesRange(page, from, to) {
  const total = chronoLog(page).length; if (!total) return { from: 0, to: 0, total: 0 };
  const f = Math.max(1, Math.min(total, Math.round(+from) || 1)), t = Math.max(1, Math.min(total, Math.round(+to) || total));
  return { from: Math.min(f, t), to: Math.max(f, t), total };
}
/** Average of the games from … to (see gamesRange) in playing order. */
export function rangeGamesMap(page, from, to) { const r = gamesRange(page, from, to); return r.total ? gamesMap(chronoLog(page).slice(r.from - 1, r.to)) : null; }
/** How many games the player's log holds (the hint beside the range fields). */
export const gameCount = page => (page?.gamelog || []).length;

/** Career averages (all seasons, regular season) of the player page + the span of the seasons. */
export function careerMap(page) {
  const rows = page?.career?.regular || [];
  const tot = rows.find(r => r.label === 'Összesítés');
  if (!tot) return null;
  const seasons = rows.filter(r => /^\d{4}\/\d{4}$/.test(r.label)).map(r => r.label).sort();
  return { map: Object.fromEntries(PP_SEASON.map((c, i) => [c, tot.average[i]])), seasons };
}

/** Season label of the page's URL (…/jatekos/x2627/… → "2026/2027"), the season the page's own tables belong to. */
export function pageSeason(page) {
  const m = String(page?.url || '').match(/\/x(\d{2})(\d{2})\//);
  return m ? `20${m[1]}/20${m[2]}` : null;
}
/** Averages of ONE season row of the career table ('regular' = regular season, 'summary' = all series together: regular + play-off + cup). `back` = 0 this season, 1 the season before… */
export function seasonRowMap(page, table, back) {
  const cur = pageSeason(page);
  if (!cur) return null;
  const y = +cur.slice(0, 4) - back, want = `${y}/${y + 1}`;
  const row = (page?.career?.[table] || []).find(r => r.label === want);
  if (!row) return null;
  return { map: Object.fromEntries(PP_SEASON.map((c, i) => [c, row.average[i]])), label: want };
}

/** The seasons of the player page's career tables that can be picked by hand, newest first (a season of 'summary' or 'regular'). */
export function pageSeasons(page) {
  const set = new Set();
  for (const t of ['summary', 'regular']) for (const r of page?.career?.[t] || []) if (/^\d{4}\/\d{4}$/.test(r.label)) set.add(r.label);
  return [...set].sort().reverse();
}
/** Averages of the season row with exactly this label ('regular' = regular season, 'summary' = all series together). */
export function seasonByLabel(page, table, label) {
  const row = (page?.career?.[table] || []).find(r => r.label === label);
  return row ? { map: Object.fromEntries(PP_SEASON.map((c, i) => [c, row.average[i]])), label } : null;
}

/** Name, the data columns (season / career / last N games) and the club logo come from the data; story, manual columns and photo are the operator's. */
export function bindPlayerSpecial(store, lg, teamId, playerKey, tpl) {
  const P = pickPlayer(store, lg, teamId, playerKey);
  const cfg = tpl.ps.cfg, n = cfg.cols;
  const manual = 'Kézzel töltendő';
  const seasonSrc = store.players(lg, teamId)?.source === 'excel' ? 'Excel – játékosstatisztika' : 'Hunbasket játékosstatisztika (idei átlag)';
  const pid = P ? playerIdFor(store, lg, teamId, P.name) : null;
  const page = pid ? store.playerPage(lg, pid) : null;
  const v = {
    title: P ? { text: P.name, source: seasonSrc } : field(null, seasonSrc),
    subtitle: { text: '', source: 'Kézzel írandó (a sztori, 1–2 sor)' },
    logo: logo(lg, teamId),
  };
  // one value map per column (owner 2026-12-10: every column has its own source, and a "last N games" column its own N)
  const car = careerMap(page);
  const seasonMaps = { season: null, seasonAll: null, prev: null, prevAll: null };
  if (P) seasonMaps.season = { map: Object.fromEntries(Object.keys(P.p).map(k => [k, P.p[k]])), label: seasonSrc, head: (() => { const m = Math.round(num(P.p['M.']) ?? 0); return m ? `${m} idei\nmeccs` : ''; })() };
  const sr = (table, back) => { const r = seasonRowMap(page, table, back); return r ? { map: r.map, label: `Hunbasket játékosoldal – ${r.label}${table === 'summary' ? ' (minden sorozat együtt)' : ' (alapszakasz)'}`, head: `${r.label}${table === 'summary' ? '\nösszes' : ''}\n(${Math.round(num(r.map['M.']) ?? 0)} meccs)` } : null; };
  // a season picked by hand (owner 2026-12-11): any season of the player page, regular season or all series together
  const pickSeason = (table, k) => { const lab = cfg.colSeason[k - 1] || pageSeasons(page).find(x => x !== pageSeason(page)); const r = lab ? seasonByLabel(page, table, lab) : null; return r ? { map: r.map, label: `Hunbasket játékosoldal – ${r.label}${table === 'summary' ? ' (minden sorozat együtt)' : ' (alapszakasz)'}`, head: `${r.label}${table === 'summary' ? '\nösszes' : ''}\n(${Math.round(num(r.map['M.']) ?? 0)} meccs)` } : null; };
  seasonMaps.seasonAll = sr('summary', 0); seasonMaps.prev = sr('regular', 1); seasonMaps.prevAll = sr('summary', 1);
  const colMap = k => {
    const kind = cfg.colSrc[k - 1];
    if (kind === 'manual') return null;
    if (kind === 'career') return car ? { map: car.map, label: 'Hunbasket játékosoldal – karrier (alapszakasz)', head: car.seasons.length ? `Karrier\n${car.seasons[0].slice(0, 4)}–${car.seasons.at(-1).slice(5)}` : 'Karrier' } : null;
    if (kind === 'last') { const n = cfg.colN[k - 1], m = lastGamesMap(page, n); return m ? { map: m, label: `Hunbasket játékosoldal – az utolsó ${m['M.']} meccs átlaga`, head: `Utolsó ${m['M.']}\nmeccs` } : null; }
    if (kind === 'wins' || kind === 'losses') { const m = resultGamesMap(page, kind === 'wins', store.allFixtures(lg), teamId); return m ? { map: m, label: `Hunbasket játékosoldal – a ${kind === 'wins' ? 'győzelmekben' : 'vereségekben'} (${m['M.']} meccs) mért átlag`, head: `${kind === 'wins' ? 'Győzelmekben' : 'Vereségekben'}\n(${m['M.']} meccs)` } : null; }
    if (kind === 'range') { const rg = gamesRange(page, cfg.colFrom[k - 1], cfg.colTo[k - 1]), m = rg.total ? rangeGamesMap(page, rg.from, rg.to) : null; return m ? { map: m, label: `Hunbasket játékosoldal – a(z) ${rg.from}.–${rg.to}. meccs átlaga (lejátszás sorrendben)`, head: `${rg.from}.–${rg.to}.\nmeccs` } : null; }
    if (kind === 'pick' || kind === 'pickAll') return pickSeason(kind === 'pick' ? 'regular' : 'summary', k);
    return seasonMaps[kind] || null;
  };
  const sample = tpl.elements.find(e => e.id === 'r0.c1');
  const rowSize = sample?.size || 96;
  const colInfo = Array.from({ length: n }, (_, i) => colMap(i + 1));
  for (let k = 1; k <= n; k++) {
    const kind = cfg.colSrc[k - 1], ci = colInfo[k - 1];
    v[`h${k}`] = ci ? { text: ci.head, source: ci.label } : { text: '', source: kind === 'manual' ? manual : 'Nincs adat ehhez a forráshoz ehhez a játékoshoz (kézzel írható)' };
  }
  cfg.rows.forEach((key, i) => {
    const r = PS_STATS[key];
    v[`r${i}.label`] = { text: r.label, source: 'Sor felirata (átírható)' };
    for (let k = 1; k <= n; k++) {
      const id = `r${i}.c${k}`, kind = cfg.colSrc[k - 1], ci = colInfo[k - 1], mp = ci?.map;
      if (!mp) { v[id] = { text: '', source: kind === 'manual' ? manual : 'Nincs adat ehhez a forráshoz' }; continue; }
      const x = num(mp[r.col]), src = ci.label;
      if (r.made) {
        const ms = num(mp[r.made]), at = num(mp[r.att]);
        if (ms !== null && at !== null) {
          const main = `${ms.toFixed(1)}/${at.toFixed(1)}`, pct = x === null ? '' : `(${x.toFixed(1)}%)`;
          const small = PS_SMALL * rowSize / 96;
          // the percentage: smaller, vertically centred on the figures, right after them
          v[id] = { text: main + pct, runs: [{ text: main }, ...(pct ? [{ text: pct, size: small, dy: -(rowSize - small) * 0.365 }] : [])], source: src };
        } else v[id] = field(null, src);
      } else if (r.pct) v[id] = field(x === null ? null : x.toFixed(1) + '%', src);
      else if (r.int) v[id] = field(x === null ? null : String(Math.round(x)), src);
      else v[id] = field(x === null ? null : x.toFixed(1), src);
    }
  }); 
  return v;
}

// ───────────────────────── roster (Keret) ─────────────────────────
const flagKey = f => { const m = String(f || '').match(/\/([a-z]{2})\.svg$/i); return m ? `flag/${m[1].toLowerCase()}` : ''; };
const idOf = url => (String(url || '').match(/\/([A-Z]\d+)\//) || [])[1] || null;

// Hunbasket writes "SURNAME Given Names" (the surname in capitals, accented capitals sometimes lower case: "HORVáTH Roland Péter").
const isSurnameWord = w => { const rest = w.slice(1).replace(/[áéíóöőúüű]/g, ''); return rest.length > 0 && rest === rest.toUpperCase(); };
export function parseName(full) {
  const w = String(full || '').trim().split(/\s+/).filter(Boolean);
  let k = 0;
  while (k < w.length && isSurnameWord(w[k])) k++;
  if (k === 0) k = 1; // no capitals: the first word is the surname
  if (k === w.length && w.length > 1) k = 1; // all capitals: first word = surname, the rest given names
  return { surname: w.slice(0, k).join(' '), given: w.slice(k) };
}
export const isForeign = p => !!p.nationality && p.nationality !== 'HUN' && p.nationality !== '-';
/** The way the designs write names: Hungarian players "SURNAME Given Given", foreign players "Given SURNAME" (first given name only). */
export function displayName(p) {
  const n = parseName(p.name);
  if (isForeign(p)) return [n.given[0], n.surname].filter(Boolean).join(' ');
  return [n.surname, ...n.given.slice(0, 2)].join(' ');
}
export function shortName(name) { return parseName(name).surname + ' ' + parseName(name).given.slice(0, 2).join(' '); }

/** Players of a team page in shirt-number order (the order of the page for equal numbers). */
/** The squad of a team page, sorted by jersey number. `numOv` ({playerKey: text}): the operator's own numbers (typed into a row's number field) win over the data and
 *  decide the order; such a player carries `numOwn: true`. The key is the player's page URL (name if there is none). */
/** The team page's players with their own numbers applied, sorted by number; `hide` = player keys the operator switched off (someone who left the team but is still on the Hunbasket page). */
export function rosterPlayers(store, lg, teamId, numOv = {}, hide = []) {
  const page = store.teamPage(lg, teamId);
  if (!page) return [];
  return page.roster.map((p, i) => {
    const key = `r|${p.url || p.name}`, ov = String(numOv?.[key] ?? '').trim();
    return { ...p, i, key, ...(ov !== '' ? { number: ov, numOwn: true } : {}) };
  }).filter(p => !(hide || []).includes(p.key)).sort((a, b) => (parseInt(a.number, 10) || 0) - (parseInt(b.number, 10) || 0) || a.i - b.i);
}

export function bindRoster(store, lg, teamId, tpl, photoIds = new Set(), numOv = {}, hide = [], ownPhotos = new Set()) {
  const page = store.teamPage(lg, teamId);
  const players = rosterPlayers(store, lg, teamId, numOv, hide), all = rosterPlayers(store, lg, teamId, numOv); // `all` = also the switched-off players (for the tick list)
  const src = 'Hunbasket csapatoldal (keret)';
  const grid = tpl.type === 'rostergrid';
  const v = { logo: logo(lg, teamId) };
  if (!page) return { values: v, players, all, missing: true };
  const head = page.coaches.find(x => /vezető/i.test(x.role)), assist = page.coaches.find(x => /másod|segéd/i.test(x.role));
  v['coach.label'] = { text: 'Vezetőedző:', source: 'Fix felirat a PSD-ből' };
  v['coach.name'] = head ? { text: head.name, source: src } : field(null, src);
  v['assist.label'] = { text: 'Segédedző:', source: 'Fix felirat a PSD-ből' };
  v['assist.name'] = assist ? { text: assist.name, source: src } : { text: '', source: 'Nincs adat (kézzel írható)' };
  v['assist2.name'] = { text: '', source: 'Kézzel írható' };
  if (!grid) {
    for (const [id, t] of [['hdr.num', '#'], ['hdr.name', 'NÉV'], ['hdr.pos', 'POSZT'], ['hdr.height', 'MAGASSÁG'], ['hdr.year', 'SZÜL. ÉV']]) v[id] = { text: t, source: 'Fix felirat a PSD-ből' };
  }
  const n = tpl.rosterN || players.length;
  for (let i = 0; i < n; i++) {
    const p = players[i];
    if (!p) { for (const e of tpl.elements) if (e.id.startsWith(`r${i}.`)) v[e.id] = e.type === 'image' ? { src: '' } : { text: '', source: 'Üres sor' }; continue; }
    v[`r${i}.num`] = p.numOwn ? { text: p.number, source: 'Kézzel megadott mezszám' } : field(p.number, src);
    const foreign = isForeign(p);
    v[`r${i}.flag`] = { src: foreign ? flagKey(p.flag) : '', source: foreign ? `Zászló (${p.nationality})` : 'Magyar játékos: nincs zászló' };
    const h = p.height ? String(p.height).replace(/\s*cm/i, ' cm') : null;
    if (grid) {
      const n = parseName(p.name);
      v[`r${i}.last`] = field(withCaptain(n.surname, numOv, p.key), src);
      v[`r${i}.first`] = { text: (isForeign(p) ? n.given.slice(0, 1) : n.given.slice(0, 2)).join(' '), source: src };
      v[`r${i}.info`] = { text: [p.position, h].filter(Boolean).join(' · '), source: src };
      const id = idOf(p.url);
      const has = !!(id && photoIds && photoIds.has(id)), own = !has && ownPhotos.has(p.key); // owner 2026-12-19: the operator's own photo fills a player who has none
      v[`r${i}.photo`] = own ? { src: `upload/rp:${p.key}`, source: 'Feltöltött fotó' } : { src: has ? `photo/${id}` : 'photo/none', source: has ? 'Hunbasket fotó' : 'Nincs fotó (helyőrző)' };
    } else {
      v[`r${i}.name`] = field(withCaptain(displayName(p), numOv, p.key), src);
      v[`r${i}.pos`] = field(p.position, src);
      v[`r${i}.height`] = field(h, src);
      v[`r${i}.year`] = field(p.birth_year, src);
    }
  }
  const noPhoto = grid ? all.filter(p => { const id = idOf(p.url); return !(id && photoIds && photoIds.has(id)); }).map(p => p.key) : [];
  return { values: v, players, all, noPhoto, missing: false };
}


// ───────────────────────── form (last five games) ─────────────────────────
/** One row per team id: the last five played games (NB I/A and European), oldest left, the latest right. */
export function bindForm(store, lg, teamIds) {
  const v = { strip: trio(lg) };
  const src = 'Hunbasket menetrend / eredmények (idei meccsek)';
  teamIds.forEach((teamId, r) => {
    const k = `t${r}`;
    v[`${k}.logo`] = teamId ? logo(lg, teamId) : { src: '' };
    const games = teamId ? store.playedGames(lg, teamId).slice(-5) : [];
    for (let i = 0; i < 5; i++) {
      const m = games[i - (5 - games.length)]; // right-aligned: with fewer games the left columns stay empty
      const e = ['badge', 'logo', 'name', 'score'].map(x => `${k}.g${i}.${x}`);
      if (!m) { v[e[0]] = { src: '' }; v[e[1]] = { src: '' }; v[e[2]] = { text: '', source: 'Nincs ennyi lejátszott meccs' }; v[e[3]] = { text: '', source: 'Nincs ennyi lejátszott meccs' }; continue; }
      const home = m.homeId === teamId, own = home ? m.score.home : m.score.away, opp = home ? m.score.away : m.score.home;
      const oppId = home ? m.awayId : m.homeId, oppName = home ? m.away : m.home;
      v[e[0]] = { src: own > opp ? 'form/win' : 'form/loss', source: own > opp ? 'Győzelem' : 'Vereség' };
      const compLogo = !oppId && m.compKey; // a foreign opponent has no club crest: the competition's logo stands in (owner 2026-12-10)
      v[e[1]] = oppId ? logo(lg, oppId) : compLogo ? { src: m.compKey, source: `A sorozat logója (${m.competition || m.compKey}) – nincs logó a(z) ${oppName} csapathoz` } : { src: '', source: 'Nincs logó ehhez a csapathoz' };
      v[e[2]] = { text: oppId ? '' : String(oppName || '').split(' ').slice(0, 2).join(' '), source: oppId ? 'Van logó' : compLogo ? `${oppName} (a neve a sorozat logója fölött áll)` : `${oppName} (nincs logó)` }; // the name stays on the competition logo as before (owner 2026-12-10)
      v[e[3]] = { text: `${home ? '' : '@ '}${own}–${opp}`, source: `${src}${home ? ' – hazai' : ' – idegenbeli (@)'}${m.cup ? ' – kupa/európai' : ''}` };
    }
  });
  return v;
}

// ───────────────────────── youth: the season of a team (owner 2026-12-30) ─────────────────────────
/** The played games of a youth team by phase, in the order of the season; `vsFinal` marks an opponent that is qualified for the final too. */
export function seasonGames(store, lg, teamId) {
  const by = new Map();
  for (const m of store.teamFixtures(lg, teamId)) {
    if (!m.score || !m.youth) continue;
    const key = m.youth.ph || m.round || '', own = m.homeId === teamId;
    (by.get(key) || by.set(key, { name: key, pi: m.youth.pi ?? 0, games: [] }).get(key)).games.push({ m, own: own ? m.score.home : m.score.away, opp: own ? m.score.away : m.score.home, home: own, oppId: own ? m.awayId : m.homeId, oppName: own ? m.away : m.home });
  }
  const phases = [...by.values()].sort((a, b) => a.pi - b.pi);
  phases.forEach(p => p.games.sort((a, b) => (a.m.date || '').localeCompare(b.m.date || '') || a.m.idx - b.m.idx));
  return phases;
}
export function bindSeasonResults(store, lg, teamId, max = 7) {
  const SRC = 'Hunbasket / MKOSZ – a szezon összes meccse', all = seasonGames(store, lg, teamId), phases = all.slice(-max), c = club(lg, teamId), v = {};
  const fin = store.clubs(lg).filter(x => x.finalist);
  const rec = g => { const w = g.filter(x => x.own > x.opp).length; return { w, l: g.filter(x => x.own < x.opp).length }; };
  const flat = all.flatMap(p => p.games), r = rec(flat), fe = rec(flat.filter(x => fin.some(f => f.id === x.oppId) && x.oppId !== teamId));
  const st = store.standing(lg, teamId);
  v.logo = logo(lg, teamId);
  v.name = { text: c?.intro || c?.official || '', source: SRC };
  v.qual = st?.group && st.rank != null ? { text: `${st.group} ${st.rank}. hely`, source: 'MKOSZ – a döntő előtti utolsó csoport' } : field(null, 'MKOSZ', { note: 'Nem található, melyik csoportból jutott be.' });
  v['rec.label'] = { text: 'EGÉSZ SZEZON', source: 'Fix felirat' };
  v['rec.val'] = flat.length ? { text: `${r.w}–${r.l}`, source: SRC } : field(null, SRC, { note: 'Nincs lejátszott meccs.' });
  v['fe.label'] = { text: 'A DÖNTŐ MEZŐNYE ELLEN', source: 'Fix felirat' };
  v['fe.val'] = fin.length >= 8 ? { text: `${fe.w}–${fe.l}`, source: SRC } : { text: 'MÉG NEM ISMERT', source: 'A döntő mezőnye még nincs meg (nincs kitalálva)', color: '#c9c9c9' };
  phases.forEach((p, ci) => {
    v[`p${ci}.head`] = { text: p.name, source: SRC };
    p.games.forEach((g, ri) => {
      const k = `p${ci}.r${ri}`, win = g.own > g.opp;
      v[`${k}.logo`] = g.oppId ? logo(lg, g.oppId) : { src: '', source: `${g.oppName} (nincs logó)` };
      v[`${k}.score`] = { text: `${g.home ? '' : '@ '}${g.own}–${g.opp}`, source: `${SRC}${g.home ? ' – hazai' : ' – idegenbeli (@)'}`, color: win ? '#1fbf1b' : '#ef4036' };
    });
  });
  return { values: v, phases };
}

// ───────────────────────── youth: the medal history (owner 2026-12-30) ─────────────────────────
const HIST_SRC = 'MKOSZ – a korábbi szezonok döntői (data/youth_history_*.json)';
const histLogo = id => ({ src: `hist/${id}`, source: HIST_SRC });
const MEDAL_COLOR = { 1: '#f4c542', 2: '#d4d4d4', 3: '#d9954a' };
/** Medal table of the competition: gold / silver / bronze of the past seasons with the final's and the bronze game's score (a season without a read final says why). */
export function bindMedalHistory(store, lg, max = 10) {
  const hist = store.youthHistory, comp = store.youthComp, rows = hist ? medalRows(hist, max) : [], v = {};
  const T = (text, extra = {}) => ({ text, source: HIST_SRC, ...extra });
  v.title = T('Éremtáblázat – elmúlt 10 év'); v.sub = T(comp?.label || '');
  v['hdr.season'] = T('SZEZON'); v['hdr.gold'] = T('ARANY'); v['hdr.silver'] = T('EZÜST'); v['hdr.bronze'] = T('BRONZ');
  rows.forEach((r, i) => {
    v[`r${i}.season`] = T(r.label); v[`r${i}.note`] = T(r.reason);
    for (const k of ['gold', 'silver', 'bronze']) {
      const m = r[k];
      v[`r${i}.${k}.logo`] = m ? histLogo(m.id) : { src: '' };
      v[`r${i}.${k}.name`] = T(m ? (m.name || String(m.id)) : '');
    }
    v[`r${i}.gold.score`] = T(r.finalScore ? `DÖNTŐ ${r.finalScore}` : '');
    v[`r${i}.bronze.score`] = T(r.bronzeScore ? `BRONZMECCS ${r.bronzeScore}` : '');
  });
  return { values: v, rows };
}
/** One CLUB's final place in each past season, oldest → newest (owner 2026-12-30): the A and the B team together, a renamed forerunner through `store.youthLineage.aliases`; places 1–8 = the A final,
 *  9–16 = the B final (its 5th place = 13th in the country). `teamId` is the studio club id (y<site id>) of the picked team. */
export function bindTeamHistory(store, lg, teamId) {
  const hist = store.youthHistory, comp = store.youthComp, aliases = store.youthLineage?.aliases || {}, c = club(lg, teamId);
  const key = clubKey(c?.official || c?.short || '', aliases), strip = hist ? clubStrip(hist, key, aliases) : [], tot = clubTotals(strip), v = {};
  const T = (text, extra = {}) => ({ text, source: HIST_SRC, ...extra });
  v.logo = logo(lg, teamId);
  v.name = T(baseName(c?.intro || c?.official || ''));
  v.sub = T(comp?.label ? `${comp.label} – helyezések az elmúlt szezonokban` : '');
  v['tot.label'] = T('A-DÖNTŐK · ÉRMEK');
  v['tot.val'] = strip.length ? T(`${tot.finals}/${tot.seasons} · ${tot.medals}`) : field(null, HIST_SRC, { note: 'Nincs előzmény-adat ehhez a bajnoksághoz.' });
  for (let i = 0; i < 10; i++) {
    const x = strip[i - (10 - strip.length)];
    if (!x) { for (const k of ['season', 'pos', 'note', 'extra']) v[`c${i}.${k}`] = T(''); continue; }
    v[`c${i}.season`] = T(shortSeason(x.key)); v[`c${i}.extra`] = T('');
    // the Covid year: a red X (owner 2026-12-30)
    if (!x.readable) { v[`c${i}.pos`] = x.status === 'covid' ? T('X', { color: '#ef4036' }) : T('?', { color: '#8a8a8a' }); v[`c${i}.note`] = T(x.status === 'covid' ? 'COVID' : 'NEM OLVASHATÓ'); continue; }
    if (x.pos != null) {
      v[`c${i}.pos`] = T(`${x.pos}.`, { color: MEDAL_COLOR[x.pos] || '#ffffff' });
      v[`c${i}.note`] = T(x.kind === 'B' ? 'B-DÖNTŐ' : ({ 1: 'BAJNOK', 2: 'EZÜST', 3: 'BRONZ' })[x.pos] || 'A-DÖNTŐ');
      if (x.others[0]?.pos != null) v[`c${i}.extra`] = T(`${x.others[0].letter || 'MÁSIK'} CSAPAT: ${x.others[0].pos}.`);
    } else if (x.inA) { v[`c${i}.pos`] = T('7–8.', { color: '#ffffff' }); v[`c${i}.note`] = T('A-DÖNTŐ'); }
    else if (x.inB) { v[`c${i}.pos`] = T('9–16.', { color: '#ffffff' }); v[`c${i}.note`] = T('B-DÖNTŐ'); }
    else { v[`c${i}.pos`] = T('–', { color: '#8a8a8a' }); v[`c${i}.note`] = T('NEM VOLT A DÖNTŐBEN'); }
  }
  return { values: v, strip };
}

// ───────────────────────── youth: All Star five and MVP (owner 2026-12-29/30) ─────────────────────────
const AS_SRC = 'MKOSZ élő box score (netcasting) – a döntő meccsei, VAL';
const fmtPts = n => `${(Math.round(n * 10) / 10).toFixed(1).replace('.', ',')}`;
/** The seasons of the stored All Star data, newest first (the season chooser). */
export const allStarSeasons = doc => Object.keys(doc?.seasons || {}).sort().reverse().map(k => ({ key: k, label: doc.seasons[k].label || shortSeason(k) }));
/** Games of one stored season (or of the live page's own list). */
const asSeason = (doc, key) => doc?.seasons?.[key] || doc?.seasons?.[allStarSeasons(doc)[0]?.key] || null;
const asGames = (doc, key) => asSeason(doc, key)?.games || [];
/** The number of games the tournament had: the stored ones plus the played games whose box score the site never had (then the standing is NOT final). */
const asTotal = (doc, key, games) => games.length + (asSeason(doc, key)?.missing?.length || 0);
export function bindAllStar(store, lg, key, opts = {}) {
  const doc = store.youthAllstar, comp = store.youthComp, games = opts.games || asGames(doc, key), sum = summary(games, { total: opts.total ?? asTotal(doc, key, games) }), v = {};
  const T = (text, extra = {}) => ({ text, source: AS_SRC, ...extra });
  const label = opts.label || doc?.seasons?.[key]?.label || '';
  v.title = T('All Star ötös'); v.sub = T([comp?.label, label].filter(Boolean).join(' · '));
  v.foot = T(sum.games.started ? `${statusLine(sum)} · a pont: a meccsenkénti VAL súlyozott összege (elődöntő, bronzmeccs ×1,25; döntő ×1,5)` : statusLine(sum));
  for (let r = 0; r < 5; r++) {
    const row = sum.five[r];
    v[`r${r}.rank`] = T(row ? `${r + 1}.` : ''); v[`r${r}.logo`] = row ? histLogo(row.player.teamId) : { src: '' };
    v[`r${r}.name`] = T(row?.player.name || ''); v[`r${r}.team`] = T(row?.player.teamName || '');
    v[`r${r}.pts`] = T(row ? fmtPts(row.player.points) : ''); v[`r${r}.tag`] = T(row ? rowTag(sum, row) : '');
  }
  return { values: v, sum };
}
export function bindMvp(store, lg, key, opts = {}) {
  const doc = store.youthAllstar, games = opts.games || asGames(doc, key), sum = summary(games, { total: opts.total ?? asTotal(doc, key, games) }), m = sum.mvp, v = {};
  const T = (text, extra = {}) => ({ text, source: AS_SRC, ...extra });
  v.logo = m ? histLogo(m.player.teamId) : { src: '' };
  v.label = T(m ? (m.final ? 'A DÖNTŐ MVP-JE' : 'A DÖNTŐ MVP-JE – ÁLLÁS MOST') : '');
  v.name = T(m?.player.name || ''); v.team = T(m?.player.teamName || '');
  v.line = T(m ? `${m.pts} PONT · A DÖNTŐ: ${m.score[0]}–${m.score[1]}` : '');
  v.val = T(m ? String(m.val) : ''); v['val.label'] = T(m ? 'VAL' : '');
  return { values: v, sum };
}

// ───────────────────────── Magyar Kupa kisokos (owner 2026-12-19) ─────────────────────────
/** Splits a condition into at most two lines at a space near the middle (the cell is two lines high); a short text stays on one line. */
function cqLines(text, max = 36) {
  const t = String(text || '').trim();
  if (t.length <= max) return [t, ''];
  const words = t.split(' '); let a = '';
  for (const w of words) { if ((a + ' ' + w).trim().length > Math.ceil(t.length / 2) + 6 && a) break; a = (a + ' ' + w).trim(); }
  return [a, t.slice(a.length).trim()];
}
/** The federation's table of conditions per club; a club that has qualified (kupaqual.js: the round's results or the operator's entries) gets a green name and a big *. */
export function bindCupQual(store, lg, opts = {}) {
  const cfg = store.league(lg).kupaq, order = (cfg?.order || Object.keys(cfg?.teams || {})).filter(id => cfg?.teams?.[id]).slice(0, CQ_PANEL.max), n = order.length, v = {};
  const { x, y, w, pad, head, colHead, row, foot } = CQ_PANEL, SRC = 'Magyar Kupa kisokos (kézzel vezetett feltételek, data/kupa_qualification_*.json) + a forduló eredményei';
  const st = n ? kupaStatus(cfg, store.league(lg).fixtures, opts.manual || {}) : {}, h = cqHeight(n);
  v.panel = n ? { geom: { box: [x + w / 2, y + h / 2, w, h] } } : { visible: false };
  v.strip = n ? trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }) : trio(lg, { visible: false });
  const T = (text, extra = {}) => ({ text, source: SRC, ...extra });
  v.title = T(n ? String(cfg.title || 'Magyar Kupa – kisokos') : ''); v.subtitle = T(n ? String(cfg.subtitle || '') : '');
  v['hdr.team'] = T(n ? 'Csapat' : ''); v['hdr.win'] = T(n ? 'Győzelem esetén' : ''); v['hdr.loss'] = T(n ? 'Vereség esetén' : '');
  let anyIn = false;
  for (let r = 0; r < CQ_PANEL.max; r++) {
    const id = order[r];
    for (const k of ['name', 'star', 'win1', 'win2', 'loss1', 'loss2']) v[`r${r}.${k}`] = T('');
    v[`r${r}.logo`] = id ? logo(lg, id) : { src: '' };
    if (!id) continue;
    const c = club(lg, id), rule = cfg.teams[id], s = st[id], isIn = s?.state === 'in';
    anyIn = anyIn || isIn;
    v[`r${r}.name`] = T((c.short || c.official || id).toUpperCase(), isIn ? { color: WIN, source: 'Bejutott (a feltételek és a forduló eredményei alapján)' } : {});
    if (isIn) v[`r${r}.star`] = T('*', { color: WIN, source: 'Bejutott' });
    const [w1, w2] = cqLines(rule.winText), [l1, l2] = cqLines(rule.lossText);
    v[`r${r}.win1`] = T(w1); v[`r${r}.win2`] = T(w2); v[`r${r}.loss1`] = T(l1); v[`r${r}.loss2`] = T(l2);
  }
  v.foot = T(n ? (anyIn ? '* = bejutott a Magyar Kupába' : '') : '', { geom: { y: y + h - pad - foot / 2 + 0.3715 * 22 + 4 } });
  return v;
}

// ───────────────────────── next five games (owner 2026-12-19) ─────────────────────────
/** One row per team id: the next five games (NB I/A, cups and European), soonest on the left: the opponent's logo (a foreign one: its name over the competition's logo, as in the form graphic), the date and the time. Nothing is invented: no time = empty. */
export function bindNextFive(store, lg, teamIds, skip = null) { // skip = the covered match: not one of the five (owner 2026-12-20)
  const v = { strip: trio(lg) };
  const src = 'Hunbasket menetrend + kupa-/európai meccsek';
  teamIds.forEach((teamId, r) => {
    const k = `t${r}`;
    v[`${k}.logo`] = teamId ? logo(lg, teamId) : { src: '' };
    const games = teamId ? store.nextGames(lg, teamId, 5, skip) : [];
    for (let i = 0; i < 5; i++) {
      const m = games[i], e = ['logo', 'name', 'date', 'time'].map(x => `${k}.g${i}.${x}`);
      if (!m) { v[e[0]] = { src: '' }; v[e[1]] = { text: '', source: 'Nincs ennyi következő meccs az adatokban' }; v[e[2]] = { text: '', source: 'Nincs ennyi következő meccs az adatokban' }; v[e[3]] = { text: '', source: 'Nincs ennyi következő meccs az adatokban' }; continue; }
      const home = m.homeId === teamId, oppId = home ? m.awayId : m.homeId, oppName = home ? m.away : m.home, compLogo = !oppId && m.compKey;
      v[e[0]] = oppId ? logo(lg, oppId) : compLogo ? { src: m.compKey, source: `A sorozat logója (${m.competition || m.compKey}) – nincs logó a(z) ${oppName} csapathoz` } : { src: '', source: 'Nincs logó ehhez a csapathoz' };
      v[e[1]] = { text: oppId ? '' : String(oppName || '').split(' ').slice(0, 2).join(' '), source: oppId ? 'Van logó' : compLogo ? `${oppName} (a neve a sorozat logója fölött áll)` : `${oppName} (nincs logó)` };
      v[e[2]] = { text: `${home ? '' : '@ '}${m.dateText || (m.date ? m.date.slice(5).replace('-', '.') + '.' : '')}`, source: `${src}${home ? ' – hazai' : ' – idegenbeli (@)'}${m.cup ? ' – kupa/európai' : ''}` };
      v[e[3]] = { text: m.time || '', source: m.time ? src : 'Az időpont még nincs az adatokban', ...(m.time ? {} : { missing: true }) };
    }
  });
  return v;
}

// ───────────────────────── head to head ─────────────────────────
/** The last meetings of the two clubs of a match (newest on top, up to 6): date, badges, score. The score is coloured from the point of view of
 *  the match's HOME team (green = it won that meeting, red = it lost); the panel is exactly as tall as the list. Nothing is invented. */
const H2H_COMP_LABEL = { playoff: 'Playoff', playout: 'Play-out', cup: 'Magyar Kupa' };
/** A club's crest in a head-to-head row: the crest it had on the day of that game (CSATA Ludovika before the summer of 2025). */
function h2hLogo(lg, id, date) {
  const key = logoKeyFor(lg, id, date), former = key !== `${lg}/${id}`;
  return { src: key, source: former ? `${FORMER_LOGOS[lg][id].find(x => key.endsWith('/' + x.key)).label} logó (a ${date.slice(0, 4)}-es meccs idején)` : 'Logó a "logók 26-27" PSD-ből' };
}
export function bindH2H(store, lg, homeId, awayId, rows = H2H_PANEL.rows) {
  const v = {}, games = homeId && awayId ? store.h2hGames(lg, homeId, awayId) : [];
  const src = 'Hunbasket (2020/21-től) + az idei menetrend';
  const { x, y, w, row, pad } = H2H_PANEL, n = Math.min(rows, games.length), h = pad * 2 + row * n;
  v.panel = n ? { geom: { box: [x + w / 2, y + h / 2, w, h] } } : { visible: false };
  v.strip = n ? trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }) : trio(lg, { visible: false });
  for (let r = 0; r < rows; r++) {
    const g = games[r], e = ['date', 'home', 'away', 'score'].map(k => `h${r}.${k}`);
    if (!g) { v[e[0]] = { text: '', source: 'Nincs ennyi korábbi meccs az adatokban' }; v[e[1]] = { src: '' }; v[e[2]] = { src: '' }; v[e[3]] = { text: '' }; continue; }
    const own = g.homeId === homeId ? g.home : g.away, opp = g.homeId === homeId ? g.away : g.home;
    const comp = H2H_COMP_LABEL[g.comp] || ''; // regular season: no label (owner 2026-11-24)
    v[e[0]] = { text: g.date.replace(/-/g, '.') + '.', source: `${src}${g.season ? ' – ' + g.season : ''}`, ...(comp ? { geom: { y: y + pad + row * r + row / 2 + 0.3715 * 34 - H2H_COMP_LIFT } } : {}) };
    v[`h${r}.comp`] = { text: comp ? `(${comp})` : '', source: `Hunbasket – a meccs oldala (${g.comp === 'playoff' ? '…_ply' : g.comp === 'playout' ? '…_plo / …_plya' : g.comp === 'cup' ? '…_cup' : 'alapszakasz'})` };
    v[e[1]] = h2hLogo(lg, g.homeId, g.date); v[e[2]] = h2hLogo(lg, g.awayId, g.date);
    v[e[3]] = { text: `${g.home}–${g.away}`, color: own > opp ? WIN : own < opp ? RED : WHITE_TXT, source: `${src} – ${own > opp ? 'a mérkőzés hazai csapatának győzelme' : own < opp ? 'a mérkőzés hazai csapatának veresége' : 'döntetlen'}` };
  }
  return v;
}

// ───────────────────────── Magyar Kupa (the pairings of one cup round, owner 2026-12-18) ─────────────────────────
/** The pairings of one round of the hand-kept Magyar Kupa file (data/magyar_kupa_<league>.json): the home team (better standing after round 11) on the left, seeds, crests, score or a dash, the exact day / time only when entered (never invented). Returns { values, round, ties }. */
export function bindCupDraw(store, lg, roundKey = '') {
  const v = {}, kupa = store.league(lg).kupa, rounds = (kupa?.rounds || []).filter(r => (r.ties || []).length), round = rounds.find(r => r.key === roundKey) || rounds[0] || null;
  const { x, y, w, pad, row, max } = CD_PANEL, ties = (round?.ties || []).slice(0, max), n = ties.length, h = cdHeight(n), src = 'Magyar Kupa párosítások (kézzel vezetett fájl, a tulajdonos megadta)';
  v.panel = n ? { geom: { box: [x + w / 2, y + h / 2, w, h] } } : { visible: false };
  v.strip = n ? trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }) : trio(lg, { visible: false });
  if (!round) return { values: v, round: null, ties: [] };
  v.round = { text: round.name.toLocaleUpperCase('hu'), source: src };
  v.window = { text: windowText(round.from, round.to) || '', source: src };
  v.foot = { text: 'Az első helyen álló a pályaválasztó: az alapszakasz 11 forduló utáni jobb helyezettje (a név előtti szám).', source: 'A tulajdonos szabálya' };
  const nm = (id, fallback) => (id && club(lg, id) ? club(lg, id).short : fallback).toLocaleUpperCase('hu'), day = d => (d ? d.slice(5).replace('-', '.') + '.' : '');
  for (let r = 0; r < max; r++) {
    const t = ties[r];
    if (!t) { for (const k of ['hseed', 'hname', 'mid', 'when', 'aname', 'aseed']) v[`r${r}.${k}`] = { text: '' }; v[`r${r}.hlogo`] = { src: '' }; v[`r${r}.alogo`] = { src: '' }; continue; }
    v[`r${r}.hseed`] = { text: t.homeSeed != null ? String(t.homeSeed) : '', source: src }; v[`r${r}.aseed`] = { text: t.awaySeed != null ? String(t.awaySeed) : '', source: src };
    v[`r${r}.hname`] = { text: nm(t.homeId, t.home), source: src }; v[`r${r}.aname`] = { text: nm(t.awayId, t.away), source: src };
    v[`r${r}.hlogo`] = t.homeId ? logo(lg, t.homeId) : { src: '', source: 'A klub logója nem található' }; v[`r${r}.alogo`] = t.awayId ? logo(lg, t.awayId) : { src: '', source: 'A klub logója nem található' };
    v[`r${r}.mid`] = { text: t.score ? `${t.score.home}–${t.score.away}` : '–', source: t.score ? src : 'Még nincs eredmény' };
    v[`r${r}.when`] = { text: [day(t.date), t.time].filter(Boolean).join(' '), source: t.date ? src : 'A pontos nap és idő még nincs megadva (nem találgatunk)' };
  }
  return { values: v, round, ties };
}


// ───────────────────────── Magyar Kupa – ágrajz (owner 2026-12-31) ─────────────────────────
/** The bracket of the hand-kept cup file: quarter-final ties in bracket order (ties 1+2 and 3+4 meet), the semi-finals = round `f4` (its two ties, in the same order) and the final = round `final` (one tie).
 *  A team steps on only from an ENTERED score (never guessed). Returns every card: { q0..q7, s0..s3, f0, f1, w } → { team: {id, name, seed} | null, pts: number | null }. */
export function cupBracketSlots(kupa) {
  const rounds = kupa?.rounds || [], qf = rounds.find(r => r.key === 'qf')?.ties || [], sf = rounds.find(r => r.key === 'f4')?.ties || [], fin = (rounds.find(r => r.key === 'final')?.ties || [])[0] || null;
  const side = (t, home) => (t ? { id: home ? t.homeId : t.awayId, name: home ? t.home : t.away, seed: home ? t.homeSeed : t.awaySeed } : null);
  const won = t => (t?.score && t.score.home !== t.score.away ? side(t, t.score.home > t.score.away) : null);
  const pts = (t, home) => (t?.score ? (home ? t.score.home : t.score.away) : null);
  const tieOf = (list, team) => (team ? list.find(t => t && (t.homeId === team.id || t.awayId === team.id)) : null);
  const ptsOf = (list, team) => { const t = tieOf(list, team); return t ? pts(t, t.homeId === team.id) : null; };
  const out = {};
  for (let k = 0; k < 8; k++) { const t = qf[k >> 1]; out[`q${k}`] = { team: side(t, k % 2 === 0), pts: pts(t, k % 2 === 0) }; }
  for (let k = 0; k < 4; k++) { const team = won(qf[k]); out[`s${k}`] = { team, pts: ptsOf(sf, team) }; }
  const w0 = won(tieOf(sf, out.s0.team) || null), w1 = won(tieOf(sf, out.s2.team) || null); // the winner of the semi-final of each half
  out.f0 = { team: w0, pts: ptsOf(fin ? [fin] : [], w0) }; out.f1 = { team: w1, pts: ptsOf(fin ? [fin] : [], w1) };
  const champ = won(fin); out.w = { team: champ, pts: null };
  return out;
}
/** The bracket graphic: cards, seeds, crests, names, points; empty cards stay empty. Returns { values, slots, n } (n = quarter-final ties known). */
export function bindCupBracket(store, lg) {
  const v = {}, kupa = store.league(lg).kupa, slots = cupBracketSlots(kupa), n = (kupa?.rounds || []).find(r => r.key === 'qf')?.ties?.length || 0;
  const src = 'Magyar Kupa párosítások és eredmények (kézzel vezetett fájl, a tulajdonos megadta)', f4 = (kupa?.rounds || []).find(r => r.key === 'f4');
  const nm = (id, fallback) => (id && club(lg, id) ? club(lg, id).short : fallback || '').toLocaleUpperCase('hu');
  for (const [sid, s] of Object.entries(slots)) {
    const t = s.team;
    v[`${sid}.seed`] = { text: t?.seed != null ? String(t.seed) : '', source: src };
    v[`${sid}.name`] = { text: t ? nm(t.id, t.name) : '', source: t ? src : 'A csapat még nem ismert (az előző kör eredményéből jön)' };
    v[`${sid}.logo`] = t?.id ? logo(lg, t.id) : { src: '' };
    v[`${sid}.pts`] = { text: s.pts != null ? String(s.pts) : '', source: s.pts != null ? src : 'Még nincs eredmény' };
    if (sid === 'w') v['w.pts'] = { text: '' };
  }
  const qfTies = (kupa?.rounds || []).find(r => r.key === 'qf')?.ties || [], day = d => (d ? d.slice(5).replace('-', '.') + '.' : '');
  for (let k = 0; k < 4; k++) { const t = qfTies[k]; v[`t${k}.when`] = { text: t ? [day(t.date), t.time].filter(Boolean).join(' ') : '', source: t?.date ? src : 'A pontos nap és idő még nincs megadva (nem találgatunk)' }; }
  const ct = kupa?.title || (CUP_TITLES[lg] || []).join(' '); // the file's own "title" (the official name the owner gave) wins over the intro's two lines
  if (ct) v.title = { text: ct.toLocaleUpperCase('hu'), source: kupa?.title ? 'A kupa hivatalos neve (a kézzel vezetett fájl „title” mezője)' : 'A kupa neve (CUP_TITLES)' };
  const { x, y, w, h } = CB;
  v.strip = trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } });
  const season = kupa?.season ? `${kupa.season} · ÁGRAJZ` : 'ÁGRAJZ';
  v.sub = { text: season, source: src };
  v.foot = { text: f4?.from ? `Final Four: ${windowText(f4.from, f4.to) || ''}` : '', source: src };
  return { values: v, slots, n };
}

// ───────────────────────── Magyar Kupa – korábbi győztesek (owner 2026-12-26) ─────────────────────────
/** The former winners of the cup (hand-kept data/magyar_kupa_winners_<league>.json, newest first): year + club per row; the panel and the row pitch follow the number of rows, so nothing is cut off. */
export function bindCupWinners(store, lg) {
  const v = {}, kw = store.league(lg).kupaw, rows = (kw?.winners || []).slice(0, CW_PANEL.max), n = rows.length, src = 'Magyar Kupa korábbi győztesei (kézzel vezetett fájl, a tulajdonos ellenőrizte)';
  const { x, y, w, pad, head } = CW_PANEL, h = cwHeight(n), p = cwPitch(n), size = Math.min(38, Math.round(p * 0.76)), p0 = cwPitch(13);
  v.panel = n ? { geom: { box: [x + w / 2, y + h / 2, w, h] } } : { visible: false };
  v.strip = n ? trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }) : trio(lg, { visible: false });
  v.title = { text: (kw?.title || '').toLocaleUpperCase('hu'), source: src };
  // the cup's own picture (the men's wandering trophy, owner 2026-12-26) at the right, as tall as the rows; the names keep clear of it. The women's trophy (owner 2026-12-31) the same way; each picture keeps its own proportions.
  const trophy = n > 0, rowsTop = y + pad + head, rowsH = h - pad - CW_PANEL.foot - head - pad, th = Math.min(720, rowsH + 40), tw = th * (lg === 'men' ? 230 / 721 : 188 / 721);
  v.trophy = trophy ? { src: `cup/trophy-${lg === 'men' ? 'men' : 'women'}`, source: lg === 'men' ? 'A Zsíros Tibor Férfi Magyar Kupa vándorserlege (a tulajdonos képe)' : 'A női Magyar Kupa serlege (a tulajdonos képe)', geom: { box: [x + w - pad - tw / 2 - 2, rowsTop + rowsH / 2, tw, th] } } : { src: '', visible: false, source: 'Ehhez a kupához még nincs serleg-kép' };
  const nameW = w - pad * 2 - 140 - (trophy ? tw + 16 : 0);
  for (let r = 0; r < CW_PANEL.max; r++) {
    const R = rows[r];
    if (!R) { v[`r${r}.year`] = { text: '' }; v[`r${r}.name`] = { text: '' }; continue; }
    const cy = y + pad + head + p * r + p / 2, geom = { size, y: cy + 0.3715 * size }; // the middle line of a row stays on the row's centre
    v[`r${r}.year`] = { text: String(R.year), source: src, geom }; v[`r${r}.name`] = { text: R.name, source: src, geom: { ...geom, maxWidth: nameW } };
  }
  return { values: v, rows, n, pitch: p, size, base: p0 };
}

// ───────────────────────── head-to-head mini table (Egymás elleni tabella) ─────────────────────────
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
/** The mini table of the chosen clubs (2–6): order by wins, ties by the owner's rule (see tiebreak.js). Returns the values; `info` carries the table for the notices. */
export function bindTiebreak(store, lg, ids, kupa = null) {
  const v = {}, { x, y, pad, head, row, max } = TB_PANEL, chosen = [...new Set(ids || [])].filter(Boolean).slice(0, max), n = chosen.length;
  const SRC = 'Hunbasket tabella + az idei menetrend (lejátszott meccsek)';
  const { rows } = miniTable(store.league(lg).fixtures, chosen, id => store.standing(lg, id));
  const kupaSt = kupa && store.league(lg).kupaq?.teams ? kupaStatus(store.league(lg).kupaq, store.league(lg).fixtures, kupa.manual || {}) : null, anyIn = !!kupaSt && rows.some(r => kupaSt[r.id]?.state === 'in');
  const w = tbWidth(n), h = tbHeight(n);
  v.panel = n ? { geom: { box: [x + w / 2, y + h / 2, w, h] } } : { visible: false };
  v.strip = n ? trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }) : trio(lg, { visible: false });
  const T = (text, extra = {}) => ({ text, source: SRC, ...extra });
  v['hdr.wl'] = n ? T('GY–V') : T(''); v['hdr.h2h'] = n ? T('MINI TABELLA') : T(''); v['hdr.all'] = n ? T('ÖSSZ. +/-') : T('');
  for (let j = 0; j < max; j++) v[`hc${j}.logo`] = rows[j] ? logo(lg, rows[j].id) : { src: '' };
  const colId = rows.map(r => r.id);
  for (let r = 0; r < max; r++) {
    const R = rows[r];
    for (const k of ['rank', 'name', 'wl', 'h2h', 'all', 'star']) v[`r${r}.${k}`] = T('');
    v[`r${r}.logo`] = R ? logo(lg, R.id) : { src: '' };
    for (let j = 0; j < max; j++) for (let k = 0; k < 2; k++) v[`r${r}.c${j}.${k}`] = T('');
    if (!R) continue;
    const c = club(lg, R.id);
    v[`r${r}.rank`] = T(String(r + 1), { source: 'A mini tabella sorrendje (győzelem, majd a döntő szabály)' });
    v[`r${r}.name`] = T((c.short || c.official || R.id).toUpperCase());
    if (kupaSt?.[R.id]?.state === 'in') { v[`r${r}.name`] = T((c.short || c.official || R.id).toUpperCase(), { color: WIN, source: 'Magyar Kupa: bejutott (a kisokos feltételei és a kör eredményei alapján)' }); v[`r${r}.star`] = T('*', { color: WIN, source: 'Magyar Kupa: bejutott' }); }
    v[`r${r}.wl`] = R.missing ? T('–', { source: 'Nincs tabella-adat ehhez a csapathoz', missing: true }) : T(`${R.wins}–${R.losses}`);
    // owner 2026-12-19: the column shows the games among ALL chosen clubs, so every cell agrees with the results in the columns next to it; the ORDER of clubs level on wins is still decided by their own mini table (footnote)
    v[`r${r}.h2h`] = T(`${R.allW}–${R.allL}  (${sgn(R.allDiff)})`, { source: 'A kiválasztott csapatok egymás elleni meccsei' });
    v[`r${r}.all`] = R.missing ? T('–', { missing: true, source: 'Nincs tabella-adat ehhez a csapathoz' }) : T(sgn(R.diff), { color: R.diff > 0 ? WIN : R.diff < 0 ? RED : WHITE_TXT });
    for (let j = 0; j < n; j++) {
      if (j === r) { v[`r${r}.c${j}.0`] = T('–', { color: '#8d95a3', source: '', geom: { y: y + pad + head + row * r + row / 2 + 0.3715 * 26 } }); continue; } // the dash of the diagonal stands in the middle of the cell
      const res = (R.results[colId[j]] || []).slice(0, 2), cy = y + pad + head + row * r + row / 2; // one meeting only: it stands in the middle of the cell
      res.forEach((g, k) => { v[`r${r}.c${j}.${k}`] = T(`${g.home ? '' : '@ '}${g.own}–${g.opp}`, { color: g.own > g.opp ? WIN : g.own < g.opp ? RED : WHITE_TXT, source: `${SRC} – ${g.home ? 'hazai' : 'idegenbeli (@)'}${g.date ? ', ' + g.date : ''}`, ...(res.length === 1 ? { geom: { y: cy + 0.3715 * 26 } } : {}) }); });
    }
  }
  const tiedGroups = [...new Set(rows.filter(r => r.crit).map(r => r.wins))].map(w => rows.filter(r => r.crit && r.wins === w).map(r => (club(lg, r.id).short || r.id).toUpperCase())), tiedNote = tiedGroups.length ? ' · sorrend: ' + tiedGroups.map(g => g.join(' – ')).join(' / ') + ' egymás elleni meccse dönt' : '';
  const crits = [...new Set(rows.map(r => r.crit).filter(Boolean))], footY = y + h - pad - TB_PANEL.foot / 2 + 0.3715 * 24 + 4;
  v.foot = T((crits.length ? 'Azonos győzelemszámnál: ' + crits.join(' / ').toLowerCase() + ' dönt' : 'Az egymás elleni mutatók az azonos győzelemszámú csapatok mini tabelláját mutatják') + tiedNote + ' · @ = idegenben' + (anyIn ? ' · * = bejutott a Magyar Kupába' : ''), { geom: { y: footY } });
  return v;
}

/** The Minitabella's row height / width of the name column / width of the result columns, changed by the operator (owner 2026-12-10). Everything is moved from where the template put it:
 *  rows shift by their share of the extra height, the columns right of the name by the extra name width, the result columns also by their own extra width; the panel, the strip and the footnote follow. */
export const TB_DIM_LIMITS = { row: [60, 200], nameW: [160, 420], colW: [90, 260] };
export function tbDims(d = {}) {
  const L = TB_PANEL.left, pick = (k, def) => { const n = Number(d[k]); const [lo, hi] = TB_DIM_LIMITS[k]; return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : def; };
  return { row: pick('row', TB_PANEL.row), nameW: pick('nameW', L.name), colW: pick('colW', TB_PANEL.colW) };
}
export function applyTiebreakDims(v, elements, dimsIn, n, lg) {
  const D = tbDims(dimsIn), { x, y, pad, row, colW } = TB_PANEL, L = TB_PANEL.left;
  const dRow = D.row - row, dName = D.nameW - L.name, dCol = D.colW - colW;
  if (!dRow && !dName && !dCol) return v;
  const w = tbWidth(n) + dName + dCol * n, h = tbHeight(n) + dRow * n;
  if (n) { v.panel = { geom: { box: [x + w / 2, y + h / 2, w, h] } }; v.strip = trio(lg, { geom: { box: trioBox(lg, x + w / 2, y + h + TRIO_GAP, 1, true) } }); }
  for (const el of elements) {
    const id = el.id, val = v[id]; if (!val || id === 'panel' || id === 'strip') continue;
    const mr = /^r(\d+)\./.exec(id), mc = /^hc(\d+)\.logo$/.exec(id), cell = /^r\d+\.c(\d+)\.\d$/.exec(id);
    let ddx = 0, ddy = 0, dmw = 0;
    if (mr) ddy = dRow * (+mr[1] + 0.5);
    if (/^(hdr|r\d+)\.(wl|h2h|all)$/.test(id) || /^r\d+\.star$/.test(id)) ddx = dName;
    if (/^r\d+\.name$/.test(id)) dmw = dName;
    if (mc) ddx = dName + dCol * (+mc[1] + 0.5);
    if (cell) { ddx = dName + dCol * (+cell[1] + 0.5); }
    if (id === 'foot') { ddy = dRow * n; dmw = dName + dCol * n; }
    if (!ddx && !ddy && !dmw) continue;
    const g = { ...(val.geom || {}) };
    if (el.type === 'image') { const b = g.box || el.box; g.box = [b[0] + ddx, b[1] + ddy, b[2], b[3]]; }
    else { g.x = (g.x ?? el.x) + ddx; g.y = (g.y ?? el.y) + ddy; if (dmw || cell) g.maxWidth = (el.maxWidth ?? 0) + dmw + (cell ? dCol : 0); }
    val.geom = g;
  }
  return v;
}

// ───────────────────────── live player insert (Élő statisztika) ─────────────────────────
const LIVE_SRC = 'Élő boxscore (MKOSZ netcasting)';

/** What the live graphic needs to know about the game: the club ids, the players that played and the chosen one. */
export function liveChoice(store, lg, game, side, code) {
  const tid = game ? (clubIdStrict(lg, game.teams[side].short) || clubIdStrict(lg, game.teams[side].name) || null) : null;
  const list = game ? playedPlayers(game, side) : [];
  const player = list.find(p => p.code === code) || list[0] || null;
  return { teamId: tid, players: list, player };
}

/** The player's name as on the player cards: the Hunbasket roster spelling (Hungarian "SURNAME Given", foreign "Given SURNAME"), the feed's own spelling only when the player is not on the roster. */
function liveNameField(store, lg, teamId, p) {
  const r = teamId ? rosterPlayers(store, lg, teamId).find(x => idOf(x.url) === p.code) : null;
  const parts = parseName(r ? r.name : p.name), foreign = r ? isForeign(r) : false;
  const words = foreign ? [{ t: parts.given[0], sur: false }, { t: parts.surname, sur: true }] : [{ t: parts.surname, sur: true }, ...parts.given.slice(0, 2).map(t => ({ t, sur: false }))];
  const runs = words.filter(w => w.t).flatMap((w, i) => [...(i ? [{ text: ' ' }] : []), { text: w.sur ? w.t.toLocaleUpperCase('hu') : w.t }]); // the surname in capitals, as on the player cards
  return { runs, text: runs.map(x => x.text).join(''), source: r ? 'Hunbasket csapatoldal (keret) – a név írásmódja' : 'Élő boxscore – a játékos nincs a Hunbasket keretben, a hírcsatorna írásmódja' };
}
/** What each live stat shows for a player: [text, percentage text or undefined]. */
function liveCellFns(p) {
  const st = p.stat, shoot = (m, a) => [`${m}/${a}`, a > 0 ? `${Math.round(100 * m / a)}%` : null];
  return {
    pts: () => [String(st.pts)], reb: () => [String(p.reb)], ast: () => [String(st.ast)], stl: () => [String(st.stl)], blk: () => [String(st.blk)],
    tov: () => [String(st.tov)], pf: () => [String(st.pf)], eff: () => [String(p.eff)],
    min: () => [p.seconds === null || p.seconds === undefined ? null : mmss(p.seconds)],
    fg: () => shoot(st.fg2m + st.fg3m, st.fg2a + st.fg3a), fg2: () => shoot(st.fg2m, st.fg2a), fg3: () => shoot(st.fg3m, st.fg3a), ft: () => shoot(st.ftm, st.fta),
  };
}
export function bindLiveStat(store, lg, game, sel = {}, photoIds = new Set()) {
  const v = {}, side = sel.side === 'away' ? 'away' : 'home';
  const { teamId, player: p } = liveChoice(store, lg, game, side, sel.player);
  const when = sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '';
  const src = LIVE_SRC + when;
  if (!game || !p) { v.name = field(null, src); return v; }
  v.name = liveNameField(store, lg, teamId, p);
  v.logo = teamId ? logo(lg, teamId) : { src: '', source: 'A klub logója nem található' };
  v.photo = photoIds.has(p.code) ? { src: `photo/${p.code}`, source: 'Hunbasket fotó (a keretgrafikáéval azonos)' } : { src: 'photo/none', source: 'Ehhez a játékoshoz nincs letöltött hivatalos fotó: a Hunbasket szürke helyőrzője (mint a kereten)' }; const os = photoOutlineSize(sel.statOutlineSize); if (sel.statOutlineOn === true && os > 0) v.photo.outline = { size: os, color: normHex(sel.statOutlineColor) || '#ffffff' }; // optional outline around the picture (off by default, adjustable: owner 2026-11-29); never a made-up photo: the grey unknown-player silhouette, as on the rosters
  const st = p.stat; // (no status line under the name: the broadcast's own score bug shows the score and the period)
  const D = liveDims(Array.isArray(sel.stats) && sel.stats.length ? sel.stats : sel.variant), big = D.val, small = Math.round(big * 2 / 3);
  const cells = liveCellFns(p);
  D.cells.forEach((cell, i) => {
    const [value, pct] = cells[cell.key]();
    // shooting cells: made/attempted, then the percentage in ( ) at 2/3 of the size, vertically centred on the figures (digits are 0.743 em high: centre 0.3715 em above the baseline)
    const f = field(value, `${src} – ${cell.label}`);
    if (cell.shoot && value && pct) { const t = ` (${pct})`; v[`c${i}.value`] = { ...f, text: value + t, runs: [{ text: value }, { text: t, size: small, dy: -(big - small) * 0.3715 }] }; }
    else v[`c${i}.value`] = cell.shoot && value ? { ...f, source: `${src} – ${cell.label}: nincs kísérlet, nincs százalék` } : f;
    v[`c${i}.label`] = { text: cell.label, source: 'Fix felirat (átírható)' };
  });
  return v;
}

// ───────────────────────── live starting five (Élő Kezdő 5) ─────────────────────────
/** The Hunbasket roster entry of a feed player (position, height, nationality), or null when he is not on the team page. */
const rosterEntry = (store, lg, teamId, p) => (teamId ? rosterPlayers(store, lg, teamId).find(x => idOf(x.url) === p.code) || null : null);
/** The starters of one side in the card order (default: position, then the shorter first; `sel.startOrder[side]` = the commentator's own order). */
export function liveStarters(store, lg, game, side, saved) {
  const teamId = game ? (clubIdStrict(lg, game.teams[side].short) || clubIdStrict(lg, game.teams[side].name) || null) : null;
  const info = p => { const r = rosterEntry(store, lg, teamId, p); return r ? { pos: r.position, height: r.height } : {}; };
  return { teamId, list: startersOf(game, side, info, saved) };
}
/** What the Kezdő 5 card shows besides the starters: `points` once the game has begun (unless the commentator switched them off: sel.startPoints === false), `bench` (the KISPADOK column) once a non-starter has played on either side. Template and binder both ask here, so they always agree. */
export function startPoints(game, sel = {}) {
  const points = !!game && sel.startPoints !== false && gameBegun(game);
  return { points, bench: points && (sidePoints(game, 'home').benchPlayed || sidePoints(game, 'away').benchPlayed) };
}
const START_LOGO_X = size => startCardOrigin(size, 0, 0).cx - LS.cardGap - LS.logo / 2;
const START_NAME_SIZE = 30, START_CHAR_EM = 0.42; // surname size: ONE size for all ten cards (owner 2026-12-09); the longest name decides (average League Gothic capital ≈ 0.42 em incl. tracking)
export function bindLiveStart(store, lg, game, sel = {}, photoIds = new Set(), size = 'large') {
  const v = {}, src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '');
  if (!game) return v;
  const kPct = startPhotoScale(sel.startPhotoScale), outlineOn = sel.startOutlineOn === true && photoOutlineSize(sel.startOutlineSize) > 0, outlineSize = photoOutlineSize(sel.startOutlineSize), outlineColor = normHex(sel.startOutlineColor) || '#ffffff';
  const pk = startPtsScale(sel.startPtsScale) / 100; // the KEZDŐK … PT total line: size in percent (owner's buttons, admin link only; the points on the cards have a fixed bigger size)
  const { points, bench } = startPoints(game, sel), SP = { home: sidePoints(game, 'home'), away: sidePoints(game, 'away') };
  const names = {}, sides = [['home', 'h'], ['away', 'a']];
  for (const [side] of sides) names[side] = liveStarters(store, lg, game, side, sel.startOrder?.[side]);
  const nameOf = (side, p) => { const r = rosterEntry(store, lg, names[side].teamId, p); return { r, text: parseName(r ? r.name : p.name).surname.toLocaleUpperCase('hu') }; };
  const longest = Math.max(1, ...sides.flatMap(([side]) => names[side].list.slice(0, 5).map(p => nameOf(side, p).text.length)));
  const nameSize = Math.round(Math.min(START_NAME_SIZE, liveStartTextWidth(size, bench) / (longest * START_CHAR_EM)));
  for (const [side, tag] of sides) {
    const { teamId, list } = names[side];
    v[tag === 'h' ? 'logoH' : 'logoA'] = teamId ? logo(lg, teamId) : { src: '', source: 'A klub logója nem található' };
    v[tag === 'h' ? 'teamH' : 'teamA'] = { text: (teamId ? (club(lg, teamId).short || game.teams[side].short) : game.teams[side].short).toLocaleUpperCase('hu'), source: 'Csapatnév (a klub rövid neve; ha nincs, a hírcsatornáé)' };
    v[tag === 'h' ? 'noteH' : 'noteA'] = list.length ? { text: '', visible: false } : { text: 'A KEZDŐ ÖTÖS MÉG NEM ISMERT', source: 'A hírcsatorna még nem jelöl kezdőket – nem találgatunk', missing: true };
    const pt = (n, big, color) => ({ text: `${n} PT`, runs: [{ text: String(n) }, { text: ' PT', size: big, color }], source: `${src} – a pontok a hírcsatorna szerint` });
    if (bench) { // KISPADOK: shown only for a team whose bench has played
      const on = SP[side].benchPlayed;
      v[`${tag}B.card`] = on ? { source: '' } : { text: '', visible: false };
      v[`${tag}B.pts`] = on ? pt(SP[side].bench, 26, '#ffc929') : { text: '', visible: false };
    }
    const T = tag.toUpperCase(), lx = START_LOGO_X(size), top0 = startCardOrigin(size, tag === 'h' ? 0 : 1, 0, bench).top, byName = sel.startTeam === 'name'; // owner 2026-12-11: the club logo OR its name, never both (default: the logo)
    if (byName) { v[`logo${T}`] = { src: '', visible: false }; v[`team${T}`].geom = { y: top0 + (points ? 61 : 75), size: 34 }; }
    else { v[`team${T}`] = { text: '', visible: false }; v[`logo${T}`].geom = points ? { box: [lx, top0 + 48, 84, 84] } : { box: [lx, top0 + LS.row / 2, 96, 96] }; }
    if (points) { // the starters' total sits at the bottom of the club column
      v[`tot${T}`] = { geom: { size: Math.round(20 * pk), maxWidth: LS.logo + 6 }, text: `KEZDŐK ${SP[side].starters} PT`, source: `${src} – a kezdők pontjainak összege` };
    }
    for (let i = 0; i < 5; i++) {
      const p = list[i], k = `${tag}${i}`;
      if (!p) { for (const part of ['card', 'photo', 'name', 'num', 'pts']) v[`${k}.${part}`] = { text: '', visible: false }; continue; }
      const { r, text } = nameOf(side, p);
      v[`${k}.card`] = { source: '' };
      v[`${k}.photo`] = photoIds.has(p.code) ? { src: `photo/${p.code}`, source: 'Hunbasket fotó (a keretgrafikáéval azonos)' } : { src: 'photo/none', source: 'Ehhez a játékoshoz nincs letöltött hivatalos fotó: a Hunbasket szürke helyőrzője' };
      let numGeom = null;
      if (kPct !== 100 || bench) { const G = startCardGeom(size, i, kPct, bench), { cx, top } = startCardOrigin(size, tag === 'h' ? 0 : 1, i, bench); v[`${k}.photo`].geom = { box: [cx + 4 + G.pw / 2, top + LS.row - 3 - G.ph / 2, G.pw, G.ph] }; numGeom = { x: cx + G.ax + G.aw / 2, maxWidth: G.aw }; }
      if (outlineOn) v[`${k}.photo`].outline = { size: outlineSize, color: outlineColor }; // optional outline around the photos (off by default; owner 2026-12-09, like the player insert)
      v[`${k}.name`] = { text, geom: { size: nameSize }, source: r ? 'Hunbasket csapatoldal (keret) – a név írásmódja' : `${src} – a játékos nincs a Hunbasket keretben, a hírcsatorna írásmódja` };
      v[`${k}.num`] = { ...(p.number !== '' ? { text: p.number, source: src } : { text: '', source: 'Nincs mezszám a hírcsatornában', missing: true }), ...(numGeom ? { geom: numGeom } : {}) };
      if (points) { // during the game: the points are the big number, the jersey number becomes a small white "#7" (owner 2026-12-09)
        const { cx, top } = startCardOrigin(size, tag === 'h' ? 0 : 1, i, bench), G = startCardGeom(size, i, kPct, bench), gx = cx + G.ax + G.aw / 2;
        v[`${k}.num`] = { ...(p.number !== '' ? { text: `#${p.number}`, source: src } : { text: '', source: 'Nincs mezszám a hírcsatornában', missing: true }), geom: { x: gx, maxWidth: G.aw, size: 24, y: top + 52, color: '#ffffff' } };
        v[`${k}.pts`] = { ...pt(SP[side].of(p), 28, '#ffc929'), geom: { x: gx, maxWidth: G.aw } };
      }
    }
  }
  return v;
}

/** The longest surname (in letters) over the starters of BOTH teams: it decides the one common name size of the court graphic (owner 2026-12-09). */
export function courtLongestName(store, lg, game, sel = {}) {
  let longest = 1;
  for (const side of ['home', 'away']) { const { teamId, list } = liveStarters(store, lg, game, side, sel.startOrder?.[side]); for (const p of list.slice(0, 5)) { const r = rosterEntry(store, lg, teamId, p); longest = Math.max(longest, parseName(r ? r.name : p.name).surname.length); } }
  return longest;
}
/** Kezdő 5 on the court: the same starters / order / names as the card version; photo as it is or inside a circle (the template decides by the mode); outline option. */
export function bindLiveCourt(store, lg, game, sel = {}, photoIds = new Set()) {
  const v = {}, src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : ''), circle = courtMode(sel.courtMode) === 'circle';
  if (!game) return v;
  const outlineSize = photoOutlineSize(sel.courtOutlineSize), outlineOn = sel.courtOutlineOn === true && outlineSize > 0, outlineColor = normHex(sel.courtOutlineColor) || '#ffffff'; // its own settings, not the card version's
  v.vs = { src: `vs/${lg}`, source: 'Az Intro grafika VS-je' };
  for (const [side, tag] of [['home', 'h'], ['away', 'a']]) {
    const { teamId, list } = liveStarters(store, lg, game, side, sel.startOrder?.[side]), T = tag.toUpperCase();
    v[`logo${T}`] = teamId ? logo(lg, teamId) : { src: '', source: 'A klub logója nem található' };
    v[`team${T}`] = { text: (teamId ? (club(lg, teamId).short || game.teams[side].short) : game.teams[side].short).toLocaleUpperCase('hu'), source: 'Csapatnév (a klub rövid neve; ha nincs, a hírcsatornáé)' };
    if (sel.startTeam === 'name') { const ns = Math.round(60 * courtScale(sel.courtScale?.logo) / 100); v[`logo${T}`] = { src: '', visible: false }; v[`team${T}`].geom = { y: courtLogoPos(sel.courtLogos, side).y + 0.3715 * ns, size: ns }; } // the logo OR the name (owner 2026-12-11): the name stands where the logo would be
    else v[`team${T}`] = { text: '', visible: false };
    v[`note${T}`] = list.length ? { text: '', visible: false } : { text: 'A KEZDŐ ÖTÖS MÉG NEM ISMERT', source: 'A hírcsatorna még nem jelöl kezdőket – nem találgatunk', missing: true };
    for (let i = 0; i < 5; i++) {
      const p = list[i], k = `${tag}${i}`;
      if (!p) { for (const part of ['photo', 'name', 'num']) v[`${k}.${part}`] = { text: '', visible: false }; continue; }
      const r = rosterEntry(store, lg, teamId, p), has = photoIds.has(p.code);
      v[`${k}.photo`] = { src: has ? `photo/${p.code}` : 'photo/none', source: has ? 'Hunbasket fotó (a keretgrafikáéval azonos)' : 'Ehhez a játékoshoz nincs letöltött hivatalos fotó: a Hunbasket szürke helyőrzője' };
      if (outlineOn) { if (circle) { v[`${k}.photo`].stroke = outlineColor; v[`${k}.photo`].sw = outlineSize; } else v[`${k}.photo`].outline = { size: outlineSize, color: outlineColor }; }
      v[`${k}.name`] = { text: parseName(r ? r.name : p.name).surname.toLocaleUpperCase('hu'), source: r ? 'Hunbasket csapatoldal (keret) – a név írásmódja' : `${src} – a játékos nincs a Hunbasket keretben, a hírcsatorna írásmódja` };
      v[`${k}.num`] = p.number !== '' ? { text: p.number, source: src } : { text: '', source: 'Nincs mezszám a hírcsatornában', missing: true };
    }
  }
  return v;
}

/** The scoreboard bar: short names / logos, the score, the five team-foul segments of the current period (five = bonus, red), the timeouts left in the half and the period. Never a clock. */
export function bindLiveScore(store, lg, game, sel = {}) {
  const v = {}, src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : ''), C = SB_COLORS;
  v.mark = { src: 'partner/hunbasket-mark', source: 'Hunbasket jel (a saját fájl)' };
  if (!game) return v;
  v.period = { text: game.finished ? 'VÉGE' : periodText(game.clock.period), source: `${src} – a negyed az utolsó esemény ideje alapján` };
  for (const [side, tg] of [['home', 'H'], ['away', 'A']]) {
    const t = game.teams[side], id = clubIdStrict(lg, t.short) || clubIdStrict(lg, t.name) || null, fouls = teamFouls(game, side), { left, allowance } = timeoutsLeft(game, side);
    v[`name${tg}`] = { text: teamCode(lg, game, side, sel.scoreNames?.[side]), source: sel.scoreNames?.[side] ? 'A közvetítő saját rövid neve' : 'A klub rövidítése (a három klubé: BKG, KSC, ETO; a többi az első három betű)' };
    v[`logo${tg}`] = id ? logo(lg, id) : { src: '', source: 'A klub logója nem található' };
    v[`score${tg}`] = { text: String(game.score[side]), source: `${src} – állás` };
    for (let i = 0; i < 5; i++) v[`f${tg}${i}`] = { fill: fouls >= 5 ? C.segBonus : i < fouls ? C.segOn : C.seg, source: `${src} – a negyed csapathibái: ${fouls}${fouls >= 5 ? ' (büntetődobás)' : ''}` };
    for (let i = 0; i < 3; i++) v[`to${tg}${i}`] = i >= allowance ? { visible: false } : { fill: i < left ? C.to : C.toUsed, source: `${src} – hátralévő időkérés a félidőben: ${left}/${allowance}` };
  }
  return v;
}

// ───────────────────────── Élő statisztika (live box score) ─────────────────────────
/** The players of one team in the box score: every roster player of the game; the players on the floor first (white), then the others by jersey number (blue); at most LB_MAX_ROWS. */
export function boxPlayers(game, side) {
  const all = game.players.filter(p => p.side === side && p.inRoster);
  const num = p => parseInt(p.number, 10) || 0;
  return [...all.filter(p => p.onCourt), ...all.filter(p => !p.onCourt).sort((a, b) => num(a) - num(b))].slice(0, LB_MAX_ROWS);
}
/** "Dul P." for a Hungarian, "P. Dul" for a foreign player (the package's name-order rule, shortened to an initial so it fits the column). */
export function boxName(store, lg, teamId, p) {
  const r = rosterEntry(store, lg, teamId, p), n = parseName(r ? r.name : p.name), init = (n.given[0] || '').charAt(0).toLocaleUpperCase('hu'), sur = n.surname.toLocaleLowerCase('hu').replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('hu')); // Zsebe-Weninger, Szerelem-Kobolák
  if (!init) return sur;
  return r && isForeign(r) ? `${init}. ${sur}` : `${sur} ${init}.`;
}
/** The team name shown above a team's table (official club name in capitals). */
export function boxTeamName(lg, game, side) {
  const t = game.teams[side], teamId = clubIdStrict(lg, t.short) || clubIdStrict(lg, t.name) || null;
  return (teamId ? (club(lg, teamId).name || t.name) : t.name).toLocaleUpperCase('hu');
}
export function bindLiveBox(store, lg, game, sel = {}) {
  const v = { mark: { src: 'partner/hunbasket', source: 'Hunbasket logó (hosszú változat, a saját fájl)' }, pbp: { src: 'partner/tippmix', source: 'Tippmix logó (a partnersávból)' } }, src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '');
  if (!game) return v;
  // the quarter-by-quarter scores take the place of the STATISZTIKA line as a conventional line score (owner 2026-12-12): header 1 2 3 4 (H = overtime) | ÖSSZ, one row per team; no quarters in the feed yet: the word stays. The two logos move out to the panel's edges to make room.
  const qh = game.quarters?.home || [], qa = game.quarters?.away || [], qsrc = `${src} – negyedek`, n = Math.min(LNS.maxP, Math.max(4, qh.length));
  const hide = (id) => { v[id] = { text: '', visible: false }; };
  if (qh.length && qh.length === qa.length) {
    const ot = Math.max(0, n - 4), names = [boxTeamName(lg, game, 'home'), boxTeamName(lg, game, 'away')], L = liveBoxLineLayout(n, liveBoxNameCol(names, n));
    v.title = { text: '', visible: false, source: 'A negyedek eredménye lép a helyére' };
    { const g = liveBoxLogos(liveBoxSize(0, 0).w, L.W); v.mark.geom = { box: g.mark }; v.pbp.geom = { box: g.tip }; } // the sponsor logos 75 px from the ends of the score block
    const head = i => (i < 4 ? String(i + 1) : ot === 1 ? 'H' : `H${i - 3}`);
    v['lsp.name'] = { text: '', visible: false }; v.lspT = { text: '', visible: false }; // no header over the total column (owner 2026-12-12)
    // both team names of the line score are drawn at the SAME size (owner 2026-12-26: "looks weird that one is smaller"): when the longer one has to shrink to fit the column, the other shrinks with it
    const nameSize = Math.round(LNS.sizes[1] * Math.min(1, Math.max(0.5, (L.nameCol - 2) / Math.max(...names.map(t => lgTextWidth(t, LNS.sizes[1])), 1))) * 10) / 10;
    for (const [key, side, q, score, ri] of [['h', 'home', qh, game.score.home, 1], ['a', 'away', qa, game.score.away, 2]]) {
      const t = game.teams[side], id = clubIdStrict(lg, t.short) || clubIdStrict(lg, t.name) || null;
      v[`ls${key}.name`] = { text: names[ri - 1], source: 'Csapatnév', geom: { x: L.name, maxWidth: L.nameCol, size: nameSize, y: LB.y + LNS.rows[ri] + 0.3715 * nameSize } }; // the middle line stays where it was (middle = baseline − 0.3715 × size)
      v[`ls${key}.logo`] = id ? { ...logo(lg, id), geom: { box: [L.logo, LB.y + LNS.rows[ri], LNS.logo, LNS.logo] } } : { src: '', visible: false, source: 'A klub logója nem található' };
      v[`ls${key}T`] = { text: String(score), source: `${src} – állás`, geom: { x: L.tot } };
    }
    for (let i = 0; i < LNS.maxP; i++) {
      if (i < n) { v[`lsp${i}`] = { text: head(i), source: qsrc, geom: { x: L.cols[i] } }; for (const [key, q] of [['h', qh], ['a', qa]]) v[`ls${key}${i}`] = i < q.length ? { text: String(q[i]), source: qsrc, geom: { x: L.cols[i] } } : { text: '', visible: false }; }
      else { hide(`lsp${i}`); hide(`lsh${i}`); hide(`lsa${i}`); }
    }
  } else { for (const id of ['lsp.name', 'lspT', 'lsh.name', 'lsa.name', 'lsh.logo', 'lsa.logo', 'lshT', 'lsaT', ...Array.from({ length: LNS.maxP }, (_, i) => [`lsp${i}`, `lsh${i}`, `lsa${i}`]).flat()]) hide(id); }
  const ma = (m, a) => `${m}/${a}`, cOn = normHex(sel.boxOn) || LB_COLORS.on, cOff = normHex(sel.boxOff) || LB_COLORS.off; // the owner's two colours (default white / light blue)
  for (const [side, tag] of [['home', 'h'], ['away', 'a']]) {
    const teamId = clubIdStrict(lg, game.teams[side].short) || clubIdStrict(lg, game.teams[side].name) || null, t = game.teams[side], col = t.color || '#444444';
    v[`${tag}.bar`] = { fill: normHex(sel.boxLine) || (luminance(col) < 0.12 ? '#9a9a9a' : col), source: ('A vonal színe (az admin beállítása, különben a csapat színe a hírcsatornából (vékony vonal; a majdnem fekete szín szürkére vált)') };
    v[`${tag}.team`] = { text: boxTeamName(lg, game, side), source: 'Csapatnév' };
    const list = boxPlayers(game, side);
    list.forEach((p, r) => {
      const s = p.stat, c = p.onCourt ? cOn : cOff, F = (k, text) => { v[`${tag}${r}.${k}`] = { text: String(text), color: c, source: `${src}${p.onCourt ? ' – a pályán van' : ''}` }; };
      F('num', p.number); F('name', boxName(store, lg, teamId, p)); F('pt', s.pts); F('fg', ma(s.fg2m + s.fg3m, s.fg2a + s.fg3a)); F('p2', ma(s.fg2m, s.fg2a)); F('p3', ma(s.fg3m, s.fg3a)); F('p1', ma(s.ftm, s.fta));
      F('dreb', s.dreb); F('oreb', s.oreb); F('reb', s.oreb + s.dreb); F('stl', s.stl); F('tov', s.tov); F('ast', s.ast); F('pf', s.pf); F('fouled', s.fouled); F('blk', s.blk);
      v[`${tag}${r}.dot`] = p.starter ? { fill: c, source: 'Kezdő játékos (a hírcsatornából)' } : { visible: false };
      F('min', p.seconds === null || p.seconds === undefined ? '–' : mmss(p.seconds)); F('val', p.eff); F('pm', p.pm > 0 ? `+${p.pm}` : p.pm); // +/-: a plus sign before the positive numbers (owner 2026-12-18)
      if (p.pm > 0) v[`${tag}${r}.pm`].color = LB_PM.plus; else if (p.pm < 0) v[`${tag}${r}.pm`].color = LB_PM.minus;
    });
    const T = t.team, W = (k, text) => { v[`${tag}T.${k}`] = { text: String(text), color: cOn, source: `${src} – csapat összesen` }; };
    W('pt', T.pts); W('fg', ma(T.fg2m + T.fg3m, T.fg2a + T.fg3a)); W('p2', ma(T.fg2m, T.fg2a)); W('p3', ma(T.fg3m, T.fg3a)); W('p1', ma(T.ftm, T.fta));
    W('dreb', T.dreb); W('oreb', T.oreb); W('reb', T.oreb + T.dreb); W('stl', T.stl); W('tov', T.tov); W('ast', T.ast); W('pf', T.pf); W('fouled', T.fouled); W('blk', T.blk); W('val', T.eff);
    if (Number.isFinite(game.ticks)) W('min', Math.floor(game.ticks * 5 / 4)); // the page's own rule: the team total of the minutes column = 5 × the minutes played (one clock unit = 15 s), whole minutes
  }
  return v;
}

// ───────────────────────── live team comparison (Élő csapat-összevetés) ─────────────────────────
/** Period label of the live game: "2. NEGYED" / "HOSSZABBÍTÁS" (empty when the game is over). */
export const livePeriodLabel = g => (g.finished ? '' : g.clock.period > 4 ? (g.clock.period > 5 ? `${g.clock.period - 4}. HOSSZABBÍTÁS` : 'HOSSZABBÍTÁS') : `${g.clock.period}. NEGYED`);
/** Game time left in the period ("9:26"), or "VÉGE" when the game is over. The feed gives the elapsed game seconds of its LAST EVENT, so this can run a few seconds behind the real clock. */
export const liveTimeLabel = g => {
  if (g.finished) return 'VÉGE';
  const len = g.clock.period <= 4 ? 600 : 300, left = Math.max(0, Math.round(len - g.clock.elapsed));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
};

/** The header values both live team graphics share: the club logos, the live score, the period and the game time left. */
function liveHeaderValues(store, lg, game, sel = {}) {
  const v = {}, src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '');
  if (!game) { v.scoreH = field(null, src); return v; }
  const T = { home: game.teams.home, away: game.teams.away };
  const ids = { home: clubIdStrict(lg, T.home.short) || clubIdStrict(lg, T.home.name) || null, away: clubIdStrict(lg, T.away.short) || clubIdStrict(lg, T.away.name) || null };
  v.logoH = ids.home ? logo(lg, ids.home) : { src: '', source: 'A hazai klub logója nem található' };
  v.logoA = ids.away ? logo(lg, ids.away) : { src: '', source: 'A vendég klub logója nem található' };
  v.scoreH = field(String(game.score.home), `${src} – állás`); v.scoreA = field(String(game.score.away), `${src} – állás`);
  v.clock = { text: livePeriodLabel(game), source: src }; v.time = { text: liveTimeLabel(game), source: `${src} – a hátralévő idő az utolsó esemény ideje alapján (néhány másodperc késés lehet)` };
  return v;
}

/** The look of one value box of the team comparison (shared by the live and the advanced-stats graphic): the number's colour / outline and the box's outline / fill, from which side is better (null = nobody). */
export function liveCellStyle(look, better, side, TS) {
  const C = LIVE_TEAM_COLORS;
  const o = look === 'soft' ? { color: C.digit } : look === 'clear' ? { color: '#ffffff' } : look === 'fill' ? (better === null ? { color: C.digit } : { color: '#ffffff' }) : look === 'numbers' ? { color: better === null ? '#ffffff' : better === side ? C.goodText : C.badText } : { color: '#ffffff' };
  if (look === 'outline' || look === 'clear') o.outline = { size: Math.round(0.75 * TS.scale * 100) / 100, color: better === null ? '#000000' : better === side ? C.better : C.worse, dx: 0, dy: 0 }; // owner 2026-11-30: a 1.5 px outline in the colour of the box's outline (tie = black), also on the percentage run
  const fill = better === null ? C.box : better === side ? C.better : C.worse; // default look: better = green box, worse = red box (white digits), tie / nothing to compare = white box
  const box = look === 'clear' ? { stroke: better === null ? 'rgba(255,255,255,0.55)' : better === side ? C.better : C.worse, source: 'Jelölés: a jobb érték zöld, a rosszabb piros körvonal; a doboz belseje üres (a háttér látszik)' } : look === 'soft' ? { stroke: better === null ? SOFT_FILL.tieStroke : better === side ? C.better : C.worse, fill: better === null ? SOFT_FILL.tie : better === side ? SOFT_FILL.better : SOFT_FILL.worse, source: 'Jelölés: a jobb érték halvány zöld, a rosszabb halvány piros, az egyenlő szürke doboz (számok: fekete, fehér körvonallal)' } : look === 'outline' ? { stroke: better === null ? 'rgba(255,255,255,0.55)' : better === side ? C.better : C.worse, source: 'Jelölés: a jobb érték zöld, a rosszabb piros körvonal' } : look === 'numbers' ? { source: 'Jelölés: a jobb érték zöld, a rosszabb piros szám (egyenlőnél fehér)' } : { fill, source: 'Jelölés: a jobb érték zöld, a rosszabb piros' };
  return { o, box };
}
/** The bars look (owner 2026-12-12): the real bar lengths and colours of one row (better = green, worse = red, equal = grey), through `geom`; ka / kb = the two compared numbers (the percentage for shot lines). */
export function liveBarValues(v, L, i, better, ka, kb, o) {
  for (const [side, id, mine, other] of [['home', `r${i}.h`, ka, kb], ['away', `r${i}.a`, kb, ka]]) {
    const b = liveBarBox(L, i, side, mine, other), C = LIVE_TEAM_COLORS;
    v[`${id}.box`] = { fill: better === null ? SOFT_FILL.tieStroke : better === side ? C.better : C.worse, geom: { box: b.box }, source: 'Sáv: a nagyobb érték a teljes hossz, a másik arányosan rövidebb; zöld = jobb, piros = rosszabb, szürke = egyenlő' };
    v[id] = { ...v[id], ...o, color: '#ffffff', outline: { size: Math.round(1.2 * L.S * 100) / 100, color: '#000000', dx: 0, dy: 0 }, geom: { x: b.cx, maxWidth: Math.max(20, b.len - 14) } };
  }
}
export function bindLiveTeam(store, lg, game, sel = {}) {
  const v = liveHeaderValues(store, lg, game, sel), when = sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '', src = LIVE_SRC + when;
  if (!game) return v;
  const C = LIVE_TEAM_COLORS, T = { home: game.teams.home, away: game.teams.away };
  const TS = liveTeamSize(sel.teamStats), big = 40 * TS.font * TS.scale, small = Math.round(big * 2 / 3 * 100) / 100, mk = (m, a) => ({ m, a, pct: a > 0 ? m / a : null });
  const val = (side, k) => {
    const t = T[side].team;
    switch (k) {
      case 'fg': return mk(t.fg2m + t.fg3m, t.fg2a + t.fg3a); case 'fg2': return mk(t.fg2m, t.fg2a); case 'fg3': return mk(t.fg3m, t.fg3a); case 'ft': return mk(t.ftm, t.fta);
      case 'reb': return t.reb; case 'oreb': return t.oreb; default: return t[k];
    }
  };
  liveTeamKeys(sel.teamStats).forEach((k, i) => {
    const d = LIVE_TEAM_STATS.find(x => x.key === k), a = val('home', k), b = val('away', k);
    const key = x => (d.shoot ? x.pct : x), ka = key(a), kb = key(b);
    const better = ka === null || kb === null || ka === kb ? null : ((ka > kb) !== !!d.low ? 'home' : 'away'); // equal or no attempts: nobody is marked
    v[`r${i}.label`] = { text: d.label, source: 'Fix felirat (átírható)' };
    for (const [side, x, id] of [['home', a, `r${i}.h`], ['away', b, `r${i}.a`]]) {
      const look = teamLook(sel.teamLook); // optional looks (owner 2026-11-26): 'outline' = soft dark backing + thick green / red outline, white numbers; 'numbers' = soft dark backing, the numbers are green (better) / red (worse) / white (equal)
      const { o, box } = liveCellStyle(look, better, side, TS); v[`${id}.box`] = box;
      if (d.shoot) {
        const main = `${x.m}/${x.a}`, pc = x.pct === null ? null : ` (${Math.round(100 * x.pct)}%)`;
        v[id] = { ...o, text: main + (pc || ''), runs: [{ text: main }, ...(pc ? [{ text: pc, size: small, dy: -(big - small) * 0.3715 }] : [])], source: `${src} – ${d.label}${pc ? '' : ': nincs kísérlet, nincs százalék'}` };
      } else v[id] = { ...o, text: String(x), source: `${src} – ${d.label}` };
    }
    if (teamLook(sel.teamLook) === 'bars') liveBarValues(v, liveBarsLayout(liveTeamKeys(sel.teamStats).length), i, better, ka ?? null, kb ?? null, {});
  });
  return v;
}

// ───────────────────────── advanced stats (Haladó statisztika, statbuilt feed; owner 2026-12-01) ─────────────────────────
const X_SRC = 'statbuilt – haladó statisztika';
/** Values of the advanced-stats graphic: the live team comparison's header and boxes, with rows from the statbuilt feed. x = the game's JSON (null = nothing yet), names = FullField team id → Hunbasket club name (for the logos). */
export function bindLiveX(store, lg, x, sel = {}, names = {}) {
  const when = sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : '', src = X_SRC + when;
  if (!x) return liveHeaderValues(store, lg, null, sel);
  const g = xHeaderGame(x, names), v = liveHeaderValues(store, lg, { teams: g.teams, score: g.score, finished: g.finished, clock: { period: g.period, elapsed: 0 } }, { ...sel, fetchedAt: '' });
  v.clock = { text: xPeriodLabel(g), source: src }; v.time = { text: xTimeLabel(g), source: `${src} – a játékóra` };
  for (const k of ['scoreH', 'scoreA']) if (v[k]) v[k].source = src + ' – állás';
  const ctx = projectionCtx(x, resultsFromStore(store, lg), names, lg), keys = xVisibleKeys(sel.xStats, sel.xHidden), TS = liveTeamSizeN(keys.length), big = 40 * TS.font * TS.scale, small = Math.round(big * 2 / 3 * 100) / 100, look = teamLook(sel.teamLook);
  keys.forEach((k, i) => {
    const d = xStat(k), r = xRow(d, x, ctx), better = r.better === 'h' ? 'home' : r.better === 'a' ? 'away' : null;
    v[`r${i}.label`] = { text: d.label, source: `Fix felirat (átírható) – ${d.title}` };
    for (const [side, c, id] of [['home', r.h, `r${i}.h`], ['away', r.a, `r${i}.a`]]) {
      const { o, box } = liveCellStyle(look, better, side, TS);
      v[`${id}.box`] = box;
      if (c.pct) v[id] = { ...o, text: c.text + c.pct, runs: [{ text: c.text }, { text: c.pct, size: small, dy: -(big - small) * 0.3715 }], source: `${src} – ${d.title}` };
      else v[id] = { ...o, text: c.text, ...(c.missing ? { missing: true } : {}), source: c.missing ? `${src} – ${d.title}: a forrás nem ad értéket` : `${src} – ${d.title}` };
    }
    if (look === 'bars') { const num = c => { const mm = /^(\d+):(\d{2})$/.exec(String(c.text)); if (mm && !c.missing) return +mm[1] * 60 + +mm[2]; const n = parseFloat(String(c.text).replace(',', '.').replace(/[^0-9.\-]/g, '')); return c.missing || !Number.isFinite(n) ? null : Math.abs(n); }; liveBarValues(v, liveBarsLayout(keys.length), i, better, num(r.h), num(r.a), {}); }
  });
  return v;
}

// ───────────────────────── live three leaders (Élő három vezető) ─────────────────────────
/** A hex colour typed by the commentator ("#ff8800", "ff8800", "f80") → "#rrggbb", or null when it is not one. */
export function normHex(s) {
  const m = String(s ?? '').trim().replace(/^#/, '').match(/^([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return '#' + h.toLowerCase();
}
export const PHOTO_OUTLINE_DEFAULT = 3, PHOTO_OUTLINE_MAX = 12; // px: the outline around the player photos (owner 2026-11-29: adjustable, also on the single-player graphic)
/** The outline size of a photo from a setting: a number clamped to 0–12 px, the default when it is missing or not a number; 0 = no outline. */
export const photoOutlineSize = (v, def = PHOTO_OUTLINE_DEFAULT) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? def : Math.min(PHOTO_OUTLINE_MAX, Math.max(0, n)); };
export const LEADER_SHADOW_DEFAULT = 12; // blur in px; the offset follows it (a quarter right, a third down)
/** Soft shadow behind the player photos with an adjustable size (owner 2026-11-25); 0 = no shadow. */
export const leaderShadow = size => (size > 0 ? { color: 'rgba(0,0,0,0.65)', blur: size, dx: Math.round(size * 0.25), dy: Math.round(size * 0.33) } : null);
export const LEADER_COLOR_DEFAULTS = { name: '#ffffff', label: '#ffffff', value: '#ffffff', outline: '#ffffff', shadow: '#000000' }; // shadow = the colour of the black outline round the texts (owner 2026-12-12, admin option) // outline = the 3 px line around the player photos
/** The colours of the three leaders graphic (names, stat categories, numbers, photo outline): the same for every player; a missing or wrong hex falls back to white. */
export const leaderColors = sel => ({ ...Object.fromEntries(Object.entries(LEADER_COLOR_DEFAULTS).map(([k, d]) => [k, normHex(sel?.[k]) || d])) });
export function bindLiveLeaders(store, lg, game, sel = {}, photoIds = new Set()) {
  const v = liveHeaderValues(store, lg, game, sel), CL = leaderColors(sel.leaderColors);
  delete v.scoreH; delete v.scoreA; delete v.clock; delete v.time; // no big scores and no game time: the broadcast's score bug shows them; the title is fixed (owner 2026-11-25)
  v.title1 = { text: LIVE_LEADER_TITLE[0], source: 'Fix cím (átírható)' }; v.title2 = { text: LIVE_LEADER_TITLE[1], source: 'Fix cím (átírható)' };
  if (!game) return v;
  const src = LIVE_SRC + (sel.fetchedAt ? ` – frissítve: ${sel.fetchedAt}` : ''), cells = liveLeaderCells(sel.leaderStats), S = liveLeaderSize().scale, big = 32 * S, small = Math.round(big * 2 / 3 * 100) / 100;
  const sides = { home: topByEff(game, 'home', 3), away: topByEff(game, 'away', 3) }, tids = {};
  for (const side of ['home', 'away']) tids[side] = clubIdStrict(lg, game.teams[side].short) || clubIdStrict(lg, game.teams[side].name) || null;
  const all = [...sides.home.map((p, i) => ({ p, i, side: 'home' })), ...sides.away.map((p, i) => ({ p, i, side: 'away' }))];
  cells.forEach((c, j) => { // plain white boxes: no good / bad colouring (best of six players is not a meaningful judgement here, owner 2026-11-25)
    for (const side of ['home', 'away']) for (let i = 0; i < 3; i++) {
      const id = `${side === 'home' ? 'h' : 'a'}${i}`, p = sides[side][i];
      v[`${id}.c${j}.label`] = { text: p ? c.label : '', color: CL.label, source: 'Fix felirat (átírható)' };
      if (!p) { v[`${id}.c${j}.value`] = { text: '', source: 'Nincs ennyi pályára lépett játékos' }; v[`${id}.c${j}.box`] = { fill: '', source: '' }; continue; }
      const [value, pct] = liveCellFns(p)[c.key](), f = field(value, `${src} – ${c.label}`), t = pct ? ` (${pct})` : '';
      v[`${id}.c${j}.value`] = { ...(c.shoot && value && pct ? { ...f, text: value + t, runs: [{ text: value }, { text: t, size: small, dy: -(big - small) * 0.3715 }] } : f), color: CL.value };
    }
  });
  for (const side of ['home', 'away']) for (let i = 0; i < 3; i++) {
    const id = `${side === 'home' ? 'h' : 'a'}${i}`, p = sides[side][i];
    if (!p) { v[`${id}.name`] = { text: '', source: 'Nincs ennyi pályára lépett játékos' }; v[`${id}.photo`] = { src: '', source: '' }; continue; }
    v[`${id}.name`] = { ...liveNameField(store, lg, tids[side], p), color: CL.name };
    v[`${id}.photo`] = { src: photoIds.has(p.code) ? `photo/${p.code}` : 'photo/none', outline: sel.leaderOutlineOn === false || photoOutlineSize(sel.leaderOutlineSize) <= 0 ? null : { size: photoOutlineSize(sel.leaderOutlineSize), color: CL.outline }, shadow: sel.leaderShadowOn === false ? null : leaderShadow(Number.isFinite(Number(sel.leaderShadowSize)) && sel.leaderShadowSize !== '' && sel.leaderShadowSize != null ? Math.min(40, Math.max(0, Number(sel.leaderShadowSize))) : LEADER_SHADOW_DEFAULT), source: photoIds.has(p.code) ? 'Hunbasket fotó (a keretgrafikáéval azonos)' : 'Ehhez a játékoshoz nincs letöltött hivatalos fotó: a Hunbasket szürke helyőrzője' };
    if (sel.leaderRound) { const ph = v[`${id}.photo`]; if (ph.outline) { ph.stroke = ph.outline.color; ph.sw = ph.outline.size; } delete ph.outline; delete ph.shadow; } // round photos: the outline is the circle's own line (as on Kezdő 5 – pálya)
  }
  // the outline ("shadow") round the texts: its colour and thickness are the owner's (admin options, default 3 px black = the template's own)
  const ts = Number.isFinite(Number(sel.leaderTextShadow)) && sel.leaderTextShadow !== '' && sel.leaderTextShadow != null ? Math.min(8, Math.max(0, Number(sel.leaderTextShadow))) : 3;
  if (ts !== 3 || CL.shadow !== LEADER_COLOR_DEFAULTS.shadow) for (const [key, e] of Object.entries(v)) {
    const base = /^[ha]\d\.name$/.test(key) || /\.value$/.test(key) ? 3 : /\.label$/.test(key) && /^[ha]\d\./.test(key) ? 2 : 0;
    if (base && e.text) e.outline = ts <= 0 ? null : { size: Math.round(base * ts / 3 * 100) / 100, color: CL.shadow, dx: -1, dy: 0 };
  }
  return v;
}

// ───────────────────────── coach interview (Vezetőedző nyilatkozata) ─────────────────────────
/** The opponent of a club in its next scheduled game (club id) or null. */
export function coachOpponent(store, lg, teamId) {
  const m = store.upcoming(lg).find(g => g.homeId === teamId || g.awayId === teamId);
  return m ? (m.homeId === teamId ? m.awayId : m.homeId) : null;
}

/**
 * Name + club logo come from the Hunbasket team page (head coach); the subtitle is a suggestion the operator can overwrite; the quote is typed / pasted
 * (nothing is invented: an empty quote draws nothing); the photo is always an upload. sel = { quote, look, oppId, subtitle, name, srcTitle, srcUrl } (name / src* = a chosen BB1 statement).
 */
export function bindCoach(store, lg, teamId, sel = {}, hasPhoto = false) {
  const v = {}, page = store.teamPage(lg, teamId), head = page?.coaches?.find(x => /vezető/i.test(x.role));
  const src = 'Hunbasket csapatoldal (vezetőedző)';
  v.name = sel.name ? { text: sel.name, source: sel.srcTitle ? `BB1.hu előzetes – a nyilatkozat mondója (${sel.srcTitle})` : 'Kézzel megadott név' }
    : head ? { text: head.name, source: src } : field(null, src);
  const oppId = sel.oppId === undefined ? coachOpponent(store, lg, teamId) : sel.oppId, opp = oppId ? club(lg, oppId)?.short : null;
  v.subtitle = sel.subtitle !== undefined && sel.subtitle !== null
    ? { text: sel.subtitle, source: 'Kézzel írt alcím' }
    : { text: opp ? `${opp} elleni mérkőzés előtt` : '', source: opp ? 'Javaslat a következő mérkőzésből (átírható)' : 'Kézzel írandó (nincs következő mérkőzés az adatokban)' };
  v.quote = { text: String(sel.quote ?? '').trim(), caseMode: coachLook(sel.look), source: sel.quote ? (sel.srcTitle ? `BB1.hu előzetes: ${sel.srcTitle}${sel.srcUrl ? ' – ' + sel.srcUrl : ''}` : 'Beillesztett / beírt nyilatkozat') : 'Kézzel beillesztendő (válassz egy gyűjtött előzetes-nyilatkozatot, vagy illeszd be a szöveget)' };
  v.logo = logo(lg, teamId);
  v.photo = { src: hasPhoto ? 'upload/coachPhoto' : '', source: hasPhoto ? 'Feltöltött fotó' : 'Nincs fotó feltöltve' };
  v.strip = { src: 'strip/coach', source: 'Fix logósor a PSD-ből' };
  return v;
}
