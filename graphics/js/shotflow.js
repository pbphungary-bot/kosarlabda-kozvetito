// Shot-flow page: picks a player from data/zone_history_<league>.json and plays / exports the animation (pure drawing in shotflow-anim.js).
import { loadFonts } from './engine.js';
import { historyClubId, club, logoKeyFor } from './clubs.js';
import { buildSeasons, drawFrame, timeline } from './shotflow-anim.js';
const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d');
let partners = [], partnersAll = [], hist = null, seasons = [], cfg = {}, t = 0, playing = false, last = 0, photo = null, busy = false, ownPhoto = null, origPhoto = null;
const q = new URLSearchParams(location.search), FPS = 60;
const img = src => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
const total = () => timeline(cfg, seasons).total;

let rows = [], ticks = new Set(), pickSeq = 0;
const fileOf = lg => ($('mode').value === 'team' ? `../data/zone_history_teams_${lg}.json` : `../data/zone_history_${lg}.json`);
async function load() {
  const lg = $('league').value, team = $('mode').value === 'team';
  try { hist = await (await fetch(fileOf(lg))).json(); } catch (e) { hist = {}; }
  const items = team ? hist.teams || {} : hist.players || {}, ids = Object.keys(items).filter(i => Object.keys(items[i].seasons).length).sort((a, b) => items[a].name.localeCompare(items[b].name, 'hu'));
  hist.items = items; $('find').value = '';
  $('player').innerHTML = ids.map(i => { const p = items[i], ts = Object.keys(p.teams || {}).sort(), tm = !team && ts.length ? p.teams[ts[ts.length - 1]] : ''; return `<option value="${i}">${p.name}${tm ? ' – ' + tm : ''}</option>`; }).join('');
  const want = q.get(team ? 'team' : 'player'); if (want && ids.includes(want)) $('player').value = want;
  $('warn').textContent = ids.length ? '' : 'Ehhez még nincs letöltött zóna-adat.';
  if (ids.length) await pick(); else { seasons = []; rows = []; $('seasons').innerHTML = ''; ctx.clearRect(0, 0, cv.width, cv.height); }
}
async function pick() {
  const my = ++pickSeq, id = $('player').value, p = hist.items[id], lg = $('league').value, team = $('mode').value === 'team', all = [];
  let crest = null;
  if (team) { const cid = historyClubId(lg, p.name), c = cid ? club(lg, cid) : null; crest = cid ? await img(`logos/${logoKeyFor(lg, cid, '2026-09-01')}.png`) : null; p.disp = c ? c.short : p.name; p.brand = c ? c.brand : null; p.cid = cid; }
  for (const l of Object.keys(p.seasons).sort()) { // crest + brand colour only for a club the registry knows by that exact name; else just the name
    if (team) { all.push({ label: l, zones: p.seasons[l], team: p.disp, brand: p.brand, logo: crest, est: false }); continue; }
    const tm = (p.teams || {})[l] || '', cid = tm ? historyClubId(lg, tm) : null, c = cid ? club(lg, cid) : null;
    all.push({ label: l, zones: p.seasons[l], est: (p.est || []).includes(l), team: c ? c.short : tm, brand: c ? c.brand : null, logo: cid ? await img(`logos/${logoKeyFor(lg, cid, l.slice(0, 4) + '-09-01')}.png`) : null });
  }
  const ph = team ? crest : await img(`players/${id}.webp`); if (my !== pickSeq) return; // a newer pick started meanwhile
  rows = all; ticks = new Set(rows.map(r => r.label)); origPhoto = ph; ownPhoto = team ? null : await loadOwn(id); if (my !== pickSeq) return; photo = ownPhoto && $('photoSrc').value === 'mine' ? ownPhoto : ph;
  cfg = { name: team ? p.disp : (nameOv(id) || p.name), photo, photoContain: team, allComps: !team, partners }; showPhotoBox(team); showNameBox(team, p.name); renderTicks(); applySeasons(true);
}
/** Hunbasket partner logos on the LED boards: each one can be ticked off (kept in this browser). */
function isDark(im) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 32, 32); let sum = 0, w = 0, clear = 0; const d = x.getImageData(0, 0, 32, 32).data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 0.3) clear++; if (a > 0.3) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255 * a; w += a; } } return w > 0 && clear > 100 && sum / w < 0.5; } // dark AND a transparent background (a solid tile needs no halo)
const offKey = 'shotflow.partners.off';
function partnersOff() { try { return new Set(JSON.parse(localStorage.getItem(offKey) || '[]')); } catch (e) { return new Set(); } }
function applyPartners() { const off = partnersOff(); partners = partnersAll.filter(p => !off.has(p.name)); cfg.partners = partners; }
function initPartners() {
  $('partnerList').innerHTML = partnersAll.map(p => `<label class="chk"><input type="checkbox" data-n="${p.name.replace(/"/g, '&quot;')}"> ${p.name}</label>`).join('') + ' <button type="button" id="partnersAll">Mind</button> <button type="button" id="partnersNone">Egyik sem</button>';
  const off = partnersOff(); $('partnerList').querySelectorAll('input[data-n]').forEach(cb => { cb.checked = !off.has(cb.dataset.n); });
  const save = () => { const offNow = [...$('partnerList').querySelectorAll('input[data-n]')].filter(c => !c.checked).map(c => c.dataset.n); try { localStorage.setItem(offKey, JSON.stringify(offNow)); } catch (e) { /* storage blocked */ } applyPartners(); frame(); };
  $('partnerList').onchange = save;
  $('partnersAll').onclick = () => { $('partnerList').querySelectorAll('input[data-n]').forEach(c => { c.checked = true; }); save(); };
  $('partnersNone').onclick = () => { $('partnerList').querySelectorAll('input[data-n]').forEach(c => { c.checked = false; }); save(); };
  partners = partnersAll.filter(p => !off.has(p.name));
}
/** Own player photo (player mode): kept in THIS browser only (never uploaded anywhere, the repo is public), one per player; a switch picks the original or the uploaded one. */
const ownKey = id => `shotflow.photo.${$('league').value}.${id}`;
async function loadOwn(id) { try { const d = localStorage.getItem(ownKey(id)); const im = d ? await img(d) : null; $('photoSrc').value = im ? ($('photoSrc').dataset.want || 'mine') : 'orig'; return im; } catch (e) { return null; } }
const nameKey = id => `shotflow.name.${$('league').value}.${id}`;
function nameOv(id) { try { return localStorage.getItem(nameKey(id)) || ''; } catch (e) { return ''; } }
function showNameBox(team, orig) { $('nameBox').hidden = team; $('nameEdit').value = team ? '' : cfg.name; $('nameEdit').dataset.orig = orig; }
/** A player's name as shown in the graphic can be edited (foreign players: given name first); kept in this browser per league and player, the data is never changed. */
function setName(v) { const id = $('player').value, orig = $('nameEdit').dataset.orig, nm = (v || '').trim() || orig; try { if (nm === orig) localStorage.removeItem(nameKey(id)); else localStorage.setItem(nameKey(id), nm); } catch (e) { /* storage blocked */ } cfg.name = nm; $('nameEdit').value = nm; frame(); }
$('nameEdit').onchange = () => setName($('nameEdit').value);
$('nameSwap').onclick = () => { const w = $('nameEdit').value.trim().split(/\s+/); if (w.length > 1) setName([w[w.length - 1], ...w.slice(0, -1)].join(' ')); };
$('nameReset').onclick = () => setName('');
function showPhotoBox(team) { $('photoBox').hidden = team; $('photoSrc').disabled = !ownPhoto; $('photoDel').disabled = !ownPhoto; $('photoSrc').dataset.want = ''; }
function usePhoto() { photo = ownPhoto && $('photoSrc').value === 'mine' ? ownPhoto : origPhoto; cfg.photo = photo; frame(); }
$('photoFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(f); }), im = src ? await img(src) : null;
  if (!im) { $('warn').textContent = 'Ezt a képet nem sikerült beolvasni.'; return; }
  const k = Math.min(1, 700 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  const small = c.toDataURL('image/jpeg', 0.9); try { localStorage.setItem(ownKey($('player').value), small); } catch (err) { $('warn').textContent = 'A fotó csak erre az oldalbetöltésre marad meg (a böngésző tárhelye megtelt).'; }
  ownPhoto = await img(small); $('photoSrc').disabled = false; $('photoDel').disabled = false; $('photoSrc').value = 'mine'; usePhoto();
};
$('photoSrc').onchange = usePhoto;
$('photoDel').onclick = () => { try { localStorage.removeItem(ownKey($('player').value)); } catch (e) { /* storage blocked */ } ownPhoto = null; $('photoSrc').value = 'orig'; $('photoSrc').disabled = true; $('photoDel').disabled = true; usePhoto(); };
/** The seasons ticked in the list are the ones that play (and count); the order stays chronological. */
/** Every new build gets a fresh random salt, so the shot order differs from run to run (a film stays fixed while it plays or is exported). */
function rebuild() { seasons = buildSeasons(rows.filter(r => ticks.has(r.label)), $('player').value + '|' + Math.random()); }
function applySeasons(reset) {
  rebuild(); sync();
  if (reset) { t = 0; playing = false; $('play').textContent = 'Lejátszás'; }
  else t = Math.min(t, Math.max(0, total() - 0.001));
  $('warn').textContent = seasons.length ? '' : 'Jelölj ki legalább egy szezont.'; if (seasons.length) frame(); else ctx.clearRect(0, 0, cv.width, cv.height);
}
function renderTicks() {
  $('seasons').innerHTML = rows.map(r => `<label class="chk"><input type="checkbox" data-s="${r.label}" ${ticks.has(r.label) ? 'checked' : ''}> ${r.label.slice(0, 4)}/${r.label.slice(7)}${r.est ? '*' : ''} <small class="hint">(${r.zones.reduce((a, z) => a + z.att, 0)})</small></label>`).join('');
}
$('seasons').onchange = e => { const l = e.target.dataset.s; if (!l) return; e.target.checked ? ticks.add(l) : ticks.delete(l); applySeasons(false); };
$('allSeasons').onclick = () => { ticks = new Set(rows.map(r => r.label)); renderTicks(); applySeasons(false); };
$('noSeasons').onclick = () => { ticks = new Set(); renderTicks(); applySeasons(false); };
function size() { const [w, h] = $('size').value.split('x').map(Number); return { w, h }; }
function sync() { Object.assign(cfg, { c1: $('c1').value, c2: $('c2').value, autoColor: $('auto').checked, heat: $('heat').checked, drone: $('drone').checked, boards: $('boards').checked, droneAmt: $('droneAmt').value === '' ? 1 : +$('droneAmt').value, seasonSec: +$('sec').value || 7, gapSec: $('gap').value === '' ? 0.017 : +$('gap').value }); }
function frame() {
  if (!seasons.length) return; const tt = total();
  drawFrame(ctx, cv.width, cv.height, cfg, Math.min(t, tt - 0.0001), seasons);
  $('scrub').value = Math.round(1000 * Math.min(1, t / tt)); $('clock').textContent = `${t.toFixed(1)} / ${tt.toFixed(1)} mp`;
}
function tick(now) { if (!playing) return; t += (now - last) / 1000; last = now; if (t >= total()) { t = total(); playing = false; $('play').textContent = 'Lejátszás'; } frame(); if (playing) requestAnimationFrame(tick); }
$('play').onclick = () => { if (playing) { playing = false; $('play').textContent = 'Lejátszás'; return; } sync(); if (t >= total() - 0.01) t = 0; if (t === 0 && seasons.length) rebuild(); playing = true; $('play').textContent = 'Szünet'; last = performance.now(); requestAnimationFrame(tick); };
$('scrub').oninput = () => { playing = false; $('play').textContent = 'Lejátszás'; t = $('scrub').value / 1000 * total(); frame(); };
/** Typing in the search box keeps only the names that contain the text (accents and case ignored); the first match is picked. */
const fold = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('find').oninput = () => { const f = fold($('find').value.trim()); let first = null; for (const o of $('player').options) { o.hidden = !!f && !fold(o.textContent).includes(f); if (!o.hidden && !first) first = o; } if (first && $('player').selectedOptions[0]?.hidden) { $('player').value = first.value; pick(); } };
$('player').onchange = pick; $('league').onchange = load; $('mode').onchange = load; $('size').onchange = () => { const s = size(); cv.width = s.w; cv.height = s.h; frame(); };
for (const id of ['c1', 'c2', 'sec', 'auto', 'gap', 'heat', 'drone', 'droneAmt', 'boards']) $(id).oninput = () => { sync(); frame(); };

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
  if (busy || !seasons.length) return; busy = true; playing = false; if (kind !== 'png') rebuild(); sync(); $('warn').textContent = ''; for (const b of ['mp4', 'webm', 'png']) $(b).disabled = true;
  try {
    if (kind === 'png') { const c = off(); drawFrame(c.getContext('2d'), c.width, c.height, cfg, Math.min(t, total() - 0.001), seasons); await download(await new Promise(r => c.toBlob(r, 'image/png')), fname('png')); }
    else if (kind === 'mp4') { let b = null; try { b = await exportMp4(); } catch (e) { b = null; } if (b) await download(b, fname('mp4')); else { $('warn').textContent = 'Ez a böngésző nem tud MP4-et kódolni, valós idejű WebM-et készítek.'; const w = await exportWebm(); if (w) await download(w, fname('webm')); } }
    else { const w = await exportWebm(); if (w) await download(w, fname('webm')); else $('warn').textContent = 'Ez a böngésző nem tud videót rögzíteni – használj Chrome / Edge böngészőt.'; }
  } finally { busy = false; $('status').textContent = ''; for (const b of ['mp4', 'webm', 'png']) $(b).disabled = false; frame(); }
}
$('mp4').onclick = () => run('mp4'); $('webm').onclick = () => run('webm'); $('png').onclick = () => run('png');

(async () => {
  try { await loadFonts('fonts/'); } catch (e) { /* falls back to a system font */ }
  try { const pj = await (await fetch('assets/partners/partners.json')).json(); partnersAll = (await Promise.all(pj.partners.map(async p => ({ ...p, img: await img('assets/partners/' + p.file) })))).filter(p => p.img); partnersAll.forEach(p => { p.dark = isDark(p.img); }); } catch (e) { partnersAll = []; } // Hunbasket partner logos for the LED boards
  initPartners();
  window.__shotflow = { seek(x) { playing = false; sync(); t = x; frame(); }, total, config: () => cfg, seasons: () => seasons, ticks: () => [...ticks], mp4: () => exportMp4(), ready: null };
  window.__shotflow.ready = load();
})();
