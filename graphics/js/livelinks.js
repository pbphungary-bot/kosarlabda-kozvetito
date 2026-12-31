// The live builder (adásvezérlő): pick the game, click which graphic is on air and tick its statistics. The choice is stored on the server per game (/live-state);
// the ONE fixed link of the game in OBS follows it, so nothing has to be changed in OBS. The preview below is that very link (what the server sends).
import { PACK_GRAPHICS, pictureName } from './postgame.js';
import { drawPicture } from './postgame-draw.js';
import { gameCode, decodeFeed, parseGame, playedPlayers, applyOfficialNames, needsOfficialNames } from './live.js';
import { LIVE_STATS, LIVE_TEAM_STATS, LIVE_VARIANTS, LIVE_CORNERS, liveKeys, liveTeamKeys, TEAM_LOOKS, TEAM_LOOK_LABELS } from './templates.js';
import { projectionCtx, resultsFromMatches } from './projection.js';
import { X_GROUPS, X_STATS, X_MAX, xKeys, xHasData, xGameFor, xFindGame } from './statbuilt.js';
import { OVERLAY_GRAPHICS, fixedLinkQuery, categoryLinkQuery, normOnAir, gameLeague } from './overlay-params.js';
import { LEADER_COLOR_DEFAULTS, LEADER_SHADOW_DEFAULT, PHOTO_OUTLINE_MAX, photoOutlineSize, normHex, liveStarters, parseName } from './binders.js';
import { moveCode } from './lineup.js';
import { SCORE_MODES, scoreMode, teamCode } from './scoreboard.js';
import { startPtsScale, START_PTS_MIN, START_PTS_MAX, startPhotoScale, START_PHOTO_MIN, START_PHOTO_MAX, courtScale, COURT_SIZE_MIN, COURT_SIZE_MAX, courtLogoPos, courtFit, COURT_ANCHORS, COURT_FIT_MIN, COURT_FIT_MAX } from './templates.js';
import { loadDashboard } from './data.js';
import { mountThemePanel } from './livetheme.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } } };
const GRAPHICS = { ...OVERLAY_GRAPHICS, off: 'Nincs adásban' };
// (the list of graphics hidden from the commentators is the owner's setting now: S.hiddenG, server /live-config hiddenG, default the box score only)
const COL_ORDER = ['livestat', 'liveteam', 'liveleaders', 'livex', 'livescore', 'livestart', 'livecourt', 'livebox']; // the order of the 7 columns (keys = OVERLAY_GRAPHICS)
const COL_LABEL = { ...OVERLAY_GRAPHICS, livecourt: 'Pálya' };
const shown = () => COL_ORDER.filter(k => OVERLAY_GRAPHICS[k] && (S.isAdmin || !S.hiddenG.includes(k))).map(k => [k, COL_LABEL[k]]);
// the choice of this game; every graphic keeps its own ticks while the commentator switches between them
const LOGO0 = { on: false, kind: 'tippmix', x: 1740, y: 70, w: 260 };
const S = { hiddenG: ['livecourt'], optDefaults: {}, editDef: false, defView: 'liveleaders', keep: null, court: { on: false, opacity: 60, white: false }, logos: {}, logoG: 'livestat', game: null, graphic: 'off', players: [], teams: null, side: 'home', player: '', auto: false, corner: '', variant: '', stats: [], teamStats: [], leaderStats: [], xStats: [], defaults: {}, xData: null, xCtx: {}, hiddenX: [], xInfo: '', leaderColors: {}, leaderOutlineOn: true, leaderOutlineSize: photoOutlineSize(), leaderShadowOn: true, leaderShadowSize: LEADER_SHADOW_DEFAULT, statOutlineOn: false, statOutlineSize: photoOutlineSize(), statOutlineColor: '#ffffff', teamLook: 'outline', isAdmin: false, startOrder: {}, startOutlineOn: false, startOutlineSize: photoOutlineSize(), startOutlineColor: '#ffffff', courtOutlineOn: false, courtOutlineSize: photoOutlineSize(), courtOutlineColor: '#ffffff', startPhotoScale: 100, startPoints: true, courtMode: 'photo', courtScale: {}, courtLogos: {}, courtFit: {}, scoreMode: 'both', scoreNames: {}, parsed: null, store: null }; // teamLook = the ONE global look of the server (/live-config); only the owner (admin link) can change it
let pushTimer = null, loadSeq = 0, touchSeq = 0, lastGame = null, firstPick = false; // touchSeq rises with every click of the user: a slower reload of the saved state must never overwrite it

{ const qt = new URLSearchParams(location.search).get('token'); if (qt) ls.set('nbia.live.token', qt); } // the launcher prints a link that already carries the key
{ // the owner's link carries &admin=<key>: remembered in this browser, then taken out of the address bar
  const u = new URL(location.href), qa = u.searchParams.get('admin');
  if (qa) { ls.set('nbia.live.admin', qa); u.searchParams.delete('admin'); try { history.replaceState(null, '', u); } catch { /* ignore */ } }
}
$('token').value = ls.get('nbia.live.token');
$('game').value = ls.get('nbia.live.game');

const adminKey = () => ls.get('nbia.live.admin');
const tokenQ = () => { const t = $('token').value.trim(); return t ? `&token=${encodeURIComponent(t)}` : ''; };
/** The ticks shown for a group: the game's own (the commentator's) when it has any, else the owner's default ticks from the server, else (empty) the built-in package. */
const eff = g => (S[g]?.length ? S[g] : S.defaults?.[g] || []);
const GROUP_OF = { liveteam: 'teamStats', livex: 'xStats', liveleaders: 'leaderStats', livestat: 'stats' }; // which tick list belongs to which graphic
const ADMIN_NOTE = () => ''; // (the owner's default ticks have their own panel at the top of the admin page; ticks inside a game are that game's own choice)
const tick = (cls, list, on) => list.map(x => `<label><input type="checkbox" class="${cls}" value="${x.key}" ${on.includes(x.key) ? 'checked' : ''}> ${x.label}</label>`).join('');
const ticked = cls => [...document.querySelectorAll('.' + cls + ':checked')].map(e => e.value);

/** Token masking: shown links hide the key ("token=••••••••") unless "Token mutatása" is on; copying and the preview always use the full link. */
let showToken = false, copiedG = null; // copiedG: the column whose button shows "Másolva ✓" (kept across redraws)
const maskUrl = u => (showToken ? u : String(u).replace(/([?&]token=)[^&]*/, '$1••••••••'));
function catUrl(g) { const game = gameCode($('game').value); return game ? new URL(`overlay.html?${categoryLinkQuery({ game, graphic: g, token: $('token').value.trim() })}`, location.href).href : ''; }
/** The 7 columns (numbered picker + the graphic's own link + copy button). Clicking the picker puts that graphic on air (the main link follows), as the old buttons did. */
function onAirHtml() {
  const has = !!gameCode($('game').value), list = shown();
  $('onair').style.setProperty('--n', list.length);
  $('onair').innerHTML = list.map(([k, v], i) => { const url = has ? catUrl(k) : '';
    return `<div class="lc-col ${S.graphic === k ? 'sel' : ''}" data-g="${k}"><button type="button" class="onairBtn pick ${S.graphic === k ? 'primary' : ''}" data-g="${k}" aria-pressed="${S.graphic === k}" ${has ? '' : 'disabled'} title="Gyorsbillentyű: ${i + 1}"><span class="num">${i + 1}</span><span>${esc(v)}</span></button>
      <input class="catLink" data-g="${k}" readonly value="${esc(url ? maskUrl(url) : 'Adj meg egy meccs-linket vagy kódot.')}" aria-label="${esc(v)} – saját link"><button type="button" class="catCopy ${copiedG === k ? 'done' : ''}" data-g="${k}" ${url ? '' : 'disabled'}>${copiedG === k ? 'Másolva ✓' : 'Link másolása'}</button></div>`; }).join('');
  $('offBtn').disabled = !has; $('offBtn').classList.toggle('on', S.graphic === 'off'); $('offBtn').classList.toggle('primary', S.graphic === 'off'); // 'primary' marks the one on air (the e2e checks and the old page used it)
}
/** The look of the team comparison boxes: ONE global setting on the server, shown only to the owner (admin link). */
const lookSelect = id => `<select id="${id}">${Object.entries(TEAM_LOOK_LABELS).map(([k, l]) => `<option value="${k}" ${S.teamLook === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
/** The global court background (admin only): the same for every live graphic and OBS source; the overlays pick it up within seconds. */
async function setBackground(bg) {
  const info = $('bgInfo'), key = adminKey();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ background: bg }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.background = (await r.json()).background; if (info) info.textContent = 'Elmentve – az OBS-ben egy-két másodpercen belül érvényes.';
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
}
/** The owner's partner logo on the live graphics (admin only): saved on the server at once, every overlay follows within seconds. */
async function setLogo(patch) {
  const info = $('logoInfo'), key = adminKey(), g = S.logoG;
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ logo: { graphic: g, ...patch } }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.logos = (await r.json()).logo || {}; if (info) info.textContent = 'Elmentve – az OBS-ben egy-két másodpercen belül érvényes.';
    refreshLogoOptions();
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
}
/** Which graphics the commentators' page shows (admin only, one setting for everybody). */
async function setHiddenG(hidden) {
  const info = $('gVisInfo');
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(adminKey())}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hiddenG: hidden }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.hiddenG = (await r.json()).hiddenG || []; if (info) info.textContent = 'Elmentve – a közvetítők a következő frissítéskor látják.';
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
}
/** The Tippmix logo in the centre circle of the court (admin only, ONE setting for every live graphic). */
async function setCourtLogo(patch) {
  const info = $('courtInfo'), key = adminKey();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courtLogo: patch }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.court = (await r.json()).courtLogo; if (info) info.textContent = 'Elmentve – az OBS-ben egy-két másodpercen belül érvényes.';
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
}
const logoOf = g => ({ ...LOGO0, ...(S.logos[g] || {}) });
/** The graphic list of the logo panel marks the graphics that have a logo on (✓). */
function refreshLogoOptions() { const sel = $('logoG'); if (sel) for (const o of sel.options) o.textContent = (logoOf(o.value).on ? '✓ ' : '') + GRAPHICS[o.value]; }
/** The owner switches advanced-stat rows off for everybody (admin only): the commentators' lists and the graphic lose them at once. */
async function setHiddenX(list) {
  const info = $('hxInfo'), key = adminKey();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hiddenX: list }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.hiddenX = (await r.json()).hiddenX || []; if (info) info.textContent = `Elmentve: ${S.hiddenX.length} sor kikapcsolva.`;
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
  if (S.graphic === 'livex') $('opts').innerHTML = optionsHtml();
}
/** Draws the admin box again without closing the panels the owner has open. */
function renderDefaults() { const open = new Set([...document.querySelectorAll('#defaults details[open]')].map(d => d.dataset.def)); $('defaults').innerHTML = defaultsHtml(); for (const d of document.querySelectorAll('#defaults details')) d.open = open.has(d.dataset.def); }
/** The owner's default ticks (admin page, NO game needed): what is ticked here is the starting point of every game that has no ticks of its own. */
const DEF_PANELS = [
  ['teamStats', 'Csapatok összevetése', 'dTeam', () => tick('dTeam', LIVE_TEAM_STATS, liveTeamKeys(S.defaults.teamStats))],
  ['xStats', 'Haladó statisztika', 'dX', () => { const on = xKeys(S.defaults.xStats); return X_GROUPS.map(([gk, gl]) => `<div class="hint"><b>${esc(gl)}</b></div><div class="ticks">${tick('dX', X_STATS.filter(x => x.group === gk), on)}</div>`).join(''); }],
  ['leaderStats', 'Három vezető', 'dLead', () => tick('dLead', LIVE_STATS, liveKeys(S.defaults.leaderStats))],
  ['stats', 'Játékos-betét', 'dStat', () => tick('dStat', LIVE_STATS, liveKeys(S.defaults.stats))],
];
const logoFieldsHtml = () => { const L = logoOf(S.logoG); return `<label class="chk"><input type="checkbox" id="logoOn" ${L.on ? 'checked' : ''}> Látszik</label>
    <label>Melyik <select id="logoKind"><option value="tippmix" ${L.kind !== 'trio' ? 'selected' : ''}>Csak a Tippmix</option><option value="trio" ${L.kind === 'trio' ? 'selected' : ''}>Hunbasket · Tippmix · MKOSZ</option></select></label>
    <label>X <input type="number" id="logoX" min="0" max="1920" step="10" value="${L.x}"></label> <label>Y <input type="number" id="logoY" min="0" max="1080" step="10" value="${L.y}"></label> <label>Szélesség <input type="number" id="logoW" min="40" max="1200" step="10" value="${L.w}"></label>`; };
const defaultsHtml = () => S.isAdmin ? `<label>Dobozok megjelenése (minden meccsen és minden OBS-forrásban ez látszik)${lookSelect('defaultLook')}</label> <small id="lookInfo" class="hint"></small>
  <label>Háttér (a pálya képe; minden élő grafikán és minden OBS-forrásban ez látszik)<select id="defaultBg"><option value="color" ${S.background !== 'bw' ? 'selected' : ''}>Színes (a mostani)</option><option value="bw" ${S.background === 'bw' ? 'selected' : ''}>Fekete-fehér</option></select></label> <small id="bgInfo" class="hint"></small>
  <div class="logoBox" style="margin-top:8px"><b>Tippmix logó a pálya középkörében</b> <small class="hint">(a háttérben, minden élő grafikán egyformán; a kör fehérre is festhető, ahogy Európában szokás)</small>
    <label class="chk"><input type="checkbox" id="courtOn" ${S.court.on ? 'checked' : ''}> Látszik</label>
    <label>Átlátszóság <input type="range" id="courtOpacity" min="10" max="100" step="5" value="${S.court.opacity}" style="width:140px"> <output id="courtOpacityOut">${S.court.opacity}</output> %</label>
    <label class="chk"><input type="checkbox" id="courtWhite" ${S.court.white ? 'checked' : ''}> Fehér kör</label>
    <small id="courtInfo" class="hint"></small></div>
  <div class="logoBox" style="margin-top:8px"><b>Partner logó az élő grafikákon</b> <small class="hint">(minden grafikának saját logó-beállítása van: amit az egyiknél bekapcsolsz, a többin nem jelenik meg. Csak a tulajdonos állíthatja, a közvetítők nem látják. X / Y = a logó közepe a 1920×1080-as képen, Szélesség = képpont.)</small>
    <label>Grafika <select id="logoG">${COL_ORDER.map(g => `<option value="${g}" ${g === S.logoG ? 'selected' : ''}>${logoOf(g).on ? '✓ ' : ''}${esc(GRAPHICS[g])}</option>`).join('')}</select></label>
    <span id="logoFields">${logoFieldsHtml()}</span>
    <small id="logoInfo" class="hint"></small></div>
  <div class="logoBox" style="margin-top:8px"><b>Mely grafikák látszanak a közvetítőknek</b> <small class="hint">(az admin link mindet látja; a kivett grafika oszlopa eltűnik a közvetítők oldaláról, a már kiadott linkek viszont működnek)</small>
    <div class="ticks">${COL_ORDER.filter(g => OVERLAY_GRAPHICS[g]).map(g => `<label><input type="checkbox" class="gVis" value="${g}" ${S.hiddenG.includes(g) ? '' : 'checked'}> ${esc(COL_LABEL[g])}</label>`).join(' ')}</div> <small id="gVisInfo" class="hint"></small></div>
  <div class="logoBox" style="margin-top:8px"><b>Grafikák alapbeállításai (megjelenés)</b> <small class="hint">(minden grafika beállítása – színek, körvonal, árnyék, kerek fotók, méretek… –, amellyel minden ÚJ meccs indul; a közvetítő egy meccsre átállíthatja, a következő meccsnél újra ez az alap érvényes.)</small>
    <button type="button" class="ghost" id="defEdit">${S.editDef ? 'Kész – vissza a meccshez' : 'Alapbeállítások szerkesztése'}</button></div>
  <div style="margin-top:10px"><b>Alapértelmezett pipák</b> <small class="hint">(nem kell hozzá meccs: amit itt kipipálsz, azzal indul minden meccs, ahol a közvetítő még nem állított be semmit – az OBS-ben is. A közvetítők saját pipái meccsenként megmaradnak és ezt nem írják át.)</small>
  <details class="xGroup" data-def="hiddenX" style="margin-top:8px"><summary><b>Haladó statisztika – mit lássanak a közvetítők</b></summary><div><small class="hint">A kikapcsolt (nem pipált) sor mindenkinek eltűnik: a közvetítők listájából és a grafikáról is, minden meccsen. A kategória négyzete az egész kategóriát ki-/bekapcsolja.</small>${X_GROUPS.map(([gk, gl]) => { const list = X_STATS.filter(x => x.group === gk), off = new Set(S.hiddenX); return `<div class="hint"><label style="display:inline-flex;flex-direction:row;gap:4px;align-items:center"><input type="checkbox" class="hxCat" data-g="${gk}" ${list.every(x => !off.has(x.key)) ? 'checked' : ''}> <b>${esc(gl)}</b></label></div><div class="ticks">${list.map(x => `<label title="${esc(x.title)}"><input type="checkbox" class="hxRow" data-g="${gk}" value="${x.key}" ${off.has(x.key) ? '' : 'checked'}> ${esc(x.label)}</label>`).join('')}</div>`; }).join('')}<div id="hxInfo" class="hint"></div></div></details>
  <details class="xGroup" data-def="cornerX" style="margin-top:8px"><summary><b>QR-doboz a haladó statisztikával</b></summary><div><small class="hint">A Sarok betét dobozát (pl. QR-kód) a haladó statisztika magától behozza és vele együtt visszagördül, minden meccsen. A dobozt a Sarok betét oldalon kell megtervezni és elmenteni (lent a gomb); itt csak el lehet rejteni / vissza lehet kapcsolni.</small>
    <label class="chk"><input type="checkbox" id="cornerXOn" ${S.cornerX && !S.cornerXHidden ? 'checked' : ''} ${S.cornerX ? '' : 'disabled'}> Behozza a haladó statisztikával</label>
    <div class="hint" id="cornerXInfo">${S.cornerX ? (S.cornerXHidden ? 'Van mentett doboz, de el van rejtve.' : 'Van mentett doboz: bejön a haladó statisztikával.') : 'Még nincs mentett doboz: tervezd meg és told fel a Sarok betét oldalon.'}</div>
    <a class="ghost" id="cornerXLink" target="_blank" href="corner.html?admin=${encodeURIComponent(adminKey() || '')}${tokenQ()}">Sarok betét megnyitása (admin) →</a></div></details>
  ${DEF_PANELS.map(([g, label, cls, html]) => `<details class="xGroup" data-def="${g}"><summary><b>${esc(label)}</b></summary><div>${html()}</div></details>`).join('')}<div id="defInfo" class="hint"></div></div>` : '';
/** Which categories of the advanced stats are folded away: remembered in this browser only (a convenience of the viewer, like the sections of the Corner / Webshop pages). */
const X_OPEN = 'nbia.live.xopen', X_EMPTY = 'nbia.live.xempty'; // X_EMPTY: show the rows without data too (this browser)
function xOpenMap() { try { return JSON.parse(ls.get(X_OPEN) || '{}') || {}; } catch { return {}; } }
function xRemember() { const o = {}; for (const d of document.querySelectorAll('#opts details.xGroup')) o[d.dataset.key] = d.open; ls.set(X_OPEN, JSON.stringify(o)); }
function xCounts() { for (const c of document.querySelectorAll('#opts .xCount')) { const d = c.closest('details'); c.textContent = `${d.querySelectorAll('.xStat:checked').length}/${d.querySelectorAll('.xStat').length}`; } }
let techOpen = false; // the "Megjelenés és technikai beállítások" fold stays open / closed across redraws
/** Settings of the selected graphic: the main part (big ticks, picker) and, folded away, the look / technical part (after the <!--ADV--> marker). */
function optionsHtml() {
  const html = defBanner() + optionsParts(), k = html.indexOf('<!--ADV-->');
  if (k < 0) return html;
  return `${html.slice(0, k)}<details class="tech" ${techOpen ? 'open' : ''}><summary>Megjelenés és technikai beállítások</summary><div>${html.slice(k + 10)}</div></details>`;
}
function optionsParts() {
  const g = S.graphic;
  if (g === 'liveteam') return `<small class="hint">Pipáld be, mely statisztikák látsszanak (a kipipáltak jelennek meg; alapból egy kész csomag van kipipálva):</small><div class="ticks big">${tick('tStat', LIVE_TEAM_STATS, liveTeamKeys(eff('teamStats')))}</div>${ADMIN_NOTE()}<!--ADV-->
    ${S.isAdmin ? `<label>A jobb / rosszabb érték jelölése (mindenhol egyformán)${lookSelect('teamLook')}</label>` : ''}`;
  if (g === 'livex') {
    const on = xKeys(eff('xStats')), open = xOpenMap(), hid = new Set(S.hiddenX), showEmpty = ls.get(X_EMPTY) === '1';
    const empty = x => !!S.xData && !xHasData(x, S.xData, S.xCtx), nEmpty = X_STATS.filter(x => !hid.has(x.key) && empty(x) && !on.includes(x.key)).length;
    const visible = x => !hid.has(x.key) && (showEmpty || !empty(x) || on.includes(x.key)); // a row with no data is hidden (a ticked one stays, so it can be unticked); rows the owner switched off are gone for everybody
    return `<small class="hint">A statbuilt haladó statisztikái: pipáld be, mely sorok látsszanak (legfeljebb ${X_MAX}; a kipipáltak a lista sorrendjében jelennek meg). Az ehhez a meccshez most adat nélküli sorok el vannak rejtve (az adat a meccs közben megjelenhet); a grafikán az adat nélküli sor helyén – jel áll. A kategóriák becsukhatók (a gép megjegyzi).</small>
      <div id="xInfo" class="hint">${esc(S.xInfo)}</div>
      <div class="import-row"><button type="button" id="xOpenAll" class="ghost">Mind kinyit</button> <button type="button" id="xCloseAll" class="ghost">Mind becsuk</button> <label style="display:inline-flex;flex-direction:row;gap:4px;align-items:center;margin-left:10px"><input type="checkbox" id="xShowEmpty" ${showEmpty ? 'checked' : ''}> Üres sorok is látszódjanak</label> <small class="hint">${S.xData ? (showEmpty ? '' : `(${nEmpty} üres sor elrejtve)`) : '(az adat betöltése után rejti el az üres sorokat)'}</small></div>
      ${X_GROUPS.map(([gk, gl]) => { const list = X_STATS.filter(x => x.group === gk && visible(x)); return list.length ? `<details class="xGroup" data-key="${gk}" ${open[gk] === false ? '' : 'open'}><summary><b>${esc(gl)}</b> <span class="xCount" data-key="${gk}">${list.filter(x => on.includes(x.key)).length}/${list.length}</span></summary><div class="ticks big">${list.map(x => `<label title="${esc(x.title)}" class="${empty(x) ? 'noData' : ''}"><input type="checkbox" class="xStat" value="${x.key}" ${on.includes(x.key) ? 'checked' : ''}> ${esc(x.label)}</label>`).join('')}</div></details>` : ''; }).join('')}<!--ADV-->
      ${S.isAdmin ? `<label>A jobb / rosszabb érték jelölése (mindenhol egyformán)${lookSelect('teamLook')}</label>` : ''}`;
  }
  if (g === 'liveleaders') return `<small class="hint">Mindkét csapat három legjobb VAL-értékű játékosa (alap: PTS, REB, AST). Pipáld be, mely statisztikák látsszanak:</small><div class="ticks big">${tick('lStat', LIVE_STATS, liveKeys(eff('leaderStats')))}</div>${ADMIN_NOTE()}<!--ADV-->
    <small class="hint">Megjelenés (mindenhol egyformán, nem játékosonként):</small>
    <div class="grid">${[['name', 'Nevek'], ['label', 'Statisztika-nevek (PTS, REB…)'], ['value', 'Számok'], ['outline', 'Fotók körvonala'], ...(S.isAdmin ? [['shadow', 'Szöveg árnyéka (körvonal)']] : [])].map(([k, lab]) => { const c = S.leaderColors[k] || LEADER_COLOR_DEFAULTS[k]; return `<label>${lab}<input type="color" class="lColor" data-k="${k}" value="${c}" style="width:60px;padding:0">${S.isAdmin ? ` <input type="text" class="lColorHex" data-k="${k}" value="${c}" size="8" style="width:90px" title="hexa kód: #37b3fd, 37b3fd vagy #3bf">` : ''}</label>`; }).join('')}</div>
    ${S.isAdmin ? `<div class="ticks"><label>Szöveg árnyékának vastagsága <input type="range" id="lTextShadow" min="0" max="8" step="0.5" value="${S.leaderTextShadow ?? 3}" style="width:140px"> <output id="lTextShadowOut">${S.leaderTextShadow ?? 3}</output> px</label> <label><input type="checkbox" id="lRound" ${S.leaderRound ? 'checked' : ''}> Kerek fotók (kör alakú keret)</label></div>` : ''}
    <div class="ticks"><label><input type="checkbox" id="lOutlineOn" ${S.leaderOutlineOn !== false ? 'checked' : ''}> Körvonal a fotók körül</label> <label>Körvonal vastagsága <input type="range" id="lOutlineSize" min="0" max="${PHOTO_OUTLINE_MAX}" step="1" value="${S.leaderOutlineSize}" style="width:140px"> <output id="lOutlineOut">${S.leaderOutlineSize}</output> px</label> <label><input type="checkbox" id="lShadowOn" ${S.leaderShadowOn !== false ? 'checked' : ''}> Árnyék</label>
      <label>Árnyék mérete <input type="range" id="lShadowSize" min="0" max="40" step="1" value="${S.leaderShadowSize}" style="width:140px"> <output id="lShadowOut">${S.leaderShadowSize}</output> px</label>
      <button type="button" id="lReset" class="ghost">Színek visszaállítása (fehér)</button></div>`;
  if (g === 'livestat') {
    const pl = S.players.filter(p => p.side === S.side);
    const short = p => { const n = parseName(p.name), gi = (n.given[0] || '')[0]; return (p.number ? p.number + ' ' : '') + n.surname + (gi ? ' ' + gi.toUpperCase() + '.' : ''); };
    const chips = side => { const l = S.players.filter(p => p.side === side); return l.length ? l.map(p => `<button type="button" class="pchip ${p.side === S.side && p.code === S.player ? 'on' : ''}" data-side="${side}" data-code="${esc(p.code)}" title="${esc(p.name)}">${esc(short(p))}</button>`).join('') : '<small class="hint">(a meccs betöltése után)</small>'; };
    return `<div class="lc-pl ${S.auto ? 'auto' : ''}">${['home', 'away'].map(sd => `<div><div class="hd">${sd === 'home' ? 'Hazai' : 'Vendég'}${S.teams ? ' – ' + esc(S.teams[sd]) : ''}</div><div class="chips">${chips(sd)}</div></div>`).join('')}</div>
      <div class="ticks"><label class="lc-auto" title="Az adásban mindig az utoljára pontot szerző játékos látszik (a szabaddobás is pont). A választott játékos csak a legelső kosárig látszik. Kézi választásnál a pipa kikapcsol."><input type="checkbox" id="autoScorer" ${S.auto ? 'checked' : ''}> Utolsó dobó automatikusan</label></div>
      <div class="ticks big">${tick('pStat', LIVE_STATS, liveKeys(S.stats.length ? S.stats : (S.variant ? undefined : S.defaults?.stats)))}</div>${ADMIN_NOTE()}<!--ADV-->
      <div class="grid"><label>Csapat<select id="side"><option value="home" ${S.side === 'home' ? 'selected' : ''}>Hazai${S.teams ? ' – ' + esc(S.teams.home) : ''}</option><option value="away" ${S.side === 'away' ? 'selected' : ''}>Vendég${S.teams ? ' – ' + esc(S.teams.away) : ''}</option></select></label>
      <label>Játékos<select id="player">${pl.length ? pl.map(p => `<option value="${esc(p.code)}" ${p.code === S.player ? 'selected' : ''}>${esc((p.number ? '#' + p.number + ' ' : '') + p.name)}</option>`).join('') : '<option value="">(a meccs betöltése után)</option>'}</select></label>
      <label>Hely a képen<select id="corner">${Object.entries(LIVE_CORNERS).map(([k, v]) => `<option value="${k}" ${(S.corner || 'gap') === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Kész csomag<select id="variant"><option value="">Saját (pipák)</option>${Object.entries(LIVE_VARIANTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></label></div>
      <div class="ticks"><label><input type="checkbox" id="sOutlineOn" ${S.statOutlineOn ? 'checked' : ''}> Körvonal a fotó körül</label> <label>Vastagság <input type="range" id="sOutlineSize" min="0" max="${PHOTO_OUTLINE_MAX}" step="1" value="${S.statOutlineSize}" style="width:140px"> <output id="sOutlineOut">${S.statOutlineSize}</output> px</label> <label>Szín <input type="color" id="sOutlineColor" value="${S.statOutlineColor}" style="width:60px;padding:0"></label></div>`;
  }
  if (g === 'livescore') return scoreHtml();
  if (g === 'livestart' || g === 'livecourt') return startHtml();
  if (g === 'livebox') return boxHtml();
  return '<small class="hint">Most semmi nincs adásban: az OBS-forrás átlátszó marad. Kattints a fenti oszlopok egyikére (vagy nyomd meg az 1–7 billentyűt).</small>';
}
/** Statisztika (admin for now): the two text colours of the box score – players on the floor / the others (owner 2026-12-11: "I do not know if I would go with these two colours"). */
function boxHtml() {
  const hint = '<small class="hint">Mindkét csapat a hírcsatorna adataiból; a pályán lévők elöl állnak. Az oszlopok: PT, FG, 2P, 3P, 1P, VL, TL, ÖL, SZ, EL, AS, F, KF, BL, PE, VAL, +/-.</small>';
  if (!S.isAdmin) return hint; // the colours are the owner's global settings: a commentator only picks the game and copies the link
  const st = S.boxStyle || {}, D = { on: '#ffffff', off: '#37b3fd', shadow: '#000000', head: '#37b3fd', line: '#888888' };
  const pick = (id, label, k) => { const v = st[k] || D[k]; return `<label>${label} <input type="color" id="${id}" value="${v}" style="width:60px;padding:0"></label> <input type="text" id="${id}Hex" value="${v}" size="8" style="width:90px" title="hexa kód: #37b3fd, 37b3fd vagy #3bf">`; };
  return `${hint}
    <div class="ticks">${pick('bxOn', 'A pályán lévők színe', 'on')} ${pick('bxOff', 'A többiek színe', 'off')} ${pick('bxShadow', 'Árnyék (körvonal) színe', 'shadow')}</div>
    <div class="ticks">${pick('bxHead', 'A statisztikai fejléc (PT, FG…) színe', 'head')} ${pick('bxLine', 'A csapat alatti vonal színe', 'line')} <button type="button" class="ghost bxReset">Alap színek</button> <small class="hint" id="bxInfo">A vonal alapból a csapat színe.</small></div>`;
}
/** Statisztika colours (admin only): saved on the server at once, every overlay follows within seconds (same route as the partner logo). */
async function setBoxStyle(patch) {
  const info = $('bxInfo'), key = adminKey();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boxStyle: patch }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.boxStyle = (await r.json()).boxStyle; if (info) info.textContent = 'Elmentve – az OBS-ben egy-két másodpercen belül érvényes.';
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült elmenteni: ${esc(e.message)}.</span>`; await loadConfig(); }
}
/** Kezdő 5 (admin): the starters of both teams in the card order, with ↑ / ↓ to shuffle; the default is position, then the shorter player first. */
function startHtml() {
  const lg = gameLeague(S.game || ''), g = S.parsed;
  const head = '<small class="hint">A kezdő ötös a hírcsatorna jelölése alapján áll össze (hazai felül, vendég alul). Alap sorrend: poszt szerint, azonos posztnál az alacsonyabb elöl. A ↑ / ↓ gombokkal átrendezheted; a sorrend meccsenként megmarad.</small>';
  const court = S.graphic === 'livecourt', OL = court ? { on: S.courtOutlineOn, size: S.courtOutlineSize, color: S.courtOutlineColor } : { on: S.startOutlineOn, size: S.startOutlineSize, color: S.startOutlineColor }, KIND = { photo: 'Fotók', name: 'Vezetéknevek', num: 'Mezszámok', logo: 'Klublogók + csapatnevek', vs: 'VS' };
  const sizes = court ? `<div class="ticks"><label>Fotók megjelenése <select id="cMode"><option value="photo" ${S.courtMode !== 'circle' ? 'selected' : ''}>Fotó, ahogy van</option><option value="circle" ${S.courtMode === 'circle' ? 'selected' : ''}>Körben</option></select></label></div>
    <div class="ticks"><b>Az egész grafika:</b> <button type="button" class="ghost cFitSmaller" ${courtFit(S.courtFit).s <= COURT_FIT_MIN ? 'disabled' : ''}>Kisebb</button> <button type="button" class="ghost cFitBigger" ${courtFit(S.courtFit).s >= COURT_FIT_MAX ? 'disabled' : ''}>Nagyobb</button> <output>${courtFit(S.courtFit).s}%</output> <label>Hely a képen <select id="cFitAnchor">${Object.entries(COURT_ANCHORS).map(([k, l]) => `<option value="${k}" ${courtFit(S.courtFit).a === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label> <small class="hint">(alapból 80%, bal felül: így az adás eredményjelzője látszik; az OBS-ben is átméretezheted)</small></div>
    <div class="ticks"><b>Klublogók helye</b> <small class="hint">(a logó közepe, képpont az 1920×1080-as képen; alapból a büntetődobó-vonalon)</small> ${['home', 'away'].map(sd => { const pos = courtLogoPos(S.courtLogos, sd); return `<label>${sd === 'home' ? 'Hazai' : 'Vendég'} X <input type="number" class="cLogo" data-side="${sd}" data-axis="x" min="0" max="1920" step="10" value="${pos.x}" style="width:80px"></label> <label>Y <input type="number" class="cLogo" data-side="${sd}" data-axis="y" min="0" max="1080" step="10" value="${pos.y}" style="width:80px"></label> <button type="button" class="ghost cLogoReset" data-side="${sd}" ${S.courtLogos[sd] ? '' : 'disabled'}>Alap hely</button>`; }).join(' ')}</div>
    ${Object.entries(KIND).map(([k, lab]) => { const v = courtScale(S.courtScale[k]); return `<div class="ticks"><b>${lab}:</b> <button type="button" class="ghost cSmaller" data-k="${k}" ${v <= COURT_SIZE_MIN ? 'disabled' : ''}>Kisebb</button> <button type="button" class="ghost cBigger" data-k="${k}" ${v >= COURT_SIZE_MAX ? 'disabled' : ''}>Nagyobb</button> <output>${v}%</output> <button type="button" class="ghost cReset" data-k="${k}" ${v === 100 ? 'disabled' : ''}>100%</button></div>`; }).join('')}` : '';
  const teamPick = `<div class="ticks"><label>Csapat jelzése <select id="kTeam"><option value="logo" ${S.startTeam !== 'name' ? 'selected' : ''}>Klub logója</option><option value="name" ${S.startTeam === 'name' ? 'selected' : ''}>Csapat neve</option></select></label> <small class="hint">(a kettő nem jelenik meg együtt)</small></div>`;
  const look = `${teamPick}${court ? sizes : `<div class="ticks"><b>Fotók:</b> <button type="button" class="ghost stSmaller" ${S.startPhotoScale <= START_PHOTO_MIN ? 'disabled' : ''}>Kisebb</button> <button type="button" class="ghost stBigger" ${S.startPhotoScale >= START_PHOTO_MAX ? 'disabled' : ''}>Nagyobb</button> <output id="stSizeOut">${S.startPhotoScale}%</output> <small class="hint">(mind a tíz fotó egyszerre; 10%-os lépések)</small> <button type="button" class="ghost stSizeReset" ${S.startPhotoScale === 100 ? 'disabled' : ''}>100%</button></div>`}
 ${court || !S.isAdmin ? '' : `<div class="ticks"><b>KEZDŐK … PT sor mérete:</b> <button type="button" class="ghost ptSmaller" ${S.startPtsScale <= START_PTS_MIN ? 'disabled' : ''}>Kisebb</button> <button type="button" class="ghost ptBigger" ${S.startPtsScale >= START_PTS_MAX ? 'disabled' : ''}>Nagyobb</button> <output>${S.startPtsScale}%</output> <button type="button" class="ghost ptReset" ${S.startPtsScale === 100 ? 'disabled' : ''}>100%</button> <small class="hint">(csak az admin látja; a kártyákon a pontszám mérete fix)</small></div><div class="ticks"><label><input type="checkbox" id="kPoints" ${S.startPoints ? 'checked' : ''}> Pontok a meccs közben (kezdők pontjai, összeg, KISPADOK)</label></div>`}
    <div class="ticks"><label><input type="checkbox" id="kOutlineOn" ${OL.on ? 'checked' : ''}> Körvonal a fotók körül</label> <label>Vastagság <input type="range" id="kOutlineSize" min="0" max="${PHOTO_OUTLINE_MAX}" step="1" value="${OL.size}" style="width:140px"> <output id="kOutlineOut">${OL.size}</output> px</label> <label>Szín <input type="color" id="kOutlineColor" value="${OL.color}" style="width:60px;padding:0"> <input type="text" id="kOutlineHex" value="${OL.color}" maxlength="7" placeholder="#ffffff" title="Hexa színkód, pl. #ffc929" style="width:80px;font-family:monospace"></label></div>`;
  if (!g || !S.store) return head + look + '<small class="hint">A meccs betöltése után jelenik meg a lista.</small>';
  return head + look + ['home', 'away'].map(side => {
    const { list } = liveStarters(S.store, lg, g, side, S.startOrder[side]);
    return `<div class="box" style="margin:8px 0"><b>${side === 'home' ? 'Hazai' : 'Vendég'} – ${esc(S.teams?.[side] || '')}</b>${list.length ? list.map((p, i) => `<div class="import-row" data-code="${esc(p.code)}" data-side="${side}">${i + 1}. #${esc(p.number)} ${esc(parseName(p.name).surname)} <button type="button" class="ghost stUp" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="ghost stDown" ${i === list.length - 1 ? 'disabled' : ''}>↓</button></div>`).join('') + `<div class="import-row"><button type="button" class="ghost stReset" data-side="${side}">Alap sorrend</button></div>` : '<small class="hint">A hírcsatorna még nem jelöl kezdőket.</small>'}</div>`;
  }).join('');
}
/** Eredményjelző: the small score bug as our own graphic (score, period, team fouls, timeouts left; no clock). Names: short code / logo + code / logo; the code can be typed per game. */
function scoreHtml() {
  const lg = gameLeague(S.game || ''), g = S.parsed;
  return `<small class="hint">A Hunbasket kis eredményjelzőjének helyén áll (jobbra lent), óra nélkül: az állás, a negyed, a negyed csapathibái (öt szakasz, az ötödik piros = büntetődobás) és a félidőben hátralévő időkérések (az első félidőben 2, a másodikban 3, hosszabbításonként 1). Az OBS-ben mozgatható és átméretezhető.</small>
    <div class="grid"><label>Csapatnév a dobozban<select id="scMode">${Object.entries(SCORE_MODES).map(([k, l]) => `<option value="${k}" ${scoreMode(S.scoreMode) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="ticks">${['home', 'away'].map(sd => `<label>${sd === 'home' ? 'Hazai' : 'Vendég'} rövid név <input type="text" class="scName" data-side="${sd}" maxlength="4" value="${esc(S.scoreNames[sd] || '')}" placeholder="${g ? esc(teamCode(lg, g, sd, '')) : 'automatikus'}" style="width:80px"></label>`).join(' ')} <small class="hint">(üresen hagyva a klub saját rövidítése áll; legfeljebb 4 betű)</small></div>`;
}
function readOptions() {
  if (S.graphic === 'livestart') S.startPoints = !!$('kPoints')?.checked;
  if (S.graphic === 'livestart' || S.graphic === 'livecourt') { const k = S.graphic === 'livecourt' ? 'court' : 'start'; S[k + 'OutlineOn'] = !!$('kOutlineOn')?.checked; S[k + 'OutlineSize'] = Number($('kOutlineSize')?.value ?? S[k + 'OutlineSize']); S[k + 'OutlineColor'] = normHex($('kOutlineColor')?.value) || '#ffffff'; } // each of the two Kezdő 5 graphics keeps its OWN outline
  if (S.graphic === 'liveteam') { S.teamStats = ticked('tStat'); }
  if (S.graphic === 'livex') { S.xStats = ticked('xStat').slice(0, X_MAX); }
  if (S.graphic === 'liveleaders') {
    S.leaderStats = ticked('lStat');
    const c = {}; for (const e of document.querySelectorAll('.lColor')) if (e.value && e.value.toLowerCase() !== LEADER_COLOR_DEFAULTS[e.dataset.k]) c[e.dataset.k] = e.value.toLowerCase();
    S.leaderColors = { ...S.leaderColors, ...c }; for (const e of document.querySelectorAll('.lColor')) if (e.value.toLowerCase() === LEADER_COLOR_DEFAULTS[e.dataset.k]) delete S.leaderColors[e.dataset.k];
    S.leaderOutlineOn = !!$('lOutlineOn')?.checked; S.leaderOutlineSize = Number($('lOutlineSize')?.value ?? S.leaderOutlineSize); S.leaderShadowOn = !!$('lShadowOn')?.checked; S.leaderShadowSize = Number($('lShadowSize')?.value ?? S.leaderShadowSize);
    if ($('lTextShadow')) { S.leaderTextShadow = Number($('lTextShadow').value); S.leaderRound = !!$('lRound')?.checked; }
  }
  if (S.graphic === 'livestat') {
    S.auto = !!$('autoScorer')?.checked; S.side = $('side')?.value || S.side; S.player = $('player')?.value || S.player; S.corner = $('corner')?.value || S.corner;
    const v = $('variant')?.value; S.stats = v ? liveKeys(v) : ticked('pStat');
    S.statOutlineOn = !!$('sOutlineOn')?.checked; S.statOutlineSize = Number($('sOutlineSize')?.value ?? S.statOutlineSize); S.statOutlineColor = normHex($('sOutlineColor')?.value) || '#ffffff';
  }
}
const payload = () => ({ graphic: S.graphic, startOrder: S.startOrder, scoreMode: S.scoreMode, scoreNames: S.scoreNames, startTeam: S.startTeam, courtMode: S.courtMode, courtScale: S.courtScale, courtLogos: S.courtLogos, courtFit: S.courtFit, startOutlineOn: S.startOutlineOn, startOutlineSize: S.startOutlineSize, startOutlineColor: S.startOutlineColor, courtOutlineOn: S.courtOutlineOn, courtOutlineSize: S.courtOutlineSize, courtOutlineColor: S.courtOutlineColor, startPhotoScale: S.startPhotoScale, startPtsScale: S.startPtsScale, startPoints: S.startPoints, side: S.side, player: S.player || undefined, auto: S.auto || undefined, corner: S.corner || undefined, stats: S.stats, teamStats: S.teamStats, leaderStats: S.leaderStats, xStats: S.xStats, leaderColors: S.leaderColors, leaderOutlineOn: S.leaderOutlineOn, leaderOutlineSize: S.leaderOutlineSize, statOutlineOn: S.statOutlineOn, statOutlineSize: S.statOutlineSize, statOutlineColor: S.statOutlineColor, leaderShadowOn: S.leaderShadowOn, leaderShadowSize: S.leaderShadowSize, leaderTextShadow: S.leaderTextShadow, leaderRound: S.leaderRound }); // no look here: it is the owner's global setting

/** The owner's default ticks (admin link only): what the admin ticks for a graphic becomes the starting point of every game without ticks of its own, everywhere (server /live-config). */
let defTimer = null; const defPending = new Map(); // group -> ticked keys not sent yet
function pushDefaultsSoon(g, keys) { defPending.set(g, keys); clearTimeout(defTimer); defTimer = setTimeout(pushDefaults, 300); }
async function pushDefaults() {
  const body = Object.fromEntries(defPending); defPending.clear(); const key = adminKey(); if (!Object.keys(body).length || !key || !S.isAdmin) return;
  const info = $('defInfo');
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ defaults: body }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.defaults = (await r.json()).defaults || {};
    if (info) info.textContent = 'Elmentve: ez az új alapértelmezés (az új meccsek ezzel indulnak).';
  } catch (e) { if (info) info.innerHTML = `<span style="color:var(--warn)">Az alapértelmezést nem sikerült elmenteni: ${esc(e.message)}.</span>`; }
}
/** Footer status of the autosave: Mentés… / Mentve / Nem sikerült. */
function saveStatus(kind, text) { const d = $('saveDot'); d.className = 'lc-dot ' + (kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : 'warn'); $('pushInfo').textContent = text; $('pushInfo').style.color = kind === 'bad' ? 'var(--lc-warn)' : ''; }
const GRP_ALL = () => [...LIVE_STATS, ...LIVE_TEAM_STATS, ...X_STATS];
/** Short description of what is ticked for the selected graphic (footer: "Játékos-betét: Pont, Lepattanó kijelölve"). */
function tickedNames() {
  const g = S.graphic, grp = GROUP_OF[g]; if (!grp) return '';
  const keys = g === 'livestat' ? (S.stats.length ? S.stats : liveKeys(S.defaults?.stats)) : g === 'liveteam' ? liveTeamKeys(eff('teamStats')) : g === 'livex' ? xKeys(eff('xStats')) : liveKeys(eff('leaderStats'));
  const names = keys.map(k => GRP_ALL().find(x => x.key === k)?.label || k).join(', ');
  return names ? `: ${names.length > 90 ? names.slice(0, 87) + '…' : names} kijelölve` : '';
}
const clock = () => new Date().toLocaleTimeString('hu-HU', { hour12: false });
/** The choice goes to the server (a moment after the last click); the OBS overlay and the preview below pick it up by themselves. */
function pushSoon() { saveStatus('warn', 'Mentés…'); clearTimeout(pushTimer); pushTimer = setTimeout(push, 250); }
async function push() {
  if (S.editDef) return pushOptDefaults();
  const game = gameCode($('game').value);
  if (!game) return;
  try {
    const r = await fetch(`../live-state?game=${game}${tokenQ()}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: payload() }) });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs' : `a kiszolgáló ${r.status}`);
    saveStatus('ok', `Mentve (${GRAPHICS[S.graphic]}) – az OBS-ben egy-két másodpercen belül megjelenik.`);
    $('lastChange').textContent = `Utolsó módosítás: ${clock()} · ${COL_LABEL[S.graphic] || GRAPHICS[S.graphic]}${tickedNames()}`; setServer(true);
  } catch (e) { saveStatus('bad', `Nem sikerült elmenteni: ${e.message}. Az OBS-ben a régi grafika marad.`); setServer(false); }
}

/** The owner's defaults of the per-game look options (admin only; server /live-config optDefaults). In this mode the same option panels edit the DEFAULTS: nothing is saved for any game, every game nobody touched yet starts from them, a commentator's change stays with its own game. */
const OPT_KEYS = ['scoreMode', 'startTeam', 'courtMode', 'courtScale', 'courtLogos', 'courtFit', 'startOutlineOn', 'startOutlineSize', 'startOutlineColor', 'courtOutlineOn', 'courtOutlineSize', 'courtOutlineColor', 'startPhotoScale', 'startPtsScale', 'startPoints', 'leaderColors', 'leaderOutlineOn', 'leaderOutlineSize', 'statOutlineOn', 'statOutlineSize', 'statOutlineColor', 'leaderShadowOn', 'leaderShadowSize', 'leaderTextShadow', 'leaderRound'];
const DEF_VIEWS = ['livestat', 'liveteam', 'liveleaders', 'livex', 'livestart', 'livecourt', 'livescore', 'livebox'];
const optSnapshot = () => JSON.parse(JSON.stringify(Object.fromEntries(OPT_KEYS.map(k => [k, S[k]]))));
async function pushOptDefaults() {
  const o = optSnapshot();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(adminKey())}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ optDefaults: o }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    S.optDefaults = (await r.json()).optDefaults || {}; saveStatus('ok', 'Az alapbeállítás elmentve – minden ÚJ meccs ezzel indul.');
  } catch (e) { saveStatus('bad', `Nem sikerült elmenteni az alapbeállítást: ${e.message}.`); }
}
function enterDefEdit() {
  S.keep = { graphic: S.graphic, opts: optSnapshot() }; applyOpts(defLive()); S.editDef = true; S.graphic = S.defView;
  saveStatus('ok', 'Alapbeállítás szerkesztése – semmi nem kerül adásba.'); renderDefaults(); refreshView();
}
function exitDefEdit(render = true) {
  clearTimeout(pushTimer); if (!S.editDef) return;
  S.editDef = false; if (S.keep) { Object.assign(S, S.keep.opts, { graphic: S.keep.graphic }); S.keep = null; }
  if (render) { renderDefaults(); refreshView(); }
}
const defBanner = () => S.editDef ? `<div class="logoBox" style="margin-bottom:10px"><b>ALAPBEÁLLÍTÁS szerkesztése – minden ÚJ meccsre</b> <small class="hint">(amit itt átállítasz, azzal indul minden meccs, amelyhez még senki nem nyúlt; a már megnyitott meccsek és a közvetítők saját módosításai nem változnak. Semmi nem kerül adásba.)</small>
  <label>Melyik grafika <select id="defView">${DEF_VIEWS.map(g => `<option value="${g}" ${S.graphic === g ? 'selected' : ''}>${esc(COL_LABEL[g] || GRAPHICS[g])}</option>`).join('')}</select></label> <button type="button" class="ghost" id="defDone">Kész – vissza a meccshez</button></div>` : '';

/** Referee change alerts (admin link only, owner 2026-12-13): the collector writes every change of an ALREADY KNOWN referee / controller to data/referee_changes.json; the page asks the server (it reads GitHub's newest copy) every minute and shows what is new, the loaded game's change in red, until the admin clicks "Rendben". */
const REF_SEEN = 'nbia.live.refseen', REF_WINDOW = 36 * 3600 * 1000;
let refChanges = [];
const refSeen = () => { try { return JSON.parse(ls.get(REF_SEEN) || '{}') || {}; } catch { return {}; } };
const refText = c => { const who = a => a.join(', '); return c.kind === 'controller' ? `ellenőr: ${who(c.removed)} helyett ${who(c.added)}` : (c.removed.length === 1 && c.added.length === 1 ? `${who(c.removed)} helyett ${who(c.added)}` : `kikerült: ${who(c.removed) || '–'}; bekerült: ${who(c.added) || '–'}`); };
function renderRefAlert() {
  const box = $('refAlert'); if (!box) return;
  const seen = refSeen(), now = Date.now(), cur = gameCode($('game').value);
  const list = S.isAdmin ? refChanges.filter(c => !seen[c.id] && now - Date.parse(c.at) < REF_WINDOW).sort((a, b) => (b.game === cur) - (a.game === cur) || Date.parse(b.at) - Date.parse(a.at)) : [];
  box.hidden = !list.length;
  box.innerHTML = list.map(c => `<div class="ra ${c.game === cur ? 'cur' : ''}"><span class="tx"><b>${c.kind === 'controller' ? 'Ellenőr-változás' : 'Játékvezető-változás'}</b> · ${esc(c.home)} – ${esc(c.away)} (${new Date(c.at).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}): ${esc(refText(c))}${c.game === cur ? ' <b>– ez a betöltött meccs!</b>' : ''}</span><button type="button" class="refOk" data-id="${esc(c.id)}">Rendben</button></div>`).join('');
}
async function pollRefChanges() {
  if (!S.isAdmin) return renderRefAlert();
  try {
    const r = await fetch(`../referee-changes?${tokenQ().slice(1)}`, { cache: 'no-store' });
    if (r.ok) refChanges = (await r.json()).changes || [];
  } catch { /* offline / old server: the last list stays */ }
  renderRefAlert();
}
document.addEventListener('click', e => { const b = e.target.closest?.('.refOk'); if (!b) return; const seen = refSeen(); seen[b.dataset.id] = 1; ls.set(REF_SEEN, JSON.stringify(Object.fromEntries(Object.entries(seen).filter(([id]) => refChanges.some(c => c.id === id))))); renderRefAlert(); });
setInterval(pollRefChanges, 60000);

function fixedLink() {
  const game = gameCode($('game').value);
  return game ? new URL(`overlay.html?${fixedLinkQuery({ game, token: $('token').value.trim() })}`, location.href).href : '';
}
/** Copy button feedback: green "Másolva ✓" for a moment. The full link (with the real key) is always what is copied. */
async function copyText(btn, text, label) {
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Másolva ✓'; btn.classList.add('done'); }
  catch { btn.textContent = 'Nem sikerült másolni'; }
  setTimeout(() => { btn.textContent = label; btn.classList.remove('done'); }, 2500);
}
$('onair').addEventListener('click', async e => { const b = e.target.closest('.catCopy'); if (!b) return; const g = b.dataset.g; await copyText(b, catUrl(g), 'Link másolása'); if (b.classList.contains('done')) { copiedG = g; setTimeout(() => { if (copiedG === g) copiedG = null; }, 2500); } });

/** Match card (teams, league, date) and the freshness dot of the match data. */
function readableOn(hex) { const n = parseInt(hex.slice(1), 16), l = ((n >> 16 & 255) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114); return l > 150 ? '#000' : '#fff'; }
const badge = (t, c) => `<span class="lc-badge" style="background:${c || '#394457'};color:${c ? readableOn(c) : '#fff'}">${esc(t || '?')}</span>`;
function matchCardHtml() {
  const g = S.parsed, game = gameCode($('game').value);
  if (!game) return ['empty', 'Nincs meccs betöltve'];
  if (!g) return ['empty', `Meccs: ${esc(game)} – az adatok betöltése…`];
  const code = sd => { try { return teamCode(gameLeague(game), g, sd, '') || g.teams[sd].short.slice(0, 3).toUpperCase(); } catch { return String(g.teams[sd].short).slice(0, 3).toUpperCase(); } };
  const lg = gameLeague(game) === 'women' ? 'Női' : 'Férfi', started = g.score.home + g.score.away > 0;
  return ['', `${badge(code('home'), g.teams.home.color)}<div class="tm"><b>${esc(g.teams.home.name || g.teams.home.short)} – ${esc(g.teams.away.name || g.teams.away.short)}${started ? ` (${g.score.home}–${g.score.away})` : ''}</b><small>${esc(g.league || lg)}${g.date ? ' · ' + esc(g.date) : ''} · betöltve</small></div>${badge(code('away'), g.teams.away.color)}`];
}
function paintMatchCard() { const [cls, html] = matchCardHtml(); const c = $('matchCard'); c.className = 'lc-card-m ' + cls; c.innerHTML = html; }
let dataAt = 0, serverOk = null;
function setServer(ok) { serverOk = ok; paintStatus(); }
function paintStatus() {
  $('dotServer').className = 'lc-dot ' + (serverOk === null ? '' : serverOk ? 'ok' : 'bad'); $('txtServer').textContent = serverOk === null ? 'Szerver: kapcsolódás…' : serverOk ? 'Szerver: kapcsolódva' : 'Szerver: nem elérhető';
  const age = dataAt ? Math.round((Date.now() - dataAt) / 1000) : null;
  $('dotData').className = 'lc-dot ' + (age === null ? '' : age < 45 ? 'ok' : age < 180 ? 'warn' : 'bad');
  $('txtData').textContent = age === null ? 'Meccsadat: –' : `Meccsadat: ${age < 90 ? age + ' mp-e' : Math.round(age / 60) + ' perce'} frissült`;
}
setInterval(paintStatus, 1000);
/** The feed is looked at again every 15 s (the relay caches it): keeps the freshness dot honest and the card's score current. It never redraws the settings. */
async function pollFeed() {
  const game = gameCode($('game').value); if (!game || document.hidden || !S.parsed) return;
  try {
    const r = await fetch(`../live?game=${game}&kind=full${tokenQ()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status);
    const g = parseGame(decodeFeed(await r.text()), game); if (!g || gameCode($('game').value) !== game) return;
    dataAt = Date.now(); S.parsed.score = g.score; S.parsed.date = g.date || S.parsed.date; paintMatchCard(); setServer(true);
  } catch { /* the dot ages by itself */ }
}
setInterval(pollFeed, 15000);

/** Preview = the link of the selected graphic (what its OBS source shows); with nothing selected the main link. The permanent link below is the main link. */
function refreshView() {
  onAirHtml(); $('opts').innerHTML = optionsHtml(); paintMatchCard(); renderRefAlert();
  const sel = S.graphic !== 'off' ? COL_LABEL[S.graphic] : '';
  $('sTitle').textContent = sel || 'Nincs adásban'; $('sHint').textContent = sel ? 'A kijelölt mutatók jelennek meg a grafikán. Mentés automatikus.' : 'Válassz egy grafikát az oszlopok közül.';
  const url = fixedLink(); $('link').value = url ? maskUrl(url) : 'Adj meg egy meccs-linket vagy kódot.'; $('copy').disabled = !url;
  const pv = url && S.graphic !== 'off' && OVERLAY_GRAPHICS[S.graphic] ? catUrl(S.graphic) : url;
  $('prevCap').textContent = pv === url ? 'a fő link képe' : 'ugyanaz a kép, amit az OBS-link ad';
  const f = $('prev');
  if (pv && f.dataset.url !== pv) { f.dataset.url = pv; f.style.width = '1920px'; f.style.height = '1080px'; f.src = pv; }
  if (!pv) { f.removeAttribute('src'); delete f.dataset.url; }
  fitPreview();
}
function fitPreview() { // the picture is always the whole 1920×1080 frame scaled to the box (in full screen: centred, whole picture visible)
  const wrap = $('prevWrap'), w = wrap.clientWidth || 960, h = wrap.clientHeight || 540, fs = document.fullscreenElement === wrap, k = fs ? Math.min(w / 1920, h / 1080) : w / 1920;
  $('prev').style.transform = `scale(${k})`; $('prev').style.left = fs ? `${(w - 1920 * k) / 2}px` : '0'; $('prev').style.top = fs ? `${(h - 1080 * k) / 2}px` : '0';
}
document.addEventListener('fullscreenchange', fitPreview);
addEventListener('resize', fitPreview);

/** What is already on air for this game (another laptop, an earlier visit): the controls start from it, unless the user has already clicked something in the meantime. */
/** Sets every per-game LOOK option of the builder state from a normalised live object (a game's saved state, or the owner's defaults); what is missing gets the built-in value. */
function applyOpts(l) {
  S.leaderColors = l.leaderColors || {}; S.leaderOutlineOn = l.leaderOutlineOn !== false; S.leaderOutlineSize = l.leaderOutlineSize ?? photoOutlineSize(); S.statOutlineOn = l.statOutlineOn === true; S.statOutlineSize = l.statOutlineSize ?? photoOutlineSize(); S.statOutlineColor = l.statOutlineColor || '#ffffff'; S.leaderShadowOn = l.leaderShadowOn !== false; S.leaderShadowSize = l.leaderShadowSize ?? LEADER_SHADOW_DEFAULT; S.leaderTextShadow = l.leaderTextShadow ?? 3; S.leaderRound = l.leaderRound === true; S.startOutlineOn = l.startOutlineOn === true; S.startOutlineSize = l.startOutlineSize ?? photoOutlineSize(); S.startOutlineColor = l.startOutlineColor || '#ffffff'; S.courtOutlineOn = l.courtOutlineOn === true; S.courtOutlineSize = l.courtOutlineSize ?? photoOutlineSize(); S.courtOutlineColor = l.courtOutlineColor || '#ffffff'; S.startPhotoScale = startPhotoScale(l.startPhotoScale); S.startPtsScale = startPtsScale(l.startPtsScale); S.startPoints = l.startPoints !== false; S.startTeam = l.startTeam === 'name' ? 'name' : 'logo'; S.courtMode = l.courtMode === 'circle' ? 'circle' : 'photo'; S.courtScale = l.courtScale || {}; S.courtLogos = l.courtLogos || {}; S.scoreMode = scoreMode(l.scoreMode); S.courtFit = l.courtFit || {};
}
const defLive = () => normOnAir({ graphic: 'off', ...S.optDefaults }).live; // the owner's defaults, normalised like a state
async function loadState(game, t0) { // t0: the click counter when loadGame STARTED (a click during any later await must win)
  try {
    const r = await fetch(`../live-state?game=${game}${tokenQ()}`, { cache: 'no-store' });
    if (!r.ok || t0 !== touchSeq) return;
    const j = await r.json(), n = normOnAir(j.state);
    if (t0 !== touchSeq) return;
    if (!(j.rev > 0)) { S.graphic = 'liveteam'; firstPick = true; return; } // nothing was ever put on air for this game: the team comparison is the default (owner 2026-11-27)
    S.graphic = n.graphic; S.side = n.live.side; S.player = n.live.player || ''; S.auto = n.live.auto === true; S.corner = n.live.corner || '';
    S.stats = n.live.stats || []; S.teamStats = n.live.teamStats || []; S.leaderStats = n.live.leaderStats || []; S.xStats = n.live.xStats || [];
    applyOpts(n.live); S.startOrder = n.live.startOrder || {}; S.scoreNames = n.live.scoreNames || {};
  } catch { /* offline: start from nothing */ }
}
/** The global look from the server, and whether this browser holds the right admin key (then, and only then, the look controls appear). */
async function loadConfig() {
  const key = adminKey();
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}${key ? '&admin=' + encodeURIComponent(key) : ''}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    const j = await r.json();
    if (typeof j.look === 'string') S.teamLook = j.look;
    S.defaults = j.defaults && typeof j.defaults === 'object' ? j.defaults : {};
    S.background = j.background === 'bw' ? 'bw' : 'color';
    S.hiddenX = Array.isArray(j.hiddenX) ? j.hiddenX : []; S.cornerX = !!j.cornerX; S.cornerXHidden = j.cornerXHidden === true;
    if (j.logo && typeof j.logo === 'object') S.logos = j.logo;
    if (j.courtLogo && typeof j.courtLogo === 'object') S.court = { ...S.court, ...j.courtLogo };
    S.hiddenG = Array.isArray(j.hiddenG) ? j.hiddenG : ['livecourt'];
    S.optDefaults = j.optDefaults && typeof j.optDefaults === 'object' ? j.optDefaults : {};
    S.boxStyle = j.boxStyle && typeof j.boxStyle === 'object' ? j.boxStyle : {};
    S.isAdmin = j.admin === true; setServer(true);
    if (key && !S.isAdmin) { ls.set('nbia.live.admin', ''); $('adminInfo').textContent = 'Az admin kulcs hibás, ezért a megjelenés nem állítható.'; } else $('adminInfo').textContent = '';
  } catch { S.isAdmin = false; setServer(false); } // old server / offline: no look controls (the overlay keeps its look)
  $('defaultsBox').hidden = !S.isAdmin; renderDefaults(); onAirHtml(); pollRefChanges(); // the columns follow the owner's list of visible graphics
  loadVersion();
}
/** Which code the central computer runs (everybody sees it); the owner (admin link) also sees whether a newer one exists and gets the "Frissítés most" button. */
async function loadVersion() {
  try {
    const r = await fetch(`../live-version?${tokenQ().slice(1)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`);
    const v = await r.json();
    S.version = v;
    const stamp = v.head ? `Szerver verzió: ${v.head}${v.date ? ' (' + v.date + ')' : ''}` : 'Szerver verzió: ismeretlen';
    const status = !S.isAdmin ? '' : v.behind === null || v.behind === undefined ? ' – az újabb változat keresése most nem sikerült' : v.behind > 0 ? ` – ${v.behind} újabb változat érhető el, nyomd meg a Frissítés most gombot` : ' – ez a legfrissebb változat';
    $('versionInfo').textContent = stamp + status;
    $('updateRow').hidden = !S.isAdmin;
  } catch { $('versionInfo').textContent = ''; $('updateRow').hidden = true; } // an old server has no /live-version: nothing to show
}
/** "Frissítés most": the server pulls the newest code and restarts itself; the page waits for the new version and reloads. */
async function updateNow() {
  if (!S.isAdmin || !confirm('A szerver most frissül és újraindul (pár másodperc). Ne csináld élő adás közben. Mehet?')) return;
  const msg = $('updateMsg'), before = S.version?.head;
  msg.textContent = 'Frissítés folyamatban…';
  try {
    const r = await fetch(`../live-update?${tokenQ().slice(1)}&admin=${encodeURIComponent(adminKey())}`, { method: 'POST' });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás kulcs' : `a kiszolgáló ${r.status}`);
    const j = await r.json(); msg.textContent = j.message;
    if (!j.ok || !j.changed) return loadVersion();
    if (!j.restarting) return loadVersion();
    for (let i = 0; i < 30; i++) { // the server is gone for a few seconds; ask until it answers with the new version
      await new Promise(res => setTimeout(res, 2000));
      try { const v = await (await fetch(`../live-version?${tokenQ().slice(1)}`, { cache: 'no-store' })).json(); if (v.head && v.head !== before) { msg.textContent = 'Kész, az új változat fut. Az oldal újratöltődik…'; return setTimeout(() => location.reload(), 800); } } catch { /* still restarting */ }
    }
    msg.textContent = 'A szerver nem jelentkezett vissza időben: nézd meg az indító ablakát.';
  } catch (e) { msg.textContent = `Nem sikerült: ${e.message}.`; }
}
/** The owner picks a look: it goes to the server at once and every overlay follows within a second or two. */
async function setLook(look) {
  if (!TEAM_LOOKS.includes(look) || !S.isAdmin) return;
  const info = $('lookInfo') || $('pushInfo');
  try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(adminKey())}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ look }) });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás kulcs' : `a kiszolgáló ${r.status}`);
    S.teamLook = (await r.json()).look; info.textContent = 'Elmentve – az OBS-ben egy-két másodpercen belül megjelenik.';
  } catch (e) { info.textContent = `Nem sikerült elmenteni: ${e.message}.`; await loadConfig(); }
  renderDefaults(); if ($('teamLook')) $('teamLook').value = S.teamLook;
}
/** The FullField game of this netcasting game and what the statbuilt feed carries for it now (greys the ticks that have no data). */
async function loadX(game, seq, quiet = false) {
  try {
    const lg = gameLeague(game), get = async f => { const r = await fetch(`../data/${f}`, { cache: 'no-store' }); if (!r.ok) throw new Error(f); return r.json(); };
    const [games, fx] = await Promise.all([get('statbuilt_games.json'), get(`${lg}.json`)]), hit = xGameFor(game, fx.matches, games, lg);
    if (seq !== loadSeq) return;
    $('idInfo').textContent = hit ? `Azonosítók – Hunbasket / netcasting: ${game} · statbuilt (FullField): ${hit.gid}` : '';
    if (!hit) { S.xData = null; S.xInfo = 'Ez a meccs nincs a haladó statisztika meccslistájában (data/statbuilt_games.json) – a grafika nem tud adatot kapni.'; }
    else {
      const r = await fetch(`../stat?gid=${hit.gid}${tokenQ()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs' : `a statisztikai forrás nem érhető el (${r.status}${r.status === 424 ? ': ' + (await r.text()).slice(0, 120) : ''})`);
      S.xData = await r.json(); S.xCtx = projectionCtx(S.xData, resultsFromMatches(fx.matches), hit.names, lg);
      const st = S.xData.state || {}; S.xInfo = `Meccs: ${S.xData.info?.teams?.h?.name || ''} ${st.h ?? ''}–${st.a ?? ''} ${S.xData.info?.teams?.a?.name || ''} (${st.final ? 'vége' : st.live ? 'élő' : 'még nem kezdődött el'}).`;
    }
  } catch (e) { S.xData = null; S.xInfo = `A haladó statisztika adatai most nem tölthetők be (${e.message}).`; }
  if (!quiet && seq === loadSeq && S.graphic === 'livex' && !document.querySelector('#opts :focus')) $('opts').innerHTML = optionsHtml();
}
/** A statbuilt (FullField) game id typed into the game field becomes the Hunbasket code of the same game (the links always use the Hunbasket code). */
async function resolveTypedGid() {
  const raw = $('game').value.trim();
  if (gameCode(raw) || !/(?:^|[^\d])\d{5,9}(?:$|[^\d])/.test(raw)) return;
  try {
    const get = async f => { const r = await fetch(`../data/${f}`, { cache: 'no-store' }); if (!r.ok) throw new Error(f); return r.json(); };
    const [games, men, women] = await Promise.all([get('statbuilt_games.json'), get('men.json'), get('women.json')]), hit = xFindGame(raw, { men: men.matches, women: women.matches }, games);
    if (hit) { $('game').value = hit.code; $('idInfo').textContent = ''; } else $('idInfo').textContent = 'Ez a statbuilt meccsazonosító nincs a meccslistában (data/statbuilt_games.json) – írd be a Hunbasket / netcasting kódot.';
  } catch { $('idInfo').textContent = 'A meccslista most nem tölthető be.'; }
}
async function loadGame() {
  await resolveTypedGid();
  const game = gameCode($('game').value), seq = ++loadSeq, t0 = touchSeq;
  if (S.editDef) exitDefEdit(false);
  const isNew = game !== lastGame;
  S.players = []; S.teams = null; S.game = game; if (S.game !== lastGame) { S.graphic = 'off'; S.side = 'home'; S.player = ''; S.auto = true; S.corner = '';  /* owner 2026-12-05: a new game starts with the last scorer on automatically */ S.stats = []; S.teamStats = []; S.leaderStats = []; S.xStats = []; S.xData = null; S.xInfo = ''; applyOpts(defLive()); S.startOrder = {}; S.scoreNames = {}; S.parsed = null; lastGame = game; }
  await loadConfig();
  if (isNew) applyOpts(defLive()); // a game nobody has touched starts from the owner's defaults (a saved game's own state is loaded below and wins)
  if (seq !== loadSeq) return;
  ls.set('nbia.live.game', $('game').value); ls.set('nbia.live.token', $('token').value.trim());
  if (!game) { $('gameInfo').textContent = ''; S.graphic = 'off'; return refreshView(); }
  $('gameInfo').textContent = 'Betöltés…';
  firstPick = false;
  await loadState(game, t0);
  if (seq !== loadSeq) return;
  loadX(game, seq); // advanced stats: the game's FullField id and a first look at what the feed carries (does not block anything)
  refreshView();
  if (firstPick) { firstPick = false; push(); } // the default (team comparison) goes on air right away; a saved choice, also "Nincs adásban", is never replaced
  try {
    const r = await fetch(`../live?game=${game}&kind=full${tokenQ()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs' : `a kiszolgáló ${r.status}`);
    const g = parseGame(decodeFeed(await r.text()), game);
    if (!g) throw new Error('a hírcsatorna nem értelmezhető');
    if (needsOfficialNames(g)) { try { const n = await fetch(`../mkosz?game=${game}${tokenQ()}`, { cache: 'no-store' }); if (n.ok) applyOfficialNames(g, (await n.json()).names); } catch { /* the feed's spelling stays */ } }
    if (seq !== loadSeq) return;
    S.teams = { home: g.teams.home.short, away: g.teams.away.short }; S.parsed = g; dataAt = Date.now();
    if (!S.store && S.isAdmin) { try { S.store = await loadDashboard(async f => { const r = await fetch(`../data/${f}`, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); } catch { /* the list stays empty */ } }
    S.players = ['home', 'away'].flatMap(side => playedPlayers(g, side).map(p => ({ ...p, side })));
    if (!S.players.some(p => p.code === S.player)) S.player = S.players.find(p => p.side === S.side)?.code || '';
    $('gameInfo').textContent = `${g.teams.home.short} ${g.score.home}–${g.score.away} ${g.teams.away.short} (${gameLeague(game) === 'women' ? 'női' : 'férfi'}) – a link akkor is jó, ha a meccs még nem kezdődött el.`;
  } catch (e) { $('gameInfo').textContent = `A meccs adatai most nem tölthetők be (${e.message}); a link ettől még elkészül.`; }
  refreshView();
}

document.addEventListener('click', e => { // a column's picker (or "Nincs adásban"): that graphic is on air, the main link follows
  const b = e.target.closest('.onairBtn'); if (!b || b.disabled) return;
  touchSeq++; S.graphic = b.dataset.g; refreshView(); pushSoon();
});
/** The two colour fields of the box score (picker + hex code each): true when the event was theirs. */
function boxColorEvent(e) {
  const id = e.target.id, m = /^bx(On|Off|Shadow|Head|Line)(Hex)?$/.exec(id); if (!m) return false;
  const k = m[1], isHex = !!m[2], hex = normHex(e.target.value);
  if (isHex) { e.target.style.outline = hex || !e.target.value ? '' : '2px solid var(--warn, #e0a030)'; if (hex) $('bx' + k).value = hex; } else $('bx' + k + 'Hex').value = e.target.value; // the picker and the hex field show the same colour
  if (hex) { S.boxStyle = { ...S.boxStyle, [k.toLowerCase()]: hex }; boxPending[k.toLowerCase()] = hex; clearTimeout(boxT); boxT = setTimeout(() => { const p = boxPending; boxPending = {}; setBoxStyle(p); }, 250); }
  return true;
}
let boxT = 0, boxPending = {}; // several colours changed within the pause go out in one save
document.addEventListener('click', e => { // the owner's defaults mode (see enterDefEdit)
  if (e.target.id === 'defEdit') { if (S.editDef) exitDefEdit(); else enterDefEdit(); }
  if (e.target.id === 'defDone') exitDefEdit();
});
$('opts').addEventListener('change', e => {
  if (e.target.id === 'defView') { S.defView = S.graphic = e.target.value; refreshView(); return; }
  if (e.target.id === 'kOutlineHex') { e.target.value = normHex(e.target.value) || $('kOutlineColor').value; e.target.style.outline = ''; return; } // leaving the field with a broken code: back to the colour in use
  if (e.target.id === 'xShowEmpty') { ls.set(X_EMPTY, e.target.checked ? '1' : ''); $('opts').innerHTML = optionsHtml(); return; }
  if (e.target.id === 'teamLook') return setLook(e.target.value); // the global look, not part of a game's choice
  touchSeq++;
  if (e.target.id === 'scMode') { S.scoreMode = scoreMode(e.target.value); pushSoon(); return; }
  if (e.target.classList?.contains('scName')) { const t = e.target.value.trim().toUpperCase().replace(/[^A-Z0-9ÁÉÍÓÖŐÚÜŰ]/g, '').slice(0, 4); e.target.value = t; if (t) S.scoreNames[e.target.dataset.side] = t; else delete S.scoreNames[e.target.dataset.side]; pushSoon(); return; }
  if (e.target.id === 'cFitAnchor') { S.courtFit = { ...S.courtFit, a: e.target.value }; pushSoon(); return; }
  if (e.target.classList?.contains('cLogo')) { const sd = e.target.dataset.side, cur = courtLogoPos(S.courtLogos, sd), v = Number(e.target.value); S.courtLogos[sd] = { ...cur, [e.target.dataset.axis]: Number.isFinite(v) ? v : cur[e.target.dataset.axis] }; $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (boxColorEvent(e)) return;
  if (e.target.id === 'kTeam') { touchSeq++; S.startTeam = e.target.value === 'name' ? 'name' : 'logo'; push(); return; }
  if (e.target.id === 'cMode') { S.courtMode = e.target.value === 'circle' ? 'circle' : 'photo'; pushSoon(); return; }
  if (e.target.id === 'side' || e.target.id === 'player') { S.auto = false; if ($('autoScorer')) $('autoScorer').checked = false; } // a manual pick of the team / player ends the automatic mode (the click must never be overwritten)
  if (e.target.id === 'side') { S.side = e.target.value; S.player = S.players.find(p => p.side === S.side)?.code || ''; $('opts').innerHTML = optionsHtml(); }
  readOptions(); pushSoon();
  if (e.target.classList?.contains('xStat')) xCounts();
});
$('opts').addEventListener('toggle', e => { if (e.target.classList?.contains('xGroup')) xRemember(); if (e.target.classList?.contains('tech')) techOpen = e.target.open; }, true); // 'toggle' does not bubble
$('opts').addEventListener('input', e => {
  if (boxColorEvent(e)) return; // the slider and the colour pickers act while they are moved (pushes are debounced)
  if (e.target.id === 'lShadowSize') $('lShadowOut').textContent = e.target.value;
  if (e.target.id === 'lOutlineSize') $('lOutlineOut').textContent = e.target.value;
  if (e.target.id === 'lTextShadow') { $('lTextShadowOut').textContent = e.target.value; touchSeq++; readOptions(); pushSoon(); return; }
  if (e.target.classList?.contains('lColor')) { const h = document.querySelector(`.lColorHex[data-k="${e.target.dataset.k}"]`); if (h) h.value = e.target.value; } // the picker and the hex field show the same colour
  if (e.target.classList?.contains('lColorHex')) { const h = normHex(e.target.value); e.target.style.outline = h || !e.target.value ? '' : '2px solid var(--warn, #e0a030)'; if (h) { document.querySelector(`.lColor[data-k="${e.target.dataset.k}"]`).value = h; touchSeq++; readOptions(); pushSoon(); } return; }
  if (e.target.id === 'sOutlineSize') $('sOutlineOut').textContent = e.target.value;
  if (e.target.id === 'kOutlineSize') $('kOutlineOut').textContent = e.target.value;
  if (e.target.id === 'kOutlineColor') $('kOutlineHex').value = e.target.value; // the picker and the hex field show the same colour
  if (e.target.id === 'kOutlineHex') { const h = normHex(e.target.value); e.target.style.outline = h || !e.target.value ? '' : '2px solid var(--warn, #e0a030)'; if (h) { $('kOutlineColor').value = h; touchSeq++; readOptions(); pushSoon(); } } // a valid hex code (#ffc929, ffc929, #fc2) acts while it is typed
  if (['lShadowSize', 'lOutlineSize', 'sOutlineSize', 'sOutlineColor', 'kOutlineSize', 'kOutlineColor'].includes(e.target.id) || e.target.classList.contains('lColor')) { touchSeq++; readOptions(); pushSoon(); }
});
$('opts').addEventListener('click', e => {
  if (e.target.classList?.contains('bxReset')) { setBoxStyle({ on: '', off: '', shadow: '', head: '', line: '' }).then(() => { $('opts').innerHTML = optionsHtml(); }); return; }
  const chip = e.target.closest('.pchip'); // quick player picker (Játékos-betét): both teams at a glance; a manual pick ends the automatic mode
  if (chip) { touchSeq++; S.auto = false; S.side = chip.dataset.side; S.player = chip.dataset.code; $('opts').innerHTML = optionsHtml(); readOptions(); pushSoon(); return; }
  if (e.target.classList.contains('ptBigger') || e.target.classList.contains('ptSmaller') || e.target.classList.contains('ptReset')) { touchSeq++; S.startPtsScale = e.target.classList.contains('ptReset') ? 100 : startPtsScale(S.startPtsScale + (e.target.classList.contains('ptBigger') ? 10 : -10)); $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (e.target.classList.contains('stBigger') || e.target.classList.contains('stSmaller') || e.target.classList.contains('stSizeReset')) { touchSeq++; S.startPhotoScale = e.target.classList.contains('stSizeReset') ? 100 : startPhotoScale(S.startPhotoScale + (e.target.classList.contains('stBigger') ? 10 : -10)); $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (e.target.classList.contains('cFitBigger') || e.target.classList.contains('cFitSmaller')) { touchSeq++; S.courtFit = { ...S.courtFit, s: courtFit({ s: courtFit(S.courtFit).s + (e.target.classList.contains('cFitBigger') ? 10 : -10) }).s }; $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (e.target.classList.contains('cLogoReset')) { touchSeq++; delete S.courtLogos[e.target.dataset.side]; $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (e.target.classList.contains('cBigger') || e.target.classList.contains('cSmaller') || e.target.classList.contains('cReset')) { touchSeq++; const k = e.target.dataset.k; if (e.target.classList.contains('cReset')) delete S.courtScale[k]; else S.courtScale[k] = courtScale(courtScale(S.courtScale[k]) + (e.target.classList.contains('cBigger') ? 10 : -10)); if (S.courtScale[k] === 100) delete S.courtScale[k]; $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  const row = e.target.closest('[data-code]'), rb = e.target.closest('.stReset');
  if (rb) { touchSeq++; delete S.startOrder[rb.dataset.side]; $('opts').innerHTML = optionsHtml(); pushSoon(); return; }
  if (row && (e.target.classList.contains('stUp') || e.target.classList.contains('stDown'))) {
    touchSeq++; const side = row.dataset.side, cur = liveStarters(S.store, gameLeague(S.game || ''), S.parsed, side, S.startOrder[side]).list.map(p => p.code);
    S.startOrder[side] = moveCode(cur, row.dataset.code, e.target.classList.contains('stUp') ? -1 : 1); $('opts').innerHTML = optionsHtml(); pushSoon(); return;
  }
  if (e.target.id === 'xOpenAll' || e.target.id === 'xCloseAll') { for (const d of document.querySelectorAll('#opts details.xGroup')) d.open = e.target.id === 'xOpenAll'; xRemember(); }
  if (e.target.id === 'lReset') { touchSeq++; S.leaderColors = {}; $('opts').innerHTML = optionsHtml(); pushSoon(); } });
$('defaults').addEventListener('input', e => { if (e.target.id === 'courtOpacity') $('courtOpacityOut').textContent = e.target.value; });
$('defaults').addEventListener('change', e => {
  if (e.target.id === 'defaultLook') return setLook(e.target.value);
  if (e.target.id === 'defaultBg') return setBackground(e.target.value);
  if (e.target.classList?.contains('gVis')) { const hidden = [...document.querySelectorAll('#defaults .gVis')].filter(c => !c.checked).map(c => c.value); return setHiddenG(hidden); }
  if (e.target.id === 'cornerXOn') return (async () => { const info = $('cornerXInfo'); try {
    const r = await fetch(`../live-config?${tokenQ().slice(1)}&admin=${encodeURIComponent(adminKey())}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cornerXHidden: !e.target.checked }) });
    if (!r.ok) throw new Error(`a kiszolgáló ${r.status}`); S.cornerXHidden = !e.target.checked; if (info) info.textContent = S.cornerXHidden ? 'Elrejtve – az OBS-ben egy-két másodpercen belül érvényes.' : 'Bekapcsolva – az OBS-ben egy-két másodpercen belül érvényes.';
  } catch (err) { if (info) info.innerHTML = `<span style="color:var(--warn)">Nem sikerült: ${esc(err.message)}.</span>`; } })();
  if (e.target.id === 'courtOn') return setCourtLogo({ on: e.target.checked });
  if (e.target.id === 'courtWhite') return setCourtLogo({ white: e.target.checked });
  if (e.target.id === 'courtOpacity') return setCourtLogo({ opacity: Number(e.target.value) });
  if (e.target.id === 'logoG') { S.logoG = e.target.value; $('logoFields').innerHTML = logoFieldsHtml(); $('logoInfo').textContent = ''; return; }
  if (e.target.id === 'logoOn') return setLogo({ on: e.target.checked });
  if (e.target.id === 'logoKind') return setLogo({ kind: e.target.value });
  if (['logoX', 'logoY', 'logoW'].includes(e.target.id)) return setLogo({ [e.target.id.slice(4).toLowerCase()]: Number(e.target.value) });
  if (e.target.classList?.contains('hxCat')) { for (const r of document.querySelectorAll(`#defaults .hxRow[data-g="${e.target.dataset.g}"]`)) r.checked = e.target.checked; }
  if (e.target.classList?.contains('hxCat') || e.target.classList?.contains('hxRow')) return setHiddenX([...document.querySelectorAll('#defaults .hxRow:not(:checked)')].map(r => r.value));
  const p = DEF_PANELS.find(q => q[2] === e.target.className); if (p) pushDefaultsSoon(p[0], ticked(p[2]));
});
$('updateNow').onclick = updateNow;
$('game').onchange = loadGame;
$('token').onchange = loadGame;
$('copy').onclick = () => copyText($('copy'), fixedLink(), 'Másolás');

// Today's and the coming games of the two NB I/A leagues: the Hunbasket match address ends in the very code the netcasting feed uses (…/whun/whun_135579 → ?whun_135579)
async function loadSchedule() {
  const pick = $('gamePick'), rows = [], now = new Date(), from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), to = new Date(+from + 9 * 864e5);
  for (const [lg, label] of [['men', 'Férfi'], ['women', 'Női']]) {
    try {
      const j = await (await fetch(`../data/${lg}.json`, { cache: 'no-store' })).json();
      for (const m of j.matches || []) {
        const d = String(m.date || '').match(/(\d{4})\.\s*(\d{2})\.\s*(\d{2})/), code = gameCode(m.url);
        if (!d || !code) continue;
        const dt = new Date(+d[1], +d[2] - 1, +d[3]);
        if (dt >= from && dt <= to) rows.push({ dt, code, text: `${label} · ${d[2]}.${d[3]}. ${m.time || ''} · ${m.home} – ${m.away}${m.status === 'finished' ? ' (vége)' : ''}` });
      }
    } catch { /* offline: the code can still be pasted */ }
  }
  rows.sort((a, b) => a.dt - b.dt || a.text.localeCompare(b.text, 'hu'));
  pick.innerHTML = `<option value="">${rows.length ? '– válassz meccset –' : '(nincs közelgő meccs az adatokban)'}</option>` + rows.map(r => `<option value="${r.code}">${esc(r.text)}</option>`).join('');
}
$('gamePick').onchange = e => { if (e.target.value) { $('game').value = e.target.value; loadGame(); } };
setInterval(async () => { // advanced stats: look at the feed again now and then (rows without data may get some during the game); redraw the list only when the hidden set changed and nothing in it is being used
  if (S.graphic !== 'livex' || !S.game || document.hidden) return;
  const before = JSON.stringify(X_STATS.map(x => xHasData(x, S.xData || {}, S.xCtx)));
  await loadX(S.game, loadSeq, true);
  if (JSON.stringify(X_STATS.map(x => xHasData(x, S.xData || {}, S.xCtx))) !== before && !document.querySelector('#opts :focus')) $('opts').innerHTML = optionsHtml();
}, 20000);
window.__builder = { state: () => ({ ...S }), link: () => fixedLink(), catLink: g => catUrl(g) };

// ---- control-page conveniences (nothing here changes what is sent to the server) ----
$('loadBtn').onclick = loadGame;
$('tokBtn').onclick = () => { showToken = !showToken; $('token').type = showToken ? 'text' : 'password'; $('tokBtn').textContent = showToken ? 'Token elrejtése' : 'Token mutatása'; refreshView(); };
// lock: the tick area greys out and ignores clicks and keys (inert)
function setLock(on) { $('opts').inert = on; $('defaultsBox').inert = on; document.body.classList.toggle('locked', on); ls.set('nbia.live.lock', on ? '1' : ''); $('lock').checked = on; }
$('lock').onchange = () => setLock($('lock').checked);
setLock(ls.get('nbia.live.lock') === '1');
// compact mode: single column; automatic in a small window until the user presses the button
const compactPref = () => ls.get('nbia.live.compact');
function applyCompact() { const p = compactPref(), on = p === '1' || (p === '' && innerWidth < 1280); document.body.classList.toggle('compact', on); $('compactBtn').setAttribute('aria-pressed', on); $('compactBtn').classList.toggle('on', on); fitPreview(); }
$('compactBtn').onclick = () => { ls.set('nbia.live.compact', document.body.classList.contains('compact') ? '0' : '1'); applyCompact(); };
addEventListener('resize', () => { if (compactPref() === '') applyCompact(); });
applyCompact();
// keys 1–7 pick a graphic, only when nothing is being typed
document.addEventListener('keydown', e => {
  const t = e.target; if (e.ctrlKey || e.metaKey || e.altKey || t?.closest?.('input, textarea, select, [contenteditable]')) return;
  if (!/^[1-8]$/.test(e.key)) return;
  const b = $('onair').querySelectorAll('.onairBtn')[Number(e.key) - 1]; if (b && !b.disabled) { e.preventDefault(); b.click(); }
});
// preview size S / M / L (remembered in this browser) and full screen: only the size of the box on this page changes, never the picture or any link
function applyPreviewSize() { const v = ['s', 'm', 'l'].includes(ls.get('nbia.live.prev')) ? ls.get('nbia.live.prev') : 's'; document.body.classList.remove('prev-s', 'prev-m', 'prev-l'); document.body.classList.add('prev-' + v); for (const b of document.querySelectorAll('[data-psize]')) { b.classList.toggle('on', b.dataset.psize === v); b.setAttribute('aria-pressed', b.dataset.psize === v); } fitPreview(); }
document.querySelector('.lc-sizes').addEventListener('click', e => { const b = e.target.closest('[data-psize]'); if (b) { ls.set('nbia.live.prev', b.dataset.psize); applyPreviewSize(); } });
$('prevFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else $('prevWrap').requestFullscreen?.().catch(() => {}); };
applyPreviewSize();
mountThemePanel($('themeBody'));
if (window.ResizeObserver) new ResizeObserver(fitPreview).observe($('prevWrap'));

loadSchedule();
loadGame();

// "Kép mentése (PNG)" (owner 2026-12-31): the end statistics of the loaded game as a transparent PNG, drawn by the overlay itself (same as the post-game pack).
{
  let busy = false;
  $('pngBtns').innerHTML = PACK_GRAPHICS.map(g => `<button type="button" class="lc-btn ghost" data-png="${g.id}">${g.label} – PNG</button>`).join('');
  $('pngBtns').onclick = async e => {
    const b = e.target.closest('[data-png]'), game = gameCode($('game').value), g = b && PACK_GRAPHICS.find(x => x.id === b.dataset.png);
    if (!g || busy) return;
    if (!game) { $('pngMsg').textContent = 'Előbb tölts be egy meccset.'; return; }
    busy = true; b.disabled = true; $('pngMsg').textContent = `Készül: ${g.label}…`;
    const png = await drawPicture($('pngStage'), game, g.id, $('token').value.trim());
    busy = false; b.disabled = false;
    if (!png) { $('pngMsg').textContent = `${g.label}: nem készült el (a feed vagy a haladó statisztika nem érhető el, vagy hibás a kulcs).`; return; }
    const m = S.parsed, name = pictureName({ date: m?.date, home: m?.teams?.home?.short || S.teams?.home || game, away: m?.teams?.away?.short || S.teams?.away || '' }, g);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([png], { type: 'image/png' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    $('pngMsg').textContent = `Mentve: ${name}`;
  };
}
