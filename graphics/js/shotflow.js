// Shot-flow page (prototype): picks a player from data/zone_history_<league>.json and plays the animation (shotflow-anim.js).
import { loadFonts } from './engine.js';
import { buildSeasons, drawFrame, timeline } from './shotflow-anim.js';
const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d');
let hist = null, seasons = [], cfg = {}, t = 0, playing = false, last = 0, photo = null;
const q = new URLSearchParams(location.search);

async function load() {
  await loadFonts('fonts/');
  const lg = $('league').value; hist = await (await fetch(`../data/zone_history_${lg}.json`)).json();
  const ids = Object.keys(hist.players).filter(i => Object.keys(hist.players[i].seasons).length);
  $('player').innerHTML = ids.map(i => `<option value="${i}">${hist.players[i].name}</option>`).join('');
  if (q.get('player') && ids.includes(q.get('player'))) $('player').value = q.get('player');
  await pick();
}
async function pick() {
  const id = $('player').value, p = hist.players[id];
  seasons = buildSeasons(Object.keys(p.seasons).sort().map(l => ({ label: l, zones: p.seasons[l] })), id);
  photo = await new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = `players/${id}.webp`; });
  cfg = { name: p.name, team: p.team || '', photo }; sync(); t = 0; frame();
}
function sync() { Object.assign(cfg, { c1: $('c1').value, c2: $('c2').value, seasonSec: +$('sec').value || 7 }); }
function frame() { drawFrame(ctx, cv.width, cv.height, cfg, t, seasons); }
function tick(now) { if (!playing) return; t += (now - last) / 1000; last = now; const tot = timeline(cfg, seasons).total; if (t >= tot) { t = tot - 0.001; playing = false; } frame(); requestAnimationFrame(tick); }
$('play').onclick = () => { sync(); if (t >= timeline(cfg, seasons).total - 0.01) t = 0; playing = true; last = performance.now(); requestAnimationFrame(tick); };
$('player').onchange = pick; $('league').onchange = load; for (const id of ['c1', 'c2', 'sec']) $(id).oninput = () => { sync(); frame(); };
window.__shotflow = { seek(x) { sync(); t = x; frame(); }, total: () => timeline(cfg, seasons).total, ready: load() };
