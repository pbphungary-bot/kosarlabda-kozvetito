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
