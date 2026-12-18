import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStore, readJson } from './helpers.mjs';
import { windowText, gameKey } from '../graphics/js/data.js';
import { bindRowList } from '../graphics/js/binders.js';
import { templateById } from '../graphics/js/templates.js';

test('Magyar Kupa draw: the window text', () => {
  assert.equal(windowText('2027-01-15', '2027-01-17'), '2027.01.15-17.');
  assert.equal(windowText('2027-03-27', '2027-03-28'), '2027.03.27-28.');
  assert.equal(windowText('2027-01-30', '2027-02-01'), '2027.01.30-02.01.');
  assert.equal(windowText('2027-01-15', null), '2027.01.15.');
});

test('Magyar Kupa draw (women, owner 2026-12-18): four pairings, the better standing after round 11 is the home team', async () => {
  const d = await readJson('data/magyar_kupa_women.json'), qf = d.rounds.find(r => r.key === 'qf');
  assert.equal(qf.ties.length, 4); assert.equal(qf.from, '2027-01-15'); assert.equal(qf.to, '2027-01-17');
  for (const t of qf.ties) assert.ok(t.homeSeed < t.awaySeed, `${t.home} (${t.homeSeed}) hosts ${t.away} (${t.awaySeed})`);
  assert.deepEqual(qf.ties.map(t => [t.homeSeed, t.awaySeed]), [[1, 8], [2, 6], [5, 7], [3, 4]]);
  assert.equal(new Set(qf.ties.flatMap(t => [t.homeSeed, t.awaySeed])).size, 8, 'eight different seeds');
  const f4 = d.rounds.find(r => r.key === 'f4'); assert.equal(f4.from, '2027-03-27'); assert.equal(f4.to, '2027-03-28');
});

test('Magyar Kupa draw: every club of the draw has a Menetrend row with the window as its date, and no invented time', async () => {
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true), d = await readJson('data/magyar_kupa_women.json');
  for (const t of d.rounds.find(r => r.key === 'qf').ties) for (const id of [t.homeId, t.awayId]) {
    const g = store.cupFixtures('women', id).filter(x => x.competition === 'Magyar Kupa – Negyeddöntő');
    assert.equal(g.length, 1, `${id} has the quarter-final`); assert.equal(g[0].homeId, t.homeId); assert.equal(g[0].dateText, '2027.01.15-17.'); assert.equal(g[0].time, null);
    assert.equal(g[0].status, 'scheduled'); assert.equal(g[0].cup, true);
  }
  const t = templateById('schedule-women'), sch = bindRowList(store, 'women', 'sopronbasket', t, store.upcomingGames('women', 'sopronbasket').filter(m => m.cup).map(gameKey));
  assert.equal(sch.games.length, 1); assert.equal(sch.values['r0.date'].text, '2027.01.15-17.'); assert.match(sch.values['r0.match'].text, /^Sopron Basket - BEAC Újbuda$/);
  assert.equal(sch.values['r0.comp'].src, '', 'no logo for the Magyar Kupa (the PSDs have none)');
  assert.equal((await loadStore(new Date('2026-12-18T10:00:00Z'))).cupFixtures('women', 'sopronbasket').length, 0, 'without the file nothing changes');
});

test('Magyar Kupa draw: an exact day / time entered in the file replaces the window', async () => {
  const { loadDashboard } = await import('../graphics/js/data.js'), { readJson: rj, DATA_DIR } = await import('./helpers.mjs');
  const kupa = await rj('data/magyar_kupa_women.json'); kupa.rounds[0].ties[0].date = '2027-01-16'; kupa.rounds[0].ties[0].time = '18:00'; kupa.rounds[0].ties[0].venue = 'Arena Sopron';
  const store = await loadDashboard(f => (f.startsWith('cups_') ? Promise.reject(new Error('x')) : f === 'magyar_kupa_women.json' ? Promise.resolve(kupa) : f.startsWith('magyar_kupa_') ? Promise.reject(new Error('x')) : rj(DATA_DIR + '/' + f)), new Date('2026-12-18T10:00:00Z'));
  const g = store.cupFixtures('women', 'sopronbasket')[0]; assert.equal(g.date, '2027-01-16'); assert.equal(g.dateText, null); assert.equal(g.time, '18:00'); assert.equal(g.venue, 'Arena Sopron');
  const sch = bindRowList(store, 'women', 'sopronbasket', templateById('schedule-women'), [gameKey(g)]); assert.equal(sch.values['r0.date'].text, '2027.01.16. - 18:00');
  assert.equal(store.cupFixtures('women', 'csatattk')[0].dateText, '2027.01.15-17.', 'the other pairings keep the window');
});
