// The link of one OBS browser source is everything the overlay needs: game, graphic and the ticked statistics. Nothing is kept in the browser
// (a cache-refresh hotkey in OBS just reloads the same page) and nothing is shared between sources (any number of games / graphics at once).
import { gameCode } from './live.js';

export const OVERLAY_GRAPHICS = { livestat: 'Játékos-betét', liveteam: 'Csapatok összevetése', liveleaders: 'Három vezető', livex: 'Haladó statisztika', livestart: 'Kezdő 5', livecourt: 'Kezdő 5 – pálya', livescore: 'Eredményjelző', livebox: 'Statisztika' };
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

/** League of a game from its netcasting code: whun_… = women, hun_… / hunu18_… = men's competitions (the youth codes keep their old names). */
export const gameLeague = code => (/^whun/i.test(code || '') ? 'women' : 'men');

/** Query string → settings of the overlay (unknown / missing values fall back to the studio defaults). */
export function parseOverlay(search) {
  const q = new URLSearchParams(search);
  const graphic = OVERLAY_GRAPHICS[q.get('g')] ? q.get('g') : 'liveteam';
  const game = gameCode(q.get('game'));
  const live = {
    side: q.get('side') === 'away' ? 'away' : 'home',
    player: q.get('player') || null,
    corner: q.get('corner') || undefined,
    auto: q.get('auto') === '1' || undefined, // single-player graphic follows the last scorer
    variant: q.get('variant') || undefined,
    stats: list(q.get('stats')).length ? list(q.get('stats')) : undefined,
    teamStats: list(q.get('teamStats')).length ? list(q.get('teamStats')) : undefined,
    leaderStats: list(q.get('leaderStats')).length ? list(q.get('leaderStats')) : undefined,
    xStats: list(q.get('xStats')).length ? list(q.get('xStats')) : undefined,
    teamLook: ['outline', 'fill', 'numbers', 'soft', 'clear', 'bars'].includes(q.get('teamLook')) ? q.get('teamLook') : undefined,
  };
  for (const k of Object.keys(live)) if (live[k] === undefined) delete live[k];
  const refresh = Math.min(60, Math.max(1, Number(q.get('refresh')) || 1)); // seconds between two asks of the server's feed copy: 1 by default (owner 2026-12-09: as often as possible); an unchanged feed is never redrawn
  const show = OVERLAY_GRAPHICS[q.get('show')] ? q.get('show') : null; // a link of one category: always this graphic, with the builder's settings (see categoryLinkQuery)
  return { game, graphic, show, fixed: q.has('g'), league: game ? gameLeague(game) : 'men', templateId: game ? `${graphic}-${gameLeague(game)}` : null, live, refresh, token: q.get('token') || '', debug: q.get('debug') === '1', at: q.has('at') && Number.isFinite(Number(q.get('at'))) && q.get('at') !== '' ? Number(q.get('at')) : null };  // at: test replay of a finished game at that minute (advanced stats only)
}

/** Settings → query string (the link maker). Only what differs from the defaults is written, so the links stay short. */
export function overlayQuery({ game, graphic, live = {}, token = '', refresh = 1 }) {
  const q = new URLSearchParams();
  q.set('game', gameCode(game) || '');
  q.set('g', OVERLAY_GRAPHICS[graphic] ? graphic : 'liveteam');
  if (graphic === 'livestat') {
    if (live.side === 'away') q.set('side', 'away');
    if (live.player) q.set('player', live.player);
    if (live.corner) q.set('corner', live.corner);
    if (live.auto) q.set('auto', '1');
    if (live.stats?.length) q.set('stats', live.stats.join(','));
  }
  if (graphic === 'liveteam' && live.teamStats?.length) q.set('teamStats', live.teamStats.join(','));
  if (graphic === 'livex' && live.xStats?.length) q.set('xStats', live.xStats.join(','));
  if (graphic === 'liveleaders' && live.leaderStats?.length) q.set('leaderStats', live.leaderStats.join(','));
  if (refresh !== 1) q.set('refresh', String(refresh));
  if (token) q.set('token', token);
  return q.toString();
}

/** The fixed link of a game (what goes into OBS once): the game and the key only. The builder decides what is on air; the overlay follows it (server: /live-state). */
export function fixedLinkQuery({ game, token = '' }) {
  const q = new URLSearchParams();
  q.set('game', gameCode(game) || '');
  if (token) q.set('token', token);
  return q.toString();
}

/** The fixed link of ONE live graphic of a game (owner 2026-11-27): it always shows that graphic, whatever the builder has on air, but follows the builder's saved settings of it
 *  (ticked stats, player, colours…) like the game's main link. So several OBS sources can stay side by side and be switched with OBS's own visibility. */
export function categoryLinkQuery({ game, graphic, token = '' }) {
  const q = new URLSearchParams();
  q.set('game', gameCode(game) || '');
  q.set('show', OVERLAY_GRAPHICS[graphic] ? graphic : 'liveteam');
  if (token) q.set('token', token);
  return q.toString();
}

/** The owner's default ticks (server /live-config `defaults`) fill every tick list a game has none of: the commentator's own ticks (saved per game) always win; a player-insert package (variant) is a choice too. */
export const TICK_GROUPS = ['teamStats', 'xStats', 'leaderStats', 'stats'];
export function withDefaults(live, defaults) {
  const o = { ...(live || {}) };
  for (const g of TICK_GROUPS) {
    if (g === 'stats' && o.variant) continue;
    if (!(o[g]?.length) && Array.isArray(defaults?.[g]) && defaults[g].length) o[g] = defaults[g];
  }
  return o;
}

/** What the builder puts on air, from the server's JSON: { graphic: 'off' | livestat | liveteam | liveleaders, live: { the ticked stats, player, side… } } (unknown / broken values fall back to "off" and the defaults). */
export function normOnAir(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const keys = a => (Array.isArray(a) ? a.map(String).filter(k => /^[a-z0-9]{1,12}$/.test(k)).slice(0, 20) : []);
  const hex = s => (/^#[0-9a-f]{6}$/i.test(String(s ?? '')) ? String(s).toLowerCase() : null);
  const live = { side: r.side === 'away' ? 'away' : 'home' };
  { const so = {}; for (const sd of ['home', 'away']) { const a = r.startOrder?.[sd]; if (Array.isArray(a)) { const c = a.map(String).filter(k => /^[A-Za-z0-9_-]{1,20}$/.test(k)).slice(0, 12); if (c.length) so[sd] = c; } } if (Object.keys(so).length) live.startOrder = so; } // Kezdő 5: the commentator's own order of the cards (player codes)
  if (typeof r.player === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(r.player)) live.player = r.player;
  if (r.corner === 'gap' || r.corner === 'tl') live.corner = r.corner;
  if (r.auto === true) live.auto = true; // single-player graphic: always the last scorer (the manual player is only the start)
  if (typeof r.variant === 'string' && /^[a-z0-9]{1,20}$/.test(r.variant)) live.variant = r.variant;
  for (const k of ['stats', 'teamStats', 'leaderStats', 'xStats']) if (keys(r[k]).length) live[k] = keys(r[k]);
  // the look of the three leaders (names, stat names, numbers, photo outline: hex colours; outline / shadow on-off; shadow size 0–40 px) and of the team comparison
  const colors = {}; for (const k of ['name', 'label', 'value', 'outline', 'shadow']) { const c = hex(r.leaderColors?.[k]); if (c) colors[k] = c; }
  if (Object.keys(colors).length) live.leaderColors = colors;
  if (r.leaderOutlineOn === false) live.leaderOutlineOn = false;
  if (r.leaderRound === true) live.leaderRound = true; // round photos (owner 2026-12-12, like Kezdő 5 – pálya)
  if (r.leaderShadowOn === false) live.leaderShadowOn = false;
  const px = (v, max) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Number(v))) : undefined);
  if (px(r.leaderTextShadow, 8) !== undefined) live.leaderTextShadow = px(r.leaderTextShadow, 8); // thickness of the outline round the texts, 0–8 px (default 3)
  if (px(r.leaderOutlineSize, 12) !== undefined) live.leaderOutlineSize = px(r.leaderOutlineSize, 12); // outline thickness of the photos, 0–12 px
  { const lg = {}; for (const sd of ['home', 'away']) { const x = Number(r.courtLogos?.[sd]?.x), y = Number(r.courtLogos?.[sd]?.y); if (r.courtLogos?.[sd]?.x !== '' && r.courtLogos?.[sd]?.x != null && Number.isFinite(x) && r.courtLogos?.[sd]?.y !== '' && r.courtLogos?.[sd]?.y != null && Number.isFinite(y)) lg[sd] = { x: Math.min(1920, Math.max(0, Math.round(x))), y: Math.min(1080, Math.max(0, Math.round(y))) }; } if (Object.keys(lg).length) live.courtLogos = lg; } // Kezdő 5 – pálya: the club logos' own places (middle point, px of the 1920×1080 picture)
  { const s = Number(r.courtFit?.s); const f = {}; if (r.courtFit?.s !== '' && r.courtFit?.s != null && Number.isFinite(s)) f.s = Math.min(100, Math.max(50, Math.round(s))); if (['tl', 'tr', 'bl', 'br', 'c'].includes(r.courtFit?.a)) f.a = r.courtFit.a; if (Object.keys(f).length) live.courtFit = f; } // the whole court graphic: size in percent and the corner it sticks to
  if (r.scoreMode === 'name' || r.scoreMode === 'logo') live.scoreMode = r.scoreMode; // Eredményjelző: logo + short name (default) / short name only / logo only
  { const sn = {}; for (const sd of ['home', 'away']) { const t = String(r.scoreNames?.[sd] ?? '').trim().toUpperCase().replace(/[^A-Z0-9ÁÉÍÓÖŐÚÜŰ]/g, '').slice(0, 4); if (t) sn[sd] = t; } if (Object.keys(sn).length) live.scoreNames = sn; } // the commentator's own short name of a team for this game
  if (r.startTeam === 'name') live.startTeam = 'name'; // Kezdő 5 (both versions): the club NAME instead of its logo (default: the logo; owner 2026-12-11)
  if (r.courtMode === 'circle') live.courtMode = 'circle'; // Kezdő 5 – pálya: photos in circles (default: as they are); a size in percent per kind of element (50–180)
  { const sc = {}; for (const k of ['photo', 'name', 'num', 'logo', 'vs']) { const n = Number(r.courtScale?.[k]); if (Number.isFinite(n) && n >= 50 && n <= 180 && n !== 100) sc[k] = Math.round(n); } if (Object.keys(sc).length) live.courtScale = sc; }
  if (r.courtOutlineOn === true) live.courtOutlineOn = true; // Kezdő 5 – pálya has its OWN outline settings (owner 2026-12-09: the two Kezdő 5 graphics never share a setting)
  if (px(r.courtOutlineSize, 12) !== undefined) live.courtOutlineSize = px(r.courtOutlineSize, 12);
  { const c = hex(r.courtOutlineColor); if (c) live.courtOutlineColor = c; }
  if (r.startOutlineOn === true) live.startOutlineOn = true; // Kezdő 5: outline around the photos (off by default) and the size of all photos (percent)
  if (px(r.startOutlineSize, 12) !== undefined) live.startOutlineSize = px(r.startOutlineSize, 12);
  { const c = hex(r.startOutlineColor); if (c) live.startOutlineColor = c; }
  if (r.startPoints === false) live.startPoints = false; // points + KISPADOK during the game are on unless switched off
  if (Number.isFinite(Number(r.startPtsScale)) && r.startPtsScale !== '' && Number(r.startPtsScale) >= 60 && Number(r.startPtsScale) <= 120 && Number(r.startPtsScale) !== 100) live.startPtsScale = Math.round(Number(r.startPtsScale)); // Kezdő 5: size of the starters' points in percent
  if (px(r.startPhotoScale, 160) !== undefined && Number(r.startPhotoScale) >= 100) live.startPhotoScale = Math.round(px(r.startPhotoScale, 160));
  if (r.statOutlineOn === true) live.statOutlineOn = true; // single-player graphic: outline around the picture (off by default)
  if (px(r.statOutlineSize, 12) !== undefined) live.statOutlineSize = px(r.statOutlineSize, 12);
  { const c = hex(r.statOutlineColor); if (c) live.statOutlineColor = c; }
  if (r.leaderShadowSize !== undefined && r.leaderShadowSize !== null && r.leaderShadowSize !== '' && Number.isFinite(Number(r.leaderShadowSize))) live.leaderShadowSize = Math.min(40, Math.max(0, Number(r.leaderShadowSize)));
  if (['outline', 'fill', 'numbers', 'soft', 'clear', 'bars'].includes(r.teamLook)) live.teamLook = r.teamLook; // no value = the default look (outline)
  return { graphic: OVERLAY_GRAPHICS[r.graphic] ? r.graphic : 'off', live };
}
