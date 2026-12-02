// Test replay of a finished game at minute N (graphics/js/replay.js), on an invented play-by-play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayAt, replayTimeline } from '../graphics/js/replay.js';
import { parseOverlay } from '../graphics/js/overlay-params.js';
import { projectionCtx, resultsFromMatches } from '../graphics/js/projection.js';
import { readJson } from './helpers.mjs';

// oldest first, then reversed like the real feed (newest first)
const ev = (per, clock, side, kind, pts = 0) => ({ per, clock, side, kind, pts });
const oldest = [ev('Q1', '9:00', 'h', 'p2m', 2), ev('Q1', '8:00', 'a', 'tpm', 3), ev('Q1', '0:00', '', ''), ev('Q2', '5:00', 'h', 'ftm', 1), ev('Q2', '4:00', 'a', 'tov'), ev('Q3', '5:00', 'a', 'p2x'), ev('Q3', '4:30', 'h', 'oreb'),
  ev('Q3', '4:00', 'h', 'tpm', 3), ev('Q4', '1:00', 'a', 'p2m', 2)];
const fin = { info: { game: { periods: 4, period_minutes: 10 }, teams: { h: { id: 62097, name: 'A', score: 6 }, a: { id: 62119, name: 'B', score: 5 } } }, state: { h: 6, a: 5, period: 'Q4', clock: '0:00', live: false, final: true },
  box: { team: { h: { pts: 6, dreb: 7 }, a: { pts: 5 } } }, ppp: { h: { ppp: 1, poss: 5 }, a: { ppp: 1, poss: 5 } }, feed: [...oldest].reverse() };

test('the timeline counts points and the possession ingredients event by event', () => {
  const tl = replayTimeline(fin), last = tl[tl.length - 1].c;
  const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
  assert.deepEqual(pick(last.h, ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'tov']), { pts: 6, fgm: 2, fga: 2, tpm: 1, tpa: 1, ftm: 1, fta: 1, oreb: 1, tov: 0 });
  assert.deepEqual(pick(last.a, ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'tov']), { pts: 5, fgm: 2, fga: 3, tpm: 1, tpa: 1, ftm: 0, fta: 0, oreb: 0, tov: 1 });
  assert.equal(replayTimeline({ ...fin, feed: [ev('OT1', '3:00', 'h', 'p2m', 2), ...fin.feed] }), null, 'overtime: no replay'); assert.equal(replayTimeline({ ...fin, feed: [] }), null);
});
test('replay at a minute: score, quarter, clock, possessions and box counts of that moment; the rest stays', () => {
  const at0 = replayAt(fin, 0); assert.deepEqual([at0.state.h, at0.state.a, at0.state.period, at0.state.clock, at0.state.live, at0.state.final], [0, 0, 'Q1', '10:00', true, false]);
  const at10 = replayAt(fin, 10); assert.deepEqual([at10.state.h, at10.state.a], [2, 3], 'after the first quarter'); assert.equal(at10.state.period, 'Q1'); assert.equal(at10.state.clock, '0:00', 'a quarter boundary is the end of that quarter');
  const at25 = replayAt(fin, 25); assert.deepEqual([at25.state.h, at25.state.a, at25.state.period, at25.state.clock], [3, 3, 'Q3', '5:00'], 'an event exactly at the minute counts');
  assert.deepEqual([at25.box.team.h.fta, at25.box.team.a.to, at25.box.team.a.fga], [1, 1, 2]); assert.equal(at25.box.team.h.dreb, 0, 'the whole basic box is rebuilt from the events, so FG made / attempted agree');
  assert.ok(at25.box.team.a.fgm <= at25.box.team.a.fga && at25.box.team.h.fgm <= at25.box.team.h.fga, 'never more made than attempted');
  assert.equal(at25.ppp.h.poss, Math.round(1 + 0.44), 'possessions = fga + 0.44 fta - oreb + tov'); assert.equal(at25.info.teams.h.score, 3);
  assert.equal(replayAt(fin, 40).state.h, 6, 'minute 40 = the final score'); assert.equal(fin.state.final, true, 'the original is untouched'); assert.equal(fin.state.h, 6);
});
test('only a finished regulation game, only minutes 0 to 40', () => {
  assert.equal(replayAt({ ...fin, state: { ...fin.state, final: false, live: true } }, 20), null, 'a live game is never replayed');
  for (const m of [-1, 41, NaN, 'x']) assert.equal(replayAt(fin, m), null, String(m)); assert.equal(replayAt({ ...fin, feed: undefined }, 20), null);
});
test('the replay feeds HA ÍGY FOLYTATJUK (live between minute 5 and 38) and the link parameter is read', async () => {
  const res = resultsFromMatches((await readJson('tests/fixtures/data/men.json')).matches);
  assert.deepEqual(projectionCtx(replayAt(fin, 3), res, {}, 'men'), {}, 'too early'); assert.ok(projectionCtx(replayAt(fin, 25), res, {}, 'men').proj, 'a replayed minute 25 is projected');
  assert.deepEqual(projectionCtx(replayAt(fin, 39), res, {}, 'men'), {}, 'the last 2 minutes'); assert.deepEqual(projectionCtx(fin, res, {}, 'men'), {}, 'the finished game itself: nothing');
  assert.equal(parseOverlay('?game=hun_134875&g=livex&at=25').at, 25); assert.equal(parseOverlay('?game=hun_134875&g=livex&at=0').at, 0);
  assert.equal(parseOverlay('?game=hun_134875&g=livex').at, null); assert.equal(parseOverlay('?game=hun_134875&at=').at, null); assert.equal(parseOverlay('?game=hun_134875&at=abc').at, null);
});
