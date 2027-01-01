import { levelGroups, miniTable } from './tiebreak.js';
import { kupaStatus } from './kupaqual.js';
import { loadDashboard, LEAGUES, SOURCES, gameKey, windowText } from './data.js';
import { installClubs } from './clubs.js';
import { buildYouth, logoCandidates, teamOfClub } from './youth-adapter.js';
import { medalTeamIds, historyLogoCandidates } from './youth-history.js';
import { teamIds as allStarTeamIds } from './youth-allstar.js';
import { readFile } from './xlsx.js';
import * as LAY from './layout.js';
import { importWorkbook, detectLeague, clubLabel, parseEredmenyekText, compKey } from './importer.js';
import { club, CLUBS, clubIdStrict, FORMER_LOGOS } from './clubs.js';
import { CUP_COLOR, trioEl, TRIO_GAP, liveBoxTemplate, TB_PANEL, TEMPLATES, TEMPLATE_TYPES, templateById, rosterBuild, psBuild, psNormalize, rosterDims, STAT_ROWS, PC_BUILDERS, pcRowKeys, SEASON_BUILDERS, MEDAL_BUILDERS, MEDAL_MAX, seasonLayout, LIVE_BUILDERS, TEAMSTATS_BUILDERS, TEAMSTATS_MAX, LIVE_TEAM_BUILDERS, TEAM_LOOKS, TEAM_LOOK_LABELS, TEAM_LOOK_DEFAULT_KEY, storedTeamLook, teamLook, LIVE_LEADER_BUILDERS, LIVE_TEAM_STATS, liveTeamKeys, LIVE_VARIANTS, LIVE_STATS, liveKeys, liveVariant, LIVE_CORNERS, liveCorner, BUG, bugSizeOf, COACH_LOOKS, coachLook } from './templates.js';
import { render, loadFonts, measure, logoOutlines } from './engine.js';
import { createPanels } from './panels.js';
import { PACKAGE_ITEMS, fileNameFor, zipName, readmeText, buildZip } from './package.js';
import {
  bindComparison, bindPlayerCompare, bindPlayerSpecial, pageSeasons, playerIdFor, gameCount, bindRoster, rosterPlayers, bindCupWinners, bindCupBracket, bindLiveBox, boxPlayers, isForeign, bindForm, bindSeasonResults, bindMedalHistory, bindTeamHistory, bindAllStar, bindMvp, allStarSeasons, bindNextFive, bindH2H, bindTiebreak, bindCupDraw, bindCupQual, applyTiebreakDims, tbDims, TB_DIM_LIMITS, SRC_COLOR, playerOptions, pickPlayer, pickPair, bindTeamstats, bindRowList, bindIntro, bindNextMatch, bindReferees, COMPETITIONS, MISSING, fmtDate, bindLiveStat, bindLiveTeam, bindLiveLeaders, normHex, leaderColors, LEADER_SHADOW_DEFAULT, liveChoice, bindCoach, coachOpponent
  , PHOTO_OUTLINE_MAX, photoOutlineSize
} from './binders.js';
import { decodeFeed, parseGame, gameCode, feedUrl, feedProblem, applyOfficialNames, needsOfficialNames } from './live.js';
import { imageUrl } from './image-urls.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { state: 'nbia.studio.state.v1', presets: 'nbia.studio.presets.v1', venues: 'nbia.studio.venues.v1', excel: 'nbia.studio.excel.v1', layouts: 'nbia.studio.layouts.v1' };
/** Youth entry (owner 2026-12-30): `graphics/youth/` opens THIS studio on the teams of one youth competition (boys = the 'men' slot, girls = the 'women' slot, so the templates, frame and options are the NB I/A ones). Own saved settings. */
const YOUTH = /\/youth\/?(index\.html)?$/.test(location.pathname) || new URLSearchParams(location.search).has('youth');
if (YOUTH) for (const k of Object.keys(LS)) LS[k] += '.youth';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

const COLORS = [
  ['', 'Automatikus'], ['#fefefe', 'Fehér'], ['#1fbf1b', 'Zöld (győzelem)'], ['#0b9444', 'Zöld (jobb mutató)'],
  ['#ec4036', 'Piros'], ['#000000', 'Fekete'], ['#dba234', 'Arany'], ['#383838', 'Sötétszürke'],
];

const state = Object.assign({
  league: 'men',
  comp: 'hunu18', // youth entry: the competition code
  template: { men: 'intro-men', women: 'intro-women' },
  sel: { men: {}, women: {} },
  overrides: {},
  zoom: 'fit',
  baseOpacity: 0.965, // court/panel opacity of the export; null = the PSD's own value
}, lsGet(LS.state, {}));
// Magyar Kupa is its own entity (owner 2026-12-26): a second set of selections (league → round + pairing → team) next to the NB I/A one. `state.sel` / `state.template` always point at the set of the mode
// in use, so every other function keeps working unchanged; `modes` keeps both sets and the league each mode was on.
const modes = {
  nb: { sel: state.sel, template: state.template, league: state.league },
  cup: Object.assign({ sel: { men: {}, women: {} }, template: { men: 'cupdraw-men', women: 'cupdraw-women' }, league: 'men' }, state.cupMode || {}),
};
state.mode = state.mode === 'cup' ? 'cup' : 'nb';
if (state.mode === 'cup') { state.sel = modes.cup.sel; state.template = modes.cup.template; state.league = modes.cup.league; }
const isCup = () => state.mode === 'cup';
/** The graphics of the Magyar Kupa entity, in this order: the cup's own ones first, then the ones that work from the picked pairing / team. NB I/A keeps all the others. */
const CUP_OWN = ['cupdraw', 'cupwin', 'cupqual', 'cupbracket'];
const CUP_ORDER = [...CUP_OWN, 'intro', 'nextmatch', 'comparison', 'h2h', 'liveteam', 'liveleaders', 'livebox', 'formpair', 'nextfive', 'form', 'roster', 'rostergrid', 'teamstats', 'playercompare', 'playerspecial', 'coach', 'referees', 'schedule', 'results', 'resultrows', 'extra'];
/** In the cup tab the two live-statistics graphics show the statistics of the pairing's EARLIER meeting of the season (owner 2026-12-26), so they carry their own names there. */
const CUP_LABELS = { liveteam: 'Eddigi meccs – csapatok összevetése', liveleaders: 'Eddigi meccs – három vezető', livebox: 'Eddigi meccs – Statisztika' };
const modeTemplates = () => (isCup()
  ? CUP_ORDER.map(ty => TEMPLATES.find(t => t.type === ty && t.league === state.league && (ty !== 'intro' || t.cup))).filter(Boolean) // the cup tab has its own Intro (title, round line)
  : YOUTH ? youthTemplates()
    : TEMPLATES.filter(t => t.league === state.league && !CUP_OWN.includes(t.type) && !t.cup && !t.cupOnly && !t.youth));
/** Youth entry: the NB I/A graphics, where a youth variant exists (Intro with the competition's title, Következik with the phase) it replaces the NB one. */
function youthTemplates() {
  const list = TEMPLATES.filter(t => t.league === state.league && !CUP_OWN.includes(t.type) && !t.cup && !t.cupOnly), has = new Set(list.filter(t => t.youth).map(t => t.type));
  return list.filter(t => t.youth || !has.has(t.type));
}
/** Every graphic of the Magyar Kupa tab carries the cup's colour on its panel border (official colours, owner 2026-12-26); the operator can change it per league (kept in the browser). */
const cupBorder = () => { const c = (sel().cupBorder || '').trim(); return /^#[0-9a-f]{6}$/i.test(c) ? c : CUP_COLOR[state.league]; };
let store = null;
// saved layouts per template: { [templateId]: { benchmark: {items} | null, saved: { [name]: {items} } } }
state.layouts = lsGet(LS.layouts, {});
const persistLayouts = () => lsSet(LS.layouts, state.layouts);
const layoutsOf = tid => (state.layouts[tid] ||= { benchmark: null, saved: {} });
const bench = () => layoutsOf(tpl().id).benchmark;
let selectedId = null; // element selected in the layout editor
let fontsOk = false;
const images = {};
const measureCanvas = document.createElement('canvas').getContext('2d');
let lastReport = null;
let outlines = {};

// The settings of the live graphics are remembered and shared by the men's and the women's tab (what you pick once stays: stats, colours, outline, shadow, preset, corner); the game itself (code, team, player, auto refresh) stays per tab.
const LIVE_SHARED = ['stats', 'variant', 'corner', 'teamStats', 'leaderStats', 'leaderColors', 'leaderOutlineOn', 'leaderOutlineSize', 'leaderShadowOn', 'leaderShadowSize', 'statOutlineOn', 'statOutlineSize', 'statOutlineColor', 'teamLook'];
function syncLiveSettings() {
  const from = state.sel[state.league]?.live;
  if (!from) return;
  for (const lg of ['men', 'women']) {
    if (lg === state.league) continue;
    const to = ((state.sel[lg] ||= {}).live ||= {});
    for (const k of LIVE_SHARED) if (from[k] !== undefined) to[k] = JSON.parse(JSON.stringify(from[k]));
  }
}
const saveState = () => { syncLiveSettings(); modes[state.mode].league = state.league; lsSet(LS.state, { comp: state.comp, league: modes.nb.league, template: modes.nb.template, sel: modes.nb.sel, mode: state.mode, cupMode: { sel: modes.cup.sel, template: modes.cup.template, league: modes.cup.league }, overrides: state.overrides, teamOv: state.teamOv, zoom: state.zoom, baseOpacity: state.baseOpacity }); };
const toast = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); };

let photoIds = new Set(); // ids of the downloaded player photos (players/index.json); a missing photo shows the placeholder
/** Loads the flags / photos a set of values refers to (the renderer draws only what is already loaded). */
async function ensureImages(values) {
  const jobs = [];
  for (const v of Object.values(values)) {
    const k = v?.src;
    if (typeof k === 'string' && !images[k]) { const u = imageUrl(k); if (u) jobs.push(loadImage(k, u)); }
  }
  await Promise.all(jobs);
}

/** Court textures of resizable panels (element.texture = path; stored under 'tex/<path>'). */
async function ensureTextures(t) {
  for (const el of t.elements) if (el.texture && !images['tex/' + el.texture]) { try { await loadImage('tex/' + el.texture, el.texture); } catch { /* the panel falls back to its plain fill */ } }
}

/** The fixed rest of the PSD (titles, logo strip). Youth entry: the Hunbasket · Tippmix · MKOSZ strip is baked into it BELOW the panel, so everything under the panel's bottom edge is cleared (owner 2026-12-27: no Tippmix on any youth graphic). */
async function loadBackground(t) {
  const img = await loadImage('bg/' + t.id, t.background);
  if (!YOUTH || !img) return img;
  const key = 'bg/' + t.id + '/youth';
  if (images[key]) return images[key];
  const pe = t.elements.find(e => e.id === 'panel' && e.type === 'framed');
  if (!pe) return img;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const k = img.height / t.height, bottom = (pe.box[1] + pe.box[3] / 2 + (pe.sw || 0)) * k;
  g.clearRect(0, bottom, c.width, c.height - bottom);
  images[key] = c; return c;
}

function loadImage(key, url) {
  if (images[key]) return Promise.resolve(images[key]);
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => { images[key] = img; resolve(img); };
    img.onerror = () => { console.warn('image failed', url); resolve(null); };
    img.src = url;
  });
}

// ───────────────────────── youth entry: one competition's teams in the studio ─────────────────────────
let YC = null; // { cfg, logos, comp, doc }
const YOUTH_DATA = new URLSearchParams(location.search).get('ydata') || '../data/'; // ?ydata=<folder> reads the youth_<code>.json files from another folder (tests, an earlier season)
const jfetch = async u => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
async function loadYouthComp(code) {
  YC ||= { cfg: await jfetch('../data/youth_competitions.json'), logos: await jfetch('../data/youth_logos.json').catch(() => ({})) };
  const comp = YC.cfg.competitions.find(c => c.code === code) || YC.cfg.competitions[0];
  const doc = await jfetch(`${YOUTH_DATA}youth_${comp.code}.json?v=${Date.now()}`);
  const slot = comp.gender === 'girls' ? 'women' : 'men', other = slot === 'men' ? 'women' : 'men';
  const stats = await jfetch(`${YOUTH_DATA}youth_stats_${comp.code}.json?v=${Date.now()}`).catch(() => null); // team / player statistics + squads (scripts/update_youth_stats.py); absent until collected
  const hist = await jfetch(`${YOUTH_DATA}youth_history_${comp.code}.json?v=${Date.now()}`).catch(() => null); // the past finals (scripts/update_youth_history.py)
  const allstar = await jfetch(`${YOUTH_DATA}youth_allstar_${comp.code}.json?v=${Date.now()}`).catch(() => null); // per-player VAL of the final games (scripts/youth_allstar.mjs)
  const lineage = await jfetch(`${YOUTH_DATA}youth_lineage.json?v=${Date.now()}`).catch(() => null); // renamed clubs (hand-kept: data/youth_lineage.json)
  const b = buildYouth(doc, comp, stats);
  installClubs(slot, b.clubs); installClubs(other, {});
  const files = { [SOURCES.fixtures[slot]]: b.files.fixtures, [SOURCES.standings[slot]]: b.files.standings, [SOURCES.referees[slot]]: b.files.referees, ...(b.files.teamStats ? { [SOURCES.teamStats[slot]]: b.files.teamStats, [SOURCES.players[slot]]: b.files.players, [SOURCES.teamPages[slot]]: b.files.teamPages } : {}) };
  store = await loadDashboard(async f => { if (files[f]) return files[f]; throw new Error('not collected for the youth competitions yet'); });
  for (const k of Object.keys(images)) if (/^(men|women)\//.test(k)) delete images[k]; // the club ids belong to the competition
  store.youthHistory = hist; store.youthComp = comp; store.youthAllstar = allstar; store.youthLineage = lineage; // read by bindMedalHistory / bindTeamHistory / bindAllStar / bindMvp
  YC.comp = comp; YC.doc = doc; YC.hist = hist; YC.allstar = allstar; state.comp = comp.code; state.league = slot;
}
/** the competition's colour on every panel border (the NB I/A look, only the outline colour is the competition's) */
const youthBorder = () => YC?.comp?.color;
function loadImageCors(key, url) {
  return new Promise(res => { const i = new Image(); if (/^https?:/.test(url)) i.crossOrigin = 'anonymous'; i.onload = () => { images[key] = i; res(true); }; i.onerror = () => res(false); i.src = url; });
}
async function loadHistoryLogos() {
  await Promise.all([...new Set([...medalTeamIds(YC.hist, MEDAL_MAX), ...allStarTeamIds(YC.allstar)])].map(async id => {
    const key = `hist/${id}`; if (images[key]) return;
    for (const u of historyLogoCandidates(YC.hist, id, YC.logos)) {
      if (!(await loadImageCors(key, u))) continue;
      const sen = /logos\/(men|women)\/([\w-]+)\.png$/.exec(u); // a senior twin's crest also brings its outline
      if (sen && outlines[`${sen[1]}/${sen[2]}`]) outlines[key] = outlines[`${sen[1]}/${sen[2]}`];
      break;
    }
  }));
}
async function loadYouthLogos(lg) {
  if (YC.hist) await loadHistoryLogos(); // the medallists of the past seasons (also teams that are not in this season's competition)
  await Promise.all(Object.keys(CLUBS[lg]).map(async k => {
    const key = `${lg}/${k}`; if (images[key]) return;
    for (const u of logoCandidates(teamOfClub(k), YC.doc, YC.logos)) {
      if (!(await loadImageCors(key, u))) continue;
      const sen = /logos\/(men|women)\/([\w-]+)\.png$/.exec(u); // the same crest as a senior NB I/A club: its transparent file AND its outline (logos.json) are used (owner 2026-12-30)
      if (sen && outlines[`${sen[1]}/${sen[2]}`]) outlines[key] = outlines[`${sen[1]}/${sen[2]}`];
      break;
    } // none works → the team shows as missing, never an invented crest
  }));
}

async function loadLeagueImages(lg) {
  if (YOUTH) return loadYouthLogos(lg);
  await Promise.all([
    ...Object.keys(CLUBS[lg]).map(id => loadImage(`${lg}/${id}`, `logos/${lg}/${id}.png`)),
    ...Object.values(FORMER_LOGOS[lg] || {}).flat().map(f => loadImage(`${lg}/${f.key}`, `logos/${lg}/${f.key}.png`)), // earlier crests (head to head)
    ...Object.keys(COMPETITIONS).filter(Boolean).map(k => loadImage(k, `assets/competitions/${k.split('/')[1]}.png`)),
    loadImage('nextmatch/frame', 'templates/nextmatch/frame.png'),
  ]);
}

const psCache = new Map();
const tplBase = () => {
  const t = templateById(state.template[state.league]);
  if (t.type === 'roster' || t.type === 'rostergrid') { // rows / cards for the real number of players of the chosen team
    const pl = rosterPlayers(store, t.league, state.sel[t.league]?.teamId, state.sel[t.league]?.numOv?.[state.sel[t.league]?.teamId], state.sel[t.league]?.hideR?.[state.sel[t.league]?.teamId]);
    const n = pl.length || t.rosterN, mask = pl.map(p => (isForeign(p) ? '1' : '0')).join(''); // foreign players: given name above the surname
    const ns = Math.max(0.5, Math.min(2.5, (state.sel[t.league]?.numScale || 100) / 100)); // jersey-number size, all players at once
    const fs = Math.max(0.5, Math.min(2.5, (state.sel[t.league]?.flagScale || 100) / 100)); // flag size, all players at once
    const off = state.sel[t.league]?.rowOff || [];
    const key = `${t.id}|${n}|${mask}|${ns}|${fs}|${JSON.stringify(off)}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, rosterBuild(t, n, mask, ns, fs, off)); }
    return psCache.get(key);
  }
  if (t.type === 'playercompare') { // key players: only the chosen rows, the panel is as tall as they are
    const rows = pcRowKeys(state.sel[t.league]?.pc?.rows), key = t.id + '|' + rows.join();
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, PC_BUILDERS[t.id](rows)); }
    return psCache.get(key);
  }
  if (t.type === 'seasonresults' && store) { // youth: one column per phase, as many rows as the busiest phase has games
    const L = seasonLayout(bindSeasonResults(store, t.league, state.sel[t.league]?.teamId).phases), key = `${t.id}|${L.n}|${L.rows}|${L.rowH}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, SEASON_BUILDERS[t.id](L)); }
    return psCache.get(key);
  }
  if (t.type === 'medalhistory' && store) { // youth: one row per season that has data
    const r = Math.max(1, Math.min(MEDAL_MAX, store.youthHistory ? Object.keys(store.youthHistory.seasons || {}).length : 1)), key = `${t.id}|${r}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, MEDAL_BUILDERS[t.id](r)); }
    return psCache.get(key);
  }
  if (t.type === 'teamstats') { // player table: as many rows as players are shown (up to TEAMSTATS_MAX); more than the PSD's rows make the rows tighter
    const sl = state.sel[t.league], hideT = sl?.hideT?.[sl?.teamId] || [], n = sl?.players ? sl.players.length : ((store?.players(t.league, sl?.teamId)?.players || []).filter(p => !hideT.includes(`${p['#']}|${p['Játékos']}`)).length), key = `${t.id}|${n}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, TEAMSTATS_BUILDERS[t.id](n)); }
    return psCache.get(key);
  }
  if (t.type === 'livebox') { // the box score: its height follows the number of players of the loaded game
    const g = live.game, nh = g ? boxPlayers(g, 'home').length : 12, na = g ? boxPlayers(g, 'away').length : 12, key = `${t.id}|${nh}|${na}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, { ...liveBoxTemplate(t.league, nh, na), cupOnly: true }); }
    return psCache.get(key);
  }
  if (t.type === 'liveleaders') { // live three leaders: the ticked statistics
    const keys = liveKeys(state.sel[t.league]?.live?.leaderStats), key = `${t.id}|${keys.join()}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, LIVE_LEADER_BUILDERS[t.id](keys)); }
    return psCache.get(key);
  }
  if (t.type === 'liveteam') { // live team comparison: the ticked statistics
    const keys = liveTeamKeys(state.sel[t.league]?.live?.teamStats), look = teamLook(state.sel[t.league]?.live?.teamLook), key = `${t.id}|${keys.join()}|${look}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, LIVE_TEAM_BUILDERS[t.id](keys, look)); }
    return psCache.get(key);
  }
  if (t.type === 'livestat') { // live player insert: the statistics shown = the chosen variant
    const keys = liveKeys(liveSpec(state.sel[t.league]?.live)), corner = liveCorner(state.sel[t.league]?.live?.corner), size = bugSizeNow() || 'large', key = `${t.id}|${keys.join()}|${corner}|${size}`;
    if (!psCache.has(key)) { if (psCache.size > 40) psCache.clear(); psCache.set(key, LIVE_BUILDERS[t.id](keys, corner, size)); }
    return psCache.get(key);
  }
  if (t.type !== 'playerspecial') return t;
  // the player-special graphic is built from the operator's settings (columns, rows, photo, layering)
  const cfg = psNormalize(t.league, state.sel[t.league]?.psCfg);
  const key = t.id + JSON.stringify(cfg);
  if (!psCache.has(key)) { if (psCache.size > 30) psCache.clear(); psCache.set(key, psBuild(t, cfg)); }
  return psCache.get(key);
};
const youthStripCache = new WeakMap();
/** Youth entry (owner 2026-12-27): every graphic with a panel gets the "Logósor" element under it (the competition's badge · Play By Play, off until ticked) – the NB I/A strip baked into the PSD pictures is cleared. */
function withYouthStrip(t) {
  if (!YOUTH || t.elements.some(e => e.id === 'strip')) return t;
  const p = t.elements.find(e => e.id === 'panel' && e.type === 'framed');
  if (!p) return t;
  if (!youthStripCache.has(t)) { const [cx, cy, , h] = p.box; youthStripCache.set(t, { ...t, elements: [...t.elements, trioEl(t.league, cx, cy + h / 2 + TRIO_GAP, 1, true)] }); }
  return youthStripCache.get(t);
}
const tpl = () => withYouthStrip(tplBase());
const s0 = () => state.sel[state.league];
const sel = () => state.sel[state.league];
const ovKey = () => tpl().id;
const overrides = () => (state.overrides[ovKey()] ||= {});

// ───────────────────────── freshness ─────────────────────────
function renderFreshness() {
  const lg = state.league;
  const f = store.freshness(lg);
  const names = { fixtures: 'Menetrend', referees: 'Játékvezetők', standings: 'Tabella', teamStats: 'Csapatstat', players: 'Játékosstat', cups: 'Európai meccsek', teamPages: 'Keretek' };
  const fmt = iso => { const d = new Date(iso); return d.toLocaleString('hu-HU', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const parts = Object.keys(SOURCES).map(k => {
    const x = f[k];
    if (!x && SOURCES[k].optional) return '';
    if (!x) return `<span class="err" title="Nem tölthető be">${names[k]}: hiányzik</span>`;
    const age = x.hours === null ? '?' : x.hours < 1 ? '<1 ó' : x.hours < 48 ? `${Math.round(x.hours)} ó` : `${Math.round(x.hours / 24)} nap`;
    return `<span class="${x.stale ? 'stale' : ''}" title="Frissítve: ${esc(x.updated_at)}">${names[k]}: ${fmt(x.updated_at)} (${age})</span>`;
  });
  const xi = store.excelInfo(lg);
  if (xi) { const off = excelOffParts(xi); parts.push(`<span class="${off.length ? 'stale' : ''}" title="${esc(xi.file)} – módosítva: ${esc(xi.modified || '?')}">Excel: ${esc(xi.file)} (${xi.modified ? fmt(xi.modified) : 'ismeretlen dátum'})${off.length ? ' – kikapcsolva: ' + off.join(', ') : ''}</span>`); }
  for (const e of store.errors.filter(e => e.league === lg)) parts.push(`<span class="err">${esc(e.file)}: ${esc(e.error)}</span>`);
  $('freshness').innerHTML = parts.join('');
}

// ───────────────────────── template list ─────────────────────────
function renderTemplateList() {
  const list = modeTemplates();
  $('templateList').innerHTML = list.map(t => `<button data-id="${t.id}" class="${t.id === tpl().id ? 'on' : ''}">
    <img src="${t.thumb || `templates/${t.id}/thumb.jpg`}" alt="" loading="lazy"><span>${esc((isCup() && CUP_LABELS[t.type]) || TEMPLATE_TYPES[t.type])}</span></button>`).join('');
}

// ───────────────────────── selection ─────────────────────────
const matchLabel = m => `${fmtDate(m.date)} ${m.time || ''} · ${m.roundNo ? m.roundNo + '. ford.' : m.phase ? `${m.competition}${m.round ? ' ' + m.round : ''}` : ''} · ${club(state.league, m.homeId)?.short || m.home} – ${club(state.league, m.awayId)?.short || m.away}${m.status === 'finished' && m.score ? ` (${m.score.home}-${m.score.away})` : ''}`;
const matchKey = m => m.url || `${m.date}|${m.home}|${m.away}`;

/** Youth entry (owner 2026-12-30): only the teams that are qualified for sure get pickers; the other teams stay in the data as opponents (their games count in the form, the records). Nobody qualified yet → all teams, so the page is not empty. */
const youthPickable = () => { const all = store.clubs(state.league), q = all.filter(c => c.finalist); return q.length ? q : all; };
const youthGame = m => { const ids = new Set(youthPickable().map(c => c.id)); return ids.has(m.homeId) && ids.has(m.awayId); };
function teamOptions(selected) {
  return (YOUTH ? youthPickable() : store.clubs(state.league)).map(c => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.official)}${c.rank ? ` (${c.rank}.)` : ''}</option>`).join('');
}

/** The pairings of the hand-kept Magyar Kupa draw as a flat list: [{ round, idx, tie }], only pairings whose two clubs are known. */
function cupPairings(lg) {
  const out = [];
  for (const r of store.league(lg).kupa?.rounds || []) (r.ties || []).forEach((t, idx) => { if (t.homeId && t.awayId) out.push({ round: r, idx, tie: t }); });
  return out;
}
const cupPairLabel = p => `${club(state.league, p.tie.homeId)?.short || p.tie.home} – ${club(state.league, p.tie.awayId)?.short || p.tie.away}${p.tie.date ? ' · ' + fmtDate(p.tie.date) + (p.tie.time ? ' ' + p.tie.time : '') : ''}`;
/** The finished games the two clubs of the picked pairing have played against each other this season (regular season, play-out, earlier cup rounds), oldest first – each carries its Hunbasket / netcasting game code. */
function pairMeetings() {
  const m = currentMatch(); if (!m) return [];
  return store.allFixtures(state.league).filter(g => g.score && g.url && gameCode(g.url) && ((g.homeId === m.homeId && g.awayId === m.awayId) || (g.homeId === m.awayId && g.awayId === m.homeId))).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}
const meetingLabel = g => `${fmtDate(g.date)} ${club(state.league, g.homeId)?.short || g.home} ${g.score.home}–${g.score.away} ${club(state.league, g.awayId)?.short || g.away}${g.roundNo ? ' · ' + g.roundNo + '. ford.' : g.round ? ' · ' + g.round : ''}`;
/** The live-statistics graphics of the cup tab read the chosen earlier meeting through the central computer's relay (the finished game's feed): load it when it is not the one in memory. */
async function ensurePrevGame() {
  if (!isCup() || !isLiveType(tpl().type)) return;
  const meets = pairMeetings(), s = sel(), g = meets.find(x => x.url === s.prevPick) || meets[0];
  if (!g) { live.game = null; live.error = ''; return; }
  s.prevPick = g.url; const L = (s.live ||= {}); L.auto = false; L.code = gameCode(g.url);
  if (live.game?.id === L.code) return;
  await liveFetchNow(); live.players = live.game?.players.length || 0; L.player = null; L.side = 'home';
}
/** Picking a pairing: the match of every pairing-bound graphic becomes this pair (with the round / day / time / venue of the draw), the round of the pairings graphic follows. */
function applyCupPairing(p) {
  const s = sel(), r = p.round, t = p.tie;
  s.cupPick = `${r.key}:${p.idx}`; (s.cd ||= {}).round = r.key; s.prevPick = null; // another pairing: its own earlier meeting
  s.custom = { homeId: t.homeId, awayId: t.awayId, cup: { roundName: r.name, round: r.key, competition: `Magyar Kupa – ${r.name}`, date: t.date || null, dateText: t.date ? null : windowText(r.from, r.to), time: t.time || null, venue: t.venue || null, score: t.score || null, homeSeed: t.homeSeed ?? null, awaySeed: t.awaySeed ?? null, halfRound: store.league(state.league).kupa?.halfRound || null } };
}
function ensureCupPairing() {
  const s = sel(), all = cupPairings(state.league);
  let p = all.find(x => `${x.round.key}:${x.idx}` === s.cupPick) || all[0];
  if (!p) { s.custom = null; return; }
  applyCupPairing(p); // refreshed on every load, so a day / time entered in the file reaches the graphics
  const m = currentMatch();
  if (!s.teamId || ![m.homeId, m.awayId].includes(s.teamId)) s.teamId = m.homeId;
}

function ensureSelection() {
  if (isCup()) { ensureCupPairing(); return; }
  const s = sel(), lg = state.league;
  const up = store.upcoming(lg);
  if (!s.matchKey || !store.allFixtures(lg).some(m => matchKey(m) === s.matchKey)) s.matchKey = up[0] ? matchKey(up[0]) : null;
  const m = currentMatch();
  if (!s.teamId || !CLUBS[lg][s.teamId]) s.teamId = m?.homeId || Object.keys(CLUBS[lg])[0];
}

function currentMatch() {
  const s = sel();
  if (s.custom) {
    if (!(s.custom.homeId && s.custom.awayId)) return null;
    const c = s.custom.cup; // a pairing of the Magyar Kupa tab carries its round, day, time and venue (never invented: empty until entered)
    return { custom: true, homeId: s.custom.homeId, awayId: s.custom.awayId, home: club(state.league, s.custom.homeId).official, away: club(state.league, s.custom.awayId).official, roundNo: null, date: c?.date || null, time: c?.time || null,
      ...(c ? { cup: true, homeSeed: c.homeSeed, awaySeed: c.awaySeed, halfRound: c.halfRound, competition: c.competition, round: c.roundName, venue: c.venue, dateText: c.dateText, score: c.score, status: c.score ? 'finished' : 'scheduled' } : {}) };
  }
  return store.allFixtures(state.league).find(m => matchKey(m) === s.matchKey) || null;
}

// Which score bug the broadcast carries (large: the broadcasts of ETO Basket and Falco, small: all other partners): by the host club of the chosen match / live game,
// or set by hand. Unknown host → the large zone (it contains the small one). Graphics are kept out of that zone (engine: assets.safeZone).
const BUG_KEY = 'nbia.studio.bug.v1';
let bugMode = lsGet(BUG_KEY, 'auto');
function bugSizeNow() {
  if (bugMode === 'large' || bugMode === 'small') return bugMode;
  if (bugMode === 'off') return null;
  const lg = state.league, tt = templateById(state.template[lg]);
  let homeId = null;
  if (isLiveType(tt?.type)) { const h = live.game?.teams.home; homeId = h ? (clubIdStrict(lg, h.short) || clubIdStrict(lg, h.name)) : null; }
  else homeId = currentMatch()?.homeId || null;
  return homeId ? bugSizeOf(lg, homeId) : 'large';
}
const bugZoneNow = () => { const z = bugSizeNow(); return z ? BUG[z].zone : null; };
/** Preview-only hatched marking of the zone (never part of the exported PNG). */
function applyZoneGuide() {
  const size = bugSizeNow(), zg = $('zoneGuide');
  if (!size || !$('zoneToggle').checked) { zg.classList.remove('on'); return; }
  const zb = BUG[size].zone;
  Object.assign(zg.style, { left: `${zb[0] / 19.2}%`, top: `${zb[1] / 10.8}%`, width: `${(zb[2] - zb[0]) / 19.2}%`, height: `${(zb[3] - zb[1]) / 10.8}%` });
  zg.title = BUG[size].label; zg.dataset.size = size; zg.classList.add('on');
}

/** Options of the comparison graphics: colour of the data-source name; key players: photos instead of logos. */
function cmpOptionsHtml(s, t) {
  const col = s.srcColor || SRC_COLOR;
  const photo = t.type === 'playercompare' ? `<div class="row2"><label>Középen: <select id="pcMode"><option value="auto" ${s.pc?.mode !== 'logo' ? 'selected' : ''}>a játékosok fotója (ha van)</option><option value="logo" ${s.pc?.mode === 'logo' ? 'selected' : ''}>a klubok logója</option></select></label>
      <label>Fotó átlátszatlansága (%)<input type="number" id="pcOpacity" min="10" max="100" step="5" value="${Math.round((s.pc?.photoOpacity ?? 0.6) * 100)}"></label></div>
    <fieldset class="xbox"><legend>Statisztikai kategóriák (a háttér a sorok számához igazodik)</legend><div class="pcRows">${STAT_ROWS.map(r => `<label class="chk"><input type="checkbox" class="pcRow" data-k="${r.key}" ${pcRowKeys(s.pc?.rows).includes(r.key) ? 'checked' : ''}> ${r.label}</label>`).join(' ')}</div>
      <div class="pcRows"><b>Liga-helyezés oszlopai (a zárójeles számok):</b> <label class="chk"><input type="checkbox" class="pcRank" data-side="home" ${s.pc?.ranks?.home === false ? '' : 'checked'}> Hazai oszlop</label> <label class="chk"><input type="checkbox" class="pcRank" data-side="away" ${s.pc?.ranks?.away === false ? '' : 'checked'}> Vendég oszlop</label></div></fieldset>
    <fieldset class="xbox"><legend>Oszlopok eltolása (az egész oszlop együtt mozog)</legend>${pcColsHtml()}<small class="hint">Pixelben: ↔ jobbra (+) / balra (−), ↕ lefelé (+) / felfelé (−). Egyes elemet az Elrendezés fülön, húzással is mozgathatsz; ott a „Csoport együtt mozog” jelölőnégyzettel egy oszlopot egyben húzhatsz.</small></fieldset>` : '';
  return `<div class="row2"><label>Forrás-felirat színe (FULLFIELD.INFO / HUNBASKET.HU)<span class="import-row"><input type="color" id="srcColor" value="${col}"> <button type="button" id="srcColorReset" class="ghost">Alap</button></span></label></div>${photo}`;
}
/** Columns of the key players graphic that move as one (every row's element of that column; element ids are `<prefix>.<row key>`). */
const PC_COLS = [['home.rank', 'Hazai helyezések'], ['home', 'Hazai értékek'], ['label', 'Sor-feliratok (középen)'], ['away', 'Vendég értékek'], ['away.rank', 'Vendég helyezések']];
const pcColIds = prefix => (tpl().pcRows || []).map(k => `${prefix}.${k}`);
function pcColsHtml() {
  return PC_COLS.map(([pre, name]) => { const first = pcColIds(pre)[0], e = first ? effOf(first) : {};
    return `<span class="rowoff"><b>${name}</b> <label>↔ <input type="number" class="pcCol" data-col="${pre}" data-a="dx" step="2" min="-600" max="600" value="${e.dx || 0}"></label><label>↕ <input type="number" class="pcCol" data-col="${pre}" data-a="dy" step="2" min="-600" max="600" value="${e.dy || 0}"></label></span>`; }).join('') + '<button type="button" id="pcColReset" class="ghost">Oszlopok alaphelyzet</button>';
}
function wireCmpOptions(s) {
  $('srcColor').oninput = e => { s.srcColor = e.target.value; update(false); };
  $('srcColorReset').onclick = () => { s.srcColor = null; renderSelection(); update(true); };
  if ($('pcMode')) {
    $('pcMode').onchange = e => { (s.pc ||= {}).mode = e.target.value; update(true); };
    document.querySelectorAll('.pcRow').forEach(cb => cb.onchange = () => {
      const on = [...document.querySelectorAll('.pcRow')].filter(x => x.checked).map(x => x.dataset.k);
      if (!on.length) { cb.checked = true; return toast('Legalább egy kategóriának maradnia kell.'); }
      (s.pc ||= {}).rows = on; update(true);
    });
    $('pcOpacity').onchange = e => { (s.pc ||= {}).photoOpacity = Math.max(0.1, Math.min(1, (+e.target.value || 60) / 100)); update(true); };
    document.querySelectorAll('.pcRank').forEach(cb => cb.onchange = () => { ((s.pc ||= {}).ranks ||= {})[cb.dataset.side] = cb.checked; update(true); });
    document.querySelectorAll('.pcCol').forEach(inp => inp.oninput = () => { // one number moves the whole column: it is written into the layout of every element of that column
      const n = parseFloat(inp.value), has = inp.value !== '' && Number.isFinite(n);
      for (const id of pcColIds(inp.dataset.col)) { const o = ovFor(id); if (has) o[inp.dataset.a] = n; else delete o[inp.dataset.a]; if (!Object.keys(o).length) delete overrides()[id]; }
      update(false); saveState();
    });
    $('pcColReset').onclick = () => { for (const [pre] of PC_COLS) for (const id of pcColIds(pre)) { const o = overrides()[id]; if (o) { delete o.dx; delete o.dy; if (!Object.keys(o).length) delete overrides()[id]; } } renderSelection(); update(true); saveState(); };
  }
}

/** Teams of the key players graphic: by default the two teams of the chosen match; the operator may pick any team for either side, also the same team twice (owner 2026-11-28). The choice belongs to the chosen match: another match starts from its own teams again. */
const pcKey = () => (sel().custom ? '__custom' : sel().matchKey);
function pcTeams(m) {
  const p = sel().pc || {}, on = p.teamsFor === pcKey();
  return { homeId: (on && p.homeTeam) || m.homeId, awayId: (on && p.awayTeam) || m.awayId, own: on && !!(p.homeTeam || p.awayTeam) };
}
/** Changing a team / player of this graphic drops the typed texts (they belong to the old players) but keeps the operator's layout moves. */
function resetDataOverrides() {
  const o = overrides();
  for (const k of Object.keys(o)) { const keep = {}; for (const key of ['visible', ...LAY.KEYS]) if (o[k][key] !== undefined) keep[key] = o[k][key]; if (Object.keys(keep).length) o[k] = keep; else delete o[k]; }
}
function playerSelects() {
  const m = currentMatch(), s = sel(), lg = state.league;
  if (!m) return '';
  const T = pcTeams(m), pair = pickPair(store, lg, T.homeId, T.awayId, s.pc || {});
  const team = (side, id, label) => `<label>${label} csapata<select id="pcTeam_${side}">${teamOptions(id)}</select></label>`;
  // how many games the player has played, so the range is easy to choose (the log is in playing order: game 1 is the first one played)
  const rangeHint = (tid, p) => { if (!p) return ''; const pid = playerIdFor(store, lg, tid, p.name), n = gameCount(pid ? store.playerPage(lg, pid) : null); return n ? `(a játékosnak ${n} meccse van a naplóban)` : '(nincs meccsnapló-adat)'; };
  const one = (side, id, label) => {
    const opts = playerOptions(store, lg, id);
    const cur = pair[side === 'home' ? 0 : 1];
    const sc = s.pc?.src?.[side] || { kind: 'season' };
    const srcSel = `<span class="import-row"><select class="pcSrc" data-side="${side}" title="Mit hasonlítson: idei átlag, utolsó N meccs, előző szezon…">${[['season', 'Idei átlag (alapszakasz)'], ['seasonAll', 'Idei átlag (minden sorozat)'], ['last', 'Utolsó N meccs'], ['range', 'Meccsek X–Y (lejátszás sorrendjében)'], ['prev', 'Előző szezon']].map(([v, l]) => `<option value="${v}" ${v === sc.kind ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span ${sc.kind === 'last' ? '' : 'hidden'}>N = <input type="number" class="pcN" data-side="${side}" min="1" max="7" value="${sc.n || 3}" style="width:3.5em"></span>
      <span ${sc.kind === 'range' ? '' : 'hidden'}>meccs <input type="number" class="pcFrom" data-side="${side}" min="1" max="60" value="${sc.from ?? 1}" style="width:3.5em">–<input type="number" class="pcTo" data-side="${side}" min="1" max="60" value="${sc.to ?? 6}" style="width:3.5em"> <small class="hint">${rangeHint(id, cur)}</small></span></span>`;
    return `<label>${label}<select id="pc_${side}">${opts.map(o => `<option value="${esc(o.key)}" ${o.key === cur?.key ? 'selected' : ''}>${esc(o.name)} (${esc(o.p['P.'] ?? '?')} pont/meccs · ${esc(o.p['M.'] ?? '?')} meccs)</option>`).join('') || '<option>nincs játékosstatisztika</option>'}</select></label>${srcSel}`;
  };
  const up = (side, label) => `<fieldset class="xbox"><legend>${label} – saját fotó</legend><span class="import-row"><input type="file" class="pcUp" data-side="${side}" accept="image/png,image/webp,image/jpeg"> <button type="button" class="pcUpClear ghost" data-side="${side}" ${images['upload/pc' + (side === 'home' ? 'Home' : 'Away')] ? '' : 'disabled'}>Fotó törlése</button></span>${bgHtml('pc' + (side === 'home' ? 'Home' : 'Away'))}</fieldset>`;
  return `<div class="row2">${team('home', T.homeId, 'Hazai')}${team('away', T.awayId, 'Vendég')}</div>${T.own ? '<small class="hint">Egyéni csapatválasztás: a két csapat nem a kiválasztott meccsé. <button type="button" id="pcTeamsReset" class="ghost">Vissza a meccs csapataihoz</button></small>' : ''}<div class="row2">${one('home', T.homeId, 'Hazai játékos')}${one('away', T.awayId, 'Vendég játékos')}</div><div class="row2">${up('home', 'Hazai')}${up('away', 'Vendég')}</div><small class="hint">A feltöltött fotó mindig előnyt élvez a Hunbasket-fotóval és a logóval szemben (átlátszó PNG a legjobb, vagy használd a háttéreltávolítót). Alapból a legjobb pontszerző; a helyezés a liga játékosai között értendő.</small>`;
}


// player-special settings, background removal and the Extra frames live in panels.js (created in main())
function rowOffHtml(s, rows) {
  const names = ['Felső sor', 'Középső sor', 'Alsó sor', '4. sor', '5. sor'];
  return Array.from({ length: rows }, (_, r) => `<span class="rowoff"><b>${names[r] || (r + 1) + '. sor'}</b> <label>↔ <input type="number" class="rowOff" data-r="${r}" data-a="0" min="-300" max="300" step="2" value="${s.rowOff?.[r]?.[0] || 0}"></label><label>↕ <input type="number" class="rowOff" data-r="${r}" data-a="1" min="-300" max="300" step="2" value="${s.rowOff?.[r]?.[1] || 0}"></label></span>`).join('') + '<button type="button" id="rowOffReset" class="ghost">Sorok alaphelyzet</button>';
}

// ───────────────────────── live statistics (Élő statisztika) ─────────────────────────
// The feed of the MKOSZ netcasting page cannot be read by a browser directly (no CORS header, cloud networks are refused): tools/serve.py relays it at /live.
// Without the relay the operator pastes the feed text (open …/storage/full<code>.html, Ctrl+A, Ctrl+C).
function isLiveType(t) { return t === 'livestat' || t === 'liveteam' || t === 'liveleaders' || t === 'livebox'; }
const live = { game: null, fetchedAt: '', error: '', busy: false, timer: null, players: 0, names: null, namesFor: '', namesTried: 0 };
const liveToken = () => { try { return localStorage.getItem('nbia.live.token') || ''; } catch { return ''; } };
const liveRelay = (code, kind = 'full') => new URL(`../live?game=${code}&kind=${kind}${liveToken() ? '&token=' + encodeURIComponent(liveToken()) : ''}`, location.href).href;
function liveApply(text, code) {
  const feed = decodeFeed(text);
  if (!feed) return false;
  live.game = parseGame(feed, code);
  if (live.namesFor === code) applyOfficialNames(live.game, live.names); // ő / ű the feed lost, from the mkosz.hu page
  live.fetchedAt = new Date().toLocaleTimeString('hu-HU');
  live.error = '';
  return true;
}
/** The official spelling of the names (the feed writes ő / ű as "?"): asked from the server only when a name needs it, once a minute at most. */
async function liveNames(code) {
  if (live.namesFor === code || Date.now() - live.namesTried < 60000 || !needsOfficialNames(live.game)) return;
  live.namesTried = Date.now();
  try {
    const r = await fetch(new URL(`../mkosz?game=${code}${liveToken() ? '&token=' + encodeURIComponent(liveToken()) : ''}`, location.href), { cache: 'no-store' });
    if (!r.ok) return;
    live.names = (await r.json()).names || {}; live.namesFor = code;
    applyOfficialNames(live.game, live.names);
  } catch { /* the feed's own spelling stays */ }
}
async function liveFetchNow() {
  const code = gameCode(sel().live?.code);
  if (!code) { live.error = 'Adj meg egy meccs-linket vagy kódot (pl. whun_135563, junior: hunu18_142679).'; return false; }
  if (live.busy) return false;
  live.busy = true;
  try {
    const r = await fetch(liveRelay(code), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!liveApply(await r.text(), code)) throw new Error('a hírcsatorna válasza nem értelmezhető (csonka vagy más formátum)');
    await liveNames(code);
    return true;
  } catch (e) {
    live.error = `Az élő hírcsatorna innen nem érhető el (${e.message}). Indítsd a stúdiót a helyi szerverrel (python3 tools/serve.py), vagy illeszd be a hírcsatorna szövegét lent.`;
    return false;
  } finally { live.busy = false; }
}
function liveTimer() {
  clearInterval(live.timer); live.timer = null;
  if (!isLiveType(tpl().type) || !sel().live?.auto || !live.game) return;
  live.timer = setInterval(async () => {
    if (!isLiveType(tpl().type)) return liveTimer();
    if (await liveFetchNow()) { const n = live.game.players.length; if (n !== live.players) { live.players = n; renderSelection(); } update(false); }
    else $('liveInfo') && ($('liveInfo').innerHTML = liveInfoHtml());
  }, 5000);
}
function liveInfoHtml() {
  if (live.error) return `<span style="color:var(--warn)">${esc(live.error)}</span>`;
  const g = live.game;
  if (!g) return 'Még nincs élő meccs betöltve.';
  const c = g.clock, state = g.finished ? 'végeredmény' : c.period <= 4 ? `${c.period}. negyed` : `${c.period - 4}. hosszabbítás`;
  return `${esc(g.teams.home.short)} ${g.score.home}–${g.score.away} ${esc(g.teams.away.short)} · ${state} · frissítve: ${esc(live.fetchedAt)}`;
}
/** The ticked stats of the live player insert: the saved list, else the chosen preset. */
const liveSpec = L => (Array.isArray(L?.stats) && L.stats.length ? L.stats : L?.variant);
function livePanelHtml(s) {
  const L = s.live || {}, mode = tpl().type, teamMode = mode === 'liveteam' || mode === 'liveleaders' || mode === 'livebox', g = live.game, side = L.side === 'away' ? 'away' : 'home';
  const ch = g ? liveChoice(store, state.league, g, side, L.player) : null;
  const ticked = liveKeys(liveSpec(L)), variants = `<option value="">Saját választás</option>` + Object.entries(LIVE_VARIANTS).map(([k, v]) => `<option value="${k}" ${liveKeys(k).join() === ticked.join() ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
  const tickHtml = LIVE_STATS.map(x => `<label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center;margin-right:10px"><input type="checkbox" class="liveStat" value="${x.key}" ${ticked.includes(x.key) ? 'checked' : ''}> ${x.label}</label>`).join('');
  const playerRows = `    <div class="row2"><label>Csapat<select id="liveSide"><option value="home" ${side === 'home' ? 'selected' : ''}>Hazai${g ? ' – ' + esc(g.teams.home.short) : ''}</option><option value="away" ${side === 'away' ? 'selected' : ''}>Vendég${g ? ' – ' + esc(g.teams.away.short) : ''}</option></select></label>
      <label>Játékos<select id="livePlayer">${ch ? ch.players.map(p => `<option value="${esc(p.code)}" ${ch.player && p.code === ch.player.code ? 'selected' : ''}>${esc((p.number ? '#' + p.number + ' ' : '') + p.name)} – ${p.stat.pts} p</option>`).join('') : '<option>nincs betöltött meccs</option>'}</select></label></div>
    <div class="row2"><label>Statisztikák (kész csomag)<select id="liveVariant">${variants}</select></label>
      <label>Hely a képen<select id="liveCorner">${Object.entries(LIVE_CORNERS).map(([k, v]) => `<option value="${k}" ${liveCorner(L.corner) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <div id="liveStats"><small class="hint">Pipáld be, mi látsszon (a dobásoknál: betalált/kísérlet és (százalék)):</small><br>${tickHtml}</div>
    <div id="liveStatOutline"><label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center"><input type="checkbox" id="liveStatOutlineOn" ${L.statOutlineOn === true ? 'checked' : ''}> Körvonal a fotó körül</label> <label style="flex-direction:row;display:inline-flex;gap:6px;align-items:center;margin-left:10px">Vastagság <input type="range" id="liveStatOutlineSize" min="0" max="${PHOTO_OUTLINE_MAX}" step="1" value="${photoOutlineSize(L.statOutlineSize)}" style="width:110px"><output id="liveStatOutlineSizeOut">${photoOutlineSize(L.statOutlineSize)}</output> px</label> <label style="flex-direction:row;display:inline-flex;gap:6px;align-items:center;margin-left:10px">Szín <input type="color" id="liveStatOutlineColor" value="${normHex(L.statOutlineColor) || '#ffffff'}" style="width:38px;padding:0"></label></div>`;
  const tt = liveTeamKeys(L.teamStats), curLook = teamLook(L.teamLook), lookPick = `<div id="liveTeamLookRow"><label>A jobb / rosszabb érték jelölése<select id="liveTeamLook">${TEAM_LOOKS.map(k => `<option value="${k}" ${curLook === k ? 'selected' : ''}>${TEAM_LOOK_LABELS[k]}${(storedTeamLook() || 'outline') === k ? ' (alapértelmezett)' : ''}</option>`).join('')}</select></label> <button type="button" id="liveTeamLookDefault" class="ghost">Ez legyen az alapértelmezett</button></div>`, teamTicks = `<div id="liveTeamStats"><small class="hint">Pipáld be, mely statisztikák látsszanak (a dobásoknál: betalált/kísérlet és (százalék)):</small><br>${LIVE_TEAM_STATS.map(x => `<label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center;margin-right:10px"><input type="checkbox" class="liveTeamStat" value="${x.key}" ${tt.includes(x.key) ? 'checked' : ''}> ${x.label}</label>`).join('')}</div>`;
  const lk = liveKeys(L.leaderStats), lc = leaderColors(L.leaderColors), leaderTicks = `<div id="liveLeaderStats"><small class="hint">Mindkét csapat három legjobb VAL-értékű játékosa jelenik meg (a VAL csak a kiválasztás szabálya). Pipáld be, mely statisztikák látsszanak:</small><br>${LIVE_STATS.map(x => `<label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center;margin-right:10px"><input type="checkbox" class="liveLeaderStat" value="${x.key}" ${lk.includes(x.key) ? 'checked' : ''}> ${x.label}</label>`).join('')}<br><label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center"><input type="checkbox" id="liveLeaderOutlineOn" ${L.leaderOutlineOn === false ? '' : 'checked'}> Körvonal a játékosfotók mögött</label> <label style="flex-direction:row;display:inline-flex;gap:6px;align-items:center;margin-left:10px">Körvonal vastagsága <input type="range" id="liveLeaderOutlineSize" min="0" max="${PHOTO_OUTLINE_MAX}" step="1" value="${photoOutlineSize(L.leaderOutlineSize)}" style="width:110px"><output id="liveLeaderOutlineSizeOut">${photoOutlineSize(L.leaderOutlineSize)}</output> px</label> <label style="flex-direction:row;display:inline-flex;gap:4px;align-items:center;margin-left:10px"><input type="checkbox" id="liveLeaderShadowOn" ${L.leaderShadowOn === false ? '' : 'checked'}> Árnyék</label> <label style="flex-direction:row;display:inline-flex;gap:6px;align-items:center;margin-left:10px">Árnyék mérete <input type="range" id="liveLeaderShadowSize" min="0" max="40" step="1" value="${L.leaderShadowSize ?? LEADER_SHADOW_DEFAULT}" style="width:110px"><output id="liveLeaderShadowSizeOut">${L.leaderShadowSize ?? LEADER_SHADOW_DEFAULT}</output> px</label><br><small class="hint">Színek (hex-kód, pl. #ff8800; mindenhol egyformán, nem játékosonként):</small><div class="row2" style="flex-wrap:wrap">${[['name', 'Nevek'], ['label', 'Statisztika-nevek (PTS, REB…)'], ['value', 'Számok'], ['outline', 'Fotók körvonala']].map(([k, lab]) => `<label>${lab}<span class="import-row"><input type="color" class="liveLeaderPick" data-k="${k}" value="${lc[k]}" style="width:38px;padding:0"> <input type="text" class="liveLeaderHex" data-k="${k}" value="${lc[k]}" maxlength="7" placeholder="#ffffff" style="flex:1;min-width:0"></span></label>`).join('')}</div><button type="button" id="liveLeaderColorReset" class="ghost">Színek visszaállítása (fehér)</button></div>`;
  return `<label>Élő meccs (netcasting link vagy kód)<span class="import-row"><input type="text" id="liveCode" style="flex:1;min-width:0" placeholder="https://netcasting4.webpont.com/?whun_135563" value="${esc(L.code || '')}"> <button type="button" id="liveLoad">Betöltés</button></span></label>
    <label style="flex-direction:row;display:flex;gap:6px;align-items:center"><input type="checkbox" id="liveAuto" ${L.auto ? 'checked' : ''}> Automatikus frissítés 5 másodpercenként</label>
    <small id="liveInfo" class="hint">${liveInfoHtml()}</small>
    ${mode === 'livebox' ? '<small class="hint">A teljes statisztika-tábla (játékosok, negyedek): nincs külön beállítás.</small>' : mode === 'liveleaders' ? leaderTicks : teamMode ? teamTicks + lookPick : playerRows}
    <details ${live.error || !live.game ? 'open' : ''}><summary>Beillesztés (ha az élő lekérés nem működik)</summary>
      <small class="hint" id="liveOpenRow">${liveOpenHtml(L.code)}</small>
      <textarea id="livePaste" rows="3" style="width:100%" placeholder="A böngészőben nyisd meg: https://netcasting4.webpont.com/storage/full<kód>.html – Ctrl+A, Ctrl+C, majd illeszd be ide."></textarea>
      <button type="button" id="livePasteGo" class="ghost">Beillesztett adat használata</button></details>
    <small class="hint">A fotó a keretgrafikáéval azonos hivatalos Hunbasket-fotó, a név a Hunbasket-keret írásmódja szerint. A statisztikát a stúdió az élő boxscore eseménylistájából számolja (a pontok egyeznek a hivatalos állással).</small>`;
}
/** Step 1 of the paste way: a ready-made link to the feed of the game (typing that address by hand is easy to get wrong). */
function liveOpenHtml(code) {
  const u = feedUrl(code);
  return u ? `1. <a href="${esc(u)}" target="_blank" rel="noopener">A hírcsatorna megnyitása új lapon ↗</a> (${esc(gameCode(code))}) &nbsp;2. a megnyílt lapon Ctrl+A, Ctrl+C &nbsp;3. illeszd be ide`
    : 'Előbb írd be fent a meccs linkjét vagy kódját (pl. whun_135563, junior: hunu18_142679): ide kerül a hírcsatorna megnyitásának hivatkozása.';
}
const LIVE_PROBLEM = {
  empty: 'A beillesztő mező üres.',
  html: 'Ez egy weboldal (HTML) szövege, nem a hírcsatorna. Használd a fenti hivatkozást („A hírcsatorna megnyitása”): azon a lapon egyetlen hosszú szöveg látszik, ABBÓL másold ki az egészet (Ctrl+A, Ctrl+C).',
  truncated: 'A beillesztett szöveg csonka (félbeszakadt): másold ki újra az egészet (Ctrl+A, Ctrl+C a hírcsatorna lapján).',
  unknown: 'A beillesztett szöveg nem hírcsatorna. A fenti hivatkozás megnyitja a helyes címet; onnan másold ki az egészet.',
};
function wireLivePanel(s) {
  const L = () => (s.live ||= {});
  $('liveCode').oninput = e => { $('liveOpenRow').innerHTML = liveOpenHtml(e.target.value); };
  $('liveCode').onchange = e => { L().code = e.target.value.trim(); };
  $('liveLoad').onclick = async () => {
    L().code = $('liveCode').value.trim();
    $('liveInfo').textContent = 'Betöltés…';
    const prev = live.game?.id;
    await liveFetchNow();
    live.players = live.game?.players.length || 0;
    if (live.game && live.game.id !== prev) { L().player = null; L().side = 'home'; resetMatchOverrides(); } // a refresh keeps the chosen player, another game starts over
    renderSelection(); update(true); liveTimer();
  };
  $('liveAuto').onchange = e => { L().auto = e.target.checked; saveState(); liveTimer(); };
  $('livePasteGo').onclick = () => {
    const code = gameCode(L().code), prev = live.game?.id;
    const txt = $('livePaste').value.trim();
    if (!liveApply(txt, code)) { const why = feedProblem(txt); live.error = `A beillesztett szöveg nem értelmezhető hírcsatorna. ${LIVE_PROBLEM[why] || LIVE_PROBLEM.unknown}`; }
    live.players = live.game?.players.length || 0;
    if (live.game && live.game.id !== prev) { L().player = null; L().side = 'home'; resetMatchOverrides(); }
    renderSelection(); update(true);
  };
  if (!$('liveSide')) { // team comparison / three leaders: only the ticked statistics
    const setColor = (k, hex) => { L().leaderColors = { ...(L().leaderColors || {}), [k]: hex }; update(true); };
    document.querySelectorAll('.liveLeaderPick').forEach(el => { el.oninput = () => { const h = normHex(el.value); if (!h) return; const tx = document.querySelector(`.liveLeaderHex[data-k="${el.dataset.k}"]`); if (tx) tx.value = h; setColor(el.dataset.k, h); }; });
    document.querySelectorAll('.liveLeaderHex').forEach(el => {
      el.oninput = () => { const h = normHex(el.value); el.style.outline = h || !el.value ? '' : '2px solid #c00'; if (h) { const pk = document.querySelector(`.liveLeaderPick[data-k="${el.dataset.k}"]`); if (pk) pk.value = h; setColor(el.dataset.k, h); } };
      el.onchange = () => { const h = normHex(el.value); el.value = h || leaderColors(L().leaderColors)[el.dataset.k]; el.style.outline = ''; };
    });
    const ol = $('liveLeaderOutlineOn'); if (ol) ol.onchange = () => { L().leaderOutlineOn = ol.checked; update(true); };
    const sd = $('liveLeaderShadowOn'); if (sd) sd.onchange = () => { L().leaderShadowOn = sd.checked; update(true); };
    const tl = $('liveTeamLook'); if (tl) tl.onchange = () => { L().teamLook = tl.value; update(true); };
    const td = $('liveTeamLookDefault'); if (td) td.onclick = () => { try { localStorage.setItem(TEAM_LOOK_DEFAULT_KEY, teamLook(L().teamLook)); } catch { /* storage unavailable */ } renderSelection(); };
    const os = $('liveLeaderOutlineSize'); if (os) os.oninput = () => { L().leaderOutlineSize = Number(os.value); $('liveLeaderOutlineSizeOut').textContent = os.value; update(true); };
    const so = $('liveStatOutlineOn'); if (so) so.onchange = () => { L().statOutlineOn = so.checked; update(true); };
    const sz = $('liveStatOutlineSize'); if (sz) sz.oninput = () => { L().statOutlineSize = Number(sz.value); $('liveStatOutlineSizeOut').textContent = sz.value; update(true); };
    const sc = $('liveStatOutlineColor'); if (sc) sc.oninput = () => { L().statOutlineColor = sc.value; update(true); };
    const ss = $('liveLeaderShadowSize'); if (ss) ss.oninput = () => { L().leaderShadowSize = Number(ss.value); $('liveLeaderShadowSizeOut').textContent = ss.value; update(true); };
    const rs = $('liveLeaderColorReset'); if (rs) rs.onclick = () => { L().leaderColors = {}; renderSelection(); update(true); };
    document.querySelectorAll('.liveLeaderStat').forEach(cb => { cb.onchange = () => { L().leaderStats = [...document.querySelectorAll('.liveLeaderStat:checked')].map(x => x.value); if (!L().leaderStats.length) L().leaderStats = liveKeys('basic'); resetMatchOverrides(); renderSelection(); update(true); }; });
    document.querySelectorAll('.liveTeamStat').forEach(cb => { cb.onchange = () => { L().teamStats = [...document.querySelectorAll('.liveTeamStat:checked')].map(x => x.value); if (!L().teamStats.length) L().teamStats = liveTeamKeys(null); resetMatchOverrides(); renderSelection(); update(true); }; });
    return;
  }
  $('liveSide').onchange = e => { L().side = e.target.value; L().player = null; resetMatchOverrides(); renderSelection(); update(true); };
  $('livePlayer').onchange = e => { L().player = e.target.value; resetMatchOverrides(); update(true); };
  $('liveVariant').onchange = e => { if (e.target.value) { L().variant = e.target.value; L().stats = liveKeys(e.target.value); } resetMatchOverrides(); renderSelection(); update(true); };
  document.querySelectorAll('.liveStat').forEach(cb => { cb.onchange = () => { L().stats = [...document.querySelectorAll('.liveStat:checked')].map(x => x.value); if (!L().stats.length) L().stats = liveKeys('basic'); resetMatchOverrides(); renderSelection(); update(true); }; });
  $('liveCorner').onchange = e => { L().corner = e.target.value; resetMatchOverrides(); update(true); };
}

/** The collected BB1 pre-match statements of the chosen team: one click puts the text into the quote box and the speaker's name on the graphic. */
async function renderCoachStatements(C) {
  const draw = () => {
    const el = $('coachStmts');
    if (!el) return; // the panel changed meanwhile
    const list = store.previewStatements(state.league, sel().teamId).slice(0, 8);
    el.innerHTML = list.length
      ? '<span class="stmts">' + list.map((x, i) => `<button type="button" class="ghost stmt" data-i="${i}" title="${esc(x.text.slice(0, 400))}"><b>${esc(x.speaker)}</b> · ${esc(fmtDate(String(x.published_at).slice(0, 10)))} · ${esc(x.title)}<br><small>${esc(x.text.slice(0, 120))}…</small></button>`).join('') + '</span>'
      : 'Ehhez a csapathoz nincs gyűjtött előzetes-nyilatkozat (a hub a BB1 „A – B” előzetes-cikkeit gyűjti, 15 percenként). A szöveg kézzel is beilleszthető.';
    el.querySelectorAll('.stmt').forEach(b => b.onclick = () => {
      const x = list[+b.dataset.i];
      C.quote = x.text; C.name = x.speaker; C.srcTitle = x.title; C.srcUrl = x.url;
      renderSelection(); update(true);
    });
  };
  draw();
  await store.loadLazy(state.league, 'previews', fetchData);
  draw();
}

/** Switch the team line; a new team starts from a clean slate in every graphic that depends on it. */
function setTeam(id, usesTeam) {
  const s = sel();
  stashRosterOverrides(s.teamId);
  resetFormOverrides();
  s.teamId = id; s.ps = null; s.players = null; s.games = null; s.customRows = null; s.gameFilter = null;
  if (s.coach) { s.coach.oppId = undefined; if (s.coach.srcTitle) { s.coach.quote = ''; s.coach.name = null; s.coach.srcTitle = null; s.coach.srcUrl = null; } }
  if (usesTeam) resetTemplateOverrides(); else resetMatchOverrides();
  restoreRosterOverrides(id);
}
/** Forma / Forma (két csapat): hand changes (hidden badges, logo choices) belong to the teams shown, so any team or match change starts both Forma graphics clean – whichever graphic is open (owner 2026-12-10). */
function resetFormOverrides() { for (const t of ['form', 'formpair', 'nextfive']) delete state.overrides[`${t}-${state.league}`]; }
/** Keret (tábla) / Keret (fotókkal): the operator's hand changes are remembered PER TEAM (owner 2026-12-10) – leaving a team files them away, picking it again brings them back automatically; every other team-bound graphic still starts clean. */
const ROSTER_TYPES = ['roster', 'rostergrid'];
const rosterIds = () => ROSTER_TYPES.map(t => `${t}-${state.league}`);
function stashRosterOverrides(oldId) {
  if (!oldId) return;
  const store = (state.teamOv ||= {});
  for (const tid of rosterIds()) {
    const o = state.overrides[tid];
    const m = (store[tid] ||= {});
    if (o && Object.keys(o).length) m[oldId] = JSON.parse(JSON.stringify(o)); else delete m[oldId];
  }
}
function restoreRosterOverrides(newId) {
  for (const tid of rosterIds()) state.overrides[tid] = JSON.parse(JSON.stringify(state.teamOv?.[tid]?.[newId] || {}));
}
/** After a match is picked: the team line follows the HOME team of that match (the owner's partners). */
function followHomeTeam(usesTeam) {
  const m = currentMatch(), id = m?.homeId;
  if (id && CLUBS[state.league][id] && id !== sel().teamId) setTeam(id, usesTeam);
}

/** The match and team pickers: two fixed lines at the very top of the page, the same for every graphic (owner 2026-11-27).
 *  The one the current graphic does not use is dimmed, but still works (match and team are shared by all graphics of a league). */
const MATCH_TYPES = ['intro', 'comparison', 'playercompare', 'nextmatch', 'formpair', 'nextfive', 'h2h', 'referees'];
/** The pick bar of the Magyar Kupa entity (owner 2026-12-26): league (men / women) → round → pairing → team of that pairing. */
function renderCupPickBar(bar) {
  const s = sel(), lg = state.league, all = cupPairings(lg), rounds = [...new Map(all.map(p => [p.round.key, p.round])).values()], cur = all.find(x => `${x.round.key}:${x.idx}` === s.cupPick) || all[0];
  const inRound = cur ? all.filter(x => x.round.key === cur.round.key) : [], m = currentMatch(), meets = cur ? pairMeetings() : [];
  bar.innerHTML = `
    <div class="pick-row"><b>Bajnokság</b>
      <span class="cup-lg"><button type="button" data-cuplg="men" class="${lg === 'men' ? 'on' : ''}">Férfi</button><button type="button" data-cuplg="women" class="${lg === 'women' ? 'on' : ''}">Női</button></span>
      <small class="hint">${lg === 'men' ? 'Zsíros Tibor Férfi Magyar Kupa' : 'Killik László Női Magyar Kupa'}</small></div>
    <div class="pick-row"><b>Szegély színe</b>
      <input type="color" id="cupBorder" value="${cupBorder()}" aria-label="Szegély színe"><input type="text" id="cupBorderHex" value="${cupBorder()}" maxlength="7" size="8" aria-label="Szegély színe (hex)">
      <button type="button" id="cupBorderReset" title="Vissza a verseny hivatalos színére">Hivatalos szín (${CUP_COLOR[lg]})</button><small class="hint">minden kupa-grafikára érvényes (${lg === 'men' ? 'férfi' : 'női'})</small></div>
    ${all.length ? `<div class="pick-row"><b>Kör és párosítás</b>
      <select id="cupRound" aria-label="Kör">${rounds.map(r => `<option value="${esc(r.key)}" ${r.key === cur.round.key ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
      <select id="cupPair" class="pick-main" aria-label="Párosítás">${inRound.map(x => `<option value="${x.round.key}:${x.idx}" ${x === cur ? 'selected' : ''}>${esc(cupPairLabel(x))}</option>`).join('')}</select></div>
    <div class="pick-row ${isLiveType(tpl().type) ? '' : 'idle'}" title="Az Eddigi meccs grafikák ennek a meccsnek a statisztikáját mutatják (a központi gépen át)"><b>Eddigi meccs</b>
      <select id="prevSel" class="pick-main" aria-label="Eddigi meccs">${meets.length ? meets.map(g => `<option value="${esc(g.url)}" ${g.url === (s.prevPick || meets[0].url) ? 'selected' : ''}>${esc(meetingLabel(g))}</option>`).join('') : '<option value="">Még nem játszottak egymás ellen ebben a szezonban</option>'}</select></div>
    <div class="pick-row"><b>Csapat</b>
      <select id="teamSel" class="pick-main" aria-label="Csapat">${[m.homeId, m.awayId].map(id => `<option value="${id}" ${id === s.teamId ? 'selected' : ''}>${esc(club(lg, id).official)}${id === m.homeId ? ' (hazai)' : ' (vendég)'}</option>`).join('')}</select></div>`
    : '<div class="pick-row"><div class="notice">Ehhez a bajnoksághoz még nincs Magyar Kupa sorsolás (data/magyar_kupa_*.json).</div></div>'}`;
  const setBorder = c => { sel().cupBorder = c === CUP_COLOR[lg] ? '' : c; $('cupBorder').value = cupBorder(); $('cupBorderHex').value = cupBorder(); update(false); saveState(); };
  $('cupBorder').oninput = e => setBorder(e.target.value);
  $('cupBorderHex').onchange = e => { const c = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(c)) setBorder(c.toLowerCase()); else e.target.value = cupBorder(); };
  $('cupBorderReset').onclick = () => setBorder(CUP_COLOR[lg]);
  bar.querySelectorAll('[data-cuplg]').forEach(b => b.onclick = () => { if (b.dataset.cuplg !== state.league) switchLeague(b.dataset.cuplg); });
  const pick = async p => { applyCupPairing(p); resetMatchOverrides(); resetFormOverrides(); followHomeTeam(true); live.game = null; await ensurePrevGame(); renderSelection(); update(true); saveState(); };
  if ($('cupRound')) $('cupRound').onchange = e => pick(all.find(x => x.round.key === e.target.value));
  if ($('cupPair')) $('cupPair').onchange = e => pick(all.find(x => `${x.round.key}:${x.idx}` === e.target.value));
  if ($('prevSel')) $('prevSel').onchange = async e => { s.prevPick = e.target.value || null; live.game = null; await ensurePrevGame(); renderSelection(); update(true); saveState(); };
  if ($('teamSel')) $('teamSel').onchange = e => { setTeam(e.target.value, true); update(true); };
  const stack = $('topStack');
  if (stack) document.documentElement.style.setProperty('--top-h', stack.offsetHeight + 'px');
}

function renderPickBar() {
  const t = tpl(), s = sel(), lg = state.league, bar = $('pickBar');
  if (!bar) return;
  if (isCup()) return renderCupPickBar(bar);
  const isRef = t.type === 'referees', usesMatch = MATCH_TYPES.includes(t.type), usesTeam = !usesMatch && !isLiveType(t.type) && t.type !== 'extra' && t.type !== 'medalhistory' && t.type !== 'allstar' && t.type !== 'mvp' && t.type !== 'tiebreak' && t.type !== 'cupdraw' && t.type !== 'cupwin' && t.type !== 'cupqual';
  const showPast = !!s.showPast;
  const hasRefs = m => !!store.matchStaff(lg, m)?.referees?.length;
  let games = showPast ? store.allFixtures(lg) : store.upcoming(lg);
  if (YOUTH) games = games.filter(youthGame); // youth: only games between the qualified teams
  if (isRef && !s.showOpen) games = games.filter(hasRefs); // by default only games whose referees are already published
  if (isRef && (!s.matchKey || !games.some(m => matchKey(m) === s.matchKey)) && games[0]) s.matchKey = matchKey(games[0]); // never wipe the choice: other templates share it
  const custom = !isRef && s.custom;
  // Owner 2026-12-16: the dropdown only listed the UPCOMING games, so a chosen game that has been played since (or one picked with "Lejátszott is" and then unticked) was not an option:
  // the browser then showed the FIRST upcoming game as if it were chosen while the graphic kept the real, old one – and picking the shown game fired no change at all.
  // The match in use is always an option and always the selected one (marked as already played); a key that matches no game at all adopts the first listed game, which the box claimed anyway.
  let inUse = '';
  if (!isRef && !custom) {
    const cm = currentMatch();
    if (cm && !games.some(m => matchKey(m) === s.matchKey)) inUse = `<option value="${esc(matchKey(cm))}" selected>${esc(matchLabel(cm))} – ${cm.status === 'finished' || cm.score ? 'lejátszott' : 'nincs a listában'}</option>`;
    else if (!cm && games[0]) s.matchKey = matchKey(games[0]);
  }
  const opts = inUse + games.map(m => `<option value="${esc(matchKey(m))}" ${matchKey(m) === s.matchKey && !custom ? 'selected' : ''}>${esc(matchLabel(m))}${isRef ? (hasRefs(m) ? '' : ' – nincs kiírva') : (m.resultMissing ? ' – eredmény hiányzik az adatokból' : '')}</option>`).join('');
  bar.innerHTML = `
    <div class="pick-row ${usesMatch || isLiveType(t.type) || t.type === 'extra' ? '' : 'idle'}" title="${usesMatch ? '' : 'Ennél a grafikánál nem számít a mérkőzés, de átállítható.'}">
      <b>Mérkőzés</b>
      <select id="matchSel" class="pick-main" aria-label="Mérkőzés">${opts || '<option value="">Nincs ilyen mérkőzés</option>'}${isRef ? '' : `<option value="__custom" ${custom ? 'selected' : ''}>Egyéni párosítás…</option>`}</select>
      <label><input type="checkbox" id="showPast" ${showPast ? 'checked' : ''}> Lejátszott is</label>
      ${custom ? `<label>Hazai <select id="customHome">${teamOptions(s.custom.homeId)}</select></label><label>Vendég <select id="customAway">${teamOptions(s.custom.awayId)}</select></label>` : ''}
    </div>
    <div class="pick-row ${usesTeam || t.type === 'extra' ? '' : 'idle'}" title="${usesTeam ? '' : 'Ennél a grafikánál nem számít a csapat, de átállítható.'}">
      <b>Csapat</b>
      <select id="teamSel" class="pick-main" aria-label="Csapat">${teamOptions(s.teamId)}</select>
    </div>${YOUTH && (t.type === 'allstar' || t.type === 'mvp') ? `
    <div class="pick-row">
      <b>Szezon</b>
      <select id="seasonSel" class="pick-main" aria-label="Szezon">${allStarSeasons(store.youthAllstar).map((x, i) => `<option value="${x.key}" ${(s.allstarSeason ? s.allstarSeason === x.key : i === 0) ? 'selected' : ''}>${x.label}</option>`).join('') || '<option value="">Nincs adat</option>'}</select>
    </div>
    <div class="pick-row" id="asObsRow">
      <b>OBS-oldal</b>
      <input id="asObsLink" class="pick-main" readonly aria-label="Valós idejű OBS-link">
      <button type="button" id="asObsCopy" class="btn ghost">Másolás</button>
      <label><input type="checkbox" id="asObsStrip"> Logósor</label>
    </div>` : ''}`;
  if ($('asObsLink')) { // the real-time OBS page (allstar.html): its link, with the partner strip as a remembered option (owner 2026-12-31)
    const stripOn = () => { try { return localStorage.getItem('nbia.allstar.strip') === '1'; } catch { return false; } };
    const link = masked => `${new URL('allstar.html', location.href).href.replace(/[?#].*$/, '')}?comp=${YC.comp?.code || ''}&show=${t.type}${stripOn() ? '&strip=1' : ''}&token=${masked ? '…' : encodeURIComponent(liveToken())}`;
    $('asObsStrip').checked = stripOn(); $('asObsLink').value = link(true);
    $('asObsStrip').onchange = e => { try { localStorage.setItem('nbia.allstar.strip', e.target.checked ? '1' : '0'); } catch { /* private mode */ } $('asObsLink').value = link(true); };
    $('asObsCopy').onclick = async () => { try { await navigator.clipboard.writeText(link(false)); $('asObsCopy').textContent = 'Másolva'; setTimeout(() => { $('asObsCopy').textContent = 'Másolás'; }, 1500); } catch { $('asObsLink').value = link(false); $('asObsLink').select(); } };
  }
  if ($('seasonSel')) $('seasonSel').onchange = e => { s.allstarSeason = e.target.value; update(true); };
  $('matchSel').onchange = e => {
    if (e.target.value === '__custom') { const m = currentMatch(); s.custom = { homeId: m?.homeId || Object.keys(CLUBS[lg])[0], awayId: m?.awayId || Object.keys(CLUBS[lg])[1] }; }
    else { s.custom = null; s.matchKey = e.target.value; }
    resetMatchOverrides(); resetFormOverrides();
    followHomeTeam(usesTeam); // owner 2026-12-03: a new match puts the home team (the partners) into the team line too
    update(true);
  };
  $('showPast').onchange = e => { s.showPast = e.target.checked; renderSelection(); update(true); };
  if (custom) {
    $('customHome').onchange = e => { s.custom.homeId = e.target.value; resetMatchOverrides(); resetFormOverrides(); followHomeTeam(usesTeam); update(true); };
    $('customAway').onchange = e => { s.custom.awayId = e.target.value; resetMatchOverrides(); resetFormOverrides(); update(true); };
  }
  $('teamSel').onchange = e => { setTeam(e.target.value, usesTeam); update(true); };
  const stack = $('topStack');
  if (stack) document.documentElement.style.setProperty('--top-h', stack.offsetHeight + 'px');
}

window.addEventListener('resize', () => { const st = $('topStack'); if (st) document.documentElement.style.setProperty('--top-h', st.offsetHeight + 'px'); });

/** The kinds of text of the Minitabella that get a common colour / edge colour (owner 2026-12-10). */
const TB_KINDS = [['hdr', 'Fejlécek'], ['rank', 'Helyezés'], ['name', 'Csapatnév'], ['wl', 'Győzelem–vereség'], ['h2h', 'Mini tabella'], ['all', 'Összesített +/-'], ['cell', 'Az egymás elleni eredmények'], ['foot', 'Lábjegyzet']];
const tbKind = id => id === 'foot' ? 'foot' : id.startsWith('hdr.') ? 'hdr' : /^r\d+\.c\d+\.\d$/.test(id) ? 'cell' : (/^r\d+\.(rank|name|wl|h2h|all)$/.exec(id) || [])[1] || null;
/** The template's own size of a kind of text (the placeholder of its size box). */
const tbKindSize = k => { const e = tpl().elements.find(x => x.type === 'text' && tbKind(x.id) === k); return e ? Math.round(e.size) : ''; };
function applyTbLook(v, look) {
  const el = new Map(tpl().elements.map(e => [e.id, e]));
  for (const [id, val] of Object.entries(v)) {
    const lk = look[tbKind(id)]; if (!lk || !val || val.src !== undefined) continue;
    if (lk.color) val.color = lk.color;
    if (lk.size > 0) { val.size = lk.size; val.handSize = lk.size; } // each kind of text has its OWN size, not a scale of the whole (owner 2026-12-10)
    if (lk.outline && el.get(id)?.outline) val.outline = { ...el.get(id).outline, color: lk.outline };
  }
}
/** The clubs of the head-to-head mini table: the owner's ticks, else the first group of clubs level on wins (the best one), else the top two of the table. */
function tbIds(s) {
  const lg = state.league, have = (s.tb?.ids || []).filter(id => store.clubs(lg).some(c => c.id === id));
  if (s.tb?.ids) return have;
  const all = store.clubs(lg).filter(c => c.rank).sort((a, b) => a.rank - b.rank).map(c => c.id), g = levelGroups(all, id => store.standing(lg, id))[0];
  return (g || all.slice(0, 2)).slice(0, TB_PANEL.max);
}
function renderSelection(extra = {}) {
  renderPickBar();
  const t = tpl(), s = sel(), lg = state.league;
  const box = $('selection');
  $('sizeBar').hidden = true; // only the roster templates show it (set below)
  if (t.type === 'intro' || t.type === 'comparison' || t.type === 'playercompare' || t.type === 'nextmatch' || t.type === 'formpair' || t.type === 'nextfive' || t.type === 'h2h') {
    $('selectTitle').textContent = '2. Mérkőzés';
    box.innerHTML = `${t.type === 'playercompare' ? playerSelects() : ''}${t.type === 'comparison' || t.type === 'playercompare' ? cmpOptionsHtml(s, t) : ''}`;
    if (t.type === 'comparison' || t.type === 'playercompare') wireCmpOptions(s);
    if (t.type === 'playercompare') {
      document.querySelectorAll('.pcUp').forEach(inp => inp.onchange = e => {
        const f = e.target.files[0], k = 'pc' + (inp.dataset.side === 'home' ? 'Home' : 'Away');
        if (!f) return;
        const img = new Image();
        img.onload = () => { images['upload/' + k] = img; delete bgState[k]; renderSelection(); update(true); };
        img.onerror = () => toast('A képet nem sikerült beolvasni.');
        img.src = URL.createObjectURL(f);
      });
      document.querySelectorAll('.pcUpClear').forEach(btn => btn.onclick = () => { const k = 'pc' + (btn.dataset.side === 'home' ? 'Home' : 'Away'); delete images['upload/' + k]; delete bgState[k]; renderSelection(); update(true); });
      wireBg('pcHome'); wireBg('pcAway');
    }
    if (t.type === 'playercompare' && $('pc_home')) { // (no selects when the competition has no match to pick: nothing to wire)
      for (const side of ['home', 'away']) $('pc_' + side).onchange = e => { (s.pc ||= {})[side] = e.target.value; resetDataOverrides(); update(true); };
      // owner 2026-12-10: season average / last N games (1–7) / previous season per side; ranks exist only for the season average
      const setSrc = (side, patch) => { const pc = (s.pc ||= {}); pc.src = { ...(pc.src || {}), [side]: { ...(pc.src?.[side] || { kind: 'season' }), ...patch } }; };
      document.querySelectorAll('.pcSrc').forEach(el => el.onchange = () => { setSrc(el.dataset.side, { kind: el.value }); renderSelection(); update(true); });
      document.querySelectorAll('.pcFrom').forEach(el => el.onchange = () => { setSrc(el.dataset.side, { from: Math.min(60, Math.max(1, Math.round(+el.value) || 1)) }); update(true); });
      document.querySelectorAll('.pcTo').forEach(el => el.onchange = () => { setSrc(el.dataset.side, { to: Math.min(60, Math.max(1, Math.round(+el.value) || 6)) }); update(true); });
      document.querySelectorAll('.pcN').forEach(el => el.onchange = () => { setSrc(el.dataset.side, { n: Math.min(7, Math.max(1, Math.round(+el.value) || 3)) }); update(true); });
      for (const side of ['home', 'away']) $('pcTeam_' + side).onchange = e => { // any team on either side, also the same one twice; the players start from that team's best scorers again
        const p = (s.pc ||= {}), T = pcTeams(currentMatch());
        p.teamsFor = pcKey(); p.homeTeam = T.homeId; p.awayTeam = T.awayId; p[side + 'Team'] = e.target.value; p.home = p.away = null;
        resetDataOverrides(); renderSelection(); update(true);
      };
      if ($('pcTeamsReset')) $('pcTeamsReset').onclick = () => { const p = (s.pc ||= {}); p.teamsFor = p.homeTeam = p.awayTeam = null; p.home = p.away = null; resetDataOverrides(); renderSelection(); update(true); };
    }
  } else if (isLiveType(t.type)) {
    $('selectTitle').textContent = t.type === 'livestat' ? '2. Élő meccs és játékos' : '2. Élő meccs és statisztikák';
    box.innerHTML = livePanelHtml(s);
    wireLivePanel(s);
    liveTimer();
  } else if (t.type === 'tiebreak') {
    $('selectTitle').textContent = '2. Csapatok a mini tabellához';
    const ids = tbIds(s), groups = levelGroups(store.clubs(lg).map(c => c.id), id => store.standing(lg, id)), name = id => esc(club(lg, id).short || club(lg, id).official);
    box.innerHTML = `<small class="hint">Válassz 2–${TB_PANEL.max} csapatot (a sorrendet a győzelmek adják; az azonos győzelemszámú csapatok között a mini tabella dönt – csak az egymás elleni meccseik számítanak: előbb a mini tabellabeli győzelmek, és csak ha azok is azonosak, a mini tabella pontkülönbsége –, majd a mini tabellában dobott pontok).</small>
      <div class="row2" id="tbGroups">${groups.length ? groups.map((g, i) => `<button type="button" class="ghost" data-g="${i}">Azonos győzelemszám: ${g.map(name).join(' · ')}</button>`).join(' ') : '<small class="hint">Most nincs két azonos győzelemszámú csapat a tabellán.</small>'}</div>
      <div class="chk-list" id="tbList">${store.clubs(lg).slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).map(c => { const st = store.standing(lg, c.id), on = ids.includes(c.id); return `<label class="chk"><input type="checkbox" data-id="${c.id}" ${on ? 'checked' : ''} ${!on && ids.length >= TB_PANEL.max ? 'disabled' : ''}> ${c.rank ? c.rank + '. ' : ''}${esc(c.short || c.official)}${st ? ` (${st.wins}–${st.losses})` : ''}</label>`; }).join('')}</div>`;
    const set = list => { (s.tb ||= {}).ids = list.slice(0, TB_PANEL.max); renderSelection(); update(true); };
        // owner 2026-12-10: size of the whole content + colour / edge-shadow colour per kind of text (applies to every row at once; a single field can still be changed in the field list)
    { const lk = (s.tb ||= {}).look ||= {}, cs = overrides()[LAY.CONTENT]?.scale, sw = (k, key) => `<input class="tbHex" data-k="${k}" data-f="${key}" size="7" maxlength="7" placeholder="${key === 'color' ? '#betű' : '#körvonal'}" value="${esc(lk[k]?.[key] || '')}" title="${key === 'color' ? 'Betűszín (üres = automatikus)' : 'A körvonal / árnyék színe (üres = automatikus)'}">`;
      box.insertAdjacentHTML('beforeend', `<details class="tbLook" open><summary><b>Méret és színek</b></summary>
        <div class="row2"><label>Tartalom mérete (%) <input type="number" id="tbSize" min="30" max="200" step="1" placeholder="100" value="${cs ? Math.round(cs * 100) : ''}"></label></div>
        <div class="row2">${[['row', 'Sorok magassága (px)'], ['nameW', 'Csapatnév oszlop szélessége (px)'], ['colW', 'Eredmény-oszlopok szélessége (px)']].map(([k, l]) => `<label>${l} <input type="number" class="tbDim" data-k="${k}" min="${TB_DIM_LIMITS[k][0]}" max="${TB_DIM_LIMITS[k][1]}" step="2" placeholder="${tbDims()[k]}" value="${s.tb?.dims?.[k] ?? ''}"></label>`).join('')}</div>
        <small class="hint">Színkód pl. #ffcc00; üresen hagyva az automatikus szín marad (a zöld / piros eredményszínek is). Egy-egy mező külön is átállítható a mezőlistában.</small>
        <table class="tbLookTable"><tr><th></th><th>Betűméret (px)</th><th>Betűszín</th><th>Körvonal / árnyék</th></tr>${TB_KINDS.map(([k, l]) => `<tr><td>${l}</td><td><input type="number" class="tbSize" data-k="${k}" min="8" max="200" step="1" style="width:70px" placeholder="${tbKindSize(k)}" value="${lk[k]?.size ?? ''}" title="Ennek a szövegfajtának a betűmérete (üres = alap); az egyes mezők külön is állíthatók"></td><td>${sw(k, 'color')}</td><td>${sw(k, 'outline')}</td></tr>`).join('')}</table>
        <button type="button" class="ghost" id="tbLookReset">Színek vissza az alapra</button></details>`);
      $('tbSize').onchange = e => { const n = parseFloat(e.target.value), o = overrides(); if (n > 0) (o[LAY.CONTENT] ||= {}).scale = n / 100; else if (o[LAY.CONTENT]) { delete o[LAY.CONTENT].scale; if (!Object.keys(o[LAY.CONTENT]).length) delete o[LAY.CONTENT]; } update(true); saveState(); };
      box.querySelectorAll('.tbDim').forEach(el => { el.onchange = () => { const d = (s.tb.dims ||= {}), n = parseFloat(el.value); if (n > 0) d[el.dataset.k] = tbDims({ [el.dataset.k]: n })[el.dataset.k]; else delete d[el.dataset.k]; el.value = d[el.dataset.k] ?? ''; update(true); saveState(); }; });
      box.querySelectorAll('.tbSize').forEach(el => { el.onchange = () => { const d = (lk[el.dataset.k] ||= {}), n = parseFloat(el.value); if (n >= 8) d.size = Math.min(200, n); else delete d.size; el.value = d.size ?? ''; update(true); saveState(); }; });
      box.querySelectorAll('.tbHex').forEach(el => { el.onchange = () => { const h = normHex(el.value); el.style.outline = h || !el.value ? '' : '2px solid #c00'; if (!h && el.value) return; const d = (lk[el.dataset.k] ||= {}); if (h) d[el.dataset.f] = h; else delete d[el.dataset.f]; el.value = h || ''; update(true); saveState(); }; });
      $('tbLookReset').onclick = () => { s.tb.look = {}; renderSelection(); update(true); saveState(); }; }
    { const kq = store.league(lg).kupaq, ids2 = Object.keys(kq?.teams || {});
      if (ids2.length) { const kp = ((s.tb ||= {}).kupa ||= {}), st = kupaStatus(kq, store.league(lg).fixtures, kp.manual || {}), lab = { in: 'bejutott', out: 'kiesett', pending: 'még nem dőlt el' };
        box.insertAdjacentHTML('beforeend', `<details class="tbKupa" ${kp.on ? 'open' : ''}><summary><b>Magyar Kupa – jelölés (kisokos)</b></summary>
          <label class="chk"><input type="checkbox" id="tbKupaOn" ${kp.on ? 'checked' : ''}> Zöld csapatnév és nagy * annak a csapatnak, amelyik a kisokos feltételei szerint bejutott</label>
          <small class="hint">A ${esc(kq.roundNo)}. forduló eredményeiből számol (Hunbasket, kb. félóránként frissül). Élőben kézzel is megadhatod, ki nyert / kapott ki – az mindig előnyt élvez; „auto” = a Hunbasket eredménye. A feltételek a kézzel vezetett <code>data/kupa_qualification_${lg}.json</code> fájlban vannak.</small>
          <table class="tbLookTable">${ids2.map(id => `<tr><td>${esc(club(lg, id).short || id)}</td><td><select class="tbKupaRes" data-id="${id}"><option value="">auto</option><option value="W" ${kp.manual?.[id] === 'W' ? 'selected' : ''}>győzött</option><option value="L" ${kp.manual?.[id] === 'L' ? 'selected' : ''}>kikapott</option></select></td><td>${st[id].result ? (st[id].result === 'W' ? 'győzelem' : 'vereség') + ' – ' : ''}<b>${lab[st[id].state]}</b></td></tr>`).join('')}</table></details>`);
        $('tbKupaOn').onchange = e => { kp.on = e.target.checked; renderSelection(); update(true); saveState(); };
        box.querySelectorAll('.tbKupaRes').forEach(el => { el.onchange = () => { const m = (kp.manual ||= {}); if (el.value) m[el.dataset.id] = el.value; else delete m[el.dataset.id]; renderSelection(); update(true); saveState(); }; }); } }
$('tbList').onchange = e => { const id = e.target.dataset.id; if (!id) return; set(e.target.checked ? [...ids, id] : ids.filter(x => x !== id)); };
    $('tbGroups').onclick = e => { const g = e.target.dataset.g; if (g !== undefined) set(groups[+g]); };
  } else if (t.type === 'cupdraw') {
    $('selectTitle').textContent = '2. Magyar Kupa – kör';
    const rounds = (store.league(lg).kupa?.rounds || []).filter(r => (r.ties || []).length), cur = rounds.find(r => r.key === s.cd?.round)?.key || rounds[0]?.key;
    box.innerHTML = rounds.length
      ? `<div class="row2"><label>Kör <select id="cdRound">${rounds.map(r => `<option value="${esc(r.key)}" ${r.key === cur ? 'selected' : ''}>${esc(r.name)} (${r.ties.length} párosítás)</option>`).join('')}</select></label></div>
        <small class="hint">A párosításokat a kézzel vezetett <code>data/magyar_kupa_${lg === 'men' ? 'men' : 'women'}.json</code> adja; a pontos nap, idő és eredmény ide kerül be, ha megvan (addig a kör időszaka látszik). Az első helyen álló csapat a pályaválasztó (az alapszakasz 11 forduló utáni jobb helyezettje).</small>`
      : '<div class="notice">Ehhez a bajnoksághoz még nincs Magyar Kupa sorsolás.</div>';
    if ($('cdRound')) $('cdRound').onchange = e => { (s.cd ||= {}).round = e.target.value; update(true); saveState(); };
  } else if (t.type === 'cupbracket') {
    $('selectTitle').textContent = '2. Magyar Kupa – ágrajz';
    box.innerHTML = (store.league(lg).kupa?.rounds || []).some(r => r.key === 'qf' && (r.ties || []).length)
      ? `<small class="hint">Az ágrajzot a kézzel vezetett <code>data/magyar_kupa_${lg}.json</code> adja: a párosítások sorrendje az ág sorrendje (az 1. és 2., a 3. és 4. párosítás győztese játszik az elődöntőben). Egy csapat csak beírt eredményből lép tovább (negyeddöntő: <code>score</code>; elődöntők: az <code>f4</code> kör két párosítása; döntő: egy <code>final</code> kör), semmit nem találgatunk.</small>`
      : '<div class="notice">Ehhez a bajnoksághoz még nincs Magyar Kupa sorsolás.</div>';
  } else if (t.type === 'cupwin') {
    $('selectTitle').textContent = '2. Magyar Kupa – korábbi győztesek';
    const kw = store.league(lg).kupaw;
    box.innerHTML = kw?.winners?.length ? `<small class="hint">A ${kw.winners.length} sort a kézzel vezetett <code>data/magyar_kupa_winners_${lg}.json</code> adja (legfrissebb elöl). Új döntő után a fájl elejére kell egy sort írni (vagy szólj); a panel és a sorok magassága a sorok számát követi, semmi nem vágódik le.</small>`
      : '<div class="notice">Ehhez a bajnoksághoz még nincs győztes-lista (data/magyar_kupa_winners_*.json).</div>';
  } else if (t.type === 'cupqual') {
    $('selectTitle').textContent = '2. Magyar Kupa kisokos – eredmények';
    const kq = store.league(lg).kupaq, ids2 = (kq?.order || Object.keys(kq?.teams || {})).filter(id => kq?.teams?.[id]);
    if (!ids2.length) box.innerHTML = '<div class="notice">Ehhez a bajnoksághoz nincs Magyar Kupa kisokos (data/kupa_qualification_*.json).</div>';
    else {
      const cq = ((s.cq ||= {}).manual ||= {}), stt = kupaStatus(kq, store.league(lg).fixtures, cq), lab = { in: 'bejutott', out: 'kiesett', pending: 'még nem dőlt el' };
      box.innerHTML = `<small class="hint">A ${esc(kq.roundNo)}. forduló eredményeiből számol (Hunbasket, kb. félóránként frissül): aki a feltételek szerint bejutott, annak a neve <b>zöld</b> lesz és nagy <b>*</b> kerül mellé. Élőben kézzel is megadhatod, ki nyert / kapott ki – az mindig előnyt élvez; „auto” = a Hunbasket eredménye. A feltételek szövege a kézzel vezetett <code>data/kupa_qualification_${lg}.json</code> fájlban van.</small>
        <table class="tbLookTable">${ids2.map(id => `<tr><td>${esc(club(lg, id).short || id)}</td><td><select class="cqRes" data-id="${id}"><option value="">auto</option><option value="W" ${cq[id] === 'W' ? 'selected' : ''}>győzött</option><option value="L" ${cq[id] === 'L' ? 'selected' : ''}>kikapott</option></select></td><td>${stt[id].result ? (stt[id].result === 'W' ? 'győzelem' : 'vereség') + ' – ' : ''}<b>${lab[stt[id].state]}</b></td></tr>`).join('')}</table>`;
      box.querySelectorAll('.cqRes').forEach(el => { el.onchange = () => { if (el.value) cq[el.dataset.id] = el.value; else delete cq[el.dataset.id]; renderSelection(); update(true); saveState(); }; });
    }
  } else if (t.type === 'extra') {
    $('selectTitle').textContent = '2. Képek és keretek';
    box.innerHTML = extraPanelHtml(s);
    wireExtraPanel(s);
  } else if (t.type === 'coach') {
    $('selectTitle').textContent = '2. Edző, nyilatkozat és fotó';
    const C = s.coach ||= {}, oppDefault = coachOpponent(store, lg, s.teamId);
    box.innerHTML = `<div class="row2"><label>Ellenfél (az alcím javaslatához)<select id="coachOpp"><option value="">– nincs –</option>${teamOptions(C.oppId === undefined ? oppDefault : C.oppId)}</select></label></div>
      <div class="stmtbox"><b>Gyűjtött előzetes-nyilatkozatok (BB1.hu)</b> <span id="coachStmts" class="hint">betöltés…</span></div>
      ${C.name ? `<small class="hint">A név a kiválasztott nyilatkozat mondójától jön: <b>${esc(C.name)}</b> <button type="button" id="coachNameReset" class="ghost">Vissza a Hunbasket-névre</button></small>` : ''}
      <label>Nyilatkozat (a gyűjtöttek közül választva vagy kézzel beillesztve; új bekezdés = új sor)
        <textarea id="coachQuote" rows="8" style="width:100%" placeholder="Illeszd be az edző nyilatkozatát…">${esc(C.quote || '')}</textarea></label>
      <div class="row2"><label>A szöveg stílusa<select id="coachLook">${Object.entries(COACH_LOOKS).map(([k, v]) => `<option value="${k}" ${coachLook(C.look) === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <span class="import-row" style="align-items:end"><button type="button" id="coachQuoteClear" class="ghost">Szöveg törlése</button></span></div>
      <label>Az edző fotója (áttetsző PNG kivágás; csak a böngészőben marad)
        <span class="import-row"><input type="file" id="coachPhoto" accept="image/png,image/webp,image/jpeg"> <button id="coachPhotoClear" type="button" class="ghost" ${images['upload/coachPhoto'] ? '' : 'disabled'}>Fotó törlése</button></span></label>
      ${bgHtml('coachPhoto')}
      <small class="hint">A név és a klublogó az adatokból jön (Hunbasket vezetőedző), az alcím javaslat: átírható a Mezők között. A szöveg hosszától függően a betűméret automatikusan csökken, hogy elférjen; a fotó mozgatása / nagyítása az Elrendezés dobozban.</small>`;
    if ($('coachNameReset')) $('coachNameReset').onclick = () => { C.name = null; renderSelection(); update(true); };
    renderCoachStatements(C);
    $('coachOpp').onchange = e => { C.oppId = e.target.value; update(true); };
    let quoteTimer = null;
    $('coachQuote').oninput = e => { C.quote = e.target.value; clearTimeout(quoteTimer); quoteTimer = setTimeout(() => update(false), 200); };
    $('coachQuote').onchange = e => { C.quote = e.target.value; update(true); };
    $('coachLook').onchange = e => { C.look = e.target.value; update(true); };
    $('coachQuoteClear').onclick = () => { C.quote = ''; C.srcTitle = null; C.srcUrl = null; renderSelection(); update(true); };
    $('coachPhoto').onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const img = new Image();
      img.onload = () => { images['upload/coachPhoto'] = img; delete bgState.coachPhoto; renderSelection(); update(true); };
      img.onerror = () => toast('A képet nem sikerült beolvasni.');
      img.src = URL.createObjectURL(f);
    };
    $('coachPhotoClear').onclick = () => { delete images['upload/coachPhoto']; delete bgState.coachPhoto; renderSelection(); update(true); };
    wireBg('coachPhoto');
  } else if (t.type === 'playerspecial') {
    $('selectTitle').textContent = '2. Csapat és játékos';
    const opts = playerOptions(store, lg, s.teamId);
    const cur = pickPlayer(store, lg, s.teamId, s.ps?.player);
    box.innerHTML = `<div class="row2"><label>Játékos<select id="psPlayer">${opts.map(o => `<option value="${esc(o.key)}" ${o === cur ? 'selected' : ''}>${esc(o.name)}</option>`).join('') || '<option>nincs játékosstatisztika</option>'}</select></label></div>
      <label>Fotó (áttetsző PNG kivágás; csak a böngészőben marad)
        <span class="import-row"><input type="file" id="psPhoto" accept="image/png,image/webp,image/jpeg"> <button id="psPhotoClear" class="ghost" ${images['upload/photo'] ? '' : 'disabled'}>Fotó törlése</button></span></label>
      ${bgHtml('photo')}
      ${psConfigHtml(s)}
      <small class="hint">A név és az idei átlagok (az utolsó oszlop) az adatokból jönnek; a sztori, a többi oszlop és a fotó a tiéd. A fotó mozgatása/nagyítása: Elrendezés doboz.</small>`;
    $('psPlayer').onchange = e => { (s.ps ||= {}).player = e.target.value; resetMatchOverrides(); update(true); };
    $('psPhoto').onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f), img = new Image();
      img.onload = () => { images['upload/photo'] = img; delete bgState.photo; state.photoName = f.name; renderSelection(); update(true); };
      img.onerror = () => toast('A képet nem sikerült beolvasni.');
      img.src = url;
    };
    $('psPhotoClear').onclick = () => { delete images['upload/photo']; delete bgState.photo; renderSelection(); update(true); };
    wireBg('photo');
    wirePsConfig(s);
  } else if (t.type === 'referees') {
    $('selectTitle').textContent = '2. Mérkőzés';
    const showOpen = !!s.showOpen;
    const hasRefs = m => !!store.matchStaff(lg, m)?.referees?.length;
    const last = store.upcoming(lg).filter(hasRefs).at(-1);
    const info = last ? `A játékvezetők ${fmtDate(last.date)}-ig vannak kiírva (${store.upcoming(lg).filter(hasRefs).length} következő meccsnél). A többi meccsé a Hunbaskeren még nem jelent meg; félóránként frissül.` : 'Egyik következő meccshez sincs még kiírva játékvezető a Hunbaskeren.';
    box.innerHTML = `<div class="hint">${esc(info)}</div>
      <label style="flex-direction:row;display:flex;gap:6px;align-items:center"><input type="checkbox" id="showOpen" ${showOpen ? 'checked' : ''}> Kiírás nélküli meccsek is (kézi beírással)</label>`;
    $('showOpen').onchange = e => { s.showOpen = e.target.checked; renderSelection(); update(true); };
  } else {
    $('selectTitle').textContent = '2. Beállítások';
    box.innerHTML = `${extra.players || ''}${extra.games || ''}`;
    const bar = $('sizeBar'), isRoster = t.type === 'roster' || t.type === 'rostergrid';
    bar.hidden = !isRoster;
    bar.innerHTML = !isRoster ? '' : `<b>Méretek – az összes játékosra egyszerre:</b> <label>Mezszámok (%) <input type="number" id="numScale" min="50" max="250" step="5" value="${s.numScale || 100}"></label>${t.type === 'rostergrid' ? `<label>Zászlók (%) <input type="number" id="flagScale" min="50" max="250" step="5" value="${s.flagScale || 100}"></label>` : ''}${t.type === 'rostergrid' ? rowOffHtml(s, rosterDims(rosterPlayers(store, lg, s.teamId).length || t.rosterN).rows) : ''}`;
    if ($('rowOffReset')) $('rowOffReset').onclick = () => { s.rowOff = []; renderSelection(); update(true); };
    document.querySelectorAll('.rowOff').forEach(el => el.onchange = () => { const o = [...(s.rowOff || [])]; const i = +el.dataset.r; o[i] = [...(o[i] || [0, 0])]; o[i][+el.dataset.a] = Math.max(-300, Math.min(300, +el.value || 0)); s.rowOff = o; update(true); });
    if ($('numScale')) $('numScale').onchange = e => { s.numScale = Math.max(50, Math.min(250, +e.target.value || 100)); update(true); };
    if ($('flagScale')) $('flagScale').onchange = e => { s.flagScale = Math.max(50, Math.min(250, +e.target.value || 100)); update(true); };
    if (extra.games) {
      const group = t.type === 'schedule' ? 'schedule' : 'results';
      $('gameFilter').onchange = e => { s.gameFilter = e.target.value; update(true); };
      $('addGame').ontoggle = e => { s.addOpen = e.target.open; };
      box.querySelectorAll('.delcup').forEach(b => b.onclick = ev => {
        ev.preventDefault(); ev.stopPropagation();
        if (!confirm('Törlöd ezt a meccset?')) return;
        store.removeCup(state.league, b.dataset.del); persistExcel(); renderImportState(); renderFreshness(); update(true);
      });
      $('agSave').onclick = () => {
        const lg = state.league, id = s.teamId, me = club(lg, id);
        const date = $('agDate').value, time = $('agTime').value, oppText = $('agOpp').value.trim();
        const msg = t => { $('agMsg').textContent = t; };
        if (!date) return msg('Add meg a dátumot.');
        if (!oppText) return msg('Add meg az ellenfelet.');
        const oppId = clubIdStrict(lg, oppText);
        if (oppId === id) return msg('Az ellenfél nem lehet ugyanaz a csapat.');
        const opp = oppId ? club(lg, oppId).official : oppText;
        const home = $('agSide').value === 'home';
        let score = null;
        if ($('agScore').value.trim()) {
          const m = $('agScore').value.match(/(\d{1,3})\s*[-–:]\s*(\d{1,3})/);
          if (!m) return msg('Az eredmény így kell: 66-71 (hazai–vendég).');
          score = { home: +m[1], away: +m[2] };
        }
        const competition = $('agComp').value;
        store.addCup(lg, {
          home: home ? me.official : opp, away: home ? opp : me.official,
          homeId: home ? id : oppId, awayId: home ? oppId : id,
          date, time: time || null, status: score ? 'finished' : 'scheduled', score, competition, compKey: compKey(lg, competition),
        });
        persistExcel(); s.addOpen = true;
        renderImportState(); renderFreshness(); update(true);
        toast(`Meccs hozzáadva: ${fmtDate(date)} ${home ? me.short + ' – ' + opp : opp + ' – ' + me.short}`);
      };
      $('gamesAuto').onclick = () => { (s.games ||= {})[group] = null; (s.customRows ||= {})[group] = null; update(true); };
      const keysNow = () => [...box.querySelectorAll('#rowEdit li[data-key]')].map(li => li.dataset.key);
      const apply = keys => { (s.games ||= {})[group] = keys; update(true); };
      const dateOf = key => (lastCandidates.find(m => gameKey(m) === key) || {}).date || null;
      // insert a game at its place by date among the rows (rows without a date, e.g. typed ones, keep their position)
      const insertByDate = (keys, key) => {
        const d = dateOf(key), out = [...keys];
        const at = d ? out.findIndex(k => dateOf(k) && dateOf(k) > d) : -1;
        out.splice(at < 0 ? out.length : at, 0, key);
        return out;
      };
      box.querySelectorAll('#rowEdit li[data-key]').forEach(li => {
        const k = li.dataset.key;
        li.querySelector('.rowdel').onclick = () => apply(keysNow().filter(x => x !== k));
        const move = d => { const a = keysNow(), i = a.indexOf(k); [a[i], a[i + d]] = [a[i + d], a[i]]; apply(a); };
        li.querySelector('.rowup').onclick = () => move(-1);
        li.querySelector('.rowdown').onclick = () => move(1);
      });
      $('rowAdd').onclick = () => { const k = $('rowAddSel').value; if (k) apply(insertByDate(keysNow(), k)); };
      $('rowAddSel').onchange = () => { if ($('rowAddSel').value && keysNow().length < t.rows) $('rowAdd').click(); };
      $('customRowBox').ontoggle = e => { s.customOpen = e.target.open; };
      $('crAdd').onclick = () => {
        const dateText = $('crDate').value.trim(), matchText = $('crMatch').value.trim(), scoreText = group === 'results' ? $('crScore').value.trim() : '';
        if (!matchText) return toast('Írd be a párosítást.');
        const id = `custom:${Date.now().toString(36)}`;
        ((s.customRows ||= {})[group] ||= []).push({ key: id, dateText, matchText, scoreText });
        apply([...keysNow(), id]);
      };
      box.querySelectorAll('.gamelist input').forEach(cb => cb.onchange = () => {
        const keys = keysNow();
        if (cb.checked) {
          if (keys.length >= t.rows) { cb.checked = false; toast(`Legfeljebb ${t.rows} mérkőzés fér el a sablonon.`); return; }
          apply(insertByDate(keys, cb.value));
        } else apply(keys.filter(x => x !== cb.value));
      });
    }
    if (extra.players) {
      box.querySelectorAll('.players input.pnum').forEach(inp => inp.onchange = () => { // own jersey number: kept per team, the rows are re-sorted by number
        const m = ((s.numOv ||= {})[s.teamId] ||= {}), v = inp.value.trim().replace(/^#/, '');
        if (v === '') delete m[inp.dataset.key]; else m[inp.dataset.key] = v;
        update(true);
      });
      box.querySelectorAll('.players button.pcap').forEach(b => b.onclick = e => { // captain mark: a toggle per player, kept per team next to the own numbers
        e.preventDefault();
        const m = ((s.numOv ||= {})[s.teamId] ||= {}), k = `cap|${b.dataset.key}`, on = b.getAttribute('aria-pressed') !== 'true';
        if (on) m[k] = '1'; else delete m[k];
        b.setAttribute('aria-pressed', String(on));
        update(true);
      });
      box.querySelectorAll('.rpUp').forEach(inp => inp.onchange = e => { const f = e.target.files[0]; if (!f) return; const img = new Image(), key = 'upload/rp:' + inp.dataset.key; img.onload = () => { images[key] = img; renderSelection(); update(true); }; img.onerror = () => toast('A képet nem sikerült beolvasni.'); img.src = URL.createObjectURL(f); });
      box.querySelectorAll('.rpClear').forEach(btn => btn.onclick = () => { delete images['upload/rp:' + btn.dataset.key]; renderSelection(); update(true); });
      box.querySelectorAll('.players input[type=checkbox]').forEach(cb => cb.onchange = () => {
        if (t.type === 'roster' || t.type === 'rostergrid') { // keret: switch a player off / on (kept per team)
          const all = [...box.querySelectorAll('.players input[type=checkbox]')];
          if (!all.some(x => x.checked)) { cb.checked = true; toast('Legalább egy játékosnak maradnia kell a grafikán.'); return; }
          (s.hideR ||= {})[s.teamId] = all.filter(x => !x.checked).map(x => x.value); update(true); return;
        }
        const keys = [...box.querySelectorAll('.players input[type=checkbox]:checked')].map(x => x.value);
        if (keys.length > TEAMSTATS_MAX) { cb.checked = false; toast(`Legfeljebb ${TEAMSTATS_MAX} játékos fér el a táblán.`); return; }
        s.players = keys; (s.hideT ||= {})[s.teamId] = [...box.querySelectorAll('.players input[type=checkbox]')].filter(x => !x.checked).map(x => x.value); update(false); // remembered per team: the unticked players stay out when you come back
      });
    }
  }
}

/** A new team starts from a clean slate: the data-bound choices of the previous team (typed rows, hidden rows, sizes) never carry over. */
function resetTemplateOverrides() {
  const o = overrides();
  for (const k of Object.keys(o)) delete o[k];
}

function resetMatchOverrides() {
  // data-bound overrides belong to one matchup/team; keep only visibility choices
  const o = overrides();
  for (const k of Object.keys(o)) { const { visible } = o[k]; if (visible === undefined) delete o[k]; else o[k] = { visible }; }
}

// ───────────────────────── values ─────────────────────────
const measureFn = (el, text) => measure(measureCanvas, el, text);

function autoValues() {
  const t = tpl(), lg = state.league, s = sel();
  const info = { notices: [] };
  if (t.elements.some(e => e.id === 'panel' && e.type === 'framed')) info.notices.push({ text: 'A panel mérete szabadon állítható: Elrendezés fül → „Szerkesztés” bekapcsolva → kattints a panel szélére, és húzd a sarkait – alapból szabadon; Shift lenyomva tartva arányosan.' });
  let v = {};
  if (t.type === 'comparison' || t.type === 'playercompare' || t.type === 'intro' || t.type === 'nextmatch' || t.type === 'formpair' || t.type === 'nextfive' || t.type === 'h2h') {
    const m = currentMatch();
    if (!m) { info.notices.push({ bad: true, text: 'Nincs kiválasztható mérkőzés ebben a bajnokságban.' }); return { v, info }; }
    if (t.type === 'formpair') v = bindForm(store, lg, [m.homeId, m.awayId]);
    else if (t.type === 'nextfive') { v = bindNextFive(store, lg, [m.homeId, m.awayId], m); if ([m.homeId, m.awayId].some(id => store.nextGames(lg, id, 5, m).length < 5)) info.notices.push({ text: 'Valamelyik csapatnak 5-nél kevesebb következő meccse van az adatokban: az üres oszlopok nem jelennek meg. Ahol még nincs időpont, az mező üres (a mező kézzel kitölthető).' }); }
    else if (t.type === 'h2h') { v = bindH2H(store, lg, m.homeId, m.awayId); if (!store.h2hGames(lg, m.homeId, m.awayId).length) info.notices.push({ text: 'Ennek a két csapatnak nincs korábbi egymás elleni meccse az adatokban (Hunbasket 2020/21-től).' }); }
    else if (t.type === 'nextmatch') v = bindNextMatch(store, lg, m);
    else if (t.type === 'comparison') v = bindComparison(store, lg, m.homeId, m.awayId, s.srcColor);
    else if (t.type === 'playercompare') { const T = pcTeams(m); v = bindPlayerCompare(store, lg, T.homeId, T.awayId, { ...(s.pc || {}), photoIds, srcColor: s.srcColor, uploads: { home: !!images['upload/pcHome'], away: !!images['upload/pcAway'] } }); }
    else v = bindIntro(store, lg, m, lsGet(LS.venues, {}));
    if (m.custom && t.type === 'intro') info.notices.push({ text: 'Egyéni párosítás: a forduló és az időpont nem az adatokból jön – írd be kézzel.' });
  } else if (t.type === 'medalhistory') {
    v = bindMedalHistory(store, lg).values;
    if (!store.youthHistory) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz még nincs előzmény-adat (data/youth_history_*.json): a workflow „Youth final history" futtatása után jelenik meg.' });
    else info.notices.push({ text: 'Az éremtáblázat a korábbi szezonok döntőiből jön (MKOSZ). A 2019/20-as szezon Covid miatt nem volt döntő; ahol a döntő nem olvasható, a sor ezt írja ki, nem találunk ki eredményt.' });
  } else if (t.type === 'allstar' || t.type === 'mvp') {
    const ss = allStarSeasons(store.youthAllstar), key = ss.some(x => x.key === s.allstarSeason) ? s.allstarSeason : ss[0]?.key, r = (t.type === 'allstar' ? bindAllStar : bindMvp)(store, lg, key);
    v = r.values;
    if (!ss.length) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz még nincs All Star / MVP adat (data/youth_allstar_*.json): a „Youth final history" workflow után jelenik meg.' });
    else {
      const miss = store.youthAllstar.seasons[key]?.missing || [];
      info.notices.push({ text: 'A pont a meccsenkénti VAL súlyozott összege (elődöntő és bronzmeccs ×1,25, döntő ×1,5); az 1–3. helyezett csapatnak legalább egy játékosa kerül az ötösbe. Az MVP a döntő legjobb VAL-ja (bármelyik csapatból); a döntő előtt nincs.' });
      if (miss.length) info.notices.push({ bad: true, text: `Ennek a szezonnak ${miss.length} lejátszott meccséhez nincs box score a netcasting-on (${miss.join(', ')}): az állás hiányos, ne mutasd véglegesként.` });
      if (t.type === 'mvp' && !r.sum.mvp) info.notices.push({ text: 'Még nincs MVP: a döntő meccse nem kezdődött el (vagy nincs róla adat).' });
    }
  } else if (t.type === 'teamhistory') {
    v = bindTeamHistory(store, lg, s.teamId).values;
    if (!store.youthHistory) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz még nincs előzmény-adat (data/youth_history_*.json).' });
  } else if (t.type === 'seasonresults') {
    v = bindSeasonResults(store, lg, s.teamId).values;
    if (!store.clubs(lg).some(c => c.finalist)) info.notices.push({ text: 'Még egy csapat sem biztos döntős: a „döntő mezőnye ellen" mérleg addig nem számolható.' });
  } else if (t.type === 'form') {
    v = bindForm(store, lg, [s.teamId]);
    if (store.playedGames(lg, s.teamId).length < 5) info.notices.push({ text: 'Ennek a csapatnak 5-nél kevesebb lejátszott meccse van: az üres oszlopok nem jelennek meg.' });
  } else if (t.type === 'roster' || t.type === 'rostergrid') {
    const hideR = s.hideR?.[s.teamId] || [], r = bindRoster(store, lg, s.teamId, t, photoIds, s.numOv?.[s.teamId], hideR, new Set(Object.keys(images).filter(k => k.startsWith('upload/rp:')).map(k => k.slice(10))));
    v = r.values;
    info.rowKeys = r.players.map(x => x.key); info.rosterAll = r.all; info.rosterNoPhoto = r.noPhoto || []; info.rosterHide = hideR;
    if (hideR.length && r.all.length > r.players.length) info.notices.push({ text: `${r.all.length - r.players.length} játékos nincs kipipálva a listában, ezért nem szerepel a grafikán.` });
    if (r.missing) info.notices.push({ bad: true, text: 'Ehhez a csapathoz nincs Hunbasket keret-adat (data/team_pages_*.json). Töltsd ki kézzel.' });
    else {
      info.notices.push({ text: 'A keret a Hunbasket csapatoldaláról jön (mezszám szerint rendezve). A kapitány-jelölés (©) az adatokban nincs: kézzel írd a név mögé, ha kell. A nevek hosszú, több keresztnevesek lerövidülnek (3 szó).' });
      if (t.type === 'rostergrid') info.notices.push({ text: 'A fotók a Hunbasketről valók (az MKOSZ engedélyével, letöltve a repóba). Ahol nincs fotó, helyőrző jelenik meg.' });
    }
  } else if (t.type === 'livebox') {
    const g = live.game;
    if (!g) info.notices.push({ bad: true, text: 'Még nincs meccs betöltve: válaszd az Eddigi meccs sorban a párosítás meccsét (a központi gépen át nyitott stúdióban), vagy add meg a kódot.' });
    else { v = bindLiveBox(store, lg, g, { ...(s.live || {}), fetchedAt: live.fetchedAt }); info.notices.push({ text: `Statisztika – ${g.teams.home.short} ${g.score.home}–${g.score.away} ${g.teams.away.short}, ${g.finished ? 'végeredmény' : 'élő állás'} (frissítve: ${live.fetchedAt}).` }); }
  } else if (t.type === 'liveleaders') {
    const g = live.game;
    if (!g) info.notices.push({ bad: true, text: 'Még nincs élő meccs betöltve: add meg a netcasting linket / kódot a Meccs mezőben, vagy illeszd be a hírcsatorna szövegét.' });
    else {
      const gl = /^w/.test(g.id || '') ? 'women' : 'men';
      if (g.id && gl !== lg) info.notices.push({ bad: true, text: `Ez a meccs a ${gl === 'women' ? 'női' : 'férfi'} bajnokságé (${g.id}): válts át a ${gl === 'women' ? 'Női' : 'Férfi'} NB I/A fülre, különben a klubok / logók nem egyeznek.` });
      v = bindLiveLeaders(store, lg, g, { ...(s.live || {}), fetchedAt: live.fetchedAt }, photoIds);
      info.notices.push({ text: `Élő adat – ${g.teams.home.short} ${g.score.home}–${g.score.away} ${g.teams.away.short}, frissítve: ${live.fetchedAt}. Csapatonként a három legjobb VAL-értékű játékos; a hat játékos közül a legjobb érték zöld, a legrosszabb piros.` });
      if (Object.entries(v).some(([k, x]) => /\.photo$/.test(k) && x && x.src === 'photo/none')) info.notices.push({ text: 'Egyes játékosokhoz nincs letöltött hivatalos fotó: a grafika náluk a Hunbasket szürke helyőrzője jelenik meg.' });
    }
  } else if (t.type === 'liveteam') {
    const g = live.game;
    if (!g) info.notices.push({ bad: true, text: 'Még nincs élő meccs betöltve: add meg a netcasting linket / kódot a Meccs mezőben, vagy illeszd be a hírcsatorna szövegét.' });
    else {
      const gl = /^w/.test(g.id || '') ? 'women' : 'men';
      if (g.id && gl !== lg) info.notices.push({ bad: true, text: `Ez a meccs a ${gl === 'women' ? 'női' : 'férfi'} bajnokságé (${g.id}): válts át a ${gl === 'women' ? 'Női' : 'Férfi'} NB I/A fülre, különben a klubok / logók nem egyeznek.` });
      v = bindLiveTeam(store, lg, g, { ...(s.live || {}), fetchedAt: live.fetchedAt });
      info.notices.push({ text: `Élő adat – ${g.teams.home.short} ${g.score.home}–${g.score.away} ${g.teams.away.short}, frissítve: ${live.fetchedAt}. A piros doboz a jobb értéket jelöli (egyenlőnél nincs jelölés).` });
    }
  } else if (t.type === 'livestat') {
    const g = live.game;
    if (!g) info.notices.push({ bad: true, text: 'Még nincs élő meccs betöltve: add meg a netcasting linket / kódot a Meccs mezőben, vagy illeszd be a hírcsatorna szövegét.' });
    else {
      const gl = /^w/.test(g.id || '') ? 'women' : 'men';
      if (g.id && gl !== lg) info.notices.push({ bad: true, text: `Ez a meccs a ${gl === 'women' ? 'női' : 'férfi'} bajnokságé (${g.id}): válts át a ${gl === 'women' ? 'Női' : 'Férfi'} NB I/A fülre, különben a klub / fotó nem egyezik.` });
      v = bindLiveStat(store, lg, g, { ...(s.live || {}), fetchedAt: live.fetchedAt }, photoIds);
      info.notices.push({ text: `Élő adat – ${g.teams.home.short} ${g.score.home}–${g.score.away} ${g.teams.away.short}, frissítve: ${live.fetchedAt}. A hírcsatorna kb. 5 másodpercenként frissül; a „Betöltés” gomb vagy az automatikus frissítés hozza az újat.` });
      if (v.photo && v.photo.src === 'photo/none') info.notices.push({ text: 'Ehhez a játékoshoz nincs letöltött hivatalos fotó: a Hunbasket szürke helyőrzője jelenik meg.' });
    }
  } else if (t.type === 'cupdraw') {
    const r = bindCupDraw(store, lg, s.cd?.round); v = r.values;
    if (!r.round) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz még nincs Magyar Kupa sorsolás (data/magyar_kupa_*.json).' });
    else if (r.ties.some(g => !g.date)) info.notices.push({ text: 'A pontos nap és idő még nincs megadva: a kör időszaka látszik, semmit nem találgatunk. Ha megvan, a kézzel vezetett fájlba kell beírni (vagy szólj).' });
  } else if (t.type === 'cupbracket') {
    const r = bindCupBracket(store, lg); v = r.values;
    if (!r.n) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz még nincs Magyar Kupa sorsolás (data/magyar_kupa_*.json).' });
  } else if (t.type === 'cupwin') {
    const r = bindCupWinners(store, lg); v = r.values;
    if (!r.n) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz nincs győztes-lista (data/magyar_kupa_winners_*.json).' });
  } else if (t.type === 'cupqual') {
    v = bindCupQual(store, lg, { manual: s.cq?.manual || {} });
    if (!store.league(lg).kupaq?.order?.length) info.notices.push({ bad: true, text: 'Ehhez a bajnoksághoz nincs Magyar Kupa kisokos (data/kupa_qualification_*.json).' });
  } else if (t.type === 'tiebreak') {
    const ids = tbIds(s); v = bindTiebreak(store, lg, ids, s.tb?.kupa?.on ? s.tb.kupa : null); applyTiebreakDims(v, tpl().elements, s.tb?.dims, ids.length, lg); applyTbLook(v, s.tb?.look || {});
    const mt = miniTable(store.league(lg).fixtures, ids, id => store.standing(lg, id));
    if (ids.length < 2) info.notices.push({ text: 'Válassz legalább két csapatot a mini tabellához.' });
    for (const r of mt.rows) if (r.missing) info.notices.push({ bad: true, text: `${club(lg, r.id).short}: nincs tabella-adat, a győzelem / összesített különbség hiányzik.` });
    const left = store.league(lg).fixtures.filter(g => !g.score && g.homeId && g.awayId && ids.includes(g.homeId) && ids.includes(g.awayId)).length;
    if (left) info.notices.push({ text: `A kiválasztott csapatok között még ${left} meccs hátravan: a mini tabella nem végleges.` });
    if (mt.rows.some(r => r.crit)) info.notices.push({ text: 'Az azonos győzelemszámú csapatokat a szabály rendezi (a mini tabellabeli győzelmek, azonos győzelemnél a mini tabella pontkülönbsége, majd a mini tabellában dobott pontok; teljesen azonos mutatóknál az összesített pontkülönbség). Ha a mini tabella nem teljes (hátralévő egymás elleni meccsek), a sorrend még változhat.' });
  } else if (t.type === 'extra') {
    v = {};
    for (const [id, k] of [['frameA', 'A'], ['frameB', 'B']]) {
      const c = s.extra?.[k] || {}, has = !!images['upload/extra' + k];
      v[id] = { src: has ? 'upload/extra' + k : '', source: has ? (c.name || 'Feltöltött kép') : 'Nincs kép feltöltve (üres keret)', fit: c.fit, zoom: (c.zoom || 100) / 100, px: c.px || 0, py: c.py || 0, pad: c.pad, fill: c.fill };
    }
  } else if (t.type === 'coach') {
    v = bindCoach(store, lg, s.teamId, s.coach || {}, !!images['upload/coachPhoto'] && (!pkgCtx || pkgCtx.photoTeam === s.teamId));
    if (!store.teamPage(lg, s.teamId)) info.notices.push({ bad: true, text: 'Ehhez a csapathoz nincs Hunbasket csapatoldal-adat (vezetőedző): a nevet kézzel írd be.' });
    if (!s.coach?.quote?.trim()) info.notices.push({ text: 'Még nincs nyilatkozat: illeszd be a szöveget a „Nyilatkozat” mezőbe (a Hunbasket-előzetesből vagy a BB1-cikkből).' });
    if (!images['upload/coachPhoto']) info.notices.push({ text: 'Nincs fotó feltöltve: tölts fel egy áttetsző PNG kivágást az edzőről (a háttéreltávolító segít).' });
  } else if (t.type === 'playerspecial') {
    v = bindPlayerSpecial(store, lg, s.teamId, s.ps?.player, t);
    v.photo = { src: images['upload/photo'] ? 'upload/photo' : '', source: images['upload/photo'] ? 'Feltöltött fotó' : 'Nincs fotó feltöltve' };
    if (!images['upload/photo']) info.notices.push({ text: 'Nincs fotó feltöltve – a grafika fotó nélkül jelenik meg. Tölts fel egy áttetsző PNG kivágást a Fotó mezővel.' });
    info.notices.push({ text: 'Az alcím és az első oszlop(ok) (pl. karrier, utolsó meccsek) kézzel töltendők: az adatbázisban csak az idei átlag van meg. Az üres mezők nem jelennek meg a képen.' });
  } else if (t.type === 'teamstats') {
    const r = bindTeamstats(store, lg, s.teamId, t, measureFn, s.players, s.numOv?.[s.teamId], s.hideT?.[s.teamId]);
    v = r.values;
    info.players = r.players; info.shown = r.shown; info.rowKeys = r.shown.map(x => x.key);
    if (r.hidden > 0) info.notices.push({ text: `${r.players.length} játékos van az adatokban, a táblán legfeljebb ${TEAMSTATS_MAX} sor fér el. ${r.hidden} játékos nem látszik (alapból a legkevesebb percet játszók) – a listában módosíthatod.` });
  } else if (t.type === 'results' || t.type === 'schedule' || t.type === 'resultrows') {
    const grp = t.type === 'schedule' ? 'schedule' : 'results';
    const r = bindRowList(store, lg, s.teamId, t, s.games?.[grp] || null, s.customRows?.[grp] || []);
    v = r.values;
    info.games = r.games; info.candidates = r.candidates;
    if (r.missingResults.length) info.notices.push({ bad: true, text: `Az adatokból hiányzik ${r.missingResults.length} lejátszott mérkőzés eredménye (${r.missingResults.join(', ')}). Ellenőrizd a menetrend frissességét, és szükség esetén írd be kézzel.` });
    if (t.type === 'schedule' && !s.games?.schedule && r.candidates.length - 1 >= 5) info.notices.push({ text: `Alapból a soron következő meccs utáni ${Math.min(t.rows, r.candidates.length - 1)} meccs jelenik meg (a következő meccs a grafika „tárgya”). A következő meccs a listában kipipálható.` });
    if (r.games.length < t.rows) info.notices.push({ bad: t.type === 'schedule' && r.games.length < 5, text: `Csak ${r.games.length} mérkőzés jelenik meg (${r.candidates.length} van a listában: NB I/A + feltöltött kupameccsek)${t.type === 'schedule' && r.games.length < 5 ? ' – a menetrendnek legalább 5 sor kellene' : ''}. A további sorok üresek, kézzel kitölthetők.` });
    if (!store.cupFixtures(lg, s.teamId).length) info.notices.push({ text: 'Az adatbázis csak NB I/A mérkőzéseket tartalmaz. Kupa- és európai meccseket tölts fel a „Kupameccsek” lapról (Adatok feltöltése), vagy írd be kézzel; a sorozat logója soronként választható.' });
  } else if (t.type === 'referees') {
    const m = currentMatch();
    v = bindReferees(store, lg, m);
    const staff = m && !m.custom ? store.matchStaff(lg, m) : null;
    if (!staff?.referees?.length) info.notices.push({ bad: true, text: 'Ehhez a meccshez még nincsenek kiírva a játékvezetők (és az MKOSZ ellenőr) a Hunbasket menetrendjén – a mezők kézzel kitölthetők.' });
    if (t.fontNote) info.notices.push({ text: t.fontNote });
  }
  const f = store.freshness(lg);
  const stale = Object.entries(f).filter(([, x]) => x.stale).map(([k]) => ({ fixtures: 'menetrend', standings: 'tabella', teamStats: 'csapatstatisztika', players: 'játékosstatisztika' }[k]));
  if (stale.length && t.type !== 'referees' && !isLiveType(t.type)) info.notices.push({ text: `Régi adat (48 óránál régebbi): ${stale.join(', ')}. Adás előtt ellenőrizd az értékeket.` });
  if (YOUTH && t.elements.some(e => e.id === 'strip')) { // youth partner strip (owner 2026-12-27): the competition's own badge · Play By Play, no Hunbasket / Tippmix; off until ticked, like the NB I/A strip
    const el = t.elements.find(e => e.id === 'strip'), b = v.strip?.geom?.box || el.box, k = 100 / b[3], h = 100;
    v.strip = { ...(v.strip || {}), src: `ystrip/${YC.comp.code}`, source: 'A bajnokság saját jelvénye · Play By Play (logos/ PDF-ekből: scripts/youth_badges.py)', geom: { box: [b[0], b[1] - b[3] / 2 + h / 2, Math.min(b[2] * k, 1100), h] } };
  }
  if (YOUTH && youthBorder() && t.elements.some(e => e.id === 'panel' && e.type === 'framed')) v.panel = { ...(v.panel || {}), stroke: youthBorder() };
  if (isCup() && t.elements.some(e => e.id === 'panel' && e.type === 'framed')) v.panel = { ...(v.panel || {}), stroke: cupBorder() }; // the cup tab: every panel border in the cup's colour
  return { v, info };
}

function mergedValues(auto) {
  const o = overrides(), out = {};
  for (const el of tpl().elements) {
    const a = auto[el.id] || (el.defaultText ? { text: el.defaultText } : {});
    const x = { ...a };
    const ov = o[el.id] || {};
    if (ov.text !== undefined) {
      if (el.runs && a.runs && (tpl().type === 'playerspecial' || tpl().type === 'playercompare')) x.runs = [{ text: ov.text }]; // the typed text replaces the whole line (key players: owner 2026-11-28)
      else if (el.runs && a.runs) x.runs = [...a.runs.slice(0, -1), { ...a.runs[a.runs.length - 1], text: ov.text }];
      x.text = ov.text; x.missing = false; x.overridden = true;
    }
    if (ov.color) { x.color = ov.color; x.overridden = true; }
    if (ov.outlineColor && el.type === 'text') { const base = a.outline || el.outline; x.outline = { size: 3, dx: 0, dy: 0, ...base, color: ov.outlineColor }; x.overridden = true; } // owner 2026-12-10: own colour of the black edge / shadow around a text
    if (ov.src !== undefined) { x.src = ov.src; x.overridden = true; }
    if (ov.visible !== undefined) x.visible = ov.visible;
    const lay = LAY.effective(bench(), o, el.id);
    if (lay.size > 0) x.size = lay.size;
    // Owner rule (2026-12-10, EVERYWHERE): lines are measured against each other and share ONE middle line, whatever their text sizes. A size set by hand (field, layout editor, Minitabella kind) therefore moves the baseline by 0.3715 × the size difference, so the middle of the text stays where the design put it (digits are 0.743 em high).
    const handSize = lay.size > 0 ? lay.size : a.handSize > 0 ? a.handSize : 0;
    if (handSize > 0 && el.type === 'text' && !el.wrap && !el.paragraph) { const from = a.handSize > 0 ? el.size : (a.size ?? el.size); if (from > 0 && handSize !== from) x.dy = (x.dy || 0) + 0.3715 * (handSize - from); }
    if (lay.dx) x.dx = lay.dx;
    if (lay.dy) x.dy = lay.dy;
    if (lay.scale > 0 && lay.scale !== 1) x.scale = lay.scale;
    if (lay.w > 0) x.w = lay.w;
    if (lay.h > 0) x.h = lay.h;
    if (el.runs && !x.runs && x.text !== undefined) x.runs = [{ text: x.text }];
    out[el.id] = x;
  }
  out[LAY.GLOBAL] = LAY.effective(bench(), o, LAY.GLOBAL);
  out[LAY.CONTENT] = { ...LAY.effective(bench(), o, LAY.CONTENT), photo: state.contentPhoto !== false };
  return out;
}

// ───────────────────────── fields ─────────────────────────
function renderFields(values, auto) {
  const t = tpl(), o = overrides();
  const only = $('onlyMissing').checked;
  let html = '', group = null;
  for (const el of t.elements) {
    const v = values[el.id], a = auto[el.id] || {};
    const ov = o[el.id] || {};
    const isOv = ov.text !== undefined || ov.color || ov.outlineColor || ov.src !== undefined || ov.visible !== undefined || LAY.KEYS.some(k => ov[k] !== undefined);
    const missing = v.missing && !isOv;
    if (only && !missing && !isOv) continue;
    if (el.group !== group) { group = el.group; html += `<div class="group-title">${esc(group)}</div>`; }
    const visible = v.visible ?? el.visible ?? true;
    const autoTxt = el.type === 'image' ? (a.src ? (a.src.startsWith('comp/') ? COMPETITIONS[a.src] : club(state.league, a.src.split('/')[1])?.official || a.src) : 'nincs') : (el.runs && a.runs && t.type !== 'playercompare' ? a.runs.at(-1).text : a.text ?? '');
    html += `<div class="field ${missing ? 'missing' : ''} ${isOv ? 'overridden' : ''}" data-id="${esc(el.id)}">
      <input type="checkbox" class="vis" title="Látható" ${visible ? 'checked' : ''}>
      <div class="lbl"><span>${esc(el.label || el.id)}</span><em title="${esc(a.source || '')}">${esc(a.source || '')}</em></div>`;
    if ((el.type === 'image' && el.fixedSrc) || el.type === 'framed') {
      html += '';
    } else if (el.type === 'image') {
      const opts = [['', 'Nincs'], ...store.clubs(state.league).map(c => [`${state.league}/${c.id}`, c.official]), ...Object.entries(COMPETITIONS).filter(([k]) => k)];
      const cur = v.src ?? '';
      html += `<div class="inputs"><select class="src">${opts.map(([k, l]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        ${isOv ? '<button class="reset" title="Vissza az automatikusra">↺</button>' : ''}</div>`;
    } else if (!el.fixed || true) {
      const multi = !!el.wrap;
      const val = ov.text !== undefined ? ov.text : '';
      const ph = esc(autoTxt === MISSING ? 'HIÁNYZÓ ADAT – írd be' : autoTxt).replace(/\n/g, ' ⏎ ');
      html += `<div class="inputs">${multi
        ? `<textarea class="txt" rows="2" placeholder="${ph}">${esc(val)}</textarea>`
        : `<input class="txt" value="${esc(val)}" placeholder="${ph}">`}
        <select class="color" title="Szín">${COLORS.map(([c, n]) => `<option value="${c}" ${c === (ov.color || '') ? 'selected' : ''} style="${c ? `background:${c};color:${c === '#000000' || c === '#383838' ? '#fff' : '#000'}` : ''}">${c ? '■ ' + n : 'Auto'}</option>`).join('')}</select>
        <input class="hex" size="7" maxlength="7" placeholder="#színkód" title="Betűszín megadása színkóddal (pl. #ffcc00)" value="${esc(ov.color && !COLORS.some(([c]) => c === ov.color) ? ov.color : '')}">
        ${el.outline ? `<input class="ohex" size="7" maxlength="7" placeholder="#körvonal" title="A betű körvonalának / árnyékának színe (színkóddal, pl. #000000)" value="${esc(ov.outlineColor || '')}">` : ''}
        ${isOv ? '<button class="reset" title="Vissza az automatikusra">↺</button>' : ''}</div>`;
      if (el.adjust) {
        html += `<div class="adj"><label>Betűméret (px) <input type="number" class="sz" min="10" max="300" step="1" placeholder="${Math.round(lastReport?.sizes?.[el.id] ?? el.size)}" value="${ov.size || ''}"></label>
          <label>Balra / jobbra (px) <input type="number" class="dx" step="1" placeholder="${bench()?.items?.[el.id]?.dx || 0}" value="${ov.dx ?? ''}"></label>
          <label>Fel / le (px) <input type="number" class="dy" step="1" placeholder="${bench()?.items?.[el.id]?.dy || 0}" value="${ov.dy ?? ''}"></label></div>`;
      }
    }
    if (missing) html += `<div class="flag">Hiányzó adat – az adásban „${MISSING}” jelenne meg.</div>`;
    if (a.note) html += `<div class="note">${esc(a.note)}</div>`;
    html += '</div>';
  }
  if (t.type === 'intro') {
    html = `<div class="eqrow"><button id="eqNames" class="ghost" title="Mindkét csapatnév a kisebb (jelenleg érvényes) méretre áll">Csapatnevek egyforma méretre</button>
      <button id="eqRanks" class="ghost" title="Mindkét helyezés/mérleg sor egyforma méretre áll">Helyezés/mérleg egyforma méretre</button></div>` + html;
  }
  $('fields').innerHTML = html || '<p class="note">Nincs megjeleníthető mező.</p>';
}

function onFieldEvent(e) {
  const f = e.target.closest('.field');
  if (!f) return;
  const id = f.dataset.id, o = overrides();
  // player table and both roster graphics: a jersey number typed into a row's field becomes that PLAYER's own number (the player table also has a box in its player list), so the rows are re-sorted by number
  const numRow = ['teamstats', 'roster', 'rostergrid'].includes(tpl().type) && e.type === 'change' && e.target.classList.contains('txt') ? /^r(\d+)\.num$/.exec(id) : null;
  const numKey = numRow && current.rowKeys?.[+numRow[1]];
  if (numKey) {
    const m = ((sel().numOv ||= {})[sel().teamId] ||= {}), v = e.target.value.trim().replace(/^#/, '');
    if (v === '') delete m[numKey]; else m[numKey] = v;
    delete o[id];
    update(true);
    return;
  }
  const cur = (o[id] ||= {});
  if (e.target.classList.contains('vis')) cur.visible = e.target.checked;
  else if (e.target.classList.contains('txt')) { if (e.target.value === '') delete cur.text; else cur.text = e.target.value; }
  else if (e.target.classList.contains('color')) { if (e.target.value) cur.color = e.target.value; else delete cur.color; }
  else if (e.target.classList.contains('hex') || e.target.classList.contains('ohex')) {
    const key = e.target.classList.contains('hex') ? 'color' : 'outlineColor', h = normHex(e.target.value);
    e.target.style.outline = h || !e.target.value ? '' : '2px solid #c00';
    if (h) cur[key] = h; else if (!e.target.value) delete cur[key]; else return; // a half-typed code waits
    if (e.type === 'change') { update(true); return; }
  }
  else if (e.target.classList.contains('src')) cur.src = e.target.value;
  else if (e.target.classList.contains('sz')) { const n = parseFloat(e.target.value); if (n > 0) cur.size = n; else delete cur.size; }
  else if (e.target.classList.contains('dx')) { const n = parseFloat(e.target.value); if (e.target.value !== '' && Number.isFinite(n)) cur.dx = n; else delete cur.dx; }
  else if (e.target.classList.contains('dy')) { const n = parseFloat(e.target.value); if (e.target.value !== '' && Number.isFinite(n)) cur.dy = n; else delete cur.dy; }
  else if (e.target.classList.contains('reset')) { delete o[id]; update(true); return; }
  else return;
  if (!Object.keys(cur).length) delete o[id];
  // live state of the field row while typing
  const v = current.auto?.[id] || {};
  f.classList.toggle('overridden', !!o[id] && (o[id].text !== undefined || !!o[id].color || !!o[id].outlineColor || o[id].src !== undefined || o[id].visible !== undefined || LAY.KEYS.some(k => o[id][k] !== undefined)));
  f.classList.toggle('missing', !!v.missing && !(o[id] && o[id].text !== undefined));
  const flag = f.querySelector('.flag');
  if (flag) flag.hidden = !f.classList.contains('missing');
  // remember venues per home team
  if (id === 'venue' && tpl().type === 'intro' && e.type === 'change') {
    const m = currentMatch();
    if (m && cur.text) { const vs = lsGet(LS.venues, {}); vs[`${state.league}/${m.homeId}`] = cur.text; lsSet(LS.venues, vs); }
  }
  // typing boxes only redraw the graphic: re-building the field list would steal the focus from the box the user clicks next
  update(e.type === 'change' && !['txt', 'sz', 'dx', 'dy'].some(c => e.target.classList.contains(c)));
}

// ───────────────────────── render ─────────────────────────
let current = { values: null };

function fileName(values) {
  const t = tpl(), lg = state.league, s = sel();
  let who;
  if (t.type === 'intro' || t.type === 'comparison' || t.type === 'playercompare' || t.type === 'referees' || t.type === 'nextmatch' || t.type === 'formpair' || t.type === 'nextfive' || t.type === 'h2h') {
    const m = currentMatch();
    who = m ? `${club(lg, m.homeId)?.short}-${club(lg, m.awayId)?.short}` : 'meccs';
  } else if (t.type === 'cupbracket') {
    who = 'magyar-kupa-agrajz';
  } else if (t.type === 'cupwin') {
    who = 'magyar-kupa-gyoztesek';
  } else if (t.type === 'cupqual') {
    who = 'magyar-kupa-kisokos';
  } else if (t.type === 'cupdraw') {
    who = `magyar-kupa-${s.cd?.round || 'sorsolas'}`;
  } else if (t.type === 'tiebreak') {
    who = tbIds(s).map(id => club(lg, id)?.short).join('-') || 'csapatok';
  } else if (t.type === 'liveteam' || t.type === 'liveleaders' || t.type === 'livebox') {
    who = live.game ? `${live.game.teams.home.short}-${live.game.teams.away.short}` : 'meccs';
  } else if (t.type === 'livestat') {
    const ch = live.game ? liveChoice(store, lg, live.game, s.live?.side === 'away' ? 'away' : 'home', s.live?.player) : null;
    who = ch?.player ? `${ch.player.name}-${live.game.teams[s.live?.side === 'away' ? 'away' : 'home'].short}` : 'jatekos';
  } else who = club(lg, s.teamId)?.short || 'csapat';
  const date = new Date().toISOString().slice(0, 10);
  const ascii = x => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/_+/g, '_');
  return ascii(`${LEAGUES[lg].short}_${TEMPLATE_TYPES[t.type]}_${who}_${date}`) + '.png';
}

let lastCandidates = []; // candidate games of the current row-list graphic (for inserting rows by date)
let updateSeq = 0; // only the newest redraw may draw: a slower, older one must not overwrite it with stale values
const fetchData = async f => {
  const r = await fetch(`../data/${f}?v=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
async function update(full) {
  const seq = ++updateSeq;
  if (tpl().type === 'h2h') await store.loadLazy(state.league, 'h2h', fetchData);
  const pcSrc = tpl().type === 'playercompare' && Object.values(sel().pc?.src || {}).some(x => x.kind !== 'season');
  if (tpl().type === 'playerspecial' || pcSrc) { // the big player-page files are only needed here (and for a key-players side that compares something else than the season average)
    const had = store.lazyLoaded?.[state.league + 'playerPages'];
    await store.loadLazy(state.league, 'playerPages', fetchData);
    if (!had && seq !== updateSeq) return;
    if (!had && (tpl().type === 'playerspecial' || tpl().type === 'playercompare')) renderSelection(); // the season list of the picker (and the games count beside a games range) needs the page data
  }
  const t = tpl();
  renderBaseOpacity();
  document.body.classList.toggle('women', state.league === 'women');
  const { v: auto, info } = autoValues();
  const values = mergedValues(auto);
  current = { values, auto, rowKeys: info.rowKeys };
  if (info.candidates) lastCandidates = info.candidates;
  if (full) {
    let playersHtml = '';
    if (t.type === 'teamstats' && info.players?.length) {
      const shownKeys = new Set(info.shown.map(x => x.key));
      playersHtml = `<label>Megjelenő játékosok (max. ${TEAMSTATS_MAX}; 12 fölött a sorok összébb húzódnak)</label><div class="players">${info.players.map(x => `<label><input type="checkbox" value="${esc(x.key)}" ${shownKeys.has(x.key) ? 'checked' : ''}> <input type="text" class="pnum" data-key="${esc(x.key)}" value="${esc(x.numText ?? '')}" placeholder="?" inputmode="numeric" maxlength="3" title="Mezszám – ha beírod, a sor a mezszám szerinti helyre kerül" aria-label="Mezszám"> <button type="button" class="pcap" data-key="${esc(x.key)}" aria-pressed="${sel().numOv?.[sel().teamId]?.['cap|' + x.key] ? 'true' : 'false'}" title="Csapatkapitány – (C) jelölés a neve mellett" aria-label="Csapatkapitány">C</button> ${esc(x.p['Játékos'])} <small>(${esc(x.p['M.'])} m., ${esc(x.p['Idő'])} perc)</small></label>`).join('')}</div>`;
    }
    if ((t.type === 'roster' || t.type === 'rostergrid') && info.rosterAll?.length) {
      const off = new Set(info.rosterHide || []);
      playersHtml = `<label>Megjelenő játékosok (a kipipálatlan nem kerül a grafikára – pl. aki elhagyta a csapatot, de még rajta van a Hunbasketen)</label><div class="players">${info.rosterAll.map(x => `<label><input type="checkbox" value="${esc(x.key)}" ${off.has(x.key) ? '' : 'checked'}> <input type="text" class="pnum" data-key="${esc(x.key)}" value="${esc(x.number ?? '')}" placeholder="?" inputmode="numeric" maxlength="3" title="Mezszám – ha beírod, a sor a mezszám szerinti helyre kerül" aria-label="Mezszám"> <button type="button" class="pcap" data-key="${esc(x.key)}" aria-pressed="${sel().numOv?.[sel().teamId]?.['cap|' + x.key] ? 'true' : 'false'}" title="Csapatkapitány – (C) jelölés a neve mellett" aria-label="Csapatkapitány">C</button> ${esc(x.name)} <small>(${esc(x.position || '')})</small></label>`).join('')}</div>`;
      const nop = (info.rosterNoPhoto || []).map(k => info.rosterAll.find(x => x.key === k)).filter(Boolean);
      if (t.type === 'rostergrid' && nop.length) playersHtml += `<label>Saját fotó azoknak, akiknek nincs a Hunbasketen (átlátszó PNG a legjobb; a kép csak ebben a böngészőben marad meg)</label><div class="players rpUps">${nop.map(x => `<span class="import-row">${esc(x.name)} <input type="file" class="rpUp" data-key="${esc(x.key)}" accept="image/png,image/webp,image/jpeg"> <button type="button" class="rpClear ghost" data-key="${esc(x.key)}" ${images['upload/rp:' + x.key] ? '' : 'disabled'}>Törlés</button></span>`).join('')}</div>`;
    }
    let gamesHtml = '';
    if (info.candidates) {
      const sch = t.type === 'schedule';
      const filter = s0().gameFilter || 'all';
      const group = sch ? 'schedule' : 'results';
      const manual = !!s0().games?.[group];
      const shownKeys = new Set(info.games.map(gameKey));
      const list = info.candidates.filter(m => filter === 'all' || (filter === 'cup' ? m.cup : !m.cup));
      const ordered = sch ? list : [...list].reverse(); // newest first for results
      const nameOf = m => `${club(state.league, m.homeId)?.short || m.home} – ${club(state.league, m.awayId)?.short || m.away}`;
      const comps = state.league === 'women'
        ? [['EuroLeague Women', 'EuroLeague Women'], ['EuroCup Women', 'EuroCup Women']]
        : [['Basketball Champions League', 'Bajnokok Ligája (BCL)']];
      const opp = store.clubs(state.league).filter(c => c.id !== s0().teamId);
      const addForm = `<details class="addgame" id="addGame" ${s0().addOpen ? 'open' : ''}><summary>+ Kupa-/európai meccs hozzáadása</summary>
        <div class="addgrid">
          <label>Dátum<input type="date" id="agDate"></label>
          <label>Idő<input type="time" id="agTime" value="18:00"></label>
          <label>Pálya<select id="agSide"><option value="home">Hazai</option><option value="away">Idegenben</option></select></label>
          <label>Sorozat<select id="agComp">${comps.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}<option value="Magyar Kupa">Magyar Kupa (nincs logó)</option><option value="">Egyéb (nincs logó)</option></select></label>
          <label class="wide">Ellenfél<input id="agOpp" list="agOppList" placeholder="pl. Brod na Savi" autocomplete="off"><datalist id="agOppList">${opp.map(c => `<option value="${esc(c.official)}">`).join('')}</datalist></label>
          <label>Eredmény (hazai–vendég, ha már lejátszották)<input id="agScore" placeholder="pl. 66-71"></label>
        </div>
        <div class="import-row"><button id="agSave" class="primary">Meccs hozzáadása</button><span id="agMsg" class="hint"></span></div></details>`;
      const noCups = !info.candidates.some(m => m.cup);
      const rowName = m => m.custom ? `${esc(m.dateText || '')} ${esc(m.matchText || '')}${m.scoreText ? ' <small>(' + esc(m.scoreText) + ')</small>' : ''} <small>· kézzel beírt</small>`
        : `${esc(fmtDate(m.date))} ${esc(nameOf(m))}${m.score ? ' <small>(' + m.score.home + '-' + m.score.away + ')</small>' : ''}${m.cup ? ' <small>· ' + esc(m.competition || 'kupa/európai') + '</small>' : ''}`;
      const addable = ordered.filter(m => !shownKeys.has(gameKey(m)));
      const rowsHtml = `<label>Sorok a grafikán (${info.games.length}/${t.rows}) – törlés, hozzáadás, sorrend azonnal érvényes</label>
        <ol class="rowedit" id="rowEdit">${info.games.map((m, i) => `<li data-key="${esc(gameKey(m))}"><span>${rowName(m)}</span>
          <button type="button" class="rowup" ${i ? '' : 'disabled'} title="Feljebb">↑</button><button type="button" class="rowdown" ${i < info.games.length - 1 ? '' : 'disabled'} title="Lejjebb">↓</button><button type="button" class="rowdel" title="Sor törlése">✕</button></li>`).join('') || '<li class="empty">A grafika üres – adj hozzá meccset.</li>'}</ol>
        <div class="row2"><select id="rowAddSel"><option value="">+ Meccs hozzáadása a sorokhoz…</option>${addable.slice(0, 80).map(m => `<option value="${esc(gameKey(m))}">${rowName(m).replace(/<[^>]+>/g, '')}</option>`).join('')}</select>
          <button type="button" id="rowAdd" ${info.games.length >= t.rows ? 'disabled' : ''}>Hozzáadás</button></div>
        <details class="addgame" id="customRowBox" ${s0().customOpen ? "open" : ""}><summary>+ Egyéni sor (szabad szöveg)</summary>
          <div class="addgrid"><label>Dátum szövege<input id="crDate" placeholder="${sch ? '2026.12.05. - 18:00' : '2026.11.21.'}"></label>
            <label>Párosítás<input id="crMatch" placeholder="Falco-Vulcano KC - Alba"></label>
            ${sch ? '' : '<label>Eredmény<input id="crScore" placeholder="85-72"></label>'}</div>
          <div class="import-row"><button type="button" id="crAdd" ${info.games.length >= t.rows ? 'disabled' : ''}>Sor hozzáadása</button></div></details>`;
      gamesHtml = `${noCups ? '<div class="notice">Ennél a csapatnál még nincs kupa-/európai meccs. Add hozzá lent, vagy tölts fel lapot / illessz be szöveget az eredmenyek.com oldalról („Adatok feltöltése” a bal felső sarokban).</div>' : ''}${rowsHtml}${addForm}
        <label>Megjelenő mérkőzések (max. ${t.rows}) ${manual ? '<b>– kézi választás</b>' : '– automatikus'}</label>
        <div class="row2"><select id="gameFilter"><option value="all" ${filter === 'all' ? 'selected' : ''}>Mind</option><option value="nbia" ${filter === 'nbia' ? 'selected' : ''}>Csak NB I/A</option><option value="cup" ${filter === 'cup' ? 'selected' : ''}>Csak kupa-/európai</option></select>
        <button id="gamesAuto" class="ghost" ${manual ? '' : 'disabled'}>Automatikus (${sch ? 'következő' : 'legutóbbi'} ${t.rows})</button></div>
        <div class="players gamelist">${ordered.slice(0, 60).map(m => `<label><input type="checkbox" value="${esc(gameKey(m))}" ${shownKeys.has(gameKey(m)) ? 'checked' : ''}> ${esc(fmtDate(m.date))} ${esc(nameOf(m))}${m.score ? ' <small>(' + m.score.home + '-' + m.score.away + ')</small>' : ''}${m.cup ? ` <small>· ${esc(m.competition || 'kupa/európai')}${m.auto ? ' · automatikus' : ''}</small> ${m.auto ? '' : `<button type="button" class="delcup" data-del="${esc(m.cupKey)}" title="Meccs törlése">✕</button>`}` : ''}</label>`).join('') || '<small>Nincs ilyen mérkőzés az adatokban.</small>'}</div>`;
    }
    renderSelection({ players: playersHtml, games: gamesHtml });
    renderFields(values, auto);
    renderLayoutPanel();
    $('fileName').value = fileName(values);
  }
  $('notices').innerHTML = info.notices.map(n => `<div class="notice ${n.bad ? 'bad' : ''}">${esc(n.text)}</div>`).join('');
  const bg = t.background ? await loadBackground(t) : null;
  await ensureTextures(t);
  await ensureImages(values);
  if (seq !== updateSeq) return;
  const canvas = $('canvas');
  lastReport = render(canvas, t, values, { background: bg, images, outlines, baseOpacity: state.baseOpacity, safeZone: bugZoneNow() });
  applyZoneGuide();
  refreshExtraSizes();
  renderOverlay();
  renderLayoutState();
  document.querySelectorAll('#fields .field input.sz').forEach(inp => {
    const sz = lastReport.sizes[inp.closest('.field').dataset.id];
    if (sz) inp.placeholder = Math.round(sz);
  });
  if ($('showRef').checked && t.reference) {
    const ref = await loadImage('ref/' + t.id, t.reference);
    if (seq !== updateSeq) return;
    const ctx = canvas.getContext('2d');
    ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(ref, 0, 0); ctx.restore();
  }
  const missing = t.elements.filter(el => values[el.id]?.missing && (values[el.id].visible ?? el.visible ?? true));
  const msgs = [];
  if (missing.length) msgs.push(`${missing.length} hiányzó adat`);
  if (t.inner) { // the panel's outline is untouchable: text must stay inside it
    const [x0, y0, x1, y1] = t.inner.box;
    const out = t.elements.filter(el => el.type === 'text' && lastReport.boxes[el.id] && (values[el.id]?.visible ?? el.visible ?? true)).filter(el => {
      const Cn = lastReport.content, moved = Cn && (Cn.dx || Cn.dy || Cn.scale !== 1);
      const [bx, by, bw, bh] = moved ? LAY.toCanvas(lastReport.boxes[el.id], null, 1920, 1080, Cn) : lastReport.boxes[el.id]; // the content move counts
      return bx < x0 || by < y0 || bx + bw > x1 || by + bh > y1;
    });
    if (out.length) msgs.push(`A keret vonalát átlépi: ${out.map(el => el.label).slice(0, 6).join(', ')}${out.length > 6 ? ' …' : ''} – told beljebb vagy csökkentsd`);
  }
  if (lastReport.overflow.length) msgs.push(`Túl hosszú szöveg, kilóg a keretből (csökkentsd a betűméretet): ${lastReport.overflow.map(id => t.elements.find(e => e.id === id)?.label || id).join(', ')}`);
  if (lastReport.fit) { const f = lastReport.fit; msgs.push(`Az adásbeli eredményjelző miatt ${f.kind === 'up' ? Math.round(-f.dy) + ' px-szel feljebb tolva' : f.kind === 'left' ? Math.round(-f.dx) + ' px-szel balra tolva' : (100 * (1 - f.s)).toFixed(1) + '%-kal kicsinyítve'} (eredményjelző: ${bugSizeNow() === 'small' ? 'kicsi' : 'nagy'})`); }
  if (lastReport.scaled.length) msgs.push(`Automatikusan kicsinyítve: ${lastReport.scaled.map(id => t.elements.find(e => e.id === id)?.label || id).join(', ')}`);
  $('renderReport').textContent = msgs.join(' · ');
  $('dims').textContent = `${canvas.width} × ${canvas.height} px · PNG, átlátszó háttér · forrás: ${t.psd}`;
  $('exportBtn').disabled = !fontsOk || $('showRef').checked;
  $('exportBtn').title = $('showRef').checked ? 'Kapcsold ki a PSD minta összevetést az exportáláshoz' : '';
  saveState();
}

/** Asks about missing data; true = go on. */
function confirmMissing() {
  const t = tpl();
  const missing = t.elements.filter(el => current.values[el.id]?.missing && (current.values[el.id].visible ?? el.visible ?? true));
  return !missing.length || confirm(`${missing.length} mező hiányzó adatot tartalmaz („${MISSING}”):\n${missing.slice(0, 12).map(e => '• ' + e.label).join('\n')}${missing.length > 12 ? '\n…' : ''}\n\nExportálod így is?`);
}

function exportPng() {
  const t = tpl();
  if (!confirmMissing()) return;
  $('canvas').toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = $('fileName').value || 'grafika.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Exportálva: ${a.download} (${t.width}×${t.height})`);
  }, 'image/png');
}

/** Phone: the share sheet (Save to Photos, messengers, AirDrop …) instead of a plain download. */
function sharePng() {
  if (!confirmMissing()) return;
  $('canvas').toBlob(async blob => {
    const file = new File([blob], $('fileName').value || 'grafika.png', { type: 'image/png' });
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) { if (e?.name !== 'AbortError') toast('A megosztás nem sikerült – használd a „PNG exportálása” gombot.'); }
  }, 'image/png');
}


// ───────────────────────── full graphic package of a match (ZIP) ─────────────────────────
function packageItemsHtml() {
  const on = lsGet('nbia.studio.packageItems.v2', null), known = lsGet('nbia.studio.packageKnown.v1', null) || PACKAGE_ITEMS.map(x => x.id).filter(x => x !== 'nextfive'); // an item added after the owner's last save (not in `known`) gets its default tick, not "unticked" (owner 2026-12-19: the new Következő 5 was missing from his list)
  // v2: Intro, Kulcsjátékosok, Játékos-különleges and the coach graphics are unticked by default (a new item missing from the saved list is unticked)
  return PACKAGE_ITEMS.map(it => `<label class="chk"><input type="checkbox" class="pkgItem" value="${it.id}" ${on && known.includes(it.id) ? (on.includes(it.id) ? 'checked' : '') : (it.defaultOn === false ? '' : 'checked')}> ${esc(it.label.replace(/_/g, ' '))}${it.who === 'home' ? ' – hazai csapat' : it.who === 'away' ? ' – vendég csapat' : ''}</label>`).join('');
}

/** Renders one template with the automatic data (+ saved layout) without touching what is on screen. */
let pkgCtx = null; // set while a package item is rendered (the coach photo upload belongs to one team only)
async function renderForPackage(item, m) {
  const lg = state.league, t0 = templateById(`${item.type}-${lg}`);
  const saved = { tpl: state.template[lg], sel: JSON.parse(JSON.stringify(state.sel[lg])), ov: state.overrides[t0.id] };
  const s = state.sel[lg];
  try {
    state.template[lg] = t0.id;
    state.overrides[t0.id] = {}; // no typed overrides: the package is the pure automatic result
    if (item.who !== 'match') { s.teamId = item.who === 'home' ? m.homeId : m.awayId; s.games = null; s.customRows = null; s.players = null; }
    if (t0.type === 'h2h') await store.loadLazy(lg, 'h2h', fetchData);
    if (t0.type === 'coach') { // the team's latest collected pre-match statement (text + speaker); the photo upload only for the team it was made for
      await store.loadLazy(lg, 'previews', fetchData);
      const st = store.previewStatements(lg, s.teamId)[0], look = saved.sel.coach?.look;
      s.coach = st ? { quote: st.text, name: st.speaker, srcTitle: st.title, srcUrl: st.url, look } : { look };
      pkgCtx = { photoTeam: saved.sel.teamId };
    }
    const t = tpl();
    const { v: auto, info } = autoValues();
    const values = mergedValues(auto);
    const bg = t.background ? await loadBackground(t) : null;
  await ensureTextures(t);
    await ensureImages(values);
    const canvas = document.createElement('canvas');
    const rep = render(canvas, t, values, { background: bg, images, outlines, baseOpacity: state.baseOpacity, safeZone: bugZoneNow() });
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const missing = t.elements.filter(el => values[el.id]?.missing && (values[el.id].visible ?? el.visible ?? true)).map(el => el.label);
    const warns = [
      ...info.notices.filter(n => n.bad).map(n => n.text),
      ...(missing.length ? [`${missing.length} hiányzó adat („${MISSING}”): ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' …' : ''}`] : []),
      ...(rep.overflow.length ? [`kilógó szöveg: ${rep.overflow.join(', ')}`] : []),
      ...(t0.type === 'coach' ? [...(values.quote?.text ? [] : ['nincs nyilatkozat (nincs gyűjtött előzetes ehhez a csapathoz): a szöveg üres']), ...(values.photo?.src ? [] : ['nincs fotó: töltsd fel a Vezetőedző nyilatkozata sablonban'])] : []),
    ];
    return { blob, warns, what: TEMPLATE_TYPES[t.type] };
  } finally {
    pkgCtx = null;
    state.template[lg] = saved.tpl; state.sel[lg] = saved.sel;
    if (saved.ov === undefined) delete state.overrides[t0.id]; else state.overrides[t0.id] = saved.ov;
  }
}

async function exportPackage() {
  const lg = state.league, m = currentMatch();
  const btn = $('pkgBtn');
  if (!m) return toast('Válassz előbb mérkőzést (Adatok fül).');
  const chosen = [...document.querySelectorAll('.pkgItem:checked')].map(x => x.value);
  lsSet('nbia.studio.packageItems.v2', chosen); lsSet('nbia.studio.packageKnown.v1', PACKAGE_ITEMS.map(x => x.id));
  const items = PACKAGE_ITEMS.filter(it => chosen.includes(it.id));
  if (!items.length) return toast('Jelölj ki legalább egy grafikát.');
  btn.disabled = true;
  const date = (m.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const hs = club(lg, m.homeId)?.short || m.home, as = club(lg, m.awayId)?.short || m.away;
  const files = [], rendered = [], skipped = [], warnings = [];
  let n = 0;
  for (const [i, it] of items.entries()) {
    btn.textContent = `Készül… ${i + 1}/${items.length}`;
    if (it.type === 'referees' && !(m.custom ? null : store.matchStaff(lg, m))?.referees?.length) { skipped.push('Játékvezetők: még nincs kiírva (a Hunbasket menetrendjén nem szerepel)'); continue; }
    try {
      const r = await renderForPackage(it, m);
      const subject = it.who === 'match' ? `${hs}-${as}` : `${it.who === 'home' ? hs : as}`;
      const file = fileNameFor(++n, it, subject, date);
      files.push({ name: file, bytes: new Uint8Array(await r.blob.arrayBuffer()) });
      rendered.push({ file, what: `${r.what}${it.who === 'match' ? '' : ' – ' + (it.who === 'home' ? hs : as)}` });
      for (const w of r.warns) warnings.push(`${file}: ${w}`);
    } catch (e) { skipped.push(`${it.label}: nem sikerült (${e.message})`); }
  }
  const f = store.freshness(lg);
  const names = { fixtures: 'Menetrend', standings: 'Tabella', teamStats: 'Csapatstat', players: 'Játékosstat', referees: 'Játékvezetők', cups: 'Európai meccsek' };
  const freshness = Object.entries(f).map(([k, x]) => `${names[k] || k}: ${x.updated_at ? new Date(x.updated_at).toLocaleString('hu-HU') : 'ismeretlen'}${x.stale ? '  (RÉGI, 48 óránál régebbi!)' : ''}`);
  const xi = store.excelInfo(lg);
  if (xi) { const off = excelOffParts(xi); freshness.push(`Feltöltött Excel: ${xi.file}${off.length ? ` (kikapcsolva: ${off.join(', ')})` : ''}`); }
  const readme = readmeText({ title: `${hs} – ${as} (${LEAGUES[lg].label})`, date, made: new Date().toLocaleString('hu-HU'), rendered, skipped, warnings, freshness });
  const zip = buildZip(files, readme);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  a.download = zipName(LEAGUES[lg].short, `${hs}-${as}`, date);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  btn.disabled = false; btn.textContent = 'Teljes csomag letöltése (ZIP)';
  toast(`${a.download}: ${files.length} kép${warnings.length ? `, ${warnings.length} figyelmeztetés (_OLVASSEL.txt)` : ''}`);
  update(true);
}

// ───────────────────────── presets ─────────────────────────
function renderPresets() {
  const list = lsGet(LS.presets, []);
  $('presetList').innerHTML = list.length ? list.map((p, i) => `<li><span>${esc(p.name)} <small>· ${esc(LEAGUES[p.league]?.short)} · ${esc(TEMPLATE_TYPES[templateById(p.template)?.type] || p.template)} · ${new Date(p.savedAt).toLocaleString('hu-HU')}</small></span>
    <button data-load="${i}">Betöltés</button><button data-del="${i}" class="ghost">Törlés</button></li>`).join('') : '<li><small>Még nincs mentett beállítás.</small></li>';
}

function savePreset() {
  const name = $('presetName').value.trim() || `${TEMPLATE_TYPES[tpl().type]} ${new Date().toLocaleString('hu-HU')}`;
  const list = lsGet(LS.presets, []);
  const p = { name, savedAt: Date.now(), league: state.league, template: tpl().id, sel: JSON.parse(JSON.stringify(sel())), overrides: JSON.parse(JSON.stringify(overrides())) };
  const i = list.findIndex(x => x.name === name);
  if (i >= 0) list[i] = p; else list.unshift(p);
  lsSet(LS.presets, list);
  $('presetName').value = '';
  renderPresets(); toast('Beállítás mentve: ' + name);
}

function loadPreset(p) {
  if (!templateById(p.template)) return toast('Ismeretlen sablon a mentésben.');
  state.league = p.league;
  state.template[p.league] = p.template;
  state.sel[p.league] = JSON.parse(JSON.stringify(p.sel || {}));
  state.overrides[p.template] = JSON.parse(JSON.stringify(p.overrides || {}));
  switchLeague(p.league, true);
  toast('Betöltve: ' + p.name);
}

// ───────────────────────── Excel / CSV import ─────────────────────────
let pendingImports = [];

function restoreExcel() {
  const saved = lsGet(LS.excel, {});
  for (const lg of Object.keys(LEAGUES)) if (saved[lg]) store.setExcel(lg, saved[lg]);
}

function persistExcel() {
  const out = {};
  for (const lg of Object.keys(LEAGUES)) if (store.excel[lg]) out[lg] = store.excel[lg];
  lsSet(LS.excel, out);
}

/** Which kinds of the uploaded Excel data are switched off (only those that were uploaded): ['csapatstatisztika', 'játékosstatisztika', 'kupameccsek']. */
function excelOffParts(xi) {
  return [[!xi.enabledTeam && xi.teams, 'csapatstatisztika'], [!xi.enabledPlayers && xi.playerTeams, 'játékosstatisztika'], [!xi.enabledCups && xi.cups, 'kupameccsek']].filter(([c]) => c).map(([, n]) => n);
}

function renderImportState() {
  const xi = store.excelInfo(state.league);
  $('importState').textContent = xi ? `– ${xi.teams} csapat, ${xi.playerTeams} csapat játékosai${xi.cups ? `, ${xi.cups} kupameccs` : ''} (${xi.files.length} fájl)` : '';
  for (const [id, part, count] of [['excelOnTeam', 'Team', xi?.teams], ['excelOnPlayers', 'Players', xi?.playerTeams], ['excelOnCups', 'Cups', xi?.cups]]) { // three independent switches (team stats / player stats / cup games)
    $(id).checked = xi ? xi['enabled' + part] : true;
    $(id).disabled = !xi || !count; // nothing of that kind uploaded: nothing to switch
  }
  $('excelClear').disabled = !xi;
}

function previewImports() {
  const html = pendingImports.map(({ file, league, imp, certain }) => {
    const rows = imp.report.map(r => `<tr><td>${esc(r.sheet)}</td><td>${esc(r.status)}${r.club ? ' → ' + esc(clubLabel(league, r.club)) : ''}</td><td>${r.rows ?? ''}</td><td>${esc(r.note || (r.columns || []).join(', '))}</td></tr>`).join('');
    const useful = imp.teamCount + imp.playerTeamCount + (imp.cupCount || 0);
    return `<div><b>${esc(file.name)}</b> → <b>${esc(LEAGUES[league]?.label || '?')}</b>${certain ? '' : ' <span class="warn">(a bajnokság nem volt egyértelmű – a most kiválasztottat használom)</span>'}</div>
      <table><tr><th>Munkalap</th><th>Felismerve</th><th>Sor</th><th>Oszlopok / megjegyzés</th></tr>${rows}</table>
      ${imp.teamCount ? `<div class="ok">Csapatstatisztika: ${imp.teamCount} csapat</div>` : ''}
      ${imp.playerCount ? `<div class="ok">Játékosok: ${imp.playerCount} játékos, ${imp.playerTeamCount} csapat</div>` : ''}
      ${imp.cupCount ? `<div class="ok">Kupa-/európai meccsek: ${imp.cupCount} (${imp.cups.filter(g => g.status === 'finished').length} lejátszott, ${imp.cups.filter(g => g.status !== 'finished').length} következő)</div>` : ''}
      ${imp.compsNoLogo?.length ? `<div class="warn">Nincs logó a PSD-kben ehhez a sorozathoz (a sor logó nélkül jelenik meg): ${esc(imp.compsNoLogo.join(', '))}</div>` : ''}
      ${(imp.notes || []).map(n => `<div class="hint">${esc(n)}</div>`).join('')}
      ${imp.scaled.length ? `<div class="warn">Törtként tárolt százalék szorozva 100-zal: ${esc(imp.scaled.join(', '))}</div>` : ''}
      ${imp.unmatched.length ? `<div class="warn bad"><b>Nem ismertem fel ezeket a csapatneveket – kihagytam őket, nem találgatok:</b><ul>${imp.unmatched.map(u => `<li>${esc(u)}</li>`).join('')}</ul></div>` : ''}
      ${imp.teamCount ? (() => { const have = new Set(Object.keys(imp.team || {})); const miss = store.clubs(league).filter(c => !have.has(c.id)).map(c => c.official); return miss.length ? `<div class="warn bad"><b>Ezek a ${esc(LEAGUES[league].short.toLowerCase())} NB I/A csapatok nem szerepelnek a fájlban</b> (az ő adataik a dashboardról jönnek): ${esc(miss.join(', '))}</div>` : ''; })() : ''}
      ${imp.ignoredColumns.length ? `<div class="hint">Nem használt oszlopok: ${imp.ignoredColumns.length} db (${esc(imp.ignoredColumns.slice(0, 6).join(', '))}…)</div>` : ''}
      ${useful === 0 ? '<div class="warn">Nem találtam használható adatot ebben a fájlban.</div>' : ''}`;
  }).join('<hr>');
  const any = pendingImports.some(p => p.imp.teamCount + p.imp.playerTeamCount + (p.imp.cupCount || 0) > 0);
  $('importPreview').innerHTML = html + (any ? '<div class="import-row"><button id="applyImport" class="primary">Alkalmazás</button><button id="cancelImport" class="ghost">Mégse</button></div>' : '<div class="import-row"><button id="cancelImport" class="ghost">Bezárás</button></div>');
  const ap = $('applyImport');
  if (ap) ap.onclick = async () => {
    for (const { file, league, imp } of pendingImports) if (imp.teamCount + imp.playerTeamCount + (imp.cupCount || 0) > 0) store.mergeExcel(league, imp, file);
    const first = pendingImports.find(p => p.imp.teamCount + p.imp.playerTeamCount + (p.imp.cupCount || 0) > 0);
    persistExcel(); pendingImports = []; $('importPreview').innerHTML = '';
    toast('Excel adatok betöltve');
    if (first && first.league !== state.league) await switchLeague(first.league); else { renderImportState(); renderFreshness(); update(true); }
  };
  const ca = $('cancelImport');
  if (ca) ca.onclick = () => { pendingImports = []; $('importPreview').innerHTML = ''; };
}

// ───────────────────────── layout editor (move elements, benchmark) ─────────────────────────
state.snap = true; state.groupMove = false; state.editMode = false; state.contentPhoto = true;
const elById = id => tpl().elements.find(e => e.id === id);
const ovFor = id => (overrides()[id] ||= {});
const effOf = id => LAY.effective(bench(), overrides(), id);

const { psConfigHtml, wirePsConfig, bgState, bgHtml, wireBg, extraPanelHtml, wireExtraPanel, refreshExtraSizes } = createPanels({
  state, images, esc, tpl, update, renderSelection, renderInspector, renderLayoutState, renderOverlay, saveState, ovFor, effOf, elById, toast,
  lastReport: () => lastReport,
  playerSeasons: () => { // seasons on the chosen player's page (the Játékos-különleges season picker)
    const P = pickPlayer(store, state.league, sel().teamId, sel().ps?.player), pid = P ? playerIdFor(store, state.league, sel().teamId, P.name) : null;
    return pageSeasons(pid ? store.playerPage(state.league, pid) : null);
  },
});

function renderLayoutPanel() {
  const L = layoutsOf(tpl().id), names = Object.keys(L.saved);
  const g = overrides()[LAY.GLOBAL] || {}, gb = bench()?.items?.[LAY.GLOBAL] || {};
  const c = overrides()[LAY.CONTENT] || {}, cb = bench()?.items?.[LAY.CONTENT] || {};
  const hasPhoto = tpl().elements.some(e => e.id === 'photo');
  $('layoutPanel').innerHTML = `
    <label class="chk"><input type="checkbox" id="editMode" ${state.editMode ? 'checked' : ''}> Szerkesztés: elemek húzása az előnézeten (kijelölt elem: nyilak 1 px, Shift+nyíl 10 px, Esc)</label>
    <div class="lay-row">
      <label class="chk"><input type="checkbox" id="snapOn" ${state.snap ? 'checked' : ''}> Rögzítés a PSD / az alap helyéhez (Alt húzás közben: ki)</label>
      <label class="chk"><input type="checkbox" id="groupMove" ${state.groupMove ? 'checked' : ''}> Csoport együtt mozog (egy sor, egy oszlop vagy a hazai / vendég oldal – grafikánként más) – Shift húzás közben: fordítva</label>
    </div>
    <div class="lay-row"><b>Teljes grafika:</b> Balra/jobbra <input type="number" id="gX" step="1" placeholder="${gb.dx || 0}" value="${g.dx ?? ''}">
      Fel/le <input type="number" id="gY" step="1" placeholder="${gb.dy || 0}" value="${g.dy ?? ''}">
      Méret (%) <input type="number" id="gS" step="1" min="10" max="300" placeholder="${Math.round((gb.scale || 1) * 100)}" value="${g.scale ? Math.round(g.scale * 100) : ''}"></div>
    <div class="lay-row"><b>Tartalom a kereten belül:</b> Balra/jobbra <input type="number" id="cX" step="1" placeholder="${cb.dx || 0}" value="${c.dx ?? ''}">
      Fel/le <input type="number" id="cY" step="1" placeholder="${cb.dy || 0}" value="${c.dy ?? ''}">
      Méret (%) <input type="number" id="cS" step="1" min="10" max="300" placeholder="${Math.round((cb.scale || 1) * 100)}" value="${c.scale ? Math.round(c.scale * 100) : ''}">
      ${hasPhoto ? `<label class="chk"><input type="checkbox" id="cPhoto" ${state.contentPhoto ? 'checked' : ''}> a fotó is mozogjon</label>` : ''}
      <small class="hint">A keret és a háttér nem mozdul; a keretbe lógó szöveget jelzem.</small></div>
    <div id="inspector" class="insp empty"></div>
    <div class="lay-row"><b>Alap (benchmark):</b> <span id="benchState"></span>
      <button id="benchSave" title="A jelenlegi elrendezés lesz az alap: minden új meccs ebből indul">Mentés alapként</button>
      <button id="layDiscard" class="ghost">Nem mentett módosítások eldobása</button>
      <button id="benchClear" class="ghost" title="Visszaáll a PSD eredeti elrendezése">Alap törlése (PSD)</button></div>
    <div class="lay-row"><b>Mentett elrendezések:</b>
      <select id="layList">${names.map(n => `<option>${esc(n)}</option>`).join('') || '<option value="">– nincs –</option>'}</select>
      <button id="layLoad" ${names.length ? '' : 'disabled'}>Betöltés</button><button id="layDel" class="ghost" ${names.length ? '' : 'disabled'}>Törlés</button>
      <input id="layName" placeholder="Név (pl. Hosszú nevek)"><button id="laySave">Mentés névvel</button></div>
    <p class="hint">Az „alap” sablononként érvényes és böngészőben tárolódik; az Exportálás (JSON) gomb a mentett beállításokkal együtt az elrendezéseket is menti.</p>`;
  renderInspector();
  renderLayoutState();
}

function renderLayoutState() {
  const n = LAY.unsavedCount(overrides());
  const b = bench(), saved = b ? Object.keys(b.items).length : 0;
  if ($('benchState')) $('benchState').textContent = saved ? `mentve (${saved} elem módosítva a PSD-hez képest)` : 'a PSD eredeti elrendezése';
  if ($('layoutState')) $('layoutState').textContent = n ? `· ${n} nem mentett módosítás` : (saved ? '· alap érvényben' : '');
}

function renderInspector() {
  const box = $('inspector');
  if (!box) return;
  const el = selectedId && elById(selectedId);
  if (!el) { box.className = 'insp empty'; box.textContent = 'Nincs kijelölt elem – kapcsold be a szerkesztést, és kattints egy elemre az előnézeten.'; return; }
  const eff = effOf(selectedId);
  box.className = 'insp';
  const sizeBox = el.type === 'text'
    ? `Betűméret (px) <input type="number" id="iS" min="10" max="300" step="1" value="${eff.size > 0 ? eff.size : ''}" placeholder="${Math.round(lastReport?.sizes?.[el.id] ?? el.size)}">`
    : `Méret (%) <input type="number" id="iS" min="10" max="400" step="1" value="${Math.round((eff.scale > 0 ? eff.scale : 1) * 100)}">`
      + (el.type === 'framed' ? ` Szélesség (px) <input type="number" id="iW" min="40" step="2" value="${Math.round(lastReport?.boxes?.[el.id]?.[2] ?? el.box[2])}"> Magasság (px) <input type="number" id="iH" min="40" step="2" value="${Math.round(lastReport?.boxes?.[el.id]?.[3] ?? el.box[3])}">` : '');
  box.innerHTML = `<div class="lay-row"><b>${esc(el.label || el.id)}</b><small>${esc(el.group || '')}</small>
    Balra/jobbra (px) <input type="number" id="iX" step="1" value="${eff.dx || 0}"> Fel/le (px) <input type="number" id="iY" step="1" value="${eff.dy || 0}"> ${sizeBox}
    <button id="iReset">Elem a PSD helyére</button></div>`;
}

function selectElement(id) {
  selectedId = id;
  document.querySelectorAll('#fields .field').forEach(f => f.classList.toggle('sel', f.dataset.id === id));
  if (id) document.querySelector(`#fields .field[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  renderOverlay();
  renderInspector();
}

function renderOverlay() {
  const ov = $('overlay');
  if (!ov) return;
  const on = !!state.editMode || tpl().type === 'extra'; // the frames of the extra graphic are always directly editable
  ov.classList.toggle('on', on);
  if (!on) return;
  const boxes = lastReport?.boxes || {}, g = lastReport?.global, C = lastReport?.content;
  const cFor = id => (C && (C.dx || C.dy || C.scale !== 1) && (id !== 'photo' || C.photo) ? C : null);
  // big first: small elements stay on top; the frame (panel) is ALWAYS the bottom layer – a photo scaled up beyond the panel used to sort below it, so every click grabbed the background (owner 2026-12-10, coach photo)
  const isFrame = id => elById(id)?.type === 'framed';
  const ids = Object.keys(boxes).sort((a, b) => (isFrame(b) - isFrame(a)) || boxes[b][2] * boxes[b][3] - boxes[a][2] * boxes[a][3]);
  const present = new Set(ids);
  ov.querySelectorAll('.hit').forEach(d => { if (!present.has(d.dataset.id)) d.remove(); });
  ids.forEach((id, i) => {
    let d = ov.querySelector(`.hit[data-id="${CSS.escape(id)}"]`);
    if (!d) { d = document.createElement('div'); d.className = 'hit'; d.dataset.id = id; ov.appendChild(d); }
    const [x, y, w, h] = LAY.toCanvas(boxes[id], g, 1920, 1080, cFor(id));
    Object.assign(d.style, { left: `${(x / 1920) * 100}%`, top: `${(y / 1080) * 100}%`, width: `${(w / 1920) * 100}%`, height: `${(h / 1080) * 100}%`, zIndex: i + 1 });
    d.title = `${elById(id)?.label || id} – húzd, vagy jelöld ki`;
    d.classList.toggle('sel', id === selectedId);
    const bigPic = id === selectedId && elById(id)?.type === 'image' && w * h > 300000; // a large picture (e.g. a 900 px tall photo) lies under many texts
    d.classList.toggle('sel-img', bigPic);
    if (bigPic) d.style.zIndex = 9999; // its handles stay above those texts
    const handles = ['framed', 'image'].includes(elById(id)?.type) && id === selectedId; // framed shapes and pictures can be resized by their corners (pictures: proportional scale)
    if (!handles) d.querySelectorAll('.rh').forEach(h => h.remove());
    else if (!d.querySelector('.rh')) for (const c of ['nw', 'ne', 'sw', 'se']) { const h = document.createElement('i'); h.className = 'rh'; h.dataset.c = c; d.appendChild(h); }
  });
  // ghost: where the selected element sits in the PSD
  let ghost = ov.querySelector('.ghost');
  const eff = selectedId ? effOf(selectedId) : null;
  if (eff && (eff.dx || eff.dy) && boxes[selectedId]) {
    const [bx, by, bw, bh] = boxes[selectedId];
    const [x, y, w, h] = LAY.toCanvas([bx - (eff.dx || 0), by - (eff.dy || 0), bw, bh], g, 1920, 1080, cFor(selectedId));
    if (!ghost) { ghost = document.createElement('div'); ghost.className = 'ghost'; ov.appendChild(ghost); }
    Object.assign(ghost.style, { left: `${(x / 1920) * 100}%`, top: `${(y / 1080) * 100}%`, width: `${(w / 1920) * 100}%`, height: `${(h / 1080) * 100}%` });
  } else ghost?.remove();
}

let drag = null, redrawQueued = false;
function scheduleRedraw() {
  if (redrawQueued) return;
  redrawQueued = true;
  requestAnimationFrame(() => { redrawQueued = false; update(false); });
}

/** Draggable splitter between the controls sidebar and the preview (desktop): width remembered, double click / Home resets. */
function initSplitter() {
  const sp = $('splitter'), layout = document.querySelector('.layout');
  if (!sp || !layout) return;
  const DEF = 480, key = 'nbia.studio.sideW';
  const clamp = w => Math.max(320, Math.min(Math.round(w), Math.max(360, window.innerWidth - 480), 1000));
  const set = (w, save) => { w = clamp(w); layout.style.setProperty('--side-w', w + 'px'); if (save) lsSet(key, w); return w; };
  set(lsGet(key, DEF), false);
  let startX = 0, startW = 0;
  const cur = () => parseInt(getComputedStyle(layout).getPropertyValue('--side-w'), 10) || DEF;
  sp.addEventListener('pointerdown', e => { e.preventDefault(); sp.setPointerCapture(e.pointerId); startX = e.clientX; startW = cur(); sp.classList.add('drag'); });
  sp.addEventListener('pointermove', e => { if (sp.classList.contains('drag')) set(startW + e.clientX - startX, false); });
  const end = () => { if (!sp.classList.contains('drag')) return; sp.classList.remove('drag'); set(cur(), true); renderOverlay(); };
  sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
  sp.addEventListener('dblclick', () => { set(DEF, true); renderOverlay(); });
  sp.addEventListener('keydown', e => {
    const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
    if (d) { e.preventDefault(); set(cur() + d, true); renderOverlay(); } else if (e.key === 'Home') { set(DEF, true); renderOverlay(); }
  });
  window.addEventListener('resize', () => set(cur(), false));
}

function wireLayoutEditor() {
  const ov = $('overlay');
  let resize = null;
  ov.addEventListener('pointerdown', e => {
    const rh = e.target.closest('.rh');
    if (rh) {
      e.preventDefault(); rh.setPointerCapture(e.pointerId);
      const id = rh.parentElement.dataset.id;
      resize = { id, c: rh.dataset.c, x0: e.clientX, y0: e.clientY, b: [...lastReport.boxes[id]], k0: effOf(id).scale > 0 ? effOf(id).scale : 1, moved: false };
      return;
    }
    const hit = e.target.closest('.hit');
    if (!hit) return;
    e.preventDefault();
    document.activeElement?.blur?.(); // a focused dropdown / box would swallow the arrow keys
    hit.setPointerCapture(e.pointerId);
    const id = hit.dataset.id;
    selectElement(id);
    const grp = elById(id)?.group;
    const together = grp && (state.groupMove !== !!e.shiftKey);
    const ids = together ? tpl().elements.filter(x => x.group === grp && lastReport.boxes[x.id]).map(x => x.id) : [id];
    drag = { id, ids, x0: e.clientX, y0: e.clientY, moved: false, start: Object.fromEntries(ids.map(i => [i, { dx: effOf(i).dx || 0, dy: effOf(i).dy || 0 }])) };
  });
  ov.addEventListener('pointermove', e => {
    if (resize) {
      const r = resize, rect = $('canvas').getBoundingClientRect(), k = 1920 / rect.width / (lastReport?.global?.scale || 1);
      const sx = r.c.includes('e') ? 1 : -1, sy = r.c.includes('s') ? 1 : -1;
      const elr = elById(r.id);
      if (elr.type === 'image') { // pictures: proportional scale (about the centre; pictures that stand on the panel's bottom edge grow upwards and keep their feet)
        const m = elr.stand > 0 ? 1 : 2, w = r.b[2] + sx * (e.clientX - r.x0) * k * m, h = r.b[3] + sy * (e.clientY - r.y0) * k * m;
        const f = Math.max(0.1, Math.max(w / r.b[2], h / r.b[3]));
        ovFor(r.id).scale = Math.round(Math.min(4, r.k0 * f) * 1000) / 1000;
        r.moved = true; scheduleRedraw();
        return;
      }
      let w = Math.max(40, r.b[2] + sx * (e.clientX - r.x0) * k), h = Math.max(40, r.b[3] + sy * (e.clientY - r.y0) * k);
      const lock = (elById(r.id).lockAspect ?? state.lockAspect !== false) !== (e.altKey || e.shiftKey); // Shift / Alt flips the lock for this drag
      if (lock) { const f = Math.max(w / r.b[2], h / r.b[3]); w = r.b[2] * f; h = r.b[3] * f; } // the same growth in both directions (Alt = free)
      const left = sx === 1 ? r.b[0] : r.b[0] + r.b[2] - w, top = sy === 1 ? r.b[1] : r.b[1] + r.b[3] - h; // the opposite corner stays
      const base = elById(r.id).box, o = ovFor(r.id);
      o.w = Math.round(w / r.k0); o.h = Math.round(h / r.k0); o.dx = Math.round(left + w / 2 - base[0]); o.dy = Math.round(top + h / 2 - base[1]);
      r.moved = true; scheduleRedraw();
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) < 3) return;
    drag.moved = true;
    const rect = $('canvas').getBoundingClientRect();
    const C = lastReport?.content, cs = C && (drag.id !== 'photo' || C.photo) ? C.scale || 1 : 1;
    const k = 1920 / rect.width / ((lastReport?.global?.scale || 1) * cs); // screen px → template px
    const s0 = drag.start[drag.id], b = bench()?.items?.[drag.id] || {};
    let ndx = s0.dx + (e.clientX - drag.x0) * k, ndy = s0.dy + (e.clientY - drag.y0) * k;
    if (state.snap && !e.altKey) { ndx = LAY.snap(ndx, [0, b.dx || 0]); ndy = LAY.snap(ndy, [0, b.dy || 0]); }
    const ddx = Math.round(ndx) - s0.dx, ddy = Math.round(ndy) - s0.dy;
    for (const i of drag.ids) { const o = ovFor(i); o.dx = drag.start[i].dx + ddx; o.dy = drag.start[i].dy + ddy; }
    scheduleRedraw();
  });
  const end = () => { if (resize) { const m = resize.moved; resize = null; if (m) { saveState(); renderInspector(); renderLayoutState(); refreshExtraSizes(); } return; } if (!drag) return; const d = drag; drag = null; if (d.moved) { saveState(); renderInspector(); renderLayoutState(); } };
  ov.addEventListener('pointerup', end);
  ov.addEventListener('pointercancel', end);

  document.addEventListener('keydown', e => {
    if (!state.editMode || !selectedId) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') { selectElement(null); return; }
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const eff = effOf(selectedId), o = ovFor(selectedId);
    o.dx = (eff.dx || 0) + d[0]; o.dy = (eff.dy || 0) + d[1];
    update(false); saveState(); renderInspector();
  });

  const panel = $('layoutPanel');
  panel.addEventListener('change', e => {
    if (e.target.id === 'editMode') { state.editMode = e.target.checked; renderOverlay(); }
    if (e.target.id === 'snapOn') state.snap = e.target.checked;
    if (e.target.id === 'groupMove') state.groupMove = e.target.checked;
    if (e.target.id === 'cPhoto') { state.contentPhoto = e.target.checked; update(false); }
  });
  panel.addEventListener('input', e => {
    const id = e.target.id, v = e.target.value, n = parseFloat(v), has = v !== '' && Number.isFinite(n);
    const setKey = (o, key, val) => { if (val === undefined) delete o[key]; else o[key] = val; };
    if (['cX', 'cY', 'cS'].includes(id)) {
      const o = ovFor(LAY.CONTENT);
      setKey(o, { cX: 'dx', cY: 'dy', cS: 'scale' }[id], has ? (id === 'cS' ? n / 100 : n) : undefined);
      if (!Object.keys(o).length) delete overrides()[LAY.CONTENT];
    } else if (['gX', 'gY', 'gS'].includes(id)) {
      const o = ovFor(LAY.GLOBAL);
      setKey(o, { gX: 'dx', gY: 'dy', gS: 'scale' }[id], has ? (id === 'gS' ? n / 100 : n) : undefined);
      if (!Object.keys(o).length) delete overrides()[LAY.GLOBAL];
    } else if (['iW', 'iH'].includes(id) && selectedId) {
      const b = lastReport.boxes[selectedId], o = ovFor(selectedId), base = elById(selectedId).box, kk = effOf(selectedId).scale > 0 ? effOf(selectedId).scale : 1;
      let w = id === 'iW' ? n : b[2], h = id === 'iH' ? n : b[3];
      if (elById(selectedId).lockAspect ?? state.lockAspect !== false) { if (id === 'iW') h = w * b[3] / b[2]; else w = h * b[2] / b[3]; }
      o.w = Math.round(w / kk); o.h = Math.round(h / kk);
      o.dx = Math.round(b[0] + b[2] / 2 - base[0]); o.dy = Math.round(b[1] + b[3] / 2 - base[1]);
      renderInspector(); refreshExtraSizes();
    } else if (['iX', 'iY', 'iS'].includes(id) && selectedId) {
      const o = ovFor(selectedId), el = elById(selectedId);
      if (id === 'iX') setKey(o, 'dx', has ? n : undefined);
      else if (id === 'iY') setKey(o, 'dy', has ? n : undefined);
      else if (el.type === 'text') setKey(o, 'size', has ? n : undefined);
      else setKey(o, 'scale', has ? n / 100 : undefined);
    } else return;
    update(false); saveState();
  });
  panel.addEventListener('click', e => {
    const id = e.target.id, L = layoutsOf(tpl().id);
    if (id === 'benchSave') {
      const lay = LAY.extract(tpl(), bench(), overrides());
      L.benchmark = Object.keys(lay.items).length ? lay : null;
      LAY.dropLayoutKeys(overrides()); persistLayouts(); saveState(); update(true);
      toast(L.benchmark ? 'Elrendezés mentve alapként – minden új meccs ebből indul' : 'Nincs módosítás: az alap a PSD eredeti elrendezése');
    } else if (id === 'layDiscard') { LAY.dropLayoutKeys(overrides()); saveState(); update(true); }
    else if (id === 'benchClear') { L.benchmark = null; LAY.dropLayoutKeys(overrides()); persistLayouts(); saveState(); update(true); toast('Alap törölve: PSD eredeti elrendezés'); }
    else if (id === 'laySave') {
      const name = $('layName').value.trim() || `Elrendezés ${Object.keys(L.saved).length + 1}`;
      L.saved[name] = LAY.extract(tpl(), bench(), overrides()); persistLayouts(); renderLayoutPanel(); toast('Elrendezés mentve: ' + name);
    } else if (id === 'layLoad' && L.saved[$('layList').value]) {
      LAY.dropLayoutKeys(overrides()); LAY.applyToOverrides(overrides(), L.saved[$('layList').value], bench()); saveState(); update(true);
      toast('Betöltve: ' + $('layList').value + ' (nem mentett módosításként; „Mentés alapként” rögzíti)');
    } else if (id === 'layDel' && L.saved[$('layList').value]) {
      if (confirm('Törlöd a mentett elrendezést?')) { delete L.saved[$('layList').value]; persistLayouts(); renderLayoutPanel(); }
    } else if (id === 'iReset' && selectedId) {
      Object.assign(ovFor(selectedId), { dx: 0, dy: 0, size: 0, scale: 1, w: 0, h: 0 }); update(true); saveState();
    }
  });
}

// ───────────────────────── wiring ─────────────────────────
/** Switch between the NB I/A tabs and the Magyar Kupa entity: the selections of the two never mix (each keeps its own league, graphic and picks). */
async function setMode(mode) {
  if (mode === state.mode) return;
  modes[state.mode].league = state.league;
  state.mode = mode; state.sel = modes[mode].sel; state.template = modes[mode].template;
  for (const lg of ['men', 'women']) state.sel[lg] ||= {};
  if (!state.template[modes[mode].league]) state.template[modes[mode].league] = mode === 'cup' ? `cupdraw-${modes[mode].league}` : `intro-${modes[mode].league}`;
  selectedId = null;
  await switchLeague(modes[mode].league, true);
  saveState();
}
const syncTabs = () => document.querySelectorAll('.league-toggle button').forEach(b => YOUTH ? b.classList.toggle('on', b.dataset.comp === state.comp) : b.classList.toggle('on', b.dataset.mode ? isCup() : !isCup() && b.dataset.league === state.league));
async function pickYouthComp(code) {
  if (code === state.comp && store) return;
  await loadYouthComp(code);
  state.sel[state.league] = {}; selectedId = null; // team and game picks belong to the competition
  state.template[state.league] = (modeTemplates().some(t => t.id === state.template[state.league]) && state.template[state.league]) || modeTemplates()[0]?.id;
  await switchLeague(state.league, true);
  saveState();
}
async function switchLeague(lg, keep) {
  state.league = lg;
  // a template of the other league / mode cannot stay open: fall back to this mode's first graphic
  if (!modeTemplates().some(t => t.id === state.template[lg])) state.template[lg] = (modeTemplates()[0] || {}).id;
  syncTabs();
  await loadLeagueImages(lg);
  if (!keep) ensureSelection(); else ensureSelection();
  renderFreshness();
  renderImportState();
  renderTemplateList();
  await update(true);
}

function renderBaseOpacity() {
  const t = tpl();
  const v = state.baseOpacity === null ? t.panel.alpha : state.baseOpacity;
  $('baseOpacity').value = Math.round(v * 1000) / 10;
  $('baseOpacityVal').textContent = (Math.round(v * 1000) / 10).toFixed(1).replace('.', ',') + '%'
    + (state.baseOpacity === null ? ' (PSD)' : '');
}


// ───────────────────────── mobile: tabs, pinch zoom, share ─────────────────────────
const smallMQ = window.matchMedia('(max-width: 900px)');
/** View switch: 'auto' follows the screen width, 'mobile' / 'desktop' force a layout (kept in this browser). */
const viewMode = () => { try { const v = localStorage.getItem('nbia.view'); return v === 'mobile' || v === 'desktop' ? v : 'auto'; } catch { return 'auto'; } };
const mobileMQ = { get matches() { const v = viewMode(); return v === 'mobile' || (v === 'auto' && smallMQ.matches); } };
const VIEW_LABEL = { auto: 'Nézet: auto', mobile: 'Nézet: mobil', desktop: 'Nézet: asztali' };
function applyView(mode, reload = false) {
  try { if (mode === 'auto') localStorage.removeItem('nbia.view'); else localStorage.setItem('nbia.view', mode); } catch { /* storage unavailable */ }
  document.documentElement.dataset.view = mode;
  $('mobileCss').media = mode === 'mobile' ? 'all' : mode === 'desktop' ? 'not all' : '(max-width: 900px)';
  const vp = document.querySelector('meta[name=viewport]');
  vp.content = mode === 'desktop' ? 'width=1280' : 'width=device-width, initial-scale=1, viewport-fit=cover';
  $('viewSwitch').textContent = VIEW_LABEL[mode];
  if (reload) toast(`${VIEW_LABEL[mode]}${mode === 'desktop' ? ' – telefonon a teljes asztali elrendezés kicsinyítve jelenik meg' : ''}`);
}

const TABS = ['template', 'data', 'fields', 'layout', 'export'];
function setTab(name, scroll = true) {
  if (!TABS.includes(name)) name = 'template';
  state.tab = name;
  document.body.dataset.tab = name;
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'layout' && $('layoutBox')) $('layoutBox').open = true;
  try { sessionStorage.setItem('nbia.studio.tab', name); } catch { /* ignore */ }
  if (scroll && mobileMQ.matches) window.scrollTo({ top: 0 });
}

function setStageZoom(z) {
  const st = $('stage');
  state.stageZoom = Math.min(4, Math.max(1, z));
  st.style.setProperty('--z', state.stageZoom);
  st.classList.toggle('zoomed', state.stageZoom > 1.01);
}

function initMobile() {
  $('viewSwitch').textContent = VIEW_LABEL[viewMode()];
  $('viewSwitch').onclick = () => applyView({ auto: 'mobile', mobile: 'desktop', desktop: 'auto' }[viewMode()], true);
  let tab = 'template';
  try { tab = sessionStorage.getItem('nbia.studio.tab') || tab; } catch { /* ignore */ }
  setTab(tab, false);
  $('tabbar').onclick = e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); };
  // the sticky warning line sits right under the preview, whatever its height
  const st = $('stage');
  const sync = () => document.documentElement.style.setProperty('--stage-h', `${st.getBoundingClientRect().height}px`);
  if (window.ResizeObserver) new ResizeObserver(sync).observe(st); else sync();
  // pinch to zoom the preview, double tap toggles; one finger pans the zoomed preview (native scrolling)
  let pinch = null, lastTap = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  st.addEventListener('touchstart', e => {
    if (e.touches.length === 2) { pinch = { d: dist(e.touches), z: state.stageZoom || 1 }; }
    else if (e.touches.length === 1 && !state.editMode) {
      const now = performance.now(); // monotonic: not affected by clock changes
      if (now - lastTap < 300) { setStageZoom((state.stageZoom || 1) > 1.2 ? 1 : 2.5); e.preventDefault(); }
      lastTap = now;
    }
  }, { passive: false });
  st.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [cx, cy] = mid(e.touches), r = st.getBoundingClientRect();
    const fx = (st.scrollLeft + cx - r.left) / st.scrollWidth, fy = (st.scrollTop + cy - r.top) / st.scrollHeight;
    setStageZoom(pinch.z * dist(e.touches) / pinch.d);
    st.scrollLeft = fx * st.scrollWidth - (cx - r.left);
    st.scrollTop = fy * st.scrollHeight - (cy - r.top);
  }, { passive: false });
  st.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });
  // share sheet (phones / tablets that can share files)
  try {
    const probe = new File([new Blob(['x'])], 'a.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [probe] }) && window.matchMedia('(pointer: coarse)').matches) $('shareBtn').hidden = false;
  } catch { /* no file sharing */ }
  $('shareBtn').onclick = sharePng;
}

function applyZoom() {
  document.querySelectorAll('[data-zoom]').forEach(b => b.classList.toggle('on', b.dataset.zoom === state.zoom));
  $('stage').classList.toggle('actual', state.zoom === '1');
}

async function main() {
  if (YOUTH) { // the competition picker replaces the men / women toggle: boys and girls are separate competitions
    document.title = 'Utánpótlás Grafika Stúdió';
    const brand = document.querySelector('.brand'); if (brand) brand.innerHTML = 'Utánpótlás <b>Grafika Stúdió</b>';
    YC ||= { cfg: await jfetch('../data/youth_competitions.json'), logos: await jfetch('../data/youth_logos.json').catch(() => ({})) };
    $('quickCup').style.display = 'none'; // the cup / European game form is an NB I/A feature
    document.querySelector('.league-toggle').innerHTML = YC.cfg.competitions.map(c => `<button data-comp="${c.code}" role="tab" title="${c.name}" style="--cc:${c.color}">${c.label}</button>`).join('');
    document.querySelectorAll('.league-toggle button').forEach(b => b.onclick = () => pickYouthComp(b.dataset.comp));
  } else
  document.querySelectorAll('.league-toggle button').forEach(b => b.onclick = () => (b.dataset.mode ? setMode(b.dataset.mode) : isCup() ? setMode('nb').then(() => switchLeague(b.dataset.league)) : switchLeague(b.dataset.league)));
  $('templateList').onclick = async e => { const b = e.target.closest('button'); if (!b) return; state.template[state.league] = b.dataset.id; ensureSelection(); await ensurePrevGame(); renderTemplateList(); update(true); if (mobileMQ.matches) setTab('data'); };
  $('fields').addEventListener('input', onFieldEvent);
  $('fields').addEventListener('change', onFieldEvent);
  $('fields').addEventListener('click', e => { if (e.target.classList.contains('reset')) onFieldEvent(e); });
  $('onlyMissing').onchange = () => update(true);
  $('resetAll').onclick = () => { if (confirm('Törlöd ennek a sablonnak minden kézi felülírását?')) { state.overrides[ovKey()] = {}; update(true); } };
  $('exportBtn').onclick = exportPng;
  $('pkgItems').innerHTML = packageItemsHtml();
  $('pkgBtn').onclick = exportPackage;
  initMobile();
  try { const r = await fetch('players/index.json', { cache: 'no-store' }); if (r.ok) photoIds = new Set((await r.json()).ids); } catch { /* no photos downloaded */ }
  $('checker').onchange = e => $('stage').classList.toggle('checker', e.target.checked);
  // the broadcast's score bug: which one (setting) and the preview-only guide of its zone
  $('bugMode').value = ['auto', 'large', 'small', 'off'].includes(bugMode) ? bugMode : 'auto';
  $('bugMode').onchange = e => { bugMode = e.target.value; lsSet(BUG_KEY, bugMode); update(true); };
  $('zoneToggle').checked = lsGet('nbia.studio.zoneGuide.v1', true) !== false;
  $('zoneToggle').onchange = e => { lsSet('nbia.studio.zoneGuide.v1', e.target.checked); applyZoneGuide(); };
  $('fields').addEventListener('click', e => {
    const id = e.target.id;
    if (id !== 'eqNames' && id !== 'eqRanks') return;
    const ids = id === 'eqNames' ? ['home.name', 'away.name'] : ['home.rank', 'away.rank'];
    const els = tpl().elements.filter(x => ids.includes(x.id));
    const sizes = els.map(x => lastReport?.sizes?.[x.id] ?? x.size);
    const target = Math.round(Math.min(...sizes) * 10) / 10;
    for (const x of els) (overrides()[x.id] ||= {}).size = target;
    update(true);
    toast(`Egyforma méret: ${target} px`);
  });
  $('showRef').onchange = () => update(false);
  $('baseOpacity').oninput = e => { state.baseOpacity = +e.target.value / 100; renderBaseOpacity(); update(false); };
  $('baseOpacityPsd').onclick = () => { state.baseOpacity = null; renderBaseOpacity(); update(false); };
  document.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => { state.zoom = b.dataset.zoom; applyZoom(); saveState(); });
  $('savePreset').onclick = savePreset;
  $('presetList').onclick = e => {
    const list = lsGet(LS.presets, []);
    if (e.target.dataset.load) loadPreset(list[+e.target.dataset.load]);
    if (e.target.dataset.del && confirm('Törlöd a mentett beállítást?')) { list.splice(+e.target.dataset.del, 1); lsSet(LS.presets, list); renderPresets(); }
  };
  $('exportPresets').onclick = () => {
    const blob = new Blob([JSON.stringify({ presets: lsGet(LS.presets, []), venues: lsGet(LS.venues, {}), layouts: state.layouts }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'grafika-studio-beallitasok.json'; a.click();
  };
  $('importPresets').onchange = async e => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      const list = lsGet(LS.presets, []);
      for (const p of j.presets || []) { const i = list.findIndex(x => x.name === p.name); if (i >= 0) list[i] = p; else list.push(p); }
      lsSet(LS.presets, list);
      lsSet(LS.venues, { ...lsGet(LS.venues, {}), ...(j.venues || {}) });
      if (j.layouts) { state.layouts = { ...state.layouts, ...j.layouts }; persistLayouts(); }
      renderPresets(); toast(`${(j.presets || []).length} beállítás importálva`);
    } catch (err) { toast('Hibás fájl: ' + err.message); }
    e.target.value = '';
  };
  $('excelFile').onchange = async e => {
    const files = [...e.target.files];
    pendingImports = [];
    for (const f of files) {
      try {
        const parsed = await readFile(f);
        const d = detectLeague(parsed, state.league);
        pendingImports.push({ file: { name: f.name, modified: parsed.modified }, league: d.league, certain: d.certain, imp: importWorkbook(parsed, d.league) });
      } catch (err) {
        pendingImports.push({ file: { name: f.name }, league: state.league, certain: false, imp: { report: [{ sheet: f.name, status: 'hiba', note: err.message }], teamCount: 0, playerTeamCount: 0, playerCount: 0, cupCount: 0, cups: [], scaled: [], unmatched: [], ignoredColumns: [] } });
      }
    }
    if (files.length) previewImports();
    e.target.value = '';
  };
  $('pasteRead').onclick = () => {
    const text = $('pasteBox').value;
    if (!text.trim()) { toast('Előbb illessz be szöveget.'); return; }
    const now = new Date();
    const p = parseEredmenyekText(text, now);
    const d = detectLeague(p.workbook, state.league);
    const imp = importWorkbook(p.workbook, d.league);
    imp.notes = [];
    for (const k of p.skipped) imp.notes.push(`${k.n} „${k.name}” mérkőzés kihagyva: az NB I/A meccsek már a dashboard adataiban vannak.`);
    if (p.unparsed) imp.notes.push(`${p.unparsed} sort nem tudtam értelmezni (kihagyva).`);
    if (!p.gamesFound) imp.notes.push('Nem találtam mérkőzést a szövegben. A „Meccsek” fülről másolt szöveg kell, dátum + két csapatnév soronként.');
    pendingImports = [{ file: { name: 'Beillesztett szöveg (eredmenyek.com)', modified: now.toISOString() }, league: d.league, certain: d.certain, imp }];
    previewImports();
  };
  wireLayoutEditor();
  initSplitter();
  const lb = $('layoutBox'); // remember whether the layout box was open
  lb.open = !!lsGet('nbia.studio.layoutOpen', false);
  lb.addEventListener('toggle', () => lsSet('nbia.studio.layoutOpen', lb.open));
  $('quickCup').onclick = async () => {
    const lg = state.league;
    if (!['results', 'schedule', 'resultrows'].includes(tpl().type)) state.template[lg] = `schedule-${lg}`;
    sel().addOpen = true;
    renderTemplateList();
    await update(true);
    const box = $('addGame');
    if (box) { box.open = true; box.scrollIntoView({ block: 'center' }); $('agOpp')?.focus(); }
  };
  for (const [id, part] of [['excelOnTeam', 'Team'], ['excelOnPlayers', 'Players'], ['excelOnCups', 'Cups']]) {
    $(id).onchange = e => { store.setExcelPart(state.league, part, e.target.checked); persistExcel(); renderImportState(); renderFreshness(); update(true); };
  }
  $('excelClear').onclick = () => { if (confirm('Törlöd a feltöltött Excel adatokat ennél a bajnokságnál?')) { store.setExcel(state.league, null); persistExcel(); renderImportState(); renderFreshness(); update(true); } };
  $('stage').classList.add('checker');
  applyZoom();
  renderPresets();

  try { fontsOk = await loadFonts('fonts/'); } catch (err) { fontsOk = false; }
  try { outlines = logoOutlines(await (await fetch('logos/logos.json')).json()); } catch { outlines = {}; }
  if (!fontsOk) toast('A League Gothic betűtípus nem tölthető be – az exportálás le van tiltva.');
  if (YOUTH) await loadYouthComp(state.comp);
  else store = await loadDashboard(async f => {
    const r = await fetch(`../data/${f}?v=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
  if (store.unresolved.length) console.warn('Unresolved team names', store.unresolved);
  restoreExcel();
  window.__studio = { state, store, images, selectElement, renderPackageItems: () => { $('pkgItems').innerHTML = packageItemsHtml(); }, setTab, setStageZoom, applyView, viewMode, render: () => update(true), current: () => current, report: () => lastReport, fontsOk: () => fontsOk };
  await switchLeague(state.league, true);
  document.body.dataset.ready = '1';
}

main();
