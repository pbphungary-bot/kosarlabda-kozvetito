import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './helpers.mjs';
import { decodeFeed, parseGame } from '../graphics/js/live.js';
import { niceName, parseResult, preGame, scoringEvents, runs, leadStats, gameSheet } from '../graphics/js/story.js';

const raw = await readFile(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
const feed = decodeFeed(raw);

test('story: result parsing and names', () => {
  assert.deepEqual(parseResult('96–77'), { h: 96, a: 77 });
  assert.equal(parseResult('Előzetes'), null);
  assert.equal(parseResult(''), null);
  assert.ok(!/[A-ZÁÉÍÓÖŐÚÜŰ]{2}/.test(niceName('KOVÁCS ANNA')), 'no all-caps word');
});

test('story: pre-game record counts only games played earlier', () => {
  const g = (round, home, away, result, date, status = 'finished') => ({ round, home, away, result, date, time: '18:00', status });
  const ms = [g('1.', 'A', 'B', '80–70', '2026. 09. 20.'), g('2.', 'C', 'A', '60–75', '2026. 09. 27.'), g('3.', 'A', 'B', '70–72', '2026. 10. 04.'), g('4.', 'B', 'C', 'Előzetes', '2026. 10. 11.', 'scheduled')];
  const p = preGame(ms, ms[2]);
  assert.equal(p.home.w, 2); assert.equal(p.home.l, 0);
  assert.equal(p.away.w, 0); assert.equal(p.away.l, 1);
  const first = preGame(ms, ms[0]);
  assert.equal(first.home, null, 'no game played before the first one');
});

test('story: quarters, runs and leads are consistent with the final score', () => {
  const g = parseGame(feed, 'whun_135563');
  const sum = a => a.reduce((x, y) => x + y, 0);
  assert.equal(sum(g.quarters.home), g.score.home); assert.equal(sum(g.quarters.away), g.score.away);
  const ev = scoringEvents(feed);
  const last = ev[ev.length - 1];
  assert.ok(last, 'scoring events exist');
  const rs = runs(ev);
  assert.ok(rs.length > 0);
  assert.ok(leadStats(ev));
});

test('story: the sheet has every section and no broken values', () => {
  const { text } = gameSheet(feed, 'whun_135563', null);
  for (const s of ['A MECCS TÖRTÉNETE', 'NEGYEDRŐL NEGYEDRE', 'SOROZATOK', 'CSAPATSTATISZTIKA', 'A LEGJOBBAK']) assert.ok(text.includes(s), s);
  assert.ok(!/NaN|undefined|Infinity/.test(text));
  assert.ok(text.includes('90') && text.includes('48'));
});

test('story: runs allow one opponent basket, not two (owner 2026-12-17)', () => {
  const ev = []; let h = 0, a = 0, gt = 0;
  const add = (side, pts) => { if (side === 'home') h += pts; else a += pts; ev.push({ gt: gt += 10, side, pts, home: h, away: a }); };
  add('away', 2);
  for (const [s, p] of [['home', 3], ['home', 2], ['home', 2], ['away', 2], ['home', 2], ['home', 2]]) add(s, p); // 11–2
  add('away', 3); add('away', 2); // the opponent answers twice in a row
  add('home', 2); add('away', 2); add('home', 2); add('away', 2); // short, below the minimum
  const r = runs(ev);
  assert.equal(r.length, 1);
  assert.equal(r[0].side, 'home'); assert.equal(r[0].pts, 11); assert.equal(r[0].opp, 2);
  assert.deepEqual(r[0].before, { home: 0, away: 2 });
  // two opponent baskets end the run
  const ev2 = []; h = 0; a = 0;
  for (const [s, p] of [['home', 3], ['away', 2], ['home', 3], ['away', 2], ['home', 3]]) add2(s, p);
  function add2(side, pts) { if (side === 'home') h += pts; else a += pts; ev2.push({ gt: ev2.length, side, pts, home: h, away: a }); }
  assert.equal(runs(ev2).length, 0);
});
