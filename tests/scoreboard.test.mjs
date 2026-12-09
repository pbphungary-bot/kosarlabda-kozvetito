import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadStore } from './helpers.mjs';
import { decodeFeed, parseGame } from '../graphics/js/live.js';
import { CLUBS, clubAbbr } from '../graphics/js/clubs.js';
import { timeoutAllowance, halfPeriods, timeoutsLeft, teamFouls, periodText, teamCode, scoreMode } from '../graphics/js/scoreboard.js';
import { bindLiveScore } from '../graphics/js/binders.js';
import { liveScoreTemplate, SB, BUG, SB_COLORS } from '../graphics/js/templates.js';
import { normOnAir, OVERLAY_GRAPHICS } from '../graphics/js/overlay-params.js';

const raw = await readFile(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
const game = parseGame(decodeFeed(raw), 'whun_135563'), store = await loadStore();
const at = (period, extra = {}) => ({ ...game, finished: false, clock: { period, elapsed: 100, seconds: 0 }, ...extra });

test('Scoreboard: Hungarian timeout rules – 2 in the first half, 3 in the second, 1 per overtime; nothing carries over', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(timeoutAllowance), [2, 2, 3, 3, 1, 1]);
  assert.deepEqual(halfPeriods(2), [1, 2]); assert.deepEqual(halfPeriods(4), [3, 4]); assert.deepEqual(halfPeriods(6), [6]);
  const g = at(3, { timeoutsByPeriod: { home: [1, 1, 1], away: [] } });
  assert.deepEqual(timeoutsLeft(g, 'home'), { left: 2, allowance: 3 }, 'the two first-half timeouts do not count in the second half');
  assert.deepEqual(timeoutsLeft(at(2, { timeoutsByPeriod: { home: [1, 1], away: [] } }), 'home'), { left: 0, allowance: 2 });
  assert.deepEqual(timeoutsLeft(at(2, { timeoutsByPeriod: { home: [2, 0], away: [] } }), 'home'), { left: 0, allowance: 2 }, 'both of the first half used');
  assert.deepEqual(timeoutsLeft(at(5, { timeoutsByPeriod: { home: [1, 1, 1, 1, 0], away: [] } }), 'home'), { left: 1, allowance: 1 }, 'a new overtime has its own timeout');
  assert.equal(timeoutsLeft(at(4, { timeoutsByPeriod: { home: [0, 0, 3, 5], away: [] } }), 'home').left, 0, 'never below zero');
});
test('Scoreboard: team fouls of the current period, period text, no clock anywhere', () => {
  assert.equal(teamFouls(at(2, { foulsByPeriod: { home: [4, 2], away: [] } }), 'home'), 2); assert.equal(teamFouls(at(3, { foulsByPeriod: { home: [4, 2], away: [] } }), 'home'), 0, 'fouls start again in every period');
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(periodText), ['1ST', '2ND', '3RD', '4TH', 'OT', '2OT']);
  const t = liveScoreTemplate('women', {}); assert.ok(!t.elements.some(e => /clock|time/i.test(e.id)), 'the scoreboard has no clock');
  const cr = t.elements.find(e => e.id === 'credit'); assert.equal(cr.defaultText, 'AZ MTVA ENGEDÉLYÉVEL'); assert.ok(cr.y > SB.y + SB.h, 'the credit line stands UNDER the bar'); assert.ok(cr.y < 1075 && cr.size >= 18, 'inside the picture, small but readable'); assert.equal(cr.align, 'right'); assert.ok(cr.x <= SB.x + SB.w);
});
test("Scoreboard: the owner's codes for all 25 clubs", () => {
  const want = { bkgprimaszigetszentmiklos: 'BKG', csatattk: 'CSAT', dvtkhuntherm: 'DVTK', eltebeacujbuda: 'BEAC', sercounigyor: 'ETO', tarrkscszekszard: 'KSC', nkauniversitaspecs: 'NKA', sopronbasket: 'SOP', tfse: 'TFSE', vasasakademia: 'VAS', davidkornelka: 'CEG' };
  assert.deepEqual(Object.keys(CLUBS.women).sort(), Object.keys(want).sort()); for (const [id, c] of Object.entries(want)) assert.equal(clubAbbr('women', id), c, id);
  const men = { albafehervar: 'ALBA', atomermomuse: 'ASE', sopron: 'SKC', deac: 'DEAC', bphonved: 'HONV', kaposvar: 'KKK', falcokc: 'FALC', nkapecs: 'NKA', szedeak: 'SZEG', oroszlany: 'OSE', kormend: 'MTE', kecskemet: 'KECS', fot: 'FÓT', szolnok: 'OLAJ' };
  assert.deepEqual(Object.keys(CLUBS.men).sort(), Object.keys(men).sort(), 'every men\'s club has a code'); for (const [id, c] of Object.entries(men)) assert.equal(clubAbbr('men', id), c, id);
  assert.equal(clubAbbr('men', null, 'Valami KK'), 'VAL', 'an unlisted club: the first three letters');
  assert.equal(teamCode('women', game, 'home', ''), 'ETO'); assert.equal(teamCode('women', game, 'away', ''), 'CEG'); assert.equal(teamCode('women', game, 'home', ' abcde '), 'ABCD', "the commentator's own code (max 4)");
});
test('Scoreboard: it stands exactly in the small score bug place and the values are real', () => {
  assert.deepEqual([SB.x, SB.y, SB.x + SB.w], [1425, 958, 1875]); assert.ok(BUG.small.zone[0] <= SB.x && BUG.small.zone[1] <= SB.y, 'inside the small bug zone');
  const g = at(3, { foulsByPeriod: { home: [0, 0, 2], away: [0, 0, 5] }, timeoutsByPeriod: { home: [1, 0, 1], away: [] } }), v = bindLiveScore(store, 'women', g, {});
  assert.equal(v.period.text, '3RD'); assert.equal(v.scoreH.text, String(game.score.home)); assert.equal(v.scoreA.text, String(game.score.away)); assert.equal(v.nameH.text, 'ETO');
  assert.deepEqual([0, 1, 2, 3, 4].map(i => v[`fH${i}`].fill), [SB_COLORS.segOn, SB_COLORS.segOn, SB_COLORS.seg, SB_COLORS.seg, SB_COLORS.seg], 'two fouls: two yellow segments');
  assert.ok([0, 1, 2, 3, 4].every(i => v[`fA${i}`].fill === SB_COLORS.segBonus), 'the fifth foul: the bonus, all red');
  assert.deepEqual([0, 1, 2].map(i => v[`toH${i}`].fill), [SB_COLORS.to, SB_COLORS.to, SB_COLORS.toUsed], 'three in the second half, one taken in it: two left');
  assert.equal(bindLiveScore(store, 'women', at(5), {}).toH1.visible, false, 'overtime: one timeout dot only');
  assert.equal(bindLiveScore(store, 'women', game, { scoreNames: { home: 'sop' } }).nameH.text, 'SOP');
  assert.deepEqual(bindLiveScore(store, 'women', null, {}).mark.src, 'partner/hunbasket-mark');
});
test('Scoreboard: name modes and the saved settings', () => {
  const el = (t, id) => t.elements.find(e => e.id === id);
  assert.ok(el(liveScoreTemplate('men', {}), 'nameH') && el(liveScoreTemplate('men', {}), 'logoH'), 'by default: logo + short name'); assert.ok(el(liveScoreTemplate('men', { mode: 'name' }), 'nameH') && !el(liveScoreTemplate('men', { mode: 'name' }), 'logoH')); assert.ok(!el(liveScoreTemplate('men', { mode: 'logo' }), 'nameH') && el(liveScoreTemplate('men', { mode: 'logo' }), 'logoH'));
  assert.equal(scoreMode('x'), 'both'); assert.ok(OVERLAY_GRAPHICS.livescore);
  const n = normOnAir({ graphic: 'livescore', scoreMode: 'name', scoreNames: { home: ' so<p>x ', away: '' } }).live; assert.equal(n.scoreMode, 'name'); assert.equal(normOnAir({ graphic: 'livescore', scoreMode: 'both' }).live.scoreMode, undefined, 'logo + name is the default, not stored'); assert.deepEqual(n.scoreNames, { home: 'SOPX' }, 'letters / digits only, max 4');
});
