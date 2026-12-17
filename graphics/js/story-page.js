// The page of the voiceover fact sheets (story.html): tick finished games → one sheet per game (js/story.js). The feeds come through the central computer's relay
// (/live?game=…&kind=full, the same one the live graphics use), the league's results from data/<league>.json.
import { decodeFeed, gameCode, feedProblem } from './live.js';
import { gameSheet, preGame, parseResult, sheetFileName } from './story.js';
import { renderSheet } from './story-view.js';

const $ = id => document.getElementById(id);
const TOKEN_KEY = 'nbia.live.token'; // the same key the live pages and the studio keep
const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let matches = [], league = 'men', sheets = [], busy = false;
const picked = new Set();

const token = () => $('token').value.trim();
const tokenQ = () => (token() ? `&token=${encodeURIComponent(token())}` : '');
const stamp = m => { const d = String(m.date || '').match(/\d+/g) || [], t = String(m.time || '').match(/\d+/g) || []; return d.length >= 3 ? ((+d[0] * 100 + +d[1]) * 100 + +d[2]) * 10000 + (+t[0] || 0) * 100 + (+t[1] || 0) : 0; };
const finished = () => matches.filter(m => m.status === 'finished' && parseResult(m.result) && gameCode(m.url)).sort((a, b) => stamp(b) - stamp(a));

async function loadLeague() {
  picked.clear(); $('status').textContent = 'Eredmények betöltése…';
  try {
    const r = await fetch(`../data/${league}.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    matches = (await r.json()).matches || [];
    $('status').textContent = '';
  } catch (e) { matches = []; $('status').textContent = 'Az eredménylista nem tölthető be: ' + e.message; }
  const rounds = [...new Set(finished().map(m => m.round))];
  $('round').innerHTML = '<option value="">minden</option>' + rounds.map(r => `<option value="${esc(r)}">${esc(r)} forduló</option>`).join('');
  renderList();
}
function visible() {
  const q = $('teamQ').value.trim().toLowerCase(), r = $('round').value;
  return finished().filter(m => (!r || m.round === r) && (!q || `${m.home} ${m.away}`.toLowerCase().includes(q)));
}
function renderList() {
  const list = visible();
  $('gameList').innerHTML = list.map(m => `<label class="gm" role="listitem"><input type="checkbox" value="${esc(gameCode(m.url))}" ${picked.has(gameCode(m.url)) ? 'checked' : ''}><span>${esc(m.date)}</span><span>${esc(m.round)}</span><span>${esc(m.home)} – ${esc(m.away)}</span><span class="res">${esc(m.result)}</span></label>`).join('') || '<div class="gm hint">Nincs lejátszott meccs ezzel a szűréssel.</div>';
  $('selCount').textContent = `${picked.size} meccs kijelölve`;
}
function setBusy(b) { busy = b; $('make').disabled = b; }

async function make() {
  if (busy) return;
  const todo = finished().filter(m => picked.has(gameCode(m.url))).reverse(); // oldest first: the sheets follow the order of the season
  if (!todo.length) { $('status').textContent = 'Jelölj ki legalább egy meccset.'; return; }
  setBusy(true); sheets = []; $('out').innerHTML = ''; $('copyAll').disabled = $('dlAll').disabled = $('printAll').disabled = true;
  let n = 0;
  for (const m of todo) {
    $('status').textContent = `Készül: ${++n} / ${todo.length} – ${m.home} – ${m.away}`;
    const code = gameCode(m.url), title = `${m.home} – ${m.away} (${m.result}, ${m.date})`;
    try {
      const r = await fetch(`../live?game=${encodeURIComponent(code)}&kind=full${tokenQ()}`, { cache: 'no-store' });
      if (r.status === 403) throw new Error('hozzáférési kulcs hiányzik vagy hibás – írd be fent');
      if (!r.ok) throw new Error('a feed nem érhető el (HTTP ' + r.status + ')');
      const text = await r.text(), prob = feedProblem(text);
      if (prob) throw new Error('a feed nem használható (' + prob + ')');
      const sheet = gameSheet(decodeFeed(text), code, preGame(matches, m));
      if (!sheet) throw new Error('a feed nem értelmezhető');
      sheets.push({ title, text: sheet.text, game: { home: m.home, away: m.away, short: [sheet.facts.home, sheet.facts.away], date: m.date } });
      addCard(title, sheet.text, false, sheet.facts);
    } catch (e) { addCard(title, 'Nem sikerült: ' + e.message, true); }
    await new Promise(res => setTimeout(res, 350)); // polite: the relay asks the source once per request
  }
  $('copyAll').disabled = $('dlAll').disabled = $('printAll').disabled = !sheets.length; setBusy(false);
  $('status').textContent = `Kész: ${sheets.length} / ${todo.length} lap.`;
}
function addCard(title, text, bad, facts) {
  const d = document.createElement('details'); d.className = 'sheet'; d.open = true;
  d.innerHTML = bad ? `<summary>${esc(title)}</summary><pre class="err">${esc(text)}</pre>`
    : `<summary>${esc(title)}</summary><div class="view">${renderSheet(text, facts.home, facts.away)}</div><pre class="plain">${esc(text)}</pre><div class="row"><button type="button" class="copy">Szöveg másolása</button></div>`;
  const b = d.querySelector('.copy'); if (b) b.onclick = () => copy(text, b);
  $('out').appendChild(d);
}
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { /* nothing else to do */ } t.remove(); }
  if (btn) { const old = btn.textContent; btn.textContent = 'Kimásolva ✓'; setTimeout(() => { btn.textContent = old; }, 1400); }
}
const allText = () => sheets.map(s => `${'='.repeat(60)}\n${s.title}\n${'='.repeat(60)}\n${s.text}`).join('\n\n\n');

{ const qt = new URLSearchParams(location.search).get('token'); if (qt) lsSet(TOKEN_KEY, qt); }
$('token').value = lsGet(TOKEN_KEY);
$('token').onchange = () => lsSet(TOKEN_KEY, token());
for (const r of document.querySelectorAll('input[name=lg]')) r.onchange = () => { if (r.checked) { league = r.value; loadLeague(); } };
$('round').onchange = renderList; $('teamQ').oninput = renderList;
$('gameList').onchange = e => { if (e.target.type !== 'checkbox') return; if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); $('selCount').textContent = `${picked.size} meccs kijelölve`; };
$('selVisible').onclick = () => { for (const m of visible()) picked.add(gameCode(m.url)); renderList(); };
$('selNone').onclick = () => { picked.clear(); renderList(); };
const VIEW_KEY = 'nbia.story.view';
function setView(v) { $('out').classList.toggle('plain', v === 'plain'); for (const r of document.querySelectorAll('input[name=view]')) r.checked = r.value === v; lsSet(VIEW_KEY, v); }
for (const r of document.querySelectorAll('input[name=view]')) r.onchange = () => { if (r.checked) setView(r.value); };
setView(lsGet(VIEW_KEY) === 'plain' ? 'plain' : 'cards');
$('make').onclick = make;
$('printAll').onclick = () => window.print();
$('copyAll').onclick = e => copy(allText(), e.target);
$('dlAll').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([allText()], { type: 'text/plain;charset=utf-8' })); a.download = sheetFileName(sheets.map(x => x.game), league); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
loadLeague();
