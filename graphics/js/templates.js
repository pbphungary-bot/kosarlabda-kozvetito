// Template definitions. Every coordinate, size, colour, tracking and outline
// value below is taken from the source PSD (see graphics/templates/<id>/layers.json
// and tools/psd_extract.py). x/y are the text anchor and baseline in canvas pixels.
// `sample` reproduces the PSD's own content so the render can be diffed against
// Photoshop's composite (tests/visual.mjs).

import { FRAMES } from './frames.js';
import { HSCALE, PANELS, LAYER_OPACITY } from './calibration.js';

const W = 1920, H = 1080;
const GREEN = '#0b9444', RED = '#ec4036';
const WIN = '#1fbf1b';
const WHITE_TXT = '#fefefe';
// Photoshop drop shadow, 100% spread, global angle 0° → dx = -distance
const ol = (size, color, distance = 0) => ({ size, color, dx: -distance, dy: 0 });
// competition marks: EuroCup Women carries a 3 px white outline in the designs, the others none
const COMP_OUTLINE = { 'comp/eurocup-women': ol(3, '#ffffff'), 'comp/euroleague-women': null, 'comp/bcl': null };

// element id → calibration key (see tools/calibrate_text.py)
function hscaleKey(type, id) {
  if (id === 'subtitle' || id === 'title' || id === 'round' || id === 'venue' || id === 'time') return id;
  if (type === 'playerspecial') return id === 'title' ? 'title' : id.endsWith('.label') ? 'label' : /\.c\d$/.test(id) ? 'value' : /^h\d$/.test(id) ? 'header' : id === 'subtitle' ? 'subtitle' : null;
  if (type === 'comparison' || type === 'playercompare') return id.includes('.rank.') ? 'rank' : 'value';
  if (type === 'teamstats') return id === 'team.name' ? 'teamname' : (/\.name$|^hdr\./.test(id) ? 'name' : 'figure');
  if (type === 'intro') return id.endsWith('.rank') ? 'round' : 'name';
  if (type === 'referees') return id.startsWith('controller') ? 'controller' : 'name';
  const m = id.match(/\.(date|match|score)$/);
  return m ? m[1] : null;
}

/** The panel (court + border) of a PSD graphic as a resizable shape; null when the design has none (see tools/psd_frames.py). */
export function panelEl(id) {
  const f = FRAMES[id];
  if (!f) return null;
  const [x0, y0, x1, y1] = f.box;
  return { id: 'panel', type: 'framed', label: 'Panel (háttér + szegély)', group: 'Panel', box: [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0], texture: 'assets/court/court.png',
    stroke: f.stroke, sw: f.sw, r: f.r, useBase: true, opacity: f.opacity, fixedFrame: true, lockAspect: false };
}

const base = (id, league, type, psd, label, extra) => {
  const t = {
    id, league, type, psd, label, width: W, height: H,
    background: `templates/${id}/background.png`, reference: `templates/${id}/reference.png`, ...extra,
  };
  t.panel = PANELS[id];
  const fid = extra.frameId || id; // the design whose PSD frame this graphic uses (the photo roster shares the table roster's)
  t.frameId = fid;
  const pe = panelEl(fid);
  if (pe) { t.elements = [pe, ...t.elements]; t.background = `templates/${fid}/statics.png`; t.staticsOnTop = true; } // frame = shape, background = the fixed rest of the PSD
  for (const el of t.elements) {
    // layer opacity of the PSD (98.8 % in most designs, 100 % in the intros)
    if (el.opacity === undefined && LAYER_OPACITY[id] !== undefined && LAYER_OPACITY[id] < 1) el.opacity = LAYER_OPACITY[id];
    if (el.type !== 'text') continue;
    const k = hscaleKey(type, el.id);
    el.hscale = (k && HSCALE[id]?.[k]) || 1;
  }
  return t;
};

export const STAT_ROWS = [
  { key: 'ppg', label: 'PTS', pct: false },
  { key: 'fg2_pct', label: '2P%', pct: true },
  { key: 'fg3_pct', label: '3P%', pct: true },
  { key: 'ft_pct', label: 'FT%', pct: true },
  { key: 'reb', label: 'REB', pct: false },
  { key: 'ast', label: 'AST', pct: false },
  { key: 'stl', label: 'STL', pct: false },
  { key: 'tov', label: 'TOV', pct: false, lowerIsBetter: true },
  { key: 'val', label: 'EFF', pct: false },
];

// ───────────────────────── Csapatok összevetése ─────────────────────────
// Key players: the picture is built from the chosen rows: the panel is exactly as tall as the rows (frame = shape, labels = texts, logo strip below the panel).
const PC_STRIP = { men: [382, 427, 60], women: [428, 409, 60] }; // x, width, height of the logo strip crop (templates/playercompare-<lg>/strip.png); it sits 12 px below the panel

/** The partner strip (Hunbasket · Tippmix · MKOSZ, the PSDs' own crop `templates/playercompare-<lg>/strip.png`) as a fixed picture: its box for a top-left corner (x, y) and a width scale (owner 2026-12-08: every graphic carries at least the Tippmix logo, the trio wherever there is room). */
export const trioBox = (league, x, y, scale = 1, centred = false) => { const [, w, h] = PC_STRIP[league]; return [centred ? x : x + w * scale / 2, y + h * scale / 2, w * scale, h * scale]; }; // centred: x is the MIDDLE of the strip (under the middle of the panel, as on the PSD graphics)
export const trioEl = (league, x, y, scale = 1, centred = false) => ({ id: 'strip', type: 'image', label: 'Logósor (Hunbasket · Tippmix · MKOSZ)', group: 'Panel', box: trioBox(league, x, y, scale, centred), fit: 'contain', fixedSrc: true, fixedFrame: true, visible: false }); // off by default (owner 2026-12-09), tick it when wanted
export const TRIO_GAP = 12; // px between a panel's bottom edge and the strip (as under the key-players panel)
const PC_ROW0 = 253.5, PC_PITCH = 90.6667, PC_TOP = 2, PC_BELOW = 21.2; // first row's y, row pitch, panel top, space under the last row (from the PSD)
export const PC_BUILDERS = {}; // template id → (rowKeys) => template (see app.js tpl())
export function pcRowKeys(keys) { const k = STAT_ROWS.filter(r => (keys || []).includes(r.key)).map(r => r.key); return k.length ? k : STAT_ROWS.map(r => r.key); }

function comparison(id, league, psd, g, type = 'comparison', rowKeys = null) {
  const pc = type === 'playercompare' && g.cx;
  const rowList = pc ? pcRowKeys(rowKeys).map(k => STAT_ROWS.find(r => r.key === k)) : STAT_ROWS;
  const lastY = PC_ROW0 + (rowList.length - 1) * PC_PITCH;
  if (pc) { g = { ...g, hl: [g.hl[0], (193.5 + lastY) / 2 + 3.5], al: [g.al[0], (193.5 + lastY) / 2 + 3.5] }; } // the logos / photos stay in the middle of the rows
  if (type === 'playercompare' && g.cx) { // key players: values / ranks / photos mirrored around the label column, rank rows on the value rows' baseline
    const dv = (g.av - g.hv) / 2, dr = (g.ar - g.hr) / 2, dl = (g.al[0] - g.hl[0]) / 2, ly = (g.hl[1] + g.al[1]) / 2;
    g = { ...g, hv: g.cx - dv, av: g.cx + dv, hr: g.cx - dr, ar: g.cx + dr, hl: [g.cx - dl, ly], al: [g.cx + dl, ly], level: true };
  }
  const els = [
    { id: 'subtitle', type: 'text', label: 'Alcím (adatforrás)', group: 'Fejléc', x: g.subX, y: 163.2, align: 'center',
      font: 'italic', size: 48, tracking: 10, color: '#000000', outline: ol(3, '#ffffff'), runs: true, maxWidth: 1150 },
    { id: 'home.logo', type: 'image', label: 'Hazai logó', group: pc ? 'Hazai fotó' : 'Hazai', box: [g.hl[0], g.hl[1], 471, 400], fit: 'area', area: 152000, opacity: 0.702, logoOutline: true },
    { id: 'away.logo', type: 'image', label: 'Vendég logó', group: pc ? 'Vendég fotó' : 'Vendég', box: [g.al[0], g.al[1], 471, 400], fit: 'area', area: 152000, opacity: 0.702, logoOutline: true },
  ];
  rowList.forEach((s, i) => {
    const y = PC_ROW0 + i * PC_PITCH;
    const yr = g.level ? y : g.rankY + i * 89.6;
    const common = { size: 74.6667, tracking: 25, outline: ol(3, '#ffffff', 1), align: 'center', maxWidth: 170 };
    els.push(
      { id: `home.rank.${s.key}`, type: 'text', label: `Hazai ${s.label} helyezés`, group: pc ? 'Hazai helyezések' : 'Hazai', x: g.hr, y: yr, ...common, tracking: g.rankTracking, color: '#383838', maxWidth: 160, runs: true },
      { id: `home.${s.key}`, type: 'text', label: `Hazai ${s.label}`, group: pc ? 'Hazai értékek' : 'Hazai', x: g.hv, y, ...common, color: GREEN },
      { id: `away.${s.key}`, type: 'text', label: `Vendég ${s.label}`, group: pc ? 'Vendég értékek' : 'Vendég', x: g.av, y, ...common, color: RED },
      { id: `away.rank.${s.key}`, type: 'text', label: `Vendég ${s.label} helyezés`, group: pc ? 'Vendég helyezések' : 'Vendég', x: g.ar, y: yr, ...common, tracking: g.rankTracking, color: '#373737', maxWidth: 160, runs: true },
    );
    if (pc) els.push({ id: `label.${s.key}`, type: 'text', label: `${s.label} – sor felirata`, group: 'Sorok', x: g.cx, y, ...common, color: '#000000', outline: ol(3, '#ffffff'), maxWidth: 190 });
  });
  if (type === 'playercompare') els.unshift({ id: 'title', type: 'text', label: 'Cím', group: 'Fejléc', x: g.titleX, y: 103.5, align: 'center',
    size: 96, tracking: 10, color: WHITE_TXT, outline: ol(6, '#000000', 1), maxWidth: 1000, minScale: 0.6 });
  if (!pc) return base(id, league, type, psd, type === 'playercompare' ? PC_LABEL : 'Csapatok összevetése', { elements: els, sample: g.sample });
  const pe = panelEl(`comparison-${league}`), [px0, , px1] = [pe.box[0] - pe.box[2] / 2, 0, pe.box[0] + pe.box[2] / 2], py1 = lastY + PC_BELOW, sw = pe.sw ?? 0;
  pe.box = [pe.box[0], (PC_TOP + py1) / 2, pe.box[2], py1 - PC_TOP];
  const [sx, sw0, sh] = PC_STRIP[league];
  const strip = { id: 'strip', type: 'image', label: 'Logósor (Hunbasket · Tippmix · MKOSZ)', group: 'Panel', box: [sx + sw0 / 2, py1 + 12 + sh / 2, sw0, sh], fit: 'contain', fixedSrc: true, fixedFrame: true };
  for (const e of els) if (e.id.endsWith('.logo')) e.clipInner = true; // the photos stay inside the panel
  const t = base(id, league, type, psd, PC_LABEL, { elements: [pe, strip, ...els], background: null, sample: g.sample });
  t.inner = { box: [px0 + sw, PC_TOP + sw, px1 - sw, py1 - sw], r: Math.max((pe.r ?? 0) - sw, 0) };
  t.panel = { box: [px0, PC_TOP, px1, py1], alpha: pe.opacity ?? 0.9882 };
  t.pcRows = rowList.map(r => r.key);
  return t;
}
const PC_LABEL = 'Kulcsjátékosok összehasonlítása / szemtől szemben';

function comparisonSample(sub, home, away, hr, ar, hc, ac, hlogo, alogo) {
  const v = { subtitle: { runs: [{ text: 'A mérkőző felek idei teljesítménye, statisztikai átlagszámokban - via ' }, { text: sub, color: '#37b3fd' }] } };
  STAT_ROWS.forEach((s, i) => {
    v[`home.${s.key}`] = { text: home[i], color: hc[i] ? GREEN : RED };
    v[`away.${s.key}`] = { text: away[i], color: ac[i] ? GREEN : RED };
    v[`home.rank.${s.key}`] = { text: `(${hr[i]}.)` };
    v[`away.rank.${s.key}`] = { text: `(${ar[i]}.)` };
  });
  v['home.logo'] = { src: hlogo };
  v['away.logo'] = { src: alogo };
  return v;
}

// ───────────────────────── Csapatstat (player table) ─────────────────────────
export const TEAMSTAT_COLS = {
  women: [
    { key: 'M.', label: 'M', hx: 811, x: 810.5 },
    { key: 'P.', label: 'P/M', hx: 921.5, x: 921, best: 'max' },
    { key: 'ÖLP', label: 'L/M', hx: 1042, x: 1042, best: 'max' },
    { key: 'GP', label: 'GP/M', hx: 1173, x: 1168, best: 'max' },
    { key: 'SZL', label: 'SZ/M', hx: 1287.5, x: 1287, best: 'max' },
    { key: 'EL', label: 'EL/M', hx: 1417, x: 1411, worst: 'max' },
    { key: 'VAL', label: 'VAL/M', hx: 1532.5, x: 1528, best: 'max' },
    { key: 'Idő', label: 'IDŐ/M', hx: 1667, x: 1666, best: 'max' },
  ],
  men: [
    { key: 'M.', label: 'M', hx: 771, x: 771.5 },
    { key: 'P.', label: 'P/M', hx: 877.5, x: 880, best: 'max' },
    { key: 'ÖLP', label: 'L/M', hx: 977, x: 974, best: 'max' },
    { key: 'GP', label: 'GP/M', hx: 1071, x: 1067, best: 'max' },
    { key: 'SZL', label: 'SZ/M', hx: 1181, x: 1181.5, best: 'max' },
    { key: 'EL', label: 'EL/M', hx: 1280, x: 1274, worst: 'max' },
    { key: 'Blokk', label: 'BL/M', hx: 1380.5, x: 1380, best: 'max' },
    { key: 'VAL', label: 'VAL/M', hx: 1502, x: 1500, best: 'max' },
    { key: 'Idő', label: 'IDŐ/M', hx: 1607.5, x: 1610, best: 'max' },
  ],
};

export const TEAMSTATS_MAX = 20; // the player table takes up to this many players (owner 2026-11-25: the old limit of the PSD's 12 / 13 rows was "a rule I hate")
export const TEAMSTATS_BUILDERS = {}; // template id → (number of players) => template
function teamstats(id, league, psd, g0) {
  const cols = TEAMSTAT_COLS[league];
  const build = n => {
    const total = Math.min(TEAMSTATS_MAX, Math.max(g0.rows, n || 0));
    // more players than the PSD has rows: the rows get tighter and the text smaller, the first and the last row keep the PSD's positions (so everything stays inside the same frame)
    const k = total > g0.rows ? (g0.rows - 1) / (total - 1) : 1;
    const g = { ...g0, rows: total, pitch: g0.pitch * k, rowSize: g0.rowSize * k };
    const hdr = { type: 'text', group: 'Fejléc', y: g.headerY, size: g.headerSize, tracking: -20, color: '#dba234', caps: true, outline: ol(4, '#000000'), fixed: true };
    const els = [
      { id: 'team.logo', type: 'image', label: 'Csapat logó', group: 'Csapat', box: g.logoBox, fit: 'contain', logoOutline: true, maxOutline: 2 },
      { id: 'team.name', type: 'text', label: 'Csapatnév', group: 'Csapat', x: g.nameX, y: g.nameY, size: 100, tracking: 50, caps: true,
        color: '#ffffff', outline: ol(3, '#ffffff'), maxWidth: g.nameMax, minScale: 0.5 },
      { id: 'hdr.num', label: 'Fejléc #', ...hdr, x: g.numX, align: 'center', defaultText: '#' },
      { id: 'hdr.name', label: 'Fejléc Játékos', ...hdr, x: g.hdrNameX, align: 'left', defaultText: 'Játékos' },
      ...cols.map(c => ({ id: `hdr.${c.key}`, label: `Fejléc ${c.label}`, ...hdr, x: c.hx, align: 'center', defaultText: c.label })),
    ];
    for (let r = 0; r < g.rows; r++) {
      const y = g.rowY + r * g.pitch;
      const cell = { type: 'text', group: `${r + 1}. sor`, y, size: g.rowSize, tracking: 25, color: '#ffffff', caps: true, outline: ol(4, '#000000') };
      els.push(
        { id: `r${r}.num`, label: `${r + 1}. mezszám`, ...cell, x: g.numX, align: 'center', maxWidth: 60 },
        { id: `r${r}.name`, label: `${r + 1}. játékos`, ...cell, x: g.playerX, align: 'left', maxWidth: g.playerMax, minScale: 0.7 },
        ...cols.map(c => ({ id: `r${r}.${c.key}`, label: `${r + 1}. ${c.label}`, ...cell, x: c.x, align: 'center', maxWidth: 95 })),
      );
    }
    return base(id, league, 'teamstats', psd, 'Csapatstatisztika (játékosok)', { elements: els, rows: total, geometry: g, sample: g.sample });
  };
  TEAMSTATS_BUILDERS[id] = build;
  return build(g0.rows);
}

// ───────────────────────── Eredmények / Menetrend (row lists) ─────────────────────────
function rowList(id, league, type, psd, label, g) {
  const title = { type: 'text', group: 'Fejléc', x: g.titleX, size: 100, tracking: 10, color: '#000000', caps: true, outline: ol(3, '#ffffff'), align: 'center', maxWidth: g.titleMax, minScale: 0.55 };
  const els = [
    { id: 'team.logo.left', type: 'image', label: 'Logó (bal)', group: 'Fejléc', box: g.crestL, fit: 'contain', logoOutline: true, maxOutline: 2 },
    { id: 'team.logo.right', type: 'image', label: 'Logó (jobb)', group: 'Fejléc', box: g.crestR, fit: 'contain', logoOutline: true, maxOutline: 2 },
    { id: 'title', label: 'Cím (2 sor)', ...title, y: 108.5, lineHeight: 120, wrap: { maxLines: 2 } },
  ];
  for (let r = 0; r < g.rows; r++) {
    const y = g.rowY + r * 125;
    const row = { type: 'text', group: `${r + 1}. sor`, y, size: 75, tracking: 25, color: WHITE_TXT, caps: true, outline: ol(4, '#000000', 1) };
    els.push({ id: `r${r}.date`, label: `${r + 1}. dátum`, ...row, x: g.dateX, align: 'left', maxWidth: g.dateMax });
    if (g.compX) els.push({ id: `r${r}.comp`, type: 'image', label: `${r + 1}. sorozat logó`, group: `${r + 1}. sor`, box: [g.compX, y - 28.5, g.compW, g.compH], fit: 'contain', outlineBySrc: COMP_OUTLINE });
    els.push({ id: `r${r}.match`, label: `${r + 1}. mérkőzés`, ...row, x: g.matchX, align: 'left', maxWidth: g.matchMax, minScale: 0.6 });
    if (g.scoreX) els.push({ id: `r${r}.score`, label: `${r + 1}. eredmény`, ...row, x: g.scoreX, align: 'right', maxWidth: 150 });
  }
  return base(id, league, type, psd, label, { elements: els, rows: g.rows, geometry: g, sample: g.sample });
}

// ───────────────────────── Intro ─────────────────────────
function intro(id, league, psd, g) {
  const name = { type: 'text', adjust: true, y: 794.5, size: 100, tracking: 10, color: WHITE_TXT, caps: true, outline: ol(4, '#000000', 1), align: 'center', maxWidth: 440, lineHeight: 94, wrap: { maxLines: 2, anchor: 'middle' }, minScale: 0.5 };
  const rank = { type: 'text', adjust: true, y: 921.5, size: 60, tracking: -20, color: '#ef4036', outline: ol(2, '#ffffff'), align: 'center', maxWidth: 420 }; // shown by default (the PSD has it hidden); the name wraps / shifts around it (compactWith)
  const els = [
    { id: 'round', type: 'text', adjust: true, label: 'Forduló, dátum, időpont', group: 'Mérkőzés', x: g.roundX, y: g.roundY, font: g.roundFont, size: 50, tracking: 10, color: WHITE_TXT, outline: ol(4, '#000000', 1), align: 'center', maxWidth: 900 },
    { id: 'venue', type: 'text', adjust: true, label: 'Helyszín', group: 'Mérkőzés', x: 960.7, y: 244.5, size: g.venueSize, tracking: -20, color: WHITE_TXT, outline: ol(4, '#000000', 1), align: 'center', maxWidth: 560 },
    { id: 'home.logo', type: 'image', label: 'Hazai logó', group: 'Hazai', box: [628, 460, 384, 350], fit: 'contain', logoOutline: true },
    { id: 'away.logo', type: 'image', label: 'Vendég logó', group: 'Vendég', box: [1295, 458.5, 384, 350], fit: 'contain', logoOutline: true },
    { id: 'home.name', label: 'Hazai csapatnév', group: 'Hazai', ...name, x: 625, compactWith: 'home.rank' },
    { id: 'away.name', label: 'Vendég csapatnév', group: 'Vendég', ...name, x: g.awayX, compactWith: 'away.rank' },
    { id: 'home.rank', label: 'Hazai helyezés / mérleg', group: 'Hazai', ...rank, x: 627.8 },
    { id: 'away.rank', label: 'Vendég helyezés / mérleg', group: 'Vendég', ...rank, x: 1294.8 },
  ];
  return base(id, league, 'intro', psd, 'Intro (mérkőzés felvezető)', { elements: els, sample: g.sample });
}

// ───────────────────────── Játékvezetők ─────────────────────────
function referees(id, league, psd, g) {
  const nm = { type: 'text', adjust: true, group: 'Játékvezetők', x: 969, size: 58.333, tracking: 10, color: WHITE_TXT, caps: true, outline: ol(5, '#030303'), align: 'left', maxWidth: 430 };
  const els = [
    { id: 'ref1', label: '1. játékvezető', ...nm, y: 776 },
    { id: 'ref2', label: '2. játékvezető', ...nm, y: 837 },
    { id: 'ref3', label: '3. játékvezető', ...nm, y: 898 },
    { id: 'controller.label', type: 'text', label: 'Ellenőr felirat', group: 'Ellenőr', x: 590, y: 954, size: 45.833, tracking: 25, color: '#fffefe', outline: ol(5, '#030303'), align: 'left', fixed: true, defaultText: 'MKOSZ Ellenőr:' },
    { id: 'controller', type: 'text', adjust: true, label: 'MKOSZ ellenőr', group: 'Ellenőr', x: 967, y: 954, size: 45.833, tracking: 25, color: '#fffefe', outline: ol(5, '#030303'), align: 'left', maxWidth: 430 },
  ];
  return base(id, league, 'referees', psd, 'Játékvezetők', { elements: els, sample: g.sample, fontNote: g.fontNote });
}

// ───────────────────────── Következik (next match corner graphic) ─────────────────────────
// One PSD ("Nex Match graph") for both leagues: title, home logo, kick-off time, away logo in the top-left corner.
// The PSD's hidden layers: the gold frame ("TOP keret", offered as a switch) and the phase line "Az 5-8. helyért"
// (not offered: in the PSD it overlaps the title and the logos).
function nextmatch(id, league, youth = false) {
  const txt = { type: 'text', adjust: true, group: 'Mérkőzés', color: '#ffffff', outline: ol(5, '#000000'), align: 'left', tracking: 10 };
  // owner 2026-12-10: an optional court + outline panel behind everything (same look as the other panels), a plain tick – off by default, so the see-through version stays and both can be mixed with the gold frame below
  const els = [
    { ...panelFrame(league, 20, 22, 426, youth ? 300 : 252), label: 'Háttér (pálya + szegély)', group: 'Megjelenés', visible: false },
    { id: 'frame', type: 'image', label: 'Keret (a PSD rejtett „TOP keret” rétege)', group: 'Megjelenés', box: [960, 540, 1920, 1080], fit: 'contain', visible: false, fixedSrc: 'nextmatch/frame' },
    { id: 'title', label: 'Cím', ...txt, x: 90, y: 93.7, size: 83.333, maxWidth: 320 },
    { id: 'home.logo', type: 'image', label: 'Hazai logó', group: 'Hazai', box: [106.5, 165, 100, 100], fit: 'contain', logoOutline: true },
    { id: 'time', label: 'Kezdés időpontja', ...txt, x: 171, y: 186.7, font: 'italic', size: 58.333, maxWidth: 106 },
    { id: 'away.logo', type: 'image', label: 'Vendég logó', group: 'Vendég', box: [330, 165, 100, 100], fit: 'contain', logoOutline: true },
    ...(youth ? [{ id: 'phase', label: 'A mérkőzés fázisa (Negyeddöntő, Elődöntő …)', ...txt, x: 233, y: 277, size: 50, maxWidth: 400, align: 'center', font: 'italic', color: '#f4c542' }] : [trioEl(league, 233, 236, 0.8, true)]), // youth: the phase of the tournament under the crests, no Tippmix strip (owner 2026-12-27)
  ];
  return base(id, league, 'nextmatch', 'Nex Match graph.psd', 'Következik', {
    elements: els, background: null, reference: 'templates/nextmatch/reference.png', thumb: 'templates/nextmatch/thumb.jpg', ...(youth ? { youth: true } : {}),
    sample: {
      title: { text: 'Következik' }, time: { text: '12.30' },
      'home.logo': { src: 'women/vasasakademia' }, 'away.logo': { src: 'men/szedeak' }, // the PSD's own sample (Vasas – Szedeák)
    },
  });
}

// aliases: the star-player designs use the team comparison's calibration (same layers, same geometry)
for (const lg of ['men', 'women']) {
  HSCALE[`playercompare-${lg}`] = HSCALE[`comparison-${lg}`];
  PANELS[`playercompare-${lg}`] = PANELS[`comparison-${lg}`];
  LAYER_OPACITY[`playercompare-${lg}`] = LAYER_OPACITY[`comparison-${lg}`];
}


// ───────────────────────── Játékos-különleges (player special) ─────────────────────────
// Editorial design (PSDs "Uros STAT" and "Kányási"): name, a 1–2 line story, any number of stat columns (each with a 2-line
// header), a photo that can sit behind or in front of any group of text. The operator chooses columns, rows, photo size and layering;
// the panel's outline is untouchable: the photo / logo are clipped to the panel's inner edge and text boxes are checked against it.

/** Stat catalogue: key → label and the columns of the player table (Hunbasket per-game averages). */
export const PS_STATS = {
  pts: { label: 'PTS/G', col: 'P.' },
  reb: { label: 'REB/G', col: 'ÖLP' },
  ast: { label: 'AST/G', col: 'GP' },
  stl: { label: 'STL/G', col: 'SZL' },
  tov: { label: 'TOV/G', col: 'EL' },
  blk: { label: 'BLK/G', col: 'Blokk' },
  min: { label: 'MIN/G', col: 'Idő' },
  val: { label: 'VAL/G', col: 'VAL' },
  gp: { label: 'MECCS', col: 'M.', int: true },
  p2: { label: '2P%', col: '2P %', pct: true },
  p3: { label: '3P%', col: '3P %', pct: true },
  ft: { label: 'FT%', col: 'BT %', pct: true },
  p2ma: { label: '2P', col: '2P %', pct: true, made: '2P S', att: '2P K' },
  p3ma: { label: '3P', col: '3P %', pct: true, made: '3P S', att: '3P K' },
  ftma: { label: 'FT', col: 'BT %', pct: true, made: 'BT S', att: 'BT K' },
  ts: { label: 'TS%', col: 'TS%', pct: true },
  ortg: { label: 'O.RTG', col: 'O.RTG' },
  drtg: { label: 'D.RTG', col: 'D.RTG' },
};
export const PS_MAX_COLS = 4, PS_MAX_ROWS = 8;
export const PS_SMALL = 40; // size of the percentage next to a made/attempted value

const PS_GEOM = {
  men: {
    panel: [0, 0, 1246, 924], inner: { box: [9, 9, 1237, 915], r: 28 }, photoCx: 1069, logoBox: [440, 600, 330, 360], logoOn: false,
    titleX: 431.3, titleY: 102.5, titleMax: 800, subX: 431.8, subY: 154.7, subMax: 900, headerY: 197.6,
    labelX: 544.8, rowY: 331.3, rowSpan: 571, statsLeft: 10, statsRight: 852,
    exact: { cols: 3, labelAfter: 2, xs: [128.7, 348.6, 765.6] },
    palette: [['#ec4036', '#1fbf1b'], ['#0b9444', '#ffffff'], ['#feed01', '#000000'], ['#ffffff', '#000000']],
    cfg: { cols: 3, labelAfter: 2, rows: ['pts', 'p3', 'reb', 'ast', 'val', 'min'], auto: 3 },
  },
  women: {
    panel: [29, 10, 1286, 1003], inner: { box: [37, 18, 1278, 995], r: 37 }, photoCx: 973, logoBox: [454, 649, 368, 400], logoOn: true,
    titleX: 449.5, titleY: 119.5, titleMax: 800, subX: 454, subY: 166.2, subMax: 800, headerY: 263.6,
    labelX: 447, rowY: 390.5, rowSpan: 576, statsLeft: 60, statsRight: 860,
    exact: { cols: 2, labelAfter: 1, xs: [199, 716] },
    palette: [['#a20100', '#ffffff'], ['#296d46', '#ffffff'], ['#1d4e89', '#ffffff'], ['#6b6b6b', '#ffffff']],
    cfg: { cols: 2, labelAfter: 1, rows: ['pts', 'p2ma', 'reb', 'ast', 'stl', 'val'], auto: 2 },
  },
};
export const PS_GROUPS = (cols) => [['title', 'Név és alcím'], ['headers', 'Oszlopfejlécek'], ['labels', 'Sorfeliratok'], ...Array.from({ length: cols }, (_, i) => [`c${i + 1}`, `${i + 1}. oszlop számai`])];

export function psDefaults(league) {
  const c = PS_GEOM[league].cfg;
  return { ...c, rows: [...c.rows], photoH: 0, photoCx: PS_GEOM[league].photoCx, front: {} };
}

/** Normalised config (never trusts stored values). */
export function psNormalize(league, cfg) {
  const d = psDefaults(league), c = { ...d, ...(cfg || {}) };
  c.cols = Math.min(PS_MAX_COLS, Math.max(1, Math.round(c.cols) || d.cols));
  c.labelAfter = Math.min(c.cols, Math.max(0, Math.round(c.labelAfter ?? d.labelAfter)));
  const n = Math.min(PS_MAX_ROWS, Math.max(1, (c.rows || []).length || d.rows.length));
  c.rows = Array.from({ length: n }, (_, i) => (PS_STATS[c.rows?.[i]] ? c.rows[i] : d.rows[i] || 'pts'));
  c.auto = Math.min(c.cols, Math.max(0, Math.round(c.auto ?? d.auto)));
  // data source of every column: manual | season | career | last (last N games); default: the old "auto" column is the season
  c.lastN = Math.min(20, Math.max(1, Math.round(c.lastN) || 5));
  const ok = ['manual', 'season', 'seasonAll', 'prev', 'prevAll', 'pick', 'pickAll', 'career', 'last', 'range', 'wins', 'losses'];
  c.colSrc = Array.from({ length: c.cols }, (_, i) => (ok.includes(cfg?.colSrc?.[i]) ? cfg.colSrc[i] : (cfg?.colSrc ? 'manual' : (i + 1 === c.auto ? 'season' : 'manual'))));
  c.colN = Array.from({ length: c.cols }, (_, i) => Math.min(20, Math.max(1, Math.round(cfg?.colN?.[i]) || c.lastN))); // N of a "last N games" column: its own, the old shared value as default
  c.colFrom = Array.from({ length: c.cols }, (_, i) => Math.min(99, Math.max(1, Math.round(cfg?.colFrom?.[i]) || 1))); // games X–Y of a "range" column (owner 2026-12-16), counted from 1 in playing order
  c.colTo = Array.from({ length: c.cols }, (_, i) => Math.min(99, Math.max(1, Math.round(cfg?.colTo?.[i]) || 6)));
  c.colSeason = Array.from({ length: c.cols }, (_, i) => (/^\d{4}\/\d{4}$/.test(cfg?.colSeason?.[i] || '') ? cfg.colSeason[i] : '')); // season picked by hand per column ('' = the newest earlier one)
  c.photoH = c.photoH > 0 ? c.photoH : 0; // 0 = as tall as the panel allows
  for (const k of ['fsRows', 'fsHeaders', 'fsTitle', 'fsSub']) c[k] = c[k] > 0 ? Math.min(300, c[k]) : 0; // font sizes in px, 0 = the PSD's
  c.front = c.front || {};
  return c;
}

/** The template for one configuration of a player-special design. `base` is the registry entry (background, reference). */
export function psBuild(base, cfgIn) {
  const league = base.league, g = PS_GEOM[league], cfg = psNormalize(league, cfgIn), op = 0.9882;
  const [, iy0, , iy1] = g.inner.box;
  const photoH = cfg.photoH > 0 ? Math.min(cfg.photoH, iy1 - iy0) : iy1 - iy0;
  const n = cfg.cols;
  // x of the columns: the PSD's own positions for its own column count, otherwise even slots (the label takes one slot)
  let xs, labelX;
  if (n === g.exact.cols && cfg.labelAfter === g.exact.labelAfter) { xs = g.exact.xs; labelX = g.labelX; }
  else {
    const slot = (g.statsRight - g.statsLeft) / (n + 1);
    const centres = Array.from({ length: n + 1 }, (_, i) => g.statsLeft + slot * (i + 0.5));
    labelX = centres[cfg.labelAfter];
    xs = centres.filter((_, i) => i !== cfg.labelAfter);
  }
  const colMax = Math.max(150, (g.statsRight - g.statsLeft) / (n + 1) * 1.25);
  const rows = cfg.rows, nr = rows.length;
  const pitch = nr > 1 ? Math.min(g.rowSpan / 5, g.rowSpan / (nr - 1)) : 0;
  const rowSize = cfg.fsRows || Math.min(96, 96 * (pitch || 115) / 115);
  const group = { title: [], headers: [], labels: [] };
  for (let k = 1; k <= n; k++) group[`c${k}`] = [];
  group.title.push(
    { id: 'title', type: 'text', label: 'Név', group: 'Fejléc', x: g.titleX, y: g.titleY, align: 'center', size: cfg.fsTitle || 106.667, tracking: 50, color: '#fefefe', caps: true, outline: ol(4, '#000000', 1), maxWidth: g.titleMax, opacity: op, adjust: true },
    { id: 'subtitle', type: 'text', label: 'Alcím (1–2 sor, kézzel írandó)', group: 'Fejléc', x: g.subX, y: g.subY, align: 'center', font: 'italic', size: cfg.fsSub || 42.667, tracking: 50, color: '#000000',
      outline: ol(3, '#ffffff'), maxWidth: g.subMax, lineHeight: (cfg.fsSub || 42.667) * 1.125, wrap: { maxLines: 2 }, opacity: op },
  );
  xs.forEach((x, i) => group.headers.push({ id: `h${i + 1}`, type: 'text', label: `${i + 1}. oszlop fejléce`, group: `${i + 1}. oszlop`, x, y: g.headerY, align: 'center', size: cfg.fsHeaders || 34.667, tracking: 50, color: '#fefefe',
    outline: ol(4, '#000000', 1), maxWidth: 260, lineHeight: (cfg.fsHeaders || 34.667) * 1.2, wrap: { maxLines: 2 }, opacity: op }));
  rows.forEach((key, i) => {
    const y = g.rowY + i * pitch;
    group.labels.push({ id: `r${i}.label`, type: 'text', label: `${i + 1}. sor felirata`, group: 'Sorok', x: labelX, y, align: 'center', font: 'italic', size: rowSize, tracking: 50, color: '#000000', outline: ol(3, '#ffffff'), maxWidth: 200, opacity: op });
    xs.forEach((x, k) => {
      const [color, outline] = g.palette[k % g.palette.length];
      group[`c${k + 1}`].push({ id: `r${i}.c${k + 1}`, type: 'text', label: `${PS_STATS[key].label} – ${k + 1}. oszlop`, group: `${k + 1}. oszlop`, x, y, align: 'center', size: rowSize, tracking: 25, color, outline: ol(3, outline), maxWidth: PS_STATS[key].made ? colMax * 1.4 : colMax, runs: true, opacity: op });
    });
  });
  const photo = { id: 'photo', type: 'image', label: 'Játékos fotó (feltöltött, áttetsző PNG)', group: 'Fotó', box: [cfg.photoCx, iy1 - photoH / 2, photoH * 3, photoH], fit: 'contain', anchor: 'bottom', clipInner: true, fixedSrc: true };
  const logo = { id: 'logo', type: 'image', label: 'Klublogó (háttér)', group: 'Fotó', box: g.logoBox, fit: 'contain', opacity: 0.6, outline: ol(2, '#ffffff'), visible: g.logoOn, clipInner: true };
  // layering: everything not marked "in front" is drawn behind the photo (default: all text in front of the photo)
  const names = ['title', 'headers', 'labels', ...Array.from({ length: n }, (_, i) => `c${i + 1}`)];
  const isFront = k => cfg.front[k] !== false;
  const els = [...(panelEl(base.frameId || base.id) ? [panelEl(base.frameId || base.id)] : []), logo, ...names.filter(k => !isFront(k)).flatMap(k => group[k]), photo, ...names.filter(isFront).flatMap(k => group[k])];
  for (const e of els) if (e.type === 'text') e.adjust = true; // every text has size / position fields
  const t = base2(base, els);
  t.ps = { cfg, groups: names };
  t.inner = g.inner;
  t.panel = { box: g.panel, alpha: op };
  return t;
}

// a copy of the registry entry with new elements (calibration: see HSCALE below)
function base2(b, elements) {
  const t = { ...b, elements: elements.map(e => ({ ...e })) };
  for (const el of t.elements) {
    if (el.type !== 'text') continue;
    const k = hscaleKey('playerspecial', el.id);
    el.hscale = (k && HSCALE[b.id]?.[k]) || 1;
  }
  return t;
}

function playerspecial(id, league, psd) {
  const b = base(id, league, 'playerspecial', psd, 'Játékos-különleges', { elements: [] });
  return psBuild(b, null);
}
// text-width calibration (PSD ink width / browser width of the same string)
for (const id of ['roster-men', 'roster-women', 'rostergrid-men', 'rostergrid-women']) HSCALE[id] = { hdr: 0.98, name: 0.97, val: 0.97 };
HSCALE['playerspecial-men'] = { title: 0.971, label: 0.96, value: 0.968, header: 0.99, subtitle: 0.968 };
HSCALE['playerspecial-women'] = { title: 0.995, label: 0.96, value: 0.968, header: 0.978, subtitle: 0.976 };


// ───────────────────────── Keret (roster) ─────────────────────────
// Two designs of the same data (Hunbasket roster): "roster" = the table of the FALCO / DVTK keret PSDs, "rostergrid" = cards with photos.
// The panel is fixed; the rows / cards are laid out for the real number of players (built per team, see rosterBuild).
const ROSTER_GEOM = {
  men: { panel: [67, 48, 1672, 907], inner: { box: [75, 56, 1664, 899], r: 14 }, hdr: 110.6, first: 169.7, last: 869, logo: [368, 327, 450, 450], coach: [690, 770, 835], defaultN: 13 },
  women: { panel: [67, 67, 1672, 860], inner: { box: [75, 75, 1664, 852], r: 14 }, hdr: 127, first: 185, last: 826, logo: [370, 365, 430, 430], coach: [690, 772, 835], defaultN: 12 },
};
const ROSTER_COLS = { num: 682, name: 749, nameHdr: 943, flag: 1218, pos: 1300, height: 1433, year: 1592 };

function rosterCommon(g, op) {
  const els = [
    { id: 'logo', type: 'image', label: 'Klublogó', group: 'Bal oldal', box: g.logo, fit: 'contain', opacity: op, logoOutline: true },
    { id: 'coach.label', type: 'text', label: 'Vezetőedző felirat', group: 'Edzők', x: 125, y: g.coach[0], size: 50, tracking: -20, font: 'italic', color: '#000000', outline: ol(3, '#ffffff'), opacity: op, adjust: true },
    { id: 'coach.name', type: 'text', label: 'Vezetőedző', group: 'Edzők', x: 305, y: g.coach[0], size: 75, tracking: -20, font: 'italic', color: '#000000', outline: ol(3, '#ffffff'), maxWidth: 310, opacity: op, adjust: true, caps: true },
    { id: 'assist.label', type: 'text', label: 'Segédedző felirat', group: 'Edzők', x: 125, y: g.coach[1], size: 50, tracking: -20, font: 'italic', color: '#000000', outline: ol(3, '#ffffff'), opacity: op, adjust: true },
    { id: 'assist.name', type: 'text', label: 'Segédedző', group: 'Edzők', x: 305, y: g.coach[1], size: 58.3, tracking: -20, font: 'italic', color: '#000000', outline: ol(3, '#ffffff'), maxWidth: 310, opacity: op, adjust: true, caps: true },
    { id: 'assist2.name', type: 'text', label: '2. segédedző (kézzel)', group: 'Edzők', x: 305, y: g.coach[2], size: 58.3, tracking: -20, font: 'italic', color: '#000000', outline: ol(3, '#ffffff'), maxWidth: 310, opacity: op, adjust: true, caps: true },
  ];
  return els;
}

export function rosterDims(n) {
  return n <= 12 ? { cols: 4, rows: Math.ceil(n / 4) } : n <= 15 ? { cols: 5, rows: Math.ceil(n / 5) } : { cols: 6, rows: Math.ceil(n / 6) };
}

/** base = registry entry (background); n = number of players. */
export function rosterBuild(base, n, mask = '', ns = 1, fs = 1, off = []) {
  const g = ROSTER_GEOM[base.league], op = 0.9882;
  n = Math.max(1, Math.min(24, n || g.defaultN));
  const els = [...(panelEl(base.frameId || base.id) ? [panelEl(base.frameId || base.id)] : []), ...rosterCommon(g, op)];
  if (base.type === 'roster') {
    const pitch = n > 1 ? Math.min(58.4, (g.last - g.first) / (n - 1)) : 0, k = pitch / 58.4;
    const sz = 48.4453 * k, hs = 34.6 * Math.max(k, 0.8);
    const hdr = (id, label, x, align = 'center') => els.push({ id, type: 'text', label, group: 'Fejléc', x, y: g.hdr, align, size: hs, tracking: -20, color: '#ef4036', outline: ol(3, '#000000'), opacity: op, adjust: true });
    hdr('hdr.num', 'Fejléc: #', ROSTER_COLS.num); hdr('hdr.name', 'Fejléc: NÉV', ROSTER_COLS.nameHdr); hdr('hdr.pos', 'Fejléc: POSZT', ROSTER_COLS.pos);
    hdr('hdr.height', 'Fejléc: MAGASSÁG', ROSTER_COLS.height); hdr('hdr.year', 'Fejléc: SZÜL. ÉV', ROSTER_COLS.year);
    for (let i = 0; i < n; i++) {
      const y = g.first + i * pitch, base2 = { type: 'text', group: `${i + 1}. játékos`, y, size: sz, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, caps: true };
      els.push(
        { ...base2, id: `r${i}.num`, label: `${i + 1}. mezszám`, x: ROSTER_COLS.num, y: y + 0.3715 * sz * (ns - 1), align: 'center', size: sz * ns, maxWidth: 70 * ns }, // a bigger / smaller number keeps the MIDDLE line of the name (the baseline moves by 0.3715 × the size difference)
        { ...base2, id: `r${i}.name`, label: `${i + 1}. név`, x: ROSTER_COLS.name, maxWidth: 420, minScale: 0.5 },
        { id: `r${i}.flag`, type: 'image', label: `${i + 1}. zászló`, group: `${i + 1}. játékos`, box: [ROSTER_COLS.flag, y - 0.3 * sz, 76, 40 * Math.min(1, k + 0.15)], fit: 'contain', opacity: op },
        { ...base2, id: `r${i}.pos`, label: `${i + 1}. poszt`, x: ROSTER_COLS.pos, align: 'center', maxWidth: 110 },
        { ...base2, id: `r${i}.height`, label: `${i + 1}. magasság`, x: ROSTER_COLS.height, align: 'center', maxWidth: 140 },
        { ...base2, id: `r${i}.year`, label: `${i + 1}. születési év`, x: ROSTER_COLS.year, align: 'center', maxWidth: 120 },
      );
    }
  } else { // cards with photos
    const { cols, rows } = rosterDims(n), areaX = 700, areaW = 940, areaY = g.hdr - 20, areaH = g.last - areaY + 8;
    const cw = areaW / cols, ch = Math.min(290, areaH / rows), ph = ch * 0.6, pw = ph * 0.88;
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols), cx = areaX + cw * (c + 0.5) + (off[r]?.[0] || 0), top = areaY + r * ch + (areaH - ch * rows) / 2 + (off[r]?.[1] || 0); // off[r] = [dx, dy] of the whole row
      const grp = `${i + 1}. játékos`, nm = Math.min(1, cw / 190);
      els.push(
        { id: `r${i}.photo`, type: 'image', label: `${i + 1}. fotó`, group: grp, box: [cx, top + ph / 2, pw, ph], fit: 'contain', anchor: 'bottom', clipInner: true },
        { id: `r${i}.flag`, type: 'image', label: `${i + 1}. zászló`, group: grp, box: [cx + pw / 2 + 2 - 22 * fs, top + (44 - 0.371 * 46 * ns) * nm, 44 * fs, 30 * fs] /* centre on the digits' centre line (digit height 0.743 em) */, fit: 'contain', opacity: op },
        { id: `r${i}.num`, type: 'text', label: `${i + 1}. mezszám`, group: grp, x: cx - pw / 2 + 6, y: top + 44 * nm, size: 46 * nm * ns, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, maxWidth: 60 * ns },
        // Hungarian players: SURNAME (big) above the given names; foreign players: the given name above the SURNAME (big), as in the table design
        { id: `r${i}.last`, type: 'text', label: `${i + 1}. vezetéknév`, group: grp, x: cx, y: top + ph + (mask[i] === '1' ? 64 : 36) * nm, align: 'center', size: 36 * nm, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, maxWidth: cw - 8, caps: true, minScale: 0.5 },
        { id: `r${i}.first`, type: 'text', label: `${i + 1}. keresztnév`, group: grp, x: cx, y: top + ph + (mask[i] === '1' ? 28 : 64) * nm, align: 'center', size: 27 * nm, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, maxWidth: cw - 8, caps: true, minScale: 0.5 },
        { id: `r${i}.info`, type: 'text', label: `${i + 1}. poszt · magasság`, group: grp, x: cx, y: top + ph + 36 * nm + 28 * nm + 26 * nm, align: 'center', size: 24 * nm, tracking: 25, color: '#ef4036', outline: ol(3, '#000000'), opacity: op, maxWidth: cw - 8, caps: true },
      );
    }
  }
  for (const e of els) if (e.type === 'text') { e.adjust = true; e.hscale = HSCALE[base.id]?.[e.id.startsWith('hdr') ? 'hdr' : /\.name$|\.last$|\.first$/.test(e.id) ? 'name' : 'val'] || 0.97; }
  const t = { ...base, elements: els.map(e => ({ ...e })), rosterN: n, rosterMask: mask };
  t.panel = { box: g.panel, alpha: op };
  t.inner = g.inner;
  return t;
}

function rosterEntry(id, league, type, psd, label, bgId) {
  const b = base(id, league, type, psd, label, { elements: [], frameId: bgId, background: `templates/${bgId}/background.png`, reference: `templates/${bgId}/reference.png`, thumb: `templates/${bgId}/thumb.jpg` });
  return rosterBuild(b, ROSTER_GEOM[league].defaultN);
}


// ───────────────────────── Forma (form of the last five games) ─────────────────────────
// A compact corner graphic (at most a quarter of the picture: 960 × 263 for one team, 960 × 478 for two): per game a Gy / V badge,
// the opponent's logo (or its name when there is no logo) and the score; the latest game on the right.
const FORM_PANEL = { x: 40, y: 40, w: 960, row: 215, pad: 24 };
// The panel of the compact graphics (form, head to head) is a shape filled with the court texture, so it can be resized freely.
const BORDER = { men: '#0b9444', women: '#ef4036' }; // the PSDs' outline colours
/** The official colours of the Magyar Kupa competitions (owner 2026-12-26): men 00a651, women 5f4991. Every cup graphic's panel border carries it (the court look stays the usual one). */
export const CUP_COLOR = { men: '#00a651', women: '#5f4991' };
const cupFrame = (league, x, y, w, h) => ({ ...panelFrame(league, x, y, w, h), stroke: CUP_COLOR[league] });
function panelFrame(league, x, y, w, h) {
  return { id: 'panel', type: 'framed', label: 'Panel (háttér + szegély)', group: 'Panel', box: [x + w / 2, y + h / 2, w, h], texture: 'assets/court/court.png',
    stroke: BORDER[league], sw: 6, r: 28, useBase: true, opacity: 0.965, fixedFrame: true, lockAspect: false };
}
function formTpl(id, league, rows) {
  const { x, y, w, row, pad } = FORM_PANEL, op = 0.9882, h = pad * 2 + row * rows;
  const els = [panelFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  for (let r = 0; r < rows; r++) {
    const top = y + pad + r * row, k = `t${r}`;
    els.push({ id: `${k}.logo`, type: 'image', label: rows > 1 ? `${r + 1}. csapat logója` : 'Csapat logója', group: rows > 1 ? `${r + 1}. csapat` : 'Csapat', box: [x + pad + 85, top + 100, 140, 140], fit: 'contain', opacity: op, logoOutline: true });
    for (let i = 0; i < 5; i++) {
      const cx = x + pad + 190 + 146 * i + 73, g = rows > 1 ? `${r + 1}. csapat` : 'Mérkőzések';
      els.push(
        { id: `${k}.g${i}.badge`, type: 'image', label: `${i + 1}. meccs – jelvény`, group: g, box: [cx, top + 52, 92, 92], fit: 'contain', opacity: op, fixedSrc: true },
        { id: `${k}.g${i}.logo`, type: 'image', label: `${i + 1}. meccs – ellenfél logója`, group: g, box: [cx, top + 136, 72, 64], fit: 'contain', opacity: op, logoOutline: true },
        { id: `${k}.g${i}.name`, type: 'text', label: `${i + 1}. meccs – ellenfél neve (ha nincs logó)`, group: g, x: cx, y: top + 148, align: 'center', size: 26, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), maxWidth: 138, opacity: op, caps: true, minScale: 0.6, adjust: true },
        { id: `${k}.g${i}.score`, type: 'text', label: `${i + 1}. meccs – eredmény`, group: g, x: cx, y: top + 204, align: 'center', size: 36, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), maxWidth: 140, opacity: op, adjust: true },
      );
    }
  }
  const t = base(id, league, rows > 1 ? 'formpair' : 'form', 'Forma', rows > 1 ? 'Forma (két csapat)' : 'Forma', {
    elements: els, background: null, reference: null, thumb: `templates/${rows > 1 ? 'formpair' : 'form'}-${league}/thumb.jpg`,
  });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Szezon eredményei (youth, owner 2026-12-30: "the way we show our audience the results of each final-eight team") ─────────────────────────
// Header: crest, team name, the place it qualified from, the WHOLE-season record and the record against the other final-eight teams; below, one column per phase with
// every game of the season (opponent crest + score, green win / red loss, "@" = away). The panel grows with the busiest phase.
export const SEASON_MAX_PHASES = 7;
export function seasonLayout(phases) {
  const n = Math.max(1, Math.min(SEASON_MAX_PHASES, phases.length)), rows = Math.max(1, Math.max(0, ...phases.map(p => p.games.length)));
  const rowH = Math.max(30, Math.min(62, Math.floor(600 / rows)));
  return { n, rows, rowH };
}
function seasonTpl(id, league, layout = { n: 4, rows: 10, rowH: 60 }) {
  const { n, rows, rowH } = layout, X = 60, Y = 40, PW = 1800, head = 240, colHead = 64, pad = 30, PH = pad + head + colHead + rows * rowH + pad;
  const op = 0.9882, colW = (PW - 2 * pad) / n, txt = (size, extra) => ({ type: 'text', size, tracking: 20, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const els = [panelFrame(league, X, Y, PW, PH), trioEl(league, X + PW / 2, Y + PH + TRIO_GAP, 1, true)];
  els.push(
    { id: 'logo', type: 'image', label: 'Csapat logója', group: 'Csapat', box: [X + pad + 100, Y + pad + 110, 190, 190], fit: 'contain', opacity: op, logoOutline: true },
    txt(110, { id: 'name', label: 'Csapat neve', group: 'Csapat', x: X + pad + 230, y: Y + pad + 105, align: 'left', maxWidth: 760, minScale: 0.5, caps: true }),
    txt(52, { id: 'qual', label: 'Honnan jutott be', group: 'Csapat', x: X + pad + 230, y: Y + pad + 175, align: 'left', maxWidth: 760, color: '#f4c542' }),
    txt(40, { id: 'rec.label', label: 'Egész szezon – felirat', group: 'Mérleg', x: X + PW - pad - 560, y: Y + pad + 60, align: 'center', maxWidth: 500 }),
    txt(96, { id: 'rec.val', label: 'Egész szezon mérlege', group: 'Mérleg', x: X + PW - pad - 560, y: Y + pad + 160, align: 'center', maxWidth: 500 }),
    txt(40, { id: 'fe.label', label: 'A döntő mezőnye ellen – felirat', group: 'Mérleg', x: X + PW - pad - 190, y: Y + pad + 60, align: 'center', maxWidth: 360 }),
    txt(96, { id: 'fe.val', label: 'A döntő mezőnye ellen', group: 'Mérleg', x: X + PW - pad - 190, y: Y + pad + 160, align: 'center', maxWidth: 360, minScale: 0.4 }),
  );
  for (let c = 0; c < n; c++) {
    const cx = X + pad + c * colW + colW / 2, g = `${c + 1}. szakasz`;
    els.push(txt(46, { id: `p${c}.head`, label: `${c + 1}. szakasz – neve`, group: g, x: cx, y: Y + pad + head + 46, align: 'center', maxWidth: colW - 24, color: '#f4c542', caps: true, minScale: 0.5 }));
    for (let r = 0; r < rows; r++) {
      const top = Y + pad + head + colHead + r * rowH, lh = rowH - 6;
      els.push(
        { id: `p${c}.r${r}.logo`, type: 'image', label: `${c + 1}. szakasz, ${r + 1}. meccs – ellenfél`, group: g, box: [cx - 80, top + rowH / 2, lh * 1.3, lh], fit: 'contain', opacity: op, logoOutline: true },
        txt(Math.round(rowH * 0.7), { id: `p${c}.r${r}.score`, label: `${c + 1}. szakasz, ${r + 1}. meccs – eredmény`, group: g, x: cx - 80 + lh * 0.65 + 14, y: top + rowH * 0.74, align: 'left', maxWidth: Math.max(60, colW / 2 + 80 - lh * 0.65 - 24) }),
      );
    }
  }
  const t = base(id, league, 'seasonresults', 'Szezon eredményei', 'Szezon eredményei', { elements: els, background: null, reference: null, thumb: `templates/form-${league}/thumb.jpg`, youth: true });
  t.panel = { box: [X, Y, X + PW, Y + PH], alpha: 0.965 };
  t.inner = { box: [X + 8, Y + 8, X + PW - 8, Y + PH - 8], r: 22 };
  return t;
}
// ───────────────────────── Éremtáblázat – 10 év (youth, owner 2026-12-30: "all the winners, the second-place teams and the bronze medallist… state the final and the bronze score underneath") ─────────────────────────
// One row per season (newest first): season label, then gold / silver / bronze (crest + name); the final's score stands under the winner, the bronze game's score under the bronze medallist.
// A season without a read final (Covid, other format) has one note line instead. The panel grows with the number of seasons.
export const MEDAL_MAX = 10;
function medalTpl(id, league, rows = 10) {
  const X = 60, Y = 40, PW = 1560, pad = 30, head = 130, colHead = 56, n = Math.max(1, Math.min(MEDAL_MAX, rows)); // 1560 wide (owner 2026-12-30: the team names keep their size, the panel does not need 1800)
  const rowH = Math.max(52, Math.min(82, Math.floor((890 - pad * 2 - head - colHead) / n))), PH = pad + head + colHead + n * rowH + pad;
  const op = 0.9882, seasonW = 190, cellW = (PW - 2 * pad - seasonW) / 3, lh = rowH - 14;
  const txt = (size, extra) => ({ type: 'text', size, tracking: 20, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const els = [panelFrame(league, X, Y, PW, PH), trioEl(league, X + PW / 2, Y + PH + TRIO_GAP, 1, true)];
  els.push(
    txt(96, { id: 'title', label: 'Cím', group: 'Fejléc', x: X + PW / 2, y: Y + pad + 80, align: 'center', maxWidth: PW - 2 * pad - 40, minScale: 0.5, caps: true }),
    txt(44, { id: 'sub', label: 'Alcím (a bajnokság)', group: 'Fejléc', x: X + PW / 2, y: Y + pad + 124, align: 'center', maxWidth: PW - 2 * pad - 40, color: '#f4c542', caps: true }),
  );
  const heads = [['season', 'SZEZON', X + pad + seasonW / 2, '#ffffff'], ['gold', 'ARANY', X + pad + seasonW + cellW * 0.5, '#f4c542'], ['silver', 'EZÜST', X + pad + seasonW + cellW * 1.5, '#d4d4d4'], ['bronze', 'BRONZ', X + pad + seasonW + cellW * 2.5, '#d9954a']];
  for (const [k, label, hx, col] of heads) els.push(txt(40, { id: `hdr.${k}`, label: `Oszlop – ${label.toLowerCase()}`, group: 'Fejléc', x: hx, y: Y + pad + head + 42, align: 'center', maxWidth: cellW - 20, color: col }));
  for (let r = 0; r < n; r++) {
    const top = Y + pad + head + colHead + r * rowH, g = `${r + 1}. szezon`, nameY = top + rowH * 0.5, scoreY = top + rowH * 0.9;
    els.push(txt(Math.round(rowH * 0.6), { id: `r${r}.season`, label: `${r + 1}. szezon – neve`, group: g, x: X + pad + seasonW / 2, y: top + rowH * 0.7, align: 'center', maxWidth: seasonW - 20 }));
    els.push(txt(Math.round(rowH * 0.46), { id: `r${r}.note`, label: `${r + 1}. szezon – megjegyzés`, group: g, x: X + pad + seasonW + (cellW * 3) / 2, y: top + rowH * 0.64, align: 'center', maxWidth: cellW * 3 - 40, color: '#c9c9c9', caps: true }));
    ['gold', 'silver', 'bronze'].forEach((k, ci) => {
      const left = X + pad + seasonW + ci * cellW;
      els.push(
        { id: `r${r}.${k}.logo`, type: 'image', label: `${r + 1}. szezon – ${['arany', 'ezüst', 'bronz'][ci]} logó`, group: g, box: [left + 20 + lh * 0.65, top + rowH / 2, lh * 1.3, lh], fit: 'contain', opacity: op, logoOutline: true },
        txt(Math.round(rowH * 0.46), { id: `r${r}.${k}.name`, label: `${r + 1}. szezon – ${['arany', 'ezüst', 'bronz'][ci]} csapat`, group: g, x: left + 20 + lh * 1.3 + 16, y: nameY, align: 'left', maxWidth: cellW - lh * 1.3 - 56, minScale: 0.5, caps: true }),
      );
      if (k !== 'silver') els.push(txt(Math.round(rowH * 0.32), { id: `r${r}.${k}.score`, label: `${r + 1}. szezon – ${k === 'gold' ? 'a döntő' : 'a bronzmeccs'} eredménye`, group: g, x: left + 20 + lh * 1.3 + 16, y: scoreY, align: 'left', maxWidth: cellW - lh * 1.3 - 56, color: '#f4c542' }));
    });
  }
  const t = base(id, league, 'medalhistory', 'Éremtáblázat – 10 év', 'Éremtáblázat – 10 év', { elements: els, background: null, reference: null, thumb: `templates/form-${league}/thumb.jpg`, youth: true });
  t.panel = { box: [X, Y, X + PW, Y + PH], alpha: 0.965 };
  t.inner = { box: [X + 8, Y + 8, X + PW - 8, Y + PH - 8], r: 22 };
  return t;
}
export const MEDAL_BUILDERS = { 'medalhistory-men': r => medalTpl('medalhistory-men', 'men', r), 'medalhistory-women': r => medalTpl('medalhistory-women', 'women', r) };

// ───────────────────────── Helyezések – 10 év (youth: one team's final position in each of the past seasons – a constant work or an anomaly) ─────────────────────────
// Header: crest, name, the counters (finals / medals). Below, ten columns oldest → newest: season, big place number (gold / silver / bronze colour for 1–3), a small line for the seasons without a final place.
export const TEAMHIST_N = 10;
function teamHistTpl(id, league) {
  const X = 60, Y = 40, PW = 1800, pad = 30, head = 230, colHead = 70, body = 330, PH = pad + head + colHead + body + pad, n = TEAMHIST_N;
  const op = 0.9882, colW = (PW - 2 * pad) / n, txt = (size, extra) => ({ type: 'text', size, tracking: 20, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const els = [panelFrame(league, X, Y, PW, PH), trioEl(league, X + PW / 2, Y + PH + TRIO_GAP, 1, true)];
  els.push(
    { id: 'logo', type: 'image', label: 'Csapat logója', group: 'Csapat', box: [X + pad + 100, Y + pad + 110, 190, 190], fit: 'contain', opacity: op, logoOutline: true },
    txt(110, { id: 'name', label: 'Csapat neve', group: 'Csapat', x: X + pad + 230, y: Y + pad + 105, align: 'left', maxWidth: 900, minScale: 0.5, caps: true }),
    txt(52, { id: 'sub', label: 'Alcím', group: 'Csapat', x: X + pad + 230, y: Y + pad + 175, align: 'left', maxWidth: 900, color: '#f4c542', caps: true }),
    txt(40, { id: 'tot.label', label: 'Összesítés – felirat', group: 'Összesítés', x: X + PW - pad - 330, y: Y + pad + 60, align: 'center', maxWidth: 600 }),
    txt(96, { id: 'tot.val', label: 'Összesítés', group: 'Összesítés', x: X + PW - pad - 330, y: Y + pad + 160, align: 'center', maxWidth: 600, minScale: 0.4 }),
  );
  for (let c = 0; c < n; c++) {
    const cx = X + pad + c * colW + colW / 2, g = `${c + 1}. szezon`, top = Y + pad + head;
    els.push(
      txt(46, { id: `c${c}.season`, label: `${c + 1}. szezon – neve`, group: g, x: cx, y: top + 46, align: 'center', maxWidth: colW - 14, color: '#f4c542' }),
      txt(190, { id: `c${c}.pos`, label: `${c + 1}. szezon – helyezés`, group: g, x: cx, y: top + colHead + 200, align: 'center', maxWidth: colW - 14, minScale: 0.4 }),
      txt(34, { id: `c${c}.note`, label: `${c + 1}. szezon – megjegyzés`, group: g, x: cx, y: top + colHead + 262, align: 'center', maxWidth: colW - 10, color: '#c9c9c9', caps: true, minScale: 0.5 }),
      txt(28, { id: `c${c}.extra`, label: `${c + 1}. szezon – másik csapat (A / B)`, group: g, x: cx, y: top + colHead + 300, align: 'center', maxWidth: colW - 10, color: '#f4c542', caps: true, minScale: 0.5 }),
    );
  }
  const t = base(id, league, 'teamhistory', 'Helyezések – 10 év', 'Helyezések – 10 év', { elements: els, background: null, reference: null, thumb: `templates/form-${league}/thumb.jpg`, youth: true });
  t.panel = { box: [X, Y, X + PW, Y + PH], alpha: 0.965 };
  t.inner = { box: [X + 8, Y + 8, X + PW - 8, Y + PH - 8], r: 22 };
  return t;
}
// ───────────────────────── All Star ötös + MVP (youth Final Eight, owner 2026-12-29/30: rules in docs/youth.md section 13) ─────────────────────────
// All Star: the five best by weighted VAL (ordinary 1.0, semi-final + 3rd place 1.25, final 1.5), the medal teams guaranteed a player; per row the rank, crest, name, team, points and a tag
// (ÉRMES CSAPAT = the fixed place of a medal team, SZABAD = a free place). MVP: the best VAL of the final game alone, either team – its own, different insert.
export const ALLSTAR_ROWS = 5;
function allStarTpl(id, league) {
  const X = 60, Y = 40, PW = 1380, pad = 30, head = 170, rowH = 112, foot = 62, PH = pad + head + ALLSTAR_ROWS * rowH + foot + pad;
  const op = 0.9882, txt = (size, extra) => ({ type: 'text', size, tracking: 20, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const els = [panelFrame(league, X, Y, PW, PH), trioEl(league, X + PW / 2, Y + PH + TRIO_GAP, 1, true)];
  els.push(
    txt(104, { id: 'title', label: 'Cím', group: 'Fejléc', x: X + PW / 2, y: Y + pad + 84, align: 'center', maxWidth: PW - 2 * pad - 40, minScale: 0.5, caps: true }),
    txt(46, { id: 'sub', label: 'Alcím (bajnokság, szezon)', group: 'Fejléc', x: X + PW / 2, y: Y + pad + 136, align: 'center', maxWidth: PW - 2 * pad - 40, color: '#f4c542', caps: true }),
    txt(30, { id: 'foot', label: 'Lábléc (az állás állapota)', group: 'Fejléc', x: X + PW / 2, y: Y + pad + head + ALLSTAR_ROWS * rowH + 40, align: 'center', maxWidth: PW - 2 * pad - 40, color: '#c9c9c9', minScale: 0.5 }),
  );
  for (let r = 0; r < ALLSTAR_ROWS; r++) {
    const top = Y + pad + head + r * rowH, g = `${r + 1}. játékos`, lh = rowH - 22;
    els.push(
      txt(86, { id: `r${r}.rank`, label: `${r + 1}. – helyezés`, group: g, x: X + pad + 50, y: top + rowH * 0.72, align: 'center', maxWidth: 80, color: '#f4c542' }),
      { id: `r${r}.logo`, type: 'image', label: `${r + 1}. – csapat logója`, group: g, box: [X + pad + 150, top + rowH / 2, lh * 1.2, lh], fit: 'contain', opacity: op, logoOutline: true },
      txt(60, { id: `r${r}.name`, label: `${r + 1}. – játékos neve`, group: g, x: X + pad + 250, y: top + rowH * 0.5, align: 'left', maxWidth: PW - 2 * pad - 250 - 360, minScale: 0.5, caps: true }),
      txt(34, { id: `r${r}.team`, label: `${r + 1}. – csapat neve`, group: g, x: X + pad + 250, y: top + rowH * 0.86, align: 'left', maxWidth: PW - 2 * pad - 250 - 360, minScale: 0.5, color: '#f4c542', caps: true }),
      txt(74, { id: `r${r}.pts`, label: `${r + 1}. – súlyozott pont`, group: g, x: X + PW - pad - 30, y: top + rowH * 0.58, align: 'right', maxWidth: 300 }),
      txt(28, { id: `r${r}.tag`, label: `${r + 1}. – érmes csapat / szabad hely`, group: g, x: X + PW - pad - 30, y: top + rowH * 0.9, align: 'right', maxWidth: 320, minScale: 0.5, color: '#f4c542' }),
    );
  }
  const t = base(id, league, 'allstar', 'All Star ötös', 'All Star ötös', { elements: els, background: null, reference: null, thumb: `templates/form-${league}/thumb.jpg`, youth: true });
  t.panel = { box: [X, Y, X + PW, Y + PH], alpha: 0.965 };
  t.inner = { box: [X + 8, Y + 8, X + PW - 8, Y + PH - 8], r: 22 };
  return t;
}
function mvpTpl(id, league) {
  const X = 60, Y = 470, PW = 1500, PH = 440, pad = 30;
  const op = 0.9882, txt = (size, extra) => ({ type: 'text', size, tracking: 20, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const els = [panelFrame(league, X, Y, PW, PH), trioEl(league, X + PW / 2, Y + PH + TRIO_GAP, 1, true)];
  els.push(
    { id: 'logo', type: 'image', label: 'Csapat logója', group: 'Játékos', box: [X + pad + 170, Y + PH / 2, 280, 280], fit: 'contain', opacity: op, logoOutline: true },
    txt(54, { id: 'label', label: 'Felirat', group: 'Játékos', x: X + pad + 360, y: Y + pad + 80, align: 'left', maxWidth: 760, color: '#f4c542', caps: true }),
    txt(130, { id: 'name', label: 'Játékos neve', group: 'Játékos', x: X + pad + 360, y: Y + pad + 215, align: 'left', maxWidth: PW - 2 * pad - 360 - 360, minScale: 0.4, caps: true }),
    txt(58, { id: 'team', label: 'Csapat neve', group: 'Játékos', x: X + pad + 360, y: Y + pad + 290, align: 'left', maxWidth: PW - 2 * pad - 360 - 360, minScale: 0.5, caps: true }),
    txt(46, { id: 'line', label: 'Statisztika-sor', group: 'Játékos', x: X + pad + 360, y: Y + pad + 350, align: 'left', maxWidth: PW - 2 * pad - 360 - 360, minScale: 0.5, color: '#c9c9c9' }),
    txt(250, { id: 'val', label: 'VAL', group: 'VAL', x: X + PW - pad - 170, y: Y + pad + 270, align: 'center', maxWidth: 300, color: '#f4c542' }),
    txt(50, { id: 'val.label', label: 'VAL – felirat', group: 'VAL', x: X + PW - pad - 170, y: Y + pad + 340, align: 'center', maxWidth: 300 }),
  );
  const t = base(id, league, 'mvp', 'A döntő MVP-je', 'A döntő MVP-je', { elements: els, background: null, reference: null, thumb: `templates/form-${league}/thumb.jpg`, youth: true });
  t.panel = { box: [X, Y, X + PW, Y + PH], alpha: 0.965 };
  t.inner = { box: [X + 8, Y + 8, X + PW - 8, Y + PH - 8], r: 22 };
  return t;
}
export const SEASON_BUILDERS = { 'seasonresults-men': l => seasonTpl('seasonresults-men', 'men', l), 'seasonresults-women': l => seasonTpl('seasonresults-women', 'women', l) };

// ───────────────────────── Következő 5 (the next five games of both teams, owner 2026-12-19) ─────────────────────────
// The two-team Forma layout with the NEXT five games: per game the opponent's logo (a foreign opponent: its name over the competition's logo, as in Forma) and, where the score would be, the date and the time. Soonest on the left.
function nextFiveTpl(id, league) {
  const { x, y, w, row, pad } = FORM_PANEL, op = 0.9882, rows = 2, h = pad * 2 + row * rows;
  const els = [panelFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, align: 'center', ...extra });
  for (let r = 0; r < rows; r++) {
    const top = y + pad + r * row, k = `t${r}`, grp = `${r + 1}. csapat`;
    els.push({ id: `${k}.logo`, type: 'image', label: `${r + 1}. csapat logója`, group: grp, box: [x + pad + 85, top + 100, 140, 140], fit: 'contain', opacity: op, logoOutline: true });
    for (let i = 0; i < 5; i++) {
      const cx = x + pad + 190 + 146 * i + 73;
      els.push(
        { id: `${k}.g${i}.logo`, type: 'image', label: `${i + 1}. meccs – ellenfél logója`, group: grp, box: [cx, top + 72, 104, 92], fit: 'contain', opacity: op, logoOutline: true },
        txt(26, { id: `${k}.g${i}.name`, label: `${i + 1}. meccs – ellenfél neve (külföldi csapatnál a sorozat logóján)`, group: grp, x: cx, y: top + 84, maxWidth: 138, caps: true, minScale: 0.6 }),
        txt(34, { id: `${k}.g${i}.date`, label: `${i + 1}. meccs – dátum`, group: grp, x: cx, y: top + 160, maxWidth: 140, minScale: 0.6 }),
        txt(40, { id: `${k}.g${i}.time`, label: `${i + 1}. meccs – időpont`, group: grp, x: cx, y: top + 204, maxWidth: 140, minScale: 0.6 }),
      );
    }
  }
  const t = base(id, league, 'nextfive', 'Forma', 'Következő 5 meccs (két csapat)', { elements: els, background: null, reference: null, thumb: `templates/nextfive-${league}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Head to head (last five meetings) ─────────────────────────
// One row per meeting, newest on top: date · home badge · score · away badge. Panel 680x478 (top-left, like the form graphic).
export const H2H_PANEL = { x: 40, y: 40, w: 680, row: 86, pad: 24, rows: 6 }; // up to 6 meetings; the panel height follows the real number (bindH2H)
export const H2H_COMP_LIFT = 8; // px the date moves up when a competition label sits under it
function h2hTpl(id, league) {
  const { x, y, w, row, pad, rows } = H2H_PANEL, op = 0.9882, h = pad * 2 + row * rows, els = [panelFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  for (let r = 0; r < rows; r++) {
    const cy = y + pad + row * r + row / 2, g = `${r + 1}. meccs`, base = y + pad + row * r + row / 2;
    const txt = (size, extra) => ({ type: 'text', group: g, size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
    els.push(
      { ...txt(34, { id: `h${r}.date`, label: `${r + 1}. meccs – dátum`, x: x + pad + 20, y: base + 0.3715 * 34, align: 'left', maxWidth: 190, minScale: 0.6 }) },
      // competition under the date (centred on the middle of the date), half its size, in brackets – only for playoff / cup meetings (owner 2026-11-24); bindH2H lifts the date by H2H_COMP_LIFT then
      { ...txt(17, { id: `h${r}.comp`, label: `${r + 1}. meccs – sorozat (Playoff / Kupa)`, centerOn: `h${r}.date`, x: x + pad + 20, y: base - H2H_COMP_LIFT + 0.3715 * 34 + 6 + 0.743 * 17, align: 'left', maxWidth: 190, minScale: 0.6 }) },
      { id: `h${r}.home`, type: 'image', label: `${r + 1}. meccs – hazai`, group: g, box: [x + 290, cy, 84, 72], fit: 'contain', opacity: op, logoOutline: true },
      { ...txt(54, { id: `h${r}.score`, label: `${r + 1}. meccs – eredmény`, x: x + 440, y: base + 0.3715 * 54, align: 'center', maxWidth: 150, minScale: 0.6 }) },
      { id: `h${r}.away`, type: 'image', label: `${r + 1}. meccs – vendég`, group: g, box: [x + 590, cy, 84, 72], fit: 'contain', opacity: op, logoOutline: true },
    );
  }
  const t = base(id, league, 'h2h', 'Forma-panel (saját)', 'Egymás ellen', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Egymás elleni tabella (head-to-head mini table, owner 2026-12-08) ─────────────────────────
// Up to 6 chosen clubs: left block (order, crest, name, overall W–L, head-to-head +/-, overall +/-), then one column per chosen club with the results of the
// row's club against it (two meetings at most: every pair meets twice). The panel's width / height follow the real number of clubs (bindTiebreak).
export const TB_PANEL = { x: 40, y: 40, pad: 24, head: 96, row: 92, foot: 54, max: 6, colW: 142, left: { rank: 56, logo: 84, name: 236, wl: 104, h2h: 124, all: 124 } };
export const tbWidth = n => { const L = TB_PANEL.left; return TB_PANEL.pad * 2 + L.rank + L.logo + L.name + L.wl + L.h2h + L.all + TB_PANEL.colW * n; };
export const tbHeight = n => TB_PANEL.pad * 2 + TB_PANEL.head + TB_PANEL.row * n + TB_PANEL.foot;
function tiebreakTpl(id, league) {
  const { x, y, pad, head, row, foot, max, colW, left: L } = TB_PANEL, op = 0.9882, w = tbWidth(max), h = tbHeight(max), els = [panelFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', group: 'Tabella', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const xs = { rank: x + pad, logo: x + pad + L.rank, name: x + pad + L.rank + L.logo, wl: x + pad + L.rank + L.logo + L.name };
  xs.h2h = xs.wl + L.wl; xs.all = xs.h2h + L.h2h; xs.mat = xs.all + L.all;
  const hy = y + pad + head / 2;
  els.push(
    txt(22, { id: 'hdr.wl', label: 'Fejléc – győzelem–vereség', x: xs.wl + L.wl / 2, y: hy + 0.3715 * 22, align: 'center', maxWidth: L.wl - 8, minScale: 0.6 }),
    txt(22, { id: 'hdr.h2h', label: 'Fejléc – egymás elleni +/-', x: xs.h2h + L.h2h / 2, y: hy + 0.3715 * 22, align: 'center', maxWidth: L.h2h - 8, minScale: 0.6 }),
    txt(22, { id: 'hdr.all', label: 'Fejléc – összesített +/-', x: xs.all + L.all / 2, y: hy + 0.3715 * 22, align: 'center', maxWidth: L.all - 8, minScale: 0.6 }),
  );
  for (let j = 0; j < max; j++) els.push({ id: `hc${j}.logo`, type: 'image', label: `${j + 1}. oszlop – logó`, group: 'Tabella', box: [xs.mat + colW * j + colW / 2, hy, 76, 68], fit: 'contain', opacity: op, logoOutline: true });
  for (let r = 0; r < max; r++) {
    const cy = y + pad + head + row * r + row / 2, g = `${r + 1}. sor`, base = cy;
    els.push(
      txt(44, { id: `r${r}.rank`, label: `${r + 1}. sor – helyezés`, group: g, x: xs.rank + L.rank / 2, y: base + 0.3715 * 44, align: 'center', maxWidth: L.rank - 4, minScale: 0.6 }),
      { id: `r${r}.logo`, type: 'image', label: `${r + 1}. sor – logó`, group: g, box: [xs.logo + L.logo / 2, cy, 76, 68], fit: 'contain', opacity: op, logoOutline: true },
      txt(32, { id: `r${r}.name`, label: `${r + 1}. sor – név`, group: g, x: xs.name + 6, y: base + 0.3715 * 32, align: 'left', maxWidth: L.name - 14, minScale: 0.55 }),
      txt(120, { id: `r${r}.star`, label: `${r + 1}. sor – csillag (Magyar Kupa)`, group: g, color: WIN, x: xs.name + L.name - 6, y: base + 0.3715 * 120 + 30, align: 'right', maxWidth: 60, minScale: 0.6 }),
      txt(34, { id: `r${r}.wl`, label: `${r + 1}. sor – győzelem–vereség`, group: g, x: xs.wl + L.wl / 2, y: base + 0.3715 * 34, align: 'center', maxWidth: L.wl - 8, minScale: 0.6 }),
      txt(34, { id: `r${r}.h2h`, label: `${r + 1}. sor – egymás elleni +/-`, group: g, x: xs.h2h + L.h2h / 2, y: base + 0.3715 * 34, align: 'center', maxWidth: L.h2h - 8, minScale: 0.6 }),
      txt(34, { id: `r${r}.all`, label: `${r + 1}. sor – összesített +/-`, group: g, x: xs.all + L.all / 2, y: base + 0.3715 * 34, align: 'center', maxWidth: L.all - 8, minScale: 0.6 }),
    );
    for (let j = 0; j < max; j++) for (let k = 0; k < 2; k++) els.push(txt(26, { id: `r${r}.c${j}.${k}`, label: `${r + 1}. sor ${j + 1}. oszlop – ${k + 1}. meccs`, group: g, x: xs.mat + colW * j + colW / 2, y: cy + (k ? 0.3715 * 26 + 17 : 0.3715 * 26 - 17), align: 'center', maxWidth: colW - 12, minScale: 0.6 }));
  }
  els.push(txt(24, { id: 'foot', label: 'Lábjegyzet – a döntés alapja', x: x + pad + 8, y: y + h - pad - foot / 2 + 0.3715 * 24 + 4, align: 'left', maxWidth: w - pad * 2 - 16, minScale: 0.5 }));
  const t = base(id, league, 'tiebreak', 'Forma-panel (saját)', 'Minitabella', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Magyar Kupa (the cup draw / pairings, owner 2026-12-18) ─────────────────────────
// A compact court panel with the pairings of one cup round (up to 4): home seed, crest and name on the left, the away side mirrored on the right, the score (or a dash) between them and,
// when the exact day is known, the day and time under it. The home team is the one with the better regular-season standing after round 11 (it hosts); the seeds are that standing.
// The panel's height follows the real number of pairings (bindCupDraw).
export const CD_PANEL = { x: 40, y: 40, w: 960, pad: 24, head: 108, row: 92, foot: 50, max: 4 };
export const cdHeight = n => CD_PANEL.pad * 2 + CD_PANEL.head + CD_PANEL.row * n + CD_PANEL.foot;
function cupDrawTpl(id, league) {
  const { x, y, w, pad, head, row, foot, max } = CD_PANEL, op = 0.9882, h = cdHeight(max), els = [cupFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', group: 'Magyar Kupa', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const hy = y + pad + 38;
  els.push(
    txt(64, { id: 'title', label: 'Cím', x: x + pad + 8, y: hy + 0.3715 * 64, align: 'left', defaultText: 'MAGYAR KUPA', fixed: true, maxWidth: 440, minScale: 0.6 }),
    txt(64, { id: 'round', label: 'Kör (negyeddöntő / Final Four)', x: x + w - pad - 8, y: hy + 0.3715 * 64, align: 'right', color: '#ffc929', maxWidth: 420, minScale: 0.5 }),
    txt(28, { id: 'window', label: 'Időpont (a kör napjai)', x: x + pad + 8, y: y + pad + 84 + 0.3715 * 28, align: 'left', maxWidth: w - pad * 2 - 16, minScale: 0.6 }),
  );
  for (let r = 0; r < max; r++) {
    const cy = y + pad + head + row * r + row / 2, g = `${r + 1}. párosítás`, mid = x + w / 2;
    els.push(
      txt(32, { id: `r${r}.hseed`, label: `${r + 1}. párosítás – hazai helyezés`, group: g, x: x + pad + 30, y: cy + 0.3715 * 32, align: 'center', color: '#ffc929', maxWidth: 56, minScale: 0.6 }),
      { id: `r${r}.hlogo`, type: 'image', label: `${r + 1}. párosítás – hazai logó`, group: g, box: [x + pad + 106, cy, 84, 72], fit: 'contain', opacity: op, logoOutline: true },
      txt(40, { id: `r${r}.hname`, label: `${r + 1}. párosítás – hazai név`, group: g, x: x + pad + 166, y: cy + 0.3715 * 40, align: 'left', maxWidth: 230, minScale: 0.55 }),
      txt(44, { id: `r${r}.mid`, label: `${r + 1}. párosítás – eredmény / kötőjel`, group: g, x: mid, y: cy + 0.3715 * 44, align: 'center', maxWidth: 130, minScale: 0.6 }),
      txt(22, { id: `r${r}.when`, label: `${r + 1}. párosítás – nap és idő`, group: g, x: mid, y: cy + 36 + 0.3715 * 22, align: 'center', maxWidth: 150, minScale: 0.6 }),
      txt(40, { id: `r${r}.aname`, label: `${r + 1}. párosítás – vendég név`, group: g, x: x + w - pad - 166, y: cy + 0.3715 * 40, align: 'right', maxWidth: 230, minScale: 0.55 }),
      { id: `r${r}.alogo`, type: 'image', label: `${r + 1}. párosítás – vendég logó`, group: g, box: [x + w - pad - 106, cy, 84, 72], fit: 'contain', opacity: op, logoOutline: true },
      txt(32, { id: `r${r}.aseed`, label: `${r + 1}. párosítás – vendég helyezés`, group: g, x: x + w - pad - 30, y: cy + 0.3715 * 32, align: 'center', color: '#ffc929', maxWidth: 56, minScale: 0.6 }),
    );
  }
  els.push(txt(22, { id: 'foot', label: 'Lábjegyzet – a pályaválasztó', x: x + pad + 8, y: y + h - pad - foot / 2 + 0.3715 * 22 + 6, align: 'left', maxWidth: w - pad * 2 - 16, minScale: 0.5 }));
  const t = base(id, league, 'cupdraw', 'Forma-panel (saját)', 'Magyar Kupa', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}


// ───────────────────────── Magyar Kupa – ágrajz (owner 2026-12-31, the bracket of the cup) ─────────────────────────
// Five columns: quarter-finals | semi-finals | the final (+ the winner) | semi-finals | quarter-finals. A tie is two team cards one above the other; the winner of a tie steps into the next
// column (bindCupBracket: only from entered results, never guessed). Every team card = seed, crest, name, its points. The lines are thin filled boxes, so the layout editor can move them too.
export const CB = { x: 40, y: 40, w: 1840, h: 870, col: 336, gap: 24, m: 32, card: 110, pitch: 140, a: 215, tieGap: 340 };
export const cbColX = i => CB.x + CB.m + i * (CB.col + CB.gap);
/** Vertical centre (px on the page) of every team card: q0..q7 quarter-final cards, s0..s3 semi-final cards, f0 / f1 the finalists, w the winner. */
export function cbSlots() {
  const { y, a, pitch, tieGap } = CB, out = {};
  for (let k = 0; k < 8; k++) out[`q${k}`] = { col: k < 4 ? 0 : 4, cy: y + a + (Math.floor(k / 2) % 2) * tieGap + (k % 2) * pitch };
  const tieC = t => (out[`q${t * 2}`].cy + out[`q${t * 2 + 1}`].cy) / 2;
  for (let k = 0; k < 4; k++) out[`s${k}`] = { col: k < 2 ? 1 : 3, cy: tieC(k) };
  const mid = (out.s0.cy + out.s1.cy) / 2;
  out.f0 = { col: 2, cy: mid - pitch / 2 }; out.f1 = { col: 2, cy: mid + pitch / 2 }; out.w = { col: 2, cy: mid + pitch / 2 + 190 };
  return out;
}
function cupBracketTpl(id, league) {
  const { x, y, w, h, col, card } = CB, op = 0.9882, slots = cbSlots(), els = [cupFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', group: 'Magyar Kupa', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const mid = x + w / 2;
  els.push(
    txt(66, { id: 'title', label: 'Cím (a kupa hivatalos neve)', x: mid, y: y + 56 + 0.3715 * 66, align: 'center', defaultText: 'MAGYAR KUPA', maxWidth: 1300, minScale: 0.5 }),
    txt(34, { id: 'sub', label: 'Alcím (szezon – ágrajz)', x: mid, y: y + 112 + 0.3715 * 34, align: 'center', color: '#ffc929', maxWidth: 900, minScale: 0.6 }),
    txt(24, { id: 'foot', label: 'Lábjegyzet (a Final Four napjai)', x: x + 44, y: y + h - 38 + 0.3715 * 24, align: 'left', maxWidth: 760, minScale: 0.5 }),
  );
  [['NEGYEDDÖNTŐ', 0], ['ELŐDÖNTŐ', 1], ['DÖNTŐ', 2], ['ELŐDÖNTŐ', 3], ['NEGYEDDÖNTŐ', 4]].forEach(([t, i]) => els.push(
    txt(26, { id: `lab${i}`, label: `Oszlopfelirat ${i + 1}.`, group: 'Oszlopfeliratok', x: cbColX(i) + col / 2, y: y + 154 + 0.3715 * 26, align: 'center', defaultText: t, fixed: true, color: '#ffc929', maxWidth: col - 20, minScale: 0.6 })));
  els.push(txt(26, { id: 'labw', label: 'A győztes felirata', group: 'Oszlopfeliratok', x: cbColX(2) + col / 2, y: slots.w.cy - card / 2 - 22 + 0.3715 * 26, align: 'center', defaultText: 'GYŐZTES', fixed: true, color: '#ffc929', maxWidth: col - 20, minScale: 0.6 }));
  // lines (thin filled boxes): a quarter-final pair → its semi-final card, the two semi-final cards → the final
  const ln = (idv, x0, y0, lw, lh) => els.push({ id: idv, type: 'framed', label: 'Vonal', group: 'Vonalak', box: [x0 + lw / 2, y0 + lh / 2, lw, lh], fill: 'rgba(255,255,255,0.85)', sw: 0, r: 0, opacity: op, fixedFrame: true, lockAspect: false });
  const T = 4, half = T / 2, hl = (idv, xa, xb, yc) => ln(idv, Math.min(xa, xb), yc - half, Math.abs(xa - xb), T), vl = (idv, xc, ya, yb) => ln(idv, xc - half, ya - half, T, yb - ya + T);
  for (const side of [0, 1]) {
    const c0 = side ? 4 : 0, c1 = side ? 3 : 1, c2 = 2, out0 = side ? cbColX(c0) : cbColX(c0) + col, in1 = side ? cbColX(c1) + col : cbColX(c1), out1 = side ? cbColX(c1) : cbColX(c1) + col, in2 = side ? cbColX(c2) + col : cbColX(c2);
    const xg = side ? out0 - 15 : out0 + 15, xg2 = side ? out1 - 15 : out1 + 15;
    for (let t = 0; t < 2; t++) {
      const k = side * 2 + t, a = slots[`q${k * 2}`].cy, b = slots[`q${k * 2 + 1}`].cy, m = slots[`s${k}`].cy, p = `l${side}${t}`;
      hl(`${p}a`, out0, xg, a); hl(`${p}b`, out0, xg, b); vl(`${p}v`, xg, a, b); hl(`${p}c`, xg, in1, m);
    }
    const s0 = slots[`s${side * 2}`].cy, s1 = slots[`s${side * 2 + 1}`].cy, f = (s0 + s1) / 2;
    hl(`l${side}sa`, out1, xg2, s0); hl(`l${side}sb`, out1, xg2, s1); vl(`l${side}sv`, xg2, s0, s1); hl(`l${side}sc`, xg2, in2, f);
  }
  // the day and time of each quarter-final tie, in the gap between its two cards (nothing is shown until the file has it)
  for (let k = 0; k < 4; k++) els.push(txt(22, { id: `t${k}.when`, label: `${k + 1}. negyeddöntő – nap és idő`, group: 'Negyeddöntő időpontok', x: cbColX(k < 2 ? 0 : 4) + col / 2, y: (slots[`q${k * 2}`].cy + slots[`q${k * 2 + 1}`].cy) / 2 + 0.3715 * 22, align: 'center', color: '#ffc929', maxWidth: col - 20, minScale: 0.6 }));
  // team cards
  const cardW = col, seedW = 40, logoW = 60, ptsW = 50;
  for (const [sid, s] of Object.entries(slots)) {
    const x0 = cbColX(s.col), cy = s.cy, g = sid === 'w' ? 'Győztes' : sid[0] === 'q' ? `Negyeddöntő ${sid.slice(1) * 1 + 1}.` : sid[0] === 's' ? `Elődöntő ${sid.slice(1) * 1 + 1}.` : `Döntős ${sid.slice(1) * 1 + 1}.`;
    const east = s.col >= 3, ix = o => (east ? x0 + cardW - o : x0 + o); // mirrored on the right half
    els.push(
      { id: `${sid}.card`, type: 'framed', label: `${g} – kártya`, group: g, box: [x0 + cardW / 2, cy, cardW, card], fill: 'rgba(0,0,0,0.55)', sw: 0, r: 16, opacity: op, fixedFrame: true, lockAspect: false },
      txt(30, { id: `${sid}.seed`, label: `${g} – helyezés`, group: g, x: ix(8 + seedW / 2), y: cy + 0.3715 * 30, align: 'center', color: '#ffc929', maxWidth: seedW, minScale: 0.6 }),
      { id: `${sid}.logo`, type: 'image', label: `${g} – logó`, group: g, box: [ix(8 + seedW + 6 + logoW / 2), cy, logoW, logoW], fit: 'contain', opacity: op, logoOutline: true },
      txt(32, { id: `${sid}.name`, label: `${g} – név`, group: g, x: ix(8 + seedW + 6 + logoW + 10 + (cardW - (8 + seedW + 6 + logoW + 10) - ptsW - 12) / 2), y: cy + 0.3715 * 32, align: 'center', maxWidth: cardW - (8 + seedW + 6 + logoW + 10) - ptsW - 12, minScale: 0.5, wrap: { maxLines: 2, anchor: 'middle' }, lineHeight: 34 }), // centred in the space between the crest and the points; Enter in the field = a second line (owner 2026-12-31); a long name also splits by itself at a space
      txt(40, { id: `${sid}.pts`, label: `${g} – pontok`, group: g, x: ix(cardW - 12 - ptsW / 2), y: cy + 0.3715 * 40, align: 'center', maxWidth: ptsW, minScale: 0.6 }),
    );
  }
  const t = base(id, league, 'cupbracket', 'Forma-panel (saját)', 'Magyar Kupa – ágrajz', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Magyar Kupa – korábbi győztesek (owner 2026-12-26) ─────────────────────────
// The list of the former winners (hand-kept data/magyar_kupa_winners_<league>.json, newest first): year in gold, the club's name next to it. The panel's height and the row pitch follow
// the number of rows (bindCupWinners), so a new winner is one line in the file and no row is ever cut off.
export const CW_PANEL = { x: 40, y: 40, w: 760, pad: 24, head: 150, row: 50, foot: 14, max: 24, maxH: 900 };
export const cwPitch = n => Math.min(CW_PANEL.row, (CW_PANEL.maxH - CW_PANEL.pad * 2 - CW_PANEL.head - CW_PANEL.foot) / Math.max(n, 1));
export const cwHeight = n => CW_PANEL.pad * 2 + CW_PANEL.head + CW_PANEL.foot + cwPitch(n) * n;
function cupWinnersTpl(id, league) {
  const { x, y, w, pad, head, max } = CW_PANEL, op = 0.9882, h = cwHeight(max > 13 ? 13 : max), els = [cupFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', group: 'Korábbi győztesek', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const hy = y + pad + 40, p0 = cwPitch(13);
  els.push({ id: 'trophy', type: 'image', label: 'Vándorserleg (a kupa képe)', group: 'Panel', box: [x + w - pad - 105, y + h / 2, 205, 640], fit: 'contain', opacity: op, fixedSrc: true });
  els.push(
    txt(58, { id: 'title', label: 'Cím (a kupa neve)', x: x + w / 2, y: hy + 0.3715 * 58, align: 'center', maxWidth: w - pad * 2 - 16, minScale: 0.5 }),
    txt(44, { id: 'sub', label: 'Alcím', x: x + w / 2, y: hy + 62 + 0.3715 * 44, align: 'center', defaultText: 'KORÁBBI GYŐZTESEK', fixed: true, color: '#ffc929', maxWidth: w - pad * 2 - 16, minScale: 0.6 }),
  );
  for (let r = 0; r < max; r++) {
    const cy = y + pad + head + p0 * r + p0 / 2, g = `${r + 1}. sor`;
    els.push(
      txt(38, { id: `r${r}.year`, label: `${r + 1}. sor – év`, group: g, x: x + pad + 8, y: cy + 0.3715 * 38, align: 'left', color: '#ffc929', maxWidth: 90, minScale: 0.6 }),
      txt(38, { id: `r${r}.name`, label: `${r + 1}. sor – győztes`, group: g, x: x + pad + 124, y: cy + 0.3715 * 38, align: 'left', maxWidth: w - pad * 2 - 140, minScale: 0.5 }),
    );
  }
  const t = base(id, league, 'cupwin', 'Forma-panel (saját)', 'Magyar Kupa – korábbi győztesek', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Magyar Kupa kisokos (owner 2026-12-19) ─────────────────────────
// The federation's table of conditions as a graphic: per club "if it wins" / "if it loses" (hand-kept wording in data/kupa_qualification_<league>.json); a club that has qualified
// (decided by kupaqual.js from the round's results or the operator's entries) gets a green name and a big green * – live, as the results arrive.
export const CQ_PANEL = { x: 40, y: 40, w: 1150, pad: 24, head: 124, colHead: 50, row: 112, foot: 46, max: 6, name: 330, col: 410 }; // stays left of the large score bug (x ≥ 1200)
export const cqHeight = n => CQ_PANEL.pad * 2 + CQ_PANEL.head + CQ_PANEL.colHead + CQ_PANEL.row * n + CQ_PANEL.foot;
function cupQualTpl(id, league) {
  const { x, y, w, pad, head, colHead, row, foot, max, name, col } = CQ_PANEL, op = 0.9882, h = cqHeight(max), els = [cupFrame(league, x, y, w, h), trioEl(league, x + w / 2, y + h + TRIO_GAP, 1, true)];
  const txt = (size, extra) => ({ type: 'text', group: 'Magyar Kupa kisokos', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000'), opacity: op, adjust: true, ...extra });
  const x0 = x + pad + 8, xw = x0 + name, xl = xw + col, hy = y + pad + 40;
  els.push(
    txt(68, { id: 'title', label: 'Cím', x: x0, y: hy + 0.3715 * 68, align: 'left', maxWidth: w - pad * 2 - 16, minScale: 0.6 }),
    txt(30, { id: 'subtitle', label: 'Alcím', x: x0, y: y + pad + 96 + 0.3715 * 30, align: 'left', color: '#ffc929', maxWidth: w - pad * 2 - 16, minScale: 0.6 }),
    txt(30, { id: 'hdr.team', label: 'Fejléc – csapat', x: x0, y: y + pad + head + colHead / 2 + 0.3715 * 30, align: 'left', color: '#ffc929', maxWidth: name - 10, minScale: 0.6 }),
    txt(30, { id: 'hdr.win', label: 'Fejléc – győzelem esetén', x: xw, y: y + pad + head + colHead / 2 + 0.3715 * 30, align: 'left', color: '#ffc929', maxWidth: col - 20, minScale: 0.6 }),
    txt(30, { id: 'hdr.loss', label: 'Fejléc – vereség esetén', x: xl, y: y + pad + head + colHead / 2 + 0.3715 * 30, align: 'left', color: '#ffc929', maxWidth: col - 20, minScale: 0.6 }),
  );
  for (let r = 0; r < max; r++) {
    const cy = y + pad + head + colHead + row * r + row / 2, g = `${r + 1}. sor`, two = (k, X, size) => [-1, 1].map((d, i) => txt(size, { id: `r${r}.${k}${i + 1}`, label: `${r + 1}. sor – ${k === 'win' ? 'győzelem' : 'vereség'} (${i + 1}. sor)`, group: g, x: X, y: cy + d * 17 + 0.3715 * size, align: 'left', maxWidth: col - 24, minScale: 0.6 }));
    els.push(
      { id: `r${r}.logo`, type: 'image', label: `${r + 1}. sor – logó`, group: g, box: [x0 + 38, cy, 76, 70], fit: 'contain', opacity: op, logoOutline: true },
      txt(40, { id: `r${r}.name`, label: `${r + 1}. sor – név`, group: g, x: x0 + 90, y: cy + 0.3715 * 40, align: 'left', maxWidth: name - 150, minScale: 0.55 }),
      txt(110, { id: `r${r}.star`, label: `${r + 1}. sor – csillag (bejutott)`, group: g, color: WIN, x: xw - 18, y: cy + 0.3715 * 110 + 26, align: 'right', maxWidth: 56, minScale: 0.6 }),
      ...two('win', xw, 30), ...two('loss', xl, 30),
    );
  }
  els.push(txt(22, { id: 'foot', label: 'Lábjegyzet', x: x0, y: y + h - pad - foot / 2 + 0.3715 * 22 + 4, align: 'left', maxWidth: w - pad * 2 - 16, minScale: 0.5 }));
  const t = base(id, league, 'cupqual', 'Forma-panel (saját)', 'Magyar Kupa – kisokos', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  return t;
}

// ───────────────────────── Élő statisztika (live player insert) ─────────────────────────
// A thin pop-up strip for timeouts / quarter breaks: the official roster photo of the chosen player, name and a few statistics from the live boxscore.
// It must not hide the broadcaster's score bug: both versions of it sit in the bottom-right corner (measured on the owner's screenshots of the two feeds:
// x 1211–1886, y 931–1044 and x 1425–1876, y 956–1034). Owner's placement (2026-11-24): on the score bug's level, in the middle of the space between the
// left edge of the picture and the score bug (which one depends on the broadcast: BUG.large / BUG.small).
// Two versions of the broadcaster's score bug exist (owner, 2026-11-24): the LARGE one is used on the broadcasts of ETO Basket (women) and Falco (men) only,
// every other partner uses the SMALL one. Zones = keep-out areas [x0, y0, x1, y1] (incl. a little margin and the credit line below the bug);
// the large zone also contains the small one, so it is the safe choice whenever the host is unknown.
// The size follows the ORIGIN OF THE FEED: ETO Basket and Falco produce with hand cameras (large bug), everyone else has the automated production (small bug).
// cx / cy = the middle of the gap between the picture's left edge and the bug (x) and the bug's vertical middle (y): where the live strip is centred (owner 2026-11-24).
// Measured heights: large bug 931–1045 (115 px) + credit line down to ≈ 1070 (together ≈ 139 px); small bug 958–1034 (77 px) + credit line to ≈ 1051 (together ≈ 94 px).
export const BUG = {
  large: { zone: [1200, 925, 1920, 1080], cx: 600, cy: 988, label: 'Nagy eredményjelző (ETO Basket, Falco): 1213–1887 × 931–1045 px' },
  small: { zone: [1410, 945, 1920, 1080], cx: 712, cy: 995, label: 'Kis eredményjelző (a többi partner): 1425–1874 × 958–1034 px' },
};
export const LARGE_BUG_CLUBS = { women: ['sercounigyor'], men: ['falcokc'] }; // club ids (clubs.js) that broadcast with the large score bug
export const bugSizeOf = (league, homeId) => (LARGE_BUG_CLUBS[league] || []).includes(homeId) ? 'large' : 'small';
export const bugOf = size => BUG[size] || BUG.large;
export const LIVE_CORNERS = { gap: 'Alul, az eredményjelző szintjén (a rés közepén)', tl: 'Bal felül' };
export const liveCorner = c => (LIVE_CORNERS[c] ? c : 'gap');
const LIVE_PAD = 10, LIVE_PHOTO_W = 120, LIVE_LOGO_W = 120, LIVE_GAP = 8, LIVE_LOGO_D = 100; // LIVE_LOGO_D: the club logo is 100 px (owner 2026-11-24, chosen over 75), centred in its column
// colours (owner 2026-11-24): the name and the category labels share one colour (white), the numbers stand out in gold
export const LIVE_COLORS = { name: '#ffffff', label: '#ffffff', value: '#ffc929' };
// The stats of the live player insert are ticked by the commentator (owner 2026-11-24); the old fixed sets stay as presets that tick a ready-made selection.
export const LIVE_STATS = [ // canonical order = the order on the graphic; shoot = made/attempted figure with the percentage in ( )
  { key: 'min', label: 'PERC' }, { key: 'pts', label: 'PTS' }, { key: 'reb', label: 'REB' }, { key: 'ast', label: 'AST' }, { key: 'stl', label: 'STL' }, { key: 'blk', label: 'BLK' },
  { key: 'tov', label: 'TOV' }, { key: 'pf', label: 'FAULT' }, { key: 'eff', label: 'VAL' },
  { key: 'fg', label: 'FG', shoot: true }, { key: 'fg2', label: '2P', shoot: true }, { key: 'fg3', label: '3P', shoot: true }, { key: 'ft', label: '1P', shoot: true },
];
export const LIVE_VARIANTS = {
  basic: { label: 'Alap (PTS · REB · AST)', keys: ['pts', 'reb', 'ast'] },
  shooting: { label: 'Dobások (2P · 3P · 1P)', keys: ['fg2', 'fg3', 'ft'] },
  full: { label: 'Teljes sor', keys: ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf', 'eff'] },
};
export const liveVariant = v => (LIVE_VARIANTS[v] ? v : 'basic');
/** The ticked stat keys in canonical order: a preset name or an array of keys (unknown keys dropped, empty → the basic preset). */
export const liveKeys = spec => {
  const want = Array.isArray(spec) ? spec : LIVE_VARIANTS[liveVariant(spec)].keys;
  const keys = LIVE_STATS.map(s => s.key).filter(k => want.includes(k));
  return keys.length ? keys : LIVE_VARIANTS.basic.keys.slice();
};
/** Sizes follow the number of ticked stats (the strip is at most 1040 px wide and 150 px high): font sizes, the width of every column, the height. */
export function liveDims(spec) {
  const keys = liveKeys(spec), n = keys.length, val = n <= 3 ? 56 : n <= 5 ? 48 : 40, lab = val >= 56 ? 26 : val >= 48 ? 24 : 22, h = n <= 3 ? 150 : n <= 5 ? 140 : 130;
  const base = n <= 3 ? 110 : n <= 5 ? 100 : 84;
  let cells = keys.map(k => { const d = LIVE_STATS.find(s => s.key === k); return { ...d, w: d.shoot ? Math.round(val * 3.6) + 10 : base }; });
  const max = 1040 - (LIVE_PAD * 2 + LIVE_PHOTO_W + LIVE_LOGO_W + LIVE_GAP * 2), sum = cells.reduce((a, c) => a + c.w, 0);
  if (sum > max) cells = cells.map(c => ({ ...c, w: c.w * max / sum })); // too many ticked: every column narrows (the text fits itself)
  return { keys, cells, val, lab, h, stats: Math.round(cells.reduce((a, c) => a + c.w, 0)) };
}
export const liveWidth = spec => LIVE_PAD * 2 + LIVE_PHOTO_W + LIVE_LOGO_W + LIVE_GAP * 2 + liveDims(spec).stats; // photo | name + figures | club logo
export const LIVE_BUILDERS = {}; // template id → (variant, place, bugSize) => template (see app.js tpl())
export const livePlace = (w, h, place, size = 'large') => { // top-left corner of the strip: in the middle of the gap left of the score bug, on its level
  const z = bugOf(size);
  return place === 'tl' ? [40, 40] : [Math.round(z.cx - w / 2), Math.min(Math.round(z.cy - h / 2), 1060 - h)];
};

function liveTpl(id, league, specIn, placeIn, sizeIn) {
  const V = liveDims(specIn), place = liveCorner(placeIn), size = BUG[sizeIn] ? sizeIn : 'large', h = V.h, w = liveWidth(V.keys), pad = LIVE_PAD, op = 0.9882;
  const [x, y] = livePlace(w, h, place, size);
  const sw = 3, C = LIVE_COLORS;
  const txt = (size2, extra) => ({ type: 'text', size: size2, tracking: 25, color: '#ffffff', outline: ol(2, '#000000'), opacity: op, adjust: true, ...extra });
  const left = x + pad + LIVE_PHOTO_W + LIVE_GAP, right = left + V.stats, photoH = h - 8, logoD = LIVE_LOGO_D;
  const mid = (left + right) / 2; // the middle of the figures row: the name is centred on it
  const els = [
    { ...panelFrame(league, x, y, w, h), sw, r: 14 },
    { id: 'logo', type: 'image', label: 'Klublogó', group: 'Fejléc', box: [x + w - pad - LIVE_LOGO_W / 2, y + h / 2, logoD, logoD], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
    { id: 'photo', type: 'image', label: 'Játékos fotó (hivatalos)', group: 'Fotó', box: [x + 6 + LIVE_PHOTO_W / 2, y + h - 4 - photoH / 2, LIVE_PHOTO_W, photoH], fit: 'contain', anchor: 'bottom', clipInner: true, opacity: 1, outlineAlphaMin: 90 },
    txt(46, { id: 'name', label: 'Név', group: 'Fejléc', x: mid, y: y + pad + 38, align: 'center', runs: true, color: C.name, maxWidth: V.stats - 6, minScale: 0.5, tracking: 30, outline: ol(2.5, '#000000', 1) }),
  ];
  const top = y + 58;
  let cx0 = left;
  V.cells.forEach((c, i) => {
    const cx = cx0 + c.w / 2, val = top + V.val * 0.743, lab = val + V.lab + 5, g = `${i + 1}. statisztika`;
    cx0 += c.w;
    els.push(
      txt(V.val, { id: `c${i}.value`, label: `${c.label} – érték`, group: g, x: cx, y: val, align: 'center', runs: true, color: C.value, maxWidth: c.w - 4, minScale: 0.5 }),
      txt(V.lab, { id: `c${i}.label`, label: `${c.label} – felirat`, group: g, x: cx, y: lab, align: 'center', color: C.label, maxWidth: c.w - 4, minScale: 0.6 }),
    );
  });
  const t = base(id, league, 'livestat', 'Élő statisztika (saját)', 'Élő statisztika', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + sw + 1, y + sw + 1, x + w - sw - 1, y + h - sw - 1], r: 11 };
  t.live = { keys: V.keys, place, size, val: V.val };
  return t;
}
function liveEntry(id, league) {
  LIVE_BUILDERS[id] = (v, p, z) => liveTpl(id, league, v, p, z);
  return LIVE_BUILDERS[id]('basic', 'gap', 'large');
}

// ───────────────────────── Élő csapat-összevetés (live team comparison) ─────────────────────────
// Styled like the broadcaster's own score bug (owner's screenshots of the feed) on the PlayByPlay court with the league's outlined box: dark glossy strips, team logos instead of the abbreviations, the score in a
// white box with black digits next to each logo, a period / clock line in the middle, then one dark strip per ticked statistic with the two values in
// white boxes and the name between them; the better value is marked in red. League Gothic only (project rule).
export const LIVE_TEAM_STATS = [ // canonical order; shoot = made/attempted with the percentage in ( ); low = a lower value is the better one
  { key: 'fg', label: 'FG', shoot: true }, { key: 'fg2', label: '2P', shoot: true }, { key: 'fg3', label: '3P', shoot: true }, { key: 'ft', label: '1P', shoot: true },
  { key: 'reb', label: 'REB' }, { key: 'oreb', label: 'OFF REB' }, { key: 'ast', label: 'AST' }, { key: 'stl', label: 'STL' }, { key: 'blk', label: 'BLK' },
  { key: 'tov', label: 'TOV', low: true }, { key: 'pf', label: 'FAULT', low: true }, { key: 'eff', label: 'VAL' },
];
export const LIVE_TEAM_DEFAULT = ['fg', 'fg3', 'ft', 'reb', 'ast', 'tov'];
export const liveTeamKeys = keys => {
  const k = LIVE_TEAM_STATS.map(x => x.key).filter(x => (keys || []).includes(x));
  return k.length ? k : LIVE_TEAM_DEFAULT.slice();
};
export const LIVE_TEAM_COLORS = { bar: '#17171a', strip: '#26262a', box: '#f4f4f4', digit: '#0b0b0c', text: '#ffffff', better: GREEN, worse: RED, edge: '#3b3b40', back: '#121215', goodText: '#27d64a', badText: '#ff4d42', labelGrey: '#c9cbd1', scoreBack: '#17171a', scoreGold: '#ffc929', scoreOpacity: 0.965, scoreEdge: '#7d8088' }; // the better value's box is green, the worse red (as on all the other stat graphics); a tie stays white
export const LIVE_TEAM_BUILDERS = {}; // template id → (keys) => template
// Layout in base units, then everything is scaled (owner 2026-11-24: 2 times bigger, columns and scores closer together): S = 2 where the rows fit under 1074 px, less when many stats are ticked.
const LT = { w: 560, head: 138, pad: 20, box: 190, outlineW: 5 }; // outlineW: width of the green / red / grey outline in the outline look (base px, scaled by S: 10 px at the full size, i.e. up to 6 stats, less below that; owner 2026-11-29)
const ltRow = n => (n <= 9 ? 64 : 54); // many ticked stats: narrower rows
const ltScale = n => Math.min(2, 1074 / (LT.head + n * ltRow(n) + LT.pad));
const ltFont = n => (ltRow(n) - 14) / (64 - 14); // the type follows the box height: with more than 9 stats the rows are narrower, so the numbers and the stat names shrink in the same proportion (1 up to 9 stats); before, they kept their size and stuck out of the boxes
export const liveTeamSizeN = n => { const S = ltScale(n); return { w: Math.round(LT.w * S), h: Math.round((LT.head + n * ltRow(n) + LT.pad) * S), scale: S, font: ltFont(n) }; };
export const liveTeamSize = keys => { const n = liveTeamKeys(keys).length, S = ltScale(n); return { w: Math.round(LT.w * S), h: Math.round((LT.head + n * ltRow(n) + LT.pad) * S), scale: S, font: ltFont(n) }; };
/** The header shared by the live team comparison and the three leaders: both logos with the live score next to them, the period and the game time left in the middle. */
function liveHeader(S, x, y, w, op, { scores = true, dark = false } = {}) { // dark (the optional team looks, owner 2026-11-26): gold digits in a thin grey outlined box; owner 2026-11-30: the box has NO fill, the court shows through (was near-black at 96.5 %)
  const u = v => v * S, C = LIVE_TEAM_COLORS;
  const txt = (size, extra) => ({ type: 'text', size: u(size), tracking: 20, color: C.text, opacity: op, adjust: true, align: 'center', ...extra });
  const box = (idv, label, group, bx, by, bw, bh, extra) => ({ id: idv, type: 'framed', label, group, box: [bx + bw / 2, by + bh / 2, bw, bh], fill: C.box, sw: 0, r: u(7), opacity: op, ...extra });
  const els = [];
  // header: logo + white score box on each side, the period and the game time in the middle (scores sit close to the middle)
  const hy = y + u(22), hh = u(94), sb = u(110), lg = u(96), mid = x + w / 2;
  els.push(
    { id: 'logoH', type: 'image', label: 'Hazai logó', group: 'Fejléc', box: [x + u(58), hy + hh / 2, lg, lg], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
    txt(24, { id: 'clock', label: 'Negyed', group: 'Fejléc', x: mid, y: hy + hh / 2 - u(8), maxWidth: u(110), minScale: 0.6 }),
    txt(44, { id: 'time', label: 'Játékidő', group: 'Fejléc', x: mid, y: hy + hh / 2 + u(34), maxWidth: u(110), minScale: 0.6 }),
    { id: 'logoA', type: 'image', label: 'Vendég logó', group: 'Fejléc', box: [x + w - u(58), hy + hh / 2, lg, lg], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
  );
  if (scores) els.push(
    box('scoreH.box', 'Hazai eredmény – doboz', 'Fejléc', x + u(112), hy + u(6), sb, hh - u(12), dark ? { fill: '', stroke: C.scoreEdge, sw: u(2) } : {}),
    txt(66, { id: 'scoreH', label: 'Hazai eredmény', group: 'Fejléc', x: x + u(112) + sb / 2, y: hy + hh / 2 + 0.3715 * u(66), color: dark ? C.scoreGold : C.digit, maxWidth: sb - u(10), minScale: 0.6 }),
    box('scoreA.box', 'Vendég eredmény – doboz', 'Fejléc', x + w - u(112) - sb, hy + u(6), sb, hh - u(12), dark ? { fill: '', stroke: C.scoreEdge, sw: u(2) } : {}),
    txt(66, { id: 'scoreA', label: 'Vendég eredmény', group: 'Fejléc', x: x + w - u(112) - sb / 2, y: hy + hh / 2 + 0.3715 * u(66), color: dark ? C.scoreGold : C.digit, maxWidth: sb - u(10), minScale: 0.6 }),
  );
  return els;
}
/** The look of the live team comparison: 'outline' is the default (owner 2026-11-27: "way much better"); 'fill' = the old white boxes with green / red fill, 'numbers' = an unapproved experiment. */
export const TEAM_LOOKS = ['outline', 'fill', 'numbers', 'soft', 'clear', 'bars']; // 'clear' (owner 2026-11-30, to try): no fill at all - the court / background shows through the boxes, only the coloured outline stays; white numbers with a black outline // 'soft' (owner 2026-11-29, an extra option, the old looks stay): soft light-tinted green / red / grey boxes with the outline, black numbers with a white outline
export const TEAM_LOOK_LABELS = { outline: 'Sötét háttér, vastag zöld / piros körvonal', fill: 'Zöld / piros kitöltött doboz (régi)', numbers: 'Sötét háttér, zöld / piros számok (kipróbálás)', soft: 'Halvány zöld / piros / szürke doboz, fekete számok fehér körvonallal (új)', clear: 'Üres doboz: a háttér látszik, csak a körvonal színes, fehér számok fekete körvonallal (kipróbálás)', bars: 'Oszlopok: a felirat két oldalán érték szerint hosszú sávok (kipróbálás)' };
export const TEAM_LOOK_DEFAULT_KEY = 'nbia.live.defaultTeamLook'; // the look the operator marked as the default (this browser; the OBS overlay always gets the explicit look from the server)
export const storedTeamLook = () => { try { const v = globalThis.localStorage?.getItem(TEAM_LOOK_DEFAULT_KEY); return TEAM_LOOKS.includes(v) ? v : null; } catch { return null; } };
export const teamLook = look => (TEAM_LOOKS.includes(look) ? look : (storedTeamLook() || 'outline'));
export const SOFT_FILL = { better: 'rgba(120,222,150,0.62)', worse: 'rgba(255,128,118,0.62)', tie: 'rgba(218,220,226,0.62)', tieStroke: '#9fa2aa' }; // the soft look: a light, see-through tint of the box's own colour (the category boxes keep the old dark box with grey text, owner 2026-11-29)
/** The bars look (owner 2026-12-12, from a Statista chart): per row the label sits in the middle, the home bar grows to the left and the away bar to the right; the longer value gets the full bar, the other one is shorter in proportion (never below `min`). Shared by the template (default full bars) and the binder (the real lengths through `geom`). */
export function liveBarsLayout(n) {
  const S = ltScale(n), w = Math.round(LT.w * S), x = 60, y = 2, mid = x + w / 2, PAD = LT.pad * S, labW = 0.27 * w, side = (w - 2 * PAD - labW) / 2, ROW = ltRow(n) * S, HEAD = LT.head * S;
  return { S, F: ltFont(n), x, y, w, mid, labW, side, min: 0.62 * side, homeEdge: mid - labW / 2, awayEdge: mid + labW / 2, row: i => { const by = y + HEAD + i * ROW + 7 * S, bh = ROW - 14 * S; return { by, bh, cy: by + bh / 2 }; } };
}
/** One bar: its length from the two compared numbers (the larger = full side), side 'home' grows left from the label, 'away' right; the box in the engine's [cx, cy, w, h] form. */
export function liveBarBox(L, i, side, value, other) {
  const { bh, cy } = L.row(i), big = Math.max(value ?? 0, other ?? 0), len = big > 0 && value != null ? Math.max(L.min, L.side * value / big) : L.min;
  return { box: [side === 'home' ? L.homeEdge - len / 2 : L.awayEdge + len / 2, cy, len, bh], len, cx: side === 'home' ? L.homeEdge - len / 2 : L.awayEdge + len / 2 };
}
/** cat (the advanced-stats graphic, owner 2026-12-01): { keys, stats: [{ key, label }] } replaces the fixed live statistics; everything else (look, geometry, header) is the same code. */
function liveTeamTpl(id, league, keysIn, lookIn, cat) {
  const look = teamLook(lookIn), outline = look === 'outline', numbers = look === 'numbers', soft = look === 'soft', clear = look === 'clear', bars = look === 'bars', backed = outline || numbers, keys = cat ? cat.keys : liveTeamKeys(keysIn), { w, h, scale: S, font: F } = cat ? liveTeamSizeN(keys.length) : liveTeamSize(keys), ROW = ltRow(keys.length) * S, x = 60, y = 2, C = LIVE_TEAM_COLORS, op = 0.9882; // x / y: the same place as Csapatok összevetése (top-left, owner 2026-11-24)
  const u = v => v * S, W = u(LT.w), HEAD = u(LT.head), PAD = u(LT.pad), BOX = u(LT.box);
  const txt = (size, extra) => ({ type: 'text', size: u(size), tracking: 20, color: C.text, opacity: op, adjust: true, align: 'center', ...extra });
  // optional looks (experiments, owner 2026-11-26), both with a soft dark backing behind the numbers so they read on the court: 'outline' = the better / worse value gets a thick green / red OUTLINE (white numbers); 'numbers' = no outline, the numbers themselves are green / red (white when equal); the colours come from the binder
  const box = (idv, label, group, bx, by, bw, bh, extra) => ({ id: idv, type: 'framed', label, group, box: [bx + bw / 2, by + bh / 2, bw, bh], fill: backed ? C.back : soft ? SOFT_FILL.tie : clear ? '' : C.box, sw: outline || soft || clear ? u(LT.outlineW) : 0, r: u(7), opacity: op, ...extra });
  const els = [
    panelFrame(league, x, y, w, h), // the PlayByPlay court (red-black-green) with the league's outlined box, like every other graphic
  ];
  const mid = x + w / 2, midW = w - 2 * (PAD + BOX) - u(16);
  const lbW = label => Math.min(midW, u(30 * F * 0.4 * label.length + 24)), lbH = bh => Math.min(bh * 0.66, u(40)); // the label box hugs the text (about 0.4 x the type size per letter)
  els.push(...liveHeader(S, x, y, w, op, { dark: backed || soft || clear || bars }));
  keys.forEach((k, i) => {
    if (bars) { // two-sided bars around the label (the binder sets the real lengths); the default here is the full bar
      const d = (cat ? cat.stats : LIVE_TEAM_STATS).find(q => q.key === k), BL = liveBarsLayout(keys.length), g = `${i + 1}. statisztika`, { by, bh, cy } = BL.row(i), vt = (idv, label, cx) => txt(40 * F, { id: idv, label, group: g, x: cx, y: cy + 0.3715 * u(40 * F), runs: true, color: C.text, outline: ol(u(1.25), '#000000', 1), maxWidth: BL.side - u(12), minScale: 0.5 });
      els.push(
        { id: `r${i}.h.box`, type: 'framed', label: `${d.label} – hazai sáv`, group: g, box: [BL.homeEdge - BL.side / 2, cy, BL.side, bh], fill: SOFT_FILL.tieStroke, sw: 0, r: u(5), opacity: op },
        vt(`r${i}.h`, `${d.label} – hazai`, BL.homeEdge - BL.side / 2),
        txt(30 * F, { id: `r${i}.label`, label: `${d.label} – felirat`, group: g, x: mid, y: cy + 0.3715 * u(30 * F), outline: ol(3, '#000000', 1), maxWidth: BL.labW - u(10), minScale: 0.5 }),
        { id: `r${i}.a.box`, type: 'framed', label: `${d.label} – vendég sáv`, group: g, box: [BL.awayEdge + BL.side / 2, cy, BL.side, bh], fill: SOFT_FILL.tieStroke, sw: 0, r: u(5), opacity: op },
        vt(`r${i}.a`, `${d.label} – vendég`, BL.awayEdge + BL.side / 2),
      );
      return;
    }
    const d = (cat ? cat.stats : LIVE_TEAM_STATS).find(q => q.key === k), ry = y + HEAD + i * ROW, g = `${i + 1}. statisztika`, bh = ROW - u(14), by = ry + u(7), cy = by + bh / 2;
    const lx = x + PAD, rx = x + w - PAD - BOX;
    els.push(
      box(`r${i}.h.box`, `${d.label} – hazai doboz`, g, lx, by, BOX, bh),
      txt(40 * F, { id: `r${i}.h`, label: `${d.label} – hazai`, group: g, x: lx + BOX / 2, y: cy + 0.3715 * u(40 * F), runs: true, color: backed || clear ? C.text : C.digit, ...(soft ? { outline: ol(u(1.25), '#ffffff', 1) } : clear ? { outline: ol(u(1.25), '#000000', 1) } : {}), maxWidth: BOX - u(12), minScale: 0.5 }),
      ...(backed || soft || clear ? [box(`r${i}.label.box`, `${d.label} – felirat doboz`, g, mid - lbW(d.label) / 2, cy - lbH(bh) / 2, lbW(d.label), lbH(bh), soft || clear ? { r: u(6), fill: C.back, sw: 0 } : { r: u(6) })] : []), // the stat name sits on its own dark box, fitted to the text (owner 2026-11-26: not that big), as opaque as the usual stat boxes
      txt(30 * F, { id: `r${i}.label`, label: `${d.label} – felirat`, group: g, x: mid, y: cy + 0.3715 * u(30 * F), ...(backed || soft || clear ? { color: C.labelGrey } : { outline: ol(3, '#000000', 1) }), maxWidth: w - 2 * (PAD + BOX) - u(28), minScale: 0.5 }),
      box(`r${i}.a.box`, `${d.label} – vendég doboz`, g, rx, by, BOX, bh),
      txt(40 * F, { id: `r${i}.a`, label: `${d.label} – vendég`, group: g, x: rx + BOX / 2, y: cy + 0.3715 * u(40 * F), runs: true, color: backed || clear ? C.text : C.digit, ...(soft ? { outline: ol(u(1.25), '#ffffff', 1) } : clear ? { outline: ol(u(1.25), '#000000', 1) } : {}), maxWidth: BOX - u(12), minScale: 0.5 }),
    );
  });
  const t = base(id, league, cat ? 'livex' : 'liveteam', cat ? 'Haladó statisztika (saját)' : 'Élő csapat-összevetés (saját)', cat ? 'Haladó statisztika' : 'Élő csapat-összevetés', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  t.liveTeam = { keys, scale: S, look: outline ? 'outline' : numbers ? 'numbers' : soft ? 'soft' : clear ? 'clear' : bars ? 'bars' : 'fill' };
  return t;
}
// ───────────────────────── Élő három vezető (live three leaders) ─────────────────────────
// The three best-VAL players of each team (VAL only PICKS them; it is just one more tickable stat, never the headline: owner 2026-11-25), same header and court frame as the team comparison.
// Per player: official photo, name, and the ticked stats as white boxes with the label above (best value of the six players green, worst red).
const LL = { cw: 420, gap: 24, pad: 20, head: 143, row: 118, photo: 92, content: 306, logoPx: 150, logoGap: 40, titleSize: 54 }; // header: the title in the middle, each club logo up there centred over the stat boxes of its own team's column (owner 2026-11-25)
export const LIVE_LEADER_TITLE = ['TOP', 'TELJESÍTMÉNYEK']; // fixed two-line title (owner 2026-11-25), not the game time
const llScale = () => Math.min(2, 1074 / (LL.head + 3 * LL.row + LL.pad), 1140 / (LL.pad * 2 + LL.cw * 2 + LL.gap));
export const liveLeaderSize = () => { const S = llScale(); return { w: Math.round((LL.pad * 2 + LL.cw * 2 + LL.gap) * S), h: Math.round((LL.head + 3 * LL.row + LL.pad) * S), scale: S }; };
export const LIVE_LEADER_BUILDERS = {}; // template id → (keys) => template
/** Weights of the stat boxes in a row: the made/attempted ones (with the percentage) need more room. */
export const liveLeaderCells = keys => { const k = liveKeys(keys), wts = k.map(key => (LIVE_STATS.find(x => x.key === key)?.shoot ? 1.7 : 1)), sum = wts.reduce((a, b) => a + b, 0); return k.map((key, i) => ({ key, ...LIVE_STATS.find(x => x.key === key), w: wts[i] / sum })); };
function liveLeaderTpl(id, league, keysIn, opts) {
  const round = opts?.round === true, cells = liveLeaderCells(keysIn), { w, h, scale: S } = liveLeaderSize(), x = 60, y = 2, C = LIVE_TEAM_COLORS, op = 0.9882, u = v => v * S;
  const txt = (size, extra) => ({ type: 'text', size: u(size), tracking: 20, color: C.text, opacity: op, adjust: true, align: 'center', ...extra });
  const box = (idv, label, group, bx, by, bw, bh) => ({ id: idv, type: 'framed', label, group, box: [bx + bw / 2, by + bh / 2, bw, bh], texture: 'assets/court/court.png', stroke: BORDER[league], sw: u(2), r: u(6), opacity: op }); // PREVIEW: the court in every little stat box
  const midX = x + w / 2, yc = y + u(LL.head) / 2, tPx = u(LL.titleSize), pitch = 0.95 * tPx;
  // the two-line title is centred; the logos (150 px) sit at a fixed distance (LL.logoGap px) from the title's left / right edge (width estimated from the longer line, TELJESÍTMÉNYEK)
  const titleW = Math.round(tPx * LIVE_LEADER_TITLE[1].length * 0.37), lgPx = LL.logoPx, logoDx = titleW / 2 + LL.logoGap + lgPx / 2;
  const title = (n, extra) => ({ type: 'text', group: 'Fejléc', align: 'center', size: tPx, tracking: 10, color: C.text, outline: ol(5, '#000000', 1), opacity: op, adjust: true, maxWidth: Math.round(titleW * 1.05), minScale: 0.5, x: midX, ...extra });
  const els = [
    panelFrame(league, x, y, w, h),
    title(1, { id: 'title1', label: 'Cím – 1. sor', y: yc - pitch / 2 + 0.3715 * tPx }), // fixed title; no big scores and no game time here: the broadcast's score bug shows them (owner 2026-11-25)
    title(2, { id: 'title2', label: 'Cím – 2. sor', y: yc + pitch / 2 + 0.3715 * tPx }),
    { id: 'logoH', type: 'image', label: 'Hazai logó', group: 'Fejléc', box: [midX - logoDx, yc, lgPx, lgPx], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
    { id: 'logoA', type: 'image', label: 'Vendég logó', group: 'Fejléc', box: [midX + logoDx, yc, lgPx, lgPx], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
  ];
  for (const [side, tag, col] of [['home', 'h', 0], ['away', 'a', 1]]) {
    const x0 = x + u(LL.pad) + col * u(LL.cw + LL.gap);
    for (let i = 0; i < 3; i++) {
      const ry = y + u(LL.head) + i * u(LL.row), g = `${side === 'home' ? 'Hazai' : 'Vendég'} ${i + 1}. játékos`, p = `${tag}${i}`;
      const cl = x0 + u(LL.photo + 10);
      els.push(
        round // round photos (owner 2026-12-12, as on Kezdő 5 – pálya): the photo fills a circle
          ? { id: `${p}.photo`, type: 'framed', label: `${g} – fotó (kör)`, group: g, box: [x0 + u(LL.photo) / 2, ry + u(LL.row) / 2, u(LL.photo), u(LL.photo)], fill: 'rgba(0,0,0,0.35)', fit: 'cover', sw: 0, r: u(LL.photo) / 2, opacity: 1 }
          : { id: `${p}.photo`, type: 'image', label: `${g} – fotó`, group: g, box: [x0 + u(LL.photo) / 2, ry + u(LL.row) / 2, u(LL.photo), u(LL.row - 10)], fit: 'contain', anchor: 'bottom', clipInner: true, opacity: 1, outlineAlphaMin: 90 },
        txt(34, { id: `${p}.name`, label: `${g} – név`, group: g, x: cl + u(LL.content) / 2, y: ry + u(32), align: 'center', runs: true, outline: ol(3, '#000000', 1), maxWidth: u(LL.content), minScale: 0.5 }),
      );
      let cx0 = cl;
      cells.forEach((c, j) => {
        const cw = u(LL.content) * c.w, gg = `${g} – ${c.label}`;
        els.push(
          txt(20, { id: `${p}.c${j}.label`, label: `${gg} – felirat`, group: g, x: cx0 + cw / 2, y: ry + u(60), outline: ol(2, '#000000', 1), maxWidth: cw - u(4), minScale: 0.5 }),
          box(`${p}.c${j}.box`, `${gg} – doboz`, g, cx0 + u(2), ry + u(66), cw - u(4), u(42)),
          txt(32, { id: `${p}.c${j}.value`, label: `${gg} – érték`, group: g, x: cx0 + cw / 2, y: ry + u(66) + u(42) / 2 + 0.3715 * u(32), runs: true, color: C.text, outline: ol(3, '#000000', 1), maxWidth: cw - u(10), minScale: 0.45 }),
        );
        cx0 += cw;
      });
    }
  }
  const t = base(id, league, 'liveleaders', 'Élő három vezető (saját)', 'Élő három vezető', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 8, y + 8, x + w - 8, y + h - 8], r: 22 };
  t.liveLeaders = { keys: cells.map(c => c.key), scale: S };
  return t;
}
function liveLeaderEntry(id, league) {
  LIVE_LEADER_BUILDERS[id] = (keys, opts) => liveLeaderTpl(id, league, keys, opts);
  return LIVE_LEADER_BUILDERS[id](null);
}

/** The advanced-stats graphic (statbuilt feed): the live team comparison's look and geometry with its own list of statistics. Not in TEMPLATES (no studio template): built on demand by the overlay / the builder. */
export function liveXTpl(league, keys, look, stats) { return liveTeamTpl(`livex-${league}`, league, null, look, { keys, stats }); }
function liveTeamEntry(id, league) {
  LIVE_TEAM_BUILDERS[id] = (keys, look) => liveTeamTpl(id, league, keys, look);
  return LIVE_TEAM_BUILDERS[id](LIVE_TEAM_DEFAULT);
}

// ───────────────────────── Élő Kezdő 5 (live starting five) ─────────────────────────
// Two rows of five cards, home on top, away below, each row with its club logo; per card: official photo, a dot (= starter), the surname, the number and the position.
// Placed like the live player insert (owner 2026-12-09: "I like the position of the player insert"): in the middle of the gap left of the broadcaster's score bug, on its level.
export const START_POS = ['PG', 'SG', 'SF', 'PF', 'C']; // the five slots are always these positions, in this order (owner 2026-12-09)
export const LS = { pad: 10, head: 34, row: 124, gap: 8, logo: 112, cardGap: 8, photo: 66, bench: 118 }; // bench: width of the KISPADOK column (only as wide as the word needs; owner 2026-12-09)
const startCardW = (w, bench) => (w - LS.pad * 2 - LS.logo - LS.cardGap * (bench ? 6 : 5) - (bench ? LS.bench : 0)) / 5;
export const liveStartSize = size => { const w = size === 'large' ? 1120 : 1300, h = LS.pad * 2 + LS.head + LS.gap + LS.row * 2 + LS.gap; return { w, h }; };
export const START_PHOTO_MIN = 100, START_PHOTO_MAX = 160; // photo size in percent (the commentator's "larger / smaller" buttons move it by 10 for ALL ten photos at once)
export const START_PTS_MIN = 60, START_PTS_MAX = 120; // size of the KEZDŐK … PT total line in percent (owner 2026-12-11, admin link only; the points on the cards are fixed)
export const startPtsScale = v => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? 100 : Math.min(START_PTS_MAX, Math.max(START_PTS_MIN, Math.round(n))); };
export const startPhotoScale = v => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? 100 : Math.min(START_PHOTO_MAX, Math.max(START_PHOTO_MIN, Math.round(n))); };
/** Where a card's photo and number stand for a photo size k (percent): the photo grows up and to the right inside its card (never out of it), the number keeps the room that is left. */
export function startCardGeom(size, i, kPct = 100, bench = false) {
  const { w } = liveStartSize(size), cw = startCardW(w, bench), k = startPhotoScale(kPct) / 100;
  const pw = Math.min(LS.photo * k, cw * 0.62), ph = Math.min((LS.row - 40) * k, LS.row - 6), aw = cw - pw - 14;
  return { cw, pw, ph, aw, ax: 4 + pw + 8 }; // ax: left edge of the number area, from the card's left edge
}
/** Top-left of a card on the 1920×1080 picture (r = 0 home row, 1 away row; i = column). */
export function startCardOrigin(size, r, i, bench = false) {
  const sz = BUG[size] ? size : 'large', { w, h } = liveStartSize(sz), [x, y] = livePlace(w, h, 'gap', sz), { cw } = startCardGeom(sz, i, 100, bench);
  return { cx: x + LS.pad + LS.logo + LS.cardGap + i * (cw + LS.cardGap), top: y + LS.pad + LS.head + LS.gap + r * (LS.row + LS.gap) };
}
function liveStartTpl(id, league, sizeIn, opts = {}) {
  const points = !!opts.points, bench = points && !!opts.bench; // points: the game has begun (and the commentator did not switch them off); bench: a KISPADOK card exists too
  const size = BUG[sizeIn] ? sizeIn : 'large', { w, h } = liveStartSize(size), [x, y] = livePlace(w, h, 'gap', size), op = 0.9882, sw = 3, C = LIVE_COLORS;
  const txt = (s, extra) => ({ type: 'text', size: s, tracking: 25, color: '#ffffff', outline: ol(2.5, '#000000', 1), opacity: op, adjust: true, ...extra });
  const cw = startCardW(w, bench), x0 = x + LS.pad + LS.logo + LS.cardGap, rowTop = r => y + LS.pad + LS.head + LS.gap + r * (LS.row + LS.gap);
  const els = [{ ...panelFrame(league, x, y, w, h), sw, r: 14 }];
  for (let i = 0; i < 5; i++) { // the position header: the five columns are always PG · SG · SF · PF · C (owner 2026-12-09)
    const cx = x0 + i * (cw + LS.cardGap);
    els.push({ id: `hdr${i}.box`, type: 'framed', label: `${START_POS[i]} – fejléc doboz`, group: 'Poszt-fejléc', box: [cx + cw / 2, y + LS.pad + LS.head / 2, cw, LS.head], fill: 'rgba(255,255,255,0.14)', stroke: 'rgba(255,255,255,0.28)', sw: 1.5, r: 8, opacity: op },
      txt(26, { id: `hdr${i}`, label: `${START_POS[i]} – fejléc`, group: 'Poszt-fejléc', x: cx + cw / 2, y: y + LS.pad + LS.head / 2 + 0.3715 * 26, align: 'center', defaultText: START_POS[i], maxWidth: cw - 8, minScale: 0.6 }));
  }
  for (const [side, tag, r] of [['home', 'h', 0], ['away', 'a', 1]]) {
    const top = rowTop(r), g0 = side === 'home' ? 'Hazai' : 'Vendég', lx = x + LS.pad + LS.logo / 2;
    els.push({ id: tag === 'h' ? 'logoH' : 'logoA', type: 'image', label: `${g0} logó`, group: g0, box: [lx, top + 46, LS.logo - 36, LS.logo - 36], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
      ...(points ? [txt(20, { id: tag === 'h' ? 'totH' : 'totA', label: `${g0} kezdők összes pontja`, group: g0, x: lx, y: top + LS.row - 12, align: 'center', color: C.value, maxWidth: LS.logo - 6, minScale: 0.4 })] : []),
      txt(26, { id: tag === 'h' ? 'teamH' : 'teamA', label: `${g0} csapatnév`, group: g0, x: lx, y: top + LS.row - 14, align: 'center', maxWidth: LS.logo - 6, minScale: 0.4 }));
    for (let i = 0; i < 5; i++) {
      const cx = x0 + i * (cw + LS.cardGap), g = `${g0} ${i + 1}. játékos`, p = `${tag}${i}`, G = startCardGeom(size, i, 100, bench), ax = cx + G.ax, aw = G.aw; // ax / aw: the area right of the photo, where the number stands
      els.push(
        { id: `${p}.card`, type: 'framed', label: `${g} – kártya`, group: g, box: [cx + cw / 2, top + LS.row / 2, cw, LS.row], fill: 'rgba(0,0,0,0.38)', stroke: 'rgba(255,255,255,0.28)', sw: 1.5, r: 10, opacity: op },
        { id: `${p}.photo`, type: 'image', label: `${g} – fotó`, group: g, box: [cx + 4 + G.pw / 2, top + LS.row - 3 - G.ph / 2, G.pw, G.ph], fit: 'contain', anchor: 'bottom', clipInner: true, opacity: 1, outlineAlphaMin: 90 },
        txt(30, { id: `${p}.name`, label: `${g} – vezetéknév`, group: g, x: cx + cw / 2, y: top + 31, align: 'center', color: C.name, tracking: 30 }),
        txt(64, { id: `${p}.num`, label: `${g} – mezszám`, group: g, x: ax + aw / 2, y: top + 106, align: 'center', color: C.value, maxWidth: aw, minScale: 0.5 }),
      );
      if (points) els.push(txt(68, { id: `${p}.pts`, label: `${g} – pont`, group: g, x: ax + aw / 2, y: top + 114, align: 'center', color: C.value, maxWidth: aw, minScale: 0.5, runs: true }));
    }
    if (bench) { // KISPADOK: the sixth card of the row (the header above says the word; owner 2026-12-09)
      const cx = x0 + 5 * (cw + LS.cardGap), g = `${g0} – kispad`, p = `${tag}B`;
      els.push({ id: `${p}.card`, type: 'framed', label: `${g} – kártya`, group: g, box: [cx + LS.bench / 2, top + LS.row / 2, LS.bench, LS.row], fill: 'rgba(0,0,0,0.38)', stroke: C.value, sw: 1.5, r: 10, opacity: op },
        txt(78, { id: `${p}.pts`, label: `${g} – pont`, group: g, x: cx + LS.bench / 2, y: top + 86, align: 'center', color: '#ffffff', maxWidth: LS.bench - 12, minScale: 0.5, runs: true }));
    }
  }
  if (bench) { const cx = x0 + 5 * (cw + LS.cardGap); // the header of the sixth column
    els.push({ id: 'hdrB.box', type: 'framed', label: 'KISPADOK – fejléc doboz', group: 'Poszt-fejléc', box: [cx + LS.bench / 2, y + LS.pad + LS.head / 2, LS.bench, LS.head], fill: 'rgba(255,255,255,0.14)', stroke: C.value, sw: 1.5, r: 8, opacity: op },
      txt(26, { id: 'hdrB', label: 'KISPADOK – fejléc', group: 'Poszt-fejléc', x: cx + LS.bench / 2, y: y + LS.pad + LS.head / 2 + 0.3715 * 26, align: 'center', color: C.value, defaultText: 'KISPADOK', maxWidth: LS.bench - 8, minScale: 0.6 })); }
  const nx = x0 + (w - LS.pad * 2 - LS.logo - LS.cardGap) / 2;
  els.push(txt(30, { id: 'noteH', label: 'Hazai – nincs kezdő', group: 'Hazai', x: nx, y: rowTop(0) + LS.row / 2 + 11, align: 'center', maxWidth: 600, minScale: 0.5 }),
    txt(30, { id: 'noteA', label: 'Vendég – nincs kezdő', group: 'Vendég', x: nx, y: rowTop(1) + LS.row / 2 + 11, align: 'center', maxWidth: 600, minScale: 0.5 }));
  const t = base(id, league, 'livestart', 'Élő Kezdő 5 (saját)', 'Élő Kezdő 5', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + sw + 1, y + sw + 1, x + w - sw - 1, y + h - sw - 1], r: 11 };
  return t;
}
export const liveStartTextWidth = (size, bench = false) => startCardW(liveStartSize(size).w, bench) - 14; // width of a card's name line: all surnames share ONE size that makes the longest fit it
export const liveStartTemplate = (league, size, opts) => liveStartTpl(`livestart-${league}`, league, size, opts);

// ───────────────────────── Élő Kezdő 5 – pálya (live starting five on the court) ─────────────────────────
// Owner 2026-12-09: the whole picture is the court (same court panel + outline frame as the team-stat graphics, NO dark cards, the court must stay visible); the home team stands on
// the left half, the away team (mirrored) on the right half, every player on his own spot: PG at the top of the key, SG / SF on the wings, PF / C near the basket. Photos as they are
// (cut-outs) or inside a circle (choice), outline option, and every kind of element has its own size (photo, surname, number, club logo + name).
export const COURT_PANEL = { x: 30, y: 30, w: 1860, h: 1020 };
export const COURT_SPOTS = { home: [[700, 540], [560, 270], [560, 810], [240, 330], [240, 750]], away: [[1220, 540], [1360, 270], [1360, 810], [1680, 330], [1680, 750]] }; // [x, y] of the photo centre per slot (PG, SG, SF, PF, C)
export const COURT_LOGO_DEFAULT = { home: { x: 400, y: 540 }, away: { x: 1520, y: 540 } }; // the club logos stand on the free-throw line of their own half (owner 2026-12-09); the owner can move each one freely (X / Y of its middle)
export const courtLogoPos = (logos, side) => { const d = COURT_LOGO_DEFAULT[side], n = v => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null), x = n(logos?.[side]?.x), y = n(logos?.[side]?.y); return { x: Math.min(1920, Math.max(0, x ?? d.x)), y: Math.min(1080, Math.max(0, y ?? d.y)) }; };
export const COURT_FIT_MIN = 50, COURT_FIT_MAX = 100, COURT_FIT_DEFAULT = 80, COURT_ANCHORS = { tl: 'Bal felül', tr: 'Jobb felül', bl: 'Bal alul', br: 'Jobb alul', c: 'Középen' };
/** The whole court graphic can be drawn smaller (default 80 %, top left: the broadcast's score bug at the bottom right stays visible; the owner can still resize the source in OBS). */
export const courtFit = f => { const n = Number(f?.s); return { s: Number.isFinite(n) && f?.s !== '' && f?.s != null ? Math.min(COURT_FIT_MAX, Math.max(COURT_FIT_MIN, Math.round(n))) : COURT_FIT_DEFAULT, a: COURT_ANCHORS[f?.a] ? f.a : 'tl' }; };
export const courtFitPlace = (f, W = 1920, H = 1080) => { const { s, a } = courtFit(f), k = s / 100, w = W * k, h = H * k; return { k, x: a === 'tr' || a === 'br' ? W - w : a === 'c' ? (W - w) / 2 : 0, y: a === 'bl' || a === 'br' ? H - h : a === 'c' ? (H - h) / 2 : 0 }; };
export const COURT_SIZE_KEYS = ['photo', 'name', 'num', 'logo', 'vs'];
export const COURT_SIZE_MIN = 50, COURT_SIZE_MAX = 180;
export const courtScale = v => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? 100 : Math.min(COURT_SIZE_MAX, Math.max(COURT_SIZE_MIN, Math.round(n))); };
export const courtMode = m => (m === 'circle' ? 'circle' : 'photo');
const COURT_NAME_W = 220, COURT_CHAR_EM = 0.42; // the longest surname of BOTH teams decides ONE size for all names (it must fit COURT_NAME_W px at 100 %); then the name size button scales it
/** The common surname size: the largest that fits the longest name into the name width, times the owner's name-size percent. */
export const courtNameSize = (longest, kPct = 100) => Math.max(10, Math.round(Math.min(40, COURT_NAME_W / (Math.max(1, longest) * COURT_CHAR_EM)) * courtScale(kPct) / 100));
function liveCourtTpl(id, league, o = {}) {
  const sc = {}; for (const k of COURT_SIZE_KEYS) sc[k] = courtScale(o.scale?.[k]) / 100;
  const mode = courtMode(o.mode), ns = o.nameSize || courtNameSize(8, o.scale?.name), op = 0.9882, C = LIVE_COLORS;
  const txt = (size, extra) => ({ type: 'text', size, tracking: 25, color: '#ffffff', outline: ol(3, '#000000', 1), opacity: op, adjust: true, ...extra });
  const els = [{ ...panelFrame(league, COURT_PANEL.x, COURT_PANEL.y, COURT_PANEL.w, COURT_PANEL.h), sw: 6, r: 28 }];
  const pw = 150 * sc.photo, ph = 190 * sc.photo, numSize = Math.round(60 * sc.num);
  for (const [side, tag, g0] of [['home', 'h', 'Hazai'], ['away', 'a', 'Vendég']]) {
    COURT_SPOTS[side].forEach(([sx, sy], i) => {
      const g = `${g0} ${START_POS[i]}`, p = `${tag}${i}`, cy = sy - 30, bottom = cy + (mode === 'circle' ? pw : ph) / 2, nb = bottom + 8 + 0.743 * ns, mb = nb + 8 + 0.743 * numSize;
      els.push(mode === 'circle'
        ? { id: `${p}.photo`, type: 'framed', label: `${g} – fotó (kör)`, group: g, box: [sx, cy, pw, pw], fill: 'rgba(0,0,0,0.35)', fit: 'cover', sw: 0, r: pw / 2, opacity: 1 }
        : { id: `${p}.photo`, type: 'image', label: `${g} – fotó`, group: g, box: [sx, cy, pw, ph], fit: 'contain', anchor: 'bottom', clipInner: true, opacity: 1, outlineAlphaMin: 90 },
      txt(ns, { id: `${p}.name`, label: `${g} – vezetéknév`, group: g, x: sx, y: nb, align: 'center', color: C.name, tracking: 30 }),
      txt(numSize, { id: `${p}.num`, label: `${g} – mezszám`, group: g, x: sx, y: mb, align: 'center', color: C.value, maxWidth: 200, minScale: 0.5 }));
    });
  }
  // the middle: the Intro's "VS" in the centre circle; the club logos (with the team names) stand on the free-throw lines by default and can be moved freely
  const lsz = 150 * sc.logo;
  for (const [tg, g0, sd] of [['H', 'Hazai', 'home'], ['A', 'Vendég', 'away']]) { const { x: lx, y: ly } = courtLogoPos(o.logos, sd); els.push({ id: `logo${tg}`, type: 'image', label: `${g0} logó`, group: g0, box: [lx, ly, lsz, lsz], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 2 },
    txt(Math.round(40 * sc.logo), { id: `team${tg}`, label: `${g0} csapatnév`, group: g0, x: lx, y: ly + lsz / 2 + 12 + 0.743 * 40 * sc.logo, align: 'center', maxWidth: 300, minScale: 0.4 })); }
  els.push({ id: 'vs', type: 'image', label: 'VS (mint az Intron)', group: 'Középen', box: [960, 540, 120 * 1.3 * sc.vs, 206 * 1.3 * sc.vs], fit: 'contain', opacity: 1, fixedSrc: true });
  els.push(txt(36, { id: 'noteH', label: 'Hazai – nincs kezdő', group: 'Hazai', x: 480, y: 540, align: 'center', maxWidth: 600, minScale: 0.5 }), txt(36, { id: 'noteA', label: 'Vendég – nincs kezdő', group: 'Vendég', x: 1440, y: 540, align: 'center', maxWidth: 600, minScale: 0.5 }));
  const { x, y, w, h } = COURT_PANEL, t = base(id, league, 'livecourt', 'Élő Kezdő 5 – pálya (saját)', 'Élő Kezdő 5 – pálya', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 7, y + 7, x + w - 7, y + h - 7], r: 21 };
  return t;
}
export const liveCourtTemplate = (league, opts) => liveCourtTpl(`livecourt-${league}`, league, opts);

// ───────────────────────── Élő eredményjelző (live scoreboard) ─────────────────────────
// The small score bug of the Hunbasket broadcast (owner's screenshot 2026-12-09), drawn by us for the games whose broadcast has none (KSC Szekszárd, BKG, ETO Basket):
// NB1A | two team blocks (name + white score box, five foul segments above) | Hunbasket mark; the lower row: timeouts left | period | timeouts left. NO clock (owner).
// It stands exactly where the broadcaster's small bug stands (x 1425–1874, y 958–1034, BUG.small); the OBS source can be moved / resized.
export const SB = { x: 1425, y: 958, w: 450, h: 76, blocks: [53, 222], nameW: 84, scoreW: 69, strips: [[53, 95], [152, 123], [279, 96]] };
export const SB_COLORS = { bar: '#070707', edge: '#464646', name: '#2b2b2b', score: '#f2f2f2', strip: '#262626', seg: '#4b4b4b', segOn: '#f2c200', segBonus: '#e0282e', to: '#ffffff', toUsed: '#4b4b4b' };
function liveScoreTpl(id, league, o = {}) {
  const mode = o.mode === 'name' || o.mode === 'logo' ? o.mode : 'both', { x, y, w, h } = SB, C = SB_COLORS, op = 1;
  const txt = (size, extra) => ({ type: 'text', size, tracking: 25, color: '#ffffff', opacity: op, adjust: true, ...extra });
  const box = (idv, label, bx, by, bw, bh, fill, extra) => ({ id: idv, type: 'framed', label, group: 'Eredményjelző', box: [x + bx + bw / 2, y + by + bh / 2, bw, bh], fill, sw: 0, r: 3, opacity: op, ...extra });
  const els = [
    box('bar', 'Háttér', 0, 0, w, h, C.bar, { sw: 1.2, stroke: C.edge, r: 9 }),
    txt(22, { id: 'league', label: 'Bajnokság felirat', group: 'Eredményjelző', x: x + 27, y: y + 38 + 0.3715 * 22, align: 'center', color: '#d6d6d6', defaultText: 'NB1A', fixed: true }),
    { id: 'mark', type: 'image', label: 'Hunbasket jel', group: 'Eredményjelző', box: [x + 412, y + 38, 46, 46], fit: 'contain', opacity: op, fixedSrc: true },
  ];
  [['H', 'Hazai', 0], ['A', 'Vendég', 1]].forEach(([tg, g0, k]) => {
    const bx = SB.blocks[k], cy = 7.5 + 17, nx = bx + SB.nameW / 2, sx = bx + SB.nameW + SB.scoreW / 2;
    els.push(box(`nb${tg}`, `${g0} – névdoboz`, bx, 7.5, SB.nameW, 34, C.name), box(`sb${tg}`, `${g0} – eredménydoboz`, bx + SB.nameW, 7.5, SB.scoreW, 34, C.score));
    if (mode !== 'logo') els.push(txt(mode === 'both' ? 34 : 38, { id: `name${tg}`, label: `${g0} – rövid név`, group: g0, x: x + (mode === 'both' ? bx + 31 + (SB.nameW - 31) / 2 : nx), y: y + cy + 0.3715 * (mode === 'both' ? 34 : 38), align: 'center', maxWidth: mode === 'both' ? 50 : 78, minScale: 0.5 }));
    if (mode !== 'name') els.push({ id: `logo${tg}`, type: 'image', label: `${g0} – logó`, group: g0, box: mode === 'both' ? [x + bx + 17, y + cy, 28, 28] : [x + nx, y + cy, 32, 32], fit: 'contain', opacity: op, logoOutline: true, maxOutline: 1 });
    els.push(txt(40, { id: `score${tg}`, label: `${g0} – eredmény`, group: g0, x: x + sx, y: y + cy + 0.3715 * 40, align: 'center', color: '#0b0b0b', maxWidth: SB.scoreW - 8, minScale: 0.6 }));
    for (let i = 0; i < 5; i++) els.push(box(`f${tg}${i}`, `${g0} – csapatfault ${i + 1}`, bx + 3 + i * 30, 3, 27, 3.5, C.seg, { r: 1 }));
    const st = SB.strips[k === 0 ? 0 : 2]; els.push(box(`ts${tg}`, `${g0} – időkérés sáv`, st[0], 45, st[1], 26, C.strip), txt(18, { id: `tl${tg}`, label: `${g0} – TO felirat`, group: g0, x: x + st[0] + 8, y: y + 58 + 0.3715 * 18, align: 'left', color: '#bdbdbd', defaultText: 'TO', fixed: true }));
    for (let i = 0; i < 3; i++) els.push(box(`to${tg}${i}`, `${g0} – időkérés ${i + 1}`, st[0] + 38 + i * 17 - 5.5, 58 - 5.5, 11, 11, C.to, { r: 5.5 }));
  });
  const pr = SB.strips[1];
  els.push(box('ps', 'Negyed sáv', pr[0], 45, pr[1], 26, C.strip), txt(26, { id: 'period', label: 'Negyed', group: 'Eredményjelző', x: x + pr[0] + pr[1] / 2, y: y + 58 + 0.3715 * 26, align: 'center', maxWidth: pr[1] - 10, minScale: 0.6 }));
  els.push(txt(21, { id: 'credit', label: 'Hozzájárulás felirat (a sáv alatt)', group: 'Eredményjelző', x: x + w - 12, y: y + h + 5 + 0.743 * 21, align: 'right', defaultText: 'AZ MTVA ENGEDÉLYÉVEL', fixed: true, outline: ol(3, '#000000', 1), maxWidth: w - 24, minScale: 0.6 })); // under the bar, right-aligned like the broadcast's own credit line (owner 2026-12-09)
  const t = base(id, league, 'livescore', 'Eredményjelző (saját)', 'Élő eredményjelző', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  return t;
}
export const liveScoreTemplate = (league, opts) => liveScoreTpl(`livescore-${league}`, league, opts);

// ───────────────────────── Élő statisztika (live box score, "STATISZTIKA") ─────────────────────────
// Owner 2026-12-11: our own version of the broadcast's full box score (both teams on one screen), from the netcasting data, in the court-frame style of the package.
// Columns as in the broadcast's table (+ FG, owner): # · Játékos · PT · FG · 2P · 3P · 1P · VL (def. reb) · TL (off. reb) · ÖL (reb) · SZ (steals) · EL (turnovers) · AS · F · KF (fouls drawn) · BL (blocks) · PE (time) · VAL · +/-.
// White = on the floor now, blue = everybody else (owner). One text element per cell (about 19 × (rows + total) per team), so the template depends on the number of rows.
export const LB = { x: 40, y: 20, pad: 22, title: 108, teamHead: 34, colHead: 30, tot: 32, gap: 12, H: 1040, maxFs: 30 }; // H: the panel is ALWAYS this tall (owner 2026-12-12: about 1040 px whatever the number of players); the rows share what is left
export const LB_COLS = [
  { k: 'k5', label: 'K5', w: 34 }, { k: 'num', label: '#', w: 44 }, { k: 'name', label: 'Játékos', w: 200, left: true }, { k: 'pt', label: 'PT', w: 52 }, { k: 'fg', label: 'FG', w: 80 }, { k: 'p2', label: '2P', w: 70 }, { k: 'p3', label: '3P', w: 70 }, { k: 'p1', label: '1P', w: 70 },
  { k: 'dreb', label: 'VL', w: 44 }, { k: 'oreb', label: 'TL', w: 44 }, { k: 'reb', label: 'ÖL', w: 44 }, { k: 'stl', label: 'SZ', w: 44 }, { k: 'tov', label: 'EL', w: 44 }, { k: 'ast', label: 'AS', w: 44 },
  { k: 'pf', label: 'F', w: 40 }, { k: 'fouled', label: 'KF', w: 44 }, { k: 'blk', label: 'BL', w: 44 }, { k: 'min', label: 'PE', w: 80 }, { k: 'val', label: 'VAL', w: 52 }, { k: 'pm', label: '+/-', w: 58 },
];
export const LB_COLORS = { on: '#ffffff', off: '#37b3fd', head: '#37b3fd' };
export const LB_MAX_ROWS = 14;
/** Size of the box score: ALWAYS the same height (`LB.H`); the player rows share what the headers and totals leave, so a game with fewer players gets taller rows and bigger text (text size = 78 % of the row, at most 30), one with more players smaller ones. */
export function liveBoxSize(nHome, nAway) {
  const n = Math.max(2, Math.min(LB_MAX_ROWS, nHome) + Math.min(LB_MAX_ROWS, nAway)), fixed = LB.pad * 2 + LB.title + 2 * (LB.teamHead + LB.colHead + LB.tot) + LB.gap;
  const row = Math.floor(((LB.H - fixed) / n) * 10) / 10, w = LB.pad * 2 + LB_COLS.reduce((a, c) => a + c.w, 0);
  return { w, h: LB.H, row, fs: Math.round(Math.min(LB.maxFs, row * 0.78) * 10) / 10 };
}
/** Width of a text in League Gothic Regular (advance widths of the font file, per 1000 em; tracking in 1/1000 em after every glyph but the last): the line score places the total RIGHT behind the longest team name. */
const LG_ADV = {"A":374,"B":364,"C":346,"D":372,"E":307,"F":301,"G":360,"H":380,"I":188,"J":207,"K":375,"L":295,"M":484,"N":395,"O":354,"P":352,"Q":356,"R":361,"S":343,"T":316,"U":366,"V":350,"W":506,"X":360,"Y":342,"Z":306,"Á":374,"É":307,"Í":196,"Ó":354,"Ö":354,"Ő":354,"Ú":366,"Ü":366,"Ű":366,"Ä":374,"Ë":307,"Ï":182,"Ñ":395,"Ç":346,"À":374,"È":307,"Ì":196,"Ò":354,"Ù":366,"Â":374,"Ê":307,"Î":181,"Ô":354,"Û":366,"Š":343,"Č":346,"Ž":306,"Ř":361,"0":354,"1":232,"2":357,"3":335,"4":334,"5":344,"6":342,"7":288,"8":340,"9":342," ":154,"-":217,".":157,"'":151,"&":417,"/":352,",":151,"(":274,")":274,"+":518};
export function lgTextWidth(text, size, tracking = 15) {
  const t = String(text || ''); let w = 0; for (const ch of t) w += LG_ADV[ch] ?? 420;
  return (w + tracking * Math.max(0, t.length - 1)) * size / 1000;
}
/**
 * The line score at the top of the Statisztika (owner 2026-12-18): per team row a club crest + the team name (36 px) with the total RIGHT behind the longest name (gold) and the points of the
 * periods after it; the crests keep a clear gap (they never touch). Rows are MIDDLE lines measured from the panel's top edge (`LB.y`); the period header row clears the red outline (round 4).
 * The block is centred on the panel; the Hunbasket mark (left) and the Tippmix logo (right) are 40 px high and `LNS.edge` (75) px away from the ENDS OF THE SCORE BLOCK (round 4: not from the panel's edges), on the middle line of the two team rows.
 */
export const LNS = { colW: 62, totW: 70, totGap: 14, maxP: 6, rows: [25, 58, 108], sizes: [21, 36, 36], totSize: 36, logo: 40, nameGap: 12, edge: 75, logoH: 40, tipW: 198, hunW: 175, margin: 30 }; // hunW: the LONG Hunbasket logo (mark + wordmark, 640 × 146) at 40 px high (owner 2026-12-18)
export const LNS_GOLD = '#ffc929'; // the overall score (like the gold numbers of the other graphics)
export const LB_PM = { plus: '#1fbf1b', minus: '#ec4036' }; // the +/- column: pluses green, minuses red (the project's win / loss colours)
/** The two logos of the title around a centred block `span` px wide (the line score, or the STATISZTIKA word): 75 px from its ends, 40 px high, on the middle line of the team rows. */
export function liveBoxLogos(w, span) {
  const cx = LB.x + w / 2, cy = LB.y + (LNS.rows[1] + LNS.rows[2]) / 2;
  return { cy, mark: [cx - span / 2 - LNS.edge - LNS.hunW / 2, cy, LNS.hunW, LNS.logoH], tip: [cx + span / 2 + LNS.edge + LNS.tipW / 2, cy, LNS.tipW, LNS.logoH] };
}
/** x positions of the line score for `n` periods and a name column `nameCol` px wide, centred on the panel. */
export function liveBoxLineLayout(n, nameCol = 220, w = liveBoxSize(0, 0).w) {
  const W = LNS.logo + LNS.nameGap + nameCol + LNS.totGap + LNS.totW + n * LNS.colW, x0 = LB.x + w / 2 - W / 2, nameX = x0 + LNS.logo + LNS.nameGap, tot = nameX + nameCol + LNS.totGap + LNS.totW / 2;
  return { x0, logo: x0 + LNS.logo / 2, name: nameX, nameCol, tot, cols: Array.from({ length: n }, (_, i) => tot + LNS.totW / 2 + LNS.colW * (i + 0.5)), W };
}
/** The name column for these names: the longest one as drawn at its size, at most what leaves room for the two logos (and the margin to the outline) for `n` periods. */
export function liveBoxNameCol(names, n, w = liveBoxSize(0, 0).w) {
  const room = w - 2 * (LNS.margin + LNS.edge + Math.max(LNS.tipW, LNS.hunW)) - (LNS.logo + LNS.nameGap + LNS.totGap + LNS.totW + n * LNS.colW), want = Math.max(...names.map(t => lgTextWidth(t, LNS.sizes[1])), 40);
  return Math.floor(Math.max(40, Math.min(want, room))) + 2;
}
function lineScoreEls(top, txt, C, SH) {
  const L = liveBoxLineLayout(4), els = [], rowY = (r, size) => top + LNS.rows[r] + 0.3715 * size, base = { group: 'Fejléc', defaultText: '', fixed: true };
  const row = (r, key, label, color) => {
    if (r) els.push({ id: `ls${key}.logo`, type: 'image', label: `${label} – logó`, group: 'Fejléc', box: [L.logo, top + LNS.rows[r], LNS.logo, LNS.logo], fit: 'contain', opacity: 0.9882, logoOutline: true, maxOutline: 2 });
    els.push(txt(LNS.sizes[r], { id: `ls${key}.name`, label: `${label} – csapat`, ...base, x: L.name, y: rowY(r, LNS.sizes[r]), align: 'left', maxWidth: L.nameCol, minScale: 0.5, ...(color ? { color } : {}) }));
    for (let i = 0; i < LNS.maxP; i++) els.push(txt(LNS.sizes[r], { id: `ls${key}${i}`, label: `${label} – ${i + 1}. periódus`, ...base, x: L.cols[i] ?? L.cols[3] + (i - 3) * LNS.colW, y: rowY(r, LNS.sizes[r]), ...(color ? { color } : {}) }));
    els.push(txt(r ? LNS.totSize : LNS.sizes[r], { id: `ls${key}T`, label: `${label} – összesen`, ...base, x: L.tot, y: rowY(r, r ? LNS.totSize : LNS.sizes[r]), outline: ol(r ? 3 : 2.5, SH, 1), color: r ? LNS_GOLD : color || C.on }));
  };
  row(0, 'p', 'Fejléc', C.head); row(1, 'h', 'Hazai', null); row(2, 'a', 'Vendég', null);
  return els;
}
function liveBoxTpl(id, league, nHome = 12, nAway = 12, opts = {}) {
  nHome = Math.min(LB_MAX_ROWS, Math.max(0, nHome)); nAway = Math.min(LB_MAX_ROWS, Math.max(0, nAway));
  const { w, h, row, fs } = liveBoxSize(nHome, nAway), { x, y } = LB, op = 0.9882, C = LB_COLORS, SH = opts?.shadow || '#000000';
  const txt = (size, extra) => ({ type: 'text', size, tracking: 15, color: C.on, opacity: op, adjust: true, outline: ol(2.5, SH, 1), align: 'center', ...extra });
  const els = [panelFrame(league, x, y, w, h),
    { id: 'mark', type: 'image', label: 'Hunbasket jel', group: 'Fejléc', box: liveBoxLogos(w, lgTextWidth('STATISZTIKA', 86)).mark, fit: 'contain', opacity: op, fixedSrc: true },
    txt(86, { id: 'title', label: 'Cím', group: 'Fejléc', x: x + w / 2, y: y + (LNS.rows[1] + LNS.rows[2]) / 2 + 0.3715 * 86, defaultText: 'STATISZTIKA', fixed: true, outline: ol(3.5, SH, 1) }),
    { id: 'pbp', type: 'image', label: 'Tippmix logó', group: 'Fejléc', box: liveBoxLogos(w, lgTextWidth('STATISZTIKA', 86)).tip, fit: 'contain', opacity: op, fixedSrc: true },
    // the quarter-by-quarter scores in the place of the STATISZTIKA line, as a conventional line score (owner 2026-12-12): a header row 1 2 3 4 (H = overtime), then one row per team: name, the total, the points of each period; the binder fills it and sets the x positions for the real number of periods
    ...lineScoreEls(y, txt, C, SH)];
  const colX = []; { let cx = x + LB.pad; for (const c of LB_COLS) { colX.push(cx); cx += c.w; } }
  let cy = y + LB.pad + LB.title;
  for (const [side, tag, n, g0] of [['home', 'h', nHome, 'Hazai'], ['away', 'a', nAway, 'Vendég']]) {
    const bw = w - LB.pad * 2;
    // the team above its table (owner 2026-12-18): the NAME ONLY at 27 px (the look the line score's names had before; the crest + big name moved into the line score), a thin line under it (round 4b: it sits 4 px under the name, clear of the column header row below it, so it is not read as part of the stat lines)
    const midT = cy + (LB.teamHead - 6) / 2;
    els.push({ id: `${tag}.bar`, type: 'framed', label: `${g0} – vonal a csapat alatt`, group: g0, box: [x + LB.pad + bw / 2, cy + LB.teamHead - 6, bw, 3], fill: '#888888', sw: 0, r: 1.5, opacity: op },
      txt(27, { id: `${tag}.team`, label: `${g0} – csapatnév`, group: g0, x: x + LB.pad + 8, y: midT + 0.3715 * 27, align: 'left', maxWidth: bw - 40, minScale: 0.5 }));
    cy += LB.teamHead;
    LB_COLS.forEach((c, i) => els.push(txt(fs, { id: `${tag}.hd.${c.k}`, label: `${g0} – ${c.label}`, group: `${g0} – fejléc`, x: c.left ? colX[i] + 4 : colX[i] + c.w / 2, y: cy + LB.colHead / 2 + 0.3715 * fs, align: c.left ? 'left' : 'center', color: opts?.head || C.head, defaultText: c.label, fixed: true, outline: ol(2, SH, 1) })));
    cy += LB.colHead;
    for (let r = 0; r <= n; r++) { // r = n: the totals row
      const tot = r === n, k0 = tot ? `${tag}T` : `${tag}${r}`, midY = cy + (tot ? LB.tot : row) / 2, gr = tot ? `${g0} – összesen` : `${g0} ${r + 1}. játékos`;
      if (!tot) { const d = Math.round(fs * 0.42 * 10) / 10; els.push({ id: `${k0}.dot`, type: 'framed', label: `${gr} – kezdő pont`, group: gr, box: [colX[0] + LB_COLS[0].w / 2, midY, d, d], fill: C.on, sw: 0, r: d / 2, opacity: op }); } // the dot of a starter (owner 2026-12-18) in its own K5 column BEFORE the jersey number
      LB_COLS.forEach((c, i) => c.k === 'k5' ? null : els.push(txt(fs, { id: `${k0}.${c.k}`, label: `${gr} – ${c.label}`, group: gr, x: c.left ? colX[i] + 4 : colX[i] + c.w / 2, y: midY + 0.3715 * fs, align: c.left ? 'left' : 'center', maxWidth: c.w - 6, minScale: 0.5, ...(tot && c.k === 'name' ? { defaultText: 'Összesen', fixed: true } : {}) })));
      cy += tot ? LB.tot : row;
    }
    cy += side === 'home' ? LB.gap : 0;
  }
  const t = base(id, league, 'livebox', 'Élő statisztika (saját)', 'Élő statisztika', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.panel = { box: [x, y, x + w, y + h], alpha: 0.965 };
  t.inner = { box: [x + 7, y + 7, x + w - 7, y + h - 7], r: 21 };
  return t;
}
export const liveBoxTemplate = (league, nHome, nAway, opts) => liveBoxTpl(`livebox-${league}`, league, nHome, nAway, opts); // opts.shadow: the colour of the text outline ("shadow"), the owner's choice, default black

// ───────────────────────── Vezetőedző nyilatkozata (coach interview) ─────────────────────────
// Geometry and type of the owner's prototype "Hegedűs ITW BEAC előtt - 0924.psd" (women); the men's graphic has the same layout with the men's outline colour.
// Left: the coach's cut-out photo (always an upload); right: the quote (small caps like the PSD or plain capitals, shrinks to fit), name, subtitle; club logo
// bottom right; Hunbasket · Tippmix · Play by Play strip under the panel (templates/coach/strip.png, taken from the PSD).
export const COACH_PANEL = { x0: 45, y0: 14, x1: 1455, y1: 944 };
export const COACH_LOOKS = { smallcaps: 'Kiskapitális (mint a PSD-ben)', caps: 'Nagybetű (egyforma méret)' };
export const coachLook = l => (COACH_LOOKS[l] ? l : 'smallcaps');
function coachTpl(id, league) {
  const op = 0.9882, { x0, y0, x1, y1 } = COACH_PANEL, w = x1 - x0, h = y1 - y0, sw = 8;
  const txt = (extra) => ({ type: 'text', align: 'left', color: '#ffffff', opacity: op, adjust: true, ...extra });
  const els = [
    { id: 'panel', type: 'framed', label: 'Panel (háttér + szegély)', group: 'Panel', box: [(x0 + x1) / 2, (y0 + y1) / 2, w, h], texture: 'assets/court/court.png', stroke: BORDER[league], sw, r: 25, useBase: true, opacity: op, fixedFrame: true, lockAspect: false },
    { id: 'photo', type: 'image', label: 'Edző fotója (feltöltött, áttetsző PNG)', group: 'Fotó', box: [328, 488.5, 570, 895], fit: 'contain', anchor: 'bottom', clipInner: true, fixedSrc: true, opacity: op },
    txt({ id: 'quote', label: 'Nyilatkozat', group: 'Szöveg', x: 475.5, y: 60.4, size: 45.83, tracking: 10, lineHeight: 58.3, maxWidth: 963, maxHeight: 735, minScale: 0.45, paragraph: true, outline: ol(4, '#000000', 1) }),
    txt({ id: 'name', label: 'Név', group: 'Szöveg', x: 475.5, y: 873.25, size: 108.33, tracking: -20, color: '#010101', outline: ol(4, '#ffffff'), caps: true, maxWidth: 780, minScale: 0.5 }),
    txt({ id: 'subtitle', label: 'Alcím', group: 'Szöveg', x: 476.5, y: 927, size: 45.83, tracking: -20, outline: ol(3, '#000000'), caps: true, maxWidth: 790, minScale: 0.6 }),
    { id: 'logo', type: 'image', label: 'Klublogó', group: 'Fejléc', box: [1348.5, 838, 124, 124], fit: 'contain', opacity: op, logoOutline: true },
    { id: 'strip', type: 'image', label: 'Logósor (Hunbasket · Tippmix · Play by Play)', group: 'Panel', box: [750.5, 1024, 467, 80], fit: 'contain', fixedSrc: true, fixedFrame: true },
  ];
  const t = base(id, league, 'coach', 'Hegedűs ITW BEAC előtt - 0924.psd', 'Vezetőedző nyilatkozata', { elements: els, background: null, reference: null, thumb: `templates/${id}/thumb.jpg` });
  t.elements.find(e => e.id === 'quote').hscale = 0.8336; // the PSD stretches the quote vertically (x 1.786, y 2.142): size = the taller scale, width squeezed
  t.panel = { box: [x0, y0, x1, y1], alpha: op };
  t.inner = { box: [x0 + sw, y0 + sw, x1 - sw, y1 - sw], r: 17 };
  return t;
}

// ───────────────────────── Extra (MKOSZ) – freely sized frames ─────────────────────────
// "Background for extra graphics + QR code outliner.psd": a tall photo frame and a square QR frame (brown fill, gold border, radius 18).
// Both are drawn as shapes (not as a picture), so they can be moved and resized freely; the uploaded photo / QR code sits inside.
function extraTpl(id, league) {
  const look = { fill: '#2d0909', stroke: '#b58d41', sw: 6, r: 18 };
  return base(id, league, 'extra', 'Background for extra graphics + QR code outliner.psd', 'Extra (MKOSZ)', {
    elements: [
      { id: 'frameA', type: 'framed', label: 'Fotókeret', group: 'Fotókeret', box: [317, 540, 580, 1026], fit: 'cover', pad: 0, ...look },
      { id: 'frameB', type: 'framed', label: 'QR-keret', group: 'QR-keret', box: [849, 540, 316, 320], fit: 'contain', pad: 14, ...look },
    ],
    background: null, reference: null, thumb: 'templates/extra/thumb.jpg',
  });
}

// ───────────────────────── Template registry ─────────────────────────
function pcEntry(id, league, psd, g) {
  PC_BUILDERS[id] = rows => comparison(id, league, psd, g, 'playercompare', rows);
  return PC_BUILDERS[id](null);
}

const TEMPLATE_LIST = [
  comparison('comparison-men', 'men', 'Falco - Alba statösszevetés 1111 előtt.psd', {
    subX: 602.2, hv: 342, av: 852.8, hr: 112, ar: 1086, rankY: 256.5, rankTracking: 25, hl: [348, 590], al: [853.5, 589],
    sample: comparisonSample('FULLFIELD.INFO',
      ['95.1', '59.1%', '38.1%', '78.2%', '42.1', '21.4', '9.0', '10.7', '122.4'],
      ['89.6', '57.1%', '32.7%', '76.0%', '41.0', '19.9', '6.6', '11.0', '107.1'],
      [2, 2, 3, 4, 2, 2, 3, 2, 2], [5, 4, 5, 6, 3, 3, 10, 3, 3],
      [1, 1, 1, 1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0], 'men/falcokc', 'men/albafehervar'),
  }),
  comparison('comparison-women', 'women', 'DVTK - CSATA statösszevetés 1122 előtt.psd', {
    subX: 648.2, hv: 388, av: 914.8, hr: 156, ar: 1122, rankY: 251.5, rankTracking: -20, hl: [391, 589], al: [917, 586],
    sample: comparisonSample('FULLFIELD.INFO',
      ['77.5', '50.2%', '33.6%', '65.8%', '46.3', '22.0', '10.8', '15.3', '102.8'],
      ['74.7', '46.0%', '30.8%', '71.3%', '39.1', '17.2', '10.4', '14.9', '86.1'],
      [3, 3, 2, 9, 1, 1, 6, 3, 2], [4, 7, 5, 4, 6, 6, 8, 2, 4],
      [1, 1, 1, 0, 1, 1, 1, 0, 1], [0, 0, 0, 1, 0, 0, 0, 1, 0], 'women/dvtkhuntherm', 'women/csatattk'),
  }),
  teamstats('teamstats-men', 'men', 'Falco csapatstat 9. ford után 1114.psd', {
    rows: 13, rowY: 228, pitch: 55.95, rowSize: 55.95, headerY: 175, headerSize: 39.96,
    numX: 216.5, playerX: 267, playerMax: 470, hdrNameX: 420,
    logoBox: [263.5, 78.5, 95, 95], nameX: 350, nameY: 113.8, nameMax: 1290, panelCenter: 925.5, logoGap: 39,
  }),
  teamstats('teamstats-women', 'women', 'DVTK csapatstat 7. ford után 1122.psd', {
    rows: 12, rowY: 247, pitch: 58.333, rowSize: 58.333, headerY: 191, headerSize: 41.667,
    numX: 232, playerX: 285, playerMax: 490, hdrNameX: 445,
    logoBox: [657, 82, 92, 100], nameX: 754, nameY: 118.5, nameMax: 1300, panelCenter: 959.5, logoGap: 51,
  }),
  rowList('results-men', 'men', 'results', 'Falco  LAST Games Graph 1111.psd', 'Eredmények', {
    rows: 6, rowY: 325, dateX: 118, dateMax: 260, matchX: 500, matchMax: 740, scoreX: 1421,
    compX: 424, compW: 76, compH: 69, titleX: 774, titleMax: 910,
    crestL: [223, 132, 160, 150], crestR: [1329, 132, 160, 150],
  }),
  rowList('results-women', 'women', 'results', 'DVTK Last Games - 1025.psd', 'Eredmények', {
    rows: 6, rowY: 323, dateX: 85, dateMax: 260, matchX: 424, matchMax: 740, scoreX: 1346,
    compX: 377.5, compW: 70, compH: 75, titleX: 716, titleMax: 780,
    crestL: [237, 132, 160, 150], crestR: [1196, 132, 160, 150],
  }),
  rowList('schedule-men', 'men', 'schedule', 'Falco  Next Games Graph 1111.psd', 'Következő mérkőzések (menetrend)', {
    rows: 6, rowY: 323, dateX: 130, dateMax: 420, matchX: 724, matchMax: 715,
    compX: 619, compW: 76, compH: 69, titleX: 774, titleMax: 910,
    crestL: [223, 132, 160, 150], crestR: [1329, 132, 160, 150],
  }),
  // 6-row panel of the "Női Next Games Graph" PSD, laid out like the men's schedule (the schedule always shows >= 5 games)
  rowList('schedule-women', 'women', 'schedule', 'Női Next Games Graph.psd', 'Következő mérkőzések (menetrend)', {
    rows: 6, rowY: 323, dateX: 130, dateMax: 420, matchX: 724, matchMax: 715,
    compX: 619, compW: 76, compH: 69, titleX: 774, titleMax: 910,
    crestL: [232.5, 129, 160, 150], crestR: [1316.5, 129, 160, 150],
  }),
  rowList('resultrows-men', 'men', 'resultrows', 'Férfi Next Games Graph.psd', 'Eredmények (színes sorok)', {
    rows: 6, rowY: 323, dateX: 160, dateMax: 280, matchX: 457, matchMax: 740, scoreX: 1380, titleX: 774, titleMax: 880,
    crestL: [232.5, 129, 160, 150], crestR: [1316.5, 129, 160, 150],
  }),
  rowList('resultrows-women', 'women', 'resultrows', 'Női Next Games Graph.psd', 'Eredmények (színes sorok)', {
    rows: 6, rowY: 323, dateX: 160, dateMax: 280, matchX: 457, matchMax: 740, scoreX: 1380, titleX: 774, titleMax: 880,
    crestL: [232.5, 129, 160, 150], crestR: [1316.5, 129, 160, 150],
  }),
  intro('intro-men', 'men', 'Férfi Intro Graph 26-27.psd', {
    roundX: 960.7, roundY: 184.5, roundFont: 'italic', venueSize: 50, awayX: 1294,
    sample: {
      round: { text: 'Alapszakasz - 1. forduló - 2026.09.25. - 19.00' }, venue: { text: 'Novomatic Aréna' },
      'home.name': { text: 'SOPRON KC' }, 'away.name': { text: 'DEAC' },
      'home.logo': { src: 'women/sercounigyor' }, 'away.logo': { src: 'women/eltebeacujbuda' },
    },
  }),
  intro('intro-women', 'women', 'Női Intro Graph 26-27.psd', {
    roundX: 961.7, roundY: 182.5, roundFont: 'regular', venueSize: 45.833, awayX: 1296,
    sample: {
      round: { text: 'Alapszakasz - 1. forduló - 2026.09.24. - 18.00' }, venue: { text: 'Olimpiai Sport Park' },
      'home.name': { text: 'ETO BASKET' }, 'away.name': { text: 'ELTE BEAC\nÚJBUDA' },
      'home.logo': { src: 'women/sercounigyor' }, 'away.logo': { src: 'women/eltebeacujbuda' },
    },
  }),
  pcEntry('playercompare-men', 'men', 'Falco - Alba statösszevetés 1111 előtt.psd', {
    subX: 602.2, titleX: 605.5, cx: 605, hv: 342, av: 852.8, hr: 112, ar: 1086, rankY: 256.5, rankTracking: 25, hl: [348, 590], al: [853.5, 589],
  }),
  pcEntry('playercompare-women', 'women', 'DVTK - CSATA statösszevetés 1122 előtt.psd', {
    subX: 648.2, titleX: 651.5, cx: 651, hv: 388, av: 914.8, hr: 156, ar: 1122, rankY: 251.5, rankTracking: -20, hl: [391, 589], al: [917, 586],
  }),
  playerspecial('playerspecial-men', 'men', 'Uros STAT.psd'),
  playerspecial('playerspecial-women', 'women', 'Kányási - 324 vs idei 7 meccs.psd'),
  rosterEntry('roster-men', 'men', 'roster', 'FALCO keret 26-27.psd', 'Keret (tábla)', 'roster-men'),
  rosterEntry('roster-women', 'women', 'roster', 'DVTK keret 26-27.psd', 'Keret (tábla)', 'roster-women'),
  rosterEntry('rostergrid-men', 'men', 'rostergrid', 'FALCO keret 26-27.psd', 'Keret (fotókkal)', 'roster-men'),
  rosterEntry('rostergrid-women', 'women', 'rostergrid', 'DVTK keret 26-27.psd', 'Keret (fotókkal)', 'roster-women'),
  formTpl('form-men', 'men', 1),
  formTpl('form-women', 'women', 1),
  formTpl('formpair-men', 'men', 2),
  formTpl('formpair-women', 'women', 2),
  nextFiveTpl('nextfive-men', 'men'),
  nextFiveTpl('nextfive-women', 'women'),
  h2hTpl('h2h-men', 'men'),
  h2hTpl('h2h-women', 'women'),
  tiebreakTpl('tiebreak-men', 'men'),
  tiebreakTpl('tiebreak-women', 'women'),
  cupDrawTpl('cupdraw-men', 'men'),
  cupDrawTpl('cupdraw-women', 'women'),
  cupWinnersTpl('cupwin-men', 'men'),
  cupWinnersTpl('cupwin-women', 'women'),
  cupQualTpl('cupqual-men', 'men'),
  cupBracketTpl('cupbracket-men', 'men'),
  cupBracketTpl('cupbracket-women', 'women'),
  cupQualTpl('cupqual-women', 'women'),
  coachTpl('coach-men', 'men'),
  coachTpl('coach-women', 'women'),
  liveEntry('livestat-men', 'men'),
  liveEntry('livestat-women', 'women'),
  liveTeamEntry('liveteam-men', 'men'),
  liveTeamEntry('liveteam-women', 'women'),
  liveLeaderEntry('liveleaders-men', 'men'),
  liveLeaderEntry('liveleaders-women', 'women'),
  extraTpl('extra-men', 'men'),
  extraTpl('extra-women', 'women'),
  nextmatch('nextmatch-men', 'men'),
  nextmatch('nextmatch-women', 'women'),
  seasonTpl('seasonresults-men', 'men'), seasonTpl('seasonresults-women', 'women'),
  medalTpl('medalhistory-men', 'men'), medalTpl('medalhistory-women', 'women'), teamHistTpl('teamhistory-men', 'men'), teamHistTpl('teamhistory-women', 'women'),
  allStarTpl('allstar-men', 'men'), allStarTpl('allstar-women', 'women'), mvpTpl('mvp-men', 'men'), mvpTpl('mvp-women', 'women'),
  nextmatch('nextmatchyouth-men', 'men', true),
  nextmatch('nextmatchyouth-women', 'women', true),
  referees('referees-men', 'men', 'Sporik ffi alap.psd', {
    fontNote: 'A PSD Satoshi betűtípust használ; a stúdió kérésre League Gothic-kal rendereli (a női változat tipográfiájával).',
    sample: { ref1: { text: 'Goda László' }, ref2: { text: 'Major Ádám' }, ref3: { text: 'Söjtöry Tamás Ferenc' }, controller: { text: 'Forrai Sámuel' } },
  }),
  referees('referees-women', 'women', 'Sporik női alap.psd', {
    sample: { ref1: { text: 'Györfy Rúben' }, ref2: { text: 'Major Ádám' }, ref3: { text: 'Gombos Márk Bálint' }, controller: { text: 'Szabó Anita' } },
  }),
];

// ───────────────────────── Magyar Kupa Intro (owner 2026-12-26) ─────────────────────────
// The cup's own version of the Intro (the NB I/A Intro stays untouched, it is LOCKED): the same layout plus the competition's two-line title at the top (as in the owner's cup PSDs),
// the round line "Magyar Kupa - Negyeddöntő - day - time" and the border in the cup colour (the studio's cup tab colours every panel, see app.js cupBorder).
export const CUP_TITLES = { men: ['TIPPMIX ZSÍROS TIBOR', 'FÉRFI MAGYAR KUPA'], women: ['TIPPMIX KILLIK LÁSZLÓ', 'NŐI MAGYAR KUPA'] };
function cupIntro(league, src) {
  const t = { ...src, id: `cupintro-${league}`, cup: true, label: 'Magyar Kupa – Intro', thumb: `templates/cupintro-${league}/thumb.jpg`, background: `templates/cupintro-${league}/statics.png`, elements: src.elements.map(e => ({ ...e })) };
  const title = (n, y) => ({ id: `title${n}`, type: 'text', adjust: true, label: `Verseny neve – ${n}. sor`, group: 'Magyar Kupa', x: 960.7, y, size: 58, tracking: 25, color: '#ffffff', outline: ol(4, CUP_COLOR[league]), align: 'center', maxWidth: 1000, minScale: 0.5, hscale: 1 });
  t.elements.splice(1, 0, title(1, 64), title(2, 124));
  return t;
}

/** The order of the graphics in the studio's template list (owner 2026-11-27), the same for men and women; a type not listed here would come last. */
/** The youth Intro (owner 2026-12-30): the cup Intro's layout (competition title on two lines, round line) with the competition's name; the panel border colour is set by the studio (youth entry). */
function youthIntro(league, src) {
  const t = { ...src, id: `youthintro-${league}`, youth: true, label: 'Intro', thumb: `templates/cupintro-${league}/thumb.jpg`, background: `templates/cupintro-${league}/statics.png`, elements: src.elements.map(e => ({ ...e })) };
  const title = (n, y) => ({ id: `title${n}`, type: 'text', adjust: true, label: `Verseny neve – ${n}. sor`, group: 'Verseny', x: 960.7, y, size: 58, tracking: 25, color: '#ffffff', outline: ol(4, '#000000', 1), align: 'center', maxWidth: 1000, minScale: 0.5, hscale: 1 });
  t.elements.splice(1, 0, title(1, 64), title(2, 124));
  return t;
}
for (const lg of ['men', 'women']) TEMPLATE_LIST.push(youthIntro(lg, TEMPLATE_LIST.find(x => x.id === `intro-${lg}`)));

export const TEMPLATE_ORDER = ['intro', 'nextmatch', 'referees', 'roster', 'rostergrid', 'comparison', 'teamstats', 'results', 'resultrows', 'schedule', 'form', 'formpair', 'nextfive', 'seasonresults', 'medalhistory', 'teamhistory', 'allstar', 'mvp', 'h2h', 'tiebreak', 'cupdraw', 'cupwin', 'cupqual', 'cupbracket', 'playercompare', 'playerspecial', 'coach', 'extra', 'livestat', 'liveteam', 'liveleaders'];
const orderOf = t => { const i = TEMPLATE_ORDER.indexOf(t.type); return i < 0 ? TEMPLATE_ORDER.length : i; };
for (const lg of ['men', 'women']) TEMPLATE_LIST.push(cupIntro(lg, TEMPLATE_LIST.find(x => x.id === `intro-${lg}`)));
// the live box score "Statisztika" (till now OBS-only) as a studio graphic of the Magyar Kupa tab: the statistics of the pairing's earlier meeting (owner 2026-12-26); its height follows the players of the loaded game (app.js tpl())
for (const lg of ['men', 'women']) TEMPLATE_LIST.push({ ...liveBoxTpl(`livebox-${lg}`, lg, 12, 12), cupOnly: true });
export const TEMPLATES = TEMPLATE_LIST.map((t, i) => [t, i]).sort((a, b) => orderOf(a[0]) - orderOf(b[0]) || a[1] - b[1]).map(x => x[0]); // stable: the same type keeps its registry order

export const TEMPLATE_TYPES = {
  nextmatch: 'Következik',
  seasonresults: 'Szezon eredményei',
  medalhistory: 'Éremtáblázat – 10 év',
  teamhistory: 'Helyezések – 10 év',
  allstar: 'All Star ötös',
  mvp: 'A döntő MVP-je',
  intro: 'Intro',
  comparison: 'Csapatok összevetése',
  playercompare: PC_LABEL,
  playerspecial: 'Játékos-különleges',
  form: 'Forma',
  formpair: 'Forma (két csapat)',
  nextfive: 'Következő 5 meccs',
  roster: 'Keret (tábla)',
  rostergrid: 'Keret (fotókkal)',
  teamstats: 'Csapatstatisztika',
  results: 'Eredmények',
  resultrows: 'Eredmények (színes sorok)',
  schedule: 'Menetrend',
  referees: 'Játékvezetők',
  h2h: 'Egymás ellen',
  tiebreak: 'Minitabella',
  cupdraw: 'Magyar Kupa',
  cupwin: 'Magyar Kupa – korábbi győztesek',
  cupqual: 'Magyar Kupa – kisokos',
  cupbracket: 'Magyar Kupa – ágrajz',
  extra: 'Extra (MKOSZ)',
  livestat: 'Élő statisztika (játékos)',
  liveteam: 'Élő statisztika (csapat-összevetés)',
  liveleaders: 'Élő statisztika (három vezető)',
  livebox: 'Statisztika',
  coach: 'Vezetőedző nyilatkozata',
};

export function templateById(id) { return TEMPLATES.find(t => t.id === id); }

// samples that need geometry from TEMPLATES (row lists, team stats) are built lazily
export { GREEN, RED, WIN, WHITE_TXT };
