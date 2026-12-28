// Desktop page: for each youth competition, which A-final places are fixed and which are open (youth-final.js).
import { finalists } from './youth-final.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const json = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); };

function card(comp, doc) {
  const v = finalists(doc), name = id => doc.teams?.[id]?.name || id;
  const logo = id => doc.teams?.[id]?.logo ? `<img src="${esc(doc.teams[id].logo)}" alt="" onerror="this.remove()">` : '';
  const rows = v.spots.length ? v.spots.map(s => s.status === 'fixed'
    ? `<div class="spot fixed"><span class="dot"></span><div><div class="nm">${logo(s.team)}${esc(name(s.team))}</div><div class="why">${esc(s.group)} · ${esc(s.how)}</div></div></div>`
    : `<div class="spot open"><span class="dot"></span><div><div class="nm">még nyitott${s.group ? ' – ' + esc(s.group) : ''}</div><div class="why">${s.candidates.length ? 'lehet: ' + esc(s.candidates.map(name).join(', ')) : 'a mező még nem alakult ki'} · ${esc(s.how)}</div></div></div>`).join('')
    : `<div class="note">${esc(v.notes.join(' '))}</div>`;
  const notes = [...(v.spots.length ? v.notes : []), ...v.assumptions, ...v.decidedBy.map(d => `${d.group}: ${d.crit}`)];
  const fresh = doc.checked ? `adat: ${esc(doc.checked.replace('T', ' ').slice(0, 16))} (UTC)` : '';
  return `<div class="card" style="--c:${esc(comp.color)}"><h2>${esc(comp.label)}</h2>
    <div class="sum">${v.fixedCount} / ${v.expected} biztos · ${v.source === 'final page' ? 'a Döntő oldal szerint' : v.source === 'rules' ? 'a szabályokból számolva' : 'nem számolható'} · ${fresh}</div>
    ${rows}${notes.length ? `<div class="note">${notes.map(esc).join('<br>')}</div>` : ''}</div>`;
}

const cfg = await json('../data/youth_competitions.json');
const out = [];
for (const comp of cfg.competitions) {
  try { out.push(card(comp, await json(`../data/youth_${comp.code}.json`))); }
  catch (e) { out.push(`<div class="card" style="--c:${esc(comp.color)}"><h2>${esc(comp.label)}</h2><div class="note">Az adat nem olvasható: ${esc(e.message)}</div></div>`); }
}
document.getElementById('cards').innerHTML = out.join('');
