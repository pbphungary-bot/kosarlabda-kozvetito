// Prints the teams that are FIXED for the youth A finals (graphics/js/youth-final.js) as JSON, for scripts/youth_logo_alert.py.
// Usage: node scripts/youth_fixed.mjs [dataDir]
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { finalists } from '../graphics/js/youth-final.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2] || path.join(root, 'data');
const season = JSON.parse(readFileSync(path.join(dir, 'youth_competitions.json'), 'utf8')).season;
const out = [], field = {}; // field: U21 – the teams of the "as if the season ended today" table (stats are collected for them, scripts/update_youth_stats.py)
for (const f of readdirSync(dir).filter(n => /^youth_.+\.json$/.test(n) && n !== 'youth_competitions.json').sort()) {
  const doc = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  if (doc.season !== season) continue;
  const v = finalists(doc);
  if (v.today?.length) field[doc.code] = [...new Set(v.today.flatMap(r => [r.team, ...(r.pending || [])]).filter(Boolean).map(String))];
  for (const s of v.spots) if (s.status === 'fixed') out.push({ code: doc.code, label: doc.label, team: s.team, name: doc.teams?.[s.team]?.name || s.team, spot: `${s.group} – ${s.how}` });
}
console.log(JSON.stringify({ season, fixed: out, field }));
