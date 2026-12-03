// Shot-flow page (prototype): picks a player from data/zone_history_<league>.json and plays the animation (shotflow-anim.js).
import { loadFonts } from './engine.js';
import { historyClubId, club, logoKeyFor } from './clubs.js';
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
const img = src => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
async function pick() {
  const id = $('player').value, p = hist.players[id], lg = $('league').value;
  const rows = [];
  for (const l of Object.keys(p.seasons).sort()) { // crest + brand colour only for a club the registry knows by that exact name; else just the name
    const team = (p.teams || {})[l] || '', cid = team ? historyClubId(lg, team) : null, c = cid ? club(lg, cid) : null;
    rows.push({ label: l, zones: p.seasons[l], team: c ? c.short : team, brand: c ? c.brand : null, logo: cid ? await img(`logos/${logoKeyFor(lg, cid, l.slice(0, 4) + '-09-01')}.png`) : null });
  }
  seasons = buildSeasons(rows, id); photo = await img(`players/${id}.webp`);
  cfg = { name: p.name, photo }; sync(); t = 0; frame();
}
function sync() { Object.assign(cfg, { c1: $('c1').value, c2: $('c2').value, autoColor: $('auto').checked, seasonSec: +$('sec').value || 7 }); }
function frame() { drawFrame(ctx, cv.width, cv.height, cfg, t, seasons); }
function tick(now) { if (!playing) return; t += (now - last) / 1000; last = now; const tot = timeline(cfg, seasons).total; if (t >= tot) { t = tot - 0.001; playing = false; } frame(); requestAnimationFrame(tick); }
$('play').onclick = () => { sync(); if (t >= timeline(cfg, seasons).total - 0.01) t = 0; playing = true; last = performance.now(); requestAnimationFrame(tick); };
$('player').onchange = pick; $('league').onchange = load; for (const id of ['c1', 'c2', 'sec', 'auto']) $(id).oninput = () => { sync(); frame(); };
window.__shotflow = { seek(x) { sync(); t = x; frame(); }, total: () => timeline(cfg, seasons).total, ready: load() };
