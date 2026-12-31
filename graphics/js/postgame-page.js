// Post-game pack page (postgame.html): tick finished games + graphics → a ZIP of transparent 1920×1080 PNGs. Every picture is drawn by the OBS overlay
// (overlay.html, fixed link) in a hidden frame, so it is exactly the live broadcast's picture, with the central computer's global look and settings.
import { zipSync } from '../vendor/fflate.js';
import { gameCode } from './live.js';
import { parseResult } from './story.js';
import { PACK_GRAPHICS, pictureName, overlayLink } from './postgame.js';

const $ = id => document.getElementById(id);
const TOKEN_KEY = 'nbia.live.token';
const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let matches = [], league = 'men', busy = false;
const picked = new Set(), token = () => $('token').value.trim();
const stamp = m => { const d = String(m.date || '').match(/\d+/g) || [], t = String(m.time || '').match(/\d+/g) || []; return d.length >= 3 ? ((+d[0] * 100 + +d[1]) * 100 + +d[2]) * 10000 + (+t[0] || 0) * 100 + (+t[1] || 0) : 0; };
const finished = () => matches.filter(m => m.status === 'finished' && parseResult(m.result) && gameCode(m.url)).sort((a, b) => stamp(b) - stamp(a));

async function loadLeague() {
  picked.clear(); $('status').textContent = 'Eredmények betöltése…';
  try { const r = await fetch(`../data/${league}.json?v=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); matches = (await r.json()).matches || []; $('status').textContent = ''; }
  catch (e) { matches = []; $('status').textContent = 'Az eredménylista nem tölthető be: ' + e.message; }
  $('round').innerHTML = '<option value="">minden</option>' + [...new Set(finished().map(m => m.round))].map(r => `<option value="${esc(r)}">${esc(r)} forduló</option>`).join('');
  renderList();
}
const visible = () => { const q = $('teamQ').value.trim().toLowerCase(), r = $('round').value; return finished().filter(m => (!r || m.round === r) && (!q || `${m.home} ${m.away}`.toLowerCase().includes(q))); };
function renderList() {
  $('gameList').innerHTML = visible().map(m => `<label class="gm" role="listitem"><input type="checkbox" value="${esc(gameCode(m.url))}" ${picked.has(gameCode(m.url)) ? 'checked' : ''}><span>${esc(m.date)}</span><span>${esc(m.round)}</span><span>${esc(m.home)} – ${esc(m.away)}</span><span class="res">${esc(m.result)}</span></label>`).join('');
  $('selCount').textContent = `${picked.size} meccs kijelölve`;
}
/** Draws ONE picture in the hidden frame and returns its PNG bytes (null when the overlay did not draw in time). */
async function picture(code, g) {
  const fr = $('stage'); fr.src = 'about:blank'; await new Promise(r => setTimeout(r, 50));
  fr.src = overlayLink(code, g, token());
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await new Promise(r => setTimeout(r, 400));
    try {
      const w = fr.contentWindow, o = w && w.__overlay;
      if (o && o.draws() > 0) {
        await new Promise(r => setTimeout(r, 300)); // the partner logo / images are painted right after the count rises
        const blob = await new Promise(res => w.document.getElementById('c').toBlob(res, 'image/png'));
        return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      }
    } catch { /* the frame is still loading */ }
  }
  return null;
}
async function make() {
  if (busy) return;
  const todo = finished().filter(m => picked.has(gameCode(m.url))).reverse(), gs = PACK_GRAPHICS.filter(g => $('g_' + g.id).checked);
  if (!todo.length || !gs.length) { $('status').textContent = 'Jelölj ki legalább egy meccset és egy grafikát.'; return; }
  busy = true; $('make').disabled = true; $('log').innerHTML = '';
  const files = {}; let n = 0; const total = todo.length * gs.length;
  for (const m of todo) for (const g of gs) {
    $('status').textContent = `Készül: ${++n} / ${total} – ${m.home} – ${m.away}: ${g.label}`;
    const png = await picture(gameCode(m.url), g.id), li = document.createElement('li');
    if (png) { files[pictureName(m, g)] = png; li.textContent = `✓ ${pictureName(m, g)}`; } else { li.className = 'bad'; li.textContent = `✗ ${m.home} – ${m.away}: ${g.label} – nem készült el (a feed / a haladó statisztika nem érhető el, vagy hibás a kulcs)`; }
    $('log').appendChild(li);
  }
  $('make').disabled = false; busy = false;
  const ok = Object.keys(files).length;
  if (!ok) { $('status').textContent = 'Egy kép sem készült el.'; return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }));
  a.download = `meccs_utani_csomag_${league}_${new Date().toISOString().slice(0, 10)}.zip`; a.click();
  $('status').textContent = `Kész: ${ok} / ${total} kép a ZIP-ben.`;
}

{ const qt = new URLSearchParams(location.search).get('token'); if (qt) lsSet(TOKEN_KEY, qt); }
$('token').value = lsGet(TOKEN_KEY); $('token').onchange = () => lsSet(TOKEN_KEY, token());
$('gfx').innerHTML = PACK_GRAPHICS.map(g => `<label><input type="checkbox" id="g_${g.id}" checked> ${esc(g.label)}</label>`).join('');
for (const r of document.querySelectorAll('input[name=lg]')) r.onchange = () => { if (r.checked) { league = r.value; loadLeague(); } };
$('round').onchange = renderList; $('teamQ').oninput = renderList;
$('gameList').onchange = e => { if (e.target.type !== 'checkbox') return; if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); $('selCount').textContent = `${picked.size} meccs kijelölve`; };
$('selVisible').onclick = () => { for (const m of visible()) picked.add(gameCode(m.url)); renderList(); };
$('selNone').onclick = () => { picked.clear(); renderList(); };
$('make').onclick = make;
loadLeague();
