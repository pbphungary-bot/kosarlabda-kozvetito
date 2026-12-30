// Youth All Star five + MVP (owner 2026-12-29/30): weights, the medal-team condition, the MVP of the final alone, real-time (running games count), no invented data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundKind, roundWeight, tally, bracket, allStar, mvp, summary, recordFromGame, fixHu, leader } from '../graphics/js/youth-allstar.js';

const T = (id, name) => ({ id, name });
const A = T('1', 'Alfa'), B = T('2', 'Beta'), C = T('3', 'Gamma'), D = T('4', 'Delta');
const pl = (c, n, s, v, p = 0) => ({ c, n, no: '1', s, v, p });
const game = (round, home, away, score, players, finished = true) => ({ game: `g_${round}_${home.id}${away.id}`, round, date: '2026-05-22', finished, home, away, score, players });

test('round kinds and weights: 1.0 ordinary, 1.25 semi-final and 3rd place game, 1.5 final', () => {
  assert.equal(roundKind('Döntő'), 'final'); assert.equal(roundKind('Negyeddöntő'), 'quarter'); assert.equal(roundKind('Elődöntő'), 'semi'); assert.equal(roundKind('A 3. helyért'), 'third');
  assert.equal(roundKind('Az 5. helyért'), 'normal'); assert.equal(roundKind('A 7. helyért'), 'normal'); assert.equal(roundKind(null), 'normal');
  assert.deepEqual(['Negyeddöntő', 'Az 5–8. helyért', 'Elődöntő', 'A 3. helyért', 'Döntő'].map(roundWeight), [1, 1, 1.25, 1.25, 1.5]);
});

test('points = VAL x weight summed over the games; a player of a running game counts with the VAL so far', () => {
  const games = [game('Negyeddöntő', A, B, [60, 50], [pl('a', 'Anna', 'h', 10)]), game('Elődöntő', A, C, [70, 60], [pl('a', 'Anna', 'h', 20)]),
    game('Döntő', A, D, [10, 8], [pl('a', 'Anna', 'h', 6)], false)];
  const [anna] = tally(games);
  assert.equal(anna.points, 10 * 1 + 20 * 1.25 + 6 * 1.5); assert.equal(anna.val, 36); assert.equal(anna.games, 3); assert.equal(anna.live, true);
  assert.equal(tally([game('Döntő', A, B, [0, 0], [], false)]).length, 0, 'a game nobody has played in counts for nothing');
});

test('medal teams from the bracket: semi winners are locked, the final and 3rd game decide gold / silver / bronze (a running game: the leader, not locked)', () => {
  const semis = [game('Elődöntő', A, B, [70, 60], [pl('a', 'x', 'h', 1)]), game('Elődöntő', C, D, [50, 55], [pl('c', 'y', 'h', 1)])];
  let br = bracket(semis);
  assert.deepEqual([...br.locked].sort(), ['1', '4']); assert.equal(br.projected.gold, null);
  const fin = game('Döntő', A, D, [20, 25], [pl('a', 'x', 'h', 1)], false);
  br = bracket([...semis, fin]);
  assert.equal(br.projected.gold, '4'); assert.equal(br.projected.silver, '1'); assert.equal(br.finalDone, false);
  const third = game('A 3. helyért', B, C, [40, 30], [pl('b', 'z', 'h', 1)]);
  br = bracket([...semis, { ...fin, finished: true }, third]);
  assert.deepEqual([br.projected.gold, br.projected.silver, br.projected.bronze], ['4', '1', '2']); assert.deepEqual([...br.locked].sort(), ['1', '2', '4']);
  assert.equal(leader(game('x', A, B, [5, 5], [pl('a', 'x', 'h', 1)], false)), null, 'a tie has no leader');
  const q = bracket([game('Negyeddöntő', A, B, [60, 50], [pl('a', 'x', 'h', 1)])]);
  assert.deepEqual([...q.contenders], ['1']); assert.equal(q.required.size, 0, 'a quarter-final winner is only a contender: no place is forced yet');
});

test('All Star: the 5 best by points, free of any condition while no medal team is known', () => {
  const players = tally([game('Elődöntő', A, B, [1, 0], [1, 2, 3, 4, 5, 6].map(i => pl('p' + i, 'P' + i, i % 2 ? 'h' : 'a', i * 10)))]);
  const five = allStar(players, new Set());
  assert.deepEqual(five.map(r => r.player.code), ['p6', 'p5', 'p4', 'p3', 'p2']); assert.ok(five.every(r => !r.forced && !r.medal));
});

test('All Star: a medal team without a player gets its best one in, replacing the LOWEST of the five; the fixed places are marked', () => {
  const g = game('Döntő', A, B, [1, 0], [pl('a1', 'A1', 'h', 40), pl('a2', 'A2', 'h', 39), pl('a3', 'A3', 'h', 38), pl('a4', 'A4', 'h', 37), pl('a5', 'A5', 'h', 36), pl('b1', 'B1', 'a', 10), pl('b2', 'B2', 'a', 9)]);
  const five = allStar(tally([g]), new Set(['1', '2']));
  assert.deepEqual(five.map(r => r.player.code), ['a1', 'a2', 'a3', 'a4', 'b1']); // a5 (lowest) out, B's best in
  assert.equal(five.find(r => r.player.code === 'b1').forced, true); assert.equal(five.find(r => r.player.code === 'b1').medal, true);
  assert.equal(five.filter(r => r.medal).length, 2, 'A and B each have their fixed place'); assert.equal(five.filter(r => !r.medal).length, 3);
});

test('All Star: two missing medal teams replace the two lowest; a sole representative of a medal team is never removed', () => {
  const g = game('Döntő', A, B, [1, 0], [pl('a1', 'A1', 'h', 50), pl('a2', 'A2', 'h', 49), pl('a3', 'A3', 'h', 48), pl('a4', 'A4', 'h', 47), pl('b1', 'B1', 'a', 46), pl('c1', 'C1', 'a', 5)]);
  const g2 = game('A 3. helyért', C, D, [1, 0], [pl('c1', 'C1', 'h', 5), pl('d1', 'D1', 'a', 4)]);
  const five = allStar(tally([g, g2]), new Set(['2', '3', '4']));
  const ids = five.map(r => r.player.code).sort();
  assert.ok(ids.includes('b1') && ids.includes('c1') && ids.includes('d1'), `every medal team is in: ${ids}`);
  assert.equal(five.length, 5);
});

test('MVP = the best VAL of the final game alone, either team; none before the final starts; a running final is provisional', () => {
  const qf = game('Negyeddöntő', A, B, [1, 0], [pl('z', 'Zed', 'h', 99)]);
  assert.equal(mvp([qf]), null);
  const fin = game('Döntő', A, B, [70, 60], [pl('a1', 'A1', 'h', 30, 20), pl('b1', 'B1', 'a', 31, 25), pl('b2', 'B2', 'a', 12)]);
  let m = mvp([qf, fin]);
  assert.equal(m.player.name, 'B1'); assert.equal(m.player.teamName, 'Beta'); assert.equal(m.val, 31); assert.equal(m.final, true, 'the losing team can have the MVP');
  m = mvp([{ ...fin, finished: false }]); assert.equal(m.final, false);
  const tie = game('Döntő', A, B, [1, 0], [pl('a1', 'A1', 'h', 20, 9), pl('b1', 'B1', 'a', 20, 14)]);
  assert.equal(mvp([tie]).player.name, 'B1', 'tie: more points');
});

test('summary and a record from a parsed feed (played players only, ő/ű letters put right)', () => {
  assert.equal(fixHu('Enikõ Szûcs'), 'Enikő Szűcs');
  const pg = { id: 'whunu16_1', date: '2026-05-24', finished: true, score: { home: 65, away: 34 }, teams: { home: { hunbasketId: null, name: 'GY?R' }, away: { hunbasketId: '66', name: 'Darazsak' } },
    players: [{ code: '7', side: 'home', name: 'Hõs Anna', number: '4', seconds: 600, stat: { pts: 9 }, eff: 12, inRoster: true }, { code: '8', side: 'away', name: 'Bench', number: '5', seconds: 0, stat: { pts: 0 }, eff: 0, inRoster: true }] };
  const rec = recordFromGame(pg, 'Döntő', { home: '2198' }, { 2198: 'UNI Győr NKA TSE/A' });
  assert.equal(rec.home.id, '2198'); assert.equal(rec.home.name, 'UNI Győr NKA TSE/A'); assert.equal(rec.away.id, '66'); assert.equal(rec.players.length, 1);
  assert.deepEqual(rec.players[0], { c: '7', n: 'Hős Anna', no: '4', s: 'h', v: 12, p: 9, m: 600 });
  const s = summary([rec]); assert.equal(s.five.length, 1); assert.equal(s.mvp.player.name, 'Hős Anna'); assert.equal(s.live, false);
});

test('studio binders: a season with a game whose box score is missing is NOT shown as final; status line and tags are honest', async () => {
  const { bindAllStar, bindMvp, allStarSeasons } = await import('../graphics/js/binders.js');
  const fin = game('Döntő', A, B, [70, 60], [pl('a1', 'Anna', 'h', 30, 20), pl('b1', 'Bea', 'a', 12, 8)]);
  const third = game('A 3. helyért', C, D, [50, 40], [pl('c1', 'Cili', 'h', 22), pl('d1', 'Dóra', 'a', 9)]);
  const doc = { seasons: { x2526: { label: '2025/26', games: [fin, third], missing: ['g_lost'] }, x2425: { label: '2024/25', games: [fin, third] } } };
  const store = { youthAllstar: doc, youthComp: { label: 'U16 leány' } };
  assert.deepEqual(allStarSeasons(doc).map(x => x.label), ['2025/26', '2024/25'], 'newest first');
  let v = bindAllStar(store, 'women', 'x2526').values;
  assert.match(v.foot.text, /ÁLLÁS EDDIG – 2\/3 MECCS/); assert.equal(v.sub.text, 'U16 leány · 2025/26'); assert.equal(v.title.text, 'All Star ötös');
  v = bindAllStar(store, 'women', 'x2425').values;
  assert.match(v.foot.text, /^VÉGLEGES ÁLLÁS/); assert.equal(v['r0.name'].text, 'Anna'); assert.equal(v['r0.tag'].text, 'ÉRMES CSAPAT'); assert.equal(v['r0.logo'].src, 'hist/1');
  assert.equal(v['r0.pts'].text, '45,0'); // 30 x 1.5
  const m = bindMvp(store, 'women', 'x2425').values;
  assert.equal(m.name.text, 'Anna'); assert.equal(m.val.text, '30'); assert.equal(m.label.text, 'A DÖNTŐ MVP-JE'); assert.equal(m.line.text, '20 PONT · A DÖNTŐ: 70–60');
  assert.equal(bindMvp({ youthAllstar: { seasons: { k: { games: [third] } } } }, 'women', 'k').values.name.text, '', 'no final: no MVP');
});
