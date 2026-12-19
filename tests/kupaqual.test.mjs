import test from 'node:test';
import assert from 'node:assert/strict';
import { kupaStatus } from '../graphics/js/kupaqual.js';
import { bindTiebreak } from '../graphics/js/binders.js';
import { loadStore } from './helpers.mjs';
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../data/kupa_qualification_men.json', import.meta.url)));
const st = (manual) => Object.fromEntries(Object.entries(kupaStatus(cfg, [], manual)).map(([k, v]) => [k, v.state]));

test('kupa kisokos: nothing decided before the games, nothing invented', () => {
  assert.deepEqual(Object.values(st({})).filter(x => x !== 'pending'), []);
});
test('kupa kisokos: the federation table (win / loss rules)', () => {
  // Fót wins, Kaposvár loses: Fót in; Kaposvár in only if Sopron or Szedeák lose
  let s = st({ fot: 'W', kaposvar: 'L', sopron: 'W', szedeak: 'W', kormend: 'W' });
  assert.equal(s.fot, 'in'); assert.equal(s.kaposvar, 'out'); assert.equal(s.sopron, 'in'); assert.equal(s.szedeak, 'in');
  assert.equal(s.kormend, 'out', 'Körmend wins but fewer than two of Fót, Sopron, Szedeák lose');
  s = st({ fot: 'W', kaposvar: 'L', sopron: 'L', szedeak: 'W', kormend: 'W' });
  assert.equal(s.kaposvar, 'in'); assert.equal(s.sopron, 'out', 'Sopron loses, Fót did not');
  s = st({ kaposvar: 'W', fot: 'L', sopron: 'L', szedeak: 'L', kormend: 'W' });
  assert.equal(s.fot, 'out'); assert.equal(s.kaposvar, 'in'); assert.equal(s.kormend, 'in', 'Fót, Sopron and Szedeák lost');
  assert.equal(s.szedeak, 'in', 'Szedeák loses but Fót and Sopron (two of Fót, Körmend, Sopron) lost too');
});
test('kupa kisokos: undecided while a rule still depends on an unplayed game', () => {
  const s = st({ szedeak: 'L', fot: 'L' }); // needs 2 of Fót, Körmend, Sopron: one lost, two unknown
  assert.equal(s.szedeak, 'pending');
  assert.equal(st({ szedeak: 'L', fot: 'W', kormend: 'W' }).szedeak, 'out');
});
test('kupa kisokos: results come from the finished games of the round, a hand entry wins', () => {
  const fx = [{ roundNo: 13, status: 'finished', homeId: 'kaposvar', awayId: 'fot', score: { home: 80, away: 90 } }];
  const r = kupaStatus(cfg, fx, {});
  assert.equal(r.fot.result, 'W'); assert.equal(r.fot.state, 'in'); assert.equal(r.kaposvar.result, 'L');
  assert.equal(kupaStatus(cfg, fx, { fot: 'L' }).fot.result, 'L');
});
test('mini table: green name + star only for a qualified club and only when asked', async () => {
  const store = await loadStore(); store.league('men').kupaq = cfg;
  const ids = ['kaposvar', 'szedeak', 'sopron', 'fot', 'kormend'];
  const off = bindTiebreak(store, 'men', ids);
  assert.ok(ids.every((_, i) => off[`r${i}.star`].text === ''));
  const on = bindTiebreak(store, 'men', ids, { manual: { fot: 'W' } });
  const rows = ids.map((_, i) => on[`r${i}.name`]).filter(x => x.color === '#1fbf1b');
  assert.equal(rows.length, 1); assert.match(on.foot.text, /bejutott a Magyar Kupába/);
});

test('Magyar Kupa kisokos graphic: the federation wording per club, green name + * only for a qualified club, nothing for the women (no table)', async () => {
  const { bindCupQual } = await import('../graphics/js/binders.js');
  const store = await loadStore(); store.league('men').kupaq = cfg;
  const off = bindCupQual(store, 'men', { manual: {} });
  assert.equal(off['r0.name'].text, 'KAPOSVÁR'); assert.equal(off['r0.win1'].text, 'Bejut.'); assert.match(off['r0.loss1'].text + ' ' + off['r0.loss2'].text, /Sopron vagy a Szedeák kikap/);
  assert.equal(off.title.text, 'Magyar Kupa – kisokos');
  const on = bindCupQual(store, 'men', { manual: { fot: 'W', kaposvar: 'L', sopron: 'W', szedeak: 'W', kormend: 'W' } });
  const names = [0, 1, 2, 3, 4].map(i => on[`r${i}.name`]), green = names.filter(n => n.color === '#1fbf1b').map(n => n.text);
  assert.deepEqual(green, ['FÓTI TIGRISEK', 'SZEDEÁK', 'SOPRON KC'], 'Fót, Szedeák and Sopron win -> in; Kaposvár lost with both rivals winning -> out; Körmend won but too few others lost');
  assert.equal(on['r1.star'].text, '*'); assert.equal(on['r0.star'].text, ''); assert.match(on.foot.text, /bejutott/);
  const women = bindCupQual(store, 'women', {}); assert.equal(women.panel.visible, false);
});
