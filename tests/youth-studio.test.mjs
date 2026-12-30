// The youth entry of the studio (owner 2026-12-30): one youth competition as a "league" of the NB I/A studio, on the COMPLETE 2025/26 finals (frozen fixtures).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLUBS, clubId, installClubs, club } from '../graphics/js/clubs.js';
import { Store } from '../graphics/js/data.js';
import { buildYouth, clubKey } from '../graphics/js/youth-adapter.js';
import { bindIntro, bindNextMatch } from '../graphics/js/binders.js';
import { TEMPLATES } from '../graphics/js/templates.js';

const comp = { code: 'whunu16', label: 'U16 leány', name: 'Nemzeti Kadett Bajnokság (leány)', ageGroup: 'U16', gender: 'girls', color: '#df1f91' };
const doc = JSON.parse(readFileSync(new URL('./fixtures/youth/x2526/youth_whunu16.json', import.meta.url)));
const nbWomen = { ...CLUBS.women }, nbMen = { ...CLUBS.men };

function youthStore() {
  const b = buildYouth(doc, comp);
  installClubs('women', b.clubs); installClubs('men', {});
  return { b, store: new Store({ women: { fixtures: b.files.fixtures, standings: b.files.standings, referees: b.files.referees }, men: {}, errors: [] }, new Date('2026-12-30T10:00:00Z')) };
}
const restore = () => { installClubs('women', nbWomen); installClubs('men', nbMen); };

test('every team of the competition becomes a club of the slot; names resolve to the right team id, an NB I/A name variant never does', () => {
  const { b, store } = youthStore();
  try {
    assert.equal(Object.keys(CLUBS.women).length, Object.keys(doc.teams).length);
    assert.equal(clubId('women', 'Csata DSE/A'), clubKey(Object.entries(doc.teams).find(([, t]) => t.name === 'Csata DSE/A')[0]));
    assert.equal(clubId('women', 'ETO Basket'), null, 'an NB I/A club name is not a youth team'); // ETO Basket is not in this competition (ex UNI Győr is)
    assert.equal(store.unresolved.length, 0, 'every game team resolves');
    assert.ok(b.files.fixtures.matches.length > 300);
  } finally { restore(); }
});

test('Intro of a final game: round = bracket name, venue from the page, rank = group + place, whole-season record; no strip', () => {
  const { store } = youthStore();
  try {
    const fin = store.allFixtures('women').filter(m => m.round === 'Döntő').at(-1);
    assert.ok(fin && fin.score);
    const v = bindIntro(store, 'women', fin);
    assert.equal(v.title1.text, 'NEMZETI KADETT BAJNOKSÁG (LEÁNY)');
    assert.equal(v.title2.text, 'U16 leány 2025/26');
    assert.match(v.round.text, /^Döntő - 2026\.05\.24\./);
    assert.match(v.venue.text, /DVTK/);
    assert.match(v['home.rank'].text, /^\(Piros csoport 1\. hely - 23-0\)$/);
    assert.equal(v.strip.visible, false);
    const n = bindNextMatch(store, 'women', fin);
    assert.equal(n.phase.text, 'Döntő');
  } finally { restore(); }
});

test('youth templates: an Intro with the title lines and a Következik with a phase line exist for both slots; the NB I/A ones are untouched', () => {
  for (const lg of ['men', 'women']) {
    const yi = TEMPLATES.find(t => t.id === `youthintro-${lg}`), yn = TEMPLATES.find(t => t.id === `nextmatchyouth-${lg}`);
    assert.ok(yi?.youth && ['title1', 'title2', 'panel'].every(id => yi.elements.some(e => e.id === id)));
    assert.ok(yn?.youth && yn.elements.some(e => e.id === 'phase') && !yn.elements.some(e => e.id === 'strip'));
    assert.ok(!TEMPLATES.find(t => t.id === `intro-${lg}`).youth && !TEMPLATES.find(t => t.id === `nextmatch-${lg}`).elements.some(e => e.id === 'phase'));
  }
});

import { seasonRecord } from '../graphics/js/youth-data.js';
import { teamSeason, playerRows, statsFiles } from '../graphics/js/youth-adapter.js';
const stats = JSON.parse(readFileSync(new URL('./fixtures/youth/x2526/youth_stats_whunu16.json', import.meta.url)));

test('team season from the TOTALS of the phases: per game = total / games, percentages from the summed makes / attempts', () => {
  const id = Object.entries(doc.teams).find(([, t]) => t.name === 'Csata DSE/A')[0], e = stats.teams[id];
  const s = teamSeason(doc, id, e), rec = seasonRecord(doc, id);
  assert.equal(s.games, rec.played);
  assert.equal(s.ppg, Math.round((rec.scored / rec.played) * 10) / 10, 'the points of the statistics = the scores of the games');
  assert.equal(s.opp_ppg, Math.round((rec.conceded / rec.played) * 10) / 10);
  const t = s.totals;
  assert.equal(s.fg3_pct, Math.round((t.far_s / t.far_k) * 1000) / 10);
  assert.equal(s.fg2_pct, Math.round(((t.c_s + t.mid_s) / (t.c_k + t.mid_k)) * 1000) / 10);
  assert.ok(e.phases.length >= 2 && t.p === e.phases.reduce((a, p) => a + p.team.p, 0));
});

test('player rows: games, starts, per-game averages in the studio columns; one row per player over all phases', () => {
  const id = Object.entries(doc.teams).find(([, t]) => t.name === 'Csata DSE/A')[0], e = stats.teams[id];
  const rows = playerRows(e), ids = new Set(e.phases.flatMap(p => p.players.map(r => r.id)));
  assert.equal(rows.length, [...ids].filter(i => e.phases.reduce((a, p) => a + (p.players.find(r => r.id === i)?.m || 0), 0) > 0).length);
  const top = rows[0];
  assert.ok(Number(top[4]) >= Number(rows[rows.length - 1][4]), 'sorted by points');
  const sumP = e.phases.reduce((a, p) => a + p.players.filter(r => r.name === top[1]).reduce((b, r) => b + r.p, 0), 0), g = e.phases.reduce((a, p) => a + p.players.filter(r => r.name === top[1]).reduce((b, r) => b + r.m, 0), 0);
  assert.equal(top[4], String(Math.round((sumP / g) * 10) / 10));
  assert.equal(top[2], String(g));
});

test('the studio reads the statistics, squads and the final referees of a youth competition', () => {
  const b = buildYouth(doc, comp, stats), sf = statsFiles(doc, stats, comp);
  installClubs('women', b.clubs); installClubs('men', {});
  try {
    const store = new Store({ women: { fixtures: b.files.fixtures, standings: b.files.standings, referees: b.files.referees, teamStats: b.files.teamStats, players: b.files.players, teamPages: b.files.teamPages }, men: {}, errors: [] }, new Date('2026-12-30T10:00:00Z'));
    assert.equal(store.unresolved.length, 0);
    const id = clubId('women', 'Csata DSE/A');
    assert.ok(store.stat('women', id, 'ppg') > 60, 'team stat');
    assert.ok(store.players('women', id).players.length >= 10, 'player table');
    assert.ok(store.teamPage('women', id) && sf.teamPages.teams.length === 8, 'the eight qualified teams only');
  } finally { restore(); }
});

test('a squad whose numbers are all the site default (the same on every player) has no numbers; real numbers stay', () => {
  const mk = nums => ({ teams: { 1: { name: 'A', phases: [], squad: nums.map((n, i) => ({ number: n, name: `P${i}`, id: String(i) })) } } });
  const roster = nums => statsFiles(doc, mk(nums), comp).teamPages.teams[0].roster.map(p => p.number);
  assert.deepEqual(roster(['0', '0', '0']), [null, null, null]);
  assert.deepEqual(roster(['4', '0', '7']), ['4', '0', '7']);
});

import { qualifiedIds } from '../graphics/js/youth-adapter.js';
test('only the teams qualified for sure are flagged as pickable; the other teams stay in the club table as opponents', () => {
  const q = new Set(qualifiedIds(doc)), b = buildYouth(doc, comp);
  assert.equal(q.size, 8, 'the Döntő page lists the eight');
  const flagged = Object.entries(b.clubs).filter(([, c]) => c.finalist).map(([k]) => k.replace(/^y/, ''));
  assert.deepEqual(flagged.sort(), [...q].sort());
  assert.ok(Object.keys(b.clubs).length > 8, 'opponents are still there (their names resolve in the games)');
});

import { existsSync } from 'node:fs';
test('a youth club with the SAME crest as a senior NB I/A club uses the senior (transparent, outlined) file', () => {
  const L = JSON.parse(readFileSync(new URL('../data/youth_logos.json', import.meta.url)));
  for (const k of ['beac', 'dvtk', 'honved', 'kormend', 'szedeak', 'szekszard', 'vasas_boys']) {
    assert.match(L.clubs[k].file, /^graphics\/logos\/(men|women)\/[\w-]+\.png$/, k);
    assert.ok(existsSync(new URL('../' + L.clubs[k].file, import.meta.url)), k);
    assert.ok(Object.values(L.mapped).includes(L.clubs[k].file), `${k} is used by at least one team id`);
  }
  assert.match(L.clubs.nkapecs.file, /youth\/clubs/, 'a different crest design stays the youth file');
});

import { bindSeasonResults, seasonGames } from '../graphics/js/binders.js';
import { seasonLayout } from '../graphics/js/templates.js';
test('season graphic: whole-season record, the record against the other final-eight teams, every game by phase', () => {
  const b = buildYouth(doc, comp);
  installClubs('women', b.clubs); installClubs('men', {});
  try {
    const store = new Store({ women: { fixtures: b.files.fixtures, standings: b.files.standings, referees: b.files.referees }, men: {}, errors: [] }, new Date('2026-12-30T10:00:00Z'));
    const id = clubId('women', 'Csata DSE/A'), tid = id.replace(/^y/, ''), rec = seasonRecord(doc, tid);
    const phases = seasonGames(store, 'women', id), n = phases.reduce((a, p) => a + p.games.length, 0);
    assert.equal(n, rec.played, 'every played game of the season, once');
    assert.deepEqual(phases.map(p => p.name).slice(-1), ['Döntő'], 'the final tournament is the last column');
    const { values } = bindSeasonResults(store, 'women', id);
    assert.equal(values['rec.val'].text, `${rec.wins}–${rec.losses}`);
    assert.match(values['fe.val'].text, /^\d+–\d+$/, 'eight teams are known → the record against them');
    assert.equal(values.qual.text, 'Piros csoport 1. hely');
    const first = values['p0.r0.score'];
    assert.ok(first.color === '#1fbf1b' || first.color === '#ef4036');
    const L = seasonLayout(phases);
    assert.ok(L.n === phases.length && L.rows === Math.max(...phases.map(p => p.games.length)) && L.rowH >= 30);
    // before the eight are known the field is not invented
    const store2 = new Store({ women: { fixtures: { ...b.files.fixtures, matches: b.files.fixtures.matches }, standings: b.files.standings, referees: b.files.referees }, men: {}, errors: [] });
    for (const c of Object.values(CLUBS.women)) c.finalist = false;
    assert.equal(bindSeasonResults(store2, 'women', id).values['fe.val'].text, 'MÉG NEM ISMERT');
  } finally { restore(); }
});
