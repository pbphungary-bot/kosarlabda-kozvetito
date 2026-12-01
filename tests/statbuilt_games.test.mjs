// The statbuilt / FullField game-id list (data/statbuilt_games.json, typed in by hand from the owner's copy of the schedule links).
// A wrong id would put another game's statistics on air, so the list is held to hard invariants and to the Hunbasket results we already have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT } from './helpers.mjs';

const file = JSON.parse(readFileSync(`${ROOT}/data/statbuilt_games.json`, 'utf8'));
const hunbasket = lg => JSON.parse(readFileSync(`${ROOT}/tests/fixtures/data/${lg}.json`, 'utf8')).matches;
// per league: games, teams, rounds, games per round, first id
const SHAPE = { women: { games: 110, teams: 11, rounds: 22, perRound: 5, firstId: 702437 }, men: { games: 182, teams: 14, rounds: 26, perRound: 7, firstId: 723483 } };

test('statbuilt games: the secret token is never stored in the list', () => {
  assert.ok(!/token|secret|[0-9a-f]{32,}/i.test(JSON.stringify(file)), 'no token (or any long hex secret) in the data file');
});

for (const [lg, s] of Object.entries(SHAPE)) {
  const L = file.leagues[lg], g = L.games, ids = Object.keys(L.teams).map(Number);
  const name = id => L.teams[String(id)].hunbasket;

  test(`statbuilt games (${lg}): ${s.games} games, ${s.teams} teams, every ordered pair once, an equal number of home and away games per team`, () => {
    assert.equal(g.length, s.games); assert.equal(ids.length, s.teams);
    assert.equal(new Set(g.map(x => x.gid)).size, s.games, 'game ids are unique');
    assert.equal(new Set(g.map(x => `${x.home}-${x.away}`)).size, s.games, 'every home / away pair occurs once');
    for (const t of ids) { assert.equal(g.filter(x => x.home === t).length, s.teams - 1, `${name(t)} home`); assert.equal(g.filter(x => x.away === t).length, s.teams - 1, `${name(t)} away`); }
    assert.ok(g.every(x => x.home !== x.away && ids.includes(x.home) && ids.includes(x.away)));
  });

  test(`statbuilt games (${lg}): the ids are every odd number of the range, each round is one block of consecutive ids`, () => {
    const sorted = g.map(x => x.gid).sort((a, b) => a - b);
    assert.deepEqual(sorted, Array.from({ length: s.games }, (_, i) => s.firstId + 2 * i));
    for (let r = 1; r <= s.rounds; r++) {
      const rr = g.filter(x => x.round === r).map(x => x.gid).sort((a, b) => a - b);
      assert.equal(rr.length, s.perRound, `round ${r}`); assert.equal(rr[rr.length - 1] - rr[0], 2 * (s.perRound - 1), `round ${r} is a block of consecutive ids`);
    }
  });

  test(`statbuilt games (${lg}): every game is the same home / away pairing and round as in the Hunbasket results`, () => {
    const by = new Map(hunbasket(lg).map(m => [`${m.home}|${m.away}`, m]));
    for (const x of g) {
      const m = by.get(`${name(x.home)}|${name(x.away)}`);
      assert.ok(m, `Hunbasket has ${name(x.home)} – ${name(x.away)} (game ${x.gid})`);
      assert.equal(parseInt(m.round, 10), x.round, `round of ${x.gid}`);
    }
  });
}

test('statbuilt games: games checked live against the API on 2026-12-01 (teams, round, score)', () => {
  const find = (lg, id) => { const L = file.leagues[lg], x = L.games.find(y => y.gid === id); return [L.teams[x.home].name, L.teams[x.away].name, x.round]; };
  assert.deepEqual(find('women', 702525), ['Vasas Akadémia', 'ETO Basket', 9]);          // finished 55–69
  assert.deepEqual(find('women', 702655), ['ETO Basket', 'BKG-PRIMA Szigetszentmiklós', 22]); // not started
  assert.deepEqual(find('women', 702437), ['KSC Szekszárd', 'NKA Universitas Pécs', 1]);     // finished 69–59 (OT)
  assert.deepEqual(find('men', 723615), ['NHSZ-Szolnoki Olajbányász', 'DEAC', 10]);         // finished 96–87 (the API also says round 10)
  assert.deepEqual(find('men', 723845), ['Egis Körmend', 'DEAC', 26]);                      // round 26, not started
  assert.deepEqual(find('men', 723483), ['Falco KC Szombathely', 'Phoenix-MT Fót', 1]);     // finished 94–75
});

test('statbuilt games: the four men\'s clubs that Hunbasket names differently are mapped', () => {
  const T = file.leagues.men.teams;
  assert.equal(T['62109'].hunbasket, 'Endo Plus Service-Honvéd'); assert.equal(T['62103'].hunbasket, 'Délút-SZTE-Szedeák');
  assert.equal(T['62093'].hunbasket, 'Falco-Vulcano Energia KC Szombathely'); assert.equal(T['62095'].hunbasket, 'PHOENIX Fóti Tigrisek');
  assert.equal(Object.values(T).filter(t => t.name !== t.hunbasket).length, 4);
});
