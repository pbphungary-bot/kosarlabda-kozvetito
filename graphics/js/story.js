// Voiceover fact sheet of a finished game (owner 2026-12-17: "I do the voiceover, I need the script": the story of the game, position and W/L before the game,
// quarter by quarter score, runs, team stats that stand out (also advanced), best scorers and their stat lines).
// Pure functions: the feed of the game (netcasting, decoded by live.js) + the league's results (data/<league>.json) go in, a plain Hungarian text comes out.
// Rules of the project hold: nothing is invented (what the data does not say is left out or marked), men and women are never mixed, every number is counted from the play-by-play.
import { parseGame, gameClock } from './live.js';

const SHOT_POINTS = { 1: 2, 2: 2, 3: 3, 4: 1, 5: 2 }; // the netcasting page's own table (see live.js)
const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const pct = (m, a) => (a > 0 ? 100 * m / a : null);
const pctText = v => (v === null ? '–' : `${f1(v)}%`);

// ───────────────────────── names ─────────────────────────
/** A name of the feed ("ROZMAN Lilla Anna", "Dempsey-Toney Ky") as it is read aloud: surname first, capitals only at the start of a word, at most two given names. */
export function niceName(full) {
  const w = String(full || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const cap = s => (s.length > 1 && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (m, p, c) => p + c.toUpperCase()) : s);
  return w.slice(0, 3).map(cap).join(' ');
}

// ───────────────────────── before the game: record and position ─────────────────────────
const stamp = m => {
  const d = String(m.date || '').match(/\d+/g) || [], t = String(m.time || '').match(/\d+/g) || [];
  return d.length >= 3 ? ((+d[0] * 100 + +d[1]) * 100 + +d[2]) * 10000 + (+t[0] || 0) * 100 + (+t[1] || 0) : null;
};
/** "96–77" → { h: 96, a: 77 }; anything else (a game not played yet: "Előzetes") → null. */
export const parseResult = r => { const x = String(r || '').match(/^(\d+)\s*[–-]\s*(\d+)$/); return x ? { h: +x[1], a: +x[2] } : null; };

/**
 * The league table as it was BEFORE the game `m` (only games that started earlier count): per team wins, losses, league points (win 2, loss 1), the last results and the
 * rank by league points. Teams on the same points share the rank (`tied` = how many are level): the tie-break rules are NOT applied here, so a shared place is said as shared.
 * Returns { home, away } with { w, l, pts, rank, tied, form: ['W','L'…] (newest last), streak: { kind, n } } or null for a team without a played game yet.
 */
export function preGame(matches, m) {
  const t0 = stamp(m); if (t0 === null) return null;
  const done = (matches || []).filter(x => x.status === 'finished' && parseResult(x.result) && stamp(x) !== null && stamp(x) < t0).sort((a, b) => stamp(a) - stamp(b));
  const tab = new Map(), row = n => { if (!tab.has(n)) tab.set(n, { w: 0, l: 0, pts: 0, form: [] }); return tab.get(n); };
  for (const x of done) {
    const r = parseResult(x.result), h = row(x.home), a = row(x.away), hw = r.h > r.a;
    h.w += hw ? 1 : 0; h.l += hw ? 0 : 1; a.w += hw ? 0 : 1; a.l += hw ? 1 : 0;
    h.pts += hw ? 2 : 1; a.pts += hw ? 1 : 2; h.form.push(hw ? 'W' : 'L'); a.form.push(hw ? 'L' : 'W');
  }
  const info = name => {
    const r = tab.get(name); if (!r) return null;
    const better = [...tab.values()].filter(x => x.pts > r.pts).length, level = [...tab.values()].filter(x => x.pts === r.pts).length;
    let n = 0; const last = r.form.at(-1); for (let i = r.form.length - 1; i >= 0 && r.form[i] === last; i--) n++;
    return { w: r.w, l: r.l, pts: r.pts, rank: better + 1, tied: level, form: r.form.slice(-5), streak: { kind: last, n }, teams: tab.size };
  };
  return { home: info(m.home), away: info(m.away) };
}
const placeText = i => (i.tied > 1 ? `${i.rank}. hely (${i.pts} pont; ${i.tied} csapat azonos pontszámon)` : `${i.rank}. hely (${i.pts} pont)`);
const formText = i => i.form.map(x => (x === 'W' ? 'GY' : 'V')).join(' ');

// ───────────────────────── the play-by-play: scoring events, runs, leads ─────────────────────────
/** The made shots of the feed in game order: { gt, side, pts, home, away } with the score after each. */
export function scoringEvents(feed) {
  const out = []; let h = 0, a = 0;
  const rows = (feed?.f || []).map((e, i) => [e, i]).sort((x, y) => (Number(x[0].gt) || 0) - (Number(y[0].gt) || 0) || x[1] - y[1]).map(x => x[0]);
  for (const e of rows) {
    if (Number(e[2]) !== 1000) continue;
    const side = e[1] === '1' ? 'home' : 'away', pts = SHOT_POINTS[Number(e[6])] ?? 2;
    if (side === 'home') h += pts; else a += pts;
    out.push({ gt: Number(e.gt) || 0, side, pts, home: h, away: a });
  }
  return out;
}
/** "2. negyed 6:41" / "1. hosszabbítás 2:10": the game time in the words of the broadcast (time LEFT in the period). */
export function clockText(gt) {
  const c = gameClock(gt), len = c.period <= 4 ? 600 : 300, left = Math.max(0, len - c.elapsed), mm = Math.floor(left / 60), ss = Math.round(left % 60);
  const t = `${mm}:${String(ss === 60 ? 59 : ss).padStart(2, '0')}`;
  return c.period <= 4 ? `${c.period}. negyed ${t}` : `${c.period - 4}. hosszabbítás ${t}`;
}
/**
 * The scoring runs of at least `min` points, biggest swing first: one team scores while the other scores at most ONE basket (owner 2026-12-17: "13–2 is a run too, one field
 * goal inside a run by the opponent is the maximum"). A run starts with a basket of the running team, ends with its last basket before the opponent's SECOND one, and overlapping runs keep only the biggest. Returns { side, pts, opp (points the other team scored inside), start, end, before }.
 */
export function runs(events, min = 8) {
  const all = [];
  for (let i = 0; i < events.length; i++) {
    const side = events[i].side;
    if (i > 0 && events[i - 1].side === side) continue; // a run starts at the first basket of a scoring streak
    let pts = 0, opp = 0, oppN = 0, last = -1;
    for (let j = i; j < events.length; j++) {
      const e = events[j];
      if (e.side === side) { pts += e.pts; last = j; } else { if (++oppN > 1) break; opp += e.pts; }
    }
    // the interrupting basket must lie INSIDE the run: trim a trailing opponent basket
    let o = 0; for (let j = i; j <= last; j++) if (events[j].side !== side) o += events[j].pts;
    const r = { side, pts, opp: o, start: events[i], end: events[last], i, last, before: { home: events[i].home - (side === 'home' ? events[i].pts : 0), away: events[i].away - (side === 'away' ? events[i].pts : 0) } };
    if (pts >= min) all.push(r);
  }
  // biggest swing first; a run overlapping an already chosen one is the same stretch of the game, so it is dropped
  const ranked = all.sort((x, y) => (y.pts - y.opp) - (x.pts - x.opp) || y.pts - x.pts || x.start.gt - y.start.gt), keep = [];
  for (const r of ranked) if (!keep.some(q => r.i <= q.last && q.i <= r.last)) keep.push(r);
  return keep.map(({ i, last, ...r }) => r);
}
/** Lead statistics: the biggest lead of both teams (and when), lead changes, times tied (after the start), and the score after every period. */
export function leadStats(events) {
  const big = { home: { n: 0, gt: 0 }, away: { n: 0, gt: 0 } }; let changes = 0, ties = 0, leader = 0;
  for (const e of events) {
    const d = e.home - e.away;
    if (d > big.home.n) big.home = { n: d, gt: e.gt, score: [e.home, e.away] };
    if (-d > big.away.n) big.away = { n: -d, gt: e.gt, score: [e.home, e.away] };
    const s = Math.sign(d);
    if (s === 0) { if (leader !== 0) ties++; } else { if (leader !== 0 && s !== leader) changes++; leader = s; }
  }
  return { big, changes, ties };
}

/**
 * Points off turnovers and second-chance points per team, from the play-by-play (owner 2026-12-17). A window opens for team Y when the other team X turns the ball over
 * (points off turnovers) or Y takes an offensive rebound (second chance). It counts Y's points and closes when X scores or takes a rebound, when Y turns it over, or at the end of
 * the period; after Y's own basket only the free throws of the same play (and-one) still count. Both counters are independent, so one possession that starts with a turnover and
 * continues with an offensive rebound feeds both. Returns { home: { offTov, second }, away: { … } }.
 */
export function chancePoints(feed) {
  const res = { home: { offTov: 0, second: 0 }, away: { offTov: 0, second: 0 } };
  const rows = (feed?.f || []).map((e, i) => [e, i]).sort((x, y) => (Number(x[0].gt) || 0) - (Number(y[0].gt) || 0) || x[1] - y[1]).map(x => x[0]);
  const win = { home: { offTov: 0, second: 0 }, away: { offTov: 0, second: 0 } }; // 0 closed, 1 open, 2 after the team's own field goal (only its free throws still count)
  const KINDS = ['offTov', 'second'], closeAll = side => { for (const k of KINDS) win[side][k] = 0; };
  let period = 0;
  for (const e of rows) {
    const kod = Number(e[2]); if (![1000, 1002, 1003, 1005, 2002, 2003, 2005].includes(kod)) continue;
    const side = e[1] === '1' ? 'home' : 'away', other = side === 'home' ? 'away' : 'home';
    const pr = gameClock(Number(e.gt) || 0).period; if (pr !== period) { period = pr; closeAll('home'); closeAll('away'); }
    if (kod === 1000) {
      const pts = SHOT_POINTS[Number(e[6])] ?? 2, isFt = pts === 1;
      for (const k of KINDS) {
        const w = win[side][k];
        if (w === 1 || (w === 2 && isFt)) { res[side][k] += pts; if (!isFt) win[side][k] = 2; } else if (w === 2) win[side][k] = 0;
      }
      closeAll(other); // the other team has had the ball taken away by this score
    } else if (kod === 1002 || kod === 2002) { closeAll(side); closeAll(other); } // a defensive rebound: the possession changes
    else if (kod === 1005 || kod === 2005) { closeAll(side); closeAll(other); win[other].offTov = 1; } // own turnover ends own window; the other team now has the ball
    else { closeAll(other); win[side].second = 1; } // an offensive rebound: the team keeps the ball, a second chance starts
  }
  return res;
}

// ───────────────────────── the box score: team lines, advanced numbers, standouts ─────────────────────────
const fgm = t => t.fg2m + t.fg3m, fga = t => t.fg2a + t.fg3a;
/** Per team: shooting percentages, eFG%, TS%, possessions (FGA + 0.44 FTA − OREB + TOV), points per 100 possessions, bench points, assists per turnover. */
export function teamLines(g) {
  const out = {};
  for (const s of ['home', 'away']) {
    const t = g.teams[s].team, pl = g.players.filter(p => p.side === s && p.inRoster);
    const poss = fga(t) + 0.44 * t.fta - t.oreb + t.tov;
    out[s] = {
      t, pts: t.pts, fg: [fgm(t), fga(t)], fg3: [t.fg3m, t.fg3a], ft: [t.ftm, t.fta],
      fgPct: pct(fgm(t), fga(t)), fg3Pct: pct(t.fg3m, t.fg3a), ftPct: pct(t.ftm, t.fta),
      efg: fga(t) ? 100 * (fgm(t) + 0.5 * t.fg3m) / fga(t) : null,
      ts: fga(t) + 0.44 * t.fta > 0 ? 100 * t.pts / (2 * (fga(t) + 0.44 * t.fta)) : null,
      poss, tovPct: poss > 0 ? 100 * t.tov / poss : null,
      bench: pl.filter(p => !p.starter).reduce((a, p) => a + p.stat.pts, 0),
      astTov: t.tov ? t.ast / t.tov : null,
    };
  }
  for (const [s, o] of [['home', 'away'], ['away', 'home']]) {
    const poss = (out[s].poss + out[o].poss) / 2; // the two teams' possessions differ by a few: the average is the game's
    out[s].ortg = poss > 0 ? 100 * out[s].pts / poss : null; out[s].drtg = poss > 0 ? 100 * out[o].pts / poss : null; out.poss = poss;
  }
  return out;
}
/** What stands out between the two teams: candidates with a weight (how far over its threshold), the biggest few, as Hungarian sentences. */
export function standouts(g, L, max = 5) {
  const name = s => g.teams[s].short || g.teams[s].name, c = [];
  const add = (w, text) => { if (Number.isFinite(w) && w >= 1) c.push({ w, text }); };
  const t = s => L[s].t, both = (label, f) => `${label}: ${name('home')} ${f('home')} | ${name('away')} ${f('away')}`;
  for (const [s, o] of [['home', 'away'], ['away', 'home']]) { // the team that is ahead on a measure is the subject: weight = how far over its threshold the gap is
    add((L[s].efg - L[o].efg) / 8, both('Hatásos dobószázalék (eFG%)', x => pctText(L[x].efg)));
    if (t(s).fg3a >= 8) add((L[s].fg3Pct - (L[o].fg3Pct ?? 0)) / 20, both('Hármas', x => `${t(x).fg3m}/${t(x).fg3a} (${pctText(L[x].fg3Pct)})`));
    add((t(s).tov - t(o).tov) / 5, both('Eladott labda', x => `${t(x).tov}`));
    add((t(s).reb - t(o).reb) / 8, both('Lepattanó', x => `${t(x).reb}`));
    add((t(s).oreb - t(o).oreb) / 5, both('Támadó lepattanó', x => `${t(x).oreb}`));
    add((t(s).fta - t(o).fta) / 8, both('Büntetőt dobott', x => `${t(x).ftm}/${t(x).fta}`));
    add((L[s].offTov - L[o].offTov) / 8, both('Pont az ellenfél eladott labdáiból', x => `${L[x].offTov}`));
    add((L[s].second - L[o].second) / 8, both('Második esély pontjai', x => `${L[x].second}`));
    add((t(s).ast - t(o).ast) / 6, both('Gólpassz', x => `${t(x).ast}`));
    add(t(s).stl / 10, both('Labdaszerzés', x => `${t(x).stl}`));
    add(t(s).blk / 6, both('Blokk', x => `${t(x).blk}`));
    add((L[s].bench - L[o].bench) / 15, both('A cserék pontjai', x => `${L[x].bench}`));
    if (t(s).fta >= 8 && L[s].ftPct < 60) add(1.2, `${name(s)} büntetője gyenge: ${t(s).ftm}/${t(s).fta} (${pctText(L[s].ftPct)}).`);
  }
  const seen = new Set(); // the same line can win from both sides' view: keep it once
  return c.sort((a, b) => b.w - a.w).filter(x => (seen.has(x.text) ? false : seen.add(x.text))).slice(0, max).map(x => x.text);
}

// ───────────────────────── players ─────────────────────────
/** The best scorers of a side with their stat lines (points first, VAL breaks ties) and notable games (double / triple doubles). */
export function topScorers(g, side, n = 3) {
  const pl = g.players.filter(p => p.side === side && p.inRoster && (p.seconds > 0 || p.stat.pts > 0 || p.stat.reb > 0 || p.stat.ast > 0)).sort((a, b) => b.stat.pts - a.stat.pts || b.eff - a.eff);
  return pl.slice(0, n).map(p => {
    const s = p.stat, line = [`${s.pts} pont`, `mezőny ${s.fg2m + s.fg3m}/${s.fg2a + s.fg3a}`, `hármas ${s.fg3m}/${s.fg3a}`, `büntető ${s.ftm}/${s.fta}`, `${p.reb} lepattanó`, `${s.ast} gólpassz`];
    if (s.stl) line.push(`${s.stl} labdaszerzés`); if (s.blk) line.push(`${s.blk} blokk`); if (s.tov) line.push(`${s.tov} eladott labda`);
    return { name: niceName(p.name), number: p.number, text: `${niceName(p.name)}${p.number ? ` (${p.number}.)` : ''}: ${line.join(', ')}${p.seconds ? `, ${Math.round(p.seconds / 60)} perc` : ''}, VAL ${p.eff}, +/- ${p.pm > 0 ? '+' : ''}${p.pm}`, pts: s.pts };
  });
}
export function doubles(g) {
  const out = [];
  for (const p of g.players.filter(x => x.inRoster)) {
    const s = p.stat, cats = [s.pts, p.reb, s.ast, s.stl, s.blk].filter(v => v >= 10).length;
    if (cats >= 3) out.push(`${niceName(p.name)}: triple-double (${s.pts} pont, ${p.reb} lepattanó, ${s.ast} gólpassz)`);
    else if (cats === 2) out.push(`${niceName(p.name)}: double-double (${s.pts} pont, ${p.reb} lepattanó, ${s.ast} gólpassz)`);
  }
  return out;
}

// ───────────────────────── the sheet ─────────────────────────
const periodName = i => (i < 4 ? `${i + 1}. negyed` : `${i - 3}. hosszabbítás`);
/**
 * The whole fact sheet of a finished game as plain Hungarian text.
 *   feed = the decoded netcasting feed, code = its game code, pre = preGame(...) result (or null), notes = extra warnings.
 * Returns { text, facts } (facts = the structured numbers, for the tests).
 */
export function gameSheet(feed, code, pre = null) {
  const g = parseGame(feed, code); if (!g) return null;
  const ev = scoringEvents(feed), L = teamLines(g), cp = chancePoints(feed), lead = leadStats(ev), rn = runs(ev), sc = g.score;
  const H = g.teams.home.short || g.teams.home.name, A = g.teams.away.short || g.teams.away.name;
  const win = sc.home > sc.away ? 'home' : 'away', lose = win === 'home' ? 'away' : 'home', nm = s => (s === 'home' ? H : A);
  const q = g.quarters, np = Math.max(q.home.length, q.away.length), P = i => ({ h: q.home[i] || 0, a: q.away[i] || 0 });
  const out = [], warn = [];
  const sumHome = q.home.reduce((a, b) => a + b, 0), sumAway = q.away.reduce((a, b) => a + b, 0);
  if (sumHome !== sc.home || sumAway !== sc.away) warn.push(`A negyedek összege (${sumHome}–${sumAway}) eltér a végeredménytől (${sc.home}–${sc.away}): ellenőrizd.`);
  if (!g.finished) warn.push('A mérkőzés a feed szerint még nem ért véget (vagy nem teljes a feed).');

  // 1. header
  out.push(`${H} – ${A}  ${sc.home}–${sc.away}`);
  out.push([g.round && `${g.round}. forduló`, g.date, g.arena].filter(Boolean).join(' · '));
  if (g.referees.length) out.push(`Játékvezetők: ${g.referees.join(', ')}`);
  for (const w of warn) out.push(`⚠ ${w}`);

  // 2. before the game
  out.push('', 'A MECCS ELŐTT');
  if (pre?.home && pre?.away) {
    for (const [s, i] of [['home', pre.home], ['away', pre.away]]) {
      out.push(`- ${nm(s)}: ${i.w}–${i.l} (győzelem–vereség), tabella: ${placeText(i)}, legutóbbi meccsei: ${formText(i)}${i.streak.n >= 2 ? ` – ${i.streak.kind === 'W' ? 'győzelmi' : 'vereség-'}sorozat: ${i.streak.n} meccs` : ''}.`);
    }
    out.push('(A tabella a meccs előtti eredményekből számolt, 2 pont a győzelem, 1 a vereség; azonos pontszámnál a Hunbasket sorrendje dönt, ezt itt nem alkalmazzuk.)');
  } else out.push('- Nincs adat a meccs előtti állásról (a bajnokság első meccse, vagy hiányzik az eredménylista).');

  // 3. story
  out.push('', 'A MECCS TÖRTÉNETE (vázlat, a számok a játékról játékból)');
  const wq = Array.from({ length: np }, (_, i) => (P(i).h > P(i).a ? 'home' : P(i).h < P(i).a ? 'away' : null));
  const marg = Math.abs(sc.home - sc.away);
  out.push(`- Győztes: ${nm(win)}, ${Math.max(sc.home, sc.away)}–${Math.min(sc.home, sc.away)} (${nm(lose)} ellen; különbség: ${marg} pont${np > 4 ? `, ${np - 4} hosszabbítással` : ''}).`);
  const hh = P(0).h + P(1).h, ha = P(0).a + P(1).a;
  out.push(`- Félidő: ${hh === ha ? `döntetlen, ${hh}–${ha}` : `${nm(hh > ha ? 'home' : 'away')} vezetett, ${Math.max(hh, ha)}–${Math.min(hh, ha)}`}.`);
  const bigW = lead.big[win], bigL = lead.big[lose];
  if (bigW.n) out.push(`- A győztes legnagyobb előnye: ${nm(win)} ${bigW.n} pont (${bigW.score[0]}–${bigW.score[1]}, ${clockText(bigW.gt)}).`);
  if (bigL.n >= 5) out.push(`- A vesztes legnagyobb előnye: ${nm(lose)} ${bigL.n} pont (${bigL.score[0]}–${bigL.score[1]}, ${clockText(bigL.gt)}).`);
  out.push(`- Vezetőváltás: ${lead.changes}, döntetlen (a kezdés után): ${lead.ties}.`);
  if (rn[0]) out.push(`- A meccs legnagyobb sorozata: ${nm(rn[0].side)} ${rn[0].pts}–${rn[0].opp} (${clockText(rn[0].start.gt)} → ${clockText(rn[0].end.gt)}; állás: ${rn[0].before.home}–${rn[0].before.away} → ${rn[0].end.home}–${rn[0].end.away}).`);
  const t1 = topScorers(g, win, 1)[0];
  if (t1) out.push(`- A győztes legjobbja: ${t1.name} (${nm(win)}), ${t1.pts} pont.`);
  const t2 = topScorers(g, lose, 1)[0];
  if (t2) out.push(`- A vesztes legjobbja: ${t2.name} (${nm(lose)}), ${t2.pts} pont.`);

  // 4. quarter by quarter
  out.push('', 'NEGYEDRŐL NEGYEDRE');
  let ch = 0, ca = 0;
  for (let i = 0; i < np; i++) { const p = P(i); ch += p.h; ca += p.a; out.push(`- ${periodName(i)}: ${p.h}–${p.a} (${wq[i] ? nm(wq[i]) + ' nyerte' : 'döntetlen'}), állás utána: ${ch}–${ca}`); }
  out.push(`  Negyedek (hazai–vendég): ${Array.from({ length: np }, (_, i) => `${P(i).h}–${P(i).a}`).join(' | ')}`);

  // 5. runs
  out.push('', 'SOROZATOK (legalább 8 pont; az ellenfél legfeljebb egy kosarat dobhat közben; időrendben)');
  if (!rn.length) out.push('- Nem volt 8 pontos sorozat.');
  for (const r of rn.slice(0, 5).sort((x, y) => x.start.gt - y.start.gt)) out.push(`- ${nm(r.side)} ${r.pts}–${r.opp}: ${clockText(r.start.gt)} → ${clockText(r.end.gt)}; állás: ${r.before.home}–${r.before.away} → ${r.end.home}–${r.end.away}`);

  // 6. team stats
  for (const x of ['home', 'away']) { L[x].offTov = cp[x].offTov; L[x].second = cp[x].second; }
  out.push('', 'CSAPATSTATISZTIKA');
  const row = (label, f) => out.push(`- ${label}: ${H} ${f(L.home)} | ${A} ${f(L.away)}`);
  row('Mezőny', l => `${l.fg[0]}/${l.fg[1]} (${pctText(l.fgPct)})`); row('Hármas', l => `${l.fg3[0]}/${l.fg3[1]} (${pctText(l.fg3Pct)})`); row('Büntető', l => `${l.ft[0]}/${l.ft[1]} (${pctText(l.ftPct)})`);
  row('Lepattanó (támadó)', l => `${l.t.reb} (${l.t.oreb})`); row('Gólpassz', l => `${l.t.ast}`); row('Labdaszerzés', l => `${l.t.stl}`); row('Blokk', l => `${l.t.blk}`);
  row('Pont az ellenfél eladott labdáiból', l => `${l.offTov}`); row('Második esély pontjai', l => `${l.second}`);
  row('Eladott labda', l => `${l.t.tov}`); row('Személyi hiba', l => `${l.t.pf}`); row('Cserék pontjai', l => `${l.bench}`);
  out.push('', 'AMI KIÜT A MECCSBŐL');
  const st = standouts(g, L);
  if (!st.length) out.push('- Nincs kiugró eltérés a két csapat számai között.');
  for (const s of st) out.push(`- ${s}`);
  out.push('', 'HALADÓ MUTATÓK (a játékról játékból számolva)');
  row('eFG% (hatásos dobószázalék)', l => pctText(l.efg)); row('TS% (valódi dobószázalék)', l => pctText(l.ts));
  row('Támadás 100 labdabirtoklásra (ORtg)', l => (l.ortg === null ? '–' : f1(l.ortg))); row('Védekezés 100 labdabirtoklásra (DRtg)', l => (l.drtg === null ? '–' : f1(l.drtg))); row('Eladott labda aránya', l => pctText(l.tovPct));
  row('Gólpassz / eladott labda', l => (l.astTov === null ? '–' : f1(l.astTov)));
  out.push(`- Tempó: kb. ${f1(L.poss)} labdabirtoklás csapatonként (a mezőnydobás + 0,44 × büntető − támadó lepattanó + eladott labda becslése).`);

  // 7. players
  out.push('', 'A LEGJOBBAK');
  for (const s of ['home', 'away']) { out.push(`${nm(s)}:`); for (const p of topScorers(g, s)) out.push(`- ${p.text}`); }
  const dd = doubles(g); if (dd.length) { out.push('', 'KÜLÖNLEGES TELJESÍTMÉNYEK'); for (const d of dd) out.push(`- ${d}`); }
  out.push('', 'Forrás: MKOSZ netcasting játékról játékra adat; a meccs előtti állás a Hunbasket eredményeiből számolva. Semmi nincs kitalálva.');
  return { text: out.join('\n'), facts: { score: sc, quarters: q, runs: rn, lead, lines: L, warn, home: H, away: A } };
}

/**
 * The file name of the saved sheets (owner 2026-12-17): ONE game → the full team names and the date, MORE games → the short team names (first six, then "+N"), so the name stays short.
 * games: [{ home, away, short: [home, away], date }]; the result has no accents, spaces or characters a file system dislikes.
 */
export function sheetFileName(games, league = '') {
  const clean = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const day = d => (String(d || '').match(/\d+/g) || []).slice(0, 3).map(n => n.padStart(2, '0')).join('-');
  if (!games.length) return `meccs-osszefoglalok${league ? '-' + league : ''}.txt`;
  if (games.length === 1) { const g = games[0]; return [`${clean(g.home)}_${clean(g.away)}`, day(g.date)].filter(Boolean).join('_') + '.txt'; }
  const parts = games.slice(0, 6).map(g => `${clean(g.short?.[0] || g.home)}-${clean(g.short?.[1] || g.away)}`);
  return parts.join('_') + (games.length > 6 ? `_+${games.length - 6}` : '') + '.txt';
}
