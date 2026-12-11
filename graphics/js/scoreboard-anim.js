// Own scoreboard drawing: the small Hunbasket score bar, measured from the owner's screenshot of the broadcast (2026-12-11, 1920×1080 frame): bar x 1425–1874, y 958–1034.
// Pure function of the view (no clock, no DOM beyond the canvas context) → deterministic. League Gothic only (project rule).
export const BAR = { x: 1425, y: 958, w: 449, h: 76.5 };
const G = { // measured pieces (absolute px in the 1920 × 1080 picture)
  home: { name: [1482, 1564], score: [1564, 1632], dash: 1483 }, away: { name: [1645, 1726], score: [1727, 1795], dash: 1646 },
  top: [965.5, 998], dashY: 960, dashW: 28, dashStep: 30.5, low: [1003, 1029], period: [1478, 1573], clock: [1576, 1700], shot: [1706, 1799],
  grooves: [1477, 1800], league: [1451, 995], mark: [1836, 995, 46],
};
const COL = { dash: '#3c3c3c', dashOn: '#f2c200', dashBonus: '#e0282e', to: '#ffffff', toUsed: '#4b4b4b' /* toUsed = the dark, not yet lit dot */, credit: '#ffffff' };
const FONT = '"League Gothic Studio", sans-serif'; // = FONT_FAMILIES.regular of engine.js (this module stays free of the engine)
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
function vgrad(c, y0, y1, a, b) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
function text(c, s, cx, midY, size, color, { outline = 0, align = 'center', family = FONT } = {}) {
  c.font = `${size}px ${family}`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color;
  const y = midY + 0.3715 * size; // the middle-line rule (DESIGN-SYSTEM): middle = baseline − 0.3715 × size
  if (outline) { c.lineJoin = 'round'; c.lineWidth = outline; c.strokeStyle = '#000'; c.strokeText(s, cx, y); }
  c.fillText(s, cx, y);
}
/** Draw the bar. `view` comes from scoreboard-state.js viewOf; `mark` = the Hunbasket mark image (or null). Everything outside the bar stays transparent. */
export function drawBoard(canvas, view, mark = null, logos = {}) {
  const c = canvas.getContext('2d'); c.clearRect(0, 0, canvas.width, canvas.height);
  if (!view) return;
  c.save();
  rr(c, BAR.x, BAR.y, BAR.w, BAR.h, 8); c.fillStyle = vgrad(c, BAR.y, BAR.y + BAR.h, '#262626', '#050505'); c.fill(); c.lineWidth = 1.2; c.strokeStyle = '#444'; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.13)'; for (const x of G.grooves) c.fillRect(x - 1, BAR.y + 5, 2, BAR.h - 10);
  text(c, 'NB1A', G.league[0], G.league[1], 19, '#cfcfcf');
  const [ty0, ty1] = G.top, th = ty1 - ty0;
  for (const side of ['home', 'away']) {
    const g = G[side], v = view[side];
    const bonus = v.fouls >= 5;
    for (let i = 0; i < 5; i++) { c.fillStyle = bonus ? COL.dashBonus : i < v.fouls ? COL.dashOn : COL.dash; c.fillRect(g.dash + i * G.dashStep, G.dashY, G.dashW, 4); }
    rr(c, g.name[0], ty0, g.name[1] - g.name[0], th, 3); c.fillStyle = vgrad(c, ty0, ty1, '#303030', '#171717'); c.fill();
    rr(c, g.score[0], ty0, g.score[1] - g.score[0], th, 3); c.fillStyle = vgrad(c, ty0, ty1, '#fbfbfb', '#d6d6d6'); c.fill();
    const mid = (ty0 + ty1) / 2, nx0 = g.name[0], nx1 = g.name[1], img = logos[side], mode = img ? view.mode : 'name'; // no logo found / loaded: the name alone
    const logo = (cx, size) => { const k = Math.min(size / img.width, size / img.height); c.drawImage(img, cx - img.width * k / 2, mid - img.height * k / 2, img.width * k, img.height * k); };
    if (mode === 'both') { logo(nx0 + 17, 28); text(c, v.code, nx0 + 33 + (nx1 - nx0 - 33) / 2, mid, 32, '#ffffff'); }
    else if (mode === 'logo') logo((nx0 + nx1) / 2, 32);
    else text(c, v.code, (nx0 + nx1) / 2, mid, 34, '#ffffff');
    text(c, v.score, (g.score[0] + g.score[1]) / 2, (ty0 + ty1) / 2, 34, '#0b0b0b');
  }
  const [ly0, ly1] = G.low, lm = (ly0 + ly1) / 2;
  const cell = (x0, x1, fill) => { rr(c, x0, ly0, x1 - x0, ly1 - ly0, 3); c.fillStyle = fill; c.fill(); };
  const base = vgrad(c, ly0, ly1, '#262626', '#101010');
  // with the timeout dots the lower row is: dots (home) | period | clock | shot clock | dots (away), all inside the bar; without them the broadcast's own layout
  const L = view.timeouts ? { dh: [1478, 1522], period: [1525, 1595], clock: [1598, view.shotText !== null ? 1676 : 1753], shot: [1679, 1753], da: [1756, 1799] } : { period: G.period, clock: G.clock, shot: G.shot };
  if (view.timeouts) for (const [side, d] of [['home', L.dh], ['away', L.da]]) {
    cell(...d, base);
    // European way (owner 2026-12-11): always three dots, a dot LIGHTS UP for every timeout taken; a dot the half does not allow (first half: only 2) is drawn faint
    const used = Math.max(0, view.toAllow - view[side].toLeft);
    for (let i = 0; i < 3; i++) {
      const x = (d[0] + d[1]) / 2 + (i - 1) * 12; c.beginPath(); c.arc(x, lm, 4.3, 0, Math.PI * 2);
      if (i < used) { c.save(); c.shadowColor = 'rgba(255,255,255,.9)'; c.shadowBlur = 5; c.fillStyle = COL.to; c.fill(); c.restore(); }
      else { c.globalAlpha = i >= view.toAllow ? 0.35 : 1; c.fillStyle = COL.toUsed; c.fill(); c.globalAlpha = 1; }
    }
  }
  cell(...L.period, base); text(c, view.periodText, (L.period[0] + L.period[1]) / 2, lm, 24, '#ffffff');
  if (view.clockText !== null) { cell(...L.clock, base); text(c, view.clockText, (L.clock[0] + L.clock[1]) / 2, lm, 24, '#ffffff'); }
  if (view.shotText !== null) {
    const [x0, x1] = L.shot, rg = c.createRadialGradient((x0 + x1) / 2, lm, 2, (x0 + x1) / 2, lm, (x1 - x0) / 1.7);
    rg.addColorStop(0, view.shotWarn ? '#ff3a2c' : '#c8281e'); rg.addColorStop(1, '#4a0b08'); cell(x0, x1, rg); text(c, view.shotText, (x0 + x1) / 2, lm, 24, '#ffffff');
  }
  if (mark) c.drawImage(mark, G.mark[0] - G.mark[2] / 2, G.mark[1] - G.mark[2] / 2, G.mark[2], G.mark[2]);
  if (view.credit) text(c, view.credit, BAR.x + BAR.w - 12, BAR.y + BAR.h + 16, 17, COL.credit, { outline: 3, align: 'right' });
  c.restore();
}
