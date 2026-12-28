// "Fixed or open" view of the youth A finals (graphics/js/youth-final.js). Frozen real data of the COMPLETE 2025/26 season
// (tests/fixtures/youth/x2526/youth_<code>.json, collected by scripts/update_youth.py --season x2526) is the referee: the site's own
// Döntő page lists the real field, and the rules-based computation must never contradict it, however much of the season is hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { analyseGroup, finalists, YOUTH_RULES } from '../graphics/js/youth-final.js';
import { ROOT } from './helpers.mjs';

const CODES = ['whunu16', 'hunu16', 'whunu18', 'hunu18', 'whunu14', 'hunu14'];
const load = code => {
  const f = `${ROOT}/tests/fixtures/youth/x2526/youth_${code}.json`;
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};
const actualField = doc => doc.phases.find(p => p.final).teams;
const without = (doc, test) => ({ ...doc, phases: doc.phases.filter(p => !test(p.name)) });
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const reach = v => new Set([...v.fixedTeams, ...v.spots.flatMap(s => s.candidates)]);

test('config rules exist for all 7 competitions', () => {
  for (const c of JSON.parse(readFileSync(`${ROOT}/data/youth_competitions.json`, 'utf8')).competitions) assert.ok(YOUTH_RULES[c.code], c.code);
});

test('a finished group: the owner tiebreak decides, places are exact', () => {
  // A beats B, B beats C, C beats A (each 1-1 in wins, double round robin would give 2-2): level on wins, mini table of the tied teams
  const g = (h, a, hs, as, n) => ({ home: h, away: a, homeScore: hs, awayScore: as, game: 'g' + n, date: '2026-01-0' + n });
  const games = [g('A', 'B', 80, 70, 1), g('B', 'C', 80, 70, 2), g('C', 'A', 90, 60, 3)];
  const an = analyseGroup(['A', 'B', 'C'], games, 1);
  assert.equal(an.complete, true);
  assert.deepEqual(['A', 'B', 'C'].map(id => an.teams[id].place).sort(), [1, 2, 3]);
  assert.ok(an.crit); // says what decided it
});

test('a running group: conservative bounds, nothing fixed that can still change', () => {
  const g = (h, a, hs, as, n) => ({ home: h, away: a, homeScore: hs, awayScore: as, game: 'g' + n });
  // 3 teams, single round robin, only A-B played (A won): A can still be 1st..2nd, B 2nd..3rd? C has not played: 1st..3rd
  const an = analyseGroup(['A', 'B', 'C'], [g('A', 'B', 80, 70, 1)], 1);
  assert.equal(an.complete, false);
  assert.deepEqual([an.teams.A.best, an.teams.A.worst], [1, 3]); // A 1-0 and one game left: can lose it and be level with others
  assert.equal(an.teams.A.place, null);
  // nothing played: everything open
  const none = analyseGroup(['A', 'B', 'C'], [], 1);
  assert.ok(Object.values(none.teams).every(t => t.best === 1 && t.worst === 3 && t.place === null));
  // clear leader: A 3-0 of 3 played in a 4-team single round robin cannot fall below 1st when the others have lost to it... A has won all, others 1 game left
  const lead = analyseGroup(['A', 'B', 'C', 'D'], [g('A', 'B', 80, 70, 1), g('A', 'C', 80, 70, 2), g('A', 'D', 80, 70, 3)], 1);
  assert.equal(lead.teams.A.remaining, 0);
  assert.equal(lead.teams.A.best, 1);
});

for (const code of CODES) {
  test(`2025/26 ${code}: the Döntő page = the answer`, { skip: !load(code) }, () => {
    const doc = load(code), v = finalists(doc);
    assert.equal(v.source, 'final page');
    assert.equal(v.fixedCount, 8);
    assert.deepEqual([...v.fixedTeams].sort(), [...actualField(doc)].sort());
  });

  test(`2025/26 ${code}: without the final page the rules never contradict the real field`, { skip: !load(code) }, () => {
    const doc = load(code), real = new Set(actualField(doc));
    for (const hide of [n => n === 'Döntő', n => n === 'Döntő' || /^Rájátszás/.test(n)]) {
      const v = finalists(without(doc, hide));
      assert.equal(v.source, 'rules');
      for (const id of v.fixedTeams) assert.ok(real.has(id), `${code}: ${id} reported fixed but did not reach the final`);
      const can = reach(v);
      for (const id of real) assert.ok(can.has(id), `${code}: real finalist ${id} is neither fixed nor a candidate`);
      assert.ok(v.fixedCount + v.openCount === 8 || v.spots.length === 0, 'eight spots');
    }
  });

  test(`2025/26 ${code}: hiding part of the season (random games removed) keeps the invariants`, { skip: !load(code) }, () => {
    const doc = load(code), real = new Set(actualField(doc));
    let sawOpen = false;
    for (let seed = 1; seed <= 25; seed++) {
      const r = rng(seed), p = 0.15 + 0.5 * r();
      const thin = without(doc, n => n === 'Döntő' || (seed % 2 && /^Rájátszás/.test(n)));
      thin.phases = thin.phases.map(ph => ({ ...ph, games: ph.games.filter(() => r() > p) }));
      const v = finalists(thin);
      sawOpen ||= v.openCount > 0;
      for (const id of v.fixedTeams) assert.ok(real.has(id), `${code} seed ${seed}: ${id} fixed but not a finalist`);
      const can = reach(v);
      for (const id of real) assert.ok(can.has(id), `${code} seed ${seed}: finalist ${id} unreachable`);
    }
    assert.ok(sawOpen, 'the thinned data must leave something open');
  });
}

test('2025/26 whunu16 with only the Alapszakasz and Keresztjáték: Piros spots from the rules, a /B team is not certain', { skip: !load('whunu16') }, () => {
  const doc = load('whunu16'), v = finalists(without(doc, n => n === 'Döntő' || /^Rájátszás/.test(n)));
  const piros = v.spots.filter(s => s.group === 'Piros');
  assert.equal(piros.length, 6);
  assert.equal(piros.filter(s => s.status === 'fixed').length, 5); // B group's 3rd, Csata DSE/B, can be diverted to Fehér (rule 4.16)
  const diverted = piros.find(s => s.status === 'open');
  assert.match(diverted.how, /shares a player/);
  assert.ok(diverted.candidates.length >= 2);
  assert.equal(v.spots.filter(s => s.group === 'Fehér').length, 2);
  assert.ok(v.assumptions.some(a => /total points/.test(a)));
});

test('rule 4.16: a /B team that shares a player with the A team is out; one that does not is treated like any team', { skip: !load('whunu16') }, () => {
  const base = without(load('whunu16'), n => n === 'Döntő' || /^Rájátszás/.test(n)), real = new Set(actualField(base.phases ? load('whunu16') : base));
  const id = Object.keys(base.teams).find(k => base.teams[k].name === 'Csata DSE/B');
  const first = Object.keys(base.teams).find(k => base.teams[k].name === 'Csata DSE/A');
  const piros = v => v.spots.filter(s => s.group === 'Piros');
  // check made, a player played for both: barred -> the next place of group B (Vasas) takes the spot, everything fixed is a real finalist
  const barred = finalists({ ...base, secondTeams: { [id]: { first, shared: [{ player: '1', name: 'X', games: [3, 2] }] } } });
  assert.equal(piros(barred).filter(s => s.status === 'fixed').length, 6);
  for (const t of barred.fixedTeams) assert.ok(real.has(t), t + ' fixed but not a finalist');
  assert.ok(!barred.fixedTeams.includes(id));
  // check made, nobody shared: the team is simply third in its group
  const clear = finalists({ ...base, secondTeams: { [id]: { first, shared: [] } } });
  assert.ok(clear.fixedTeams.includes(id));
  // no check yet: never certain
  assert.equal(piros(finalists(base)).filter(s => s.status === 'fixed').length, 5);
});

test('2026/27 before anything is played: everything open, nothing invented', () => {
  const empty = { code: 'whunu16', label: 'U16 leány', phases: [{ name: 'Döntő', final: true, teams: [], games: [], groups: [] }], teams: {} };
  const v = finalists(empty);
  assert.equal(v.fixedCount, 0);
  assert.equal(v.spots.length, 8);
  assert.ok(v.spots.every(s => s.status === 'open' && s.team === null));
  const u14 = finalists({ code: 'hunu14', phases: [{ name: 'Döntő', final: true, teams: [] }], teams: {} });
  assert.equal(u14.fixedCount, 0);
  assert.equal(u14.spots.length, 8);
  assert.equal(finalists({ code: 'hunu20_ply', phases: [], teams: {} }).source, 'unsupported');
});
