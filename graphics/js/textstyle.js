// Shared text style of the two insert pages (Webshop + Corner), owner 2026-12-14: caption under the QR code, header / title lines.
// The look controls are the same everywhere: size % (of the automatic fitted size), font (League Gothic Regular | Italic – the only fonts of the project),
// letter spacing, outline (colour + thickness) and drop shadow (colour, blur, distance). The colour itself stays where it always was (c1 / c2 / qrCapColor).
// Pure data + canvas drawing (no DOM at import); `buildStyleUi` is the only DOM part and is only called by the pages.

export const STYLE_DEFAULTS = { size: 100, italic: false, track: 0, outline: false, outlineColor: '#000000', outlineW: 6, shadow: false, shadowColor: '#000000', shadowBlur: 12, shadowDist: 6 };
const clamp = (v, lo, hi, d) => (Number.isFinite(+v) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, +v)) : d);
const hex = s => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim()); if (!m) return null; let h = m[1].toLowerCase(); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return '#' + h; };

/** A saved / partial style → a complete, limited one (silly numbers = defaults). */
export function normStyle(s) {
  const d = STYLE_DEFAULTS; s = s && typeof s === 'object' ? s : {};
  return {
    size: clamp(s.size, 10, 500, d.size), italic: !!s.italic, track: clamp(s.track, -100, 600, d.track),
    outline: !!s.outline, outlineColor: hex(s.outlineColor) || d.outlineColor, outlineW: clamp(s.outlineW, 0, 40, d.outlineW),
    shadow: !!s.shadow, shadowColor: hex(s.shadowColor) || d.shadowColor, shadowBlur: clamp(s.shadowBlur, 0, 100, d.shadowBlur), shadowDist: clamp(s.shadowDist, 0, 60, d.shadowDist),
  };
}
/** Is the style the plain default (nothing changes in the picture)? */
export const isPlain = s => { const n = normStyle(s), d = STYLE_DEFAULTS; return Object.keys(d).every(k => n[k] === d[k]); };
/** The size factor (1 = automatic size). */
export const sizeK = s => normStyle(s).size / 100;
/** The canvas font family name for the style: Regular or Italic League Gothic. `fams` = FONT_FAMILIES of engine.js. */
export const familyOf = (s, fams) => `"${normStyle(s).italic ? fams.italic : fams.regular}"`;

/**
 * Draws one line of text with the style: `x, y` as set by the caller's textAlign / textBaseline, `px` = the size ALREADY multiplied by the style's size factor,
 * `color` = fill colour (hex). Letter spacing, outline (drawn first, centred stroke, the fill covers its inner half) and shadow follow the text size,
 * so a bigger text keeps its look. Returns nothing; the context's state is restored.
 */
export function drawStyled(ctx, text, x, y, px, st, color, fams) {
  const s = normStyle(st); ctx.save();
  ctx.font = `${px}px ${familyOf(s, fams)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(s.track / 1000) * px}px`;
  if (s.shadow) { ctx.shadowColor = s.shadowColor; ctx.shadowBlur = s.shadowBlur / 100 * px; ctx.shadowOffsetX = ctx.shadowOffsetY = s.shadowDist / 100 * px * 0.7071; }
  if (s.outline && s.outlineW > 0) { ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = 2 * s.outlineW / 100 * px; ctx.strokeStyle = s.outlineColor; ctx.strokeText(text, x, y); ctx.shadowColor = 'transparent'; }
  ctx.fillStyle = hex(color) || '#ffffff'; ctx.fillText(text, x, y); ctx.restore();
}
/** Width of the text in the style at size px (letter spacing included). */
export function measureStyled(ctx, text, px, st, fams) {
  const s = normStyle(st); ctx.save(); ctx.font = `${px}px ${familyOf(s, fams)}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${(s.track / 1000) * px}px`;
  const m = ctx.measureText(text); ctx.restore(); return m;
}

/** The automatic size: `px` squeezed so the text (in this style) fits `room` px wide. The size % of the style is applied AFTER this (a bigger text may overflow, by the owner's choice). */
export function fitPx(ctx, text, px, room, st, fams) {
  const w = measureStyled(ctx, text, px, st, fams).width; return w > room && w > 0 ? px * room / w : px;
}
/** HTML of the style controls (ids start with `p`), generated so the two pages and every text share one look. */
export function styleHtml(p) {
  const n = (k, lbl, min, max, step, tip) => `<label title="${tip || ''}">${lbl} <input type="number" id="${p}_${k}" min="${min}" max="${max}" step="${step}"></label>`;
  const col = (k, lbl) => `<label>${lbl} <span class="hex"><input type="color" id="${p}_${k}"><input type="text" id="${p}_${k}T" class="hexT" maxlength="7" placeholder="#rrggbb"></span></label>`;
  return `<div class="row">${n('size', 'méret %', 10, 500, 5, '100 = automatikus méret')}<label>betű <select id="${p}_italic"><option value="0">League Gothic</option><option value="1">League Gothic dőlt</option></select></label>${n('track', 'betűköz', -100, 600, 10, 'ezrelék, 0 = alap')}</div>`
    + `<div class="row"><label class="chk"><input type="checkbox" id="${p}_outline"> körvonal</label>${col('outlineColor', 'színe')}${n('outlineW', 'vastagság %', 0, 40, 1, 'a betűméret százaléka')}</div>`
    + `<div class="row"><label class="chk"><input type="checkbox" id="${p}_shadow"> árnyék</label>${col('shadowColor', 'színe')}${n('shadowBlur', 'elmosás %', 0, 100, 2)}${n('shadowDist', 'távolság %', 0, 60, 1)}</div>`
    + `<div class="row"><button type="button" id="${p}_reset">Alaphelyzet</button></div>`;
}
/** Fills the controls made by styleHtml(p) from `st` (the saved style object, edited in place) and calls `changed` after every edit. */
export function bindStyle(doc, p, st, changed) {
  const $ = k => doc.getElementById(`${p}_${k}`), put = () => { Object.assign(st, normStyle(st)); };
  const show = () => {
    Object.assign(st, normStyle(st));
    for (const k of ['size', 'track', 'outlineW', 'shadowBlur', 'shadowDist']) $(k).value = st[k];
    $('italic').value = st.italic ? '1' : '0'; $('outline').checked = st.outline; $('shadow').checked = st.shadow;
    for (const k of ['outlineColor', 'shadowColor']) { $(k).value = st[k]; $(k + 'T').value = st[k]; $(k + 'T').classList.remove('bad'); }
  };
  for (const k of ['size', 'track', 'outlineW', 'shadowBlur', 'shadowDist']) $(k).oninput = () => { const v = parseFloat($(k).value); if (Number.isFinite(v)) { st[k] = v; put(); changed(); } };
  $('italic').onchange = () => { st.italic = $('italic').value === '1'; changed(); };
  for (const k of ['outline', 'shadow']) $(k).onchange = () => { st[k] = $(k).checked; changed(); };
  for (const k of ['outlineColor', 'shadowColor']) {
    $(k).oninput = () => { st[k] = $(k).value; $(k + 'T').value = $(k).value; $(k + 'T').classList.remove('bad'); changed(); };
    $(k + 'T').oninput = () => { const h = hex($(k + 'T').value); if (h) { st[k] = h; $(k).value = h; $(k + 'T').classList.remove('bad'); changed(); } else $(k + 'T').classList.add('bad'); };
  }
  $('reset').onclick = () => { for (const k of Object.keys(STYLE_DEFAULTS)) st[k] = STYLE_DEFAULTS[k]; show(); changed(); };
  show(); return show;
}

/** After loading saved settings: every style slot is an object (so the controls can edit it in place); the first version's flat caption shadow keys become a style. */
export function fixStyles(cfg) {
  const o = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  cfg.qrCapSt = o(cfg.qrCapSt); cfg.title.s1 = o(cfg.title.s1); cfg.title.s2 = o(cfg.title.s2);
  if (cfg.qrCapShadow && !('shadow' in cfg.qrCapSt)) { cfg.qrCapSt.shadow = true; cfg.qrCapSt.shadowColor = cfg.qrCapShadowColor; }
  delete cfg.qrCapShadow; delete cfg.qrCapShadowColor; return cfg;
}
