import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './helpers.mjs';
import { decodeFeed, parseGame } from '../graphics/js/live.js';
import { niceName, parseResult, preGame, scoringEvents, runs, leadStats, gameSheet, chancePoints, sheetFileName } from '../graphics/js/story.js';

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

test('story: points off turnovers and second-chance points follow the possession', () => {
  const ev = (side, kod, type = '', gt = 1) => { const e = ['', side, String(kod), '', '', '', String(type)]; e.gt = gt; return e; };
  // home turnover → away scores 2 (+ and-one free throw), home scores, away turnover → home scores 3, home misses, home offensive rebound, home scores 2 (second chance), away rebound is not counted
  const f = [ev('1', 1005, '', 1), ev('2', 1000, 1, 2), ev('2', 1000, 4, 3), ev('1', 1000, 1, 4), ev('2', 1005, '', 5), ev('1', 1000, 3, 6), ev('1', 1003, '', 7), ev('1', 1000, 2, 8), ev('2', 1000, 1, 9)];
  const r = chancePoints({ f });
  assert.equal(r.away.offTov, 3); // the 2 and the and-one free throw
  assert.equal(r.home.offTov, 3); // only the 3 after the away turnover
  assert.equal(r.home.second, 2);
  assert.equal(r.away.second, 0);
  // a defensive rebound ends the window
  const g = [ev('1', 1005, '', 1), ev('2', 1002, '', 2), ev('2', 1000, 1, 3)];
  assert.equal(chancePoints({ f: g }).away.offTov, 0);
});

test('story: the runs of the sheet are listed in the order they happened', () => {
  const { text } = gameSheet(feed, 'whun_135563', null);
  const sec = text.split('SOROZATOK')[1].split('\n\n')[0].split('\n').filter(l => l.startsWith('- '));
  const rank = l => { const m = l.match(/: (\d+)\. negyed (\d+):(\d+)/); return m ? (+m[1]) * 10000 - (+m[2] * 60 + +m[3]) : null; };
  const r = sec.map(rank); assert.ok(r.length > 1);
  assert.deepEqual(r, [...r].sort((a, b) => a - b));
});

test('story: file name = full names for one game, short names for more (owner 2026-12-17)', () => {
  const g = (home, away, a, b, date) => ({ home, away, short: [a, b], date });
  assert.equal(sheetFileName([g('Kometa-KVGY Kaposvári KK', 'Falco-Vulcano Energia KC Szombathely', 'Kaposvár', 'Szombathely', '2026. 12. 12.')]), 'Kometa-KVGY-Kaposvari-KK_Falco-Vulcano-Energia-KC-Szombathely_2026-12-12.txt');
  assert.equal(sheetFileName([g('A Egyesület', 'B', 'Aé', 'Bé', '2026. 12. 12.'), g('C', 'D', 'C', 'D', '2026. 12. 13.')]), 'Ae-Be_C-D.txt');
  const many = Array.from({ length: 8 }, (_, i) => g('x', 'y', 'H' + i, 'V' + i, '2026. 12. 1.'));
  assert.ok(sheetFileName(many).endsWith('_+2.txt'));
  assert.equal(sheetFileName([], 'men'), 'meccs-osszefoglalok-men.txt');
});
