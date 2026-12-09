import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadStore } from './helpers.mjs';
import { decodeFeed, parseGame } from '../graphics/js/live.js';
import { positionRank, heightCm, positionLabel, defaultOrder, startersOf, moveCode } from '../graphics/js/lineup.js';
import { bindLiveStart, liveStarters } from '../graphics/js/binders.js';
import { startCardGeom, startPhotoScale, startCardOrigin, liveStartTemplate, liveStartSize, BUG, LS, START_POS, liveStartTextWidth } from '../graphics/js/templates.js';
import { normOnAir, parseOverlay, OVERLAY_GRAPHICS, categoryLinkQuery } from '../graphics/js/overlay-params.js';

const raw = await readFile(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
const game = parseGame(decodeFeed(raw), 'whun_135563'), store = await loadStore();

test('Kezdő 5: positions, heights and labels from the Hunbasket roster texts', () => {
  assert.equal(positionRank('2-3'), 2.5); assert.equal(positionRank('5'), 5); assert.equal(positionRank('5-4'), 4.5); assert.equal(positionRank(''), null); assert.equal(positionRank('x'), null);
  assert.equal(heightCm('198 cm'), 198); assert.equal(heightCm(''), null);
  assert.equal(positionLabel('2-3'), 'SG'); assert.equal(positionLabel('5'), 'C'); assert.equal(positionLabel(undefined), '');
});
test('Kezdő 5: default order = position, then the SHORTER player first, then number; unknown goes last', () => {
  const pl = [{ code: 'a', number: '9' }, { code: 'b', number: '5' }, { code: 'c', number: '7' }, { code: 'd', number: '1' }, { code: 'e', number: '3' }];
  const info = { a: { pos: '5', height: '210 cm' }, b: { pos: '1', height: '190 cm' }, c: { pos: '1', height: '183 cm' }, d: {}, e: { pos: '1-2', height: '180 cm' } };
  assert.deepEqual(defaultOrder(pl, p => info[p.code]).map(p => p.code), ['c', 'b', 'e', 'a', 'd'], 'PG (183 before 190), then PG-SG, then C, the unknown last');
  const same = [{ code: 'x', number: '8' }, { code: 'y', number: '4' }];
  assert.deepEqual(defaultOrder(same, () => ({ pos: '3', height: '200 cm' })).map(p => p.code), ['y', 'x'], 'equal position and height: the lower number first');
});
test('Kezdő 5: a saved order wins, strangers are dropped, newcomers follow in the default order', () => {
  const g = { players: ['p', 'q', 'r'].map((c, i) => ({ code: c, side: 'home', starter: true, number: String(i + 1) })).concat([{ code: 'z', side: 'away', starter: true, number: '1' }, { code: 'n', side: 'home', starter: false, number: '2' }]) };
  assert.deepEqual(startersOf(g, 'home').map(p => p.code), ['p', 'q', 'r'], 'only starters of that side');
  assert.deepEqual(startersOf(g, 'home', () => ({}), ['r', 'zzz', 'p']).map(p => p.code), ['r', 'p', 'q']);
  assert.deepEqual(moveCode(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']); assert.deepEqual(moveCode(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
});
test('Kezdő 5: the real game gives the feed starters of each side, with the roster data', () => {
  for (const side of ['home', 'away']) {
    const { list } = liveStarters(store, 'women', game, side);
    assert.equal(list.length, game.players.filter(p => p.side === side && p.starter).length); assert.ok(list.length >= 1 && list.length <= 5);
  }
});
test('Kezdő 5: values — surnames only (one size), fixed positions, photos, nothing invented', () => {
  const v = bindLiveStart(store, 'women', game, {}, new Set());
  const home = liveStarters(store, 'women', game, 'home').list;
  home.forEach((p, i) => { assert.ok(v[`h${i}.name`].text && v[`h${i}.name`].text === v[`h${i}.name`].text.toLocaleUpperCase('hu'), 'a surname in capitals'); assert.equal(v[`h${i}.photo`].src, 'photo/none', 'no photo file → the grey placeholder, never a made-up photo'); assert.equal(v[`h${i}.num`].text, p.number); });
  for (let i = home.length; i < 5; i++) assert.equal(v[`h${i}.card`].visible, false, 'an empty slot is hidden');
  assert.equal(v.noteH.visible, false);
  const tt = liveStartTemplate('women', 'large'); START_POS.forEach((pp, i) => assert.equal(tt.elements.find(e => e.id === `hdr${i}`).defaultText, pp, 'the position headers are fixed: PG SG SF PF C, in this order'));
  assert.ok(v.teamH.text && v.teamA.text, 'the team names stand at the left of the rows');
  assert.deepEqual(START_POS, ['PG', 'SG', 'SF', 'PF', 'C']);
  const sizes = new Set(Object.entries(v).filter(([k]) => /\.name$/.test(k) && v[k].geom).map(([, x]) => x.geom.size)); assert.equal(sizes.size, 1, 'ALL surnames have exactly the same size');
  assert.equal(Object.keys(v).filter(k => k.endsWith('.dot')).length, 0, 'no dot on the cards');
  const none = { ...game, players: game.players.map(p => ({ ...p, starter: false })) };
  assert.match(bindLiveStart(store, 'women', none, {}, new Set()).noteH.text, /NEM ISMERT/, 'no starters in the feed: the note, no guess');
});
test('Kezdő 5: the layout stays inside the gap left of the score bug, two rows, home on top', () => {
  for (const size of ['large', 'small']) {
    const t = liveStartTemplate('men', size), panel = t.elements.find(e => e.id === 'panel'), [cx, cy, w, h] = panel.box, z = BUG[size].zone;
    assert.ok(cx + w / 2 <= z[0] - 20, `${size}: right edge ${cx + w / 2} clear of the bug zone ${z[0]}`); assert.ok(cx - w / 2 >= 20); assert.ok(cy + h / 2 <= 1062);
    assert.equal(w, liveStartSize(size).w);
    const top = id => t.elements.find(e => e.id === id), hy = top('logoH').box[1], ay = top('logoA').box[1];
    assert.ok(hy < ay, 'home row above the away row'); assert.equal(ay - hy, LS.row + LS.gap);
    for (const tag of ['h', 'a']) for (let i = 0; i < 5; i++) { const card = top(`${tag}${i}.card`).box, nxt = i < 4 ? top(`${tag}${i + 1}.card`).box : null; if (nxt) assert.ok(card[0] + card[2] / 2 <= nxt[0] - nxt[2] / 2 + 0.01, 'cards do not overlap'); assert.ok(card[0] + card[2] / 2 <= cx + w / 2 - LS.pad + 0.01, 'last card inside the panel'); }
    const name = top('h0.name'), card = top('h0.card').box; assert.ok(name.x + liveStartTextWidth(size) / 2 <= card[0] + card[2] / 2 + 0.01, 'the name line fits its card'); assert.equal(top('h0.dot'), undefined);
  }
});
test('Kezdő 5: link + saved state round-trip', () => {
  assert.ok(OVERLAY_GRAPHICS.livestart); assert.match(categoryLinkQuery({ game: 'whun_135563', graphic: 'livestart' }), /show=livestart/);
  assert.equal(parseOverlay('?game=whun_135563&show=livestart').show, 'livestart');
  const n = normOnAir({ graphic: 'livestart', startOrder: { home: ['B1', '<x>', 'B3'], away: 'bad' } });
  assert.equal(n.graphic, 'livestart'); assert.deepEqual(n.live.startOrder, { home: ['B1', 'B3'] });
});
test('Kezdő 5: outline option and one "larger" setting for ALL photos', () => {
  const on = bindLiveStart(store, 'women', game, { startOutlineOn: true, startOutlineSize: 4, startOutlineColor: '#ffc929' }, new Set());
  const off = bindLiveStart(store, 'women', game, {}, new Set());
  assert.deepEqual(on['h0.photo'].outline, { size: 4, color: '#ffc929' }); assert.equal(off['h0.photo'].outline, undefined, 'no outline by default');
  assert.equal(startPhotoScale(undefined), 100); assert.equal(startPhotoScale(500), 160); assert.equal(startPhotoScale(20), 100);
  const big = bindLiveStart(store, 'women', game, { startPhotoScale: 140 }, new Set()), n = liveStarters(store, 'women', game, 'home').list.length + liveStarters(store, 'women', game, 'away').list.length;
  const boxes = Object.entries(big).filter(([k, x]) => /\.photo$/.test(k) && x.geom); assert.equal(boxes.length, n, 'every photo of every starter grows, none is left out');
  for (const [k, x] of boxes) { const [bx, by, bw, bh] = x.geom.box, tag = k[0], i = Number(k[1]), { cx, top } = startCardOrigin('large', tag === 'h' ? 0 : 1, i), G = startCardGeom('large', i); assert.ok(bw > startCardGeom('large', i, 100).pw, 'larger'); assert.ok(bx - bw / 2 >= cx && bx + bw / 2 <= cx + G.cw && by + bh / 2 <= top + 124 && by - bh / 2 >= top, 'stays inside its card'); const num = big[k.replace('photo', 'num')].geom; assert.ok(num.x - num.maxWidth / 2 >= bx + bw / 2 - 1, 'the number keeps clear of the photo'); }
  assert.equal(normOnAir({ graphic: 'livestart', startPhotoScale: 130, startOutlineOn: true, startOutlineSize: 99, startOutlineColor: 'red' }).live.startPhotoScale, 130);
  assert.equal(normOnAir({ graphic: 'livestart', startOutlineSize: 99, startOutlineOn: true }).live.startOutlineSize, 12);
});
