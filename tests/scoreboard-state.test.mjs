import test from 'node:test';
import assert from 'node:assert/strict';
import { fullState, secsLeft, clockText, periodLabel, viewOf, periodPatch, clockPatch } from '../graphics/js/scoreboard-state.js';

const game = { score: { home: 40, away: 38 }, clock: { period: 3, elapsed: 100, seconds: 1300 }, finished: false, foulsByPeriod: { home: [1, 2, 4], away: [0, 0, 5] }, timeoutsByPeriod: { home: [0, 1, 1], away: [0, 0, 0] }, teams: { home: { short: 'Pécs', name: 'PVSK' }, away: { short: 'Zalaegerszegi TE', name: 'ZTE' } } };

test('clock: counts down with the server time, stops at 0, shows whole seconds', () => {
  assert.equal(secsLeft({ secs: 600, running: true, at: 100 }, 130), 570);
  assert.equal(secsLeft({ secs: 600, running: false, at: 100 }, 900), 600);
  assert.equal(secsLeft({ secs: 5, running: true, at: 100 }, 200), 0);
  assert.equal(clockText(565), '9:25'); assert.equal(clockText(0), '0:00'); assert.equal(clockText(9.2), '0:10');
});
test('period names: 1ST … 4TH then OT1, OT2, OT3', () => {
  assert.deepEqual([1, 4, 5, 6, 7].map(periodLabel), ['1ST', '4TH', 'OT1', 'OT2', 'OT3']);
});
test('every item has its own source: score from the feed, fouls by hand, nothing invented without a feed', () => {
  const st = fullState({ src: { fouls: 'manual' }, fouls: { home: 3, away: 1 }, score: { home: 99, away: 99 } });
  const v = viewOf(st, game, 'men', 0);
  assert.equal(v.home.score, '40', 'auto score comes from the feed, not the manual value');
  assert.equal(v.home.fouls, 3); assert.equal(v.away.fouls, 1);
  assert.equal(v.periodText, '3RD');
  const none = viewOf(fullState(), null, 'men', 0);
  assert.equal(none.home.score, '–'); assert.equal(none.periodText, '–');
});
test('automatic fouls / timeouts follow the feed (current period, half allowance 3 in the second half)', () => {
  const v = viewOf(fullState(), game, 'men', 0);
  assert.equal(v.home.fouls, 4); assert.equal(v.away.fouls, 5);
  assert.equal(v.home.toLeft, 2); assert.equal(v.away.toLeft, 3); assert.equal(v.toAllow, 3);
});
test('manual timeouts: allowance of the half minus the used ones', () => {
  const st = fullState({ src: { timeouts: 'manual', period: 'manual' }, period: 2, timeouts: { home: 1, away: 2 } });
  const v = viewOf(st, null, 'men', 0);
  assert.equal(v.home.toLeft, 1); assert.equal(v.away.toLeft, 0); assert.equal(v.toAllow, 2);
});
test('a new manual period clears the fouls, resets the clock, and the timeouts only when the half changes', () => {
  const st = fullState({ period: 1, fouls: { home: 4, away: 2 }, timeouts: { home: 1, away: 0 } });
  const p2 = periodPatch(st, 2); assert.deepEqual(p2.fouls, { home: 0, away: 0 }); assert.equal(p2.timeouts, undefined); assert.equal(p2.clock.secs, 600);
  const p3 = periodPatch({ ...st, period: 2 }, 3); assert.deepEqual(p3.timeouts, { home: 0, away: 0 });
  const p5 = periodPatch({ ...st, period: 4 }, 5); assert.deepEqual(p5.timeouts, { home: 0, away: 0 }); assert.equal(p5.clock.secs, 300);
});
test('clock buttons: start keeps the time left, set stops, nudge keeps running, shot clock runs with the game clock', () => {
  const st = fullState({ clock: { secs: 600, running: true, at: 100 }, shot: { on: true, secs: 24, running: true, at: 100 } });
  const t = clockPatch(st, 110, 'toggle'); assert.deepEqual([t.clock.secs, t.clock.running, t.shot.secs, t.shot.running], [590, false, 14, false]);
  assert.equal(clockPatch(st, 110, 'set', 125).clock.running, false);
  assert.equal(clockPatch(st, 110, 'nudge', 1).clock.secs, 591);
  assert.deepEqual(clockPatch(fullState(), 0, 'shot', 14).shot, { on: true, secs: 14, running: false });
  assert.equal(viewOf(fullState({ shot: { on: false } }), null, 'men', 0).shotText, null);
});
test('team display: logo + short name by default, name only, logo only; the logo comes from the feed\'s club', () => {
  assert.equal(viewOf(fullState(), game, 'men', 0).mode, 'both');
  assert.equal(viewOf(fullState({ opts: { mode: 'logo' } }), game, 'men', 0).mode, 'logo');
  assert.equal(viewOf(fullState({ opts: { mode: 'nonsense' } }), game, 'men', 0).mode, 'both');
  assert.equal(viewOf(fullState(), null, 'men', 0).home.logo, null, 'no feed: no logo is invented');
});
