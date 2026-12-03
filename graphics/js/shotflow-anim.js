// Shot-flow animation (prototype, owner request 2026-12-03): every shot of a player, season after season, flies from its zone to the hoop
// (made = green, missed = red), zones played from the rim outwards. Pure function of time: drawFrame(ctx, W, H, cfg, t) – same frame for the same t.
// Hunbasket gives shots per ZONE (no coordinates): the dot inside a zone is a stable seeded spread (counts are real, positions are not).
export const HOOP = { u: 0, y: 1.575, z: 3.05 };
export const ZONES = [ // data-order name → polar sector around the hoop (r0..r1 metres, a0..a1 degrees from straight ahead; negative = screen-left); rect = corner boxes
  { n: 'Gyűrű', r: [0.15, 1.2], a: [-180, 180] },
  { n: 'Közeli 2 pontos bal', r: [1.35, 4.0], a: [-100, -28] }, { n: 'Közeli 2 pontos közép', r: [1.35, 4.2], a: [-28, 28] }, { n: 'Közeli 2 pontos jobb', r: [1.35, 4.0], a: [28, 100] },
  { n: 'Távoli 2 pontos bal sarok', rect: [-6.3, -3.4, 0.4, 2.6] }, { n: 'Távoli 2 pontos bal', r: [4.2, 6.4], a: [-80, -26] }, { n: 'Távoli 2 pontos közép', r: [4.3, 6.4], a: [-26, 26] }, { n: 'Távoli 2 pontos jobb', r: [4.2, 6.4], a: [26, 80] }, { n: 'Távoli 2 pontos jobb sarok', rect: [3.4, 6.3, 0.4, 2.6] },
  { n: '3 pontos bal sarok', rect: [-7.1, -6.7, 0.4, 3.0] }, { n: '3 pontos bal', r: [6.95, 8.4], a: [-72, -26] }, { n: '3 pontos közép', r: [7.0, 8.6], a: [-26, 26] }, { n: '3 pontos jobb', r: [6.95, 8.4], a: [26, 72] }, { n: '3 pontos jobb sarok', rect: [6.7, 7.1, 0.4, 3.0] },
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
    const made = shots.filter(x => x.made).length;
    return { label: s.label, shots, made, att: shots.length };
  });
}

export const DEFAULTS = { seasonSec: 7, introSec: 0.7, holdSec: 1.4, flight: 0.62, c1: '#f28c1b', c2: '#1b1d2a', name: '', team: '', photo: null, drift: 1 };
export function timeline(cfg, seasons) {
  const c = { ...DEFAULTS, ...cfg }; let t = 0; const rows = seasons.map(s => { const r = { start: t, play: t + c.introSec, end: t + c.introSec + c.seasonSec + c.holdSec }; t = r.end; return r; });
  return { rows, total: t };
}

// ── camera ──
function camera(W, H, t, drift) {
  const yaw = Math.sin(t * 0.35) * 0.08 * drift, pitch = (47 + Math.sin(t * 0.23) * 2.5 * drift) * Math.PI / 180, d = 13.5, F = H * 1.05;
  const T = { u: 0, y: 4.6, z: 0.6 }, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const C = { u: 0, y: T.y + d * cp, z: d * sp };
  return (u, y, z) => {
    const du = u - T.u, dy = y - T.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const ru = du * cy - dy * sy, ry = du * sy + dy * cy; // yaw drift around the target
    const pu = ru - (C.u - T.u), py = ry + T.y - C.y, pz = z - C.z;
    const depth = -py * cp - pz * sp, up = -py * sp + pz * cp; // forward (0,-cp,-sp), up (0,-sp,cp)
    const k = F / depth; return { x: W / 2 + pu * k, y: H * 0.58 - up * k, k };
  };
}
const mix = (a, b, f) => { const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16)); return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * f).toString(16).padStart(2, '0')).join(''); };
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);

function courtLines() { // polylines in court metres
  const L = [], arc = (r, a0, a1, n = 48, cy = HOOP.y) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [r * Math.sin(a), cy + r * Math.cos(a)]; });
  L.push([[-7.5, 0], [7.5, 0], [7.5, 14], [-7.5, 14], [-7.5, 0]]); // outline
  L.push([[-2.45, 0], [-2.45, 5.8], [2.45, 5.8], [2.45, 0]]); // paint
  L.push(arc(1.8, -180, 180, 40, 5.8)); // free-throw circle
  L.push(arc(1.25, -90, 90, 24)); // restricted area
  const ac = Math.acos(6.6 / 6.75) * 180 / Math.PI; // 3 pt: corners at 6.6 m, arc 6.75
  L.push([[-6.6, 0], [-6.6, HOOP.y + 6.75 * Math.cos((90 - ac) * Math.PI / 180) * 0 + 6.75 * Math.sin(ac * Math.PI / 180) * 0 + 0.9]]);
  const a3 = Math.asin(6.6 / 6.75) * 180 / Math.PI, yc = HOOP.y + 6.75 * Math.cos(a3 * Math.PI / 180);
  L.pop(); L.push([[-6.6, 0], [-6.6, yc]], [[6.6, 0], [6.6, yc]], arc(6.75, -a3, a3, 64));
  return L;
}
const LINES = courtLines();

export function drawFrame(ctx, W, H, cfg0, t, seasons) {
  const cfg = { ...DEFAULTS, ...cfg0 }, tl = timeline(cfg, seasons), P = camera(W, H, t, cfg.drift);
  ctx.clearRect(0, 0, W, H);
  // background
  const bg = ctx.createRadialGradient(W / 2, H * 0.35, H * 0.1, W / 2, H * 0.5, H * 0.95); bg.addColorStop(0, mix(cfg.c2, cfg.c1, 0.22)); bg.addColorStop(1, mix(cfg.c2, '#000000', 0.55));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // floor
  const quad = [[-7.5, 0], [7.5, 0], [7.5, 14], [-7.5, 14]].map(([u, y]) => P(u, y, 0));
  ctx.beginPath(); quad.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath();
  const fl = ctx.createLinearGradient(0, quad[0].y, 0, quad[3].y); fl.addColorStop(0, mix(cfg.c2, cfg.c1, 0.5)); fl.addColorStop(1, mix(cfg.c2, '#000000', 0.25));
  ctx.fillStyle = fl; ctx.fill();
  // paint area tint
  const pa = [[-2.45, 0], [2.45, 0], [2.45, 5.8], [-2.45, 5.8]].map(([u, y]) => P(u, y, 0));
  ctx.beginPath(); pa.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fillStyle = rgba(cfg.c1, 0.28); ctx.fill();
  const lw = Math.max(1.5, H / 420);
  for (const pass of [0, 1]) for (const l of LINES) {
    ctx.beginPath(); l.forEach(([u, y], i) => { const q = P(u, y, 0); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.lineJoin = 'round'; ctx.strokeStyle = pass ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.18)'; ctx.lineWidth = pass ? lw : lw * 4.5; ctx.stroke();
  }
  // which season is on
  let si = tl.rows.findIndex(r => t < r.end); if (si < 0) si = seasons.length - 1;
  const S = seasons[si], row = tl.rows[si], n = S.att, tp = t - row.play, gap = cfg.seasonSec / Math.max(1, n);
  const fadeOut = ease((t - (row.end - 0.5)) / 0.5) * (si < seasons.length - 1 ? 1 : 0), fadeIn = ease((t - row.start) / 0.4);
  // landed dots, then flying arcs
  const flying = [];
  let madeNow = 0, attNow = 0;
  S.shots.forEach((s, i) => {
    const t0 = i * gap, el = tp - t0; if (el < 0) return;
    const f = el / cfg.flight;
    if (f >= 1) { attNow++; if (s.made) madeNow++; const q = P(s.u, s.y, 0); const col = s.made ? '#2fe27b' : '#ff4d4d', age = Math.min(1, (el - cfg.flight) / 0.5);
      ctx.fillStyle = rgba(col, (0.5 + 0.35 * (1 - age)) * (1 - fadeOut)); ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.17 * q.k, 0.17 * q.k * 0.62, 0, 0, 7); ctx.fill(); }
    else flying.push([s, f]);
  });
  const hoopP = P(HOOP.u, HOOP.y, HOOP.z);
  for (const [s, f] of flying) {
    const dist = Math.hypot(s.u - HOOP.u, s.y - HOOP.y), apex = 0.7 + dist * 0.17, col = s.made ? '#2fe27b' : '#ff4d4d';
    const pos = ff => { const z = 2.0 + (HOOP.z - 2.0) * ff + 4 * apex * ff * (1 - ff), mu = s.made ? 0 : (s.j - 0.5) * 0.5; return P(s.u + (HOOP.u + mu - s.u) * ff, s.y + (HOOP.y + mu * 0.6 - s.y) * ff, z); };
    ctx.beginPath(); for (let k = 0; k <= 14; k++) { const q = pos(Math.max(0, f - 0.35) + (f - Math.max(0, f - 0.35)) * k / 14); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
    ctx.strokeStyle = rgba(col, 0.75 * (1 - fadeOut)); ctx.lineWidth = lw * 1.6; ctx.lineCap = 'round'; ctx.stroke();
    const h = pos(f); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.x, h.y, lw * 1.8, 0, 7); ctx.fill();
  }
  // hoop + backboard
  const bb = [[-0.9, -0.15, 2.9], [0.9, -0.15, 2.9], [0.9, -0.15, 3.95], [-0.9, -0.15, 3.95]].map(p => P(HOOP.u + p[0], 0 + p[1] + 0.9, p[2]));
  ctx.beginPath(); bb.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath(); for (let k = 0; k <= 36; k++) { const a = k / 36 * 2 * Math.PI, q = P(HOOP.u + Math.sin(a) * 0.23, HOOP.y + Math.cos(a) * 0.23, HOOP.z); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
  ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = lw * 2.2; ctx.stroke();
  // header
  const m = Math.round(H * 0.045), big = Math.round(H * 0.085), mid = Math.round(H * 0.04);
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  const px = m + (cfg.photo ? Math.round(H * 0.15) + m * 0.6 : 0);
  if (cfg.photo) { const r = Math.round(H * 0.075); ctx.save(); ctx.beginPath(); ctx.arc(m + r, m + r, r, 0, 7); ctx.clip(); try { ctx.drawImage(cfg.photo, m, m, r * 2, r * 2); } catch (e) { /* not ready */ } ctx.restore(); ctx.strokeStyle = cfg.c1; ctx.lineWidth = lw * 2; ctx.beginPath(); ctx.arc(m + r, m + r, r, 0, 7); ctx.stroke(); }
  ctx.font = `italic ${big}px "League Gothic Studio Italic", sans-serif`; ctx.fillText((cfg.name || '').toUpperCase(), px, m + big * 0.85);
  ctx.font = `italic ${mid}px "League Gothic Studio Italic", sans-serif`; ctx.fillStyle = rgba('#ffffff', 0.8); ctx.fillText((cfg.team || '').toUpperCase(), px, m + big * 0.85 + mid * 1.15);
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.globalAlpha = fadeIn; ctx.font = `italic ${Math.round(big * 1.35)}px "League Gothic Studio Italic", sans-serif`; ctx.fillText(S.label, W - m, m + big * 1.1);
  ctx.font = `italic ${mid * 1.15}px "League Gothic Studio Italic", sans-serif`; ctx.fillStyle = rgba('#ffffff', 0.9);
  const pct = attNow ? (madeNow / attNow * 100).toFixed(1) : '–';
  ctx.fillText(`${madeNow} / ${attNow}  ·  ${pct}%`, W - m, m + big * 1.1 + mid * 1.5); ctx.globalAlpha = 1;
  // legend
  ctx.textAlign = 'left'; ctx.font = `italic ${Math.round(mid * 0.8)}px "League Gothic Studio Italic", sans-serif`;
  [['#2fe27b', 'TALÁLAT'], ['#ff4d4d', 'KIHAGYOTT']].forEach(([c, tx], i) => { const x = m + i * mid * 5.2, y = H - m; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + mid * 0.3, y - mid * 0.3, mid * 0.28, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(tx, x + mid * 0.8, y); });
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillText('ZÓNÁK SZERINT · FORRÁS: HUNBASKET', W - m, H - m); ctx.textAlign = 'left';
}
