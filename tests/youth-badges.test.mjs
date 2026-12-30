// Youth partner strip (owner 2026-12-27): the competition's own badge · Play By Play, no Hunbasket / Tippmix (scripts/youth_badges.py renders the owner's PDFs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { imageUrl } from '../graphics/js/image-urls.js';
import { TEMPLATES } from '../graphics/js/templates.js';

const comps = JSON.parse(readFileSync(new URL('../data/youth_competitions.json', import.meta.url), 'utf8')).competitions;
const pngSize = f => { const b = readFileSync(new URL(`../graphics/${f}`, import.meta.url)); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; }; // width, height, colour type

test('every youth competition has its badge and strip picture (transparent PNG), and the strip key resolves to it', () => {
  for (const c of comps) {
    for (const f of [`assets/youth/badge-${c.code}.png`, `assets/youth/strip-${c.code}.png`]) assert.ok(existsSync(new URL(`../graphics/${f}`, import.meta.url)), `${c.code}: ${f} exists (python3 scripts/youth_badges.py)`);
    const [w, h, ct] = pngSize(`assets/youth/strip-${c.code}.png`);
    assert.equal(ct, 6, 'RGBA'); assert.ok(w / h > 3 && w / h < 5, `strip aspect ${w}x${h}`);
    assert.equal(imageUrl(`ystrip/${c.code}`), `assets/youth/strip-${c.code}.png`);
  }
});
test('the new youth graphics carry the (unticked) strip element', () => {
  for (const type of ['seasonresults', 'medalhistory', 'teamhistory', 'allstar', 'mvp']) for (const t of TEMPLATES.filter(x => x.type === type)) {
    const s = t.elements.find(e => e.id === 'strip'); assert.ok(s, `${t.id} has a strip`); assert.equal(s.visible, false, `${t.id}: off until ticked`);
  }
});
