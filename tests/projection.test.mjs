// "HA ÍGY FOLYTATJUK": the projected end score (graphics/js/projection.js). The expected numbers were computed with the Python backtest model (tools/backtest_projection.py): both must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { teamPriors, expectedPoints, elapsedMinutes, projectLive, projectionCtx, resultsFromMatches } from '../graphics/js/projection.js';
import { PROJECTION } from '../graphics/js/projection-params.js';
import { xStat, xRow, xHasData, X_STATS, X_GROUPS } from '../graphics/js/statbuilt.js';
import { readJson } from './helpers.mjs';

const results = [['A', 'B', 80, 70], ['C', 'D', 90, 85], ['A', 'C', 75, 78], ['B', 'D', 70, 72], ['D', 'A', 88, 80], ['C', 'B', 84, 66]].map(([home, away, hp, ap]) => ({ home, away, hp, ap }));
const x = await readJson('tests/fixtures/statbuilt/game.json'); // live, Q3 4:07, 61-55, possessions 51 / 50 (invented numbers)

test('pre-game expectation: own attack + opponent defence - league average, home edge on top; an unknown team counts as average', () => {
  const pr = teamPriors(results), e = expectedPoints(pr, 'A', 'C');
  assert.ok(Math.abs(pr.lgavg - 78.1667) < 1e-3 && pr.homeEdge === 3); assert.ok(Math.abs(e.h - 80.2778) < 1e-3 && Math.abs(e.a - 77.2778) < 1e-3);
  const u = expectedPoints(pr, 'Nobody', 'Nobody2'); assert.ok(Math.abs(u.h - (pr.lgavg + 3)) < 1e-9 && Math.abs(u.a - (pr.lgavg - 3)) < 1e-9);
  assert.equal(expectedPoints(null, 'A', 'B'), null); assert.equal(teamPriors([]), null);
});
test('the live projection agrees with the Python backtest model (91 - 84 at 25.9 minutes)', () => {
  assert.ok(Math.abs(elapsedMinutes(x) - 25.8833) < 1e-3);
  assert.deepEqual(projectLive(x, expectedPoints(teamPriors(results), 'A', 'C'), 'men'), { h: 91, a: 84 });
});
test('it is shown only while it means something: live, minute 5 to 38 of regulation time', () => {
  const E = expectedPoints(teamPriors(results), 'A', 'C'), at = (period, clock, live = true) => ({ ...x, state: { ...x.state, period, clock, live } });
  assert.equal(projectLive(at('Q1', '9:30'), E, 'men'), null, 'before the 5th minute');
  assert.ok(projectLive(at('Q1', '5:00'), E, 'men'), 'from the 5th minute'); assert.ok(projectLive(at('Q4', '2:00'), E, 'men'), 'until the 38th');
  assert.equal(projectLive(at('Q4', '1:59'), E, 'men'), null, 'not in the last 2 minutes'); assert.equal(projectLive(at('OT1', '3:00'), E, 'men'), null, 'not in overtime');
  assert.equal(projectLive(at('Q3', '4:07', false), E, 'men'), null, 'not when the game is not live (finished / not started)'); assert.equal(projectLive(x, null, 'men'), null);
  assert.equal(projectLive({ ...x, state: { ...x.state, h: undefined } }, E, 'men'), null, 'broken data: nothing, never a wrong number');
});
test('sanity: it moves with the game, leans on the pre-game value early, and is never below the points already scored', () => {
  const E = expectedPoints(teamPriors(results), 'A', 'C'), mk = (h, a) => ({ ...x, state: { ...x.state, h, a } });
  const lo = projectLive(mk(50, 55), E, 'men'), hi = projectLive(mk(70, 55), E, 'men'); assert.ok(hi.h > lo.h + 15 && hi.a === lo.a);
  const early = { ...x, state: { ...x.state, period: 'Q1', clock: '4:00', h: 20, a: 4 }, ppp: { h: { poss: 12 }, a: { poss: 12 } } }, p = projectLive(early, E, 'men');
  assert.ok(p.h < 20 * 40 / 6 * 0.8, 'a hot start is not simply extrapolated (plain pace would say 133)'); assert.ok(p.h >= 20 && p.a >= 4);
  assert.ok(PROJECTION.kp < PROJECTION.ke && PROJECTION.pace0.men > 60 && PROJECTION.pace0.women > 60 && PROJECTION.games >= 30);
});
test('the stat row: label, category, values only while it is valid; nothing is invented otherwise', () => {
  const s = xStat('proj'); assert.equal(s.label, 'HA ÍGY FOLYTATJUK'); assert.ok(X_GROUPS.some(([g, l]) => g === 'proj' && l === 'HA ÍGY FOLYTATJUK'));
  const ctx = projectionCtx(x, resultsFromMatches([{ home: 'A', away: 'B', status: 'finished', result: '80–70' }]), { 62097: 'A', 62119: 'B' }, 'men');
  assert.equal(xRow(s, x, ctx).h.missing, undefined); assert.ok(Number.isFinite(Number(xRow(s, x, ctx).h.text)) && xHasData(s, x, ctx));
  assert.equal(xRow(s, x, {}).h.text, '–'); assert.equal(xHasData(s, x, {}), false, 'no projection: the row counts as empty (the builder hides it)');
  assert.deepEqual(projectionCtx({ ...x, state: { ...x.state, live: false, final: true } }, results, {}, 'men'), {});
  assert.equal(X_STATS.filter(t => t.group === 'proj').length, 1);
});
