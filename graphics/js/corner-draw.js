// Corner insert drawing (headline bar + panel with the QR code / picture / video): ONE frame as a pure function of the config and the time.
// Shared by the corner page (graphics/js/corner.js: preview, export) and the OBS overlay (graphics/js/overlay.js: the QR box beside the advanced stat).
// `env` supplies what the page owns: pic(dataUrl) -> a decoded image or null, videoImage(localSeconds) -> the video frame or null.
import { stateAt, layout, fixPlacement, unrollRect, wipeRect, slideOffset, gradientLine, normHex, fitRect, rgba, outSize } from './corner-anim.js';
import { slideFit, captionSplit } from './webshop-anim.js';
import { sizeK, drawStyled, fitPx } from './textstyle.js';
import { FONT_FAMILIES } from './engine.js';

/** White → transparent (owner 2026-12-31): a pixel whose darkest channel is above the sensitivity (% of 255) becomes see-through, with a soft edge below it; colours stay. */
export function keyWhite(data, sens) {
  const t = Math.max(0, Math.min(100, +sens || 0)) / 100 * 255, soft = 40;
  for (let i = 0; i < data.length; i += 4) {
    const m = Math.min(data[i], data[i + 1], data[i + 2]), f = m >= t ? 0 : m <= t - soft ? 1 : (t - m) / soft;
    if (f < 1) data[i + 3] = Math.round(data[i + 3] * f);
  }
}
let scratch = null;
/** Draws `paint(g, dx, dy)` (a picture placed inside P) with its own opacity % and, if asked, its white made transparent; plain drawing when neither is set. */
function layer(P, alpha, key, sens, paint) {
  const A = Number.isFinite(+alpha) && alpha !== '' && alpha !== null && alpha !== undefined ? Math.max(0, Math.min(100, +alpha)) : 100;
  if (!key && A >= 100) { paint(ctx, 0, 0); return; }
  if (!scratch) scratch = document.createElement('canvas');
  const w = Math.max(1, Math.round(P.w)), h = Math.max(1, Math.round(P.h)); scratch.width = w; scratch.height = h;
  const g = scratch.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, w, h); paint(g, -P.x, -P.y);
  if (key) { const d = g.getImageData(0, 0, w, h); keyWhite(d.data, sens); g.putImageData(d, 0, 0); }
  ctx.save(); ctx.globalAlpha *= A / 100; ctx.drawImage(scratch, P.x, P.y, w, h); ctx.restore();
}
let ctx = null, env = null, t0 = 0; // the target of the frame being drawn, the page's picture lookup, its time
const dim = im => [im.naturalWidth || im.videoWidth || im.width, im.naturalHeight || im.videoHeight || im.height];
function boxFill(L, c) {
  const f = c.fill, c1 = normHex(f.c1) || '#1c2bb8', c2 = normHex(f.c2) || c1;
  if (f.mode === 'gradient') {
    const [x0, y0, x1, y1] = gradientLine(L.x, L.y, L.w, L.h, f.angle), g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, rgba(c1, c.fillA)); g.addColorStop(1, rgba(c2, c.fillA)); ctx.fillStyle = g;
  } else ctx.fillStyle = rgba(c1, c.fillA);
  ctx.fillRect(L.x, L.y, L.w, L.h);
}
/** The headline bar (text in League Gothic, squeezed to the width, or a picture). r = the bar's rectangle. */
function headline(c, r) {
  const ti = c.title;
  if (ti.mode === 'image') { const im = env.pic(ti.image); if (im) { const [nw, nh] = dim(im); ctx.drawImage(im, ...fitRect(nw, nh, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 'contain')); } return; }
  const has2 = !!String(ti.line2 || '').trim();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // each line has its own look (size %, font, spacing, outline, shadow: textstyle.js, owner 2026-12-14); the size % comes after the automatic fitting to the bar
  const line = (s, y, px, col, st) => {
    s = String(s || '').toLocaleUpperCase('hu-HU'); if (!s.trim()) return;
    px = fitPx(ctx, s, px, r.w - 20, st, FONT_FAMILIES) * sizeK(st);
    drawStyled(ctx, s, r.x + r.w / 2, y, px, st, col, FONT_FAMILIES);
  };
  line(ti.line1, r.y + r.h * (has2 ? 0.4 : 0.52), r.h * (has2 ? 0.58 : 0.74), ti.c1, ti.s1); line(ti.line2, r.y + r.h * 0.82, r.h * 0.2, ti.c2, ti.s2);
}
/** The optional caption line in the band at the bottom of a QR panel P (owner 2026-12-14); returns the band's height (0 = none) so the QR picture fits above it. */
function qrCaption(c, P) {
  const st = c.qrCapSt, cap = captionSplit(c.qrCap, c.qrCapText, P.h, sizeK(st)); if (!cap.capH) return 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const px = fitPx(ctx, cap.text, cap.capH / sizeK(st) * 0.85, P.w - 16, st, FONT_FAMILIES) * sizeK(st);
  drawStyled(ctx, cap.text, P.x + P.w / 2, P.y + P.h - 8 - cap.capH / 2 + 3, px, st, c.qrCapColor, FONT_FAMILIES);
  return cap.capH;
}
/** The panel with the picture / video (or, when the panel itself is a QR code, the QR code): its background and the content. */
function mediaPanel(c, P) {
  ctx.fillStyle = rgba(c.panelBg, c.panelBgA); ctx.fillRect(P.x, P.y, P.w, P.h);
  const k = c.content.kind, inset = k === 'qr' ? (c.qrQuiet === 0 ? 0 : 8) : c.content.fit !== 'cover' ? 8 : 0, a = [P.x + inset, P.y + inset, P.w - 2 * inset, P.h - 2 * inset];
  ctx.save(); ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
  if (k === 'qr') { const ch = qrCaption(c, P); a[3] -= ch; }
  const im = k === 'video' ? env.videoImage(stateAt(t0, c).li) : env.pic(k === 'qr' ? c.content.qrImage : c.content.image);
  if (im) { const [nw, nh] = dim(im), r = k === 'qr' ? fitRect(nw, nh, ...a, 'contain') : slideFit(nw, nh, ...a, c.content); layer(P, c.mediaA, c.mediaKey, c.mediaKeyT, (g, dx, dy) => g.drawImage(im, r[0] + dx, r[1] + dy, r[2], r[3])); } // a picture / video: fit, zoom and shift as set (like the Webshop's phone screen)
  else if (k === 'qr') placeholderQr(P);
  ctx.restore();
}
/** The optional extra QR panel between the headline and the picture / video. */
function extraQrPanel(c, P) {
  ctx.fillStyle = rgba(c.xqrBg ?? c.panelBg, c.xqrBgA ?? c.panelBgA); ctx.fillRect(P.x, P.y, P.w, P.h);
  const im = env.pic(c.content.xqrImage), ch = qrCaption(c, P);
  if (im) { const [nw, nh] = dim(im), r = fitRect(nw, nh, P.x + (c.qrQuiet === 0 ? 0 : 8), P.y + (c.qrQuiet === 0 ? 0 : 8), P.w - (c.qrQuiet === 0 ? 0 : 16), P.h - (c.qrQuiet === 0 ? 0 : 16) - ch, 'contain'); layer(P, c.xqrA, c.xqrKey, c.xqrKeyT, (g, dx, dy) => g.drawImage(im, r[0] + dx, r[1] + dy, r[2], r[3])); } else placeholderQr(P);
}
function placeholderQr(P) { ctx.fillStyle = '#b8b8b8'; ctx.font = `${Math.min(P.w, P.h) * 0.3}px "${FONT_FAMILIES.regular}"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('QR', P.x + P.w / 2, P.y + P.h / 2); }
function panels(c, L) { mediaPanel(c, L.panel); if (L.qrPanel) extraQrPanel(c, L.qrPanel); }
/** One frame at `time` into `target` on `bg` (a colour, or null = transparent). Nothing but the config and the time decide the picture. */
export function drawCornerFrame(target, time, c, bg, environment) {
  const keep = [ctx, env, t0]; ctx = target.getContext('2d'); env = environment; t0 = time;
  try {
    const { w: W, h: H } = outSize(c);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
    const st = stateAt(time, c), L = layout(c), pl = fixPlacement(c);
    if (st.wipe > 0) {
      const [ox, oy] = slideOffset(pl.from, st.slide), wr = wipeRect(L.head, pl.from, st.wipe);
      ctx.save(); ctx.translate(ox, oy);
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, L.r); ctx.clip(); // the box shape (rounded corners)
      ctx.beginPath(); ctx.rect(...wr); if (st.unroll > 0) ctx.rect(...unrollRect(L, st.unroll)); ctx.clip(); // what is revealed so far
      boxFill(L, c);
      ctx.save(); ctx.beginPath(); ctx.rect(L.head.x, L.head.y, L.head.w, L.head.h); ctx.clip(); headline(c, L.head); ctx.restore();
      if (st.unroll > 0) panels(c, L);
      ctx.restore();
    }
    return st;
  } finally { [ctx, env, t0] = keep; }
}
