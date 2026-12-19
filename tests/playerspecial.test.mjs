import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Store } from '../graphics/js/data.js';
import { bindPlayerSpecial } from '../graphics/js/binders.js';
import { templateById } from '../graphics/js/templates.js';

import { DATA_DIR, ROOT } from './helpers.mjs';
const read = f => readFile(`${ROOT}/${DATA_DIR}/${f}`, 'utf8').then(JSON.parse);
const raw = { men: { players: await read('player_stats_men.json') }, women: { players: await read('player_stats_women.json') } };
const store = new Store(raw, new Date('2026-11-21T12:00:00Z'));

test('player special: name and current-season column come from the data, other columns stay empty', () => {
  const t = templateById('playerspecial-men');
  const v = bindPlayerSpecial(store, 'men', 'falcokc', undefined, t);
  assert.ok(v.title.text && v.title.text !== '—');
  assert.match(v['r0.c3'].text, /^\d+\.\d$/);
  assert.equal(v['r0.c1'].text, '');
  assert.equal(v['r0.c2'].text, '');
  assert.equal(v.subtitle.text, '');
  assert.match(v.h3.text, /^\d+ idei\nmeccs$/);
  assert.equal(v['r1.label'].text, '3P%');
});

test('player special (women): shooting row is made/attempted with a small percentage', () => {
  const t = templateById('playerspecial-women');
  const v = bindPlayerSpecial(store, 'women', 'dvtkhuntherm', undefined, t);
  const x = v['r1.c2'];
  assert.match(x.runs[0].text, /^\d+\.\d\/\d+\.\d$/);
  assert.match(x.runs[1].text, /^\(\d+\.\d%\)$/);
  assert.equal(x.runs[1].size, 40);
});

import { psBuild, psNormalize } from '../graphics/js/templates.js';
test('player special: layering puts the photo between the groups; the photo never exceeds the panel inside the outline', () => {
  const base = templateById('playerspecial-men');
  const ids = t => t.elements.map(e => e.id);
  const front = psBuild(base, { front: {} });
  assert.ok(ids(front).indexOf('photo') < ids(front).indexOf('title'), 'default: photo behind all text');
  const mixed = psBuild(base, { front: { c1: false } });
  assert.ok(ids(mixed).indexOf('r0.c1') < ids(mixed).indexOf('photo'), 'c1 numbers behind the photo');
  assert.ok(ids(mixed).indexOf('photo') < ids(mixed).indexOf('r0.c2'), 'c2 numbers in front of it');
  const [, y0, , y1] = base.inner.box;
  assert.equal(base.elements.find(e => e.id === 'photo').box[3], y1 - y0, 'as tall as the inside of the outline');
  assert.equal(psBuild(base, { photoH: 5000 }).elements.find(e => e.id === 'photo').box[3], y1 - y0);
});
test('player special: configuration is normalised', () => {
  const c = psNormalize('women', { cols: 99, rows: ['nope'], labelAfter: 9, auto: -3 });
  assert.equal(c.cols, 4); assert.equal(c.labelAfter, 4); assert.equal(c.auto, 0); assert.equal(c.rows.length, 1);
});

test('player special: font sizes are adjustable (group settings and every text has size fields)', () => {
  const base = templateById('playerspecial-men');
  const t = psBuild(base, { fsRows: 70, fsHeaders: 30, fsTitle: 90, fsSub: 36 });
  assert.equal(t.elements.find(e => e.id === 'r0.c1').size, 70);
  assert.equal(t.elements.find(e => e.id === 'r2.label').size, 70);
  assert.equal(t.elements.find(e => e.id === 'h1').size, 30);
  assert.equal(t.elements.find(e => e.id === 'title').size, 90);
  assert.equal(t.elements.find(e => e.id === 'subtitle').size, 36);
  assert.ok(t.elements.filter(e => e.type === 'text').every(e => e.adjust));
});

import { lastGamesMap, careerMap, playerIdFor, seasonRowMap, pageSeason, pageSeasons, seasonByLabel } from '../graphics/js/binders.js';
const sample = JSON.parse(await readFile(`${ROOT}/tests/fixtures/player-page-sample.json`, 'utf8'));
test('player page data: last N games and career averages are computed from the real page, percentages from the sums', () => {
  const l = lastGamesMap(sample, 3);
  const g = sample.gamelog.slice(-3);
  const pts = g.map(x => +x.stats[1]);
  assert.equal(l['M.'], '3');
  assert.ok(Math.abs(+l['P.'] - pts.reduce((a, b) => a + b, 0) / 3) < 1e-9);
  const s2 = g.reduce((a, x) => a + +x.stats[3], 0), k2 = g.reduce((a, x) => a + +x.stats[4], 0);
  assert.ok(Math.abs(+l['2P %'] - 100 * s2 / k2) < 1e-9);
  assert.equal(lastGamesMap({ gamelog: [] }, 5), null); // nothing is invented
  const c = careerMap(sample);
  assert.equal(c.map['P.'], '15.6');
  assert.deepEqual(c.seasons, ['2026/2027']);
});
test('player page: the studio finds the Hunbasket player id from the name in the statistics list', async () => {
  const store = new Store({ men: {}, women: { teamPages: JSON.parse(await readFile(`${ROOT}/${DATA_DIR}/team_pages_women.json`, 'utf8')) }, errors: [] }, new Date('2026-11-21T20:00:00Z'));
  assert.equal(playerIdFor(store, 'women', 'eltebeacujbuda', 'Fisher Malia'), 'B152349');
  assert.equal(playerIdFor(store, 'women', 'eltebeacujbuda', 'Nincs Ilyen'), null);
});

test('player special (owner 2026-12-10): season rows of the career table by distance from the page season; nothing is invented', () => {
  const avg = pts => Array.from({ length: 24 }, (_, i) => (i === 2 ? String(pts) : '1'));
  const page = { url: 'https://hunbasket.hu/jatekos/x2627/hun/A1/x', career: {
    regular: [{ label: '2026/2027', average: avg(10) }, { label: '2025/2026', average: avg(8) }],
    summary: [{ label: '2026/2027', average: avg(11) }, { label: '2025/2026', average: avg(9) }] } };
  assert.equal(pageSeason(page), '2026/2027');
  assert.equal(seasonRowMap(page, 'regular', 1).map['P.'], '8');
  assert.equal(seasonRowMap(page, 'summary', 0).map['P.'], '11');
  assert.equal(seasonRowMap(page, 'regular', 2), null);
  assert.equal(seasonRowMap({ career: page.career }, 'regular', 0), null);
});
test('player special: config keeps one N per column and knows the new sources', async () => {
  const { psNormalize } = await import('../graphics/js/templates.js');
  const c = psNormalize('men', { cols: 3, colSrc: ['last', 'prev', 'last'], colN: [2, 0, 7] });
  assert.deepEqual(c.colSrc, ['last', 'prev', 'last']);
  assert.equal(c.colN[0], 2); assert.equal(c.colN[2], 7); assert.ok(c.colN[1] >= 1);
  assert.equal(psNormalize('men', { cols: 2, colSrc: ['bogus', 'seasonAll'] }).colSrc[0], 'manual');
});

test('player special (owner 2026-12-16): a column can show games X–Y in playing order', async () => {
  const { psNormalize } = await import('../graphics/js/templates.js');
  const c = psNormalize('men', { cols: 2, colSrc: ['range', 'last'], colFrom: [3, 0], colTo: [8, 0] });
  assert.equal(c.colSrc[0], 'range'); assert.equal(c.colFrom[0], 3); assert.equal(c.colTo[0], 8);
  assert.ok(c.colFrom[1] >= 1 && c.colTo[1] >= 1);
});

test('player special (owner 2026-12-19): a column can show only the games the team won or lost – decided from the real score, not the collector flags', async () => {
  const { psNormalize } = await import('../graphics/js/templates.js');
  const { resultGamesMap, gameWon } = await import('../graphics/js/binders.js');
  assert.deepEqual(psNormalize('men', { cols: 2, colSrc: ['wins', 'losses'] }).colSrc, ['wins', 'losses']);
  const fx = [
    { url: 'u1', status: 'finished', home: 'Alpha', away: 'Beta', homeId: 'a', awayId: 'b', score: { home: 90, away: 80 } },
    { url: 'u2', status: 'finished', home: 'Beta', away: 'Alpha', homeId: 'b', awayId: 'a', score: { home: 70, away: 75 } },
    { url: 'u3', status: 'finished', home: 'Gamma', away: 'Beta', homeId: 'c', awayId: 'b', score: { home: 60, away: 50 } },
  ];
  const row = (url, opponent, pts) => ({ game_url: url, opponent, win: true, loss: false, stats: Array.from({ length: 23 }, (_, i) => (i === 1 ? String(pts) : '1')) }); // the broken flags say "win" everywhere
  // the player plays for Beta: loses u1 (80–90 away), loses u2 (home 70–75), wins nothing; u3 he plays for Beta away and loses too
  const page = { gamelog: [row('u1', 'Alpha', 20), row('u2', 'Alpha', 10), row('u3', 'Gamma', 6), row('uX', 'Alpha', 99)] };
  assert.equal(gameWon(page.gamelog[0], fx, 'b'), false); assert.equal(gameWon(page.gamelog[3], fx, 'b'), null, 'a game missing from the schedule is not counted');
  assert.equal(resultGamesMap(page, true, fx, 'b'), null, 'no won game: nothing invented');
  const lost = resultGamesMap(page, false, fx, 'b'); assert.equal(lost['M.'], '3'); assert.equal(+lost['P.'], 12);
  const page2 = { gamelog: [row('u1', 'Beta', 30), row('u2', 'Beta', 10)] }; // the player plays for Alpha: wins both
  assert.equal(resultGamesMap(page2, true, fx, 'a')['M.'], '2'); assert.equal(resultGamesMap(page2, false, fx, 'a'), null);
});

test('player special (owner 2026-12-11): every season of the player page can be picked by hand, regular season or all series', async () => {
  const avg = pts => Array.from({ length: 24 }, (_, i) => (i === 2 ? String(pts) : '1'));
  const page = { url: 'https://hunbasket.hu/jatekos/x2627/hun/A1/x', career: {
    regular: [{ label: '2026/2027', average: avg(10) }, { label: '2023/2024', average: avg(7) }, { label: '3 szezon', average: avg(5) }],
    summary: [{ label: '2026/2027', average: avg(11) }, { label: '2024/2025', average: avg(9) }, { label: 'Összesítés', average: avg(8) }] } };
  assert.deepEqual(pageSeasons(page), ['2026/2027', '2024/2025', '2023/2024']);
  assert.equal(seasonByLabel(page, 'regular', '2023/2024').map['P.'], '7');
  assert.equal(seasonByLabel(page, 'summary', '2024/2025').map['P.'], '9');
  assert.equal(seasonByLabel(page, 'regular', '2024/2025'), null, 'a season missing from that table is not invented');
  const { psNormalize } = await import('../graphics/js/templates.js');
  const c = psNormalize('men', { cols: 2, colSrc: ['pick', 'pickAll'], colSeason: ['2023/2024', 'junk'] });
  assert.deepEqual(c.colSrc, ['pick', 'pickAll']);
  assert.deepEqual(c.colSeason, ['2023/2024', '']);
});
