// Webshop insert: editor + preview + export (page graphics/webshop.html). Everything on the picture can be swapped: the title plate (text or image),
// the QR code (image) and the slides on the phone (photos AND short videos). The animation itself is graphics/js/webshop-anim.js (a pure function of time).
import { WEBSHOP_DEFAULTS, stateAt, timeline, columnLayout, baseSeconds, slideFit, migrateSizes, rgba, normHex, outSize, OUT_PRESETS, objSize, BASE, captionSplit } from './webshop-anim.js';
import { fixStyles, normStyle, sizeK, familyOf, drawStyled, measureStyled, fitPx, styleHtml, bindStyle } from './textstyle.js';
import { loadFonts, FONT_FAMILIES } from './engine.js';
import qrcode from '../vendor/qrcode-generator.mjs';
import { SOUND_DEFAULTS, SOUND_HTML, INTRO_ID, normSound, webshopCues, loadBuffers, renderMix, pickAudioCodec, encodeAudio, scheduleCues, makePreview, bindSoundUi } from './soundmix.js';

let W = 1920, H = 1080; // the size of the output picture (applySize)
const KEY = { magenta: '#ff00ff', green: '#00b140' };
const STORE = 'nbia.webshop.v1', MAX_VIDEO_MB = 80;
const $ = id => document.getElementById(id);
const canvas = $('c');
let ctx = canvas.getContext('2d'); // the helpers below draw into this; drawFrame() points it at its target for one frame
const clone = o => JSON.parse(JSON.stringify(o));
let cfg = load(), t = 0, playing = true, last = 0, bgView = 'checker', recording = false;
const imgs = new Map(); // dataURL → decoded image (drawing never waits for a decode)
const vids = new Map(); // video id → { el: <video>, url } (the video files themselves live in IndexedDB, see below)

function load() {
  const d = clone(WEBSHOP_DEFAULTS);
  try {
    const s = migrateSizes(JSON.parse(localStorage.getItem(STORE) || 'null'));
    if (s && s.videoMax === 6) s.videoMax = 0; // 6 s was the old default cap; the default is now the video's whole length
    if (s && typeof s === 'object') return fixStyles({ ...d, ...s, title: { ...d.title, ...(s.title || {}) }, qr: { ...d.qr, ...(s.qr || {}) }, sound: normSound(s.sound), photos: Array.isArray(s.photos) ? s.photos.filter(p => p && (p.src || (p.kind === 'video' && p.vid))) : [] });
  } catch (e) { /* private mode / bad data: defaults */ }
  return d;
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(cfg)); $('warn').textContent = ''; }
  catch (e) { $('warn').textContent = 'A böngésző tárhelye megtelt: a beállítások újraindítás után elvesznek (kevesebb / kisebb képet tölts fel).'; }
}
function pic(src) {
  if (!src) return null;
  let im = imgs.get(src);
  if (!im) { im = new Image(); im.src = src; imgs.set(src, im); im.onload = () => paint(); }
  return im.complete && im.naturalWidth ? im : null;
}

// ───────────────────────── videos (kept as files in IndexedDB; the settings only hold their id) ─────────────────────────
const idb = {
  db: null,
  open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open('nbia-webshop', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
  async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const q = fn(db.transaction('videos', mode).objectStore('videos')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  put(id, blob) { return this.tx('readwrite', s => s.put(blob, id)); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
};
/** Length of a video in seconds; 0 when the browser does not know it (a recorded WebM can report Infinity). */
const finiteDur = el => (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
function makeVideo(blob) {
  const el = document.createElement('video'), url = URL.createObjectURL(blob);
  el.muted = true; el.loop = false; el.playsInline = true; el.preload = 'auto'; el.src = url;
  return new Promise((res, rej) => { el.onloadedmetadata = () => res({ el, url }); el.onerror = () => rej(new Error('video')); });
}
/** Re-opens the stored video files of the saved slides; a slide whose file is gone is dropped (and said so). */
async function restoreVideos() {
  let lost = 0;
  for (const p of [...cfg.photos]) {
    if (p.kind !== 'video') continue;
    try { const blob = await idb.get(p.vid); if (!blob) throw new Error('missing'); vids.set(p.vid, await makeVideo(blob)); p.vdur = finiteDur(vids.get(p.vid).el) || p.vdur; }
    catch (e) { cfg.photos.splice(cfg.photos.indexOf(p), 1); lost++; }
  }
  if (lost) { $('warn').textContent = `${lost} videó nem található a böngésző tárhelyében (törölték?): töltsd fel újra.`; save(); }
}
function dropVideo(p) { // a deleted video slide frees its file too
  preview.forget(p.vid);
  const v = vids.get(p.vid); if (v) { v.el.pause(); URL.revokeObjectURL(v.url); vids.delete(p.vid); }
  idb.del(p.vid).catch(() => {});
}
/** The drawable of a slide: a decoded photo, or the current frame of a video kept in step with the slide's own clock `local` (seconds into the slide). */
const used = new Set();
let driving = false; // true while the picture runs in real time (preview playing, recording): videos then play by themselves and are only nudged back into step
function slideImage(p, local) {
  if (!p) return null;
  if (p.kind !== 'video') return pic(p.src);
  const v = vids.get(p.vid); if (!v) return null;
  const el = v.el; used.add(p.vid);
  // The video's own clock (owner 2026-11-30): it waits on its FIRST frame while the slide fades / the phone turns in, plays only once `local` is above 0,
  // and when it has ended it HOLDS its last frame (never wraps back to the start; the phone turns out showing that last frame).
  const d = finiteDur(el) || p.vdur || 1, end = Math.max(0, d - 0.004), target = Math.min(Math.max(0, local), end), run = local > 0.0005 && local < end, ready = el.readyState >= 2 && !el.seeking;
  // A video that is being sought has no current frame (drawing it gives a blank, grey screen). So a recent copy of its last good frame is kept
  // (taken BEFORE any new seek is started) and drawn while the browser is busy.
  if (ready) {
    const now = performance.now();
    if (!v.copy || now - v.copyAt > 200) {
      const k = Math.min(1, 1280 / Math.max(el.videoWidth || 1, el.videoHeight || 1)), cw = Math.max(1, Math.round((el.videoWidth || 1) * k)), ch = Math.max(1, Math.round((el.videoHeight || 1) * k));
      if (!v.copy) v.copy = document.createElement('canvas');
      if (v.copy.width !== cw || v.copy.height !== ch) { v.copy.width = cw; v.copy.height = ch; }
      v.copy.getContext('2d').drawImage(el, 0, 0, cw, ch); v.copyAt = now;
    }
  }
  if (el.readyState >= 2 && !el.seeking) {
    if (driving && run) { // playing: the video runs by itself and is only nudged back into step when it drifts
      if (el.paused && Math.abs(el.currentTime - target) > 0.05) el.currentTime = target;
      else if (el.paused) el.play().catch(() => {});
      else if (Math.abs(el.currentTime - target) > 0.25) el.currentTime = target;
    } else { // first frame (before it starts), last frame (after it ended), or the preview is paused / scrubbed: stand still on exactly this second
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.04) el.currentTime = target;
    }
  }
  return ready && !el.seeking ? el : (v.copy || (el.readyState >= 2 ? el : null));
}

// ───────────────────────── drawing ─────────────────────────
const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
const dim = im => [im.naturalWidth || im.videoWidth || im.width, im.naturalHeight || im.videoHeight || im.height];
function fit(im, x, y, w, h, cover) {
  const [nw, nh] = dim(im), k = (cover ? Math.max : Math.min)(w / nw, h / nh), iw = nw * k, ih = nh * k;
  ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
/** A rounded box: the inside colour with its own opacity, and (optional) the thin gold edge of the broadcast design. */
function tile(x, y, w, h, fill, alpha, border) {
  const r = Math.min(12, w / 4, h / 4);
  if (+alpha !== 0) { ctx.fillStyle = rgba(fill, alpha); rr(x, y, w, h, r); ctx.fill(); }
  if (border) { ctx.lineWidth = 3; ctx.strokeStyle = '#c99a4b'; rr(x + 1.5, y + 1.5, w - 3, h - 3, Math.max(0, r - 1)); ctx.stroke(); }
}
/** The title plate (w × h), drawn with its top-centre at the origin. The text follows the plate's height and is squeezed to its width. */
function plate(c, w, h) {
  const x = -w / 2, k = h / 115; tile(x, 0, w, h, c.plateBg, c.plateBgA, c.plateBorder !== false);
  const ti = c.title;
  if (ti.mode === 'image') { const im = pic(ti.image); if (im) fit(im, x + 8, 8, w - 16, h - 16, false); return; }
  const ik = Math.max(0.2, Math.min(3, (+ti.iconK || 100) / 100)), ic = pic(ti.icon), iw = Math.min(98 * k * ik, w * 0.6), tx = ic ? x + 12 + iw + 8 : x + 20, tw = Math.max(10, w - (tx - x) - 14);
  if (ic) { const ih = Math.min(h - 20 * k, (h - 20 * k) * ik); fit(ic, x + 12, (h - ih) / 2, iw, ih, false); } // the logo before the text: its size follows 'iconK' %, centred vertically
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  // Owner 2026-12-03: a single line stands in the MIDDLE of the box, and with two lines the real ink height of each (long vowels Ő / Ű rise above the capitals) decides
  // the layout, so the second line's accents never touch the first line. Lines are centred together; if they do not fit the plate's height both get smaller.
  // Owner 2026-12-14: each line has its own look (size %, font, spacing, outline, shadow: textstyle.js); the size % comes AFTER the automatic fitting.
  const up = v => String(v || '').toLocaleUpperCase('hu-HU');
  const L = [[up(ti.line1), ti.c1, ti.s1], [up(ti.line2), ti.c2, ti.s2]].filter(l => l[0]);
  if (!L.length) return;
  const fitOne = l => fitPx(ctx, l[0], 58 * k, tw, l[2], FONT_FAMILIES);
  const ink = (txt, px, st) => { ctx.font = `${px}px ${familyOf(st, FONT_FAMILIES)}`; ctx.textAlign = 'center'; const m = ctx.measureText(txt); return Math.max(m.actualBoundingBoxAscent || 0, 0.72 * px); }; // at least the capital height
  let px = L.map(fitOne);
  if (L.length === 2) {
    const room = h - 2 * 11 * k, need = () => px.reduce((a, v, i) => a + ink(L[i][0], v, L[i][2]), 0) + 0.14 * Math.min(...px);
    const n = need(); if (n > room) px = px.map(v => v * room / n);
  }
  px = px.map((v, i) => v * sizeK(L[i][2]));
  const asc = L.map((l, i) => ink(l[0], px[i], l[2])), gap = L.length === 2 ? 0.14 * Math.min(...px) : 0, total = asc.reduce((a, v) => a + v, 0) + gap;
  let y = (h - total) / 2;
  ctx.textAlign = 'center';
  L.forEach((l, i) => { y += asc[i]; drawStyled(ctx, l[0], tx + tw / 2, y, px[i], l[2], l[1], FONT_FAMILIES); y += gap; });
}
/** The QR tile (w × h), top-centre at the origin. */
function qr(c, w, h) {
  const x = -w / 2; tile(x, 0, w, h, c.qrBg, c.qrBgA, c.qrBorder !== false);
  const st = c.qrCapSt, cap = captionSplit(c.qrCap, c.qrCapText, h, sizeK(st)), im = pic(c.qr.image);
  if (im) fit(im, x + 12, 12, w - 24, h - 24 - cap.capH, false);
  else { ctx.fillStyle = '#b8b8b8'; ctx.font = `${64 * Math.min(w / 177, h / 175)}px "${FONT_FAMILIES.regular}"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('QR', 0, (h - cap.capH) / 2); }
  if (cap.capH) { // caption line in the band at the bottom of the tile: automatic size squeezed to the width, then the size % of its style
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const px = fitPx(ctx, cap.text, cap.capH / sizeK(st) * 0.85, w - 24, st, FONT_FAMILIES) * sizeK(st);
    drawStyled(ctx, cap.text, 0, h - 12 - cap.capH / 2 + 4, px, st, c.qrCapColor, FONT_FAMILIES);
  }
}

// ── the colour of a picture's own edges, for the strips beside / above a picture that does not fill the screen ──
const mid = document.createElement('canvas'), small = document.createElement('canvas'); small.width = small.height = 32;
const gm = mid.getContext('2d', { willReadFrequently: true }), gs = small.getContext('2d', { willReadFrequently: true });
gm.imageSmoothingQuality = gs.imageSmoothingQuality = 'high';
const edgeCache = new WeakMap(); // image / video element → { at, colours } (a video is sampled again every 0.3 s)
/** The average colour of a part of the picture (alpha-weighted; null where it is transparent). A big picture is first shrunk to ≤ 256 px, then to 32 × 32, and averaged by hand:
 *  one drawImage straight down to 1 × 1 only picks a few pixels of a large picture and gives a wrong colour. */
function sampleAvg(im, sx, sy, sw, sh) {
  const k = Math.min(1, 256 / Math.max(sw, sh)), mw = Math.max(1, Math.round(sw * k)), mh = Math.max(1, Math.round(sh * k));
  mid.width = mw; mid.height = mh; gm.imageSmoothingQuality = 'high'; gm.drawImage(im, sx, sy, sw, sh, 0, 0, mw, mh);
  gs.clearRect(0, 0, 32, 32); gs.drawImage(mid, 0, 0, mw, mh, 0, 0, 32, 32);
  const d = gs.getImageData(0, 0, 32, 32).data; let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < d.length; i += 4) { const w = d[i + 3]; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; a += w; }
  return a < 32 * 32 * 255 * 0.15 ? null : [Math.round(r / a), Math.round(g / a), Math.round(b / a)];
}
function edgeColours(im) {
  const now = performance.now(), hit = edgeCache.get(im), isVid = !!im.videoWidth;
  if (hit && (!isVid || now - hit.at < 300)) return hit.c;
  const [nw, nh] = dim(im), bw = Math.max(1, Math.round(nw * 0.02)), bh = Math.max(1, Math.round(nh * 0.02));
  const c = { l: sampleAvg(im, 0, 0, bw, nh), r: sampleAvg(im, nw - bw, 0, bw, nh), t: sampleAvg(im, 0, 0, nw, bh), b: sampleAvg(im, 0, nh - bh, nw, bh) };
  edgeCache.set(im, { at: now, c }); return c;
}
const css = c => (c ? `rgb(${c[0]},${c[1]},${c[2]})` : null);
/** Fills the part of the screen box (bx, by, bw, bh) that the picture (rect) leaves empty with the colour of the picture's nearest edge, so it blends in. */
function drawBars(im, p, rect, bx, by, bw, bh) {
  if (p && p.edge === false) return;
  const [x, y, iw, ih] = rect, e = edgeColours(im);
  if (x <= bx + 0.5 && y <= by + 0.5 && x + iw >= bx + bw - 0.5 && y + ih >= by + bh - 0.5) return; // it fills the screen
  const known = [e.l, e.r, e.t, e.b].filter(Boolean);
  if (known.length) { const m = [0, 1, 2].map(i => Math.round(known.reduce((a, c) => a + c[i], 0) / known.length)); ctx.fillStyle = css(m); ctx.fillRect(bx, by, bw, bh); } // the corners: the mean of the edges
  const y0 = Math.max(by, y), y1 = Math.min(by + bh, y + ih), x0 = Math.max(bx, x), x1 = Math.min(bx + bw, x + iw);
  const bar = (col, rx, ry, rw, rh) => { if (col && rw > 0 && rh > 0) { ctx.fillStyle = css(col); ctx.fillRect(rx, ry, rw, rh); } };
  bar(e.l, bx, y0, x - bx, y1 - y0); bar(e.r, x + iw, y0, bx + bw - (x + iw), y1 - y0);
  bar(e.t, x0, by, x1 - x0, y - by); bar(e.b, x0, y + ih, x1 - x0, by + bh - (y + ih));
}
/** One face of the phone, flat, centred at the origin of the current context: the body with the slideshow screen (front) or the camera block (back). */
function phoneFace(c, st, back, w, h, rs, shadow) {
  const m = 9 * rs, sw = w - 2 * m, sh = h - 2 * m, R = 38 * rs;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24 * rs; ctx.shadowOffsetY = 8 * rs; }
  ctx.fillStyle = '#16181c';
  if (back) { rr(-w / 2, -h / 2, w, h, R); ctx.fill(); }
  else { ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, R); ctx.roundRect(-sw / 2, -sh / 2, sw, sh, 30 * rs); ctx.fill('evenodd'); } // the body with a hole where the screen is, so a transparent screen is see-through
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3; ctx.strokeStyle = '#3a3e46'; rr(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, Math.max(0, R - 1)); ctx.stroke();
  if (back) { // the back of the phone: camera block
    ctx.fillStyle = '#23262c'; rr(-w / 2 + 22 * rs, -h / 2 + 22 * rs, 88 * rs, 88 * rs, 20 * rs); ctx.fill();
    ctx.fillStyle = '#0b0c0e';
    for (const [x, y] of [[48, 48], [84, 48], [66, 84]]) { ctx.beginPath(); ctx.arc(-w / 2 + x * rs, -h / 2 + y * rs, 15 * rs, 0, 7); ctx.fill(); }
  } else { // the screen with the slideshow
    ctx.save(); rr(-sw / 2, -sh / 2, sw, sh, 30 * rs); ctx.clip();
    if (+c.screenBgA !== 0) { ctx.fillStyle = rgba(c.screenBg, c.screenBgA); ctx.fillRect(-sw / 2, -sh / 2, sw, sh); }
    const ph = st.photo;
    const show = (idx, local, alpha) => {
      const sl = c.photos[idx], im = slideImage(sl, local); if (!im) return;
      const [nw, nh] = dim(im), rect = slideFit(nw, nh, -sw / 2, -sh / 2, sw, sh, sl || {});
      ctx.globalAlpha = alpha; drawBars(im, sl, rect, -sw / 2, -sh / 2, sw, sh); ctx.drawImage(im, ...rect); ctx.globalAlpha = 1;
    };
    show(ph.i, ph.li, 1);
    if (ph.mix > 0 && ph.j !== ph.i) show(ph.j, ph.lj, ph.mix);
    ctx.restore();
    ctx.fillStyle = '#0b0c0e'; rr(-34 * rs, -h / 2 + 18 * rs, 68 * rs, 18 * rs, 9 * rs); ctx.fill(); // speaker slot
  }
}
const faceCv = [null, null], stageCv = document.createElement('canvas'); // flat renderings of the front / back face (re-used every frame) and the stage the spinning phone is put together on
/** The outline of the phone's rounded body as points (x, y), clockwise. */
function bodyOutline(w, h, R, n = 8) {
  const pts = [], cs = [[w / 2 - R, -h / 2 + R, -90], [w / 2 - R, h / 2 - R, 0], [-w / 2 + R, h / 2 - R, 90], [-w / 2 + R, -h / 2 + R, 180]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; pts.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); }
  return pts;
}
/**
 * The phone turning about its OWN vertical axis, in place (owner 2026-12-03: the old squeeze-in from the side looked amateur): real perspective (the near edge is taller than the far one),
 * the body has a thickness (the rim is extruded between the two faces) and only the face that looks at the camera is drawn, cut into 1 px columns that are projected one by one.
 * It is put together on a stage at full opacity and drawn once with the fade, so overlapping layers never show through each other.
 */
function phoneSpin(cx, cy, c, st) {
  const p = st.phone, L = columnLayout(c).phone, w = L.w, h = L.h, rs = Math.min(w / 238, h / 476), sc = p.sc ?? 1;
  const th = p.ang, cosT = Math.cos(th), sinT = Math.sin(th), front = cosT >= 0, half = 7 * rs, D = 3 * h, R = 38 * rs;
  const k = Math.min(3, Math.max(1, ctx.getTransform().a)), K = 2 * k, SW = Math.ceil(w * 1.7 * k), SH = Math.ceil(h * 1.4 * k);
  // flat picture of the face that looks at the camera
  const fi = front ? 0 : 1; let fc = faceCv[fi]; if (!fc) fc = faceCv[fi] = document.createElement('canvas');
  const FW = Math.ceil(w * K), FH = Math.ceil(h * K); if (fc.width !== FW) fc.width = FW; if (fc.height !== FH) fc.height = FH;
  const keep = ctx; ctx = fc.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, FW, FH);
  try { ctx.scale(K, K); ctx.translate(w / 2, h / 2); phoneFace(c, st, !front, w, h, rs, false); } finally { ctx = keep; }
  if (stageCv.width !== SW) stageCv.width = SW; if (stageCv.height !== SH) stageCv.height = SH;
  const sg = stageCv.getContext('2d'); sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, SW, SH); sg.scale(k, k); sg.translate(SW / 2 / k, SH / 2 / k);
  const proj = (x, y, z) => { const X = x * cosT + z * sinT, Zc = -x * sinT + z * cosT, f = D / (D - Zc); return [X * f, y * f]; };
  // the rim: the body's outline drawn at depths from the far face to the near one (the far face is z = -half when the front looks at us)
  const out = bodyOutline(w, h, R), far = front ? -half : half, near = -far, steps = 7;
  for (let i = 0; i <= steps; i++) {
    const z = far + (near - far) * i / steps;
    sg.beginPath(); out.forEach(([x, y], j) => { const [X, Y] = proj(x, y, z); j ? sg.lineTo(X, Y) : sg.moveTo(X, Y); }); sg.closePath();
    if (i === 0) { sg.shadowColor = 'rgba(0,0,0,.45)'; sg.shadowBlur = 24 * rs; sg.shadowOffsetY = 8 * rs; }
    sg.fillStyle = i === steps ? '#2b2e35' : '#1d2025'; sg.fill(); sg.shadowColor = 'transparent';
    if (i === steps) { sg.lineWidth = 1.5; sg.strokeStyle = '#3a3e46'; sg.stroke(); }
  }
  // the near face, column by column (art columns run left → right on screen for both faces; seen from behind the art is mirrored in body coordinates)
  const z0 = near, n = Math.ceil(w);
  const col = i => { const u = Math.min(w, i) - w / 2, x = front ? u : -u, X = x * cosT + z0 * sinT, Zc = -x * sinT + z0 * cosT, f = D / (D - Zc); return [X * f, f]; };
  let [xl, fl] = col(0);
  for (let i = 0; i < n; i++) {
    const [xr, fr] = col(i + 1), f = (fl + fr) / 2, wd = xr - xl;
    if (wd > 0.0005) sg.drawImage(fc, i * K, 0, Math.min(K, FW - i * K), FH, xl, -h / 2 * f, wd + 0.5, h * f);
    xl = xr; fl = fr;
  }
  ctx.save(); ctx.translate(cx + (p.dx || 0), cy + (p.dy || 0)); ctx.rotate(p.sway); ctx.scale(sc, sc); ctx.globalAlpha = Math.max(0, Math.min(1, p.a));
  ctx.drawImage(stageCv, -SW / 2 / k, -SH / 2 / k, SW / k, SH / k); ctx.restore();
}
function phone(cx, cy, c, st) {
  const p = st.phone; if (!p.a) return;
  const flatMotion = c.motion === 'slide' || c.motion === 'side';
  if ((!flatMotion && (Math.abs(Math.sin(p.ang)) > 1e-3 || Math.cos(p.ang) < 0 || p.a < 1 || (p.sc ?? 1) < 0.9999)) || (flatMotion && Math.abs(p.yaw || 0) > 1e-4)) return phoneSpin(cx, cy, c, st); // 'spin' (also an old saved 'rotate'): in place, front-on and full size it is the plain flat phone below
  const L = columnLayout(c).phone, w = L.w, h = L.h, rs = Math.min(w / 238, h / 476); // rs: the corners, the inset and the speaker follow the smaller side
  const cs = Math.cos(p.ang), back = cs < 0, sx = Math.abs(cs) < 0.035 ? 0.035 : Math.abs(cs);
  ctx.save(); ctx.translate(cx + p.dx, cy + p.dy); ctx.rotate(p.sway);
  ctx.transform(sx, Math.sin(p.ang) * 0.09, 0, 1, 0, 0); // the old 'side' turn: a cheap squeeze + a little shear
  phoneFace(c, st, back, w, h, rs, true);
  ctx.restore();
}
/** One frame at `time` into `target` on `bg` (a colour, or null = transparent). Nothing but the config and the time decide the picture. */
export function drawFrame(target, time, c, bg) {
  const keep = ctx; ctx = target.getContext('2d'); used.clear();
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
    const st = stateAt(time, c), s = (+c.scale || 100) / 100, cx = +c.x, top = +c.y, L = columnLayout(c);
    ctx.save(); ctx.translate(cx, top); ctx.scale(s, s); ctx.translate(-cx, -top); // the whole column is scaled about its top-centre point
    if (c.plateShow !== false) { ctx.save(); ctx.translate(cx + st.plate.dx, L.plateTop); ctx.globalAlpha = st.plate.a; plate(c, L.plate.w, L.plate.h); ctx.restore(); }
    if (c.qrShow !== false) { ctx.save(); ctx.translate(cx, L.qrTop + st.qr.dy); ctx.globalAlpha = st.qr.a; qr(c, L.qr.w, L.qr.h); ctx.restore(); }
    if (c.phoneShow !== false) phone(cx, L.phoneCy, c, st);
    ctx.restore();
    for (const [id, v] of vids) if (!used.has(id)) { // a video that is not on screen does not keep playing and waits on its first frame, ready for its next turn
      if (!v.el.paused) v.el.pause();
      if (!recording && v.el.readyState >= 2 && !v.el.seeking && v.el.currentTime > 0.04) v.el.currentTime = 0;
    }
    return st;
  } finally { ctx = keep; }
}

// ───────────────────────── preview ─────────────────────────
function paint() {
  drawFrame(canvas, t, cfg, null);
  $('stage').dataset.bg = bgView;
  const total = timeline(cfg).total;
  $('seek').max = total.toFixed(2); $('seek').value = t; $('time').textContent = `${t.toFixed(1)} / ${total.toFixed(1)} s`;
}
function tick(now) {
  if (playing && last) { t += (now - last) / 1000; const total = timeline(cfg).total; if (t >= total) { t -= total; preview.start(t); } driving = true; paint(); }
  else if (!recording) driving = false;
  last = now; requestAnimationFrame(tick);
}

// ───────────────────────── output size (the whole picture: 16:9, 9:16, 4:5 …) ─────────────────────────
/** Makes the preview canvas, the export canvas and the preview frame the size of the chosen output picture. */
function applySize() {
  ({ w: W, h: H } = outSize(cfg));
  for (const c of [canvas, off]) { if (c.width !== W) c.width = W; if (c.height !== H) c.height = H; }
  const st = $('stage'); st.style.aspectRatio = `${W} / ${H}`; st.style.width = `min(100%, 960px, calc(72vh * ${W / H}))`; // a tall picture is shown smaller so that it fits the window
}
function bindSize() {
  const sel = $('outPreset'); sel.innerHTML = OUT_PRESETS.map(p => `<option value="${p.id}">${p.label}</option>`).join('') + '<option value="custom">Egyéni méret</option>';
  const show = force => {
    const { w, h } = outSize(cfg), m = OUT_PRESETS.find(p => p.w === w && p.h === h); sel.value = m ? m.id : 'custom';
    for (const [id, v] of [['outW', w], ['outH', h]]) { const el = $(id); if (force || document.activeElement !== el) el.value = v; }
    $('outInfo').textContent = `Most: ${w} × ${h} px (${(w / h).toFixed(3)} : 1).`;
  };
  sel.onchange = () => { const p = OUT_PRESETS.find(q => q.id === sel.value); if (p) { cfg.outW = p.w; cfg.outH = p.h; } applySize(); save(); show(true); updateStatus(); paint(); };
  for (const [id, key] of [['outW', 'outW'], ['outH', 'outH']]) $(id).oninput = () => { const v = parseFloat($(id).value); if (v > 0) { cfg[key] = v; applySize(); save(); show(); paint(); } };
  show(); applySize();
}

// ───────────────────────── editor ─────────────────────────
/** Reads an image file as a (down-scaled) data URL: photos as JPEG, plate / icon / QR as PNG so edges and transparency stay crisp. */
async function readImage(file, max, png) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88);
}
/** A video file becomes a slide: the file goes to IndexedDB, the slide only keeps its id, name and length. */
async function addVideo(file) {
  if (file.size > MAX_VIDEO_MB * 1048576) { $('warn').textContent = `A videó túl nagy (${Math.round(file.size / 1048576)} MB, legfeljebb ${MAX_VIDEO_MB} MB): ${file.name}`; return; }
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const v = await makeVideo(file); vids.set(id, v);
  let kept = true; try { await idb.put(id, file); } catch (e) { kept = false; }
  if (!kept) $('warn').textContent = 'A videó csak erre a munkamenetre marad meg (a böngésző nem engedi tárolni): újratöltés után újra fel kell tölteni.';
  cfg.photos.push({ kind: 'video', vid: id, name: file.name, vdur: finiteDur(v.el) });
}
/** The three objects: their size fields (width px, height px – each on its own), inside colour + opacity, optional gold edge. */
const OBJ = [
  { k: 'plate', dy: 'plateDy', lock: 'plateLock', w: 'plateWPx', h: 'plateHPx', bg: 'plateBg', a: 'plateBgA', border: 'plateBorder' },
  { k: 'qr', dy: 'qrDy', lock: 'qrLock', w: 'qrWPx', h: 'qrHPx', bg: 'qrBg', a: 'qrBgA', border: 'qrBorder' },
  { k: 'phone', dy: 'phoneDy', lock: 'phoneLock', w: 'phoneWPx', h: 'phoneHPx', bg: 'screenBg', a: 'screenBgA' },
];
const lim = v => Math.max(20, Math.min(1500, v));
function syncPx() {
  for (const o of OBJ) {
    const sz = objSize(cfg, o.k), set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
    set(o.w, Math.round(sz.w)); set(o.h, Math.round(sz.h));
  }
}
/** The natural width / height of the picture that sits inside an object (plate: the title image; QR: the QR image; phone: the first slide); null when there is none. */
function insidePicture(k) {
  const im = k === 'plate' ? (cfg.title.mode === 'image' ? pic(cfg.title.image) : null) : k === 'qr' ? pic(cfg.qr.image) : (() => { const f = cfg.photos[0]; return f ? (f.kind === 'video' ? (vids.get(f.vid) || {}).el : pic(f.src)) : null; })();
  if (!im) return null; const [nw, nh] = dim(im); return nw > 0 && nh > 0 ? [nw, nh] : null;
}
/** The box takes the proportions of its picture: the width stays, the height follows (so the picture fills it without bars or cropping). */
function fitToPicture(k) {
  const d = insidePicture(k);
  if (!d) { $('warn').textContent = k === 'plate' ? 'A cím-táblának nincs képe (a „Kép” módban tölts fel címképet).' : k === 'qr' ? 'Előbb tölts fel QR-kódot.' : 'Előbb tölts fel egy fotót vagy videót a telefonra.'; return; }
  const sz = objSize(cfg, k), aspect = d[0] / d[1];
  if (k === 'phone') { let h = sz.h; for (let n = 0; n < 3; n++) { const m = 9 * Math.min(sz.w / 238, h / 476); h = (sz.w - 2 * m) / aspect + 2 * m; } cfg.phoneH = Math.round(lim(h)); }
  else { const pad = k === 'plate' ? 16 : 24; cfg[k + 'H'] = Math.round(lim((sz.w - pad) / aspect + pad)); }
  $('warn').textContent = ''; changed();
}
/** A QR code for a typed link, drawn in the browser (nothing is sent anywhere): black modules on white, a small quiet zone, a big PNG that is scaled down crisply. Returns a PNG data URL. */
export function qrDataUrl(text) {
  const q = qrcode(0, 'M'); let data = String(text).trim(); try { data = encodeURI(decodeURI(data)); } catch (e) { /* keep as typed */ }
  q.addData(data); q.make();
  const n = q.getModuleCount(), quiet = 2, mods = n + 2 * quiet, px = Math.max(4, Math.ceil(800 / mods)), c = document.createElement('canvas'); c.width = c.height = mods * px;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + quiet) * px, (r + quiet) * px, px, px);
  return c.toDataURL('image/png');
}
function makeQr() {
  const url = $('qrUrl').value.trim(); if (!url) { $('warn').textContent = 'Írd be a linket, amiből a QR-kód készül.'; return; }
  try { cfg.qr.image = qrDataUrl(url); cfg.qr.url = url; $('warn').textContent = ''; changed(); }
  catch (e) { $('warn').textContent = 'Ebből a linkből nem lehet QR-kódot készíteni (túl hosszú?).'; }
}
function changed() { save(); renderSlideList(); updateStatus(); syncPx(); paint(); if (playing) preview.start(t); }
function updateStatus() {
  const miss = [];
  if (!cfg.qr.image) miss.push('QR-kód');
  if (cfg.title.mode === 'image' && !cfg.title.image) miss.push('címkép');
  if (!cfg.photos.length) miss.push('fotók / videók');
  $('status').textContent = miss.length ? `Hiányzik: ${miss.join(', ')} (üresen jelenik meg).` : '';
  if (cfg.bg === 'transparent' && cfg.photos.some(p => p.kind === 'video')) $('status').textContent += ' Videó a telefonban + átlátszó háttér: a felvétel valós idejű, a videó szaggathat – a szaggatásmentes, kocka-kocka MP4-hez válassz magenta / zöld hátteret.';
  $('titleText').hidden = cfg.title.mode !== 'text'; $('titleImg').hidden = cfg.title.mode !== 'image';
  const tl = timeline(cfg);
  $('lenInfo').textContent = +cfg.total > 0
    ? (tl.fits ? `A kész videó pontosan ${tl.total.toFixed(3)} mp.` : `Ennyi idő alatt nem fér el: legalább ${tl.minTotal.toFixed(3)} mp kell ennyi képhez / videóhoz (most ${tl.total.toFixed(3)} mp lesz).`)
    : `Automatikus hossz: ${tl.total.toFixed(3)} mp (a részek összege).`;
}
function renderSlideList() {
  const box = $('photoList'); box.innerHTML = '';
  const tl = timeline(cfg);
  cfg.photos.forEach((p, i) => {
    const isVid = p.kind === 'video', wrap = document.createElement('div'), row = document.createElement('div'); row.className = 'photo-row'; wrap.className = 'slide'; wrap.appendChild(row);
    const thumb = isVid ? '<span class="vthumb" title="Videó">▶</span>' : `<img src="${p.src}" alt="">`;
    const auto = baseSeconds({ ...p, dur: 0 }, cfg), shown = tl.durs[i];
    row.innerHTML = `${thumb}<span>${i + 1}. ${String(p.name || 'kép').replace(/[<>&]/g, '')}${isVid ? ` <small>(videó, ${(+p.vdur || 0).toFixed(1)} mp)</small>` : ''}</span><label class="dur" title="Ennyi másodpercig látszik (üresen: ${auto.toFixed(1)} mp automatikusan; a teljes hossz megadásakor arányosan igazodik: most ${shown.toFixed(1)} mp)"><input type="number" class="durIn" min="0.5" step="0.5" placeholder="${auto.toFixed(1)}" value="${p.dur > 0 ? p.dur : ''}"> mp</label><button data-a="up" title="Feljebb">↑</button><button data-a="down" title="Lejjebb">↓</button><button data-a="del" title="Törlés">✕</button>`;
    row.querySelector('.durIn').oninput = e => { const n = parseFloat(e.target.value); if (n > 0) p.dur = n; else delete p.dur; save(); updateStatus(); paint(); };
    row.onclick = e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      const L = cfg.photos;
      if (a === 'del') { const [gone] = L.splice(i, 1); if (gone.kind === 'video') dropVideo(gone); }
      else { const j = i + (a === 'up' ? -1 : 1); if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; }
      changed();
    };
    const adj = document.createElement('div'); adj.className = 'slide-adj'; // how this picture sits on the phone's screen
    adj.innerHTML = `<label>Illesztés <select class="fitSel"><option value="cover">Kitölti a képernyőt</option><option value="contain">Az egész kép látszik</option></select></label><label>Nagyítás % <input type="number" class="zoomIn" min="10" max="500" step="5" placeholder="100"></label><label>↔ % <input type="number" class="oxIn" min="-100" max="100" step="5" placeholder="0"></label><label>↕ % <input type="number" class="oyIn" min="-100" max="100" step="5" placeholder="0"></label><label class="edgeLbl" title="Ha a kép nem tölti ki a képernyőt, az üres sávok a kép szélének színét kapják"><input type="checkbox" class="edgeIn"> Sávok a kép széle színével</label><button type="button" class="ghost fitReset" title="Vissza az alap méretre">↺</button>`;
    const sel = adj.querySelector('.fitSel'), zi = adj.querySelector('.zoomIn'), xi = adj.querySelector('.oxIn'), yi = adj.querySelector('.oyIn');
    sel.value = p.fit === 'contain' ? 'contain' : 'cover'; zi.value = p.zoom > 0 && p.zoom !== 100 ? p.zoom : ''; xi.value = p.ox || ''; yi.value = p.oy || '';
    const put = (key, el, min, max) => { el.oninput = () => { const n = parseFloat(el.value); if (Number.isFinite(n) && (key !== 'zoom' || n > 0)) p[key] = Math.max(min, Math.min(max, n)); else delete p[key]; save(); paint(); }; };
    put('zoom', zi, 10, 500); put('ox', xi, -100, 100); put('oy', yi, -100, 100);
    const ei = adj.querySelector('.edgeIn'); ei.checked = p.edge !== false; ei.onchange = () => { if (ei.checked) delete p.edge; else p.edge = false; save(); paint(); };
    sel.onchange = () => { if (sel.value === 'contain') p.fit = 'contain'; else delete p.fit; save(); paint(); };
    adj.querySelector('.fitReset').onclick = () => { delete p.fit; delete p.zoom; delete p.ox; delete p.oy; delete p.edge; save(); renderSlideList(); paint(); };
    wrap.appendChild(adj); box.appendChild(wrap);
  });
}
/** A colour picker and a typed hex field (3 or 6 digits) kept in step; a wrong code is marked red and the previous colour stays. */
function hexPair(idC, get, set) {
  const c = $(idC), tx = $(idC + 'T'), v0 = normHex(get()) || '#000000'; c.value = v0; tx.value = v0; tx.classList.remove('bad');
  c.oninput = () => { set(c.value); tx.value = c.value; tx.classList.remove('bad'); save(); paint(); };
  tx.oninput = () => { const h = normHex(tx.value); if (h) { set(h); c.value = h; tx.classList.remove('bad'); save(); paint(); } else tx.classList.add('bad'); };
}
function bind() {
  const blank0 = k => ['total', 'videoMax', 'plateOn', 'plateOff', 'qrOn', 'qrOff'].includes(k); // 0 = automatic / the whole video: shown as an empty field
  const num = (id, key, min, max) => { const el = $(id); el.value = cfg[key] || (blank0(key) ? '' : cfg[key]); el.oninput = () => { const v = el.value === '' && blank0(key) ? 0 : +el.value; if (Number.isFinite(v)) { cfg[key] = v === 0 && blank0(key) ? 0 : Math.max(min, Math.min(max, v)); changed(); } }; };
  { // the phone's swing angle, side and tempo (the angle is only used by the 'spin' motion)
    const ang = $('spinAngle'), dir = $('spinDir'), tin = $('turnIn'), tout = $('turnOut'), row = $('spinRow');
    ang.value = cfg.spinAngle ?? 75; dir.value = cfg.spinDir === 'right' ? 'right' : 'left'; tin.value = cfg.turnIn ?? 1.2; tout.value = cfg.turnOut ?? 0.9;
    ang.oninput = () => { const v = parseFloat(ang.value); if (Number.isFinite(v)) { cfg.spinAngle = Math.max(0, Math.min(360, v)); changed(); } };
    dir.onchange = () => { cfg.spinDir = dir.value; changed(); };
    tin.oninput = () => { const v = parseFloat(tin.value); if (v > 0) { cfg.turnIn = Math.max(0.3, Math.min(5, v)); changed(); } };
    tout.oninput = () => { const v = parseFloat(tout.value); if (v > 0) { cfg.turnOut = Math.max(0.3, Math.min(5, v)); changed(); } };
    row.hidden = cfg.motion === 'slide' || cfg.motion === 'side'; $('motion').addEventListener('change', () => { row.hidden = $('motion').value !== 'spin'; });
  }
  num('px', 'x', -1000, 8000); num('py', 'y', -1000, 8000); num('scale', 'scale', 20, 300); num('hold', 'hold', 0.5, 30); num('fade', 'fade', 0, 5);
  num('videoMax', 'videoMax', 1, 120); num('total', 'total', 3, 600);
  for (const k of ['plate', 'qr']) { num(k + 'On', k + 'On', 0, 600); num(k + 'Off', k + 'Off', 0.1, 600); }
  for (const k of ['plate', 'qr', 'phone']) { const el = $(k + 'Show'); el.checked = cfg[k + 'Show'] !== false; el.onchange = () => { cfg[k + 'Show'] = el.checked; changed(); }; }
  { // optional caption line under the QR code: text, colour and its look (size, font, spacing, outline, shadow)
    const on = $('qrCap'), tx = $('qrCapText'); on.checked = !!cfg.qrCap; tx.value = cfg.qrCapText || ''; $('qrCapRow').hidden = $('qrCapStyleBox').hidden = !cfg.qrCap;
    on.onchange = () => { cfg.qrCap = on.checked; $('qrCapRow').hidden = $('qrCapStyleBox').hidden = !on.checked; changed(); };
    tx.oninput = () => { cfg.qrCapText = tx.value; changed(); };
    hexPair('qrCapColor', () => cfg.qrCapColor, v => { cfg.qrCapColor = v; });
    $('qrCapStyle').innerHTML = styleHtml('qcs'); bindStyle(document, 'qcs', cfg.qrCapSt, changed);
  }
  { // the title plate: a look for each line, and the size of the logo
    $('titleStyle1').innerHTML = styleHtml('ts1'); bindStyle(document, 'ts1', cfg.title.s1, changed);
    $('titleStyle2').innerHTML = styleHtml('ts2'); bindStyle(document, 'ts2', cfg.title.s2, changed);
    const ik = $('iconK'); ik.value = cfg.title.iconK ?? 100; ik.oninput = () => { const v = parseFloat(ik.value); if (v > 0) { cfg.title.iconK = Math.max(20, Math.min(300, v)); changed(); } };
  }
  for (const o of OBJ) {
    const put = (key, v) => { cfg[key] = Math.round(lim(v) * 10) / 10; };
    // 'arányos' tick: the other side follows with the ratio the box had when the field was entered (so typing 4, 48, 480 does not distort it)
    let ratio = 1; const grab = () => { const z = objSize(cfg, o.k); ratio = z.h / z.w; };
    $(o.w).onfocus = $(o.h).onfocus = grab;
    $(o.w).oninput = () => { const v = parseFloat($(o.w).value); if (v > 0) { put(o.k + 'W', v); if (cfg[o.lock]) put(o.k + 'H', v * ratio); changed(); } };
    $(o.h).oninput = () => { const v = parseFloat($(o.h).value); if (v > 0) { put(o.k + 'H', v); if (cfg[o.lock]) put(o.k + 'W', v / ratio); changed(); } };
    $(o.dy).value = cfg[o.dy] || ''; $(o.dy).oninput = () => { const v = parseFloat($(o.dy).value); cfg[o.dy] = Number.isFinite(v) ? Math.max(-2000, Math.min(2000, v)) : 0; changed(); };
    $(o.lock).checked = !!cfg[o.lock]; $(o.lock).onchange = () => { cfg[o.lock] = $(o.lock).checked; save(); };
    hexPair(o.bg, () => cfg[o.bg], v => { cfg[o.bg] = v; });
    $(o.a).value = cfg[o.a]; $(o.a).oninput = () => { const v = parseFloat($(o.a).value); cfg[o.a] = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; save(); paint(); };
    if (o.border) { $(o.border).checked = cfg[o.border] !== false; $(o.border).onchange = () => { cfg[o.border] = $(o.border).checked; save(); paint(); }; }
  }
  document.querySelectorAll('.fitPic').forEach(btn => { btn.onclick = () => fitToPicture(btn.dataset.obj); });
  syncPx();
  if (cfg.motion === 'rotate') cfg.motion = 'spin'; // the old default name: the new turn about its own axis (the old squeeze-in is 'side')
  $('motion').value = cfg.motion === 'slide' ? 'slide' : cfg.motion === 'side' ? 'side' : 'spin'; $('motion').onchange = () => { cfg.motion = $('motion').value; changed(); };
  $('tilt').checked = cfg.tilt !== false; $('tilt').onchange = () => { cfg.tilt = $('tilt').checked; changed(); };
  { // what the sway is: the small old rock, or a constant swing about the vertical axis (angle + seconds per swing)
    const kind = $('swayKind'), ang = $('swayAngle'), per = $('swayPeriod'), row = $('swayRow');
    kind.value = cfg.swayKind === 'yaw' ? 'yaw' : 'tilt'; ang.value = cfg.swayAngle ?? 25; per.value = cfg.swayPeriod ?? 4;
    const vis = () => { row.hidden = kind.value !== 'yaw'; };
    kind.onchange = () => { cfg.swayKind = kind.value; vis(); changed(); };
    ang.oninput = () => { const v = parseFloat(ang.value); if (Number.isFinite(v)) { cfg.swayAngle = Math.max(0, Math.min(80, v)); changed(); } };
    per.oninput = () => { const v = parseFloat(per.value); if (v > 0) { cfg.swayPeriod = Math.max(1, Math.min(20, v)); changed(); } };
    vis();
  }
  for (const k of ['line1', 'line2']) { const el = $(k); el.value = cfg.title[k]; el.oninput = () => { cfg.title[k] = el.value; changed(); }; }
  for (const k of ['c1', 'c2']) hexPair(k, () => cfg.title[k], v => { cfg.title[k] = v; });
  for (const r of document.querySelectorAll('input[name=tMode]')) { r.checked = r.value === cfg.title.mode; r.onchange = () => { if (r.checked) { cfg.title.mode = r.value; changed(); } }; }
  const pick = (id, max, png, set) => { $(id).onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) { try { await set(f, await readImage(f, max, png)); } catch (err) { $('warn').textContent = `Nem olvasható kép: ${f.name}`; } } changed(); }; };
  pick('titleImage', 900, true, (f, src) => { cfg.title.image = src; cfg.title.mode = 'image'; document.querySelector('input[name=tMode][value=image]').checked = true; });
  pick('titleIcon', 400, true, (f, src) => { cfg.title.icon = src; });
  pick('qrFile', 800, true, (f, src) => { cfg.qr.image = src; delete cfg.qr.url; $('qrUrl').value = ''; });
  $('qrUrl').value = cfg.qr.url || ''; $('qrMake').onclick = makeQr; $('qrUrl').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); makeQr(); } };
  $('photoFiles').onchange = async e => { // photos and videos in one box, added in the order they were chosen
    const fs = [...e.target.files]; e.target.value = '';
    for (const f of fs) {
      try { if (f.type.startsWith('video/')) await addVideo(f); else cfg.photos.push({ src: await readImage(f, 900, false), name: f.name }); }
      catch (err) { $('warn').textContent = `Nem olvasható fájl: ${f.name}`; }
    }
    changed();
  };
  $('clearIcon').onclick = () => { cfg.title.icon = null; changed(); };
  $('clearQr').onclick = () => { cfg.qr.image = null; delete cfg.qr.url; $('qrUrl').value = ''; changed(); };
  $('clearTitleImg').onclick = () => { cfg.title.image = null; changed(); };
  $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Szünet' : 'Lejátszás'; last = 0; if (!playing) { driving = false; preview.stop(); paint(); } else preview.start(t); };
  $('seek').oninput = () => { preview.stop(); playing = false; driving = false; $('play').textContent = 'Lejátszás'; t = +$('seek').value; paint(); };
  $('bgView').value = bgView; $('bgView').onchange = () => { bgView = $('bgView').value; paint(); };
  $('keyBg').value = cfg.bg; $('keyBg').onchange = () => { cfg.bg = $('keyBg').value; save(); updateStatus(); };
  $('reset').onclick = () => { if (confirm('Minden beállítás és feltöltött kép / videó törlése?')) { for (const p of cfg.photos) if (p.kind === 'video') dropVideo(p); idb.del(INTRO_ID).catch(() => {}); preview.forget(INTRO_ID); cfg = clone(WEBSHOP_DEFAULTS); try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ } bind(); changed(); } };
  $('png').onclick = () => download(canvasToBlobFrame(t), 'webshop.png');
  $('video').onclick = recordVideo;
  // closeable sections: the open / closed state is remembered per browser
  const OPEN = 'nbia.webshop.open', boxes = [...document.querySelectorAll('details.box')];
  let mem = {}; try { mem = JSON.parse(localStorage.getItem(OPEN) || '{}') || {}; } catch (e) { mem = {}; }
  const keep = () => { const o = {}; for (const b of boxes) o[b.dataset.key] = b.open; try { localStorage.setItem(OPEN, JSON.stringify(o)); } catch (e) { /* ignore */ } };
  for (const b of boxes) { if (b.dataset.key in mem) b.open = !!mem[b.dataset.key]; b.ontoggle = keep; }
  $('openAll').onclick = () => { boxes.forEach(b => { b.open = true; }); keep(); };
  $('closeAll').onclick = () => { boxes.forEach(b => { b.open = false; }); keep(); };
  $('soundBody').innerHTML = SOUND_HTML;
  bindSoundUi({ $, getCfg: () => cfg, save, idb, preview, onChange: () => { updateStatus(); if (playing) preview.start(t); else preview.stop(); } });
  bindSize();
  renderSlideList(); updateStatus();
}

// ───────────────────────── sound (graphics/js/soundmix.js; off by default) ─────────────────────────
const soundCues = () => webshopCues(cfg, timeline(cfg));
const preview = makePreview(soundCues, () => timeline(cfg).total, id => idb.get(id));
/** The whole loop's sound for an export: { mix, note } – mix null = silent file; note says why when sound was asked for but could not be added. */
async function exportSound(total) {
  const cues = soundCues(); if (!cues.length) return { mix: null, note: cfg.sound && cfg.sound.on ? 'Nincs mit hangosítani (nincs videó a diák között és nincs hangeffekt).' : '' };
  const bufs = await loadBuffers(cues, id => idb.get(id), preview.cache), silent = cues.filter(c => !bufs.get(c.id)).map(c => c.label);
  const mix = await renderMix(cues, bufs, total);
  return { mix, bufs, cues, note: silent.length ? `Nincs hang ebben: ${silent.join(', ')}.` : '' };
}
// ───────────────────────── export ─────────────────────────
const off = document.createElement('canvas'); off.width = W; off.height = H;
function canvasToBlobFrame(time) { drawFrame(off, time, cfg, null); return new Promise(res => off.toBlob(res, 'image/png')); }
async function download(blobOrPromise, name) {
  const b = await blobOrPromise, a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const FPS = 60;
/** Resolves when a video element has really arrived at second `t` (its frame can be drawn then). */
function seekTo(el, t) {
  return new Promise(res => {
    if (el.readyState >= 2 && Math.abs(el.currentTime - t) < 0.002 && !el.seeking) return res();
    let done = false; const fin = () => { if (!done) { done = true; el.removeEventListener('seeked', fin); res(); } };
    el.addEventListener('seeked', fin); el.currentTime = t; setTimeout(fin, 2000); // never hang on a broken file
  });
}
/** Before an offline frame: every video that is on screen at that moment is put on the exact second its slide's clock asks for (no playback, no drift, no skipped frames). */
async function prepareVideos(time) {
  const ph = stateAt(time, cfg).photo, want = [[ph.i, ph.li]];
  if (ph.mix > 0 && ph.j !== ph.i) want.push([ph.j, ph.lj]);
  const jobs = [];
  for (const [idx, local] of want) {
    const sl = cfg.photos[idx], v = sl && sl.kind === 'video' ? vids.get(sl.vid) : null; if (!v) continue;
    v.el.pause(); const d = finiteDur(v.el) || sl.vdur || 1;
    // +1.5 ms: a time exactly half way between two source frames would be rounded either way by float noise; the nudge makes every such choice the same one (a clean 1-0-1-0 cadence for a 30 fps clip)
    // never wraps: before the start it is the first frame, after the end the last one
    jobs.push(seekTo(v.el, Math.min(Math.max(0, local) + 0.0015, Math.max(0, d - 0.004))));
  }
  await Promise.all(jobs);
}
/**
 * MP4 on a key colour, rendered FRAME BY FRAME (owner 2026-11-28: the video inside the phone looked awful when recorded in real time – the picture
 * stuttered whenever the computer could not keep up). Every frame is exactly 1/60 s after the previous one, the videos are sought to the exact frame,
 * and it does not matter how fast the computer is. Returns null when the browser cannot encode H.264 (then the real-time recording is used).
 */
async function exportMp4(key, total) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const conf = { codec: 'avc1.64002A', width: W, height: H, bitrate: 16e6, framerate: FPS, latencyMode: 'quality' };
  const sup = await VideoEncoder.isConfigSupported(conf).catch(() => null); if (!sup || !sup.supported) return null;
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
  const snd = await exportSound(total); let codec = null;
  if (snd.mix) { codec = await pickAudioCodec(snd.mix.sampleRate); if (!codec) snd.note = 'Ez a böngésző nem tud hangot kódolni az MP4-be (sem AAC-t, sem Opust): a fájl hang nélkül készült.'; }
  if (snd.note) $('warn').textContent = snd.note;
  const target = new ArrayBufferTarget(), muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H }, ...(codec ? { audio: { codec: codec.mux, numberOfChannels: 2, sampleRate: snd.mix.sampleRate } } : {}), fastStart: 'in-memory' }); // no frameRate: the timestamps stay exact (the length is exact to the microsecond)
  let err = null; const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { err = e; } });
  enc.configure(conf);
  const n = Math.max(1, Math.ceil(total * FPS - 1e-9)); // enough 1/60 s frames to cover the length; the last one is shortened so the file lasts exactly `total`
  for (let i = 0; i < n; i++) {
    const time = Math.min(i / FPS, total - 0.0001);
    await prepareVideos(time); drawFrame(off, time, cfg, key);
    const f = new VideoFrame(off, { timestamp: Math.round(i * 1e6 / FPS), duration: i === n - 1 ? Math.max(1, Math.round(total * 1e6) - Math.round(i * 1e6 / FPS)) : Math.round(1e6 / FPS) });
    enc.encode(f, { keyFrame: i % 120 === 0 }); f.close();
    if (err) throw err;
    while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 4));
    if (i % 10 === 0) { $('status').textContent = `Kocka-kocka felvétel… ${Math.round(100 * i / n)} % (${i}/${n} kocka)`; await new Promise(r => setTimeout(r, 0)); } // let the page breathe
  }
  await enc.flush(); if (err) throw err;
  if (codec) await encodeAudio(snd.mix, muxer, codec);
  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}
/**
 * One loop as a video, 1920×1080, 60 fps, silent. Key colour (magenta / green) → MP4 rendered frame by frame (smooth whatever the computer's speed);
 * TRANSPARENT → VP9 WebM with alpha (for OBS) recorded in real time, because a browser cannot encode transparency frame by frame.
 */
async function recordVideo() {
  if (recording) return;
  const clear = cfg.bg === 'transparent', key = clear ? null : (KEY[cfg.bg] || KEY.magenta), total = timeline(cfg).total;
  recording = true; driving = false; $('video').disabled = true;
  const wasPlaying = playing; playing = false; preview.stop(); // the preview stands still: it would fight the export over the video elements
  try {
    if (!clear) {
      let blob = null;
      try { blob = await exportMp4(key, total); } catch (e) { blob = null; $('warn').textContent = 'A kocka-kocka felvétel nem sikerült, valós idejű felvételre váltok.'; }
      if (blob) { await download(blob, 'webshop.mp4'); return; }
    }
    // real time (transparent WebM, or a browser without H.264 encoding)
    const types = clear ? ['video/webm;codecs=vp9'] : ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) { $('warn').textContent = clear ? 'Az átlátszó videót csak Chrome / Edge tudja menteni (VP9 WebM) – vagy válassz magenta / zöld hátteret.' : 'Ez a böngésző nem tud videót rögzíteni – használd a PNG-képet vagy egy Chrome / Edge böngészőt.'; return; }
    await Promise.all([...vids.values()].map(v => { v.el.pause(); return seekTo(v.el, 0); })); // every video waits on its first frame, so no slide has to seek in the middle of the recording
    driving = true;
    const snd = await exportSound(total); if (snd.note) $('warn').textContent = snd.note;
    let stream = off.captureStream(60), ac = null, dest = null;
    if (snd.mix) { ac = new AudioContext(); dest = ac.createMediaStreamDestination(); await ac.resume().catch(() => {}); stream = new MediaStream([...stream.getVideoTracks(), ...dest.stream.getAudioTracks()]); }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(res => { rec.onstop = res; });
    rec.start(); const t0 = performance.now();
    if (ac) scheduleCues(ac, dest, snd.cues, snd.bufs, 0, ac.currentTime + 0.02, total); // the sound starts together with the picture's clock
    await new Promise(res => { const step = () => { const el = (performance.now() - t0) / 1000; drawFrame(off, Math.min(el, total - 0.001), cfg, key); $('status').textContent = `Valós idejű felvétel… ${Math.round(100 * el / total)} %`; el >= total ? res() : requestAnimationFrame(step); }; step(); });
    rec.stop(); await done; driving = false; if (ac) ac.close().catch(() => {});
    await download(new Blob(chunks, { type: mime.split(';')[0] }), 'webshop.' + (mime.startsWith('video/mp4') ? 'mp4' : 'webm'));
  } finally {
    recording = false; driving = false; playing = wasPlaying; last = 0; $('video').disabled = false; paint(); updateStatus(); if (wasPlaying) preview.start(t);
  }
}

// ───────────────────────── start ─────────────────────────
(async () => {
  try { await loadFonts('fonts/'); } catch (e) { /* the plate falls back to a system font; the page still works */ }
  await restoreVideos();
  bind(); paint(); requestAnimationFrame(tick);
  // hooks for the tests: pure time travel, no timers
  window.__webshop = { seek: x => { playing = false; driving = false; t = x; paint(); }, config: () => cfg, soundCues: () => soundCues(), state: () => stateAt(t, cfg), total: () => timeline(cfg).total, timeline: () => timeline(cfg), draw: (x, bg) => { driving = false; drawFrame(off, x, cfg, bg); return off; }, play: x => { t = x; playing = true; last = 0; $('play').textContent = 'Szünet'; }, videoProbe: id => { const v = vids.get(id); return v ? { ct: v.el.currentTime, paused: v.el.paused, ended: v.el.ended } : null; }, videoReady: id => { const v = vids.get(id); return !!v && v.el.readyState >= 2; }, ready: true };
})();
