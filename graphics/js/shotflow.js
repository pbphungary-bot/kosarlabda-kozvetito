// Shot-flow page: picks a player from data/zone_history_<league>.json and plays / exports the animation (pure drawing in shotflow-anim.js).
import { loadFonts } from './engine.js';
import { historyClubId, club, logoKeyFor } from './clubs.js';
import { buildSeasons, drawFrame, timeline } from './shotflow-anim.js';
const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d');
let hist = null, seasons = [], cfg = {}, t = 0, playing = false, last = 0, photo = null, busy = false;
const q = new URLSearchParams(location.search), FPS = 60;
const img = src => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
const total = () => timeline(cfg, seasons).total;

async function load() {
  const lg = $('league').value;
  try { hist = await (await fetch(`../data/zone_history_${lg}.json`)).json(); } catch (e) { hist = { players: {} }; }
  const ids = Object.keys(hist.players).filter(i => Object.keys(hist.players[i].seasons).length).sort((a, b) => hist.players[a].name.localeCompare(hist.players[b].name, 'hu'));
  $('player').innerHTML = ids.map(i => { const p = hist.players[i], ts = Object.keys(p.teams || {}).sort(), tm = ts.length ? p.teams[ts[ts.length - 1]] : ''; return `<option value="${i}">${p.name}${tm ? ' – ' + tm : ''}</option>`; }).join('');
  if (q.get('player') && ids.includes(q.get('player'))) $('player').value = q.get('player');
  $('warn').textContent = ids.length ? '' : 'Ehhez a ligához még nincs letöltött zóna-adat.';
  if (ids.length) await pick(); else { seasons = []; ctx.clearRect(0, 0, cv.width, cv.height); }
}
async function pick() {
  const id = $('player').value, p = hist.players[id], lg = $('league').value, rows = [];
  for (const l of Object.keys(p.seasons).sort()) { // crest + brand colour only for a club the registry knows by that exact name; else just the name
    const team = (p.teams || {})[l] || '', cid = team ? historyClubId(lg, team) : null, c = cid ? club(lg, cid) : null;
    rows.push({ label: l, zones: p.seasons[l], team: c ? c.short : team, brand: c ? c.brand : null, logo: cid ? await img(`logos/${logoKeyFor(lg, cid, l.slice(0, 4) + '-09-01')}.png`) : null });
  }
  seasons = buildSeasons(rows, id); photo = await img(`players/${id}.webp`);
  cfg = { name: p.name, photo }; sync(); t = 0; playing = false; $('play').textContent = 'Lejátszás'; frame();
}
function size() { const [w, h] = $('size').value.split('x').map(Number); return { w, h }; }
function sync() { Object.assign(cfg, { c1: $('c1').value, c2: $('c2').value, autoColor: $('auto').checked, seasonSec: +$('sec').value || 7, gapSec: $('gap').value === '' ? 0.017 : +$('gap').value }); }
function frame() {
  if (!seasons.length) return; const tt = total();
  drawFrame(ctx, cv.width, cv.height, cfg, Math.min(t, tt - 0.0001), seasons);
  $('scrub').value = Math.round(1000 * Math.min(1, t / tt)); $('clock').textContent = `${t.toFixed(1)} / ${tt.toFixed(1)} mp`;
}
function tick(now) { if (!playing) return; t += (now - last) / 1000; last = now; if (t >= total()) { t = total(); playing = false; $('play').textContent = 'Lejátszás'; } frame(); if (playing) requestAnimationFrame(tick); }
$('play').onclick = () => { if (playing) { playing = false; $('play').textContent = 'Lejátszás'; return; } sync(); if (t >= total() - 0.01) t = 0; playing = true; $('play').textContent = 'Szünet'; last = performance.now(); requestAnimationFrame(tick); };
$('scrub').oninput = () => { playing = false; $('play').textContent = 'Lejátszás'; t = $('scrub').value / 1000 * total(); frame(); };
$('player').onchange = pick; $('league').onchange = load; $('size').onchange = () => { const s = size(); cv.width = s.w; cv.height = s.h; frame(); };
for (const id of ['c1', 'c2', 'sec', 'auto', 'gap']) $(id).oninput = () => { sync(); frame(); };

// ───────────── export ─────────────
async function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const fname = ext => `dobaster-${(cfg.name || 'jatekos').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-')}.${ext}`;
const off = () => { const s = size(), c = document.createElement('canvas'); c.width = s.w; c.height = s.h; return c; };
/** MP4 rendered frame by frame (exact timing whatever the computer's speed); null when the browser cannot encode H.264. */
async function exportMp4() {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const c = off(), x = c.getContext('2d'), W = c.width, H = c.height, tt = total();
  const conf = { codec: W * H > 2073600 ? 'avc1.640033' : 'avc1.64002A', width: W, height: H, bitrate: W * H > 2073600 ? 40e6 : 16e6, framerate: FPS, latencyMode: 'quality' };
  const sup = await VideoEncoder.isConfigSupported(conf).catch(() => null); if (!sup || !sup.supported) return null;
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
  const target = new ArrayBufferTarget(), muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
  let err = null; const enc = new VideoEncoder({ output: (ch, m) => muxer.addVideoChunk(ch, m), error: e => { err = e; } }); enc.configure(conf);
  const n = Math.max(1, Math.ceil(tt * FPS - 1e-9));
  for (let i = 0; i < n; i++) {
    drawFrame(x, W, H, cfg, Math.min(i / FPS, tt - 0.0001), seasons);
    const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / FPS), duration: i === n - 1 ? Math.max(1, Math.round(tt * 1e6) - Math.round(i * 1e6 / FPS)) : Math.round(1e6 / FPS) });
    enc.encode(f, { keyFrame: i % 120 === 0 }); f.close(); if (err) throw err;
    while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 4));
    if (i % 10 === 0) { $('status').textContent = `Kocka-kocka felvétel… ${Math.round(100 * i / n)} % (${i}/${n} kocka)`; await new Promise(r => setTimeout(r, 0)); }
  }
  await enc.flush(); if (err) throw err; muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}
async function exportWebm() {
  const mime = ['video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)); if (!mime) return null;
  const c = off(), x = c.getContext('2d'), tt = total(), rec = new MediaRecorder(c.captureStream(60), { mimeType: mime, videoBitsPerSecond: 14e6 }), chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data); const done = new Promise(res => { rec.onstop = res; }); rec.start(); const t0 = performance.now();
  await new Promise(res => { const step = () => { const el = (performance.now() - t0) / 1000; drawFrame(x, c.width, c.height, cfg, Math.min(el, tt - 0.001), seasons); $('status').textContent = `Valós idejű felvétel… ${Math.round(100 * el / tt)} %`; el >= tt ? res() : requestAnimationFrame(step); }; step(); });
  rec.stop(); await done; return new Blob(chunks, { type: 'video/webm' });
}
async function run(kind) {
  if (busy || !seasons.length) return; busy = true; playing = false; sync(); $('warn').textContent = ''; for (const b of ['mp4', 'webm', 'png']) $(b).disabled = true;
  try {
    if (kind === 'png') { const c = off(); drawFrame(c.getContext('2d'), c.width, c.height, cfg, Math.min(t, total() - 0.001), seasons); await download(await new Promise(r => c.toBlob(r, 'image/png')), fname('png')); }
    else if (kind === 'mp4') { let b = null; try { b = await exportMp4(); } catch (e) { b = null; } if (b) await download(b, fname('mp4')); else { $('warn').textContent = 'Ez a böngésző nem tud MP4-et kódolni, valós idejű WebM-et készítek.'; const w = await exportWebm(); if (w) await download(w, fname('webm')); } }
    else { const w = await exportWebm(); if (w) await download(w, fname('webm')); else $('warn').textContent = 'Ez a böngésző nem tud videót rögzíteni – használj Chrome / Edge böngészőt.'; }
  } finally { busy = false; $('status').textContent = ''; for (const b of ['mp4', 'webm', 'png']) $(b).disabled = false; frame(); }
}
$('mp4').onclick = () => run('mp4'); $('webm').onclick = () => run('webm'); $('png').onclick = () => run('png');

(async () => {
  try { await loadFonts('fonts/'); } catch (e) { /* falls back to a system font */ }
  window.__shotflow = { seek(x) { playing = false; sync(); t = x; frame(); }, total, config: () => cfg, seasons: () => seasons, mp4: () => exportMp4(), ready: null };
  window.__shotflow.ready = load();
})();
