// The modern look of a fact sheet (story.html): turns the sheet TEXT (js/story.js) into HTML cards – a scoreboard header, a quarter strip, comparison rows with bars for the
// "label: HOME x | AWAY y" lines, run chips and player lines. Pure (string in, string out); the plain text stays the copy source, so nothing here can change a number.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = s => { const m = String(s).replace(/\s/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };

/** Split the sheet text into { head: [lines before the first section], sections: [{ title, lines }] }; a section title is a line starting with a capital run and no "- ". */
export function splitSheet(text) {
  const head = [], sections = []; let cur = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line) continue;
    if (/^Forrás:/.test(line)) { sections.push({ title: '', lines: [line], source: true }); cur = null; continue; }
    if (/^[A-ZÁÉÍÓÖŐÚÜŰ][A-ZÁÉÍÓÖŐÚÜŰ ]{4,}(\s*\(.*\))?$/.test(line)) { cur = { title: line, lines: [] }; sections.push(cur); continue; }
    (cur ? cur.lines : head).push(line);
  }
  return { head, sections };
}
const barRow = (label, a, b, home, away) => {
  const x = num(a), y = num(b), tot = (x ?? 0) + (y ?? 0), px = x !== null && y !== null && tot > 0 ? Math.round(100 * Math.abs(x) / (Math.abs(x) + Math.abs(y))) : 50;
  return `<div class="cmp"><span class="v l">${esc(a)}</span><span class="lb">${esc(label)}</span><span class="v r">${esc(b)}</span><div class="bar" aria-hidden="true"><i style="width:${px}%"></i></div></div>`;
};
/** "- label: HOME value | AWAY value" → a comparison row, or null when the line does not have that shape. */
function cmpLine(line, home, away) {
  const m = line.match(/^- (.+?): (.+) \| (.+)$/); if (!m) return null;
  const [, label, l, r] = m, strip = (v, n) => (v.startsWith(n + ' ') ? v.slice(n.length + 1) : null);
  const a = strip(l, home), b = strip(r, away); if (a === null || b === null) return null;
  return barRow(label, a, b);
}
export function renderSheet(text, home, away) {
  const { head, sections } = splitSheet(text);
  const sc = (head[0] || '').match(/^(.*?)\s+(\d+)[–-](\d+)$/), warn = sections.length ? [] : [];
  const meta = head.slice(1).filter(l => !l.startsWith('⚠')), alerts = head.filter(l => l.startsWith('⚠'));
  let h = `<div class="sb"><div class="t home">${esc(home)}</div><div class="sc"><b>${sc ? esc(sc[2]) : ''}</b><em>–</em><b>${sc ? esc(sc[3]) : ''}</b></div><div class="t away">${esc(away)}</div></div>`;
  h += `<div class="meta">${meta.map(esc).join(' · ')}</div>`;
  for (const w of alerts) h += `<div class="warn">${esc(w)}</div>`;
  h += '<div class="grid">';
  for (const s of sections) {
    if (s.source) { h += `<p class="src">${esc(s.lines[0])}</p>`; continue; }
    let body = '';
    const t = s.title.replace(/\s*\(.*\)$/, ''), sub = (s.title.match(/\((.*)\)$/) || [])[1];
    if (/NEGYEDRŐL/.test(s.title)) {
      const row = s.lines.find(l => /Negyedek \(hazai–vendég\)/.test(l));
      const qs = row ? row.split(': ')[1].split(' | ').map(x => x.split('–')) : [];
      body = `<div class="qtr">${qs.map((q, i) => `<div class="q"><small>${i < 4 ? i + 1 + '. negyed' : i - 3 + '. hosszabb.'}</small><b>${esc(q[0])}</b><i>${esc(q[1])}</i></div>`).join('')}</div>`;
      body += s.lines.filter(l => /^- /.test(l)).map(l => `<p class="ln">${esc(l.slice(2))}</p>`).join('');
    } else if (/SOROZATOK/.test(s.title)) {
      body = s.lines.map(l => { const m = l.match(/^- (.+?) (\d+)[–-](\d+): (.*)$/); return m ? `<div class="run"><span class="chip">${esc(m[2])}–${esc(m[3])}</span><span><b>${esc(m[1])}</b><small>${esc(m[4])}</small></span></div>` : `<p class="ln">${esc(l.replace(/^- /, ''))}</p>`; }).join('');
    } else if (/LEGJOBBAK/.test(s.title)) {
      body = s.lines.map(l => { if (!l.startsWith('- ')) return `<h4>${esc(l.replace(/:$/, ''))}</h4>`; const m = l.slice(2).match(/^(.+?) \((.*?)\): (\d+) pont, (.*)$/); return m ? `<div class="pl"><span class="nm">${esc(m[1])} <small>${esc(m[2])}</small></span><span class="pts">${esc(m[3])}<small>pont</small></span><span class="st">${esc(m[4])}</span></div>` : `<p class="ln">${esc(l.slice(2))}</p>`; }).join('');
    } else {
      body = s.lines.map(l => cmpLine(l, home, away) || `<p class="ln">${esc(l.replace(/^- /, ''))}</p>`).join('');
    }
    h += `<section class="card${/NEGYEDRŐL|SOROZATOK|LEGJOBBAK|TÖRTÉNETE/.test(s.title) ? ' wide' : ''}"><h3>${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</h3>${body}</section>`;
  }
  return h + '</div>';
}
