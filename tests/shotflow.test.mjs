import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeasons, ZONES, zonePoly, timeline, cameraFor, HOOP } from '../graphics/js/shotflow-anim.js';

const zones = ZONES.map((z, i) => ({ zone: z.n, made: i === 0 ? 5 : 1, att: i === 0 ? 8 : 3 }));
test('shot counts are the real zone counts, rim zone plays first, 3-pointers last', () => {
  const [s] = buildSeasons([{ label: '2022/2023', zones, team: 'X' }], 'p');
  assert.equal(s.att, 8 + 13 * 3); assert.equal(s.made, 5 + 13);
  assert.equal(s.shots[0].zi, 0);
  assert.ok(ZONES[s.shots.at(-1).zi].n.startsWith('3 pontos'));
});
test('the spread is stable (same input, same dots)', () => {
  const a = buildSeasons([{ label: 'a', zones }], 'p'), b = buildSeasons([{ label: 'a', zones }], 'p');
  assert.deepEqual(a, b);
});
test('every zone has an outline and the timeline adds up', () => {
  for (const z of ZONES) assert.ok(zonePoly(z).length >= 4);
  const ss = buildSeasons([{ label: 'a', zones }, { label: 'b', zones }]);
  assert.equal(timeline({ seasonSec: 5, introSec: 1, holdSec: 1, endHold: 0 }, ss).total, 14);
});
test('seasons follow each other almost at once, only the last picture stays', async () => {
  const ss = buildSeasons([{ label: 'a', zones }, { label: 'b', zones }]), tl = timeline({ seasonSec: 7 }, ss);
  assert.ok(tl.rows[1].start - tl.rows[0].start < 7.6, 'gap between two seasons stays well under a second');
  assert.ok(tl.rows[1].end - tl.rows[1].start > tl.rows[0].end - tl.rows[0].start, 'the last season holds longer');
});
test('the pause between seasons is adjustable down to a hard cut', () => {
  const ss = buildSeasons([{ label: 'a', zones }, { label: 'b', zones }]);
  const a = timeline({ seasonSec: 7, gapSec: 0 }, ss), b = timeline({ seasonSec: 7, gapSec: 1 }, ss);
  assert.equal(a.rows[1].start, 7); assert.equal(b.rows[1].start, 8);
});
test('rim, mid-range, threes stay in phases, but the order inside a phase is shuffled and differs per season', () => {
  const [a, b] = buildSeasons([{ label: 'a', zones }, { label: 'b', zones }], 'p');
  const g = x => x.zi === 0 ? 0 : ZONES[x.zi].n.includes('3 pontos') ? 2 : 1;
  for (const s of [a, b]) { const gs = s.shots.map(g); assert.deepEqual(gs, [...gs].sort()); }
  const mid = s => s.shots.filter(x => g(x) === 1).map(x => x.zi).join();
  assert.notEqual(mid(a), mid(b));
  assert.notEqual(mid(a), [...a.shots.filter(x => g(x) === 1)].map(x => x.zi).sort((x, y) => x - y).join());
});
test('an estimated season keeps its flag (the graphic marks it with a *)', () => {
  const [a, b] = buildSeasons([{ label: '2012/2013', zones, est: true }, { label: '2022/2023', zones }], 'p');
  assert.equal(a.est, true); assert.equal(b.est, false);
});

test('the drone camera glides: smooth at every strength, no shaking (it depends on the time only)', () => {
  const ss = buildSeasons([{ label: 'a', zones }, { label: 'b', zones }, { label: 'c', zones }], 'p');
  for (const amt of [0.1, 1, 2]) {
    let prev = null, prev2 = null, maxV = 0, maxA = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      const P = cameraFor(1920, 1080, { droneAmt: amt, seasonSec: 7 }, t, ss), p = P(0, HOOP.y, 3), q = P(5, 8, 0), v = [p.x, p.y, q.x, q.y];
      if (prev) { maxV = Math.max(maxV, ...v.map((x, i) => Math.abs(x - prev[i]))); if (prev2) maxA = Math.max(maxA, ...v.map((x, i) => Math.abs(x - 2 * prev[i] + prev2[i]))); }
      prev2 = prev; prev = v;
    }
    assert.ok(maxV < 4, `speed ${maxV} px per frame at strength ${amt}`);
    assert.ok(maxA < 0.25, `jerk ${maxA} px per frame² at strength ${amt}`);
  }
  assert.ok(cameraFor(1920, 1080, { droneAmt: 1 }, 5, ss)(0, 5, 0).x !== cameraFor(1920, 1080, { droneAmt: 1 }, 5.5, ss)(0, 5, 0).x, 'it does move');
});
