// Corner insert: editor + preview + export (page graphics/corner.html). The animation itself is graphics/js/corner-anim.js (a pure function of time).
// The video handling and the export follow the (finished) Webshop insert, graphics/js/webshop.js, which is NOT touched.
import { CORNER_DEFAULTS, sidesFor, outSize, OUT_PRESETS, stateAt, timeline, layout, fixPlacement, unrollRect, hasExtraQr, wipeRect, slideOffset, gradientLine, normHex, fitRect, holdSeconds, rgba } from './corner-anim.js';
import { slideFit, captionSplit } from './webshop-anim.js';
import { fixStyles, sizeK, familyOf, drawStyled, fitPx, styleHtml, bindStyle } from './textstyle.js';
import { loadFonts, FONT_FAMILIES } from './engine.js';
import qrcode from '../vendor/qrcode-generator.mjs';
import { SOUND_HTML, INTRO_ID, normSound, cornerCues, loadBuffers, renderMix, pickAudioCodec, encodeAudio, scheduleCues, makePreview, bindSoundUi } from './soundmix.js';

let W = 1920, H = 1080; // the size of the output picture (applySize)
const KEY = { magenta: '#ff00ff', green: '#00b140' }, STORE = 'nbia.corner.v1', MAX_VIDEO_MB = 80, FPS = 60;
const $ = id => document.getElementById(id);
const canvas = $('c');
let ctx = canvas.getContext('2d'); // drawFrame() points it at its target for one frame
const clone = o => JSON.parse(JSON.stringify(o));
let cfg = load(), t = 0, playing = true, last = 0, bgView = 'checker', recording = false, driving = false;
const imgs = new Map(); // dataURL → decoded image
let vid = null; // { el: <video>, url, copy, copyAt } – the one video of the box (the file itself lives in IndexedDB)

function load() {
  const d = clone(CORNER_DEFAULTS);
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && typeof s === 'object') return fixStyles({ ...d, ...s, title: { ...d.title, ...(s.title || {}) }, content: { ...d.content, ...(s.content || {}) }, sound: normSound(s.sound), fill: { ...d.fill, ...(s.fill || {}) } });
  } catch (e) { /* private mode / bad data: defaults */ }
  return d;
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(cfg)); $('warn').textContent = ''; }
  catch (e) { $('warn').textContent = 'A böngésző tárhelye megtelt: a beállítások újraindítás után elvesznek (kisebb képet tölts fel).'; }
}
function pic(src) {
  if (!src) return null;
  let im = imgs.get(src);
  if (!im) { im = new Image(); im.src = src; imgs.set(src, im); im.onload = () => paint(); }
  return im.complete && im.naturalWidth ? im : null;
}

// ───────────────────────── the video (IndexedDB, like the Webshop insert) ─────────────────────────
const idb = {
  db: null,
  open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open('nbia-corner', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
  async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const q = fn(db.transaction('videos', mode).objectStore('videos')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  put(id, blob) { return this.tx('readwrite', s => s.put(blob, id)); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
};
const finiteDur = el => (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
function makeVideo(blob) {
  const el = document.createElement('video'), url = URL.createObjectURL(blob);
  el.muted = true; el.loop = false; el.playsInline = true; el.preload = 'auto'; el.src = url;
  return new Promise((res, rej) => { el.onloadedmetadata = () => res({ el, url }); el.onerror = () => rej(new Error('video')); });
}
async function restoreVideo() {
  const c = cfg.content; if (!c.vid) return;
  try { const blob = await idb.get(c.vid); if (!blob) throw new Error('missing'); vid = await makeVideo(blob); c.vdur = finiteDur(vid.el) || c.vdur; }
  catch (e) { c.vid = null; c.vdur = 0; c.name = ''; $('warn').textContent = 'A videó nem található a böngésző tárhelyében (törölték?): töltsd fel újra.'; save(); }
}
function dropVideo() {
  if (cfg.content.vid) preview.forget(cfg.content.vid);
  if (vid) { vid.el.pause(); URL.revokeObjectURL(vid.url); vid = null; }
  if (cfg.content.vid) idb.del(cfg.content.vid).catch(() => {});
  cfg.content.vid = null; cfg.content.vdur = 0; cfg.content.name = '';
}
/** The frame of the video for the open-phase clock `local`: its first frame until the box is open, it plays, the last frame stays (never wraps back to the start). */
let used = false;
function videoImage(local) {
  if (!vid) return null;
  const el = vid.el; used = true;
  const d = finiteDur(el) || cfg.content.vdur || 1, end = Math.max(0, d - 0.004), target = Math.min(Math.max(0, local), end), run = local > 0.0005 && local < end;
  const ready = el.readyState >= 2 && !el.seeking;
  if (ready) { // a recent copy of the last good frame is drawn while the browser is busy seeking (a seeking video has no frame)
    const now = performance.now();
    if (!vid.copy || now - vid.copyAt > 200) {
      const k = Math.min(1, 1280 / Math.max(el.videoWidth || 1, el.videoHeight || 1)), cw = Math.max(1, Math.round((el.videoWidth || 1) * k)), ch = Math.max(1, Math.round((el.videoHeight || 1) * k));
      if (!vid.copy) vid.copy = document.createElement('canvas');
      if (vid.copy.width !== cw || vid.copy.height !== ch) { vid.copy.width = cw; vid.copy.height = ch; }
      vid.copy.getContext('2d').drawImage(el, 0, 0, cw, ch); vid.copyAt = now;
    }
  }
  if (el.readyState >= 2 && !el.seeking) {
    if (driving && run) {
      if (el.paused && Math.abs(el.currentTime - target) > 0.05) el.currentTime = target;
      else if (el.paused) el.play().catch(() => {});
      else if (Math.abs(el.currentTime - target) > 0.25) el.currentTime = target;
    } else { if (!el.paused) el.pause(); if (Math.abs(el.currentTime - target) > 0.04) el.currentTime = target; }
  }
  return ready && !el.seeking ? el : (vid.copy || (el.readyState >= 2 ? el : null));
}

// ───────────────────────── drawing ─────────────────────────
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
  if (ti.mode === 'image') { const im = pic(ti.image); if (im) { const [nw, nh] = dim(im); ctx.drawImage(im, ...fitRect(nw, nh, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 'contain')); } return; }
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
  const k = c.content.kind, inset = k === 'qr' || c.content.fit !== 'cover' ? 8 : 0, a = [P.x + inset, P.y + inset, P.w - 2 * inset, P.h - 2 * inset];
  ctx.save(); ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
  if (k === 'qr') { const ch = qrCaption(c, P); a[3] -= ch; }
  const im = k === 'video' ? videoImage(stateAt(t0, c).li) : pic(k === 'qr' ? c.content.qrImage : c.content.image);
  if (im) { const [nw, nh] = dim(im); ctx.drawImage(im, ...(k === 'qr' ? fitRect(nw, nh, ...a, 'contain') : slideFit(nw, nh, ...a, c.content))); } // a picture / video: fit, zoom and shift as set (like the Webshop's phone screen)
  else if (k === 'qr') placeholderQr(P);
  ctx.restore();
}
/** The optional extra QR panel between the headline and the picture / video. */
function extraQrPanel(c, P) {
  ctx.fillStyle = rgba(c.panelBg, c.panelBgA); ctx.fillRect(P.x, P.y, P.w, P.h);
  const im = pic(c.content.xqrImage), ch = qrCaption(c, P);
  if (im) { const [nw, nh] = dim(im); ctx.drawImage(im, ...fitRect(nw, nh, P.x + 8, P.y + 8, P.w - 16, P.h - 16 - ch, 'contain')); } else placeholderQr(P);
}
function placeholderQr(P) { ctx.fillStyle = '#b8b8b8'; ctx.font = `${Math.min(P.w, P.h) * 0.3}px "${FONT_FAMILIES.regular}"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('QR', P.x + P.w / 2, P.y + P.h / 2); }
function panels(c, L) { mediaPanel(c, L.panel); if (L.qrPanel) extraQrPanel(c, L.qrPanel); }
let t0 = 0; // the time of the frame being drawn (panel() asks the state for the video clock)
/** One frame at `time` into `target` on `bg` (a colour, or null = transparent). Nothing but the config and the time decide the picture. */
export function drawFrame(target, time, c, bg) {
  const keep = ctx; ctx = target.getContext('2d'); used = false; t0 = time;
  try {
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
    if (vid && !used && !vid.el.paused) vid.el.pause(); // a video that is not on screen does not keep playing
    if (vid && !used && !recording && vid.el.readyState >= 2 && !vid.el.seeking && vid.el.currentTime > 0.04) vid.el.currentTime = 0; // waits on its first frame for the next loop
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
  for (const id of ['outW', 'outH']) $(id).oninput = () => { const v = parseFloat($(id).value); if (v > 0) { cfg[id] = v; applySize(); save(); show(); paint(); } };
  show(); applySize();
}

// ───────────────────────── editor ─────────────────────────
async function readImage(file, max, png) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.9);
}
/** A QR code for a typed link, drawn in the browser (nothing is sent anywhere): black modules on white, a small quiet zone, a big PNG scaled down crisply. */
export function qrDataUrl(text) {
  const q = qrcode(0, 'M'); let data = String(text).trim(); try { data = encodeURI(decodeURI(data)); } catch (e) { /* keep as typed */ }
  q.addData(data); q.make();
  const n = q.getModuleCount(), quiet = 2, mods = n + 2 * quiet, px = Math.max(4, Math.ceil(800 / mods)), c = document.createElement('canvas'); c.width = c.height = mods * px;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + quiet) * px, (r + quiet) * px, px, px);
  return c.toDataURL('image/png');
}
/** Makes a QR code from the link in the field `urlId` and hands the picture to `put` (the main QR panel or the extra one). */
function makeQrFrom(urlId, put) {
  const url = $(urlId).value.trim(); if (!url) { $('warn').textContent = 'Írd be a linket, amiből a QR-kód készül.'; return; }
  try { put(qrDataUrl(url), url); $('warn').textContent = ''; showKind(); changed(); }
  catch (e) { $('warn').textContent = 'Ebből a linkből nem lehet QR-kódot készíteni (túl hosszú?).'; }
}
const makeQr = () => makeQrFrom('qrUrl', (img, url) => { cfg.content.qrImage = img; cfg.content.url = url; cfg.content.kind = 'qr'; });
const makeXqr = () => makeQrFrom('xqrUrl', (img, url) => { cfg.content.xqrImage = img; cfg.content.xurl = url; });
async function addVideo(file) {
  if (file.size > MAX_VIDEO_MB * 1048576) { $('warn').textContent = `A videó túl nagy (${Math.round(file.size / 1048576)} MB, legfeljebb ${MAX_VIDEO_MB} MB): ${file.name}`; return; }
  dropVideo();
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), v = await makeVideo(file); vid = v;
  let kept = true; try { await idb.put(id, file); } catch (e) { kept = false; }
  if (!kept) $('warn').textContent = 'A videó csak erre a munkamenetre marad meg (a böngésző nem engedi tárolni): újratöltés után újra fel kell tölteni.';
  Object.assign(cfg.content, { kind: 'video', vid: id, vdur: finiteDur(v.el), name: file.name });
}
const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function updateStatus() {
  const c = cfg.content, miss = [];
  if (c.kind === 'qr' && !c.qrImage) miss.push('QR-kód'); if (c.kind === 'image' && !c.image) miss.push('kép'); if (c.kind === 'video' && !c.vid) miss.push('videó');
  if (cfg.title.mode === 'image' && !cfg.title.image) miss.push('címkép');
  if (hasExtraQr(cfg) && !c.xqrImage) miss.push('extra QR-kód');
  $('status').textContent = miss.length ? `Hiányzik: ${miss.join(', ')} (üresen jelenik meg).` : '';
  if (cfg.bg === 'transparent' && c.kind === 'video' && c.vid) $('status').textContent += ' Videó + átlátszó háttér: a felvétel valós idejű, a videó szaggathat – a szaggatásmentes, kocka-kocka MP4-hez válassz magenta / zöld hátteret.';
  $('titleText').hidden = cfg.title.mode !== 'text'; $('titleImg').hidden = cfg.title.mode !== 'image';
  $('grad2').hidden = cfg.fill.mode !== 'gradient';
  const tl = timeline(cfg); $('lenInfo').textContent = `Egy kör ${tl.total.toFixed(2)} mp, a doboz ${tl.hold.toFixed(2)} mp-ig áll nyitva${+cfg.hold > 0 ? '' : ' (automatikus)'}.`;
  const cn = c.kind === 'video' && c.name ? `Videó: ${String(c.name).replace(/[<>&]/g, '')} (${(+c.vdur || 0).toFixed(1)} mp)` : ''; $('contentName').textContent = cn;
}
function showKind() {
  const k = cfg.content.kind;
  $('kQr').hidden = k !== 'qr'; $('kImage').hidden = k !== 'image'; $('kVideo').hidden = k !== 'video'; $('fitRow').hidden = $('placeRow').hidden = $('placeHint').hidden = k === 'qr';
  $('xqrBox').hidden = k === 'qr'; $('xqrFields').hidden = !cfg.xqr; // an extra QR code only makes sense next to a picture / video
  for (const r of document.querySelectorAll('input[name=kind]')) r.checked = r.value === k;
}
function fillFrom() {
  const pl = fixPlacement(cfg), names = { left: 'Balról', right: 'Jobbról', top: 'Felülről', bottom: 'Alulról' };
  $('corner').value = pl.corner; $('from').innerHTML = sidesFor(cfg).map(s => `<option value="${s}">${names[s]}</option>`).join(''); $('from').value = pl.from;
  cfg.corner = pl.corner; cfg.from = pl.from;
  $('free').checked = !!cfg.free; $('cornerRow').hidden = $('marginRow').hidden = !!cfg.free; $('freeRow').hidden = !cfg.free; // a free box has no corner and no margins
}
function syncPx() {
  const set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
  set('wPx', Math.round(cfg.w)); set('hhPx', Math.round(cfg.hh)); set('hPx', Math.round(cfg.hh + cfg.bh + (hasExtraQr(cfg) ? +cfg.qh || 170 : 0)));
}
function changed() { save(); updateStatus(); syncPx(); paint(); if (playing) preview.start(t); }
/** colour picker + hex text field, kept in step; a wrong hex code is marked red and the previous colour stays. */
function hexField(idC, idT, get, set) {
  const c = $(idC), tx = $(idT), show = () => { const v = normHex(get()) || '#000000'; c.value = v; tx.value = v; tx.classList.remove('bad'); };
  c.oninput = () => { set(c.value); tx.value = c.value; tx.classList.remove('bad'); save(); paint(); };
  tx.oninput = () => { const h = normHex(tx.value); if (h) { set(h); c.value = h; tx.classList.remove('bad'); save(); paint(); } else tx.classList.add('bad'); };
  show(); return show;
}
let shows = [];
function bind() {
  shows = [];
  const num = (id, get, set, lo, hi) => { const el = $(id); el.value = get(); el.oninput = () => { const v = parseFloat(el.value); if (Number.isFinite(v)) { set(lim(v, lo, hi)); changed(); } }; };
  num('scale', () => cfg.scale, v => { cfg.scale = v; }, 10, 500); num('pad', () => cfg.pad, v => { cfg.pad = v; }, 0, 60); num('radius', () => cfg.radius, v => { cfg.radius = v; }, 0, 80);
  num('mx', () => cfg.mx, v => { cfg.mx = v; }, -500, 4096); num('my', () => cfg.my, v => { cfg.my = v; }, -500, 4096);
  num('fillA', () => cfg.fillA, v => { cfg.fillA = v; }, 0, 100); num('pBgA', () => cfg.panelBgA, v => { cfg.panelBgA = v; }, 0, 100); num('fAngle', () => cfg.fill.angle, v => { cfg.fill.angle = v; }, 0, 360);
  const hold = $('hold'); hold.value = cfg.hold > 0 ? cfg.hold : ''; hold.oninput = () => { const v = parseFloat(hold.value); cfg.hold = Number.isFinite(v) && v > 0 ? lim(v, 0.5, 120) : 0; changed(); };
  // size: width / headline / total height each on their own; the optional 'arányos' tick scales the whole box (width, headline, panel) together
  let base = { w: 1, hh: 1, bh: 1, qh: 1 }; const grab = () => { base = { w: cfg.w, hh: cfg.hh, bh: cfg.bh, qh: cfg.qh }; };
  for (const id of ['wPx', 'hPx', 'hhPx']) $(id).onfocus = grab;
  const scaleAll = f => { cfg.w = lim(Math.round(base.w * f * 10) / 10, 60, 1800); cfg.hh = lim(Math.round(base.hh * f * 10) / 10, 20, 400); cfg.bh = lim(Math.round(base.bh * f * 10) / 10, 20, 1000); cfg.qh = lim(Math.round(base.qh * f * 10) / 10, 40, 800); };
  $('wPx').oninput = () => { const v = parseFloat($('wPx').value); if (!(v > 0)) return; if ($('lock').checked) scaleAll(v / base.w); else cfg.w = lim(v, 60, 1800); changed(); };
  $('hPx').oninput = () => { const v = parseFloat($('hPx').value); if (!(v > 0)) return; const qh = hasExtraQr(cfg) ? +cfg.qh || 170 : 0; if ($('lock').checked) scaleAll(v / (base.hh + base.bh + (hasExtraQr(cfg) ? base.qh : 0))); else cfg.bh = lim(v - cfg.hh - qh, 20, 1000); changed(); };
  $('hhPx').oninput = () => { const v = parseFloat($('hhPx').value); if (v > 0) { cfg.hh = lim(v, 20, 400); changed(); } };
  $('lock').checked = !!cfg.lock; $('lock').onchange = () => { cfg.lock = $('lock').checked; save(); };
  syncPx();
  num('cx', () => Math.round(cfg.cx), v => { cfg.cx = v; }, -1000, 8000); num('cy', () => Math.round(cfg.cy), v => { cfg.cy = v; }, -1000, 8000);
  $('free').onchange = () => { // switching to free keeps the box where it is: (cx, cy) start at its present middle point
    if ($('free').checked) { const L = layout(cfg); cfg.cx = Math.round(L.x + L.w / 2); cfg.cy = Math.round(L.y + L.h / 2); $('cx').value = cfg.cx; $('cy').value = cfg.cy; }
    cfg.free = $('free').checked; fillFrom(); changed();
  };
  $('corner').onchange = () => { cfg.corner = $('corner').value; fillFrom(); changed(); }; $('from').onchange = () => { cfg.from = $('from').value; changed(); }; fillFrom();
  for (const r of document.querySelectorAll('input[name=fillMode]')) { r.checked = r.value === cfg.fill.mode; r.onchange = () => { if (r.checked) { cfg.fill.mode = r.value; changed(); } }; }
  shows.push(hexField('f1', 'f1T', () => cfg.fill.c1, v => { cfg.fill.c1 = v; }), hexField('f2', 'f2T', () => cfg.fill.c2, v => { cfg.fill.c2 = v; }), hexField('pBg', 'pBgT', () => cfg.panelBg, v => { cfg.panelBg = v; }),
    hexField('c1', 'c1T', () => cfg.title.c1, v => { cfg.title.c1 = v; }), hexField('c2', 'c2T', () => cfg.title.c2, v => { cfg.title.c2 = v; }));
  for (const k of ['line1', 'line2']) { const el = $(k); el.value = cfg.title[k]; el.oninput = () => { cfg.title[k] = el.value; changed(); }; }
  for (const r of document.querySelectorAll('input[name=tMode]')) { r.checked = r.value === cfg.title.mode; r.onchange = () => { if (r.checked) { cfg.title.mode = r.value; changed(); } }; }
  for (const r of document.querySelectorAll('input[name=kind]')) r.onchange = () => { if (r.checked) { cfg.content.kind = r.value; showKind(); changed(); } };
  $('fit').value = cfg.content.fit === 'cover' ? 'cover' : 'contain'; $('fit').onchange = () => { cfg.content.fit = $('fit').value; changed(); };
  // zoom % and shift (% of the panel) of the picture / video inside its panel, like the Webshop's phone screen
  const place = (id, key, lo, hi, dflt) => { const el = $(id); el.value = +cfg.content[key] !== dflt && Number.isFinite(+cfg.content[key]) ? cfg.content[key] : ''; el.oninput = () => { const v = parseFloat(el.value); cfg.content[key] = Number.isFinite(v) ? lim(v, lo, hi) : dflt; changed(); }; };
  place('zoom', 'zoom', 10, 500, 100); place('ox', 'ox', -100, 100, 0); place('oy', 'oy', -100, 100, 0);
  $('placeReset').onclick = () => { Object.assign(cfg.content, { zoom: 100, ox: 0, oy: 0 }); for (const id of ['zoom', 'ox', 'oy']) $(id).value = ''; changed(); };
  const pick = (id, max, png, set) => { $(id).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { set(await readImage(f, max, png)); } catch (err) { $('warn').textContent = `Nem olvasható kép: ${f.name}`; } changed(); }; };
  pick('titleImage', 900, true, src => { cfg.title.image = src; cfg.title.mode = 'image'; document.querySelector('input[name=tMode][value=image]').checked = true; });
  pick('qrFile', 800, true, src => { cfg.content.qrImage = src; cfg.content.url = ''; $('qrUrl').value = ''; });
  pick('imgFile', 1400, false, src => { cfg.content.image = src; });
  $('vidFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await addVideo(f); } catch (err) { $('warn').textContent = `Nem olvasható videó: ${f.name}`; } showKind(); changed(); };
  { const on = $('qrCap'); on.checked = !!cfg.qrCap; $('qrCapText').value = cfg.qrCapText || ''; $('qrCapRow').hidden = $('qrCapStyleBox').hidden = !cfg.qrCap;
    on.onchange = () => { cfg.qrCap = on.checked; $('qrCapRow').hidden = $('qrCapStyleBox').hidden = !on.checked; changed(); }; $('qrCapText').oninput = () => { cfg.qrCapText = $('qrCapText').value; changed(); };
    shows.push(hexField('qrCapColor', 'qrCapColorT', () => cfg.qrCapColor, v => { cfg.qrCapColor = v; }));
    $('qrCapStyle').innerHTML = styleHtml('qcs'); shows.push(bindStyle(document, 'qcs', cfg.qrCapSt, changed));
    $('titleStyle1').innerHTML = styleHtml('ts1'); shows.push(bindStyle(document, 'ts1', cfg.title.s1, changed));
    $('titleStyle2').innerHTML = styleHtml('ts2'); shows.push(bindStyle(document, 'ts2', cfg.title.s2, changed)); }
  $('xqr').checked = !!cfg.xqr; $('xqr').onchange = () => { cfg.xqr = $('xqr').checked; showKind(); changed(); };
  num('qh', () => cfg.qh, v => { cfg.qh = v; }, 40, 800);
  $('xqrUrl').value = cfg.content.xurl || ''; $('xqrMake').onclick = makeXqr; $('xqrUrl').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); makeXqr(); } };
  pick('xqrFile', 800, true, src => { cfg.content.xqrImage = src; cfg.content.xurl = ''; $('xqrUrl').value = ''; });
  $('clearXqr').onclick = () => { cfg.content.xqrImage = null; cfg.content.xurl = ''; $('xqrUrl').value = ''; changed(); };
  $('order').value = ['first', 'last'].includes(cfg.order) ? cfg.order : 'auto'; $('order').onchange = () => { cfg.order = $('order').value; changed(); };
  $('qrUrl').value = cfg.content.url || ''; $('qrMake').onclick = makeQr; $('qrUrl').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); makeQr(); } };
  $('clearContent').onclick = () => { const k = cfg.content.kind; if (k === 'video') dropVideo(); else if (k === 'image') cfg.content.image = null; else { cfg.content.qrImage = null; cfg.content.url = ''; $('qrUrl').value = ''; } changed(); };
  $('clearTitleImg').onclick = () => { cfg.title.image = null; changed(); };
  $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Szünet' : 'Lejátszás'; last = 0; if (!playing) { driving = false; preview.stop(); paint(); } else preview.start(t); };
  $('seek').oninput = () => { preview.stop(); playing = false; driving = false; $('play').textContent = 'Lejátszás'; t = +$('seek').value; paint(); };
  $('bgView').value = bgView; $('bgView').onchange = () => { bgView = $('bgView').value; paint(); };
  $('keyBg').value = cfg.bg; $('keyBg').onchange = () => { cfg.bg = $('keyBg').value; save(); updateStatus(); };
  $('reset').onclick = () => { if (confirm('Minden beállítás és feltöltött kép / videó törlése?')) { dropVideo(); idb.del(INTRO_ID).catch(() => {}); preview.forget(INTRO_ID); cfg = clone(CORNER_DEFAULTS); try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ } bind(); changed(); } };
  $('png').onclick = () => download(canvasToBlobFrame(t), 'sarok-betet.png');
  $('video').onclick = recordVideo;
  // closeable sections: the open / closed state is remembered per browser
  const OPEN = 'nbia.corner.open', boxes = [...document.querySelectorAll('details.box')];
  let mem = {}; try { mem = JSON.parse(localStorage.getItem(OPEN) || '{}') || {}; } catch (e) { mem = {}; }
  const keep = () => { const o = {}; for (const b of boxes) o[b.dataset.key] = b.open; try { localStorage.setItem(OPEN, JSON.stringify(o)); } catch (e) { /* ignore */ } };
  for (const b of boxes) { if (b.dataset.key in mem) b.open = !!mem[b.dataset.key]; b.ontoggle = keep; }
  $('openAll').onclick = () => { boxes.forEach(b => { b.open = true; }); keep(); };
  $('closeAll').onclick = () => { boxes.forEach(b => { b.open = false; }); keep(); };
  $('soundBody').innerHTML = SOUND_HTML;
  bindSoundUi({ $, getCfg: () => cfg, save, idb, preview, onChange: () => { updateStatus(); if (playing) preview.start(t); else preview.stop(); } });
  bindSize();
  showKind(); updateStatus();
}

// ───────────────────────── export (same method as the Webshop insert) ─────────────────────────
const off = document.createElement('canvas'); off.width = W; off.height = H;
function canvasToBlobFrame(time) { drawFrame(off, time, cfg, null); return new Promise(res => off.toBlob(res, 'image/png')); }
async function download(blobOrPromise, name) {
  const b = await blobOrPromise, a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function seekTo(el, tt) {
  return new Promise(res => {
    if (el.readyState >= 2 && Math.abs(el.currentTime - tt) < 0.002 && !el.seeking) return res();
    let done = false; const fin = () => { if (!done) { done = true; el.removeEventListener('seeked', fin); res(); } };
    el.addEventListener('seeked', fin); el.currentTime = tt; setTimeout(fin, 2000);
  });
}
/** Before an offline frame: the video is put on the exact second the box's clock asks for (no playback, no drift). */
async function prepareVideo(time) {
  if (!vid || cfg.content.kind !== 'video') return;
  const d = finiteDur(vid.el) || cfg.content.vdur || 1; vid.el.pause();
  await seekTo(vid.el, Math.min(Math.max(0, stateAt(time, cfg).li) + 0.0015, Math.max(0, d - 0.004))); // +1.5 ms: a clean cadence for a 30 fps clip; never wraps
}
// ───────────────────────── sound (graphics/js/soundmix.js; off by default) ─────────────────────────
const soundCues = () => cornerCues(cfg, timeline(cfg));
const preview = makePreview(soundCues, () => timeline(cfg).total, id => idb.get(id));
/** The whole loop's sound for an export: { mix, bufs, cues, note } – mix null = silent file; note says why when sound was asked for but could not be added. */
async function exportSound(total) {
  const cues = soundCues(); if (!cues.length) return { mix: null, note: cfg.sound && cfg.sound.on ? 'Nincs mit hangosítani (nincs videó a dobozban és nincs hangeffekt).' : '' };
  const bufs = await loadBuffers(cues, id => idb.get(id), preview.cache), silent = cues.filter(c => !bufs.get(c.id)).map(c => c.label);
  const mix = await renderMix(cues, bufs, total);
  return { mix, bufs, cues, note: silent.length ? `Nincs hang ebben: ${silent.join(', ')}.` : '' };
}
async function exportMp4(key, total) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const conf = { codec: 'avc1.64002A', width: W, height: H, bitrate: 16e6, framerate: FPS, latencyMode: 'quality' };
  const sup = await VideoEncoder.isConfigSupported(conf).catch(() => null); if (!sup || !sup.supported) return null;
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
  const snd = await exportSound(total); let codec = null;
  if (snd.mix) { codec = await pickAudioCodec(snd.mix.sampleRate); if (!codec) snd.note = 'Ez a böngésző nem tud hangot kódolni az MP4-be (sem AAC-t, sem Opust): a fájl hang nélkül készült.'; }
  if (snd.note) $('warn').textContent = snd.note;
  const target = new ArrayBufferTarget(), muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H }, ...(codec ? { audio: { codec: codec.mux, numberOfChannels: 2, sampleRate: snd.mix.sampleRate } } : {}), fastStart: 'in-memory' });
  let err = null; const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { err = e; } });
  enc.configure(conf);
  const n = Math.max(1, Math.ceil(total * FPS - 1e-9));
  for (let i = 0; i < n; i++) {
    const time = Math.min(i / FPS, total - 0.0001);
    await prepareVideo(time); drawFrame(off, time, cfg, key);
    const f = new VideoFrame(off, { timestamp: Math.round(i * 1e6 / FPS), duration: i === n - 1 ? Math.max(1, Math.round(total * 1e6) - Math.round(i * 1e6 / FPS)) : Math.round(1e6 / FPS) });
    enc.encode(f, { keyFrame: i % 120 === 0 }); f.close();
    if (err) throw err;
    while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 4));
    if (i % 10 === 0) { $('status').textContent = `Kocka-kocka felvétel… ${Math.round(100 * i / n)} % (${i}/${n} kocka)`; await new Promise(r => setTimeout(r, 0)); }
  }
  await enc.flush(); if (err) throw err;
  if (codec) await encodeAudio(snd.mix, muxer, codec);
  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}
async function recordVideo() {
  if (recording) return;
  const clear = cfg.bg === 'transparent', key = clear ? null : (KEY[cfg.bg] || KEY.magenta), total = timeline(cfg).total;
  recording = true; driving = false; $('video').disabled = true;
  const wasPlaying = playing; playing = false; preview.stop();
  try {
    if (!clear) {
      let blob = null;
      try { blob = await exportMp4(key, total); } catch (e) { blob = null; $('warn').textContent = 'A kocka-kocka felvétel nem sikerült, valós idejű felvételre váltok.'; }
      if (blob) { await download(blob, 'sarok-betet.mp4'); return; }
    }
    const types = clear ? ['video/webm;codecs=vp9'] : ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) { $('warn').textContent = clear ? 'Az átlátszó videót csak Chrome / Edge tudja menteni (VP9 WebM) – vagy válassz magenta / zöld hátteret.' : 'Ez a böngésző nem tud videót rögzíteni – használd a PNG-képet vagy egy Chrome / Edge böngészőt.'; return; }
    if (vid) { vid.el.pause(); await seekTo(vid.el, 0); } // the video waits on its first frame: no seek in the middle of the recording
    driving = true;
    const snd = await exportSound(total); if (snd.note) $('warn').textContent = snd.note;
    let stream = off.captureStream(60), ac = null, dest = null;
    if (snd.mix) { ac = new AudioContext(); dest = ac.createMediaStreamDestination(); await ac.resume().catch(() => {}); stream = new MediaStream([...stream.getVideoTracks(), ...dest.stream.getAudioTracks()]); }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(res => { rec.onstop = res; });
    rec.start(); const tStart = performance.now();
    if (ac) scheduleCues(ac, dest, snd.cues, snd.bufs, 0, ac.currentTime + 0.02, total); // the sound starts together with the picture's clock
    await new Promise(res => { const step = () => { const el = (performance.now() - tStart) / 1000; drawFrame(off, Math.min(el, total - 0.001), cfg, key); $('status').textContent = `Valós idejű felvétel… ${Math.round(100 * el / total)} %`; el >= total ? res() : requestAnimationFrame(step); }; step(); });
    rec.stop(); await done; driving = false; if (ac) ac.close().catch(() => {});
    await download(new Blob(chunks, { type: mime.split(';')[0] }), 'sarok-betet.' + (mime.startsWith('video/mp4') ? 'mp4' : 'webm'));
  } finally {
    recording = false; driving = false; playing = wasPlaying; last = 0; $('video').disabled = false; paint(); updateStatus(); if (wasPlaying) preview.start(t);
  }
}

// ───────────────────────── start ─────────────────────────
(async () => {
  try { await loadFonts('fonts/'); } catch (e) { /* falls back to a system font; the page still works */ }
  await restoreVideo();
  bind(); paint(); requestAnimationFrame(tick);
  // hooks for the tests: pure time travel, no timers
  window.__corner = { seek: x => { playing = false; driving = false; t = x; paint(); }, play: x => { t = x; playing = true; last = 0; $('play').textContent = 'Szünet'; }, config: () => cfg, soundCues: () => soundCues(), state: () => stateAt(t, cfg), total: () => timeline(cfg).total, timeline: () => timeline(cfg), layout: () => layout(cfg), draw: (x, bg) => { driving = false; drawFrame(off, x, cfg, bg); return off; }, videoReady: () => !!vid && vid.el.readyState >= 2, videoProbe: () => (vid ? { ct: vid.el.currentTime, paused: vid.el.paused, ended: vid.el.ended } : null), ready: true };
})();
