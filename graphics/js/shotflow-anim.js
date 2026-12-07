// Shot-flow animation (prototype, owner request 2026-12-03): every shot of a player, season after season, flies from its zone to the hoop
// (made = green, missed = red), zones played from the rim outwards. Pure function of time: drawFrame(ctx, W, H, cfg, t) – same frame for the same t.
// Hunbasket gives shots per ZONE (no coordinates): the dot inside a zone is a stable seeded spread (counts are real, positions are not).
export const HOOP = { u: 0, y: 1.575, z: 3.05 };
export const ZONES = [ // data-order name → polar sector around the hoop (r0..r1 metres, a0..a1 degrees from straight ahead; negative = screen-left); rect = corner boxes
  { n: 'Gyűrű', r: [0.15, 1.2], a: [-180, 180] },
  { n: 'Közeli 2 pontos bal', r: [1.35, 4.0], a: [-80, -28] }, { n: 'Közeli 2 pontos közép', r: [1.35, 4.2], a: [-28, 28] }, { n: 'Közeli 2 pontos jobb', r: [1.35, 4.0], a: [28, 80] },
  { n: 'Távoli 2 pontos bal sarok', rect: [-6.3, -3.4, 0.4, 2.6] }, { n: 'Távoli 2 pontos bal', r: [4.2, 6.4], a: [-62, -26] }, { n: 'Távoli 2 pontos közép', r: [4.3, 6.4], a: [-26, 26] }, { n: 'Távoli 2 pontos jobb', r: [4.2, 6.4], a: [26, 62] }, { n: 'Távoli 2 pontos jobb sarok', rect: [3.4, 6.3, 0.4, 2.6] },
  { n: '3 pontos bal sarok', rect: [-7.1, -6.7, 0.4, 3.0] }, { n: '3 pontos bal', r: [6.95, 8.4], a: [-60, -26] }, { n: '3 pontos közép', r: [7.0, 8.6], a: [-26, 26] }, { n: '3 pontos jobb', r: [6.95, 8.4], a: [26, 60] }, { n: '3 pontos jobb sarok', rect: [6.7, 7.1, 0.4, 3.0] },
];
const ORDER = ZONES.map((z, i) => ({ i, d: z.rect ? 5.5 + (z.n.includes('3 pontos') ? 2 : 0) : (z.r[0] + z.r[1]) / 2 })).sort((a, b) => a.d - b.d).map(o => o.i);

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hash = str => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Release point of one shot inside a zone. */
export function spot(zone, r01a, r01b) {
  if (zone.rect) { const [u0, u1, y0, y1] = zone.rect; return { u: u0 + (u1 - u0) * r01a, y: y0 + (y1 - y0) * r01b }; }
  const rr = Math.sqrt(zone.r[0] ** 2 + (zone.r[1] ** 2 - zone.r[0] ** 2) * r01a), a = (zone.a[0] + (zone.a[1] - zone.a[0]) * r01b) * Math.PI / 180;
  return { u: HOOP.u + rr * Math.sin(a), y: Math.min(14, HOOP.y + rr * Math.cos(a)) };
}

/** Rows = [{ label, zones:[{zone, made, att}] }] → season list with every shot in play order (zone by zone from the rim out). */
export function buildSeasons(seasons, seedKey = '') {
  return seasons.map(s => {
    const byName = new Map(s.zones.map(z => [z.zone, z])), shots = [];
    for (const zi of ORDER) {
      const z = ZONES[zi], d = byName.get(z.n); if (!d || !d.att) continue;
      const r = rng(hash(seedKey + s.label + z.n)), flags = Array.from({ length: d.att }, (_, k) => k < d.made);
      for (let k = flags.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [flags[k], flags[j]] = [flags[j], flags[k]]; }
      flags.forEach(made => { const p = spot(z, r(), r()); shots.push({ ...p, made, zi, j: r() }); });
    }
    const grp = x => x.zi === 0 ? 0 : ZONES[x.zi].n.includes('3 pontos') ? 2 : 1, rs = rng(hash(seedKey + s.label + '#order')); // rim, then mid-range, then threes; inside each phase the shots come in a random (but repeatable) order
    shots.forEach(x => { x.g = grp(x); x.o = rs(); });
    shots.sort((a, b) => a.g - b.g || a.o - b.o);
    const made = shots.filter(x => x.made).length;
    return { label: s.label, est: !!s.est, team: s.team || '', brand: s.brand || null, logo: s.logo || null, shots, made, att: shots.length };
  });
}

export const DEFAULTS = { seasonSec: 7, gapSec: 0.017, endHold: 5, flight: 0.62, c1: '#f28c1b', c2: '#1b1d2a', name: '', team: '', photo: null, drift: 1, heat: true, drone: true, droneAmt: 1, boards: true, partners: [] };
/** The pause between two seasons (gapSec, 0 = hard cut) is split into a tiny lead-in and a short hold; the crossfade is at most as long as the pause. */
export function phases(cfg) { const g = Math.max(0, +cfg.gapSec >= 0 ? +cfg.gapSec : DEFAULTS.gapSec); return { introSec: cfg.introSec ?? g * 0.3, holdSec: cfg.holdSec ?? g * 0.7, fade: cfg.fade ?? Math.min(0.16, Math.max(0.001, g * 0.9)) }; }
export function timeline(cfg, seasons) {
  const c = { ...DEFAULTS, ...cfg, ...phases(cfg) }; let t = 0; const rows = seasons.map((s, i) => { const r = { start: t, play: t + c.introSec, end: t + c.introSec + c.seasonSec + c.holdSec + (i === seasons.length - 1 ? c.endHold : 0) }; t = r.end; return r; }); // seasons follow each other almost at once; only the film's last picture stays
  return { rows, total: t };
}

// ── camera ──
function camera(W, H, t, drift, total, portrait) {
  const yaw = Math.sin(t * 0.35) * 0.07 * drift, pitch = ((portrait ? 52 : 46) + Math.sin(t * 0.23) * 2.5 * drift) * Math.PI / 180, d = 15.2 - 1.5 * Math.min(1, t / Math.max(1, total)) + Math.sin(t * 0.17) * 0.25 * drift, F = portrait ? W * 0.92 : H * 1.0; // a slow push-in over the whole film
  const T = { u: 0, y: 4.4, z: 0.4 }, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const C = { u: 0, y: T.y + d * cp, z: d * sp + T.z };
  return (u, y, z) => {
    const du = u - T.u, dy = y - T.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const ru = du * cy - dy * sy, ry = du * sy + dy * cy; // yaw drift around the target
    const pu = ru, py = ry + T.y - C.y, pz = z - C.z;
    const depth = -py * cp - pz * sp, up = -py * sp + pz * cp; // forward (0,-cp,-sp), up (0,-sp,cp)
    const k = F / depth; return { x: W / 2 + pu * k, y: H * (portrait ? 0.58 : 0.6) - up * k, k, d: depth };
  };
}
/** The perspective projection of a camera that looks at (tu, ty): yaw = orbit angle around the target, pitch = elevation in degrees, d = distance. */
function rig(W, H, portrait, p) {
  const yaw = p.yaw, pitch = p.pitch * Math.PI / 180, d = p.d, F = portrait ? W * 0.92 : H * 1.0, T = { u: p.tu || 0, y: p.ty ?? 4.4, z: 0.4 }, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const C = { u: T.u, y: T.y + d * cp, z: d * sp + T.z };
  return (u, y, z) => {
    const du = u - T.u, dy = y - T.y, cy = Math.cos(yaw), sy = Math.sin(yaw), ru = du * cy - dy * sy, ry = du * sy + dy * cy;
    const pu = ru, py = ry + T.y - C.y, pz = z - C.z, depth = -py * cp - pz * sp, up = -py * sp + pz * cp, k = F / depth;
    return { x: W / 2 + pu * k, y: H * (portrait ? 0.58 : 0.6) - up * k, k, d: depth };
  };
}
/** Drone flight: starts high near the backboard, sways left and right, drops a little, pulls back, then right and left again (a smooth closed loop through these
 *  poses, a function of time only); after the last shot of the last season the drone rises and looks down for the heat map. amt = strength 0…2. */
const DRONE_KEYS = [[0, 62, 12.6], [-0.26, 58, 13.2], [0.26, 58, 13.4], [0, 50, 13.6], [0, 46, 16.6], [0.28, 46, 16.2], [-0.28, 47, 15.8]], DRONE_SEG = 6, DRONE_NEUTRAL = [0, 47, 14.8];
function dronePose(t, amt) {
  const n = DRONE_KEYS.length, x = (t / DRONE_SEG) % n, i = Math.floor(x), f = x - i, at = k => DRONE_KEYS[((k % n) + n) % n], P0 = at(i - 1), P1 = at(i), P2 = at(i + 1), P3 = at(i + 2), out = [];
  for (let c = 0; c < 3; c++) { const a = P0[c], b = P1[c], cc = P2[c], dd = P3[c]; out.push(0.5 * (2 * b + (-a + cc) * f + (2 * a - 5 * b + 4 * cc - dd) * f * f + (-a + 3 * b - 3 * cc + dd) * f * f * f)); } // Catmull-Rom: no stops at the poses
  return { yaw: DRONE_NEUTRAL[0] + (out[0] - DRONE_NEUTRAL[0]) * amt, pitch: DRONE_NEUTRAL[1] + (out[1] - DRONE_NEUTRAL[1]) * amt, d: DRONE_NEUTRAL[2] + (out[2] - DRONE_NEUTRAL[2]) * amt };
}
function droneCam(W, H, portrait, t, amt, rise) {
  const a = dronePose(t, amt), lerp = (x, y, f) => x + (y - x) * f, pb = portrait ? 5 : 0, base = { yaw: a.yaw * (portrait ? 0.7 : 1), pitch: a.pitch + pb, d: a.d * (portrait ? 1.08 : 1), tu: 0, ty: 4.4 };
  const R = { yaw: 0, pitch: (portrait ? 64 : 60), d: portrait ? 17.2 : 16.4, tu: 0, ty: 5.0 }; // rise: from above, centred
  return rig(W, H, portrait, { yaw: lerp(base.yaw, R.yaw, rise), pitch: lerp(base.pitch, R.pitch, rise), d: lerp(base.d, R.d, rise), tu: lerp(base.tu, R.tu, rise), ty: lerp(base.ty, R.ty, rise) });
}
/** The camera of one frame: the drone flight (default) or the old gentle drift. Smooth by construction: it depends on the time only (no shot positions), so it can never shake. */
export function cameraFor(W, H, cfg0, t, seasons) {
  const cfg = { ...DEFAULTS, ...cfg0, ...phases(cfg0) }, tl = timeline(cfg, seasons), por = H > W * 1.05;
  if (cfg.drone === false) return camera(W, H, t, cfg.drift, tl.total, por);
  let si = tl.rows.findIndex(r => t < r.end); if (si < 0) si = seasons.length - 1;
  const rise = si === seasons.length - 1 ? ease(((t - tl.rows[si].play) - cfg.seasonSec - 0.2) / 1.8) : 0; // after the last shot of the last season: up and over the court
  return droneCam(W, H, por, t, Math.max(0, +cfg.droneAmt >= 0 ? +cfg.droneAmt : 1), rise);
}
const mix = (a, b, f) => { const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16)); return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * f).toString(16).padStart(2, '0')).join(''); };
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
const clampU = u => Math.max(-7.5, Math.min(7.5, u));

function courtLines() { // polylines in court metres
  const arc = (r, a0, a1, n = 48, cy = HOOP.y) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [r * Math.sin(a), cy + r * Math.cos(a)]; });
  const a3 = Math.asin(6.6 / 6.75) * 180 / Math.PI, yc = HOOP.y + 6.75 * Math.cos(a3 * Math.PI / 180);
  return [[[-7.5, 0], [7.5, 0], [7.5, 14], [-7.5, 14], [-7.5, 0]], [[-2.45, 0], [-2.45, 5.8], [2.45, 5.8], [2.45, 0]], arc(1.8, -180, 180, 40, 5.8), arc(1.25, -90, 90, 24),
    [[-6.6, 0], [-6.6, yc]], [[6.6, 0], [6.6, yc]], arc(6.75, -a3, a3, 64)];
}
const LINES = courtLines();

/** Outline of a zone on the floor, as court-metre points. */
export function zonePoly(z) {
  if (z.rect) { const [u0, u1, y0, y1] = z.rect; return [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]; }
  if (z.a[0] === -180) return Array.from({ length: 33 }, (_, i) => { const a = i / 32 * 2 * Math.PI; return [HOOP.u + z.r[1] * Math.sin(a), HOOP.y + z.r[1] * Math.cos(a)]; });
  const pts = [], n = 14, pt = (r, a) => { const ar = a * Math.PI / 180; return [clampU(HOOP.u + r * Math.sin(ar)), Math.min(14, Math.max(0.05, HOOP.y + r * Math.cos(ar)))]; };
  for (let i = 0; i <= n; i++) pts.push(pt(z.r[1], z.a[0] + (z.a[1] - z.a[0]) * i / n));
  for (let i = n; i >= 0; i--) pts.push(pt(z.r[0], z.a[0] + (z.a[1] - z.a[0]) * i / n));
  return pts;
}
const centroid = z => { const p = z.rect ? [(z.rect[0] + z.rect[1]) / 2, (z.rect[2] + z.rect[3]) / 2] : (() => { const r = (z.r[0] + z.r[1]) / 2, a = (z.a[0] + z.a[1]) / 2 * Math.PI / 180; return z.a[0] === -180 ? [0, HOOP.y + 0.0] : [HOOP.u + r * Math.sin(a), HOOP.y + r * Math.cos(a)]; })(); return p; };
const _ZLABEL = ['GYŰRŰ', 'KÖZELI 2 · BAL', 'KÖZELI 2 · KÖZÉP', 'KÖZELI 2 · JOBB', 'TÁVOLI 2 · BAL SAROK', 'TÁVOLI 2 · BAL', 'TÁVOLI 2 · KÖZÉP', 'TÁVOLI 2 · JOBB', 'TÁVOLI 2 · JOBB SAROK', 'HÁROM · BAL SAROK', 'HÁROM · BAL', 'HÁROM · KÖZÉP', 'HÁROM · JOBB', 'HÁROM · JOBB SAROK'];

/** Draws a flat picture lying on the floor (rows scaled by the perspective), so a logo / a team name looks painted on the court. */
function floorImage(ctx, img, P, u0, u1, y0, y1, alpha) {
  const w = img.width, h = img.height; if (!w || !h) return;
  const rows = Math.min(h, 90); ctx.save(); ctx.globalAlpha *= alpha;
  for (let r = 0; r < rows; r++) {
    const sy = Math.floor(r * h / rows), sh = Math.max(1, Math.floor((r + 1) * h / rows) - sy);
    const ya = y0 + (y1 - y0) * (r / rows), yb = y0 + (y1 - y0) * ((r + 1) / rows); // source top = far (small y0), bottom = near (y1)
    const A = P(u0, ya, 0), B = P(u1, ya, 0), C = P(u0, yb, 0);
    const vx = (B.x - A.x) / w, vy = (B.y - A.y) / w, wx = (C.x - A.x), wy = (C.y - A.y);
    ctx.setTransform(vx, vy, wx / sh, wy / sh, A.x, A.y); // (setTransform is absolute: the pages draw at identity scale)
    ctx.drawImage(img, 0, sy, w, sh, 0, 0, w, sh + 0.6);
  }
  ctx.restore();
}
const textCache = new Map();
function textImage(txt, c) {
  const key = txt + c; if (textCache.has(key)) return textCache.get(key);
  const h = 200, cv = document.createElement('canvas'), x = cv.getContext('2d'); x.font = `italic ${h}px "League Gothic Studio Italic", sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${h * 0.05}px`;
  const mt = x.measureText(txt), asc = Math.ceil(mt.actualBoundingBoxAscent || h * 0.72), desc = Math.ceil(Math.max(0, mt.actualBoundingBoxDescent || 0)); // the picture is cropped to the ink, so its height is the letter height
  // room for the slant of the last italic letter (and the trailing letter spacing)
  cv.width = Math.ceil(x.measureText(txt).width + h * 0.45); cv.height = asc + desc + 4; x.font = `italic ${h}px "League Gothic Studio Italic", sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${h * 0.05}px`;
  x.fillStyle = c; x.textBaseline = 'alphabetic'; x.fillText(txt, h * 0.12, asc + 2); textCache.set(key, cv); return cv;
}

/** Area centre of a screen polygon after cutting it off below yMax (the middle of the part of a zone that is still in the picture). */
function visibleCentre(pts, yMax) {
  let poly = pts.slice(), out = [];
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ina = a.y <= yMax, inb = b.y <= yMax;
    if (ina) out.push(a); if (ina !== inb) { const t = (yMax - a.y) / (b.y - a.y); out.push({ x: a.x + (b.x - a.x) * t, y: yMax }); } }
  if (out.length < 3) return { x: pts.reduce((a, v) => a + v.x, 0) / pts.length, y: Math.min(yMax, pts.reduce((a, v) => a + v.y, 0) / pts.length) };
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length], f = a.x * b.y - b.x * a.y; A += f; cx += (a.x + b.x) * f; cy += (a.y + b.y) * f; }
  return Math.abs(A) < 1e-6 ? { x: out[0].x, y: Math.min(yMax, out[0].y) } : { x: cx / (3 * A), y: cy / (3 * A) };
}

function poly(ctx, P, pts, z = 0) { ctx.beginPath(); pts.forEach(([u, y], i) => { const q = P(u, y, z); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); }

export function drawFrame(ctx, W, H, cfg0, t, seasons) {
  const cfg = { ...DEFAULTS, ...cfg0, ...phases(cfg0) }, tl = timeline(cfg, seasons);
  let P;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  let si = tl.rows.findIndex(r => t < r.end); if (si < 0) si = seasons.length - 1;
  const S = seasons[si], row = tl.rows[si], n = S.att, tp = t - row.play, gap = Math.max(0, cfg.seasonSec - cfg.flight) / Math.max(1, n); // the last shot lands exactly when the season's play time is over
  P = cameraFor(W, H, cfg0, t, seasons);
  const c1 = cfg.autoColor !== false && S.brand ? S.brand : cfg.c1, c2 = cfg.c2;
  const portrait = H > W * 1.05, hs = portrait ? W * 0.78 : H; // standing picture (Instagram): everything is sized from the width
  const fadeOut = ease((t - (row.end - cfg.fade)) / cfg.fade) * (si < seasons.length - 1 ? 1 : 0), fadeIn = ease((t - row.start) / cfg.fade), lw = Math.max(1.5, hs / 420);
  // background
  const bg = ctx.createRadialGradient(W / 2, H * 0.35, H * 0.1, W / 2, H * 0.5, H * 0.95); bg.addColorStop(0, mix(c2, c1, 0.22)); bg.addColorStop(1, mix(c2, '#000000', 0.55));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const pars = cfg.boards !== false && cfg.partners && cfg.partners.length ? cfg.partners : null;
  drawStands(ctx, P, c1, c2, lw, pars);
  // floor (apron behind the baseline + court)
  poly(ctx, P, [[-9, -3.6], [9, -3.6], [9, 14], [-9, 14]]); const af = ctx.createLinearGradient(0, P(0, -3.6, 0).y, 0, P(0, 14, 0).y); af.addColorStop(0, mix(c2, c1, 0.28)); af.addColorStop(1, mix(c2, c1, 0.1)); ctx.fillStyle = af; ctx.fill();
  poly(ctx, P, [[-7.5, 0], [7.5, 0], [7.5, 14], [-7.5, 14]]); const fl = ctx.createLinearGradient(0, P(0, 0, 0).y, 0, P(0, 14, 0).y); fl.addColorStop(0, mix(c2, c1, 0.5)); fl.addColorStop(1, mix(c2, '#000000', 0.25)); ctx.fillStyle = fl; ctx.fill();
  poly(ctx, P, [[-2.45, 0], [2.45, 0], [2.45, 5.8], [-2.45, 5.8]]); ctx.fillStyle = rgba(c1, 0.3); ctx.fill();
  drawStanchion(ctx, P, lw);
  if (pars) drawBoards(ctx, P, t, c1, lw, pars); // the boards stand in front of the pole's foot
  // crest + team name (+ the season, a little smaller) behind the baseline, cross-fading with the season
  ctx.globalAlpha = fadeIn * (1 - fadeOut);
  if (S.team) {
    const ti = textImage(S.team.toUpperCase(), 'rgba(255,255,255,0.85)'), lg = S.logo && S.logo.width ? S.logo : null, inl = true, si2 = inl ? textImage(S.label.slice(0, 4) + '/' + S.label.slice(7) + (S.est ? '*' : ''), rgba(mix(c1, '#ffffff', 0.45), 0.95)) : null;
    let lh = 2.6, hm = lh, wm = hm * ti.width / ti.height, hs2 = hm * 0.72, ws2 = si2 ? hs2 * si2.width / si2.height : 0, lwm = lg ? lh * Math.min(1.6, lg.width / lg.height) : 0, gapm = lg ? 0.5 : 0, gap2 = si2 ? 0.55 : 0; // the team name is as tall as the crest
    const tot = wm + lwm + gapm + ws2 + gap2, fit = Math.min(1, 16.2 / tot); hm *= fit; lh *= fit; wm *= fit; hs2 *= fit; ws2 *= fit; lwm *= fit; // the whole row stays inside the apron
    const x0 = -(wm + lwm + gapm + ws2 + gap2) / 2, ym = -1.9; // crest, name and season all sit on ONE middle line
    if (lg) floorImage(ctx, lg, P, x0, x0 + lwm, ym - lh / 2, ym + lh / 2, 0.95);
    floorImage(ctx, ti, P, x0 + lwm + gapm, x0 + lwm + gapm + wm, ym - hm / 2, ym + hm / 2, 1);
    if (si2) floorImage(ctx, si2, P, x0 + lwm + gapm + wm + gap2, x0 + lwm + gapm + wm + gap2 + ws2, ym - hs2 / 2, ym + hs2 / 2, 1);
  }
  ctx.globalAlpha = 1;
  // zones: faint fills + outlines, the one being played glows, counts appear when a zone starts
  const lastIdx = seasons.length - 1, heat = cfg.heat !== false && si === lastIdx && S.att ? ease((tp - cfg.seasonSec - 0.25) / 0.9) * (1 - 0) : 0; // the end picture: every zone coloured by its real shooting percentage
  const zall = {}; if (heat > 0) seasons.forEach(x => x.shots.forEach(q => { const o = zall[q.zi] || (zall[q.zi] = { made: 0, att: 0 }); o.att++; if (q.made) o.made++; }));
  const heatCol = pct => { const f = Math.max(0, Math.min(1, (pct - 0.25) / 0.4)), h = Math.round(120 * f); return `hsl(${h},78%,46%)`; }; // 25 % = red … 65 % = green
  const lastZone = (() => { let z = -1; S.shots.forEach((s, i) => { if (tp >= i * gap) z = s.zi; }); return z; })(), zst = {};
  S.shots.forEach((s, i) => { const o = zst[s.zi] || (zst[s.zi] = { made: 0, att: 0, first: i * gap, last: i * gap }); o.att++; o.last = i * gap; if (s.made) o.made++; });
  ZONES.forEach((z, zi) => {
    const o = zst[zi], live = tp >= 0 && zi === lastZone && !(heat > 0), played = o && tp > o.last + 0.5;
    poly(ctx, P, zonePoly(z)); ctx.fillStyle = rgba('#ffffff', live ? 0.0 : 0.035); ctx.fill();
    if (live) { ctx.fillStyle = rgba(c1, 0.38); ctx.fill(); }
    if (heat > 0 && zall[zi]) { ctx.save(); ctx.globalAlpha = 0.72 * heat; ctx.fillStyle = heatCol(zall[zi].made / zall[zi].att); ctx.fill(); ctx.restore(); }
    ctx.strokeStyle = rgba('#ffffff', live ? 0.9 : 0.3); ctx.lineWidth = live ? lw * 2 : lw * 0.9; ctx.setLineDash(live ? [] : [lw * 4, lw * 4]); ctx.stroke(); ctx.setLineDash([]);
  });
  for (const pass of [0, 1]) for (const l of LINES) {
    ctx.beginPath(); l.forEach(([u, y], i) => { const q = P(u, y, 0); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.lineJoin = 'round'; ctx.strokeStyle = pass ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.18)'; ctx.lineWidth = pass ? lw : lw * 4.5; ctx.stroke();
  }
  // landed dots + flying shots
  const flying = []; let madeNow = 0, attNow = 0, kick = 0;
  S.shots.forEach((s, i) => {
    const el = tp - i * gap; if (el < 0) return;
    const f = el / cfg.flight;
    if (f >= 1) { attNow++; if (s.made) { madeNow++; const g = el - cfg.flight; if (g < 0.45) kick = Math.max(kick, Math.sin(Math.PI * g / 0.45)); }
      const q = P(s.u, s.y, 0), col = s.made ? '#2fe27b' : '#ff4d4d', age = Math.min(1, (el - cfg.flight) / 0.5);
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = age < 1 ? lw * 8 * (1 - age) : 0; ctx.fillStyle = rgba(col, (0.55 + 0.35 * (1 - age)) * (1 - fadeOut) * (1 - 0.8 * heat)); ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.17 * q.k, 0.17 * q.k * 0.62, 0, 0, 7); ctx.fill(); ctx.restore();
      if (age < 1) { ctx.strokeStyle = rgba(col, 0.8 * (1 - age)); ctx.lineWidth = lw * 1.5; ctx.beginPath(); ctx.ellipse(q.x, q.y, (0.17 + 0.5 * age) * q.k, (0.17 + 0.5 * age) * q.k * 0.62, 0, 0, 7); ctx.stroke(); } }
    else flying.push([s, f]);
  });
  if (heat > 0) { // percentage of every zone in the end picture
    const m0 = Math.round(H * 0.03); ctx.save(); ctx.textAlign = 'center'; ctx.globalAlpha = heat; ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = lw * 3;
    ZONES.forEach((z, zi) => { const o = zall[zi]; if (!o) return;
      const pts = zonePoly(z).map(([pu, py]) => P(pu, py, 0)), k0 = P(centroid(z)[0], z.a && z.a[0] === -180 ? HOOP.y + 0.6 : centroid(z)[1], 0).k, fz = Math.max(10, k0 * 0.62), yMax = H - m0 * 0.4, q = visibleCentre(pts, yMax), cutZ = pts.some(v => v.y > yMax); if (cutZ) q.y = Math.min(q.y + (yMax - q.y) * 0.6, yMax - fz * 0.7); // the label sits in the middle of the VISIBLE part of the zone
      ctx.font = `italic ${fz}px "League Gothic Studio Italic", sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText((o.made / o.att * 100).toFixed(0) + '%', q.x, q.y + fz * 0.0);
      ctx.font = `italic ${fz * 0.62}px "League Gothic Studio Italic", sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillText(`(${o.made}/${o.att})`, q.x, q.y + fz * 0.66); });
    ctx.restore();
  }
  // backboard, support, net, rim (drawn before the flying balls so the balls go in front)
  drawHoop(ctx, P, lw, kick);
  for (const [s, f] of flying) {
    const dist = Math.hypot(s.u - HOOP.u, s.y - HOOP.y), apex = 1.0 + dist * 0.2, col = s.made ? '#2fe27b' : '#ff4d4d';
    const pos = ff => { const z = HOOP.z * ff + 4 * apex * ff * (1 - ff)  /* every shot leaves the floor spot of its zone */, mu = s.made ? 0 : (s.j - 0.5) * 0.5; return P(s.u + (HOOP.u + mu - s.u) * ff, s.y + (HOOP.y + mu * 0.6 - s.y) * ff, z); };
    ctx.beginPath(); for (let k = 0; k <= 14; k++) { const q = pos(Math.max(0, f - 0.35) + (f - Math.max(0, f - 0.35)) * k / 14); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = lw * 9; ctx.strokeStyle = rgba(col, 0.85 * (1 - fadeOut)); ctx.lineWidth = lw * 1.8; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
    if (f < 0.35) { const q0 = P(s.u, s.y, 0), a0 = f / 0.35; ctx.strokeStyle = rgba(col, 0.9 * (1 - a0)); ctx.lineWidth = lw * 1.6; ctx.beginPath(); ctx.ellipse(q0.x, q0.y, (0.1 + 0.45 * a0) * q0.k, (0.1 + 0.45 * a0) * q0.k * 0.62, 0, 0, 7); ctx.stroke(); }
    const h = pos(f); ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = lw * 10; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.x, h.y, lw * 2.1, 0, 7); ctx.fill(); ctx.restore();
  }
  if (kick > 0) { const h = P(HOOP.u, HOOP.y, HOOP.z - 0.2), gr = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.k * 1.6); gr.addColorStop(0, `rgba(80,255,150,${0.55 * kick})`); gr.addColorStop(1, 'rgba(80,255,150,0)'); ctx.fillStyle = gr; ctx.fillRect(h.x - h.k * 1.6, h.y - h.k * 1.6, h.k * 3.2, h.k * 3.2); }
  const vg = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(H, W) * 0.45, W / 2, H * 0.52, Math.max(H, W) * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  // header
  const m = Math.round(hs * 0.045), big = Math.round(hs * 0.085), mid = Math.round(hs * 0.04), F = `"League Gothic Studio Italic", sans-serif`;
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  const px = m + (cfg.photo ? Math.round(hs * 0.15) + m * 0.6 : 0);
  if (cfg.photo) { const r = Math.round(hs * 0.075); ctx.save(); ctx.beginPath(); ctx.arc(m + r, m + r, r, 0, 7); ctx.clip(); try { if (cfg.photoContain) { const w = cfg.photo.width, h = cfg.photo.height, sc = Math.min(r * 1.5 / w, r * 1.5 / h); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(m, m, r * 2, r * 2); ctx.drawImage(cfg.photo, m + r - w * sc / 2, m + r - h * sc / 2, w * sc, h * sc); } else ctx.drawImage(cfg.photo, m, m, r * 2, r * 2); } catch (e) { /* not ready */ } ctx.restore(); ctx.strokeStyle = c1; ctx.lineWidth = lw * 2; ctx.beginPath(); ctx.arc(m + r, m + r, r, 0, 7); ctx.stroke(); }
  let nameW = 0;
  { const nm = (cfg.name || '').toUpperCase(), maxW = (portrait ? W - m - px - m : W * 0.37 - px - m * 0.5); let fz = big; ctx.font = `italic ${fz}px ${F}`; const w0 = ctx.measureText(nm).width; if (w0 > maxW) { fz = Math.floor(fz * maxW / w0); ctx.font = `italic ${fz}px ${F}`; } ctx.fillText(nm, px, m + big * 0.85); nameW = ctx.measureText(nm).width; }
  ctx.font = `italic ${mid}px ${F}`; ctx.fillStyle = rgba('#ffffff', 0.8); ctx.globalAlpha = fadeIn; if (S.team && S.team !== cfg.name) ctx.fillText(S.team.toUpperCase(), px, m + big * 0.85 + mid * 1.15); ctx.globalAlpha = 1;
  const cnt = `${madeNow} / ${attNow}  ·  ${attNow ? (madeNow / attNow * 100).toFixed(1) + '%' : '–'}`; // the season's own count
  { ctx.textAlign = 'left'; ctx.globalAlpha = fadeIn; ctx.font = `italic ${Math.round(mid * 1.05)}px ${F}`; ctx.fillStyle = rgba('#ffffff', 0.9); ctx.fillText(cnt, px, m + big * 0.85 + mid * 1.15 + (S.team && S.team !== cfg.name ? mid * 1.15 : 0)); } // landscape: the year stands on the floor, the count sits under the team name
  const cm = seasons.slice(0, si).reduce((a, x) => a + x.made, 0) + madeNow, ca = seasons.slice(0, si).reduce((a, x) => a + x.att, 0) + attNow; // all shots so far over the seasons
  ctx.globalAlpha = 1;
  const sPw = portrait ? 0 : (() => { const per = seasons.length, avail = H - m * 2 - mid * 3.6 - m, rh = Math.min(hs * 0.056, avail / Math.max(1, per)), fs = rh * 0.74; ctx.font = `italic ${fs}px ${F}`; const tw = t => ctx.measureText(t).width, g = fs * 0.45; return Math.max(...seasons.map(x => tw(x.label.slice(0, 4) + '/' + x.label.slice(7) + (x.est ? '*' : '')))) + g + Math.max(...seasons.map(x => tw(`${x.made} / ${x.att}`))) + g + Math.max(...seasons.map(x => tw(x.att ? (x.made / x.att * 100).toFixed(1) + '%' : '–'))) + rh * 0.8; })(); // width of the season box on the right (same measuring as the box itself)
  // meter between the player and the season: slanted glass bar, green = made, red = missed, a badge with the percentage slides along the seam
  { const bh = Math.round(hs * 0.05), seasonL = portrait ? W : W - m - sPw, nameEnd = px + nameW, gapC = (nameEnd + seasonL) / 2, bwL = Math.min(W * 0.36, Math.max(W * 0.2, seasonL - nameEnd - m * 2)), // landscape: the meter's middle line is the middle of the space between the end of the name and the season box (owner 2026-12-07)
    x0 = portrait ? W * 0.09 : gapC - bwL / 2, x1 = portrait ? W * 0.86 : gapC + bwL / 2, bw = x1 - x0, LAB = Math.round(mid * (portrait ? 2.1 : 1.5)), shH = Math.round(LAB * 0.72 + bh * 0.35) /* BEDOBOTT / KIHAGYOTT / ÖSSZESEN are drawn double size (owner 2026-12-07); the percentage badge moves above their row */, y = (portrait ? m + Math.round(hs * 0.15) + bh * 2.9 : Math.round(hs * 0.005) + bh / 2 + bh * 0.95 * 0.95 + lw * 3) + shH /* landscape: the percentage badge's top edge is about 5 px (at 1080p) from the top of the picture */, sk = bh * 0.45, share = ca ? cm / ca : 0.5; // the meter counts ALL shots over the seasons played so far
    const body = (xa, xb) => { ctx.beginPath(); ctx.moveTo(xa + sk, y - bh / 2); ctx.lineTo(xb + sk, y - bh / 2); ctx.lineTo(xb, y + bh / 2); ctx.lineTo(xa, y + bh / 2); ctx.closePath(); };
    ctx.globalAlpha = fadeIn; ctx.textAlign = 'center';
    { const OFF = 20000; ctx.save(); ctx.fillStyle = '#000'; ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = bh * 2.4; ctx.shadowOffsetX = OFF; for (let k = 0; k < 2; k++) ctx.fillRect(x0 - bh * 0.5 - OFF, y - bh * 1.35 - shH, bw + sk + bh, bh * 3.45 + shH); ctx.restore(); } // a soft dark cloud only (the shape itself is cast off-screen), no board
    ctx.shadowColor = 'rgba(0,0,0,.92)'; ctx.shadowBlur = bh * 0.75; ctx.shadowOffsetY = bh * 0.12; // a soft dark shadow lifts the meter (labels, bar, counts) off the background
    body(x0, x1); ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = lw * 1.4; ctx.stroke();
    const mx = x0 + bw * share; // the seam
    if (ca) {
      ctx.save(); body(x0, x1); ctx.clip();
      const gg = ctx.createLinearGradient(0, y - bh / 2, 0, y + bh / 2); gg.addColorStop(0, '#5cf5a0'); gg.addColorStop(0.5, '#1fbf62'); gg.addColorStop(1, '#0e7a3e'); ctx.fillStyle = gg; ctx.fillRect(x0, y - bh / 2, mx - x0 + sk * 0.5, bh);
      const rg = ctx.createLinearGradient(0, y - bh / 2, 0, y + bh / 2); rg.addColorStop(0, '#ff8a8a'); rg.addColorStop(0.5, '#e63b3b'); rg.addColorStop(1, '#8e1c1c'); ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(mx + sk * 0.5 + sk * 0.5, y - bh / 2); ctx.lineTo(x1 + sk, y - bh / 2); ctx.lineTo(x1 + sk, y + bh / 2); ctx.lineTo(mx - sk * 0.5 + sk * 0.5, y + bh / 2); ctx.closePath(); ctx.fill();
      // slow sheen sweeping along the bar + top gloss + 10 % ticks
      const sx = x0 + ((t * 0.18) % 1.4 - 0.2) * bw, sh = ctx.createLinearGradient(sx - bw * 0.08, 0, sx + bw * 0.08, 0); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,.28)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sh; ctx.fillRect(x0, y - bh / 2, bw + sk, bh);
      ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(x0, y - bh / 2, bw + sk, bh * 0.42);
      ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = lw; for (let k = 1; k < 10; k++) { const tx = x0 + bw * k / 10; ctx.beginPath(); ctx.moveTo(tx + sk, y - bh / 2); ctx.lineTo(tx, y + bh / 2); ctx.stroke(); }
      ctx.restore();
      // glow along the seam
      ctx.save(); ctx.shadowColor = 'rgba(255,255,255,.9)'; ctx.shadowBlur = bh * 0.8; ctx.strokeStyle = '#fff'; ctx.lineWidth = lw * 2.4; ctx.beginPath(); ctx.moveTo(mx + sk, y - bh / 2 - lw * 2); ctx.lineTo(mx, y + bh / 2 + lw * 2); ctx.stroke(); ctx.restore();
      // percentage badge riding the seam
      const bwid = bh * 2.5, bhgt = bh * 0.95, bx = Math.min(x1 - bwid / 2, Math.max(x0 + bwid / 2, mx + sk / 2)), by = y - bh / 2 - shH - bhgt * 0.95 - lw * 3;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = bh * 0.4; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(bx - bwid / 2 + sk * 0.4, by); ctx.lineTo(bx + bwid / 2 + sk * 0.4, by); ctx.lineTo(bx + bwid / 2 - sk * 0.4, by + bhgt); ctx.lineTo(bx + bhgt * 0.0 + 0.2 * bwid, by + bhgt); ctx.lineTo(mx + sk / 2, y - bh / 2 - lw * 3); ctx.lineTo(bx - 0.2 * bwid, by + bhgt); ctx.lineTo(bx - bwid / 2 - sk * 0.4, by + bhgt); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#10131c'; ctx.font = `italic ${Math.round(bhgt * 0.9)}px ${F}`; ctx.fillText((share * 100).toFixed(1) + '%', bx, by + bhgt * 0.8);
    } else { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `italic ${Math.round(bh * 0.8)}px ${F}`; ctx.fillText('–', (x0 + x1) / 2, y + bh * 0.28); }
    ctx.font = `italic ${LAB}px ${F}`; ctx.textAlign = 'left'; ctx.fillStyle = '#2fe27b'; ctx.fillText('BEDOBOTT', x0 + sk, y - bh * 0.62);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff6b6b'; ctx.fillText('KIHAGYOTT', x1 + sk, y - bh * 0.62);
    // career under the bar: made (green) · ÖSSZESEN made/attempted · missed (red)
    ctx.font = `italic ${Math.round(mid * 1.5)}px ${F}`; ctx.textAlign = 'left'; ctx.fillStyle = '#2fe27b'; ctx.fillText(String(cm), x0, y + bh * 1.75);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff6b6b'; ctx.fillText(String(ca - cm), x1, y + bh * 1.75);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = `italic ${Math.round(mid * 1.6)}px ${F}`; ctx.fillText(`ÖSSZESEN  ${ca}`, (x0 + x1) / 2, y + bh * 1.7);
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.textAlign = 'left'; ctx.globalAlpha = 1; }
  const ZT = cfg.allComps ? 'ZÓNÁK SZERINT (ALAPSZAKASZ, PLAYOFF, KUPA)' : 'ZÓNÁK SZERINT'; // a player's zone numbers count every series of the season
  // every season's shooting (past = final, current = live, coming = dashes): a column on the right, or at the bottom of a standing picture
  { const cols = portrait ? (seasons.length > 14 ? 3 : seasons.length > 7 ? 2 : 1) : 1, per = Math.ceil(seasons.length / cols);
    const y0 = portrait ? 0 : m, avail = portrait ? hs * 0.5 : H - m * 2 - mid * 3.6 - y0, rh = Math.min(hs * (portrait ? 0.05 : 0.056), avail / Math.max(1, per)), fs = rh * 0.74;
    ctx.font = `italic ${fs}px ${F}`; const tw = t => ctx.measureText(t).width, wL = Math.max(...seasons.map(x => tw(x.label.slice(0, 4) + '/' + x.label.slice(7) + (x.est ? '*' : '')))), wMA = Math.max(...seasons.map(x => tw(`${x.made} / ${x.att}`))), wP = Math.max(...seasons.map(x => tw(x.att ? (x.made / x.att * 100).toFixed(1) + '%' : '–'))), gcol = fs * 0.45, pw = wL + gcol + wMA + gcol + wP; // the columns sit close together (about 20 px at 1080p): more of the court stays visible
    const gapc = fs * 1.6, totW = cols * pw + (cols - 1) * gapc, yTop = portrait ? H - m - mid * 2.6 - per * rh : y0, xLeft = portrait ? (W - totW) / 2 : W - m - pw;
    ctx.fillStyle = 'rgba(0,0,0,.32)'; for (let c = 0; c < cols; c++) { const rowsC = Math.min(per, seasons.length - c * per), xc = xLeft + c * (pw + gapc); ctx.fillRect(xc - rh * 0.4, yTop - rh * 0.3, pw + rh * 0.8, rh * rowsC + rh * 0.5); }
    seasons.forEach((sx, i) => { const c = Math.floor(i / per), xc = xLeft + c * (pw + gapc), x1 = xc + pw, yy = yTop + (i % per) * rh, cur = i === si, done = i < si, ma = cur ? madeNow : sx.made, at = cur ? attNow : sx.att, show = done || cur;
      if (cur) { ctx.fillStyle = rgba(c1, 0.55); ctx.fillRect(xc - rh * 0.4, yy - rh * 0.05, pw + rh * 0.8, rh); }
      ctx.font = `italic ${fs}px ${F}`; ctx.globalAlpha = show ? 1 : 0.4; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(sx.label.slice(0, 4) + '/' + sx.label.slice(7) + (sx.est ? '*' : ''), xc, yy + rh * 0.78);
      ctx.textAlign = 'right'; ctx.fillText(show && at ? `${(ma / at * 100).toFixed(1)}%` : '–', x1, yy + rh * 0.78); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(show ? `${ma} / ${at}` : '', x1 - wP - gcol, yy + rh * 0.78); ctx.globalAlpha = 1; });
    ctx.textAlign = 'left'; }
  // legend + zone caption
  ctx.textAlign = 'left'; ctx.font = `italic ${Math.round(mid * 0.8)}px ${F}`;
  ctx.fillStyle = 'rgba(255,255,255,.6)'; const note = seasons.some(x => x.est), up = note ? mid * 0.85 : 0, NOTE = '*-GAL JELÖLTÜK A BECSÜLT ZÓNATERÜLETES SZEZONOKAT'; // estimated seasons (real totals, the zone spread is estimated)
  if (portrait) { // standing picture: the zone caption in the bottom-left corner, the source in the bottom-right one (never both under the season box)
    ctx.textAlign = 'left'; ctx.fillText(ZT, m, H - m - (note ? mid * 0.85 : 0)); if (note) ctx.fillText(NOTE, m, H - m);
    ctx.textAlign = 'right'; ctx.fillText('FORRÁS: HUNBASKET.HU', W - m, H - m);
  } else { ctx.textAlign = 'right'; const cx = W - m; ctx.fillText(ZT, cx, H - m - mid * 0.85 - up); ctx.fillText('FORRÁS: HUNBASKET.HU', cx, H - m - up); if (note) ctx.fillText(NOTE, cx, H - m); }
  ctx.textAlign = 'left';
}

/** Solid seating bowl round the court (no spectators): stepped rows of seat blocks behind the baseline and along both sidelines, with a team-coloured advertising wall. */
function drawStands(ctx, P, c1, c2, lw, partners) {
  const ROWS = 16, DEP = 0.9, RISE = 0.5, EDGE = 9, BACK = -3.6, SEAT = 0.56; // a tall bowl that fills the picture to the top (owner 2026-12-07: no empty background where the stands used to end)
  const quad = (pts, fill) => { // clipped at the camera's near plane (the long sideline stands run past the camera), seats outside the picture are skipped
    let q = pts.map(([u, y, z]) => ({ u, y, z, ...P(u, y, z) })); const EPS = 0.4;
    if (q.every(v => v.d <= EPS)) return;
    if (q.some(v => v.d <= EPS)) { const o = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (a.d > EPS) o.push(a); if ((a.d > EPS) !== (b.d > EPS)) { const f = (EPS - a.d) / (b.d - a.d), u = a.u + (b.u - a.u) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f; o.push({ u, y, z, ...P(u, y, z) }); } } q = o; }
    const cw = ctx.canvas.width, ch = ctx.canvas.height; if (q.every(v => v.x < 0) || q.every(v => v.x > cw) || q.every(v => v.y < 0) || q.every(v => v.y > ch)) return;
    ctx.beginPath(); q.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  const tone = (k, j) => { const sec = Math.floor(j / 8) % 2, f = 1 - k / (ROWS + 2), v = ((j * 37 + k * 101) % 17) / 17; // a little variation from seat to seat, lighter near the court
    const base = sec ? mix(mix(c2, '#000000', 0.5), c1, 0.09 * f + 0.02) : mix(c2, '#000000', 0.5 + 0.35 * (1 - f)); return mix(base, '#ffffff', 0.025 + 0.05 * v * f); };
  const dark = k => mix(c2, '#000000', 0.75 + 0.2 * (k / ROWS));
  const edgeLine = (a, b, k) => { let p = P(...a), q = P(...b); const EPS = 0.4; if (p.d <= EPS && q.d <= EPS) return; if (p.d <= EPS || q.d <= EPS) { const f = (EPS - p.d) / (q.d - p.d), mid3 = a.map((v, i) => v + (b[i] - v) * f); if (p.d <= EPS) p = P(...mid3); else q = P(...mid3); } ctx.strokeStyle = rgba(mix(c1, '#ffffff', 0.5), 0.16 * (1 - k / ROWS) + 0.04); ctx.lineWidth = Math.max(1, lw * 0.7); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }; // a thin light edge along every row
  // The bowl is ONE closed oval (a racetrack: straight sides along the court, rounded ends), so no row runs off into infinity (owner 2026-12-07).
  const YE = 16, CAPB = 4.5, CAPF = 9; // far straight end, depth of the rounded end behind the baseline / beyond the half-court line
  const loop = []; // inner-edge samples: position + outward unit normal (clockwise from the baseline, right side first)
  const arc = (cy, by, a0, a1) => { const n = 14; for (let i = 0; i <= n; i++) { const f = a0 + (a1 - a0) * i / n, c = Math.cos(f), s = Math.sin(f), nx = c / EDGE, ny = s / by, l = Math.hypot(nx, ny); loop.push({ u: EDGE * c, y: cy + by * s, nu: nx / l, ny: ny / l, brk: i === n }); } };
  const line = (y0, y1, sg) => { const n = Math.max(1, Math.round(Math.abs(y1 - y0) / SEAT / 3)); for (let i = 0; i <= n; i++) loop.push({ u: sg * EDGE, y: y0 + (y1 - y0) * i / n, nu: sg, ny: 0, brk: i === n }); };
  line(BACK, YE, 1); arc(YE, CAPF, 0, Math.PI); line(YE, BACK, -1); arc(BACK, CAPB, Math.PI, 2 * Math.PI);
  const at = (v, d) => [v.u + v.nu * d, v.y + v.ny * d];
  for (let k = ROWS - 1; k >= 0; k--) {
    const z0 = 0.5 + k * RISE, d0 = k * DEP, d1 = d0 + DEP; let j = 0;
    for (let i = 0; i < loop.length - 1; i++) {
      const v = loop[i], w = loop[i + 1]; if (v.brk) continue; // the joint between a straight side and an arc is the same point: skip the zero-length step
      const A0 = at(v, d0), B0 = at(w, d0), A1 = at(v, d1), B1 = at(w, d1), len = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]), m = Math.max(1, Math.round(len / SEAT));
      for (let q = 0; q < m; q++, j++) { // seats along this piece of the ring; an aisle every 12 seats
        if (j % 12 === 11) continue; const f0 = q / m, f1 = (q + 0.92) / m, l = (a, b, f) => a + (b - a) * f;
        const a0 = [l(A0[0], B0[0], f0), l(A0[1], B0[1], f0)], a1 = [l(A0[0], B0[0], f1), l(A0[1], B0[1], f1)], b0 = [l(A1[0], B1[0], f0), l(A1[1], B1[1], f0)], b1 = [l(A1[0], B1[0], f1), l(A1[1], B1[1], f1)];
        quad([[a0[0], a0[1], z0 - RISE], [a1[0], a1[1], z0 - RISE], [a1[0], a1[1], z0], [a0[0], a0[1], z0]], dark(k)); // riser (faces the court)
        quad([[a0[0], a0[1], z0], [a1[0], a1[1], z0], [b1[0], b1[1], z0 + 0.04], [b0[0], b0[1], z0 + 0.04]], tone(k, j));
      }
      edgeLine([A0[0], A0[1], z0], [B0[0], B0[1], z0], k);
    }
  }
  { const hz = ctx.createLinearGradient(0, 0, 0, P(0, BACK, 0).y); hz.addColorStop(0, 'rgba(0,0,0,.42)'); hz.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = hz; ctx.fillRect(0, 0, ctx.canvas.width, P(0, BACK, 0).y); } // the top of the bowl fades into the dark
  if (!partners || !partners.length) for (let i = 0; i < loop.length - 1; i++) { const v = loop[i], w = loop[i + 1]; if (v.brk) continue; quad([[v.u, v.y, 0], [w.u, w.y, 0], [w.u, w.y, 0.55], [v.u, v.y, 0.55]], mix(c2, c1, 0.55)); } // no partner logos: the plain advertising wall in the club colour
}

/** LED advertising boards round the court (baseline + both sidelines) carrying the Hunbasket partner logos, rotating with a cross-fade (a function of time only). */
function drawBoards(ctx, P, t, c1, lw, partners) {
  const EDGE = 9, BACK = -3.6, Y1 = 17, FH = 1.25, PW = 2.6, ROT = 5.5, FADE = 0.7, n = partners.length, K = Math.SQRT1_2; // FH = length of the board's face; it leans back 45° (outwards), so it faces the camera above
  const edges = [{ o: [-EDGE, BACK], d: [1, 0], nrm: [0, -1], len: 2 * EDGE }, { o: [-EDGE, Y1], d: [0, -1], nrm: [-1, 0], len: Y1 - BACK }, { o: [EDGE, BACK], d: [0, 1], nrm: [1, 0], len: Y1 - BACK }];
  let pid = 0;
  edges.forEach((e, ei) => {
    const cnt = Math.max(1, Math.round(e.len / PW)), w = e.len / cnt, pt = (x, f) => P(e.o[0] + e.d[0] * x + e.nrm[0] * f * K, e.o[1] + e.d[1] * x + e.nrm[1] * f * K, f * K); // x along the board, f along the leaning face
    for (let i = 0; i < cnt; i++, pid++) {
      const x0 = i * w, x1 = x0 + w, a = pt(x0, FH), b = pt(x1, FH), c = pt(x1, 0), d = pt(x0, 0);
      ctx.beginPath(); [a, b, c, d].forEach((q, j) => j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fillStyle = '#020307'; ctx.fill(); // black LED board
      const px0 = x0 + w * 0.05, px1 = x1 - w * 0.05, z1 = FH * 0.92, z0 = FH * 0.08, pw = px1 - px0, ph = z1 - z0;
      const ph0 = (t + pid * 0.9) / ROT, k = Math.floor(ph0), f = ph0 - k, fade = Math.max(0, Math.min(1, (f - (1 - FADE / ROT)) / (FADE / ROT))), s = fade * fade * (3 - 2 * fade);
      for (const [kk, al] of [[k, 1 - s], [k + 1, s]]) { if (al <= 0.01) continue; const pr = partners[(pid * 5 + kk) % n], im = pr && pr.img; if (!im || !im.width) continue;
        const sc = Math.min(pw * 0.8 / im.width, ph * 0.72 / im.height) ,  lwM = im.width * sc, lhM = im.height * sc, lx = px0 + (pw - lwM) / 2, lz = z0 + (ph + lhM) / 2, A = pt(lx, lz), B = pt(lx + lwM, lz), C = pt(lx, lz - lhM);
        ctx.save(); ctx.globalAlpha = al; if (pr.dark) { ctx.shadowColor = 'rgba(255,255,255,.95)'; ctx.shadowBlur = 9; } /* a dark logo on the black board gets a white halo */ ctx.setTransform((B.x - A.x) / im.width, (B.y - A.y) / im.width, (C.x - A.x) / im.height, (C.y - A.y) / im.height, A.x, A.y); ctx.drawImage(im, 0, 0); ctx.restore(); }
      ctx.beginPath(); [a, b, c, d].forEach((q, j) => j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.fill(); // dims the whole board: the logos are not too bright
    }
    ctx.save(); ctx.shadowColor = c1; ctx.shadowBlur = lw * 6; ctx.strokeStyle = mix(c1, '#ffffff', 0.45); ctx.lineWidth = lw * 1.6; const s0 = pt(0, FH), s1 = pt(e.len, FH); ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.stroke(); ctx.restore(); // light strip on top of the board
  });
}

/** Pole behind the baseline + arm to the board; drawn BEFORE the team name so the name lies over it and is never cut in two. */
function drawStanchion(ctx, P, lw) {
  const bu = HOOP.u, by = 1.2, line = (a, b, col, w) => { const p = P(...a), q = P(...b); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
  line([bu, -3.7, 0], [bu, -3.7, 3.4], '#6a7080', lw * 7); line([bu, -3.7, 3.4], [bu, by - 0.05, 3.4], '#6a7080', lw * 5); // the pole stands well behind the team name, on the far edge of the apron
}
function drawHoop(ctx, P, lw, kick) {
  const bu = HOOP.u, by = 1.2, zb = 2.9, zt = 3.95, hw = 0.9; // glass 1.8 × 1.05 m, its face at y 1.2 m, rim centre 0.375 m in front of it
  const line = (a, b, col, w) => { const p = P(...a), q = P(...b); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
  // glass: gradient + frame + shooter's square + reflection streaks
  const c = [[-hw, zb], [hw, zb], [hw, zt], [-hw, zt]].map(([du, z]) => P(bu + du, by, z));
  ctx.beginPath(); c.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath();
  const g = ctx.createLinearGradient(c[3].x, c[3].y, c[1].x, c[1].y); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(0.5, 'rgba(190,215,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,.26)');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = lw * 2.2; ctx.lineJoin = 'round'; ctx.stroke();
  const sq = [[-0.295, 3.05], [0.295, 3.05], [0.295, 3.5], [-0.295, 3.5]].map(([du, z]) => P(bu + du, by - 0.01, z));
  ctx.beginPath(); sq.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = lw * 1.6; ctx.stroke();
  ctx.save(); ctx.beginPath(); c.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.clip();
  for (const [a, b] of [[-0.45, -0.15], [0.05, 0.12]]) { const r = [[a, zb], [b, zb], [b + 0.5, zt], [a + 0.5, zt]].map(([du, z]) => P(bu + du, by, z)); ctx.beginPath(); r.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); }
  ctx.restore();
  // rim bracket
  line([bu, by, 3.05], [bu, HOOP.y - 0.23, 3.05], '#d9531a', lw * 3);
  // net: 12 twisted strings + 4 rings, flares and lengthens when a basket drops
  const N = 12, rings = 5, r0 = 0.23, r1 = 0.14 * (1 + 0.3 * kick), len = 0.45 + 0.16 * kick, tw = 0.5;
  const nodeAt = (i, k) => { const f = k / rings, a = (i / N) * 2 * Math.PI + tw * f, r = r0 + (r1 - r0) * f; return P(HOOP.u + Math.sin(a) * r, HOOP.y + Math.cos(a) * r, HOOP.z - len * f); };
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = lw * 0.9;
  for (let i = 0; i < N; i++) { ctx.beginPath(); for (let k = 0; k <= rings; k++) { const q = nodeAt(i, k); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); }
  for (let k = 1; k <= rings; k++) { ctx.beginPath(); for (let i = 0; i <= N; i++) { const q = nodeAt(i % N, k); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); }
  // rim (thick, lit)
  ctx.beginPath(); for (let k = 0; k <= 48; k++) { const a = k / 48 * 2 * Math.PI, q = P(HOOP.u + Math.sin(a) * r0, HOOP.y + Math.cos(a) * r0, HOOP.z); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
  ctx.strokeStyle = '#ff6a1a'; ctx.lineWidth = lw * 3.2; ctx.stroke(); ctx.strokeStyle = 'rgba(255,200,150,.7)'; ctx.lineWidth = lw * 1; ctx.stroke();
}
