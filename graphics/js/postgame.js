// "Meccs utáni csomag" (post-game pack, owner 2026-12-31): the END statistics of finished games, the very pictures the live broadcast uses,
// as transparent 1920×1080 PNGs in one ZIP. Pure helpers only; the page (postgame-page.js) draws each picture with the OBS overlay itself.

/** The graphics of the pack: overlay graphic id (`overlay.html?g=`), label shown on the page, file name part. */
export const PACK_GRAPHICS = [
  { id: 'livebox', label: 'Statisztika (teljes tábla)', file: 'Statisztika' },
  { id: 'liveteam', label: 'Csapatok összevetése', file: 'Csapatstatisztika' },
  { id: 'livex', label: 'Haladó statisztika', file: 'Halado_statisztika' },
];
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** "2026. 12. 27." → "2026-12-27" (empty when the date cannot be read). */
export const isoDate = s => { const d = String(s || '').match(/\d+/g) || []; return d.length >= 3 ? `${d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}` : ''; };
/** File name of one picture: date_home_away_Graphic.png (no accents, no spaces). */
export const pictureName = (m, g) => [isoDate(m.date), plain(m.home), plain(m.away), g.file].filter(Boolean).join('_') + '.png';
/** The link of the OBS overlay that draws graphic `g` of `code` (a fixed link: no on-air state, the final picture of the game). */
export const overlayLink = (code, g, token) => `overlay.html?game=${encodeURIComponent(code)}&g=${g}&refresh=5${token ? '&token=' + encodeURIComponent(token) : ''}`;
