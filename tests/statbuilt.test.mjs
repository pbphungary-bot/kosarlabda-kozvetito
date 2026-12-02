// The statbuilt advanced-stats rows (graphics/js/statbuilt.js) on an invented fixture in the API's shape (tests/fixtures/statbuilt/game.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { xVisibleKeys, xFindGame, X_STATS, X_GROUPS, X_DEFAULT, X_MAX, xKeys, xStat, xRow, xHasData, xHeaderGame, xPeriodLabel, xTimeLabel, xGameFor, fmtTime } from '../graphics/js/statbuilt.js';
import { overlayQuery, parseOverlay, normOnAir, OVERLAY_GRAPHICS } from '../graphics/js/overlay-params.js';
import { liveXTpl } from '../graphics/js/templates.js';
import { bindLiveX } from '../graphics/js/binders.js';
import { loadStore, readJson } from './helpers.mjs';

const x = await readJson('tests/fixtures/statbuilt/game.json');
const row = k => xRow(xStat(k), x);

test('catalog: unique short keys the on-air state accepts, every stat belongs to a group, every row computes without throwing', () => {
  const keys = X_STATS.map(s => s.key); assert.equal(new Set(keys).size, keys.length);
  for (const s of X_STATS) { assert.match(s.key, /^[a-z0-9]{1,12}$/, s.key); assert.ok(X_GROUPS.some(([g]) => g === s.group), s.key); assert.ok(s.label && s.title, s.key); xRow(s, x); xRow(s, {}); }
  assert.ok(X_STATS.length >= 80);
});
test('rows: numbers, percentages, time and who is better', () => {
  assert.deepEqual([row('fg').h.text, row('fg').h.pct, row('fg').a.text], ['22/50', ' (44%)', '20/47']);
  assert.equal(row('fg').better, 'h');
  assert.equal(row('efg').h.text, '52%'); // (22 + 0.5·8) / 50
  assert.equal(row('ppp').h.text, '1.20'); assert.equal(row('dlong').h.text, '2:35'); assert.equal(row('dlong').a.text, '3:21');
  assert.equal(row('dlong').better, 'h', 'a shorter drought is the better one');
  assert.equal(row('tov').better, 'h'); assert.equal(row('tf').better, 'h');
  assert.equal(row('poss').better, null, 'possessions: nobody is better'); assert.equal(row('tout').better, null);
  assert.equal(row('second').h.text, '12'); assert.equal(row('q2').h.text, '22');
  assert.equal(row('transppp').a.text, '1.00');
});
test('missing data is a dash, never 0: no possession of a kind, no attempts, a stat the feed does not carry', () => {
  assert.equal(row('offtppp').h.text, '–'); assert.equal(row('offtppp').h.missing, true); assert.equal(row('offtppp').better, null);
  assert.equal(row('z3h').h.text, '0/0'); assert.equal(row('z3h').better, null);
  assert.equal(xRow(xStat('ppp'), {}).h.text, '–');
  assert.equal(xHasData(xStat('z3h'), x), false); assert.equal(xHasData(xStat('fg'), x), true); assert.equal(xHasData(xStat('ccatch'), x), false); assert.equal(xHasData(xStat('ppp'), {}), false);
});
test('picking: canonical order, unknown keys dropped, the default package when nothing valid, at most X_MAX', () => {
  assert.deepEqual(xKeys(['ppp', 'nonsense', 'fg']), ['fg', 'ppp']);
  assert.deepEqual(xKeys([]), X_DEFAULT); assert.deepEqual(xKeys(['x']), X_DEFAULT); assert.deepEqual(xKeys(undefined), X_DEFAULT);
  assert.equal(xKeys(X_STATS.map(s => s.key)).length, X_MAX);
});
test('header: score, period and clock texts from the feed state', () => {
  const g = xHeaderGame(x, { 62097: 'Szolnoki Olajbányász' });
  assert.deepEqual([g.score.home, g.score.away, g.teams.home.name, g.teams.away.name], [61, 55, 'Szolnoki Olajbányász', 'DEAC']);
  assert.equal(xPeriodLabel(g), '3. NEGYED'); assert.equal(xTimeLabel(g), '4:07');
  const fin = xHeaderGame({ ...x, state: { ...x.state, period: 'Q4', clock: '0:00', live: false, final: true } }); assert.equal(xTimeLabel(fin), 'VÉGE'); assert.equal(xPeriodLabel(fin), '');
  const pre = xHeaderGame({ ...x, state: { h: 0, a: 0, period: '', clock: '', live: false, final: false } }); assert.equal(xTimeLabel(pre), ''); assert.equal(xPeriodLabel(pre), '');
  assert.equal(xPeriodLabel(xHeaderGame({ ...x, state: { ...x.state, period: 'OT1' } })), 'HOSSZABBÍTÁS'); assert.equal(xPeriodLabel(xHeaderGame({ ...x, state: { ...x.state, period: 'OT2' } })), '2. HOSSZABBÍTÁS');
  assert.equal(fmtTime(5), '0:05');
});
test('game id: the pair of clubs decides (also for the four clubs Hunbasket names differently); not listed = null', async () => {
  const games = await readJson('data/statbuilt_games.json'), men = await readJson('tests/fixtures/data/men.json');
  const hit = xGameFor('hun_134875', men.matches, games, 'men'); assert.equal(hit.gid, 723615); assert.equal(hit.names['62097'], 'NHSZ-Szolnoki Olajbányász');
  assert.equal(xGameFor('hun_000000', men.matches, games, 'men'), null); assert.equal(xGameFor('hun_134875', men.matches, games, 'women'), null);
  const f = men.matches.find(m => /Falco/.test(m.home) || /Falco/.test(m.away)); assert.ok(xGameFor(f.url.split('/').pop(), men.matches, games, 'men'), 'Falco is found by its Hunbasket name');
});
test('link and on-air state carry the ticked advanced stats', () => {
  assert.ok(OVERLAY_GRAPHICS.livex);
  const q = overlayQuery({ game: 'hun_134875', graphic: 'livex', live: { xStats: ['efg', 'ppp'] } }); assert.match(q, /g=livex/); assert.match(q, /xStats=efg%2Cppp/);
  assert.deepEqual(parseOverlay('?game=hun_134875&g=livex&xStats=efg,ppp').live.xStats, ['efg', 'ppp']);
  assert.deepEqual(normOnAir({ graphic: 'livex', xStats: ['efg', 'bad key!', 'ppp'] }), { graphic: 'livex', live: { side: 'home', xStats: ['efg', 'ppp'] } });
});
test('template and values: the team comparison geometry with the ticked rows, nothing blank', async () => {
  const store = await loadStore(), keys = xKeys(['fg', 'efg', 'ppp', 'dlong', 'z3l']);
  const t = liveXTpl('men', keys, 'outline', X_STATS), v = bindLiveX(store, 'men', x, { xStats: keys }, { 62097: 'NHSZ-Szolnoki Olajbányász', 62119: 'DEAC' });
  assert.equal(t.id, 'livex-men'); for (let i = 0; i < keys.length; i++) for (const id of [`r${i}.h`, `r${i}.a`, `r${i}.label`, `r${i}.h.box`]) { assert.ok(t.elements.some(e => e.id === id), id); assert.ok(v[id], id); }
  assert.equal(v['r0.h'].text, '22/50 (44%)'); assert.equal(v['r0.label'].text, 'FG'); assert.equal(v.scoreH.text, '61'); assert.equal(v.clock.text, '3. NEGYED'); assert.equal(v.time.text, '4:07');
  assert.ok(v.logoH.src && v.logoA.src, 'the club logos are found');
  assert.ok(bindLiveX(store, 'men', null, { xStats: keys }).scoreH, 'nothing yet: only the empty header');
});

test('both directions for EVERY listed game: Hunbasket code <-> statbuilt id, one to one, rounds agree', async () => {
  const games = await readJson('data/statbuilt_games.json'), by = { men: (await readJson('data/men.json')).matches, women: (await readJson('data/women.json')).matches };
  let n = 0;
  for (const lg of ['men', 'women']) {
    const codes = new Set(), gids = new Set();
    for (const m of by[lg]) {
      const code = m.url.split('/').pop(), fwd = xFindGame(code, by, games); assert.ok(fwd, `${lg} ${code} ${m.home}–${m.away} has a statbuilt id`);
      assert.equal(fwd.league, lg); assert.equal(fwd.round, parseInt(m.round, 10), 'round agrees');
      const back = xFindGame(String(fwd.gid), by, games); assert.equal(back.code, code, 'and back'); assert.equal(back.league, lg);
      codes.add(code); gids.add(fwd.gid); n++;
    }
    assert.equal(codes.size, gids.size); assert.equal(gids.size, games.leagues[lg].games.length, `${lg}: every listed statbuilt game is reached`);
  }
  assert.equal(n, 292);
});
test('input forms: a link, the code, the bare id, a link ending in the id; unknown = null', async () => {
  const games = await readJson('data/statbuilt_games.json'), by = { men: (await readJson('data/men.json')).matches, women: (await readJson('data/women.json')).matches };
  for (const t of ['hun_134875', 'https://hunbasket.hu/merkozes/x2627/hun/hun_134875', 'https://netcasting4.webpont.com/?hun_134875', '723615', ' 723615 ', 'https://fullfield.info/games/723615']) assert.deepEqual([xFindGame(t, by, games)?.code, xFindGame(t, by, games)?.gid], ['hun_134875', 723615], t);
  // the bare Hunbasket number works too (owner 2026-12-01, women's Sopron – DVTK whun_135569 <-> 702519), and the two id ranges never collide
  for (const t of ['whun_135569', '135569', '702519', 'https://hunbasket.hu/merkozes/x2627/whun/whun_135569']) { const h = xFindGame(t, by, games); assert.deepEqual([h?.league, h?.code, h?.gid], ['women', 'whun_135569', 702519], t); }
  { const all = new Set(); for (const lg of ['men', 'women']) { for (const e of games.leagues[lg].games) all.add(String(e.gid)); } for (const lg of ['men', 'women']) for (const m of by[lg]) assert.ok(!all.has(m.url.split('_').pop()), 'a Hunbasket number is never also a statbuilt id'); }
  assert.equal(xFindGame('999999', by, games), null); assert.equal(xFindGame('hun_000001', by, games), null); assert.equal(xFindGame('', by, games), null);
});

test("the owner's names (2026-12-02): renames, one naming style for the family, no 'karika' / 'lövés' anywhere", () => {
  const label = k => xStat(k).label;
  assert.deepEqual(['second', 'offto', 'transpts', 'dlong', 'dnow', 'ppp', 'zrim', 'zpaint', 'zrimp', 'zpaintp'].map(label), ['PT 2. ESÉLYBŐL', 'PT ELADOTTBÓL', 'PT INDÍTÁSBÓL', 'MAX. KOSÁRCSEND', 'AKT. KOSÁRCSEND', 'PT/BIRTOKLÁS', 'GYŰRŰ', 'FESTÉKBŐL', 'GYŰRŰ PT/ZÓNA', 'FESTÉKBŐL PT/ZÓNA']);
  assert.equal(X_GROUPS.find(g => g[0] === 'shoot')[1], 'Dobás');
  assert.ok(X_STATS.filter(x => x.key.endsWith('ppp') && x.key !== 'ppp').every(x => /PPP$/.test(x.label)), 'efficiency rows of the family end in PPP (PPP stays elsewhere)');
  assert.ok(X_STATS.filter(x => /pts$/.test(x.key) && x.group === 'pts').every(x => /^PT /.test(x.label)), 'points rows of the family start with PT');
  assert.ok(X_STATS.filter(x => /^z.+p$/.test(x.key) && x.group === 'zone').every(x => /PT\/ZÓNA$/.test(x.label)), 'zone points per shot are PT/ZÓNA');
  const all = JSON.stringify([X_GROUPS, X_STATS.map(x => [x.label, x.title])]).toLowerCase();
  assert.ok(!/karika|lövés|lövész|pps/.test(all), 'the old words are gone from every name and hover text');
});
test('rows the owner switched off are never shown; the default package and a last row take over when nothing is left', () => {
  assert.deepEqual(xVisibleKeys(['fg', 'ppp'], ['ppp']), ['fg']); assert.deepEqual(xVisibleKeys(['ppp'], ['ppp']), X_DEFAULT.filter(k => k !== 'ppp'));
  assert.deepEqual(xVisibleKeys(undefined, []), X_DEFAULT); assert.deepEqual(xVisibleKeys(['fg'], undefined), ['fg']);
  assert.equal(xVisibleKeys(['fg'], X_STATS.map(x => x.key).filter(k => k !== 'pts')).join(), 'pts', 'everything off but one row: that row');
});

test('points with a count in brackets (owner 2026-12-02): second-chance points + own offensive rebounds, points off turnovers + the OPPONENT\'s turnovers', () => {
  const sc = row('second'), of = row('offto');
  assert.deepEqual([sc.h.text, sc.h.pct, sc.a.text, sc.a.pct], ['12', ' (9)', '7', ' (7)'], 'fixture: home 12 pts from 9 offensive rebounds, away 7 from 7');
  assert.deepEqual([of.h.text, of.h.pct, of.a.text, of.a.pct], ['9', ' (9)', '10', ' (7)'], 'home scored 9 off the 9 turnovers of the AWAY team; away scored 10 off the 7 of the HOME team');
  assert.equal(sc.better, 'h'); assert.equal(of.better, 'a', 'compared by the points, not by the count');
  const noCount = xRow(xStat('second'), { x: { chance: { h: { second: 5 }, a: { second: 4 } } } });
  assert.deepEqual([noCount.h.text, noCount.h.pct], ['5', null], 'no count in the feed: just the points, no empty brackets');
  assert.equal(xRow(xStat('offto'), {}).h.text, '–'); assert.equal(xHasData(xStat('second'), x), true); assert.equal(xHasData(xStat('second'), {}), false);
});
