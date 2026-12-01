// The statbuilt / FullField game-id list (data/statbuilt_games.json, typed in by hand from the owner's copy of the schedule links).
// A wrong id would put another game's statistics on air, so the list is held to hard invariants and to the Hunbasket results we already have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT } from './helpers.mjs';

const file = JSON.parse(readFileSync(`${ROOT}/data/statbuilt_games.json`, 'utf8'));
const women = file.leagues.women;
const hunbasket = JSON.parse(readFileSync(`${ROOT}/tests/fixtures/data/women.json`, 'utf8')).matches;
const name = id => women.teams[String(id)];

test('statbuilt games: the secret token is never stored in the list', () => {
  assert.ok(!/token|secret|[0-9a-f]{32,}/i.test(JSON.stringify(file)), 'no token (or any long hex secret) in the data file');
});

test('statbuilt games (women): 110 games, 11 teams, every ordered pair once, 10 home + 10 away games per team', () => {
  const g = women.games, teams = Object.keys(women.teams).map(Number);
  assert.equal(g.length, 110); assert.equal(teams.length, 11);
  assert.equal(new Set(g.map(x => x.gid)).size, 110, 'game ids are unique');
  const pairs = new Set(g.map(x => `${x.home}-${x.away}`)); assert.equal(pairs.size, 110, 'every home / away pair occurs once');
  for (const t of teams) { assert.equal(g.filter(x => x.home === t).length, 10, `${name(t)} home`); assert.equal(g.filter(x => x.away === t).length, 10, `${name(t)} away`); }
  assert.ok(g.every(x => x.home !== x.away && teams.includes(x.home) && teams.includes(x.away)));
});

test('statbuilt games (women): the ids are every odd number of the range, and each round is one block of 5 consecutive ids', () => {
  const ids = women.games.map(x => x.gid).sort((a, b) => a - b);
  assert.deepEqual(ids, Array.from({ length: 110 }, (_, i) => 702437 + 2 * i));
  for (let r = 1; r <= 22; r++) {
    const rr = women.games.filter(x => x.round === r).map(x => x.gid).sort((a, b) => a - b);
    assert.equal(rr.length, 5, `round ${r}`); assert.equal(rr[4] - rr[0], 8, `round ${r} is a block of consecutive ids`);
  }
});

test('statbuilt games (women): every game is the same home / away pairing and round as in the Hunbasket results', () => {
  const by = new Map(hunbasket.map(m => [`${m.home}|${m.away}`, m]));
  for (const x of women.games) {
    const m = by.get(`${name(x.home)}|${name(x.away)}`);
    assert.ok(m, `Hunbasket has ${name(x.home)} – ${name(x.away)} (game ${x.gid})`);
    assert.equal(parseInt(m.round, 10), x.round, `round of ${x.gid}`);
  }
});

test('statbuilt games (women): the game ids of the checked games (live check against the API, 2026-12-01)', () => {
  const g = id => women.games.find(x => x.gid === id);
  assert.deepEqual([name(g(702525).home), name(g(702525).away)], ['Vasas Akadémia', 'ETO Basket']);   // finished 55–69
  assert.deepEqual([name(g(702655).home), name(g(702655).away)], ['ETO Basket', 'BKG-PRIMA Szigetszentmiklós']); // round 22, not started
  assert.deepEqual([name(g(702437).home), name(g(702437).away)], ['KSC Szekszárd', 'NKA Universitas Pécs']);    // finished 69–59 (OT)
});
