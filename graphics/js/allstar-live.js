// OBS page: the youth Final Eight All Star five / MVP, in real time (owner 2026-12-30). Everything comes from the link:
//   ?comp=<code>  the competition (whunu16 …)      &show=allstar|mvp|off   what is on air (default allstar; the link can be changed live in OBS by editing it)
//   &season=live|<x2526>  live standing from the feeds of the final's games (default) or a stored past season (data/youth_allstar_<code>.json)
//   &strip=1  the partner strip under the panel (the competition's badge · Play By Play; the studio's link box remembers the choice)
//   &token=…  the central computer's key (the relay /live, /mkosz)   &refresh=5  seconds between polls   &ydata=<folder>  data folder   &today=YYYY-MM-DD  test / replay: the date the page believes
// Rules (docs/youth.md section 13): graphics/js/youth-allstar.js. Like the overlay it never draws an error: when a poll fails the last good picture stays. &debug=1 shows a status line.
import { loadFonts, render, logoOutlines } from './engine.js';
import { imageUrl } from './image-urls.js';
import { TEMPLATES } from './templates.js';
import { bindAllStar, bindMvp } from './binders.js';
import { decodeFeed, parseGame, applyOfficialNames, needsOfficialNames } from './live.js';
import { finalGames } from './youth-data.js';
import { recordFromGame, summary } from './youth-allstar.js';
import { logoCandidates } from './youth-adapter.js';
import { historyLogoCandidates } from './youth-history.js';

const q = new URLSearchParams(location.search);
const P = { comp: q.get('comp') || '', show: q.get('show') || 'allstar', season: q.get('season') || 'live', token: q.get('token') || '', refresh: Math.max(2, Number(q.get('refresh')) || 5), ydata: q.get('ydata') || '../data/', debug: q.get('debug') === '1', today: q.get('today') || '', strip: q.get('strip') === '1' };
const canvas = document.getElementById('c'), dbg = document.getElementById('dbg');
const images = {}, recs = new Map(), namesCache = new Map(), triedLogo = new Set();
let comp = null, doc = null, hist = null, logos = {}, outlines = {}, games = [], drawnSig = '', draws = 0, status = 'indul…', lastSum = null, league = 'men', stored = null;
const say = s => { status = s; if (P.debug) { dbg.style.display = 'block'; dbg.textContent = `${P.comp} · ${P.show} · ${P.season} · ${s}`; } };
const jget = async f => { const r = await fetch(`${P.ydata}${f}?v=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`${f} HTTP ${r.status}`); return r.json(); };
const tokenQ = () => (P.token ? `&token=${encodeURIComponent(P.token)}` : '');
const localDay = () => P.today || (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());

function loadImage(key, url) {
  return new Promise(resolve => {
    const img = new Image(), giveUp = setTimeout(() => resolve(false), 8000);
    if (/^https?:/.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => { clearTimeout(giveUp); images[key] = img; resolve(true); };
    img.onerror = () => { clearTimeout(giveUp); resolve(false); };
    img.src = url;
  });
}
/** Crest `hist/<team id>`: the owner's file → the club mapping → the site's picture; a senior twin's outline comes along. */
async function ensureLogo(key) {
  if (images[key] || triedLogo.has(key)) return;
  triedLogo.add(key);
  const id = key.slice(5);
  const cand = [...new Set([...logoCandidates(id, doc || { teams: {} }, logos), ...(hist ? historyLogoCandidates(hist, id, logos) : [])])];
  for (const u of cand) {
    if (!(await loadImage(key, u))) continue;
    const sen = /logos\/(men|women)\/([\w-]+)\.png$/.exec(u);
    if (sen && outlines[`${sen[1]}/${sen[2]}`]) outlines[key] = outlines[`${sen[1]}/${sen[2]}`];
    break;
  }
}
async function ensureImages(t, values) {
  const jobs = [];
  for (const el of t.elements) if (el.texture && !images['tex/' + el.texture]) jobs.push(loadImage('tex/' + el.texture, el.texture));
  for (const v of Object.values(values)) if (typeof v?.src === 'string' && v.src.startsWith('hist/')) jobs.push(ensureLogo(v.src));
  for (const v of Object.values(values)) if (typeof v?.src === 'string' && v.src.startsWith('ystrip/') && !images[v.src]) jobs.push(loadImage(v.src, imageUrl(v.src)));
  await Promise.all(jobs);
}

async function names(game) {
  if (namesCache.has(game)) return namesCache.get(game);
  let out = null;
  try { const r = await fetch(`../mkosz?game=${game}${tokenQ()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (r.ok) out = (await r.json()).names || null; } catch { /* the "?" stays */ }
  if (out) namesCache.set(game, out);
  return out;
}
/** One poll of the live standing: every game of the final that may have started and is not finished yet. */
async function poll() {
  const today = localDay();
  for (const g of games) {
    if (recs.get(g.game)?.finished) continue; // a finished game never changes
    if (g.date && g.date > today) continue;   // a later day: nothing to ask yet
    try {
      const r = await fetch(`../live?game=${g.game}&kind=full${tokenQ()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const pg = parseGame(decodeFeed(await r.text()), g.game);
      if (!pg) continue;
      if (needsOfficialNames(pg)) applyOfficialNames(pg, await names(g.game));
      const rec = recordFromGame(pg, g.name || null, { home: g.home, away: g.away }, Object.fromEntries(Object.entries(doc?.teams || {}).map(([id, t]) => [id, t.name])));
      if (rec.finished || rec.players.length) recs.set(g.game, rec);
    } catch { /* keep what we have */ }
  }
}
const currentGames = () => (P.season === 'live' ? games.map(g => recs.get(g.game)).filter(Boolean) : stored);

async function draw() {
  if (P.show === 'off') { canvas.getContext('2d').clearRect(0, 0, 1920, 1080); drawnSig = 'off'; return say('nincs adásban'); }
  const list = currentGames(), total = P.season === 'live' ? games.length : list.length, label = P.season === 'live' ? (doc?.season ? `20${doc.season.slice(1, 3)}/${doc.season.slice(3, 5)}` : '') : (`20${P.season.slice(1, 3)}/${P.season.slice(3, 5)}`);
  const fake = { youthComp: comp, youthAllstar: null }, mvp = P.show === 'mvp', r = (mvp ? bindMvp : bindAllStar)(fake, league, null, { games: list, total, label });
  lastSum = r.sum;
  let t = TEMPLATES.find(x => x.id === `${mvp ? 'mvp' : 'allstar'}-${league}`); const values = {};
  for (const el of t.elements) { const x = { ...(r.values[el.id] || (el.defaultText ? { text: el.defaultText } : {})) }; if (el.runs && !x.runs && x.text !== undefined) x.runs = [{ text: x.text }]; values[el.id] = x; }
  const sel = t.elements.find(e => e.id === 'strip');
  if (P.strip && sel) { // partner strip (owner 2026-12-31): same picture and size as the studio's tick (app.js, 100 px high under the panel)
    const b = sel.box, k = 100 / b[3];
    t = { ...t, elements: t.elements.map(e => (e.id === 'strip' ? { ...e, visible: true } : e)) };
    values.strip = { src: `ystrip/${P.comp}`, geom: { box: [b[0], b[1] - b[3] / 2 + 50, Math.min(b[2] * k, 1100), 100] } };
  }
  const sig = JSON.stringify([P.show, values]); if (sig === drawnSig) return;
  await ensureImages(t, values);
  render(canvas, t, values, { background: null, images, outlines, baseOpacity: null, safeZone: null });
  drawnSig = sig; draws++;
  say(`${r.sum.games.finished}/${r.sum.games.total} meccs kész${r.sum.live ? ' + élő' : ''}`);
}
let busy = false, since = 0;
async function tick() {
  if (busy && Date.now() - since < 20000) return; busy = true; since = Date.now();
  try { if (P.season === 'live') await poll(); await draw(); } catch (e) { say(`hiba: ${e.message}`); } finally { busy = false; }
}

async function main() {
  try {
    await loadFonts('fonts/');
    const cfg = await jget('youth_competitions.json');
    comp = cfg.competitions.find(c => c.code === P.comp) || cfg.competitions[0];
    league = comp.gender === 'girls' ? 'women' : 'men';
    logos = await jget('youth_logos.json').catch(() => ({}));
    hist = await jget(`youth_history_${comp.code}.json`).catch(() => null);
    try { outlines = logoOutlines(await (await fetch('logos/logos.json')).json()); } catch { outlines = {}; }
    if (P.season === 'live') {
      doc = await jget(`youth_${comp.code}.json`);
      games = finalGames(doc, comp).filter(g => g.game);
    } else stored = (await jget(`youth_allstar_${comp.code}.json`)).seasons?.[P.season]?.games || [];
  } catch (e) { say(`indítási hiba: ${e.message}`); }
  document.body.dataset.ready = '1';
  await tick();
  setInterval(tick, P.refresh * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { drawnSig = ''; tick(); } });
}
main();
window.__allstar = { params: P, status: () => status, draws: () => draws, summary: () => lastSum, records: () => [...recs.values()] };
