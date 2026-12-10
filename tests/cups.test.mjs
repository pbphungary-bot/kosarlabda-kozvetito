import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractGames, toFixtures } from '../scripts/update_cups.mjs';

const html = await readFile(new URL('./fixtures/fiba-games-sample.html', import.meta.url), 'utf8');
const page = { competition: 'EuroCup Women', compKey: 'comp/eurocup-women' };

test('game objects are read from the flight payload, even across chunks', () => {
  assert.equal(extractGames(html).length, 3);
});
test('only games with an NB I/A club are kept, in the right league', () => {
  const games = extractGames(html);
  const w = toFixtures(games, page, 'women');
  assert.equal(w.length, 2);
  assert.deepEqual(toFixtures(games, page, 'men'), []);
  assert.equal(w[0].homeId, 'dvtkhuntherm');
  assert.equal(w[0].awayId, null);
  assert.deepEqual(w[0].score, { home: 56, away: 38 });
  assert.equal(w[0].status, 'finished');
  assert.equal(w[0].date, '2026-10-14'); assert.equal(w[0].time, '18:00');
});
test('0-0 means not played yet, never a result', () => {
  const w = toFixtures(extractGames(html), page, 'women');
  assert.equal(w[1].status, 'scheduled'); assert.equal(w[1].score, null); assert.equal(w[1].awayId, 'dvtkhuntherm');
});

import { Store } from '../graphics/js/data.js';
test('Store merges automatic cup games; the operator\'s own entry wins', () => {
  const g = { date: '2026-11-25', time: '18:00', home: 'Brod', away: 'DVTK HUNTHERM', homeId: null, awayId: 'dvtkhuntherm', status: 'scheduled', score: null, competition: 'EuroCup Women', compKey: 'comp/eurocup-women' };
  const s = new Store({ men: {}, women: { cups: { updated_at: '2026-11-21T05:00:00Z', games: [g] } } }, new Date('2026-11-21T10:00:00Z'));
  assert.equal(s.cupFixtures('women', 'dvtkhuntherm').length, 1);
  assert.equal(s.cupFixtures('women', 'dvtkhuntherm')[0].auto, true);
  assert.equal(s.cupFixtures('men', 'dvtkhuntherm').length, 0);
  s.addCup('women', { ...g, time: '19:00' }); // same key → manual wins
  const f = s.cupFixtures('women', 'dvtkhuntherm');
  assert.equal(f.length, 1); assert.equal(f[0].time, '19:00'); assert.equal(!!f[0].auto, false);
  assert.ok(s.upcomingGames('women', 'dvtkhuntherm').some(m => m.cup));
});

test('the same European game entered by hand with another spelling / a day off is one line, not two (Menetrend, owner 2026-12-10)', () => {
  const auto = { date: '2026-09-30', time: '18:00', home: 'DVTK HUNTHERM', away: 'KKZ Crvena Zvezda', homeId: 'dvtkhuntherm', awayId: null, status: 'finished', score: { home: 70, away: 60 }, competition: 'EuroLeague Women', compKey: 'comp/euroleague-women' };
  const s = new Store({ men: {}, women: { cups: { updated_at: '2026-10-01T05:00:00Z', games: [auto] } } }, new Date('2026-10-02T10:00:00Z'));
  s.addCup('women', { ...auto, date: '2026-10-01', away: 'Crvena Zvezda', time: '19:00' });
  const f = s.cupFixtures('women', 'dvtkhuntherm');
  assert.equal(f.length, 1); assert.equal(f[0].away, 'Crvena Zvezda'); assert.equal(!!f[0].auto, false);
  s.addCup('women', { ...auto, date: '2026-10-14', away: 'Other' }); // a game two weeks later is a different game
  assert.equal(s.cupFixtures('women', 'dvtkhuntherm').length, 2);
});

import { bindForm } from '../graphics/js/binders.js';
test('Forma: the opponent of an international game without a crest shows the competition logo, not an empty spot (owner 2026-12-10)', () => {
  const g = { date: '2026-10-14', time: '18:00', home: 'DVTK HUNTHERM', away: 'Panathlitikos Sykeon', homeId: 'dvtkhuntherm', awayId: null, status: 'finished', score: { home: 56, away: 38 }, competition: 'EuroCup Women', compKey: 'comp/eurocup-women' };
  const s = new Store({ men: {}, women: { cups: { updated_at: '2026-10-15T05:00:00Z', games: [g] } } }, new Date('2026-10-16T10:00:00Z'));
  const v = bindForm(s, 'women', ['dvtkhuntherm']);
  const last = [0, 1, 2, 3, 4].map(i => v[`t0.g${i}.score`]).findIndex(x => x.text.includes('56'));
  assert.ok(last >= 0, 'the cup game is among the last five');
  assert.equal(v[`t0.g${last}.logo`].src, 'comp/eurocup-women');
  assert.equal(v[`t0.g${last}.name`].text, 'Panathlitikos Sykeon', 'the opponent\'s name stays on top of the competition logo, as before');
});
