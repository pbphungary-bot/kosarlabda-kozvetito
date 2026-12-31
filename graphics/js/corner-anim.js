// Corner insert (headline bar + a panel with a picture / QR code / video, in one corner of the picture): the timeline and the geometry.
// Modelled on the owner's sample (2026-11-30): the headline bar wipes in, then the panel unrolls out of it downward, it holds, then the panel
// rolls back up and the headline wipes out. Pure functions of time (no DOM, no clock): the same t always gives the same picture, so the preview,
// the video export and the tests agree. The Webshop insert (graphics/webshop.html) is LOCKED and is not touched; only its `rgba` helper is reused.
import { rgba, normHex, outSize, OUT_PRESETS } from './webshop-anim.js';
export { rgba, normHex, outSize, OUT_PRESETS };

export const W = 1920, H = 1080; // the default output picture; the real size is `outSize(cfg)`
export const CORNER_DEFAULTS = {
  outW: 1920, outH: 1080, // the size of the whole output picture in px (see OUT_PRESETS)
  corner: 'bl', // bl | br | tl | tr: which corner of the picture the box sits in
  from: 'left', // the side it comes in from: one of the two screen edges next to the corner (see FROM_OF)
  free: false, cx: null, cy: null, // (null = the middle of the picture, whatever its size) free placement (owner 2026-12-01): when true the box is put by the px position (cx, cy) of its MIDDLE point instead of a corner; it can then come in from any of the four edges
  mx: 40, my: 40, // distance of the box from the two edges of its corner, px
  w: 300, hh: 70, bh: 300, pad: 8, radius: 0, // box width, headline bar height, panel area height (px), frame thickness around the panel, corner radius
  title: { mode: 'text', line1: 'FEDEZD FEL', line2: 'HUNBASKET WEBSHOP', c1: '#ffffff', c2: '#ffffff', s1: {}, s2: {}, image: null }, // s1 / s2: the look of each line (textstyle.js)
  qrCap: false, qrCapText: '', qrCapColor: '#000000', qrCapSt: {}, // caption look: size %, font, spacing, outline, shadow (textstyle.js)
  // optional caption line under the QR code(s) (off by default)
  xqr: false, qh: 170, order: 'auto', // optional EXTRA QR code between the headline and the picture / video (owner 2026-12-01), its height in px; order: where the text sits – 'auto' (at the bottom when the box comes in from the top, else on top) | 'first' (text on top) | 'last' (text at the bottom)
  content: { kind: 'qr', qrImage: null, xqrImage: null, xurl: '', image: null, url: '', vid: null, vdur: 0, name: '', fit: 'contain', zoom: 100, ox: 0, oy: 0 }, // kind: qr | image | video; fit / zoom % / ox, oy (shift in % of the panel's width / height) place the picture or video inside its panel exactly like the Webshop's phone screen (slideFit)
  fill: { mode: 'solid', c1: '#1c2bb8', c2: '#0a1157', angle: 90 }, // the box colour: solid, or a linear gradient c1 → c2 (angle in css degrees: 0 = to the top, 90 = to the right, 180 = to the bottom)
  fillA: 100, // opacity of the box colour, %
  panelBg: '#ffffff', panelBgA: 100, // the panel behind the picture / QR code / video
  mediaA: 100, mediaKey: false, mediaKeyT: 95, // the picture / QR / video itself (owner 2026-12-31): its opacity %, and "white part transparent" (sensitivity %: from how white a pixel counts as white)
  qrQuiet: 2, // white border around a QR code made from a link, in QR modules (0 = none: the code runs to the edge of its panel, owner 2026-12-31)
  xqrA: 100, xqrKey: false, xqrKeyT: 95, // the same for the extra QR code
  xqrBg: null, xqrBgA: null, // the extra QR panel's OWN background colour / opacity % (owner 2026-12-31); null = the same as panelBg / panelBgA (the old look)
  scale: 100, // the size of the whole box in % (about its corner); w / hh / bh / pad / radius all scale, the margins do not
  hold: 0, // seconds the open box stays; 0 = automatic (a video: its whole length, otherwise 6 s)
  bg: 'transparent', // background of the video export: transparent (VP9 WebM with alpha, for OBS) | magenta | green (key colours)
};

/** The two screen edges next to each corner: the box can come in from either. */
export const FROM_OF = { bl: ['left', 'bottom'], br: ['right', 'bottom'], tl: ['left', 'top'], tr: ['right', 'top'] };
export const CORNERS = Object.keys(FROM_OF);
export const SIDES = ['left', 'right', 'top', 'bottom'];
/** The sides the box can come in from: the two edges next to its corner, or any of the four edges when it is placed freely. */
export const sidesFor = cfg => (cfg.free ? SIDES : FROM_OF[FROM_OF[cfg.corner] ? cfg.corner : 'bl']);
/** A corner / side that does not exist or does not belong together falls back to the first sensible one. */
export function fixPlacement(cfg) {
  const corner = FROM_OF[cfg.corner] ? cfg.corner : 'bl', ok = sidesFor({ ...cfg, corner });
  return { corner, from: ok.includes(cfg.from) ? cfg.from : ok[0], free: !!cfg.free };
}

export const T = { wipeIn: 0.5, unroll: 0.45, rollUp: 0.4, wipeOut: 0.45, tail: 0.5 };
export const TRAVEL = 60; // px the box drifts in from its edge while the headline wipes in
const clamp01 = x => Math.max(0, Math.min(1, x));
export const easeOut = x => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOut = x => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

/** Start and end point of a css-style linear gradient (angle in degrees, 0 = to the top, 90 = to the right) across the rectangle (x, y, w, h). */
export function gradientLine(x, y, w, h, angleDeg) {
  const a = (+angleDeg || 0) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), len = Math.abs(w * s) + Math.abs(h * c), cx = x + w / 2, cy = y + h / 2;
  return [cx - s * len / 2, cy + c * len / 2, cx + s * len / 2, cy - c * len / 2];
}

/** Seconds the open box stays: the operator's number, else a video's whole length, else 6 s. */
export function holdSeconds(cfg) {
  const own = +cfg.hold; if (own > 0) return Math.max(0.5, own);
  const c = cfg.content || {}; return c.kind === 'video' && +c.vdur > 0 ? Math.max(0.5, +c.vdur) : 6;
}
/** Phase boundaries in seconds and the total loop length. */
export function timeline(cfg) {
  const hold = holdSeconds(cfg), wipeEnd = T.wipeIn, showStart = wipeEnd + T.unroll, showEnd = showStart + hold, rollEnd = showEnd + T.rollUp, outEnd = rollEnd + T.wipeOut;
  return { hold, wipeEnd, showStart, showEnd, rollEnd, outEnd, total: outEnd + T.tail };
}
/**
 * What is on screen at time t (the loop repeats after `total`): wipe 0..1 (how much of the headline bar is revealed, from the side it comes in from),
 * unroll 0..1 (how far the panel has unrolled below the headline), slide 0..1 (1 = still outside, the box drifts in from its edge), li = seconds into
 * the open phase (what a video has to show: its first frame until the box is open, then it plays, after its end the last frame stays).
 */
export function stateAt(tRaw, cfg) {
  const tl = timeline(cfg), t = ((tRaw % tl.total) + tl.total) % tl.total;
  const wipe = t < tl.showEnd ? easeOut(t / T.wipeIn) : 1 - easeInOut((t - tl.rollEnd) / T.wipeOut);
  const unroll = t < tl.showEnd ? easeInOut((t - tl.wipeEnd) / T.unroll) : 1 - easeInOut((t - tl.showEnd) / T.rollUp);
  return { t, total: tl.total, wipe: clamp01(wipe), unroll: clamp01(unroll), slide: 1 - clamp01(wipe), li: Math.max(0, Math.min(t - tl.showStart, tl.hold - 0.004)) };
}

/** Is the extra QR code shown? Only with a picture / video in the panel (when the panel itself is a QR code there is nothing to put it between). */
export const hasExtraQr = cfg => !!cfg.xqr && !!cfg.content && cfg.content.kind !== 'qr';
/** Is the text at the bottom of the box (the order picture / video, extra QR, text from top to bottom)? 'auto': when the box comes in from the top. */
export const textLast = cfg => (cfg.order === 'last' ? true : cfg.order === 'first' ? false : fixPlacement(cfg).from === 'top');
/**
 * Where everything sits (px of 1920 × 1080): the whole box, the headline bar, the body (everything but the headline), the panel with the picture / video
 * and, if wanted, the extra QR panel. Normal order from top to bottom: headline, [extra QR], picture / video. Text last: picture / video, [extra QR], headline.
 */
export function layout(cfg) {
  const { corner } = fixPlacement(cfg), { w: W, h: H } = outSize(cfg), n = (v, d, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) && v !== '' && v !== null ? +v : d));
  const k = n(cfg.scale, 100, 10, 500) / 100, xq = hasExtraQr(cfg), flip = textLast(cfg);
  const w = n(cfg.w, 300, 60, 1800) * k, hh = n(cfg.hh, 70, 20, 400) * k, bh = n(cfg.bh, 300, 20, 1000) * k, pad = n(cfg.pad, 8, 0, 60) * k, mx = n(cfg.mx, 40, -500, W), my = n(cfg.my, 40, -500, H), r = n(cfg.radius, 0, 0, 80) * k;
  const qh = xq ? n(cfg.qh, 170, 40, 800) * k : 0, B = bh + qh, h = hh + B; // B = the body: picture / video area + extra QR area
  let x = corner[1] === 'l' ? mx : W - mx - w, y = corner[0] === 't' ? my : H - my - h;
  if (cfg.free) { x = n(cfg.cx, W / 2, -1000, W + 1000) - w / 2; y = n(cfg.cy, H / 2, -1000, H + 1000) - h / 2; } // free placement: the middle point of the whole box is (cx, cy)
  const px = x + pad, pw = w - 2 * pad, head = { x, y: flip ? y + B : y, w, h: hh }, body = { x, y: flip ? y : y + hh, w, h: B };
  // between the panels / around them runs the frame (the box colour) `pad` thick; the headline touches the first panel directly
  const panel = flip ? { x: px, y: y + pad, w: pw, h: bh - pad } : { x: px, y: y + hh + qh, w: pw, h: bh - pad };
  const qrPanel = !xq ? null : flip ? { x: px, y: y + bh + pad, w: pw, h: qh - pad } : { x: px, y: y + hh, w: pw, h: qh - pad };
  return { x, y, w, h, hh, bh, qh, pad, r, flip, head, body, panel, qrPanel };
}
/** The part of the body that is visible at unroll p (0..1): it grows out of the headline (downward normally, upward when the text is last). Returns [x, y, w, h]. */
export function unrollRect(L, p) {
  const { x, y, w, h } = L.body;
  return L.flip ? [x, y + h * (1 - p), w, h * p] : [x, y, w, h * p];
}
/** The part of the headline bar that is visible at wipe p (0..1), revealed from the side the box comes in from. Returns [x, y, w, h]. */
export function wipeRect(head, from, p) {
  const { x, y, w, h } = head;
  if (from === 'left') return [x, y, w * p, h];
  if (from === 'right') return [x + w * (1 - p), y, w * p, h];
  if (from === 'top') return [x, y, w, h * p];
  return [x, y + h * (1 - p), w, h * p]; // bottom
}
/** The drift of the whole box while it comes in: the offset (px) from its place, towards the edge it comes from. */
export function slideOffset(from, slide) {
  const d = TRAVEL * clamp01(slide);
  return from === 'left' ? [-d, 0] : from === 'right' ? [d, 0] : from === 'top' ? [0, -d] : [0, d];
}
/**
 * Where a picture of natural size nw × nh is drawn inside the area (x, y, w, h): fit 'contain' (the whole picture, empty strips where it is
 * narrower) or 'cover' (fills the area, the overflow is cropped). Returns [x, y, width, height].
 */
export function fitRect(nw, nh, x, y, w, h, fit) {
  const k = (fit === 'cover' ? Math.max : Math.min)(w / nw, h / nh), iw = nw * k, ih = nh * k;
  return [x + (w - iw) / 2, y + (h - ih) / 2, iw, ih];
}
