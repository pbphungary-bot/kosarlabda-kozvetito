// OBS browser source: renders ONE live graphic of ONE game on a transparent 1920x1080 canvas and keeps it up to date by itself.
// Everything comes from the link (see overlay-params.js); a reload (OBS "refresh cache of current page") simply starts over with the same link.
// Nothing is ever drawn when there is no data yet or the feed fails: the last good picture stays (never an error text on air). &debug=1 shows a status line.
import { loadDashboard } from './data.js';
import { loadFonts, render, logoOutlines } from './engine.js';
import { CLUBS, clubIdStrict } from './clubs.js';
import { parseGame, decodeFeed, feedProblem, applyOfficialNames, needsOfficialNames, nextAutoPlayer } from './live.js';
import { templateById, LIVE_BUILDERS, LIVE_TEAM_BUILDERS, LIVE_LEADER_BUILDERS, liveKeys, liveTeamKeys, liveCorner, bugSizeOf, liveXTpl, liveStartTemplate, liveCourtTemplate, courtNameSize, courtFitPlace, liveScoreTemplate, liveBoxTemplate, BUG } from './templates.js';
import { bindLiveStat, bindLiveTeam, bindLiveLeaders, bindLiveX, bindLiveStart, bindLiveCourt, courtLongestName, bindLiveScore, startPoints, bindLiveBox, boxPlayers, normHex } from './binders.js';
import { X_STATS, xVisibleKeys, xGameFor } from './statbuilt.js';
import { parseOverlay, normOnAir, withDefaults } from './overlay-params.js';
import { imageUrl } from './image-urls.js';
import { replayAt } from './replay.js';
import { drawCornerFrame } from './corner-draw.js';
import { CORNER_DEFAULTS, timeline } from './corner-anim.js';
import { fixStyles } from './textstyle.js';

const P = parseOverlay(location.search);
const canvas = document.getElementById('c'), dbg = document.getElementById('dbg');
const images = {};
let lastXKeys = ''; // test hook: the rows of the last advanced-stats picture
let lastKeys = ''; // test hook: the ticked team-comparison rows of the last picture
let xGame = undefined, xGames = null, xMatches = null; // advanced stats: the FullField game of this link (undefined = not looked up yet, null = not listed)
let globalHidden = []; // advanced-stat rows the owner switched off for everybody (server /live-config hiddenX)
let globalLogos = {}; // the owner's partner logo of EACH graphic (server /live-config logo[graphic]: on, kind 'tippmix' | 'trio', x / y = middle, w = width in px); a graphic without its own setting has no logo
let globalCourt = { on: false }; // the Tippmix logo in the centre circle of the court (server /live-config courtLogo: on, opacity 10–100, white = the whole circle white)
let courtMidImg = null; // loaded once
const courtMidNow = () => (globalCourt.on && courtMidImg ? { img: courtMidImg, opacity: globalCourt.opacity, white: globalCourt.white === true } : null);
async function loadCourtMid() { if (!globalCourt.on || courtMidImg) return; courtMidImg = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = LOGO_SRC.tippmix; }); }
const logoNow = () => globalLogos[onAir.graphic] || { on: false };
let globalBox = {}; // Statisztika colours (server /live-config boxStyle: on, off, shadow, head, line)
let globalBg = 'color'; // the owner's global court background ('color' | 'bw', server /live-config)
let globalLook = null, globalDefaults = {}, // the owner's default ticks (server /live-config): used for every tick list a game has none of
   drawnKey = '', drawCount = 0, store = null, outlines = {}, photoIds = new Set(), lastText = null, dirty = false, status = 'indul…', officialNames = null, namesTried = 0;
// What is on air: a link with &g=… shows that one graphic (old direct links); the fixed link of a game (no &g) follows what the builder put on air on the server (/live-state).
let onAir = P.fixed ? { graphic: P.graphic, live: P.live } : { graphic: P.show || 'off', live: {} }, stateRev = -1;
// The look of the team comparison is ONE global setting of the server (/live-config, only the owner changes it); a look saved in a game's state or typed in an old link is ignored while the server answers.
const lookNow = () => globalLook ?? (P.fixed ? P.live.teamLook : undefined);
const ownGraphic = a => (P.show ? { ...a, graphic: P.show } : a); // a category link ignores which graphic the builder has on air (the settings still follow it)
const say = s => { status = s; if (P.debug) { dbg.style.display = 'block'; dbg.textContent = `${P.game || '—'} · ${onAir.graphic} · ${s}`; } };

function loadImage(key, url) {
  if (images[key]) return Promise.resolve(images[key]);
  return new Promise(resolve => {
    const img = new Image(), giveUp = setTimeout(() => resolve(null), 8000); // a picture that never answers must not freeze the whole overlay (it is asked again at the next redraw)
    img.onload = () => { clearTimeout(giveUp); images[key] = img; resolve(img); };
    img.onerror = () => { clearTimeout(giveUp); resolve(null); };
    img.src = url;
  });
}
async function ensureImages(t, values) {
  const jobs = [];
  for (const el of t.elements) if (el.texture && !images['tex/' + el.texture]) jobs.push(loadImage('tex/' + el.texture, el.texture));
  for (const v of Object.values(values)) {
    const k = v?.src;
    if (typeof k === 'string' && !images[k]) { const u = imageUrl(k); if (u) jobs.push(loadImage(k, u)); }
  }
  await Promise.all(jobs);
}

/** The template for this link: the ticked statistics decide its geometry, as in the studio. */
function buildTemplate(game) {
  if (onAir.graphic === 'livestart') { const h0 = game.teams.home, id0 = clubIdStrict(P.league, h0.short) || clubIdStrict(P.league, h0.name); startSize = id0 ? bugSizeOf(P.league, id0) : 'large'; return liveStartTemplate(P.league, startSize, startPoints(game, withDefaults(onAir.live, globalDefaults))); } // Kezdő 5: placed like the player insert (the host club decides the score bug)
  if (onAir.graphic === 'livebox') { const hb = game.teams.home, idb = clubIdStrict(P.league, hb.short) || clubIdStrict(P.league, hb.name); boxZone = BUG[idb ? bugSizeOf(P.league, idb) : 'large'].zone; } // the box is kept out of the broadcaster's score bug (owner 2026-12-31): the large bug of Falco / ETO reaches into it, like in the studio
  if (onAir.graphic === 'livebox') return liveBoxTemplate(P.league, boxPlayers(game, 'home').length, boxPlayers(game, 'away').length, { shadow: normHex(globalBox.shadow) || undefined, head: normHex(globalBox.head) || undefined }); // the full box score: the row counts decide the height
  if (onAir.graphic === 'livescore') return liveScoreTemplate(P.league, { mode: onAir.live.scoreMode }); // the small score bug's place (no clock)
  if (onAir.graphic === 'livecourt') { const o = onAir.live; return liveCourtTemplate(P.league, { mode: o.courtMode, scale: o.courtScale, logos: o.courtLogos, nameSize: courtNameSize(courtLongestName(store, P.league, game, o), o.courtScale?.name) }); }
  const t = templateById(`${onAir.graphic}-${P.league}`), L = withDefaults(onAir.live, globalDefaults);
  if (onAir.graphic === 'liveleaders') return LIVE_LEADER_BUILDERS[t.id](liveKeys(L.leaderStats), { round: L.leaderRound === true });
  if (onAir.graphic === 'liveteam') { lastKeys = liveTeamKeys(L.teamStats).join(); return LIVE_TEAM_BUILDERS[t.id](liveTeamKeys(L.teamStats), lookNow()); }
  const h = game.teams.home, homeId = clubIdStrict(P.league, h.short) || clubIdStrict(P.league, h.name); // which score bug the broadcast carries (the host club decides)
  return LIVE_BUILDERS[t.id](liveKeys(Array.isArray(L.stats) && L.stats.length ? L.stats : L.variant), liveCorner(L.corner), homeId ? bugSizeOf(P.league, homeId) : 'large');
}
let boxZone = null; // Statisztika: the score bug zone of the host club's broadcast (fitted by the engine)
let startSize = 'large'; // Kezdő 5: which score bug the host club carries (set when the template is built)
let autoState = null, autoWaiting = false; // last-scorer mode of the single-player graphic: who is shown and since when (page memory only; a reload starts from the manual player)
function bind(game) {
  const sel = { ...withDefaults(onAir.live, globalDefaults), teamLook: lookNow(), fetchedAt: '' }, lg = P.league;
  if (onAir.graphic === 'livestat' && sel.auto) {
    ({ state: autoState, waiting: autoWaiting } = nextAutoPlayer(autoState, game.lastScore, Date.now()));
    if (autoState) { sel.player = autoState.code; sel.side = autoState.side; }
  } else { autoState = null; autoWaiting = false; }
  if (onAir.graphic === 'livebox') return bindLiveBox(store, lg, game, { ...sel, boxOn: globalBox.on, boxOff: globalBox.off, boxLine: globalBox.line });
  if (onAir.graphic === 'livescore') return bindLiveScore(store, lg, game, sel);
  if (onAir.graphic === 'livecourt') return bindLiveCourt(store, lg, game, sel, photoIds);
  if (onAir.graphic === 'livestart') return bindLiveStart(store, lg, game, sel, photoIds, startSize);
  return onAir.graphic === 'liveleaders' ? bindLiveLeaders(store, lg, game, sel, photoIds) : onAir.graphic === 'liveteam' ? bindLiveTeam(store, lg, game, sel) : bindLiveStat(store, lg, game, sel, photoIds);
}

/** The owner's partner logo, drawn on top of whatever live graphic is on air (never when nothing is on air); the picture is loaded once per kind. */
const LOGO_SRC = { tippmix: 'assets/partners/board/tippmix.png', trio: 'templates/playercompare-men/strip.png' }, logoImgs = {};
async function paintLogo() {
  const L = logoNow(); if (!L || !L.on || onAir.graphic === 'off') return;
  const src = LOGO_SRC[L.kind] || LOGO_SRC.tippmix;
  if (!logoImgs[src]) logoImgs[src] = new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  const im = await logoImgs[src]; if (!im) return;
  const w = L.w, h = w * im.naturalHeight / im.naturalWidth, ctx = canvas.getContext('2d');
  ctx.drawImage(im, L.x - w / 2, L.y - h / 2, w, h);
}
function clearCanvas() { const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
async function draw(text) {
  if (onAir.graphic === 'off') { clearCanvas(); return say('nincs adásban (az átlátszó kép marad)'); }
  const feed = decodeFeed(text);
  if (feedProblem(text) || !feed) throw new Error('a hírcsatorna válasza nem értelmezhető');
  const game = parseGame(feed, P.game);
  if (!game) throw new Error('a meccs nincs a hírcsatornában');
  applyOfficialNames(game, officialNames); // ő / ű that the feed lost: the official spelling from mkosz.hu (by player number)
  if (!officialNames && needsOfficialNames(game)) loadOfficialNames();
  const t = buildTemplate(game), auto = bind(game), values = {};
  for (const el of t.elements) {
    const x = { ...(auto[el.id] || (el.defaultText ? { text: el.defaultText } : {})) };
    if (el.runs && !x.runs && x.text !== undefined) x.runs = [{ text: x.text }];
    values[el.id] = x;
  }
  await ensureImages(t, values); await loadCourtMid();
  if (onAir.graphic === 'livecourt') { // the whole court graphic is drawn smaller in a corner (default 80 %, top left) so the broadcast's score bug stays visible
    const off = document.createElement('canvas'), pl = courtFitPlace(onAir.live.courtFit);
    render(off, t, values, { background: null, images, outlines, baseOpacity: null, safeZone: null, courtBW: globalBg === 'bw', courtMid: courtMidNow() });
    canvas.width = off.width; canvas.height = off.height; const cx = canvas.getContext('2d'); cx.clearRect(0, 0, canvas.width, canvas.height); cx.imageSmoothingQuality = 'high'; cx.drawImage(off, pl.x, pl.y, off.width * pl.k, off.height * pl.k);
  } else render(canvas, t, values, { background: null, images, outlines, baseOpacity: null, safeZone: onAir.graphic === 'livebox' ? boxZone : null, courtBW: globalBg === 'bw', courtMid: courtMidNow() });
  await paintLogo();
  drawnKey = `${onAir.graphic}|${lookNow() || ''}${globalBg === 'bw' ? '|bw' : ''}${logoNow().on ? '|logo' : ''}`; drawCount++; // what is on the canvas now (test hook)
  say(`${game.teams.home.short} ${game.score.home}–${game.score.away} ${game.teams.away.short}`);
}

// ───────── the corner box (QR code …) beside the advanced statistics (owner 2026-12-19) ─────────
// ONE global setting of the server (/live-config cornerX, saved from corner.html with the admin key): while the advanced stat is on air the box
// comes in with the corner insert's motion (headline wipes in, the panel unrolls), stays open as long as the stat is up, and rolls up when it leaves.
let globalCornerX = null, cxHidden = false, cxCfg = null, cx = { phase: 'closed', since: 0, key: '' };
const cxCanvas = document.getElementById('cx'), cxImgs = new Map();
function cxPic(src) {
  if (!src) return null;
  let im = cxImgs.get(src);
  if (!im) { im = new Image(); im.src = src; cxImgs.set(src, im); im.onload = () => { cx.key = ''; }; }
  return im.complete && im.naturalWidth ? im : null;
}
function setCornerX(v) {
  if (JSON.stringify(v || null) === JSON.stringify(globalCornerX)) return;
  globalCornerX = v || null; cx.key = '';
  if (!globalCornerX) { cxCfg = null; return; }
  const d = JSON.parse(JSON.stringify(CORNER_DEFAULTS)), s = globalCornerX;
  cxCfg = fixStyles({ ...d, ...s, outW: 1920, outH: 1080, title: { ...d.title, ...(s.title || {}) }, content: { ...d.content, ...(s.content || {}), kind: s.content?.kind === 'image' ? 'image' : 'qr' }, fill: { ...d.fill, ...(s.fill || {}) } });
}
function cxFrame(now) {
  const want = !!cxCfg && !cxHidden && onAir.graphic === 'livex' && drawnKey.startsWith('livex');
  if (want && (cx.phase === 'closed' || cx.phase === 'out')) { cx.phase = 'in'; cx.since = now; cx.key = ''; }
  else if (!want && (cx.phase === 'in' || cx.phase === 'open')) { cx.phase = cxCfg ? 'out' : 'closed'; cx.since = now; cx.key = ''; }
  let time = 0;
  if (cx.phase !== 'closed') {
    const tl = timeline(cxCfg || CORNER_DEFAULTS), el = (now - cx.since) / 1000;
    if (cx.phase === 'in') { time = el; if (el >= tl.showStart) { cx.phase = 'open'; time = tl.showStart; } }
    else if (cx.phase === 'open') time = tl.showStart;
    else { time = tl.showEnd + el; if (time >= tl.outEnd) { cx.phase = 'closed'; cx.key = ''; } }
  }
  const key = cx.phase === 'closed' ? 'closed' : cx.phase === 'open' ? 'open' : time.toFixed(3);
  if (key !== cx.key && cxCfg) {
    cx.key = key;
    if (cx.phase === 'closed') cxCanvas.getContext('2d').clearRect(0, 0, cxCanvas.width, cxCanvas.height);
    else drawCornerFrame(cxCanvas, time, cxCfg, null, { pic: cxPic, videoImage: () => null });
  } else if (!cxCfg && cx.key !== 'none') { cx.key = 'none'; cxCanvas.getContext('2d').clearRect(0, 0, cxCanvas.width, cxCanvas.height); }
  requestAnimationFrame(cxFrame);
}

/** The official spelling of the names (mkosz.hu match page, relayed by the server); asked only when the feed has a "?" in a name, at most once a minute until it works. */
async function loadOfficialNames() {
  if (officialNames || Date.now() - namesTried < 60000) return;
  namesTried = Date.now();
  try {
    const r = await fetch(new URL(`../mkosz?game=${P.game}${P.token ? '&token=' + encodeURIComponent(P.token) : ''}`, location.href), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    officialNames = (await r.json()).names || {};
    dirty = true; // draw again with the right letters
  } catch (e) { console.warn('official names', e); }
}

/** The builder's choice of this game from the server: when it changed, the overlay switches by itself (no change in OBS needed). */
async function pollState() {
  const r = await fetch(new URL(`../live-state?game=${P.game}${P.token ? '&token=' + encodeURIComponent(P.token) : ''}`, location.href), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs a linkben' : `a kiszolgáló ${r.status}`);
  const j = await r.json();
  if (j.rev !== stateRev) { stateRev = j.rev; onAir = ownGraphic(normOnAir(j.state)); dirty = true; if (onAir.graphic === 'off') { clearCanvas(); say('nincs adásban (az átlátszó kép marad)'); } else await pollFeed(); }
}
/** The owner's global look: when it changed, redraw with the next feed answer; a failing answer keeps the last look (and the last good picture). */
async function pollConfig() {
  const r = await fetch(new URL(`../live-config${P.token ? '?token=' + encodeURIComponent(P.token) : ''}`, location.href), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs a linkben' : `a kiszolgáló ${r.status}`);
  const j = await r.json();
  const d = j.defaults && typeof j.defaults === 'object' ? j.defaults : {}, dKey = JSON.stringify(d);
  const bg = j.background === 'bw' ? 'bw' : 'color', hid = Array.isArray(j.hiddenX) ? j.hiddenX : [];
  const logo = j.logo && typeof j.logo === 'object' ? j.logo : {};
  setCornerX(j.cornerX); cxHidden = j.cornerXHidden === true;
  const cl = j.courtLogo && typeof j.courtLogo === 'object' ? j.courtLogo : { on: false };
  if (JSON.stringify(cl) !== JSON.stringify(globalCourt)) { globalCourt = cl; dirty = true; }
  const bx = j.boxStyle && typeof j.boxStyle === 'object' ? j.boxStyle : {};
  if ((typeof j.look === 'string' && j.look !== globalLook) || dKey !== JSON.stringify(globalDefaults) || bg !== globalBg || JSON.stringify(hid) !== JSON.stringify(globalHidden) || JSON.stringify(logo) !== JSON.stringify(globalLogos) || JSON.stringify(bx) !== JSON.stringify(globalBox)) { globalBox = bx; if (typeof j.look === 'string') globalLook = j.look; globalDefaults = d; globalBg = bg; globalHidden = hid; globalLogos = logo; dirty = true; if (onAir.graphic !== 'off') await pollFeed(); }
}
/** Advanced stats (statbuilt): the server relays and caches the game's JSON (/stat, at most one upstream request per 5 s); the same redraw rules as the feed. */
async function pollStat() {
  if (xGame === undefined) {
    const get = async f => { const r = await fetch(`../data/${f}?v=${Math.floor(Date.now() / 600000)}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    [xGames, xMatches] = await Promise.all([get('statbuilt_games.json'), get(`${P.league}.json`).then(j => j.matches)]);
    xGame = xGameFor(P.game, xMatches, xGames, P.league);
  }
  if (!xGame) throw new Error('ez a meccs nincs a haladó statisztika meccslistájában');
  const r = await fetch(new URL(`../stat?gid=${xGame.gid}${P.token ? '&token=' + encodeURIComponent(P.token) : ''}`, location.href), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó token a linkben' : `a statisztikai forrás nem érhető el (${r.status}${r.status === 424 ? ': ' + (await r.text()).slice(0, 120) : ''})`);
  const text = await r.text();
  if (text !== lastText || dirty) { dirty = false; lastText = text; await drawX(text); }
}
async function drawX(text) {
  let x = JSON.parse(text); const real = x;
  if (P.at !== null) x = replayAt(x, P.at) || x; // test replay (`&at=25`): a FINISHED game as if it were live at that minute; anything else is left as it is
  const sel = { ...withDefaults(onAir.live, globalDefaults), teamLook: lookNow(), fetchedAt: '', xHidden: globalHidden };
  lastXKeys = xVisibleKeys(sel.xStats, globalHidden).join();
  const t = liveXTpl(P.league, xVisibleKeys(sel.xStats, globalHidden), lookNow(), X_STATS), auto = bindLiveX(store, P.league, x, sel, xGame.names), values = {};
  for (const el of t.elements) {
    const v = { ...(auto[el.id] || (el.defaultText ? { text: el.defaultText } : {})) };
    if (el.runs && !v.runs && v.text !== undefined) v.runs = [{ text: v.text }];
    values[el.id] = v;
  }
  await ensureImages(t, values); await loadCourtMid();
  render(canvas, t, values, { background: null, images, outlines, baseOpacity: null, safeZone: null, courtBW: globalBg === 'bw', courtMid: courtMidNow() });
  await paintLogo();
  drawnKey = `livex|${lookNow() || ''}${globalBg === 'bw' ? '|bw' : ''}${logoNow().on ? '|logo' : ''}`; drawCount++;
  say(`${x.info?.teams?.h?.abbreviation || ''} ${x.state?.h}–${x.state?.a} ${x.info?.teams?.a?.abbreviation || ''}${x !== real ? ` (visszajátszás: ${P.at}. perc)` : ''}`);
}
async function pollFeed() {
  if (onAir.graphic === 'off') return; // nothing on air: the feed is not even asked
  if (onAir.graphic === 'livex') return pollStat();
  const url = new URL(`../live?game=${P.game}&kind=full${P.token ? '&token=' + encodeURIComponent(P.token) : ''}`, location.href);
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó token a linkben' : `a kiszolgáló ${r.status}`);
  const text = await r.text();
  if (text !== lastText || dirty || autoWaiting) { dirty = false; lastText = text; await draw(text); } // unchanged feed and choice → nothing to redraw (a queued last scorer is re-checked on every tick)
}
// two independent timers (no clock arithmetic): the feed every `refresh` seconds, the builder's choice every 1.5 s (fixed link only); an error keeps the last good picture
let lastRun = Date.now(); // the last time ANY poll run ended (well or badly): a server outage keeps it fresh (the last good picture stays), a frozen page does not
const guarded = fn => { let busy = false, since = 0; return async () => { if (busy && Date.now() - since < 20000) return; busy = true; since = Date.now(); /* a run that hangs for 20 s is abandoned (OBS stayed stuck until the source was reloaded) */ try { await fn(); } catch (e) { say(`hiba: ${e.message} (az utolsó jó kép marad)`); console.warn('overlay', e); } finally { busy = false; lastRun = Date.now(); } }; };
/** Self-heal (owner 2026-12-20: the Statisztika source stayed stuck until OBS Properties was clicked): when no poll run has ended for a long time while the page is
 *  visible, the page is frozen – reload it, exactly what Properties does. Never during a server outage (failing runs still end), at most once a minute. */
const STUCK_MS = () => Math.max(45000, P.refresh * 3000 + 15000);
const isStuck = (now, last = lastRun, limit = STUCK_MS()) => now - last > limit;
function watchdog(now = Date.now(), dry = false) {
  if (document.visibilityState === 'hidden' || !isStuck(now)) return false;
  if (dry) return true;
  try { if (now - Number(sessionStorage.getItem('nbia.overlay.reload') || 0) < 60000) return false; sessionStorage.setItem('nbia.overlay.reload', String(now)); } catch { /* no storage: reload anyway */ }
  location.reload(); return true;
}
const tickFeed = guarded(pollFeed), tickState = guarded(pollState), tickConfig = guarded(pollConfig);

async function main() {
  if (!P.game) return say('hiányzik a meccs a linkből (?game=whun_135563)');
  try {
    await loadFonts('fonts/');
    store = await loadDashboard(async f => { const r = await fetch(`../data/${f}?v=${Math.floor(Date.now() / 600000)}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    try { outlines = logoOutlines(await (await fetch('logos/logos.json')).json()); } catch { outlines = {}; }
    try { const r = await fetch('players/index.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (r.ok) photoIds = new Set((await r.json()).ids); } catch { /* no photos */ }
    await Promise.all(Object.keys(CLUBS[P.league]).map(id => loadImage(`${P.league}/${id}`, `logos/${P.league}/${id}.png`)));
  } catch (e) { say(`indítási hiba: ${e.message}`); }
  document.body.dataset.ready = '1'; requestAnimationFrame(cxFrame);
  await tickConfig();
  if (!P.fixed) await tickState();
  await tickFeed();
  if (!P.fixed) setInterval(tickState, 1500);
  setInterval(tickConfig, 1500);
  setInterval(tickFeed, P.refresh * 1000);
  setInterval(() => watchdog(), 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastRun = Date.now(); dirty = true; if (!P.fixed) tickState(); tickConfig(); tickFeed(); } }); // shown again (OBS scene / source switched on): ask everything at once, do not wait for throttled timers
}
main();
window.__overlay = { stuck: (ms = 120000) => watchdog(Date.now() + ms, true), cornerX: () => ({ phase: cx.phase, set: !!cxCfg, hidden: cxHidden }), params: P, status: () => status, onAir: () => onAir, drawn: () => drawnKey, draws: () => drawCount, keys: () => lastKeys, xKeys: () => lastXKeys, auto: () => (autoState ? autoState.code : null), names: () => ({ Halasy: officialNames?.['201536'] }) }; // names(): test hook
