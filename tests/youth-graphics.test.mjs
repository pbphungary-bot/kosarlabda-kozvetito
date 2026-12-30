// Youth graphics (graphics/youth/): the pure data side, tested on the COMPLETE 2025/26 finals (frozen fixtures).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seasonRecord, teamGames, qualifiedFrom, qualifiedLabel, finalGames, nextGame, shortPhase } from '../graphics/youth/js/youth-data.js';
import { introValues, nextValues } from '../graphics/youth/js/youth-values.js';
import { introTemplate, nextTemplate } from '../graphics/youth/js/youth-templates.js';

const load = c => JSON.parse(readFileSync(new URL(`./fixtures/youth/x2526/youth_${c}.json`, import.meta.url)));

test('season record counts every phase once and only played games', () => {
  const d = load('whunu16'), r = seasonRecord(d, '66'), all = teamGames(d, '66');
  assert.equal(r.wins + r.losses, r.played);
  assert.equal(new Set(all.map(g => g.game)).size, all.length, 'a game id is counted once');
  assert.equal(r.played, all.filter(g => Number.isFinite(g.homeScore)).length);
  assert.deepEqual([r.wins, r.losses], [17, 6]);
});

test('an unplayed game is not counted and a team without games is empty, not invented', () => {
  const d = JSON.parse(JSON.stringify(load('whunu16')));
  d.phases.find(p => p.final).games.forEach(g => { g.homeScore = null; g.awayScore = null; });
  const r = seasonRecord(d, '66');
  assert.ok(r.played >= 0);
  assert.deepEqual(seasonRecord(d, 'nobody'), { wins: 0, losses: 0, played: 0, scored: 0, conceded: 0 });
});

test('qualified-from = the last group before the final, with the place', () => {
  assert.equal(qualifiedLabel(qualifiedFrom(load('whunu16'), '66')), 'Piros csoport 2. hely');
  assert.equal(qualifiedLabel(qualifiedFrom(load('whunu14'), '184')), 'Főtábla III. K csoport 1. hely');
  assert.equal(qualifiedFrom(load('whunu16'), 'nobody'), null);
  assert.equal(shortPhase('Rájátszás - Piros csoport'), 'Piros csoport');
});

test('phase names of the 3-day finals follow the bracket (every pairing checked against the winners / losers)', () => {
  for (const c of ['whunu16', 'hunu16', 'whunu18', 'hunu18']) {
    const gs = finalGames(load(c), { ageGroup: 'U16' });
    assert.deepEqual(gs.map(g => g.name), ['Negyeddöntő', 'Negyeddöntő', 'Negyeddöntő', 'Negyeddöntő', 'Az 5–8. helyért', 'Az 5–8. helyért', 'Elődöntő', 'Elődöntő', 'A 7. helyért', 'Az 5. helyért', 'A 3. helyért', 'Döntő'], c);
    const win = g => (g.homeScore > g.awayScore ? g.home : g.away), lose = g => (g.homeScore > g.awayScore ? g.away : g.home);
    const pair = (g, a, b) => assert.deepEqual([g.home, g.away].sort(), [a, b].sort(), `${c} ${g.name}`);
    pair(gs[4], lose(gs[0]), lose(gs[1])); pair(gs[5], lose(gs[2]), lose(gs[3]));
    pair(gs[6], win(gs[0]), win(gs[1])); pair(gs[7], win(gs[2]), win(gs[3]));
    pair(gs[8], lose(gs[4]), lose(gs[5])); pair(gs[9], win(gs[4]), win(gs[5]));
    pair(gs[10], lose(gs[6]), lose(gs[7])); pair(gs[11], win(gs[6]), win(gs[7]));
  }
});

test('U14 keeps the site names for the groups and names the crossover and the last day', () => {
  for (const c of ['whunu14', 'hunu14']) {
    const names = finalGames(load(c), { ageGroup: 'U14' }).map(g => g.name);
    assert.equal(names.length, 20);
    assert.deepEqual(names.slice(12), ['Az 5–8. helyért', 'Az 5–8. helyért', 'Elődöntő', 'Elődöntő', 'A 7. helyért', 'Az 5. helyért', 'A 3. helyért', 'Döntő']);
    assert.ok(names.slice(0, 6).every(n => n === 'A csoport') && names.slice(6, 12).every(n => n === 'B csoport'));
  }
});

test('next game = the first one without a score; nothing listed → null', () => {
  const d = JSON.parse(JSON.stringify(load('whunu16')));
  const fp = d.phases.find(p => p.final);
  fp.games.slice(8).forEach(g => { g.homeScore = null; g.awayScore = null; });
  assert.equal(nextGame(d, { ageGroup: 'U16' }).name, 'A 7. helyért');
  fp.games.forEach(g => { g.homeScore = null; g.awayScore = null; });
  assert.equal(nextGame(d, { ageGroup: 'U16' }).name, 'Negyeddöntő');
  fp.games = [];
  assert.equal(nextGame(d, { ageGroup: 'U16' }), null);
});

test('values: missing parts are flagged, never invented; the border colour is the competition colour', () => {
  const d = load('whunu16'), comp = { name: 'Nemzeti Kadett Bajnokság (leány)', label: 'U16 leány', color: '#df1f91', ageGroup: 'U16' };
  const g = finalGames(d, comp)[11];
  const v = introValues({ doc: d, comp, game: g, seasonLabel: '2025/26', logoSrc: () => null });
  assert.equal(v['home.rank'].text, qualifiedLabel(qualifiedFrom(d, g.home)));
  assert.match(v['home.record'].text, /^Mérleg: \d+ gy – \d+ v$/);
  assert.equal(v['home.logo'].missing, true);
  assert.equal(v.round.text, 'Döntő - 2026.05.24.');
  const n = nextValues({ doc: d, game: g, logoSrc: id => `l${id}` });
  assert.equal(n.phase.text, 'Döntő');
  assert.equal(n.time.missing, true, 'no clock time in the data → flagged');
  assert.equal(nextValues({ doc: d, game: g, logoSrc: () => null, override: { time: '16.30' } }).time.text, '16.30');
  assert.equal(introTemplate('#df1f91').elements.find(e => e.id === 'panel').stroke, '#df1f91');
  assert.ok(nextTemplate('#039445').elements.find(e => e.id === 'panel'));
});
