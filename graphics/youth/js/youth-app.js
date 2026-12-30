// Youth graphics page (owner 2026-12-29: a separate page next to the studio, nothing of the NB I/A studio is touched).
// Pick a competition (boys and girls are separate competitions) → a game of the final → Intro / Következik; PNG export 1920 × 1080.
import { render, loadFonts } from '../../js/engine.js';
import { finalGames } from './youth-data.js';
import { introTemplate, nextTemplate } from './youth-templates.js';
import { introValues, nextValues } from './youth-values.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const json = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); };
// ?data=<folder> reads another data folder (tests / trying an earlier season, e.g. ../../tests/fixtures/youth/x2526/)
const CFG = '../../data/'; // config and logo set always from the live folder
const DATA = new URLSearchParams(location.search).get('data') || '../../data/';
const st = { cfg: null, logos: null, doc: null, comp: null, games: [], tab: 'intro', colors: {}, images: {} };

// ── logos: the owner's file (by team id) first, then the site's small GIF (only when the browser may read it) – a team with neither stays missing, never invented
const repoUrl = p => (p ? '../' + p.replace(/^graphics\//, '') : null);
function logoCandidates(id) {
  const L = st.logos || {};
  return [`../logos/youth/${id}.png`, repoUrl(L.files?.[id]), repoUrl(L.mapped?.[id]), st.doc?.teams?.[id]?.logo].filter(Boolean);
}
function loadImg(key, url, cors) {
  return new Promise(res => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => { st.images[key] = i; res(true); }; i.onerror = () => res(false); i.src = url; });
}
async function ensureLogo(id) {
  const key = `logo:${st.comp.code}:${id}`;
  if (key in st.images) return st.images[key] ? key : null;
  for (const u of logoCandidates(id)) if (await loadImg(key, u, /^https?:/.test(u))) return key;
  st.images[key] = null;
  return null;
}
const logoSrc = id => { const k = `logo:${st.comp.code}:${id}`; return st.images[k] ? k : null; };

const border = () => st.colors[st.comp.code] || st.comp.color;
const curGame = () => {
  const g = st.games.find(x => String(x.index) === $('game').value);
  return { ...(g || { name: null, date: null, time: null, venue: null }), home: $('home').value, away: $('away').value };
};
const ov = id => { const v = $(id).value.trim(); return v === '' ? undefined : v; };

async function draw() {
  const game = curGame(), doc = st.doc, comp = st.comp, seasonLabel = st.cfg.seasonLabel;
  if (!game.home || !game.away) return;
  await Promise.all([ensureLogo(game.home), ensureLogo(game.away)]);
  const o = { round: ov('oRound'), venue: ov('oVenue'), time: ov('oTime'), phase: ov('oRound') };
  const tpl = st.tab === 'intro' ? introTemplate(border()) : nextTemplate(border());
  const values = st.tab === 'intro' ? introValues({ doc, comp, game, seasonLabel, logoSrc, override: o }) : nextValues({ doc, game, logoSrc, override: o });
  const rep = render($('c'), tpl, values, { background: null, images: st.images, outlines: {}, baseOpacity: null });
  const miss = Object.entries(values).filter(([, v]) => v.missing).map(([k, v]) => `${k}${v.note ? ' – ' + v.note : ''}`);
  $('warn').innerHTML = [...miss.map(m => 'Hiányzik: ' + esc(m)), ...(rep.overflow || []).map(o2 => 'Túl hosszú: ' + esc(String(o2)))].join('<br>');
}

function fillGameSelects() {
  const doc = st.doc, nm = id => doc.teams?.[id]?.name || id;
  st.games = finalGames(doc, st.comp);
  $('game').innerHTML = st.games.length
    ? st.games.map(g => `<option value="${g.index}">${esc(g.name || '?')} · ${esc(nm(g.home))} – ${esc(nm(g.away))}${g.date ? ' · ' + g.date : ''}</option>`).join('')
    : '<option value="">(a Döntő még nincs kiírva – válassz két csapatot)</option>';
  const ids = Object.keys(doc.teams || {}).sort((a, b) => nm(a).localeCompare(nm(b), 'hu'));
  const opts = ids.map(id => `<option value="${id}">${esc(nm(id))}</option>`).join('');
  $('home').innerHTML = opts; $('away').innerHTML = opts;
  if (ids.length > 1) $('away').value = ids[1]; // two different teams by default
  syncTeams();
  $('dataInfo').textContent = `${st.doc.final?.known ? 'A Döntő oldal a mezőnyt már tartalmazza.' : 'A Döntő mezőnye még nem ismert (nincs kitalálva).'} Adat: ${(st.doc.checked || '').replace('T', ' ').slice(0, 16)} (UTC)`;
}
function syncTeams() {
  const g = st.games.find(x => String(x.index) === $('game').value);
  if (g) { $('home').value = g.home; $('away').value = g.away; }
  for (const id of ['oRound', 'oVenue', 'oTime']) $(id).value = '';
}

async function pickComp(code) {
  st.comp = st.cfg.competitions.find(c => c.code === code);
  try { st.doc = await json(`${DATA}youth_${code}.json`); } catch (e) { $('warn').textContent = 'Az adat nem olvasható: ' + e.message; return; }
  $('color').value = border();
  fillGameSelects();
  await draw();
}

async function init() {
  try { await loadFonts('../fonts/'); } catch { /* falls back to a system font; the page still works */ }
  st.cfg = await json(`${CFG}youth_competitions.json`);
  try { st.logos = await json(`${CFG}youth_logos.json`); } catch { st.logos = {}; }
  await loadImg('tex/../assets/court/court.png', '../assets/court/court.png');
  $('comp').innerHTML = st.cfg.competitions.map(c => `<option value="${c.code}">${esc(c.label)} – ${esc(c.name)}</option>`).join('');
  const redraw = () => draw();
  $('comp').onchange = e => pickComp(e.target.value);
  $('game').onchange = () => { syncTeams(); draw(); };
  $('home').onchange = redraw; $('away').onchange = redraw;
  for (const id of ['oRound', 'oVenue', 'oTime']) $(id).oninput = redraw;
  $('color').oninput = e => { st.colors[st.comp.code] = e.target.value; draw(); };
  $('colorReset').onclick = () => { delete st.colors[st.comp.code]; $('color').value = border(); draw(); };
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { st.tab = b.dataset.t; document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  document.querySelector('#tabs button').classList.add('on');
  $('bg').onchange = e => { $('stage').dataset.bg = e.target.value; };
  $('dl').onclick = () => $('c').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${st.comp.code}-${st.tab}-${$('home').value}-${$('away').value}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
  await pickComp(st.cfg.competitions[0].code);
}
init();
