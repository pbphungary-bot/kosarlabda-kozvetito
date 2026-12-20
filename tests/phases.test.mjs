// Playoff / play-out / Hunbasket cup games in the schedule data (owner 2026-12-20: "we will need those later"): the regular season stays what the
// mini tables / cup rules count, everything else (match picker, Menetrend, Forma, Következő 5, intro line) sees all phases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, DATA_DIR, FIXED_NOW } from './helpers.mjs';

async function storeWithPhases() {
  const { loadDashboard } = await import('../graphics/js/data.js');
  const extra = (await readJson('tests/fixtures/extra_phases_men.json')).extra;
  const get = async f => {
    if (f.startsWith('cups_') || f.startsWith('magyar_kupa_')) throw new Error('not used');
    const j = await readJson(DATA_DIR + '/' + f);
    return f === 'men.json' ? { ...j, extra } : j;
  };
  return loadDashboard(get, FIXED_NOW ? new Date(FIXED_NOW) : undefined);
}

test('extra phases are kept apart from the regular season but included everywhere a match can be picked', async () => {
  const store = await storeWithPhases(), L = store.league('men');
  assert.ok(L.extra.length > 60 && L.extra.every(m => m.phase && m.competition));
  assert.ok(L.fixtures.every(m => !m.phase), 'fixtures = the regular season only (mini tables, cup rules, projection)');
  assert.equal(store.allFixtures('men').length, L.fixtures.length + L.extra.length);
  assert.ok(store.upcoming('men').some(m => m.phase === 'playout') && store.upcoming('men').some(m => m.phase === 'playoff'));
  assert.equal(store.allFixtures('women').length, store.league('women').fixtures.length, 'a league without extra games is unchanged');
});

test('a club\'s next games run on into the playoff / play-out when the regular season is over', async () => {
  const store = await storeWithPhases();
  const id = [...new Set(store.league('men').extra.filter(m => m.phase === 'playoff').map(m => m.homeId))].find(Boolean);
  const all = store.teamFixtures('men', id), last = all[all.length - 1];
  assert.equal(last.phase, 'playoff', 'the playoff games come after the regular season');
  assert.ok(store.nextGames('men', id, 99).some(m => m.phase === 'playoff'));
});

test('the intro line names the phase and round', async () => {
  const { bindIntro } = await import('../graphics/js/binders.js');
  const store = await storeWithPhases(), L = store.league('men');
  const po = L.extra.find(m => m.phase === 'playoff' && m.homeId && m.awayId), pl = L.extra.find(m => m.phase === 'playout' && m.homeId && m.awayId), cup = L.extra.find(m => m.phase === 'cup' && m.homeId && m.awayId);
  assert.match(bindIntro(store, 'men', po).round.text, /^Rájátszás - Negyeddöntő - /);
  assert.match(bindIntro(store, 'men', pl).round.text, /^Play-out - Playout \d+\. - /);
  assert.match(bindIntro(store, 'men', cup).round.text, /^Magyar Kupa - \d+\. forduló - /);
  assert.match(bindIntro(store, 'men', L.fixtures.find(m => m.roundNo && m.homeId && m.awayId)).round.text, /^Alapszakasz - \d+\. forduló - /);
});

test('head to head: the women\'s play-out (whun_plya) and the men\'s (hun_plo) are play-out games, also when only the match link says so (owner 2026-12-20)', async () => {
  const { loadStore } = await import('./helpers.mjs');
  const { historyClubId } = await import('../graphics/js/clubs.js');
  const store = await loadStore();
  const w = store.league('women'), a = historyClubId('women', 'ELTE BEAC Újbuda'), b = historyClubId('women', 'BKG-PRIMA Szigetszentmiklós');
  assert.ok(a && b);
  w.h2h = [
    { home: 'BKG-PRIMA NATURA Szigetszentmiklós', away: 'E.ON ELTE BEAC', date: '2025-04-19', score: '65–72', season: '2024/2025', url: 'https://hunbasket.hu/merkozes/x2425/whun_plya/whun_plya_117801' },
    { home: 'E.ON ELTE BEAC', away: 'BKG-PRIMA NATURA Szigetszentmiklós', date: '2025-03-26', score: '69–70', season: '2024/2025', url: 'https://hunbasket.hu/merkozes/x2425/whun_plya/whun_plya_117741', competition: 'playout' },
    { home: 'E.ON ELTE BEAC', away: 'BKG-PRIMA NATURA Szigetszentmiklós', date: '2025-01-19', score: '96–80', season: '2024/2025', url: 'https://hunbasket.hu/merkozes/x2425/whun/whun_1' },
  ];
  assert.deepEqual(store.h2hGames('women', a, b).map(g => g.comp), ['rs', 'playout', 'playout', 'rs'], 'newest first: this season\'s regular-season game from the schedule, then the two play-out games, then 2025-01-19');
});
