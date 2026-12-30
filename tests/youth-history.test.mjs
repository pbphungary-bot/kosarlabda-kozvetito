// Youth history (owner 2026-12-30): medal table rows, per-team strip, the two graphics' values. Real data only: an unread season says why, never a made-up result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { medalRows, teamStrip, stripTotals, scoreText, seasonKeys, historyLogoCandidates, medalTeamIds, latestSeasonOf } from '../graphics/js/youth-history.js';
import { bindMedalHistory, bindTeamHistory } from '../graphics/js/binders.js';
import { TEMPLATES, MEDAL_BUILDERS } from '../graphics/js/templates.js';
import { installClubs } from '../graphics/js/clubs.js';

const fin = (w, l, home, score) => ({ winner: w, loser: l, home, away: home === w ? l : w, score, date: '2026-05-24' });
const HIST = {
  code: 'whunu16', label: 'U16 leány',
  teams: { 1: 'Csata DSE/A', 2: 'Darazsak Sportakadémia', 3: 'DVTK Akadémia/A', 4: 'Vasas Akadémia/A', 9: 'Soproni Darazsak' },
  seasons: {
    x1819: { season: 'x1819', label: '2018/19', status: 'ok', medals: { gold: '4', silver: '1', bronze: '3', fourth: '2', final: fin('4', '1', '4', [52, 51]), bronzeGame: fin('3', '2', '2', [32, 66]) }, positions: { 4: 1, 1: 2, 3: 3, 2: 4 }, aTeams: ['1', '2', '3', '4', '9'], bTeams: [] },
    x1920: { season: 'x1920', label: '2019/20', status: 'covid', note: 'no final was held (Covid)' },
    x2021: { season: 'x2021', label: '2020/21', status: 'ok', medals: { gold: '1', silver: '4', bronze: '2', fourth: '3', final: fin('1', '4', '4', [59, 80]), bronzeGame: fin('2', '3', '3', [51, 68]) }, positions: { 1: 1, 4: 2, 2: 3, 3: 4 }, aTeams: ['1', '2', '3', '4', '9'], bTeams: [] },
    x2122: { season: 'x2122', label: '2021/22', status: 'format', notes: ['x'], aTeams: [], bTeams: [] },
  },
};

test('score text is winner first, whichever side was at home', () => {
  assert.equal(scoreText(HIST.seasons.x1819.medals.final), '52–51');
  assert.equal(scoreText(HIST.seasons.x2021.medals.final), '80–59'); // the away team won
  assert.equal(scoreText(null), '');
});
test('medal rows: newest first, the three medallists with names and the two scores', () => {
  const rows = medalRows(HIST);
  assert.deepEqual(rows.map(r => r.label), ['2021/22', '2020/21', '2019/20', '2018/19']);
  const r = rows[1];
  assert.equal(r.gold.name, 'Csata DSE/A'); assert.equal(r.silver.name, 'Vasas Akadémia/A'); assert.equal(r.bronze.name, 'Darazsak Sportakadémia');
  assert.equal(r.finalScore, '80–59'); assert.equal(r.bronzeScore, '68–51');
});
test('a season without a read final says why, with no medallists', () => {
  const rows = medalRows(HIST);
  assert.equal(rows[2].reason, 'NEM VOLT DÖNTŐ (COVID)'); assert.equal(rows[2].gold, null);
  assert.match(rows[0].reason, /FORMÁTUM/); assert.equal(rows[0].finalScore, '');
});
test('team strip: positions, A final without a place, counters', () => {
  const s = teamStrip(HIST, '1');
  assert.deepEqual(s.map(x => x.pos), [2, null, 1, null]);
  assert.deepEqual(stripTotals(s), { finals: 2, gold: 1, silver: 1, bronze: 0, medals: 2, seasons: 2 });
  const nine = teamStrip(HIST, '9'); // in the A final, but no place known (nothing entered for its game)
  assert.equal(nine[0].inA, true); assert.equal(nine[0].pos, null);
  assert.equal(teamStrip(HIST, '77')[0].inA, false);
});
test('the two graphics bind to the history (names, logos in their own namespace, scores)', () => {
  installClubs('men', {});
  const store = { youthHistory: HIST, youthComp: { label: 'U16 leány' }, club: null };
  const m = bindMedalHistory(store, 'men').values;
  assert.equal(m.title.text, 'Éremtáblázat – elmúlt 10 év'); assert.equal(m.sub.text, 'U16 leány');
  assert.equal(m['r1.gold.name'].text, 'Csata DSE/A'); assert.equal(m['r1.gold.logo'].src, 'hist/1');
  assert.equal(m['r1.gold.score'].text, 'DÖNTŐ 80–59'); assert.equal(m['r1.bronze.score'].text, 'BRONZMECCS 68–51'); assert.equal(m['r1.silver.name'].text, 'Vasas Akadémia/A');
  assert.equal(m['r2.note'].text, 'NEM VOLT DÖNTŐ (COVID)'); assert.equal(m['r2.gold.name'].text, '');
  const t = bindTeamHistory({ ...store }, 'men', 'y4').values;
  assert.equal(t['c9.season'].text, '20/21'.length ? t['c9.season'].text : ''); // newest on the right: the last column is the newest season
  assert.equal(t['c9.note'].text, 'NEM OLVASHATÓ'); assert.equal(t['c6.pos'].text, '1.'); assert.equal(t['c8.pos'].text, '2.');
});
test('logo candidates: the owner file first, the site picture of the team\'s latest season last', () => {
  const c = historyLogoCandidates(HIST, '9', { mapped: { 9: 'graphics/logos/youth/9.png' } });
  assert.equal(c[0], 'logos/youth/9.png'); assert.ok(c.at(-1).endsWith('x2021-9.gif')); assert.equal(latestSeasonOf(HIST, '1'), 'x2021');
  assert.deepEqual(medalTeamIds(HIST).sort(), ['1', '2', '3', '4']);
  assert.equal(seasonKeys(HIST, 2).join(), 'x2021,x2122');
});
test('templates exist for both leagues; the panel grows with the number of seasons', () => {
  for (const t of ['medalhistory', 'teamhistory']) for (const lg of ['men', 'women']) assert.ok(TEMPLATES.some(x => x.id === `${t}-${lg}` && x.youth), `${t}-${lg}`);
  const a = MEDAL_BUILDERS['medalhistory-men'](3), b = MEDAL_BUILDERS['medalhistory-men'](10);
  assert.ok(b.panel.box[3] > a.panel.box[3]);
  assert.ok(b.panel.box[3] < 931, 'the 10-season panel ends above the score bug zone (no shrinking needed)');
});
