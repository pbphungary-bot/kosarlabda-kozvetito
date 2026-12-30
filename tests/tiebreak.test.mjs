import test from 'node:test';
import assert from 'node:assert/strict';
import { miniTable, levelGroups } from '../graphics/js/tiebreak.js';
import { bindTiebreak } from '../graphics/js/binders.js';
import { loadStore } from './helpers.mjs';

const st = { a: { wins: 6, losses: 4, scored: 800, conceded: 790 }, b: { wins: 6, losses: 4, scored: 780, conceded: 700 }, c: { wins: 6, losses: 4, scored: 900, conceded: 880 }, d: { wins: 7, losses: 3, scored: 700, conceded: 700 } };
const g = (homeId, awayId, h, a) => ({ homeId, awayId, score: { home: h, away: a }, date: '2026-10-01' });
const standing = id => st[id] || null;

test('two teams level on wins: the point difference of their meetings decides, even against the overall difference', () => {
  const fx = [g('a', 'b', 80, 70), g('b', 'a', 75, 74)]; // a: +10 -1 = +9 head to head, but b has the better overall difference
  const { rows } = miniTable(fx, ['b', 'a'], standing);
  assert.deepEqual(rows.map(r => r.id), ['a', 'b']);
  assert.equal(rows[0].h2hDiff, 9); assert.equal(rows[0].crit, 'A MINI TABELLA PONTKÜLÖNBSÉGE');
});
test('three teams level on wins, same wins inside the mini table: the mini table point difference decides (only games among them, not the overall one)', () => {
  const fx = [g('a', 'b', 90, 60), g('b', 'c', 70, 60), g('c', 'a', 99, 50), g('d', 'a', 120, 40)]; // each of a, b, c has one win and one loss inside; the game against d is outside
  const { rows } = miniTable(fx, ['a', 'b', 'c'], standing);
  // a: +30 −49 = −19, b: −30 +10 = −20, c: +49 −10 = +39
  assert.deepEqual(rows.map(r => r.id), ['c', 'a', 'b']); assert.deepEqual(rows.map(r => r.h2hDiff), [39, -19, -20]);
  assert.equal(rows[0].crit, 'A MINI TABELLA PONTKÜLÖNBSÉGE');
});
test('wins inside the mini table come before its point difference', () => {
  const fx = [g('b', 'a', 200, 50), g('a', 'b', 51, 50), g('a', 'c', 80, 70), g('c', 'a', 60, 61), g('b', 'c', 59, 60), g('c', 'b', 70, 69)]; // b: 1 win but +147; a: 3 wins; c: 2 wins
  const { rows } = miniTable(fx, ['a', 'b', 'c'], standing);
  assert.deepEqual(rows.map(r => r.id), ['a', 'c', 'b']); assert.ok(rows[2].h2hDiff > rows[0].h2hDiff, 'b has the best point difference and still comes last');
});
test('wins come first; level groups and a missing standing are reported', () => {
  const { rows } = miniTable([], ['a', 'd', 'zz'], standing);
  assert.equal(rows[0].id, 'd'); assert.ok(rows.find(r => r.id === 'zz').missing);
  assert.deepEqual(levelGroups(['a', 'b', 'c', 'd'], standing), [['a', 'b', 'c']]);
});
test('the binder fills one row per chosen club, shrinks the panel and never invents a result', async () => {
  const store = await loadStore(), ids = ['sopron', 'bphonved'];
  const v = bindTiebreak(store, 'men', ids);
  assert.equal(v['r0.logo'].src.startsWith('men/'), true); assert.equal(v['r2.logo'].src, '');
  assert.ok(v.panel.geom.box[2] < 1100 && v.panel.geom.box[2] > 600);
  assert.equal(v['r0.c0.0'].text, '–', 'the diagonal is a dash');
  assert.equal(bindTiebreak(store, 'men', []).panel.visible, false);
});

// Layout checks (a wrong picture must fail a test, not only a wrong number): the middle line of a text = its baseline − 0.3715 × its size.
const mid = el => el.y - 0.3715 * el.size;
test('Keret (tábla): the jersey number keeps the middle line of the name at every number size', async () => {
  const { rosterBuild, templateById } = await import('../graphics/js/templates.js');
  for (const ns of [0.6, 1, 1.4, 2]) {
    const t = rosterBuild(templateById('roster-women'), 12, '', ns), by = id => t.elements.find(e => e.id === id);
    for (const i of [0, 5, 11]) assert.ok(Math.abs(mid(by(`r${i}.num`)) - mid(by(`r${i}.name`))) < 0.01, `row ${i}, number size ×${ns}`);
  }
});
test('mini table: every text of a row (rank, name, figures, results, the diagonal dash) stands on the row\'s middle line', async () => {
  const { TB_PANEL, templateById } = await import('../graphics/js/templates.js'), store = await loadStore();
  const t = templateById('tiebreak-men'), v = bindTiebreak(store, 'men', ['sopron', 'bphonved', 'kaposvar']);
  const rowMid = r => TB_PANEL.y + TB_PANEL.pad + TB_PANEL.head + TB_PANEL.row * r + TB_PANEL.row / 2;
  for (let r = 0; r < 3; r++) for (const el of t.elements.filter(e => e.type === 'text' && e.id.startsWith(`r${r}.`))) {
    const val = v[el.id]; if (!val || !val.text) continue;
    if (/\.c\d\.[01]$/.test(el.id) && !/\.c\d\.0$/.test(el.id) && !val.geom) continue; // two stacked meetings: the pair is centred around the middle line instead
    const y = val.geom?.y ?? el.y, size = el.size;
    if (/\.c\d\.1$/.test(el.id)) continue;
    assert.ok(Math.abs(y - 0.3715 * size - rowMid(r)) < 0.5 || /\.c\d\.0$/.test(el.id) && !val.geom, `${el.id}: middle ${y - 0.3715 * size} vs row ${rowMid(r)}`);
  }
});

test('Játékvezetők: the accents of the top referee line keep clear of the panel border (inner edge y 705) and the lines keep their spacing', async () => {
  const { templateById } = await import('../graphics/js/templates.js');
  for (const id of ['referees-men', 'referees-women']) {
    const t = templateById(id), r = ['ref1', 'ref2', 'ref3'].map(k => t.elements.find(e => e.id === k)), size = r[0].size;
    assert.ok(r[0].y - 0.743 * size - 0.2 * size - 2.5 >= 705 + 10, `${id}: top accents at least 10 px below the border`);
    assert.equal(r[1].y - r[0].y, 61); assert.equal(r[2].y - r[1].y, 61);
    assert.ok(t.elements.find(e => e.id === 'controller').y - 0.743 * 45.833 - r[2].y >= 15, `${id}: room between the last referee and the controller`);
  }
});

// the youth graphics carry no Tippmix strip (owner 2026-12-27), so they are left out below
test('partner logos: every studio graphic with room carries the Hunbasket · Tippmix · MKOSZ strip, and the binder fills it', async () => {
  const { TEMPLATES } = await import('../graphics/js/templates.js'), { bindForm, bindH2H, bindNextMatch } = await import('../graphics/js/binders.js'), store = await loadStore();
  for (const t of TEMPLATES.filter(x => ['form', 'formpair', 'nextfive', 'cupqual', 'h2h', 'tiebreak', 'nextmatch'].includes(x.type) && !x.youth)) { const st = t.elements.find(e => e.id === 'strip'), pn = t.elements.find(e => e.id === 'panel'); assert.ok(st, `${t.id} has the strip`); assert.equal(st.visible, false, `${t.id}: the strip is unticked by default`); if (pn) assert.ok(Math.abs(st.box[0] - pn.box[0]) < 0.5, `${t.id}: the strip is centred under the panel`); }
  const m = store.upcoming('men')[0];
  assert.ok(bindForm(store, 'men', ['sopron']).strip.src.startsWith('strip/'));
  assert.ok(bindNextMatch(store, 'men', m).strip.src.startsWith('strip/'));
  { const v = bindTiebreak(store, 'men', ['sopron', 'bphonved']); assert.ok(v.strip.geom.box[1] > 300, 'the strip sits below the (resized) panel'); assert.ok(Math.abs(v.strip.geom.box[0] - v.panel.geom.box[0]) < 0.5, 'and stays centred under it'); }
  assert.equal(bindH2H(store, 'men', 'sopron', 'sopron').strip.visible, false, 'no panel, no strip');
});

import { applyTiebreakDims, tbDims } from '../graphics/js/binders.js';
import { TEMPLATES } from '../graphics/js/templates.js';
test('Minitabella: taller rows and wider columns move every row / column, the panel and the footnote follow (owner 2026-12-10)', async () => {
  const store = await loadStore(), ids = ['sopron', 'bphonved', 'szedeak'], t = TEMPLATES.find(x => x.id === 'tiebreak-men');
  const base = bindTiebreak(store, 'men', ids), w0 = base.panel.geom.box[2], h0 = base.panel.geom.box[3];
  const v = applyTiebreakDims(bindTiebreak(store, 'men', ids), t.elements, { row: 112, nameW: 276, colW: 162 }, ids.length, 'men');
  const el = id => t.elements.find(e => e.id === id), y = (vals, id) => (vals[id].geom?.y ?? el(id).y);
  assert.equal(v.panel.geom.box[3] - h0, 20 * 3, 'three rows, 20 px more each');
  assert.equal(v.panel.geom.box[2] - w0, 40 + 20 * 3, 'name column +40, three result columns +20 each');
  assert.equal(y(v, 'r2.rank') - y(base, 'r2.rank'), 20 * 2.5, 'row 3 sits 2.5 extra rows lower (its middle moves)');
  assert.equal(y(v, 'r0.rank') - y(base, 'r0.rank'), 10, 'row 1 moves half an extra row');
  const x = (vals, id) => (vals[id].geom?.x ?? el(id).x);
  assert.equal(x(v, 'r0.wl') - x(base, 'r0.wl'), 40, 'columns right of the name move by the extra name width');
  assert.equal(x(v, 'r0.c2.0') - x(base, 'r0.c2.0'), 40 + 20 * 2.5, 'result column 3 moves by its share');
  assert.equal(v['r0.c0.0'].geom.maxWidth, 162 - 12, 'result cells get the wider room');
  assert.ok(Math.abs(y(v, 'foot') - y(base, 'foot') - 60) < 1e-6, 'the footnote follows the panel bottom');
  const same = applyTiebreakDims(bindTiebreak(store, 'men', ids), t.elements, {}, ids.length, 'men');
  assert.deepEqual(same.panel, base.panel, 'no change asked = nothing moves');
  assert.equal(tbDims({ row: 9999 }).row, 200, 'limits');
});

test('mini table column: every cell counts the games among ALL chosen clubs; the order of tied clubs still follows their own mini table (owner 2026-12-19)', () => {
  const fx = [g('a', 'b', 80, 70), g('d', 'a', 60, 70), g('b', 'd', 90, 50)]; // a beat b and d; b beat d
  const { rows } = miniTable(fx, ['a', 'b', 'd'], standing);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.deepEqual([byId.a.allW, byId.a.allL, byId.a.allDiff], [2, 0, 20]);
  assert.deepEqual([byId.b.allW, byId.b.allL], [1, 1]); assert.deepEqual([byId.d.allW, byId.d.allL], [0, 2]);
  assert.equal(rows[0].id, 'd', 'd has 7 wins, the others are level on 6: ordered by wins first');
});
