// Webshop insert (title plate + QR code + a phone that shows a slideshow of photos and short videos): the timeline.
// Pure functions of time (no DOM, no clock): the same t always gives the same picture, so the preview, the video export and the tests agree.
// Phases of one loop: plate + QR slide in → the phone arrives → every slide (cross-fade) → the phone leaves → plate + QR fade out.
// A slide is a photo { src, name } or a video { kind: 'video', vid, name, vdur }; `dur` (optional) is the operator's own seconds for that slide.
// The whole loop can be given a fixed length (cfg.total): the slides' times are then scaled to fill exactly that.

export const WEBSHOP_DEFAULTS = {
  title: { mode: 'text', line1: 'HUNBASKET', line2: 'WEBSHOP', c1: '#a3191f', c2: '#0b6b3a', image: null, icon: null },
  qr: { image: null },
  photos: [], // the slides, in order: [{ src, name, dur? }] photos, [{ kind: 'video', vid, name, vdur, dur? }] videos
  hold: 2, // seconds per photo (unless the slide has its own)
  videoMax: 0, // a video plays at most this many seconds (0 = its whole length, the default: the phone leaves only when the video has ended)
  total: 0, // length of the whole loop in seconds; 0 = automatic (the sum of the parts)
  fade: 0.4, // cross-fade seconds between slides
  tilt: true, // the phone sways a little while it shows a slide
  swayKind: 'tilt', swayAngle: 25, swayPeriod: 4, // what the sway is: 'tilt' (the old small in-plane rock) | 'yaw' (a constant swing about its own vertical axis, like the come-in / go-out): amplitude in degrees (0–80, so the screen always faces the camera) and seconds per full back-and-forth (1–20)
  turnIn: 1.2, turnOut: 0.9, // the phone's tempo: seconds it takes to come in / to go out (0.3–5)
  spinAngle: 75, spinDir: 'left', // 'spin': how far it swings in degrees (0 = none, up to 360) and which edge is nearer at the start ('left' | 'right'); it swings back the same way when it leaves
  motion: 'spin', // how the phone arrives / leaves: 'spin' (a real turn about its own vertical axis, in place, with perspective and thickness – owner 2026-12-03) | 'side' (the old squeeze-in from the side, like the first sample) | 'slide' (slides up from below the picture edge)
  outW: 1920, outH: 1080, // the size of the whole output picture in px (see OUT_PRESETS)
  x: 244, y: 165, scale: 100, // column centre x, top of the plate (px of 1920×1080), size of everything in %
  // size of each object in px, width and height SEPARATELY (the column re-stacks itself); the defaults are the sample's sizes
  plateW: 343, plateH: 115, qrW: 177, qrH: 175, phoneW: 238, phoneH: 476,
  // inside colour of the boxes (hex) and its opacity in % (0 = transparent)
  plateBg: '#ffffff', plateBgA: 100, qrBg: '#ffffff', qrBgA: 100, screenBg: '#6b6f78', screenBgA: 100,
  plateDy: 0, qrDy: 0, phoneDy: 0, // each part's own vertical shift in px (down is +), on top of the stacked column; there is no x shift: the parts share the column's centre line
  plateLock: false, qrLock: false, phoneLock: false, // 'proportional' tick per object: changing its width or height scales the other one with it (the editor only; not used by the drawing)
  plateShow: true, qrShow: true, phoneShow: true, // hide an object altogether (owner 2026-12-01); a hidden object keeps its slot, nothing else moves
  plateOn: 0, plateOff: 0, qrOn: 0, qrOff: 0, // seconds from the start of the loop when the plate / the QR tile appears and when it goes again (0 = as before: from the start / until the end of the loop); the phone has no timer
  qrCap: false, qrCapText: '', qrCapColor: '#000000', qrCapShadow: false, qrCapShadowColor: '#000000', // optional caption line under the QR code (off by default)
  plateBorder: true, qrBorder: true, // the thin gold edge of the plate / QR tile
  bg: 'transparent', // background of the video export: transparent (VP9 WebM with alpha, for OBS) | magenta | green (key colours)
};

/** The output picture (owner 2026-12-01: "the 1920 × 1080 should be changeable – 4:5, 9:16 …", for both insert pages). The default is the broadcast picture. */
export const OUT_PRESETS = [
  { id: '16:9', w: 1920, h: 1080, label: '16:9 fekvő – 1920 × 1080 (alap)' },
  { id: '9:16', w: 1080, h: 1920, label: '9:16 álló (Reels / Story) – 1080 × 1920' },
  { id: '4:5', w: 1080, h: 1350, label: '4:5 álló – 1080 × 1350' },
  { id: '1:1', w: 1080, h: 1080, label: '1:1 négyzet – 1080 × 1080' },
  { id: '4:3', w: 1440, h: 1080, label: '4:3 fekvő – 1440 × 1080' },
  { id: '3:4', w: 1080, h: 1440, label: '3:4 álló – 1080 × 1440' },
];
/** Width and height of the output picture in px: a silly / missing number = the default, limited to 200–4096, always even (video encoders need even sizes). */
export function outSize(cfg) {
  const f = (v, d) => { v = Math.round(+v); if (!(v > 0)) return d; v = Math.max(200, Math.min(4096, v)); return v - (v % 2); };
  return { w: f(cfg && cfg.outW, 1920), h: f(cfg && cfg.outH, 1080) };
}
export const SLIDE_DIST = 700; // px the phone travels below its place when it is off screen (motion 'slide')
export const T = { plateIn: 0.5, qrIn: 0.5, qrDelay: 0.3, phoneIn: 1.2, phoneDelay: 0.8, phoneOut: 0.9, plateOut: 0.4, tail: 0.7 };
/** Seconds of one loop that are not slides (the plate / QR / phone coming and going). */
export const OVERHEAD = T.phoneDelay + T.phoneIn + T.phoneOut + T.plateOut + T.tail;
/** Seconds the phone takes to come in / to go out: the operator's tempo (cfg.turnIn / cfg.turnOut), else the sample's 1.2 / 0.9; limited to 0.3–5 s. */
export function phoneTimes(cfg) {
  const f = (v, d) => (+v > 0 ? Math.max(0.3, Math.min(5, +v)) : d);
  return { inS: f(cfg && cfg.turnIn, T.phoneIn), outS: f(cfg && cfg.turnOut, T.phoneOut) };
}
/** Seconds of one loop that are not slides, for this config (the phone's tempo is part of it). */
export const overheadOf = cfg => { const { inS, outS } = phoneTimes(cfg); return T.phoneDelay + inS + outS + T.plateOut + T.tail; };
export const MIN_SLIDE = 0.3;

const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOut = x => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOut = x => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

/** Number of slide slots (an empty slideshow still shows the phone with a blank screen for one hold). */
export const slots = cfg => Math.max(1, (cfg.photos || []).length);

/** Seconds a slide would run on its own: the operator's number, else a photo's hold / a video's own length (at most videoMax). */
export function baseSeconds(p, cfg) {
  const own = +(p && p.dur);
  if (own > 0) return Math.max(MIN_SLIDE, own);
  if (p && p.kind === 'video') { const cap = +cfg.videoMax > 0 ? +cfg.videoMax : Infinity; return Math.max(MIN_SLIDE, Math.min(+p.vdur > 0 ? +p.vdur : (cap < Infinity ? cap : 6), cap)); }
  return Math.max(0.5, +cfg.hold || 2);
}

/** Phase boundaries in seconds (+ the total loop length, + whether a requested total length fits at all). */
export function timeline(cfg) {
  const list = cfg.photos && cfg.photos.length ? cfg.photos : [{}];
  const base = list.map(p => baseSeconds(p, cfg)), sum = base.reduce((a, b) => a + b, 0), want = +cfg.total;
  let durs = base, fits = true;
  if (want > 0) { // fixed total: the slides share what is left after the plate / phone coming and going
    const room = want - overheadOf(cfg);
    fits = room >= MIN_SLIDE * list.length - 1e-9;
    // a video keeps its own length (the phone must not leave before it has ended): the photos (and slides with their own seconds) share the rest.
    // Only when they cannot (no photos, or too little time left for them) is everything scaled in proportion.
    const fixed = list.map(p => !!(p && p.kind === 'video' && !(+p.dur > 0))), fixedSum = base.reduce((a, b, i) => a + (fixed[i] ? b : 0), 0), flexSum = sum - fixedSum, nFlex = fixed.filter(f => !f).length;
    if (nFlex && room - fixedSum >= MIN_SLIDE * nFlex) { const k = (room - fixedSum) / flexSum; durs = base.map((b, i) => (fixed[i] ? b : Math.max(MIN_SLIDE, b * k))); }
    else { const k = room / sum; durs = base.map(b => Math.max(MIN_SLIDE, b * k)); }
  }
  const starts = []; let acc = 0; for (const d of durs) { starts.push(acc); acc += d; }
  const { inS, outS } = phoneTimes(cfg);
  const phoneStart = T.phoneDelay, showStart = phoneStart + inS, showEnd = showStart + acc, outEnd = showEnd + outS;
  return { hold: Math.max(0.5, +cfg.hold || 2), durs, starts, phoneStart, showStart, showEnd, outEnd, inS, outS, total: outEnd + T.plateOut + T.tail, fits, minTotal: overheadOf(cfg) + MIN_SLIDE * list.length };
}

/**
 * What is on screen at time t (the loop repeats after `total`).
 * plate {a, dx}, qr {a, dy}, phone {a, ang (rad, 0 = front), dx, dy, sway (rad)},
 * photo {i, j, mix, li, lj}: slide i fades into slide j (mix 0..1); li / lj = seconds into slide i / j (what a video has to show; lj is 0: the next slide starts when it is fully in).
 */
export function stateAt(tRaw, cfg) {
  const tl = timeline(cfg), t = ((tRaw % tl.total) + tl.total) % tl.total;
  // plate / QR tile: they come in at their own 'on' second (default the start of the loop) and fade out from their own 'off' second (default the natural end)
  const win = key => { const on = Math.max(0, +cfg[key + 'On'] || 0), off = +cfg[key + 'Off'] > 0 ? +cfg[key + 'Off'] : tl.outEnd; return { on, out: 1 - clamp01((t - off) / T.plateOut) }; };
  const wp = win('plate'), wq = win('qr');
  const plateIn = easeOut((t - wp.on) / T.plateIn), qrIn = easeOut((t - wq.on - T.qrDelay) / T.qrIn);
  const enter = easeOut((t - tl.phoneStart) / tl.inS), leave = easeInOut((t - tl.showEnd) / tl.outS);
  // 'rotate': the phone arrives edge-on, shows its back first (angle 200° → 0°) and leaves by turning away again (0° → -150°)
  // 'slide': it stays front-on, rises from below the picture edge and sinks back the same way
  const mode = cfg.motion === 'slide' ? 'slide' : cfg.motion === 'side' ? 'side' : 'spin'; // an old saved 'rotate' is the new spin
  const slide = mode === 'slide';
  // spin: the phone swings about its own vertical axis by the chosen angle (default 75°, never a full turn unless the operator asks for it) while it fades / grows in and swings back the same way when it leaves; it never moves sideways
  const su = clamp01((t - tl.phoneStart) / tl.inS), sv = clamp01((t - tl.showEnd) / tl.outS);
  const spinA = Number.isFinite(+cfg.spinAngle) && cfg.spinAngle !== '' && cfg.spinAngle !== null ? Math.max(0, Math.min(360, +cfg.spinAngle)) : 75, spinS = cfg.spinDir === 'right' ? -1 : 1;
  const ang = slide ? 0 : mode === 'spin' ? spinS * spinA * ((1 - easeOut(su)) + easeInOut(sv)) * Math.PI / 180 : (200 * (1 - enter) - 150 * leave) * Math.PI / 180;
  const visible = t >= tl.phoneStart && t < tl.outEnd;
  const swaying = cfg.tilt !== false && t >= tl.showStart && t < tl.showEnd, yawKind = cfg.swayKind === 'yaw';
  const sway = swaying && !yawKind ? Math.sin((t - tl.showStart) * 1.3) * 0.035 : 0;
  // constant swing about the phone's own vertical axis while the slides run: it starts and ends at 0° (smooth 0.8 s ramps), so it joins the come-in and the go-out without a jump
  const yawA = Math.max(0, Math.min(80, Number.isFinite(+cfg.swayAngle) && cfg.swayAngle !== '' && cfg.swayAngle !== null ? +cfg.swayAngle : 25)), yawP = Math.max(1, Math.min(20, +cfg.swayPeriod > 0 ? +cfg.swayPeriod : 4));
  const yaw = swaying && yawKind ? yawA * Math.sin(2 * Math.PI * (t - tl.showStart) / yawP) * easeInOut(clamp01((t - tl.showStart) / 0.8)) * easeInOut(clamp01((tl.showEnd - t) / 0.8)) * Math.PI / 180 : 0;
  const n = tl.durs.length, ts = Math.max(0, Math.min(t, tl.showEnd) - tl.showStart);
  let i = 0;
  while (i + 1 < n && ts >= tl.starts[i + 1]) i++; // before the show starts: the first slide; after it: the last one
  const into = ts - tl.starts[i], dur = tl.durs[i];
  const j = i + 1 < n ? i + 1 : i; // the last slide does not fade into anything
  const fade = Math.min(Math.max(0.05, +cfg.fade || 0), dur / 2, tl.durs[j] / 2);
  const mix = j === i || t >= tl.showEnd ? 0 : clamp01((into - (dur - fade)) / fade);
  return {
    t, total: tl.total,
    plate: { a: wp.out * plateIn, dx: -(1 - plateIn) * 260 },
    qr: { a: wq.out * qrIn, dy: -(1 - qrIn) * 40 },
    phone: mode === 'spin'
      ? { a: visible ? Math.min(clamp01(su / 0.2), 1 - clamp01((sv - 0.6) / 0.4)) : 0, ang: ang + yaw, yaw, dx: 0, dy: 0, sway, sc: (0.8 + 0.2 * easeOut(clamp01(su * 1.6))) * (1 - 0.2 * sv * sv) }
      : { a: visible ? 1 : 0, ang: ang + yaw, yaw, dx: slide ? 0 : -(1 - enter) * 230 - leave * 230, dy: slide ? ((1 - enter) + leave) * slideDist(cfg) : 0, sway },
    photo: { i, j, mix, li: Math.max(0, Math.min(into, dur - 0.004)), lj: 0 }, // li stops just before the slide's end: after the last slide a video holds its last frame (never wraps back to its first one) // lj: the next slide waits on its first frame while it fades in and starts playing when it becomes the current slide – no jump back
  };
}

/** How far (px) the phone sinks / rises when it slides in or out: at least the sample's 700, more on a taller picture so that it is really out of the picture. */
export function slideDist(cfg) { const L = columnLayout(cfg); return Math.max(SLIDE_DIST, outSize(cfg).h - (L.phoneCy - L.phone.h / 2) + 40); }
/** The default size (px) of each object: the sample's. */
export const BASE = { plate: [343, 115], qr: [177, 175], phone: [238, 476] };
/** Size of an object in px, width and height each on its own (a missing / silly number = the default, limited to 20–1500 px). */
export function objSize(cfg, name) {
  const [bw, bh] = BASE[name], f = (v, d) => Math.max(20, Math.min(1500, +v > 0 ? +v : d));
  return { w: f(cfg[name + 'W'], bw), h: f(cfg[name + 'H'], bh) };
}
/** Where the three parts of the column sit (px, before the overall scale): each has its own width and height, the column stacks itself with the gaps of the sample. */
export function columnLayout(cfg) {
  const pl = objSize(cfg, 'plate'), qr = objSize(cfg, 'qr'), ph = objSize(cfg, 'phone'), top = +cfg.y, dy = k => Math.max(-2000, Math.min(2000, +cfg[k + 'Dy'] || 0));
  const qrTop = top + pl.h + 18, phoneTop = qrTop + qr.h + 57; // the stack itself ignores the shifts, so moving one part never moves another
  return { plate: pl, qr, phone: ph, plateTop: top + dy('plate'), qrTop: qrTop + dy('qr'), phoneCy: phoneTop + ph.h / 2 + dy('phone') };
}
/** Settings saved by an earlier version (one % per object) → the same sizes in px. */
export function migrateSizes(s) {
  if (!s || typeof s !== 'object') return s;
  for (const [name, key] of [['plate', 'sPlate'], ['qr', 'sQr'], ['phone', 'sPhone']]) {
    if (s[key] !== undefined) { const k = Math.max(0.2, Math.min(3, (+s[key] || 100) / 100)); if (s[name + 'W'] === undefined) { s[name + 'W'] = Math.round(BASE[name][0] * k); s[name + 'H'] = Math.round(BASE[name][1] * k); } delete s[key]; }
  }
  return s;
}
/** Optional caption line under a QR code (owner 2026-12-14, both insert pages; off by default). `on` = the tick, `text` = the line (a short link, e.g. hunbasket.hu/shop).
 *  Returns { text, capH }: capH = height in px of the band at the bottom of the QR tile / panel (0 = no caption: nothing changes); the QR picture then fits above that band. */
export function captionSplit(on, text, h) {
  const t = String(text || '').trim();
  if (!on || !t) return { text: '', capH: 0 };
  return { text: t, capH: Math.round(Math.max(16, Math.min(90, h * 0.2))) };
}
/** Sets / clears the caption's drop shadow on a 2D context (call before fillText, then restoreCaptionShadow). Shadow = its own hex colour, offset and blur scale with the text size `px`. */
export function applyCaptionShadow(ctx, cfg, px, hexOf) {
  if (!cfg.qrCapShadow) return;
  ctx.shadowColor = hexOf(cfg.qrCapShadowColor) || '#000000'; ctx.shadowBlur = px * 0.12; ctx.shadowOffsetX = ctx.shadowOffsetY = px * 0.06;
}
/** '#abc' / 'abc' / '#aabbcc' → '#aabbcc' (lower case); anything else → null (used by the typed hex fields of both insert pages). */
export function normHex(s) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim()); if (!m) return null;
  let h = m[1].toLowerCase(); if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return '#' + h;
}
/** Hex colour + opacity in % → css rgba(); a silly colour counts as white. */
export function rgba(hex, pct) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim()), n = m ? parseInt(m[1], 16) : 0xffffff;
  const a = Math.max(0, Math.min(100, pct === undefined || pct === '' || !Number.isFinite(+pct) ? 100 : +pct)) / 100;
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}

/**
 * Where a photo / video of natural size nw × nh is drawn inside a screen box (x, y, w, h), by the slide's own settings:
 * fit 'cover' (default: fills the screen, the overflow is cropped) or 'contain' (the whole picture, bars where it is narrower),
 * zoom in % (100 = as fitted), ox / oy = shift in % of the screen's width / height. Returns [x, y, width, height].
 */
export function slideFit(nw, nh, x, y, w, h, p = {}) {
  const z = (+p.zoom > 0 ? Math.max(10, Math.min(500, +p.zoom)) : 100) / 100;
  const k = (p.fit === 'contain' ? Math.min : Math.max)(w / nw, h / nh) * z, iw = nw * k, ih = nh * k;
  const cl = v => Math.max(-100, Math.min(100, +v || 0));
  return [x + (w - iw) / 2 + cl(p.ox) / 100 * w, y + (h - ih) / 2 + cl(p.oy) / 100 * h, iw, ih];
}
