import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadStore } from './helpers.mjs';
import { decodeFeed, parseGame } from '../graphics/js/live.js';
import { positionRank, heightCm, positionLabel, defaultOrder, startersOf, moveCode, gameBegun, sidePoints } from '../graphics/js/lineup.js';
import { bindLiveStart, liveStarters, bindLiveCourt, courtLongestName, startPoints } from '../graphics/js/binders.js';
import { courtLogoPos, courtFit, courtFitPlace, COURT_LOGO_DEFAULT, liveCourtTemplate, courtScale, courtNameSize, courtMode, COURT_SPOTS, COURT_PANEL, COURT_SIZE_KEYS, startCardGeom, startPhotoScale, startCardOrigin, liveStartTemplate, liveStartSize, BUG, LS, START_POS, liveStartTextWidth } from '../graphics/js/templates.js';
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
  const v = bindLiveStart(store, 'women', game, { startPoints: false }, new Set()); // the plain card (the points have their own test)
  const home = liveStarters(store, 'women', game, 'home').list;
  home.forEach((p, i) => { assert.ok(v[`h${i}.name`].text && v[`h${i}.name`].text === v[`h${i}.name`].text.toLocaleUpperCase('hu'), 'a surname in capitals'); assert.equal(v[`h${i}.photo`].src, 'photo/none', 'no photo file → the grey placeholder, never a made-up photo'); assert.equal(v[`h${i}.num`].text, p.number); });
  for (let i = home.length; i < 5; i++) assert.equal(v[`h${i}.card`].visible, false, 'an empty slot is hidden');
  assert.equal(v.noteH.visible, false);
  const tt = liveStartTemplate('women', 'large'); START_POS.forEach((pp, i) => assert.equal(tt.elements.find(e => e.id === `hdr${i}`).defaultText, pp, 'the position headers are fixed: PG SG SF PF C, in this order'));
  assert.ok(v.logoH.src && v.logoA.src && v.teamH.visible === false, "owner 2026-12-11: the club logo at the left of the rows, no team name beside it (default)");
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
  const big = bindLiveStart(store, 'women', game, { startPhotoScale: 140, startPoints: false }, new Set()), n = liveStarters(store, 'women', game, 'home').list.length + liveStarters(store, 'women', game, 'away').list.length;
  const boxes = Object.entries(big).filter(([k, x]) => /\.photo$/.test(k) && x.geom); assert.equal(boxes.length, n, 'every photo of every starter grows, none is left out');
  for (const [k, x] of boxes) { const [bx, by, bw, bh] = x.geom.box, tag = k[0], i = Number(k[1]), { cx, top } = startCardOrigin('large', tag === 'h' ? 0 : 1, i), G = startCardGeom('large', i); assert.ok(bw > startCardGeom('large', i, 100).pw, 'larger'); assert.ok(bx - bw / 2 >= cx && bx + bw / 2 <= cx + G.cw && by + bh / 2 <= top + 124 && by - bh / 2 >= top, 'stays inside its card'); const num = big[k.replace('photo', 'num')].geom; assert.ok(num.x - num.maxWidth / 2 >= bx + bw / 2 - 1, 'the number keeps clear of the photo'); }
  assert.equal(normOnAir({ graphic: 'livestart', startPhotoScale: 130, startOutlineOn: true, startOutlineSize: 99, startOutlineColor: 'red' }).live.startPhotoScale, 130);
  assert.equal(normOnAir({ graphic: 'livestart', startOutlineSize: 99, startOutlineOn: true }).live.startOutlineSize, 12);
});
test('Kezdő 5 – pálya: ten spots on the court, photo or circle, a size per kind of element, one common name size', () => {
  assert.equal(courtScale(undefined), 100); assert.equal(courtScale(5), 50); assert.equal(courtScale(999), 180); assert.equal(courtMode('circle'), 'circle'); assert.equal(courtMode('x'), 'photo');
  const { x, y, w, h } = COURT_PANEL;
  for (const side of ['home', 'away']) COURT_SPOTS[side].forEach(([sx, sy]) => assert.ok(sx > x + 100 && sx < x + w - 100 && sy > y + 100 && sy < y + h - 100, 'every spot is inside the court panel'));
  COURT_SPOTS.home.forEach(([sx, sy], i) => assert.deepEqual(COURT_SPOTS.away[i], [1920 - sx, sy], 'the away team is the mirror image of the home team'));
  assert.ok(COURT_SPOTS.home.every(([sx]) => sx < 960) && COURT_SPOTS.away.every(([sx]) => sx > 960), 'home on the left half, away on the right');
  const ph = liveCourtTemplate('men', {}), ci = liveCourtTemplate('men', { mode: 'circle' }), el = (t, id) => t.elements.find(e => e.id === id);
  assert.equal(el(ph, 'h0.photo').type, 'image'); assert.equal(el(ci, 'h0.photo').type, 'framed', 'circle mode: a round frame'); assert.equal(el(ci, 'h0.photo').r, el(ci, 'h0.photo').box[2] / 2);
  assert.equal(el(ph, 'vs').type, 'image'); assert.equal(el(ph, 'vs').box[0], 960); assert.deepEqual([el(ph, 'logoH').box[0], el(ph, 'logoH').box[1]], [COURT_LOGO_DEFAULT.home.x, 540], 'by default the logos stand on the free-throw lines'); assert.ok(el(ph, 'logoA').box[0] > 960 && el(ph, 'logoH').box[0] < 960);
  for (const k of COURT_SIZE_KEYS) { const big = liveCourtTemplate('men', { scale: { [k]: 150 } }), a = JSON.stringify(ph.elements), b = JSON.stringify(big.elements); assert.notEqual(a, b, `the ${k} size changes the graphic`); }
  assert.ok(el(liveCourtTemplate('men', { scale: { photo: 150 } }), 'h0.photo').box[2] > el(ph, 'h0.photo').box[2], 'the photo size button enlarges ALL photos');
  const longest = courtLongestName(store, 'women', game, {}); assert.ok(longest >= 1);
  assert.equal(courtNameSize(17, 100), courtNameSize(17, 100)); assert.ok(courtNameSize(17, 100) < courtNameSize(5, 100), 'a longer longest name = a smaller common size'); assert.ok(courtNameSize(10, 130) > courtNameSize(10, 100));
  const sz = new Set(['h0', 'h4', 'a0', 'a3'].map(k => el(liveCourtTemplate('women', { nameSize: 30 }), `${k}.name`).size)); assert.equal(sz.size, 1, 'every name has exactly the same size');
  const v = bindLiveCourt(store, 'women', game, { courtOutlineOn: true, courtOutlineSize: 4, courtOutlineColor: '#ffc929' }, new Set()), vc = bindLiveCourt(store, 'women', game, { courtMode: 'circle', courtOutlineOn: true, courtOutlineSize: 4, courtOutlineColor: '#ffc929' }, new Set());
  assert.deepEqual(v['h0.photo'].outline, { size: 4, color: '#ffc929' }); assert.equal(vc['h0.photo'].stroke, '#ffc929'); assert.equal(vc['h0.photo'].sw, 4); assert.equal(v.vs.src, 'vs/women');
  assert.equal(bindLiveCourt(store, 'women', game, {}, new Set())['h0.photo'].outline, undefined, 'no outline by default');
  const n = normOnAir({ graphic: 'livecourt', courtMode: 'circle', courtScale: { photo: 130, name: 999, bogus: 120, num: 100 } }).live;
  assert.equal(n.courtMode, 'circle'); assert.deepEqual(n.courtScale, { photo: 130 }, 'only valid sizes of known elements pass');
  assert.ok(OVERLAY_GRAPHICS.livecourt);
});
test('Kezdő 5 – pálya: the logos are freely positionable, the whole graphic can be smaller and stuck to a corner', () => {
  const t = liveCourtTemplate('men', { logos: { home: { x: 700, y: 200 } } }), el = id => t.elements.find(e => e.id === id);
  assert.deepEqual([el('logoH').box[0], el('logoH').box[1]], [700, 200]); assert.deepEqual([el('logoA').box[0], el('logoA').box[1]], [COURT_LOGO_DEFAULT.away.x, 540], 'the other logo keeps its default place');
  assert.equal(el('teamH').x, 700, 'the team name follows its logo'); assert.ok(el('teamH').y > 200);
  assert.deepEqual(courtLogoPos({ home: { x: 5000, y: -3 } }, 'home'), { x: 1920, y: 0 }, 'clamped to the picture'); assert.deepEqual(courtLogoPos({}, 'away'), COURT_LOGO_DEFAULT.away);
  assert.deepEqual(courtFit(undefined), { s: 80, a: 'tl' }); assert.deepEqual(courtFit({ s: 10, a: 'x' }), { s: 50, a: 'tl' }); assert.equal(courtFit({ s: 500 }).s, 100);
  const p = courtFitPlace({ s: 80, a: 'br' }); assert.equal(p.k, 0.8); assert.equal(p.x, 384); assert.equal(p.y, 216);
  const d = courtFitPlace(undefined); assert.deepEqual([d.x, d.y, d.k], [0, 0, 0.8]);
  // the default 80 % top-left picture stays clear of the score bug (large bug zone starts at x 1200, y 925)
  const { x, y, w, h } = COURT_PANEL; assert.ok((y + h) * d.k < 925 || (x + w) * d.k < 1200, 'the default court graphic does not cover the score bug');
  const n = normOnAir({ graphic: 'livecourt', courtLogos: { home: { x: 700, y: 200 }, away: { x: 'a', y: 5 } }, courtFit: { s: 70, a: 'br' } }).live;
  assert.deepEqual(n.courtLogos, { home: { x: 700, y: 200 } }, 'a broken pair is dropped'); assert.deepEqual(n.courtFit, { s: 70, a: 'br' });
});
test('Kezdő 5: the two graphics keep their OWN outline settings (changing one never changes the other)', () => {
  const card = { startOutlineOn: true, startOutlineSize: 5, startOutlineColor: '#ff0000' }, court = { courtOutlineOn: true, courtOutlineSize: 2, courtOutlineColor: '#00ff00' };
  assert.deepEqual(bindLiveStart(store, 'women', game, card, new Set())['h0.photo'].outline, { size: 5, color: '#ff0000' });
  assert.equal(bindLiveStart(store, 'women', game, court, new Set())['h0.photo'].outline, undefined, "the court's outline does not touch the card version");
  assert.deepEqual(bindLiveCourt(store, 'women', game, court, new Set())['h0.photo'].outline, { size: 2, color: '#00ff00' });
  assert.equal(bindLiveCourt(store, 'women', game, card, new Set())['h0.photo'].outline, undefined, "the card version's outline does not touch the court");
  const n = normOnAir({ graphic: 'livecourt', courtOutlineOn: true, courtOutlineSize: 99, courtOutlineColor: '#00ff00', startOutlineOn: true }).live;
  assert.equal(n.courtOutlineOn, true); assert.equal(n.courtOutlineSize, 12); assert.equal(n.courtOutlineColor, '#00ff00'); assert.equal(n.startOutlineOn, true, 'both sets are kept apart in the saved state');
});

test('Kezdő 5 points: starters\' points, KISPADOK = everyone else; nothing before the game begins', () => {
  const h = sidePoints(game, 'home'), a = sidePoints(game, 'away');
  assert.equal(h.starters + h.bench, game.score.home, 'starters + bench = the team score'); assert.equal(a.starters + a.bench, game.score.away);
  assert.equal(h.starters, 59); assert.equal(h.bench, 31);
  assert.ok(gameBegun(game));
  const fresh = { teams: game.teams, finished: false, score: { home: 0, away: 0 }, players: game.players.map(p => ({ ...p, seconds: 0, stat: { pts: 0 } })) };
  assert.equal(gameBegun(fresh), false, 'before tip-off: nothing');
  assert.deepEqual(startPoints(fresh, {}), { points: false, bench: false });
  assert.equal(Object.keys(bindLiveStart(store, 'women', fresh, {}, new Set())).some(k => /\.pts$|^tot/.test(k)), false, 'the graphic stays as it was before the game');
  const onlyStarters = { ...fresh, score: { home: 2, away: 0 }, players: fresh.players.map(p => (p.starter ? { ...p, seconds: 60 } : p)) };
  assert.deepEqual(startPoints(onlyStarters, {}), { points: true, bench: false }, 'no substitution yet: no KISPADOK');
  const sub = { ...onlyStarters, players: onlyStarters.players.map((p, i, all) => (!p.starter && p.side === 'home' && all.findIndex(q => !q.starter && q.side === 'home') === i ? { ...p, seconds: 30 } : p)) };
  assert.equal(startPoints(sub, {}).bench, true, 'a bench player has played: KISPADOK appears');
  assert.deepEqual(startPoints(game, { startPoints: false }), { points: false, bench: false }, 'the commentator can switch the points off');
  const v = bindLiveStart(store, 'women', game, {}, new Set());
  assert.equal(v.totH.text, 'KEZDŐK 59 PT'); assert.equal(v['hB.pts'].text, '31 PT'); assert.equal(v['aB.pts'].text, '18 PT');
  assert.match(v['h0.num'].text, /^#\d+$/, 'the jersey number turns into a small #7'); assert.match(v['h0.pts'].text, /^\d+ PT$/);
  const t = liveStartTemplate('women', 'large', { points: true, bench: true }), t0 = liveStartTemplate('women', 'large');
  assert.ok(t.elements.some(e => e.id === 'hdrB') && t.elements.some(e => e.id === 'hB.card'));
  assert.ok(!t0.elements.some(e => e.id === 'hdrB' || /\.pts$/.test(e.id)), 'without points the template is the old one');
  assert.ok(startCardGeom('large', 0, 100, true).cw < startCardGeom('large', 0).cw, 'the cards give room to the KISPADOK column');
  assert.equal(normOnAir({ graphic: 'livestart', startPoints: false }).live.startPoints, false); assert.equal(normOnAir({ graphic: 'livestart' }).live.startPoints, undefined);
});

test('Kezdő 5: the club logo OR its name (default the logo), size of the KEZDŐK total line (owner 2026-12-11)', async () => {
  const { startPtsScale, START_PTS_MIN, START_PTS_MAX } = await import('../graphics/js/templates.js');
  assert.equal(startPtsScale(undefined), 100); assert.equal(startPtsScale(500), START_PTS_MAX); assert.equal(startPtsScale(1), START_PTS_MIN); assert.equal(startPtsScale('110'), 110);
  const logo = bindLiveStart(store, 'women', game, {}, new Set()), name = bindLiveStart(store, 'women', game, { startTeam: 'name' }, new Set());
  assert.equal(logo.teamH.visible, false, 'default: no team name next to the logo'); assert.ok(logo.logoH.src, 'the logo is there');
  assert.equal(name.logoH.visible, false, 'name mode: no logo'); assert.ok(name.teamH.text.length > 0 && name.teamH.visible !== false);
  assert.equal(bindLiveStart(store, 'women', game, { startPtsScale: 120 }, new Set()).totH.geom.size, 24); assert.equal(logo.totH.geom.size, 20);
  assert.equal(bindLiveCourt(store, 'women', game, {}, new Set()).teamH.visible, false); assert.equal(bindLiveCourt(store, 'women', game, { startTeam: 'name' }, new Set()).logoH.visible, false);
  assert.equal(normOnAir({ graphic: 'livestart', startTeam: 'name', startPtsScale: 110 }).live.startTeam, 'name'); assert.equal(normOnAir({ graphic: 'livestart', startTeam: 'x' }).live.startTeam, undefined);
});

test('Élő statisztika (box score): on-court players first and white, the rest blue by number; name order rule; template height follows the rows (owner 2026-12-11)', async () => {
  const { bindLiveBox, boxPlayers, boxName } = await import('../graphics/js/binders.js');
  const { liveBoxTemplate, liveBoxSize, LB_COLORS, LB_COLS } = await import('../graphics/js/templates.js');
  const h = boxPlayers(game, 'home'); assert.ok(h.length >= 10 && h.every(p => p.inRoster));
  const on = h.filter(p => p.onCourt).length; assert.equal(on, 5); assert.ok(h.slice(0, 5).every(p => p.onCourt), 'the five on the floor come first');
  const v = bindLiveBox(store, 'women', game, {});
  assert.equal(v['h0.pt'].color, LB_COLORS.on); assert.equal(v[`h${h.length - 1}.pt`].color, LB_COLORS.off, 'the others are blue');
  assert.equal(v['hT.pt'].text, String(game.score.home), 'the totals row carries the team points');
  assert.match(v['h0.fg'].text, /^\d+\/\d+$/); assert.match(v['h0.pm'].text, /^[+-]?\d+$/);
  assert.equal(boxName(store, 'women', null, { name: 'ZSEBE-WENINGER Viktória', code: 'x' }), 'Zsebe-Weninger V.');
  const small = liveBoxSize(10, 10), big = liveBoxSize(14, 14);
  assert.equal(big.h, 1040); assert.equal(small.h, 1040); assert.equal(liveBoxSize(8, 12).h, 1040, 'the panel is always the same height, whatever the number of players (owner 2026-12-12)'); assert.ok(big.row < small.row && big.fs <= small.fs && small.fs <= 30, 'fewer players: taller rows and bigger text, never above 30');
  const t = liveBoxTemplate('women', 12, 12); assert.ok(t.elements.length > 400 && t.elements.some(e => e.id === 'h11.pm') && t.elements.some(e => e.id === 'aT.val') && LB_COLS.length === 20 && LB_COLS[0].k === 'k5');
  assert.ok(t.panel.box[2] < 1400, 'ends clear of the score bug zone');
});

test('Statisztika: PE total = 5 × the minutes played (the netcasting page counts 15-second units), the two colours are the owner\'s', async () => {
  const { bindLiveBox } = await import('../graphics/js/binders.js');
  assert.equal(game.ticks, 160, 'a finished game: 160 units of 15 s = 40 minutes'); // the fixture is a complete 40-minute game
  const v = bindLiveBox(store, 'women', game, {});
  assert.equal(v['hT.min'].text, '200'); assert.equal(v['aT.min'].text, '200');
  const c = bindLiveBox(store, 'women', game, { boxOn: '#ffc929', boxOff: '#ff00ff' });
  assert.equal(c['h0.pt'].color, '#ffc929'); assert.equal(c['h11.pt'].color, '#ff00ff'); assert.equal(c['hT.pt'].color, '#ffc929');
  assert.equal(bindLiveBox(store, 'women', game, { boxLine: '#123456' })['h.bar'].fill, '#123456', 'the admin line colour wins over the club colour');
});

test('Statisztika (owner 2026-12-26): the two team names of the line score are drawn at the same size, also when the longer one has to shrink', async () => {
  const { bindLiveBox } = await import('../graphics/js/binders.js'), { LNS, LB } = await import('../graphics/js/templates.js');
  const g = JSON.parse(JSON.stringify(game));
  g.teams.home.short = 'Falco-Vulcano Energia KC Szombathely'; g.teams.home.name = g.teams.home.short; g.teams.away.short = 'DEAC'; g.teams.away.name = 'DEAC';
  const v = bindLiveBox(store, 'men', g, {});
  assert.ok(v['lsh.name'].geom.size < LNS.sizes[1], 'the long name shrinks'); assert.equal(v['lsh.name'].geom.size, v['lsa.name'].geom.size, 'and the short one shrinks with it');
  assert.ok(Math.abs(v['lsa.name'].geom.y - (LB.y + LNS.rows[2] + 0.3715 * v['lsa.name'].geom.size)) < 1e-9, 'the middle line stays: baseline = middle + 0.3715 × size');
  const w = bindLiveBox(store, 'women', game, {}); assert.equal(w['lsh.name'].geom.size, w['lsa.name'].geom.size);
});

test('Statisztika: the shadow (text outline) colour is the owner\'s; the Play by Play logo is on the title; no tab', async () => {
  const { liveBoxTemplate } = await import('../graphics/js/templates.js');
  const def = liveBoxTemplate('women', 12, 12), red = liveBoxTemplate('women', 12, 12, { shadow: '#ff0000', head: '#00ff00' });
  const oc = t => new Set(t.elements.filter(e => e.type === 'text').map(e => e.outline?.color));
  assert.deepEqual([...oc(def)], ['#000000']); assert.deepEqual([...oc(red)], ['#ff0000']);
  assert.ok(red.elements.some(e => e.id === 'pbp') && red.elements.some(e => e.id === 'mark'), 'both logos on the title');
  assert.ok(red.elements.find(e => e.id === 'h.bar').box[3] <= 4, 'the team has a thin line, not a strip or a tab');
  assert.equal(red.elements.find(e => e.id === 'h.hd.pt').color, '#00ff00'); assert.equal(def.elements.find(e => e.id === 'h.hd.pt').color, '#37b3fd');
});

test('Statisztika: the quarter-by-quarter scores are a conventional line score in the place of the STATISZTIKA line (owner 2026-12-12)', async () => {
  const { bindLiveBox } = await import('../graphics/js/binders.js');
  const { liveBoxTemplate, liveBoxLineLayout, LNS: LS } = await import('../graphics/js/templates.js');
  const store = await loadStore(), game = parseGame(decodeFeed(raw), 'whun_135563');
  const v = bindLiveBox(store, 'women', game, {});
  assert.deepEqual([0, 1, 2, 3].map(i => v[`lsp${i}`].text), ['1', '2', '3', '4'], 'the header row 1 2 3 4');
  assert.deepEqual([0, 1, 2, 3].map(i => v[`lsh${i}`].text), game.quarters.home.map(String)); assert.deepEqual([0, 1, 2, 3].map(i => v[`lsa${i}`].text), game.quarters.away.map(String));
  assert.equal(v.lshT.text, String(game.score.home)); assert.equal(v.lsaT.text, String(game.score.away)); assert.equal(v.lspT.visible, false, 'no ÖSSZ label over the total'); { const Lt = liveBoxLineLayout(4); assert.ok(Lt.tot < Lt.cols[0], 'the total stands before the periods'); }
  assert.equal(game.quarters.home.reduce((a, b) => a + b, 0), game.score.home, 'the quarters add up to the score'); assert.equal(v.title.visible, false, 'the word is replaced');
  assert.equal(v.lsp4.visible, false, 'no column for a 5th period without overtime');
  const t = liveBoxTemplate('women', 12, 12); for (const id of ['lsh0', 'lsa3', 'lshT', 'lsp5', 'lsh.name']) assert.ok(t.elements.some(e => e.id === id), id);
  const ot = bindLiveBox(store, 'women', { ...game, quarters: { home: [...game.quarters.home, 7], away: [...game.quarters.away, 5] } }, {});
  assert.equal(ot.lsp4.text, 'H'); assert.equal(ot.lsh4.text, '7'); assert.equal(ot.lsp5.visible, false);
  const L4 = liveBoxLineLayout(4, 200), L5 = liveBoxLineLayout(5, 200); assert.ok(L5.x0 < L4.x0 && Math.abs((L4.x0 + L4.W / 2) - (L5.x0 + L5.W / 2)) < 1e-6, 'the table stays centred between the two logos');
  const noQ = bindLiveBox(store, 'women', { ...game, quarters: { home: [], away: [] } }, {});
  assert.equal(noQ.title, undefined, 'no quarters in the feed: STATISZTIKA stays'); assert.equal(noQ.lshT.visible, false);
});

test('Statisztika: starter dots, club logos in the line score, Tippmix instead of Play by Play (owner 2026-12-18)', async () => {
  const { bindLiveBox, boxPlayers } = await import('../graphics/js/binders.js');
  const { liveBoxTemplate } = await import('../graphics/js/templates.js');
  const store = await loadStore(), game = parseGame(decodeFeed(raw), 'whun_135563'), v = bindLiveBox(store, 'women', game, {});
  for (const [side, tag] of [['home', 'h'], ['away', 'a']]) {
    const list = boxPlayers(game, side), dots = list.map((p, r) => v[`${tag}${r}.dot`]);
    assert.equal(dots.filter(d => d.visible !== false).length, list.filter(p => p.starter).length, `${side}: a dot for every starter, none for the others`);
    assert.equal(list.filter(p => p.starter).length, 5, 'five starters');
  }
  const t = liveBoxTemplate('women', 12, 12);
  for (const id of ['h0.dot', 'a11.dot', 'lsh.logo', 'lsa.logo']) assert.ok(t.elements.some(e => e.id === id), id);
  assert.equal(v.pbp.src, 'partner/tippmix'); assert.ok(v['lsh.logo'] && v['lsa.logo'], 'both line-score rows carry the club logo');
  const noQ = bindLiveBox(store, 'women', { ...game, quarters: { home: [], away: [] } }, {});
  assert.equal(noQ['lsh.logo'].visible, false);
});

test('Statisztika rounds 3 and 4 (owner 2026-12-18): total right behind the longest name in gold, logos 40 px and 75 px from the ends of the score block, crests never touch, K5 column, +/- in green and red', async () => {
  const { bindLiveBox, boxPlayers } = await import('../graphics/js/binders.js');
  const { liveBoxTemplate, liveBoxLogos, liveBoxNameCol, liveBoxLineLayout, lgTextWidth, LNS, LB, LB_COLS, liveBoxSize, LNS_GOLD, LB_PM } = await import('../graphics/js/templates.js');
  const t = liveBoxTemplate('women', 12, 12), el = id => t.elements.find(e => e.id === id), w = liveBoxSize(12, 12).w;
  const store = await loadStore(), game = parseGame(decodeFeed(raw), 'whun_135563'), v = bindLiveBox(store, 'women', game, {});
  const names = ['ETO BASKET', 'VBW CEKK CEGLÉD'], col = liveBoxNameCol(names, 4, w), L = liveBoxLineLayout(4, col, w), g = liveBoxLogos(w, L.W);
  assert.deepEqual(v.mark.geom.box, g.mark); assert.deepEqual(v.pbp.geom.box, g.tip);
  assert.equal(g.mark[2], LNS.hunW); assert.equal(g.mark[3], 40); assert.equal(v.mark.src, 'partner/hunbasket', 'the long Hunbasket logo'); assert.equal(g.tip[3], 40);
  assert.equal(L.x0 - (g.mark[0] + g.mark[2] / 2), 75, 'the Hunbasket mark is 75 px left of the score block'); assert.equal(g.tip[0] - g.tip[2] / 2 - (L.x0 + L.W), 75, 'Tippmix is 75 px right of the score block');
  assert.ok(g.mark[0] - g.mark[2] / 2 > LB.x + 30 && g.tip[0] + g.tip[2] / 2 < LB.x + w - 30, 'both logos stay clear of the outline');
  assert.equal(g.cy, LB.y + (LNS.rows[1] + LNS.rows[2]) / 2, 'on the middle line of the two team rows');
  assert.ok(LNS.rows[0] - 8 > 7 + 6, 'the period header row clears the red outline (7 px inner edge)');
  const h = el('lsh.logo').box, a = el('lsa.logo').box; assert.ok(a[1] - a[3] / 2 - (h[1] + h[3] / 2) >= 10, 'the two crests keep a gap');
  assert.equal(el('lshT').color, LNS_GOLD); assert.equal(el('lsaT').color, LNS_GOLD); assert.notEqual(el('lsh0').color, LNS_GOLD, 'the period scores keep the normal colour');
  { const bar = el('h.bar').box, hd = el('h.hd.num'); assert.ok(hd.y - 0.3715 * hd.size - 0.743 * hd.size / 2 - (bar[1] + bar[3] / 2) >= 8, 'the thin line is clear of the column header row (owner 2026-12-18)'); }
  assert.equal(el('h.team').size, 27, 'the team name above the stats is the old, smaller one'); assert.ok(!t.elements.some(e => e.id === 'h.logo' || e.id === 'a.logo'), 'no crest above the stats');
  assert.equal(LB_COLS[0].k, 'k5'); assert.equal(LB_COLS[1].k, 'num'); assert.ok(el('h0.dot').box[0] < el('h0.num').x, 'the dot is before the number'); assert.equal(el('h.hd.k5').defaultText, 'K5');
  assert.ok(col >= lgTextWidth('VBW CEKK CEGLÉD', 36), 'the name column fits the longest name'); assert.ok(L.tot - LNS.totW / 2 - (L.name + col) <= LNS.totGap + 1, 'the total sits right behind the name');
  for (const [side, tag] of [['home', 'h'], ['away', 'a']]) boxPlayers(game, side).forEach((p, r) => { const c = v[`${tag}${r}.pm`].color; if (p.pm > 0) { assert.equal(c, LB_PM.plus); assert.equal(v[`${tag}${r}.pm`].text, `+${p.pm}`, 'a plus sign before the green numbers'); } else if (p.pm < 0) assert.equal(c, LB_PM.minus); });
  assert.ok(boxPlayers(game, 'home').some(p => p.pm > 0) && boxPlayers(game, 'away').some(p => p.pm < 0), 'the fixture has both signs');
});
