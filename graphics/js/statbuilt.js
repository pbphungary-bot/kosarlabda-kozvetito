// The statbuilt advanced-stats feed (owner 2026-12-01): ONE game's JSON (relayed by the server at /stat, see tools/statbuilt.py) turned into rows of "home value | label | away value".
// Pure functions, no DOM: the catalog X_STATS (what can be ticked, grouped), xKeys (the ticked keys in canonical order), xRow (display text + compare key of one row),
// xGameFor (which FullField game id belongs to a netcasting / Hunbasket game code) and xHeaderGame (the header values of the shared live header).
// Nothing here invents data: a value the feed does not carry is null and is shown as "–", never as 0.

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const side = (o, s) => (o && typeof o === 'object' ? o[s] : undefined);
const both = f => (x, ctx) => ['h', 'a'].map(s => { try { const v = f(x, s, ctx); return v === undefined ? null : v; } catch { return null; } }); // ctx: what a row needs besides the feed (the projected score)
const made = (m, a) => (num(m) === null || num(a) === null ? null : { m, a });
const tag = o => (o && num(o.a) !== null && num(o.m) !== null ? { m: o.m, a: o.a } : null); // a tagged shot group {a, m, …}
const tm = (x, s) => x?.box?.team?.[s] || null;
const mix = (x, s) => x?.x?.mix?.[s] || null;
const pb = (x, s, k) => x?.playbook?.[s]?.[k] || null;
const q = (x, s, k) => num(x?.x?.quarters?.[k]?.[s]);

export const X_GROUPS = [
  ['basic', 'Alap'], ['shoot', 'Dobás'], ['eff', 'Hatékonyság'], ['pts', 'Pontok, támadás-típusok'], ['zone', 'Dobási zónák'], ['ctx', 'Dobás-körülmények'], ['play', 'Játékrendszerek'], ['flow', 'Játékmenet'], ['proj', 'HA ÍGY FOLYTATJUK'],
];
const S = [];
/** kind: int | dec | pct | shoot (made/attempted + %) | time (seconds → m:ss); low = a lower value is the better one; neutral = nobody is marked better */
const add = (group, key, label, title, kind, get, o = {}) => S.push({ group, key, label, title, kind, get: both(get), ...o });

// Alap (the usual box score numbers of the team comparison, for completeness)
add('basic', 'pts', 'PTS', 'Pontok', 'int', (x, s) => num(tm(x, s)?.pts));
add('basic', 'reb', 'REB', 'Lepattanó', 'int', (x, s) => { const t = tm(x, s); return t ? num(t.oreb) + num(t.dreb) : null; });
add('basic', 'oreb', 'OFF REB', 'Támadó lepattanó', 'int', (x, s) => num(tm(x, s)?.oreb));
add('basic', 'dreb', 'DEF REB', 'Védekező lepattanó', 'int', (x, s) => num(tm(x, s)?.dreb));
add('basic', 'ast', 'AST', 'Gólpassz', 'int', (x, s) => num(tm(x, s)?.ast));
add('basic', 'stl', 'STL', 'Labdaszerzés', 'int', (x, s) => num(tm(x, s)?.stl));
add('basic', 'blk', 'BLK', 'Blokk', 'int', (x, s) => num(tm(x, s)?.blk));
add('basic', 'tov', 'TOV', 'Eladott labda', 'int', (x, s) => num(tm(x, s)?.to), { low: true });
add('basic', 'pf', 'FAULT', 'Személyi hiba', 'int', (x, s) => num(tm(x, s)?.pf), { low: true });
// Dobás (the owner's word for shooting, 2026-12-02)
add('shoot', 'fg', 'FG', 'Mezőnydobás', 'shoot', (x, s) => made(tm(x, s)?.fgm, tm(x, s)?.fga));
add('shoot', 'fg2', '2P', 'Kétpontos', 'shoot', (x, s) => { const t = tm(x, s); return t ? made(t.fgm - t.tpm, t.fga - t.tpa) : null; });
add('shoot', 'fg3', '3P', 'Hárompontos', 'shoot', (x, s) => made(tm(x, s)?.tpm, tm(x, s)?.tpa));
add('shoot', 'ft', '1P', 'Büntetődobás', 'shoot', (x, s) => made(tm(x, s)?.ftm, tm(x, s)?.fta));
add('shoot', 'efg', 'eFG%', 'Hatásos dobószázalék (eFG%: a hármasok másfélszeresen számítanak)', 'pct', (x, s) => { const t = tm(x, s); return t && t.fga > 0 ? Math.round(100 * (t.fgm + 0.5 * t.tpm) / t.fga) : null; });
add('shoot', 'ts', 'TS%', 'Valódi dobószázalék (TS%: mezőny + büntetők együtt)', 'pct', (x, s) => { const t = tm(x, s), d = t ? 2 * (t.fga + 0.44 * t.fta) : 0; return t && d > 0 ? Math.round(100 * t.pts / d) : null; });
add('shoot', 'ftr', 'FT RATE', 'Büntetődobás-arány (büntető / mezőnykísérlet, %)', 'pct', (x, s) => num(mix(x, s)?.ftr));
add('shoot', 'astp', 'AST %', 'Gólpassz-arány (a mezőnygólok hány %-át passzolták)', 'pct', (x, s) => num(mix(x, s)?.astp));
add('shoot', 'orebp', 'OREB %', 'Támadó lepattanó-arány (a saját lepattanók hány %-át szerezte meg)', 'pct', (x, s) => num(mix(x, s)?.orebp));
add('shoot', 'fgpts', 'FG PTS', 'Mezőnyből szerzett pont', 'int', (x, s) => num(mix(x, s)?.fgpts));
// Hatékonyság
add('eff', 'poss', 'BIRTOK', 'Támadások (birtoklások) száma', 'int', (x, s) => num(x?.ppp?.[s]?.poss), { neutral: true });
add('eff', 'ppp', 'PT/BIRTOKLÁS', 'Pont támadásonként (birtoklásonként, PPP)', 'dec', (x, s) => (num(x?.ppp?.[s]?.poss) > 0 ? num(x?.ppp?.[s]?.ppp) : null));
add('eff', 'morey', 'MOREY %', 'Gyűrű alatti + hárompontos kísérletek aránya az összes dobásból', 'pct', (x, s) => num(x?.tags?.morey?.[s]?.pct));
// Pontok, támadás-típusok
// kind 'pn' = points with a count in brackets, like the shooting rows' percentage (owner 2026-12-02): the points, and (the number of events they came from)
const pn = (p, n) => (num(p) === null ? null : { p, n: num(n) });
const other = s => (s === 'h' ? 'a' : 'h');
add('pts', 'second', 'PT 2. ESÉLYBŐL', 'Második esély pontok (támadó lepattanó után); zárójelben: a csapat támadó lepattanóinak száma', 'pn', (x, s) => pn(x?.x?.chance?.[s]?.second, tm(x, s)?.oreb));
add('pts', 'offto', 'PT ELADOTTBÓL', 'Pont az ellenfél eladott labdái után; zárójelben: az ellenfél eladott labdáinak száma', 'pn', (x, s) => pn(x?.x?.chance?.[s]?.offto, tm(x, other(s))?.to));
// The "after …" family, one naming style (owner 2026-12-02): points = "PT <honnan>", efficiency = "<honnan> PPP"
for (const [k, pts, ppp, title] of [['transition', 'PT INDÍTÁSBÓL', 'INDÍTÁS PPP', 'gyors támadás (indítás)'], ['off_turnover', 'PT ELADOTT UTÁN', 'ELADOTT UTÁN PPP', 'labdaszerzés / eladott labda utáni támadás'], ['offensive_rebound', 'PT LEPATTANÓ UTÁN', 'LEPATTANÓ UTÁN PPP', 'támadó lepattanó utáni támadás'], ['baseline', 'PT ALAPVONALRÓL', 'ALAPVONAL PPP', 'alapvonali bedobás utáni támadás'], ['sideline', 'PT OLDALVONALRÓL', 'OLDALVONAL PPP', 'oldalvonali bedobás utáni támadás'], ['set', 'PT FELÁLLTBÓL', 'FELÁLLT PPP', 'felállt támadás']]) {
  const id = k === 'off_turnover' ? 'offt' : k === 'offensive_rebound' ? 'offr' : k.slice(0, 5);
  add('pts', `${id}pts`, pts, `Pont – ${title}`, 'int', (x, s) => num(pb(x, s, k)?.pts));
  add('pts', `${id}ppp`, ppp, `Pont támadásonként (PPP) – ${title}`, 'dec', (x, s) => (num(pb(x, s, k)?.poss) > 0 ? num(pb(x, s, k)?.ppp) : null)); // no possession of that kind: no value (not 0.00)
}
for (const k of ['Q1', 'Q2', 'Q3', 'Q4']) add('flow', `q${k[1]}`, `${k[1]}. NEGYED`, `${k[1]}. negyed pontjai`, 'int', (x, s) => q(x, s, k));
// Dobási zónák (tags.zones: attempts, makes, points, % and points per shot)
const ZONES = { RIM: ['GYŰRŰ', 'A gyűrű alatt'], PAINT: ['FESTÉKBŐL', 'Festett terület, a gyűrű alatti részt kivéve'], 'NON PAINT': ['KÖZÉPTÁV', 'Közép-távoli (festetten kívüli kétpontos)'], '3C': ['SAROK 3', 'Sarok hármas'], '3L': ['3 KÜLSŐ', 'Hármas a sarkon kívülről'], '3H': ['3 HOSSZÚ', 'Hármas (3H zóna)'] };
const zone = (x, z, s) => (x?.tags?.zones || []).find(e => e.zone === z)?.[s] || null;
for (const [z, [label, title]] of Object.entries(ZONES)) {
  const k = z.replace(/\W/g, '').toLowerCase();
  add('zone', `z${k}`, label, `${title} – találat / kísérlet`, 'shoot', (x, s) => tag(zone(x, z, s)));
  add('zone', `z${k}p`, `${label} PT/ZÓNA`, `${title} – pont dobásonként`, 'dec', (x, s) => num(zone(x, z, s)?.pps));
}
// Dobás-körülmények (shot tags; the tagging covers only some games, so a group with no shots on either side is greyed in the builder)
const grp = (path, label, title, key) => add('ctx', key, label, `${title} – találat / kísérlet`, 'shoot', (x, s) => { let o = x?.tags; for (const p of path) o = o?.[p]; return tag(o?.[s]); });
grp(['corner', 'corner'], 'SAROK', 'Sarokból', 'ccorner'); grp(['corner', 'above'], 'NEM SAROK', 'Nem a sarokból (hármas)', 'cabove');
grp(['clock', 'early'], 'KORÁN', 'Támadás elején (24–17 mp)', 'cearly'); grp(['clock', 'mid'], 'KÖZBEN', 'Támadás közepén (16–9 mp)', 'cmid'); grp(['clock', 'late'], 'KÉSŐN', 'Támadás végén (8–0 mp)', 'clate');
grp(['catch', 'catch'], 'LABDAFOGÁS', 'Labdafogásból', 'ccatch'); grp(['catch', 'drib'], 'DRIBLI UTÁN', 'Cselezés / dobás labdavezetés után', 'cdrib');
grp(['dribbles', '0'], '0 DRIBLI', 'Dobás 0 dribli után', 'cdr0'); grp(['dribbles', '1'], '1 DRIBLI', 'Dobás 1 dribli után', 'cdr1'); grp(['dribbles', '2+'], '2+ DRIBLI', 'Dobás 2+ dribli után', 'cdr2');
grp(['contest', 'open'], 'SZABAD', 'Szabad (nem fogott) dobás', 'copen'); grp(['contest', 'cont'], 'FOGOTT', 'Fogott dobás', 'ccont');
grp(['transition', 'trans'], 'GYORS TÁM.', 'Gyors támadásból', 'ctrans'); grp(['transition', 'half'], 'FELÁLLT TÁM.', 'Felállt támadásból', 'chalf');
// Játékrendszerek (play types)
for (const [p, label, title] of [['handler', 'PNR LABDAV.', 'Pick-and-roll: labdavezető'], ['roll', 'PNR GÖRDÜLŐ', 'Pick-and-roll: gördülő'], ['pop', 'PNR POP', 'Pick-and-roll: kiálló (pop)']])
  add('play', `pnr${p}`, label, `${title} – találat / kísérlet`, 'shoot', (x, s) => tag(x?.pt?.pnr?.[p]?.[s]));
for (const [p, key, label, title] of [['PnR Handler', 'sprnr', 'PNR', 'Pick-and-roll labdavezető'], ['Spot', 'sspot', 'SPOT-UP', 'Kipasszolt dobás (spot-up)'], ['Handoff', 'shand', 'HANDOFF', 'Átadás-elzárás (handoff)'], ['Post', 'spost', 'POST', 'Alacsony poszt'], ['Transition', 'strans', 'GYORS', 'Gyors támadás'], ['Iso', 'siso', 'ISO', 'Egy az egy (izoláció)'], ['Off-screen', 'soff', 'ELZÁRÁSRÓL', 'Elzárásról (off-screen)'], ['Putback', 'sput', 'PUTBACK', 'Visszatáp (putback)']])
  add('play', key, label, `${title} – találat / kísérlet`, 'shoot', (x, s) => tag(x?.strip?.sub?.[s]?.[p]));
for (const [p, key, label, title] of [['onball', 'conb', 'LABDÁVAL', 'Labdával (on-ball) játék'], ['offball', 'coff', 'LABDA NÉLKÜL', 'Labda nélküli (off-ball) játék'], ['transition', 'ctra', 'ÁTMENET', 'Átmenet (transition)']])
  add('play', key, label, `${title} – találat / kísérlet`, 'shoot', (x, s) => tag(x?.strip?.cat?.[s]?.[p]));
// Játékmenet
add('flow', 'dlong', 'MAX. KOSÁRCSEND', 'Leghosszabb pontszerzés nélküli szakasz (idő)', 'time', (x, s) => num(x?.x?.drought?.[s]?.longest), { low: true });
add('flow', 'dnow', 'AKT. KOSÁRCSEND', 'Jelenlegi pontszerzés nélküli szakasz (idő)', 'time', (x, s) => num(x?.x?.drought?.[s]?.now), { low: true });
add('flow', 'bigl', 'MAX ELŐNY', 'Legnagyobb előny a meccsen (pont)', 'int', (x, s) => num(x?.x?.lead?.big?.[s]?.v));
add('flow', 'tf', 'CSAPATFAUL', 'Csapatfaul az aktuális negyedben', 'int', (x, s) => num(x?.x?.fouls?.team?.[s]), { low: true });
add('flow', 'tout', 'IDŐKÉRÉS', 'Kivett időkérések száma', 'int', (x, s) => (Array.isArray(x?.x?.timeouts) ? x.x.timeouts.filter(t => t.side === s).length : null), { neutral: true });

// HA ÍGY FOLYTATJUK (owner 2026-12-02): the projected end score, a playful suggestion (graphics/js/projection.js); only while it means something (live, minute 5–38 of regulation time), else no value
add('proj', 'proj', 'HA ÍGY FOLYTATJUK', 'Becsült végeredmény – játékos tipp: ha így folytatják a tempót és a hatékonyságot (a csapatok előzetes tudásával súlyozva); csak élő meccsen, a 5. és a 38. perc között', 'int', (x, s, ctx) => (ctx?.proj ? ctx.proj[s === 'h' ? 0 : 1] : null));
export const X_STATS = S;
export const X_DEFAULT = ['efg', 'ppp', 'second', 'offto', 'dlong'];
export const X_MAX = 16; // rows on one graphic (the layout scales down; more would not read)
/** The ticked keys in catalog order, known keys only, at most X_MAX; nothing valid = the default package. */
export const xKeys = keys => { const k = X_STATS.map(x => x.key).filter(x => (keys || []).includes(x)).slice(0, X_MAX); return k.length ? k : X_DEFAULT.slice(); };
/** The rows that really appear: the ticked ones without the rows the owner switched off for everybody (server `hiddenX`); if nothing is left, the default package (without hidden rows), else one row. */
export function xVisibleKeys(keys, hidden = []) {
  const h = new Set(hidden || []), k = xKeys(keys).filter(x => !h.has(x));
  if (k.length) return k;
  const d = X_DEFAULT.filter(x => !h.has(x)); if (d.length) return d;
  return X_STATS.map(x => x.key).filter(x => !h.has(x)).slice(0, 1);
}
export const xStat = key => X_STATS.find(x => x.key === key);

export const fmtTime = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
/** One row of the graphic: for each side the shown text (+ percentage run for shooting) and the number the two sides are compared by (null = nothing to compare). */
export function xRow(stat, x, ctx) {
  const [h, a] = stat.get(x, ctx);
  const one = v => {
    if (v === null || v === undefined) return { text: '–', cmp: null, missing: true };
    if (stat.kind === 'shoot') { const pct = v.a > 0 ? Math.round(100 * v.m / v.a) : null; return { text: `${v.m}/${v.a}`, pct: pct === null ? null : ` (${pct}%)`, cmp: v.a > 0 ? v.m / v.a : null }; }
    if (stat.kind === 'pn') return { text: String(v.p), pct: v.n === null ? null : ` (${v.n})`, cmp: v.p }; // points, the count after them in brackets at 2/3 size
    if (stat.kind === 'pct') return { text: `${v}%`, cmp: v };
    if (stat.kind === 'dec') return { text: v.toFixed(2), cmp: v };
    if (stat.kind === 'time') return { text: fmtTime(v), cmp: v };
    return { text: String(v), cmp: v };
  };
  const H = one(h), A = one(a);
  let better = null; // 'h' | 'a' | null
  if (!stat.neutral && H.cmp !== null && A.cmp !== null && H.cmp !== A.cmp) better = (H.cmp > A.cmp) !== !!stat.low ? 'h' : 'a';
  return { h: H, a: A, better };
}
/** Does the feed carry anything for this stat? (false: no value, or a shot group nobody attempted – the builder greys it) */
export function xHasData(stat, x, ctx) {
  const v = stat.get(x, ctx);
  if (stat.kind === 'shoot') return v.some(o => o && o.a > 0);
  return v.some(o => o !== null);
}

/** Header values for the shared live header (logos, score, period, time) from the feed: a game-like object. names: the Hunbasket names of the two clubs (from data/statbuilt_games.json), so the logos are found. */
export function xHeaderGame(x, names = {}) {
  const T = x?.info?.teams || {}, st = x?.state || {};
  const team = s => { const t = T[s] || {}, n = names[t.id] || t.full_name || t.name || ''; return { name: n, short: n }; };
  const m = String(st.period || '').match(/^Q(\d)$/), ot = String(st.period || '').match(/^OT(\d*)$/i);
  const period = m ? Number(m[1]) : ot ? 4 + (Number(ot[1]) || 1) : 0;
  return { teams: { home: team('h'), away: team('a') }, score: { home: num(st.h) ?? num(T.h?.score) ?? 0, away: num(st.a) ?? num(T.a?.score) ?? 0 }, finished: !!st.final, period, clockText: st.clock || '', started: !!(st.live || st.final) };
}
/** Header texts: "3. NEGYED" / "HOSSZABBÍTÁS" / "" and the clock "9:26" / "VÉGE" / "" (before the game). */
export function xPeriodLabel(g) { return g.finished || !g.started ? '' : g.period > 5 ? `${g.period - 4}. HOSSZABBÍTÁS` : g.period === 5 ? 'HOSSZABBÍTÁS' : `${g.period}. NEGYED`; }
export function xTimeLabel(g) { return g.finished ? 'VÉGE' : g.started ? g.clockText : ''; }

/** The FullField game id of a netcasting / Hunbasket game: the pair of club names decides (every pair meets once per regular season; data/statbuilt_games.json). null when it is not listed.
 *  matches: the league's schedule (data/<league>.json `matches`), games: data/statbuilt_games.json. */
export function xGameFor(code, matches, games, league) {
  const L = games?.leagues?.[league]; if (!L) return null;
  const m = (matches || []).find(e => String(e.url || '').split('/').pop() === code); if (!m) return null;
  const byName = {}; for (const [id, t] of Object.entries(L.teams)) { byName[t.hunbasket] = id; byName[t.name] = id; }
  const h = byName[m.home], a = byName[m.away]; if (!h || !a) return null;
  const g = L.games.filter(e => String(e.home) === String(h) && String(e.away) === String(a));
  return g.length === 1 ? { gid: g[0].gid, names: Object.fromEntries(Object.entries(L.teams).map(([id, t]) => [id, t.hunbasket])) } : null;
}

/** Both directions of "which game is which" (owner 2026-12-01): a Hunbasket / netcasting game code or link, OR a statbuilt (FullField) game id, in; the other id out.
 *  input: "hun_134875", a Hunbasket / mkosz / netcasting link, "723615" (statbuilt id) or "134875" (the bare Hunbasket number) or a link that ends in an id. matchesBy: { men: [...], women: [...] } (data/<league>.json `matches`), games: data/statbuilt_games.json.
 *  Returns { league, code, gid, home, away, round } or null (not listed: playoff / cup / youth until their ids are supplied). */
export function xFindGame(input, matchesBy, games) {
  const text = String(input || '').trim();
  const code = (text.match(/\b(w?hun[a-z0-9]*_\d{3,8})\b/i) || [])[1]?.toLowerCase();
  const gidText = code ? null : (text.match(/(?:^|[^\d])(\d{5,9})(?:$|[^\d])/) || [])[1];
  for (const league of ['men', 'women']) {
    const matches = matchesBy?.[league] || [], L = games?.leagues?.[league]; if (!L) continue;
    if (code) {
      const m = matches.find(e => String(e.url || '').split('/').pop() === code), hit = m && xGameFor(code, matches, games, league);
      if (hit) return { league, code, gid: hit.gid, home: m.home, away: m.away, round: parseInt(m.round, 10) || null };
    } else if (gidText) {
      const e = L.games.find(q => String(q.gid) === gidText);
      if (!e) { // not a statbuilt id: the bare number of a Hunbasket game (whun_135569 -> 135569)
        const m = matches.find(q => String(q.url || '').split('/').pop().endsWith('_' + gidText)), hit = m && xGameFor(String(m.url).split('/').pop(), matches, games, league);
        if (hit) return { league, code: String(m.url).split('/').pop(), gid: hit.gid, home: m.home, away: m.away, round: parseInt(m.round, 10) || null };
        continue;
      }
      const nm = id => L.teams[String(id)]?.hunbasket, home = nm(e.home), away = nm(e.away);
      const m = matches.find(q => q.home === home && q.away === away);
      return m ? { league, code: String(m.url).split('/').pop(), gid: e.gid, home, away, round: e.round } : null;
    }
  }
  return null;
}
