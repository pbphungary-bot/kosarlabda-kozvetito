// Desktop page: for each youth competition, which A-final places are fixed and which are open (youth-final.js).
import { finalists } from './youth-final.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const json = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); };

// the module's reasons are English (code, tests); the page shows them in Hungarian
const HU = [
  [/^Piros phase page$/, 'a Piros szakasz oldala szerint'], [/^Döntő page$/, 'a Döntő oldal szerint'],
  [/^group finished$/, 'a csoport véget ért'], [/^Fehér group finished$/, 'a Fehér csoport véget ért'], [/^cannot change any more$/, 'már nem változhat'],
  [/^cannot drop out of the best (\d+)$/, 'már nem eshet ki a legjobb $1-ból'],
  [/^(KJ\d) decided \(total points\)$/, 'a $1 eldőlt (a két meccs összpontszáma)'], [/^(KJ\d) not finished$/, 'a $1 még nem ért véget'],
  [/^(KJ\d) not decided$/, 'a $1 még nem dőlt el'], [/^(KJ\d) level on total points$/, 'a $1: egyenlő az összpontszám'],
  [/^Fehér group not formed yet$/, 'a Fehér csoport még nem alakult ki'], [/^Fehér group not started$/, 'a Fehér csoport még nem kezdődött el'], [/^Fehér group running$/, 'a Fehér csoport még tart'],
  [/^group not formed yet$/, 'a csoport még nem alakult ki'], [/^group running$/, 'a csoport még tart'], [/^group not read$/, 'a csoport még nincs beolvasva'], [/^open$/, 'nyitott'],
  [/^a \/B team: whether it shares a player.*$/, 'B csapat: még nincs ellenőrizve, van-e közös játékosa az A csapattal (4.16) – addig nem biztos'],
  [/^the \/B team shares a player with the A team.*$/, 'a B csapatnak közös játékosa van az A csapattal (4.16), ezért a következő helyezett kerül be'],
  [/^Fehér group: (\d+) of (\d+) members known; the best (\d+) go to the final\.$/, 'Fehér csoport: $1 / $2 tag ismert, a legjobb $3 jut a döntőbe.'],
  [/^U21: the qualification comes from.*$/, 'U21: a továbbjutás az NB I. A / B tabelláktól és két keresztjátéktól függ, ezeket még nem gyűjtjük.'],
  [/^U21: the league tables are.*$/, 'U21: az NB I. U21 három tabella alapján; a Keresztjáték meccsei a alapszakasz vége előtt nincsenek fent az oldalon.'],
  [/^no qualification rule modelled.*$/, 'ehhez a versenyhez nincs szabály megírva'],
];
const hu = s => { for (const [re, to] of HU) if (re.test(s)) return s.replace(re, to); return s; };

function card(comp, doc) {
  const v = finalists(doc), name = id => doc.teams?.[id]?.name || id;
  const logo = id => doc.teams?.[id]?.logo ? `<img src="${esc(doc.teams[id].logo)}" alt="" onerror="this.remove()">` : '';
  const rows = v.spots.length ? v.spots.map(s => s.status === 'fixed'
    ? `<div class="spot fixed"><span class="dot"></span><div><div class="nm">${logo(s.team)}${esc(name(s.team))}</div><div class="why">${esc(s.group)} · ${esc(hu(s.how))}</div></div></div>`
    : `<div class="spot open"><span class="dot"></span><div><div class="nm">még nyitott${s.group ? ' – ' + esc(s.group) : ''}</div><div class="why">${s.candidates.length > 6 ? s.candidates.length + ' csapat még versenyben' : s.candidates.length ? 'lehet: ' + esc(s.candidates.map(name).join(', ')) : ''}${s.how && s.how !== 'open' ? ' · ' + esc(hu(s.how)) : ''}</div></div></div>`).join('')
    : `<div class="note">${esc(v.notes.map(hu).join(' '))}</div>`;
  const notes = [...new Set([...v.notes.map(hu), ...v.assumptions.map(hu), ...v.decidedBy.map(d => `Döntetlennél (${d.group} csoport): ${d.crit.toLowerCase()}`)])];
  const today = v.today ? `<div class="today"><b>Ha ma lenne vége az alapszakasznak</b>${v.today.map(r => `<div class="trow"><span>${esc(r.label)}</span><span class="nm">${r.team ? esc(name(r.team)) : r.pending.map(x => esc(x ? name(x) : '?')).join(' – ') + ' <i>(a győztes még nem ismert)</i>'}</span></div>`).join('')}</div>` : '';
  const fresh = doc.checked ? `adat: ${esc(doc.checked.replace('T', ' ').slice(0, 16))} (UTC)` : '';
  return `<div class="card" style="--c:${esc(comp.color)}"><h2>${esc(comp.label)}</h2>
    <div class="sum">${v.fixedCount} / ${v.expected} biztos · ${v.source === 'final page' ? 'a Döntő oldal szerint' : v.source === 'rules' ? 'a szabályokból számolva' : 'nem számolható'} · ${fresh}</div>
    ${rows}${today}${notes.length ? `<div class="note">${notes.map(esc).join('<br>')}</div>` : ''}</div>`;
}

const cfg = await json('../data/youth_competitions.json');
const out = [];
for (const comp of cfg.competitions) {
  try { out.push(card(comp, await json(`../data/youth_${comp.code}.json`))); }
  catch (e) { out.push(`<div class="card" style="--c:${esc(comp.color)}"><h2>${esc(comp.label)}</h2><div class="note">Az adat nem olvasható: ${esc(e.message)}</div></div>`); }
}
document.getElementById('cards').innerHTML = out.join('');
