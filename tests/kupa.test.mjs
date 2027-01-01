import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStore, readJson, DATA_DIR } from './helpers.mjs';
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
  const d = await readJson(DATA_DIR + '/magyar_kupa_women.json'), qf = d.rounds.find(r => r.key === 'qf');
  assert.equal(qf.ties.length, 4); assert.equal(qf.from, '2027-01-15'); assert.equal(qf.to, '2027-01-17');
  for (const t of qf.ties) assert.ok(t.homeSeed < t.awaySeed, `${t.home} (${t.homeSeed}) hosts ${t.away} (${t.awaySeed})`);
  assert.deepEqual(qf.ties.map(t => [t.homeSeed, t.awaySeed]), [[1, 8], [2, 6], [5, 7], [3, 4]]);
  assert.equal(new Set(qf.ties.flatMap(t => [t.homeSeed, t.awaySeed])).size, 8, 'eight different seeds');
  const f4 = d.rounds.find(r => r.key === 'f4'); assert.equal(f4.from, '2027-03-27'); assert.equal(f4.to, '2027-03-28');
});

test('Magyar Kupa draw: every club of the draw has a Menetrend row with the window as its date, and no invented time', async () => {
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true), d = await readJson(DATA_DIR + '/magyar_kupa_women.json');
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
  const kupa = await rj(DATA_DIR + '/magyar_kupa_women.json'); kupa.rounds[0].ties[0].date = '2027-01-16'; kupa.rounds[0].ties[0].time = '18:00'; kupa.rounds[0].ties[0].venue = 'Arena Sopron';
  const store = await loadDashboard(f => (f.startsWith('cups_') ? Promise.reject(new Error('x')) : f === 'magyar_kupa_women.json' ? Promise.resolve(kupa) : f.startsWith('magyar_kupa_') ? Promise.reject(new Error('x')) : rj(DATA_DIR + '/' + f)), new Date('2026-12-18T10:00:00Z'));
  const g = store.cupFixtures('women', 'sopronbasket')[0]; assert.equal(g.date, '2027-01-16'); assert.equal(g.dateText, null); assert.equal(g.time, '18:00'); assert.equal(g.venue, 'Arena Sopron');
  const sch = bindRowList(store, 'women', 'sopronbasket', templateById('schedule-women'), [gameKey(g)]); assert.equal(sch.values['r0.date'].text, '2027.01.16. - 18:00');
  assert.equal(store.cupFixtures('women', 'csatattk')[0].dateText, '2027.01.15-17.', 'the other pairings keep the window');
});

test('Magyar Kupa graphic (cupdraw): the pairings, seeds, crests, dash and window; nothing invented; the panel follows the number of pairings', async () => {
  const { bindCupDraw } = await import('../graphics/js/binders.js'), { templateById, CD_PANEL, cdHeight, TEMPLATES, TEMPLATE_TYPES } = await import('../graphics/js/templates.js');
  for (const lg of ['men', 'women']) { const t = templateById(`cupdraw-${lg}`); assert.ok(t); assert.equal(t.type, 'cupdraw'); assert.ok(['title', 'round', 'window', 'foot', 'r3.hname', 'r3.aseed', 'r0.alogo', 'panel', 'strip'].every(id => t.elements.some(e => e.id === id)), 'elements'); }
  assert.equal(TEMPLATE_TYPES.cupdraw, 'Magyar Kupa'); assert.equal(TEMPLATES.filter(t => t.type === 'cupdraw').length, 2);
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true), r = bindCupDraw(store, 'women'), v = r.values;
  assert.equal(r.round.key, 'qf'); assert.equal(r.ties.length, 4);
  assert.equal(v.round.text, 'NEGYEDDÖNTŐ'); assert.equal(v.window.text, '2027.01.15-17.');
  assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.hname`].text), ['SOPRON BASKET', 'CSATA TKK', 'ETO BASKET', 'DVTK HUNTHERM']);
  assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.aname`].text), ['BEAC ÚJBUDA', 'NKA PÉCS', 'VBW CEGLÉD', 'KSC SZEKSZÁRD']);
  assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.hseed`].text + '-' + v[`r${i}.aseed`].text), ['1-8', '2-6', '5-7', '3-4']);
  assert.ok(v['r0.hlogo'].src.startsWith('women/') && v['r3.alogo'].src.startsWith('women/'));
  assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.mid`].text), ['–', '–', '–', '–'], 'no score yet'); assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.when`].text), ['', '', '', ''], 'no day / time invented');
  assert.deepEqual(v.panel.geom.box, [CD_PANEL.x + CD_PANEL.w / 2, CD_PANEL.y + cdHeight(4) / 2, CD_PANEL.w, cdHeight(4)]);
  const f4 = bindCupDraw(store, 'women', 'f4'); assert.equal(f4.round.key, 'qf', 'a round without pairings is not offered: the first round with pairings is used');
  const men = bindCupDraw(store, 'men'); assert.equal(men.round.key, 'qf', 'the men\'s draw (owner 2026-12-26)'); assert.equal(men.ties.length, 4);
  const none = bindCupDraw(await loadStore(), 'women'); assert.equal(none.round, null, 'no file loaded');
});

test('Magyar Kupa graphic: the score, the day and the time appear when they are entered', async () => {
  const { loadDashboard } = await import('../graphics/js/data.js'), { readJson: rj, DATA_DIR } = await import('./helpers.mjs'), { bindCupDraw } = await import('../graphics/js/binders.js');
  const kupa = await rj(DATA_DIR + '/magyar_kupa_women.json'); Object.assign(kupa.rounds[0].ties[1], { date: '2027-01-16', time: '18:30' }); kupa.rounds[0].ties[2].score = { home: 80, away: 71 };
  const store = await loadDashboard(f => (f.startsWith('cups_') ? Promise.reject(new Error('x')) : f === 'magyar_kupa_women.json' ? Promise.resolve(kupa) : f.startsWith('magyar_kupa_') ? Promise.reject(new Error('x')) : rj(DATA_DIR + '/' + f)), new Date('2026-12-18T10:00:00Z'));
  const v = bindCupDraw(store, 'women').values;
  assert.equal(v['r1.when'].text, '01.16. 18:30'); assert.equal(v['r2.mid'].text, '80–71'); assert.equal(v['r0.when'].text, '');
});

test('Következő 5 (owner 2026-12-19): the next five games with opponent logo, date and time; away games get @; no time = empty, nothing invented', async () => {
  const { bindNextFive } = await import('../graphics/js/binders.js');
  const { TEMPLATES } = await import('../graphics/js/templates.js');
  const store = await loadStore(undefined, false, true), lg = 'women', t = TEMPLATES.find(x => x.id === 'nextfive-women');
  assert.ok(t && t.type === 'nextfive');
  const home = 'sopronbasket', v = bindNextFive(store, lg, [home, null]);
  const games = store.nextGames(lg, home, 5);
  assert.ok(games.length > 0);
  assert.equal(v['t0.g0.time'].text, games[0].time || '');
  assert.match(v['t0.g0.date'].text, /\d\d\.\d\d\.|\d{4}\./);
  assert.equal(v['t1.g0.logo'].src, '', 'no second team: empty row');
  const away = games.findIndex(g => g.awayId === home);
  if (away >= 0) assert.ok(v[`t0.g${away}.date`].text.startsWith('@ '));
});

test('Következő 5 leaves out the game being covered, like the Menetrend (owner 2026-12-20)', async () => {
  const { bindNextFive } = await import('../graphics/js/binders.js');
  const store = await loadStore(undefined, false, true), lg = 'women', home = 'sopronbasket';
  const all = store.nextGames(lg, home, 5), covered = all[0];
  assert.ok(covered && all.length > 1);
  const rest = store.nextGames(lg, home, 5, covered);
  assert.ok(!rest.some(g => g === covered || (g.date === covered.date && g.homeId === covered.homeId && g.awayId === covered.awayId)), 'the covered game is not in the list');
  assert.equal(rest[0].date, all[1].date, 'the following game moves up');
  const v = bindNextFive(store, lg, [home, null], covered);
  assert.equal(v['t0.g0.time'].text, rest[0].time || '');
});

test('Következő 5 is part of the match package (ZIP) (owner 2026-12-19)', async () => {
  const { PACKAGE_ITEMS } = await import('../graphics/js/package.js');
  const it = PACKAGE_ITEMS.find(x => x.type === 'nextfive');
  assert.ok(it && it.who === 'match' && it.defaultOn !== false);
});

test('Magyar Kupa men (owner 2026-12-26): the quarter-final pairings as given, the bracket order, no dates invented', async () => {
  const d = await readJson('data/magyar_kupa_men.json'), qf = d.rounds.find(r => r.key === 'qf');
  assert.equal(d.color, '#00a651');
  assert.deepEqual(qf.ties.map(t => [t.homeId, t.homeSeed, t.awayId, t.awaySeed]), [['falcokc', 2, 'szolnok', 5], ['szedeak', 6, 'bphonved', 8], ['albafehervar', 3, 'kaposvar', 4], ['atomermomuse', 1, 'sopron', 7]]);
  for (const t of qf.ties) { assert.ok(t.homeSeed < t.awaySeed); assert.equal(t.date, null, 'the exact days are not known yet: nothing invented'); }
  const store = await loadStore(new Date('2026-12-26T10:00:00Z'), false, true), { bindCupDraw } = await import('../graphics/js/binders.js'), v = bindCupDraw(store, 'men').values;
  assert.deepEqual([0, 1, 2, 3].map(i => v[`r${i}.hname`].text), ['FALCO-VULCANO KC', 'SZEDEÁK', 'ALBA FEHÉRVÁR', 'ATOMERŐMŰ']);
  assert.ok([0, 1, 2, 3].every(i => v[`r${i}.hlogo`].src.startsWith('men/') && v[`r${i}.alogo`].src.startsWith('men/')));
  assert.equal(store.cupFixtures('men', 'szolnok').filter(g => g.competition === 'Magyar Kupa – Negyeddöntő').length, 1);
});

test('Magyar Kupa women (2026-12-26): the days and times of the official MKOSZ page are in the live file', async () => {
  const d = await readJson('data/magyar_kupa_women.json'), qf = d.rounds.find(r => r.key === 'qf');
  assert.equal(d.color, '#5f4991');
  assert.deepEqual(qf.ties.map(t => [t.homeId, t.date, t.time]), [['sopronbasket', '2027-01-17', '18:00'], ['csatattk', '2027-01-16', '17:00'], ['sercounigyor', '2027-01-16', '17:00'], ['dvtkhuntherm', '2027-01-19', '18:00']]);
  for (const t of qf.ties) assert.ok(t.date >= qf.from && t.date <= qf.to, 'inside the round\'s window');
});

test('Magyar Kupa korábbi győztesek (cupwin): the hand-kept list, newest first, 2026 on top; the panel follows the rows; both leagues', async () => {
  const { bindCupWinners } = await import('../graphics/js/binders.js'), { templateById, CW_PANEL, cwHeight, cwPitch, TEMPLATES, CUP_COLOR } = await import('../graphics/js/templates.js');
  const store = await loadStore(new Date('2026-12-26T10:00:00Z'), false, true);
  assert.equal(TEMPLATES.filter(t => t.type === 'cupwin').length, 2);
  for (const [lg, first, title] of [['men', 'Szolnoki Olajbányász', 'ZSÍROS TIBOR FÉRFI MAGYAR KUPA'], ['women', 'Sopron Basket', 'KILLIK LÁSZLÓ NŐI MAGYAR KUPA']]) {
    const t = templateById(`cupwin-${lg}`), r = bindCupWinners(store, lg), v = r.values;
    assert.equal(t.elements.find(e => e.id === 'panel').stroke, CUP_COLOR[lg], 'the official competition colour on the border');
    assert.equal(r.n, 13); assert.equal(v['r0.year'].text, '2026'); assert.equal(v['r0.name'].text, first); assert.equal(v['r12.year'].text, '2014'); assert.equal(v['r13.year'].text, '');
    assert.equal(!!v.trophy.src, lg === 'men', 'the men\'s trophy picture (owner 2026-12-26); no women\'s picture given yet'); if (lg === 'men') assert.equal(v.trophy.src, 'cup/trophy-men');
    assert.equal(v.title.text, title); assert.deepEqual(v.panel.geom.box, [CW_PANEL.x + CW_PANEL.w / 2, CW_PANEL.y + cwHeight(13) / 2, CW_PANEL.w, cwHeight(13)]);
  }
  assert.ok(cwHeight(13) < 900 && cwHeight(24) <= 900.01, 'any number of rows fits the picture'); assert.ok(cwPitch(24) < cwPitch(13));
  assert.equal(CUP_COLOR.men, '#00a651'); assert.equal(CUP_COLOR.women, '#5f4991');
  assert.equal(templateById('cupdraw-women').elements.find(e => e.id === 'panel').stroke, '#5f4991'); assert.equal(templateById('cupqual-men').elements.find(e => e.id === 'panel').stroke, '#00a651');
});

test('Magyar Kupa Intro (cupintro): the competition title, the round line from the draw, the seeds, the venue only when typed; the NB I/A Intro is untouched', async () => {
  const { bindIntro } = await import('../graphics/js/binders.js'), { templateById, TEMPLATES, CUP_TITLES } = await import('../graphics/js/templates.js');
  const store = await loadStore(new Date('2026-12-26T10:00:00Z'), false, true);
  for (const lg of ['men', 'women']) {
    const c = templateById(`cupintro-${lg}`), n = templateById(`intro-${lg}`);
    assert.ok(c.cup && c.type === 'intro'); assert.ok(['title1', 'title2', 'round', 'venue', 'home.name', 'panel'].every(id => c.elements.some(e => e.id === id)));
    assert.ok(!n.cup && !n.elements.some(e => e.id === 'title1'), 'the locked NB I/A Intro has no cup title'); assert.equal(n.elements.length + 2, c.elements.length);
  }
  assert.equal(TEMPLATES.filter(t => t.type === 'intro' && !t.youth).length, 4); // the youth Intro (youthintro-*) is a third kind, tested in youth.test.mjs
  const base = { custom: true, cup: true, halfRound: 11, homeId: 'sopronbasket', awayId: 'eltebeacujbuda', home: 'Sopron Basket', away: 'ELTE BEAC Újbuda', competition: 'Magyar Kupa – Negyeddöntő', round: 'Negyeddöntő', homeSeed: 1, awaySeed: 8 };
  let v = bindIntro(store, 'women', { ...base, date: '2027-01-17', time: '18:00', venue: 'Sopron Aréna' });
  assert.equal(v.round.text, 'Magyar Kupa - Negyeddöntő - 2027.01.17. - 18.00'); assert.equal(v.venue.text, 'Sopron Aréna');
  assert.deepEqual([v.title1.text, v.title2.text], CUP_TITLES.women); assert.match(v['home.rank'].text, /^\(1\. hely - \d+-\d+\)$/); assert.match(v['away.rank'].text, /^\(8\. hely - \d+-\d+\)$/, 'position from the draw, record up to round 11');
  v = bindIntro(store, 'women', { ...base, date: null, dateText: '2027.01.15-17.', time: null });
  assert.equal(v.round.text, 'Magyar Kupa - Negyeddöntő - 2027.01.15-17.', 'only the window, no invented day or time'); assert.ok(!/Aréna|Sport/.test(v.venue.text || ''), 'no venue invented');
});

test('halftime records (owner 2026-12-26): the men\'s draw seeds agree with the standing after round 13, the women\'s with round 11', async () => {
  const { halfRecord } = await import('../graphics/js/binders.js'), { loadDashboard } = await import('../graphics/js/data.js'), live = f => (f.startsWith('cups_') ? Promise.reject(new Error('x')) : readJson('data/' + f)), store = await loadDashboard(live, new Date('2026-12-26T10:00:00Z')); // the live schedule: the halftime rounds are over and never change
  for (const lg of ['men', 'women']) {
    const d = await readJson(`data/magyar_kupa_${lg}.json`), ties = d.rounds[0].ties, rec = id => halfRecord(store, lg, id, d.halfRound);
    const all = ties.flatMap(t => [[t.homeId, t.homeSeed], [t.awayId, t.awaySeed]]).sort((a, b) => a[1] - b[1]);
    for (let i = 1; i < all.length; i++) assert.ok(rec(all[i - 1][0]).w >= rec(all[i][0]).w, `${lg}: seed ${all[i - 1][1]} has at least as many wins as seed ${all[i][1]}`);
  }
  assert.deepEqual(halfRecord(store, 'men', 'atomermomuse', 13), { w: 12, l: 1 }); assert.equal(halfRecord(store, 'men', 'atomermomuse', 0), null);
});

// ─── Magyar Kupa – ágrajz (owner 2026-12-31) ───
import { cupBracketSlots, bindCupBracket } from '../graphics/js/binders.js';
import { cbSlots, CB } from '../graphics/js/templates.js';
test('cup bracket: the quarter-final cards follow the file order; a team steps on only from an entered score', async () => {
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true);
  const k = store.league('women').kupa, s0 = cupBracketSlots(k);
  assert.deepEqual(['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'].map(i => s0[i].team.id), ['sopronbasket', 'eltebeacujbuda', 'csatattk', 'nkauniversitaspecs', 'sercounigyor', 'davidkornelka', 'dvtkhuntherm', 'tarrkscszekszard']);
  assert.ok(['s0', 's1', 's2', 's3', 'f0', 'f1', 'w'].every(i => s0[i].team === null), 'nothing is guessed without a result');
  // results: home wins everywhere, then the semi-finals and the final
  const k2 = JSON.parse(JSON.stringify(k)), qf = k2.rounds.find(r => r.key === 'qf').ties;
  qf.forEach((t, i) => { t.score = { home: 80 + i, away: 70 }; });
  const f4 = k2.rounds.find(r => r.key === 'f4'); f4.ties = [{ homeId: 'sopronbasket', awayId: 'csatattk', score: { home: 60, away: 75 } }, { homeId: 'sercounigyor', awayId: 'dvtkhuntherm', score: { home: 90, away: 88 } }];
  k2.rounds.push({ key: 'final', name: 'Döntő', ties: [{ homeId: 'csatattk', awayId: 'sercounigyor', score: { home: 71, away: 66 } }] });
  const s = cupBracketSlots(k2);
  assert.deepEqual(['s0', 's1', 's2', 's3'].map(i => s[i].team.id), ['sopronbasket', 'csatattk', 'sercounigyor', 'dvtkhuntherm']);
  assert.deepEqual(['s0', 's1', 's2', 's3'].map(i => s[i].pts), [60, 75, 90, 88]);
  assert.deepEqual([s.f0.team.id, s.f1.team.id, s.f0.pts, s.f1.pts, s.w.team.id], ['csatattk', 'sercounigyor', 71, 66, 'csatattk']);
  assert.equal(s.q1.pts, 70); assert.equal(s.q0.pts, 80);
});
test('cup bracket graphic: cards fit the panel, both leagues, values fill the cards', async () => {
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true);
  for (const lg of ['men', 'women']) {
    const t = templateById(`cupbracket-${lg}`), r = bindCupBracket(store, lg);
    assert.equal(t.type, 'cupbracket'); assert.equal(r.n, 4);
    const sl = cbSlots(); assert.equal(Object.keys(sl).length, 8 + 4 + 3);
    for (const s of Object.values(sl)) assert.ok(s.cy - CB.card / 2 >= CB.y && s.cy + CB.card / 2 <= CB.y + CB.h, 'inside the panel');
    assert.ok(r.values['q0.name'].text && r.values['q0.logo'].src, lg); assert.equal(r.values['s0.name'].text, '');
    assert.equal(t.elements.find(e => e.id === 'panel').stroke, lg === 'men' ? '#00a651' : '#5f4991');
  }
});
test('cup bracket (owner 2026-12-31 tweaks): the official women\'s name, the quarter-final days, and the partner strip has a picture to tick on', async () => {
  const store = await loadStore(new Date('2026-12-18T10:00:00Z'), false, true);
  store.league('women').kupa.rounds[0].ties.forEach((t, i) => { [t.date, t.time] = [['2027-01-17', '18:00'], ['2027-01-16', '17:00'], ['2027-01-16', '17:00'], ['2027-01-19', '18:00']][i]; }); // the fixture has no days yet
  const w = bindCupBracket(store, 'women').values, m = bindCupBracket(store, 'men').values;
  assert.equal(w.title.text, 'TIPPMIX KILLIK LÁSZLÓ MAGYAR KUPA');
  assert.deepEqual([0, 1, 2, 3].map(k => w[`t${k}.when`].text), ['01.17. 18:00', '01.16. 17:00', '01.16. 17:00', '01.19. 18:00']);
  assert.deepEqual([0, 1, 2, 3].map(k => m[`t${k}.when`].text), ['', '', '', ''], 'men: the exact days are not known, nothing is invented');
  assert.match(m.title.text, /MAGYAR KUPA/);
  for (const v of [w, m]) { assert.ok(v.strip.src, 'the strip has its pictures, so the tick shows it'); assert.ok(v.strip.geom?.box, 'and its place under the panel'); }
});
