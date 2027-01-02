// End-to-end test of the studio UI in Chromium (pre-installed Playwright).
// Run: node tests/e2e.mjs [outDir]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT, DATA_DIR, FIXED_NOW } from './helpers.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(ROOT, 'tests/output/e2e');
mkdirSync(out, { recursive: true });
const port = 8890 + Math.floor(Math.random() * 100);
const server = spawn('python3', [path.join(ROOT, 'tools/serve.py'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE_STATE_FILE: path.join(os.tmpdir(), `nbia-live-state-${process.pid}.json`), LIVE_CONFIG_FILE: path.join(os.tmpdir(), `nbia-live-config-${process.pid}.json`), LIVE_SCOREBOARD_FILE: path.join(os.tmpdir(), `nbia-live-scoreboard-${process.pid}.json`), LIVE_DOCKS_FILE: path.join(os.tmpdir(), `nbia-live-docks-${process.pid}.json`), LIVE_ADMIN_KEY: 'e2e-admin-key', LIVE_NO_GIT_FETCH: '1', LIVE_UPDATE_DRYRUN: '1' } }); // the builder's on-air choices go to a temp file, never to the real one
for (let i = 0; i < 60; i++) { try { await (await fetch(`http://127.0.0.1:${port}/`, { headers: { connection: 'close' } })).arrayBuffer(); break; } catch { await new Promise(r => setTimeout(r, 100)); } } // wait until the server answers
const URL = `http://127.0.0.1:${port}`;

function pngInfo(buf) {
  assert.equal(buf.toString('ascii', 1, 4), 'PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}

/** Selects the panel (frame) in the layout editor by clicking a spot of its edge that no other element covers; retries while the overlay settles. */
async function selectPanel(page) {
  await page.waitForSelector('.hit[data-id="panel"]', { timeout: 15000 });
  for (let attempt = 0; attempt < 6; attempt++) {
    const hit = await page.$('.hit[data-id="panel"]'); await hit.scrollIntoViewIfNeeded();
    const bb = await hit.boundingBox();
    const vp = page.viewportSize();
    const pts = [];
    for (let f = 0.06; f < 0.95; f += 0.03) pts.push([bb.x + bb.width * f, bb.y + bb.height - 4], [bb.x + bb.width * f, bb.y + 4]);
    for (let f = 0.06; f < 0.95; f += 0.03) pts.push([bb.x + 4, bb.y + bb.height * f], [bb.x + bb.width - 4, bb.y + bb.height * f]);
    for (const [x, y] of pts) {
      if (x < 0 || y < 0 || x > vp.width || y > vp.height) continue;
      if (await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.dataset?.id === 'panel', [x, y])) { await page.mouse.click(x, y); return true; }
    }
    await page.waitForTimeout(400);
  }
  return false;
}

const results = [];
// Filter: `node tests/e2e.mjs [outDir] --only "<regex>"` runs only the checks whose name matches (the shared setup still runs);
// `--list` prints every check name and runs none. tests/e2e-parallel.mjs uses both to run the suite in several processes.
const argv = process.argv.slice(2);
const onlyIdx = argv.indexOf('--only'), only = onlyIdx >= 0 ? new RegExp(argv[onlyIdx + 1]) : null, listOnly = argv.includes('--list');
const names = [];
const check = (name, fn) => {
  names.push(name);
  if (listOnly || (only && !only.test(name))) return Promise.resolve();
  return fn().then(() => results.push(['ok', name]), e => { results.push(["FAIL", name, e.message + (process.env.E2E_STACK ? "\n" + e.stack : "")]); });
};

/** Frozen data + clock for every browser context (see helpers.mjs); the cup feed stays empty, the cup tests bring their own games. */
async function hermetic(c) {
  await c.route(/\/data\/[a-z0-9_]+\.json/, r => {
    const file = path.join(ROOT, DATA_DIR, new globalThis.URL(r.request().url()).pathname.split('/').pop());
    return r.fulfill({ contentType: 'application/json', body: readFileSync(file) });
  });
  await c.route(/\/data\/magyar_kupa_[a-z]+\.json/, r => r.fulfill({ contentType: 'application/json', body: '{"updated_at":null,"rounds":[]}' })); // the hand-kept Magyar Kupa draw would add upcoming cup rows to the Menetrend of the frozen data (it has its own unit tests)
  await c.route(/\/data\/cups_[a-z]+\.json/, r => r.fulfill({ contentType: 'application/json', body: '{"updated_at":null,"games":[]}' }));
  // the referee-change alert of the admin link reads the LIVE collector file (data/referee_changes.json): a real change on the day pushes the control page's layout down and broke six builder checks (2026-12-15), so every context starts with none; the alert test brings its own
  await c.route(u => u.pathname === '/referee-changes', r => r.fulfill({ contentType: 'application/json', body: '{"updated_at":null,"changes":[]}' }));
  if (FIXED_NOW) await c.clock.setFixedTime(new Date(FIXED_NOW));
  // the score bug fit moves / shrinks big graphics: the frame / layout mechanics tests run with it switched off (the score bug tests choose their own setting)
  await c.addInitScript(() => { try { if (localStorage.getItem('nbia.studio.bug.v1') === null) localStorage.setItem('nbia.studio.bug.v1', '"off"'); } catch { /* storage unavailable */ } });
  // the redesigned control page (live.html, 2026-12-11) folds the owner box and the technical settings away: these old checks drive controls inside them, so the folds are opened here (the fold itself is covered by the "control page" checks)
  await c.addInitScript(() => { addEventListener('DOMContentLoaded', () => { if (!/\/live\.html$/.test(location.pathname)) return; const open = () => document.querySelectorAll('details.tech:not([open]), #defaultsBox:not([open])').forEach(d => { d.open = true; }); open(); new MutationObserver(open).observe(document.body, { childList: true, subtree: true }); }); });
  return c;
}

const browser = await chromium.launch();
try {
  const ctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  // the live European-games feed changes daily; the cup tests bring their own games (an empty feed is served)
  await page.goto(`${URL}/graphics/index.html`);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });

  await check('fonts loaded (League Gothic regular + italic)', async () => {
    const ok = await page.evaluate(() => window.__studio.fontsOk() && document.fonts.check('40px "League Gothic Studio"') && document.fonts.check('40px "League Gothic Studio Italic"'));
    assert.ok(ok);
  });

  for (const lg of ['men', 'women']) {
    await page.click(`.league-toggle button[data-league="${lg}"]`);
    await page.waitForTimeout(400);
    const ids = await page.$$eval('#templateList button', bs => bs.map(b => b.dataset.id));
    await check(`${lg}: 22 templates offered (the 3 cup graphics live in the Magyar Kupa tab), all of this league`, async () => {
      assert.equal(ids.length, 22); assert.ok(!ids.some(id => /^cup/.test(id)), 'no cup graphic in the NB I/A tabs');
      assert.ok(ids.every(id => id.endsWith('-' + lg)));
    });
    for (const id of ids) {
      await page.click(`#templateList button[data-id="${id}"]`);
      await page.waitForTimeout(350);
      await check(`${id}: export PNG 1920x1080 with alpha`, async () => {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
        const file = path.join(out, `${id}.png`);
        await dl.saveAs(file);
        const info = pngInfo(readFileSync(file));
        assert.equal(info.width, 1920); assert.equal(info.height, 1080);
        assert.equal(info.colorType, 6, 'RGBA');
        assert.match(dl.suggestedFilename(), /^(Ferfi|Noi)_.*\.png$/);
      });
      await check(`${id}: deterministic render`, async () => {
        const [a, b] = await page.evaluate(async () => {
          const c = document.getElementById('canvas');
          const x = c.toDataURL(); await window.__studio.render(); return [x, c.toDataURL()];
        });
        assert.equal(a, b);
      });
    }
  }

  // overrides on the men intro: long Hungarian name, venue memory, visibility, colour
  await page.click('.league-toggle button[data-league="men"]');
  await page.click('#templateList button[data-id="intro-men"]');
  await page.waitForTimeout(300);
  await check('override: long Hungarian team name shrinks / wraps but never overflows', async () => {
    const f = page.locator('.field[data-id="home.name"] textarea');
    await f.fill('Falco-Vulcano Energia KC Szombathely');
    await page.waitForTimeout(300);
    const rep = await page.evaluate(() => window.__studio.report());
    assert.ok(!rep.overflow.includes('home.name'));
    const v = await page.evaluate(() => window.__studio.current().values['home.name']);
    assert.equal(v.text, 'Falco-Vulcano Energia KC Szombathely');
    await page.screenshot({ path: path.join(out, 'override-longname.png') });
  });
  await check('override: venue typed once is remembered for the home team', async () => {
    const f = page.locator('.field[data-id="venue"] input.txt');
    await f.fill('Messzi István Sportcsarnok');
    await f.dispatchEvent('change');
    await page.waitForTimeout(200);
    const venues = await page.evaluate(() => JSON.parse(localStorage.getItem('nbia.studio.venues.v1')));
    assert.ok(Object.values(venues).includes('Messzi István Sportcsarnok'));
  });
  await check('intro: position + record line is shown by default and can be switched off and on', async () => {
    const vis = () => page.evaluate(() => window.__studio.current().values['home.rank']);
    let v = await vis();
    assert.notEqual(v.visible, false, 'visible by default');
    assert.match(v.text, /^\(\d+\. hely - \d+-\d+\)$/);
    await page.locator('.field[data-id="home.rank"] input.vis').uncheck();
    await page.waitForTimeout(250);
    assert.equal((await vis()).visible, false);
    await page.locator('.field[data-id="home.rank"] input.vis').check();
    await page.waitForTimeout(250);
    assert.equal((await vis()).visible, true);
  });
  await check('override: colour change applies', async () => {
    await page.locator('.field[data-id="venue"] select.color').selectOption('#1fbf1b');
    await page.waitForTimeout(250);
    const v = await page.evaluate(() => window.__studio.current().values.venue);
    assert.equal(v.color, '#1fbf1b');
  });
  await check('presets: save, change, load restores overrides', async () => {
    const saved = await page.evaluate(() => window.__studio.current().values['home.name'].text); // whatever team the block started with (the checks may be split across processes)
    await page.fill('#presetName', 'E2E intro');
    await page.click('#savePreset');
    await page.locator('.field[data-id="home.name"] textarea').fill('Valami Más');
    await page.waitForTimeout(200);
    await page.click('#presetList button[data-load="0"]');
    await page.waitForTimeout(500);
    const v = await page.evaluate(() => window.__studio.current().values['home.name']);
    assert.equal(v.text, saved);
    await page.screenshot({ path: path.join(out, 'ui-intro-overrides.png') });
  });
  await check('missing data is flagged in the editor (referees) and manual entry clears the flag', async () => {
    await page.click('#templateList button[data-id="referees-men"]');
    await page.waitForTimeout(300);
    await page.check('#showPast');
    await page.check('#showOpen');
    await page.waitForTimeout(300);
    // a game whose referees are not published yet
    const open = await page.evaluate(() => { const s = window.__studio.store; return s.league('men').fixtures.find(m => !s.matchStaff('men', m)?.referees?.length).url; });
    await page.selectOption('#matchSel', open);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.field.missing').count(), 4);
    await page.locator('.field[data-id="ref1"] input.txt').fill('Goda László');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.field.missing').count(), 3);
  });
  await check('women: stale data warning is shown with the update times', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="results-women"]');
    await page.waitForTimeout(400);
    const txt = await page.locator('#notices').innerText();
    assert.match(txt, /Régi adat/);
    const fresh = await page.locator('#freshness .stale').count();
    assert.ok(fresh >= 1);
    await page.screenshot({ path: path.join(out, 'ui-results-women.png') });
  });
  await check('teamstats: all players of the team are shown (no 13-row limit), rows get tighter above the design\'s rows, selection can be changed', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="teamstats-men"]');
    await page.waitForTimeout(300);
    await page.selectOption('#teamSel', 'kecskemet');
    await page.waitForFunction(() => document.querySelectorAll('.players input[type=checkbox]').length > 0, null, { timeout: 15000 });
    const total = await page.locator('.players input[type=checkbox]').count();
    assert.ok(total > 13, `Kecskemét has more players than the design's 13 rows (${total})`);
    assert.equal(await page.locator('.players input[type=checkbox]:checked').count(), Math.min(total, 20), 'default: every player of the team is shown');
    await page.waitForFunction(() => window.__studio.current().values?.['r13.name']?.text, null, { timeout: 15000 }); // the 14th row exists and is filled
    await page.uncheck('.players input[type=checkbox] >> nth=0'); // taking a player out works
    await page.waitForFunction(n => document.querySelectorAll('.players input[type=checkbox]:checked').length === n, Math.min(total, 20) - 1, { timeout: 15000 });
    await page.check('.players input[type=checkbox] >> nth=0');
    await page.screenshot({ path: path.join(out, 'ui-teamstats-men.png') });
  });
  await check('teamstats: a player ticked off the list stays off for that team after switching teams and back (and the row count follows)', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="teamstats-men"]');
    await page.selectOption('#teamSel', 'kecskemet');
    await page.waitForFunction(() => document.querySelectorAll('.players input[type=checkbox]').length > 0, null, { timeout: 15000 });
    const total = await page.locator('.players input[type=checkbox]').count(), on = Math.min(total, 20);
    const who = await page.locator('.players input[type=checkbox] >> nth=0').getAttribute('value');
    await page.uncheck('.players input[type=checkbox] >> nth=0');
    await page.waitForFunction(n => document.querySelectorAll('.players input[type=checkbox]:checked').length === n, on - 1, { timeout: 15000 });
    await page.selectOption('#teamSel', 'falcokc'); await page.waitForTimeout(400);
    await page.selectOption('#teamSel', 'kecskemet');
    await page.waitForFunction(n => document.querySelectorAll('.players input[type=checkbox]:checked').length === n, on - 1, { timeout: 15000 });
    assert.equal(await page.locator(`.players input[type=checkbox][value="${who}"]`).isChecked(), false, 'still ticked off after coming back');
    await page.check(`.players input[type=checkbox][value="${who}"]`);
    await page.waitForFunction(n => document.querySelectorAll('.players input[type=checkbox]:checked').length === n, on, { timeout: 15000 });
  });
  await check('teamstats: a typed jersey number puts the player into number order (and an empty box takes it back)', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="teamstats-men"]');
    await page.selectOption('#teamSel', 'kecskemet');
    await page.waitForFunction(() => document.querySelectorAll('.players input.pnum').length > 1, null, { timeout: 15000 });
    const firstKey = () => page.locator('.players input.pnum').first().getAttribute('data-key');
    const before = await firstKey();
    const last = page.locator('.players input.pnum').last();
    const lastKey = await last.getAttribute('data-key');
    assert.notEqual(before, lastKey);
    await last.fill('1'); await last.dispatchEvent('change');
    await page.waitForFunction(k => document.querySelector('.players input.pnum')?.dataset.key === k, lastKey, { timeout: 15000 });
    assert.equal(await page.locator('.players input.pnum').first().inputValue(), '1');
    // typing the number into the row's own field (Mezők tab) does the same: the row moves to its place
    const topKey = await firstKey();
    await page.waitForSelector('.field[data-id="r5.num"] input.txt');
    const row5 = page.locator('.field[data-id="r5.num"] input.txt');
    await row5.fill('2'); await row5.dispatchEvent('change');
    await page.waitForFunction(() => document.querySelectorAll('.players input.pnum').length > 1, null, { timeout: 15000 });
    const nums = await page.locator('.players input.pnum').evaluateAll(els => els.map(e => e.value).filter(v => /^\d+$/.test(v)).map(Number));
    assert.ok(nums.includes(2) && nums.every((n, i) => i === 0 || n >= nums[i - 1]), 'rows stay in number order: ' + nums.join(','));
    assert.equal(await page.locator('.field[data-id="r5.num"] input.txt').first().inputValue(), '', 'the row field is back to automatic (the number belongs to the player now)');
    const pn = page.locator(`.players input.pnum[data-key="${lastKey}"]`);
    await pn.fill(''); await pn.dispatchEvent('change');
    await page.waitForFunction(k => document.querySelector('.players input.pnum')?.dataset.key !== k, lastKey, { timeout: 15000 });
  });
  await check('roster graphics (Keret, Keret fotókkal): a jersey number typed into a row field puts the player into number order', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    for (const id of ['roster-women', 'rostergrid-women']) {
      await page.waitForSelector(`#templateList button[data-id="${id}"]`);
      await page.click(`#templateList button[data-id="${id}"]`);
      await page.selectOption('#teamSel', 'dvtkhuntherm');
      await page.waitForSelector('.field[data-id="r0.num"] input.txt');
      const ph = sel => page.locator(`.field[data-id="${sel}"] input.txt`).getAttribute('placeholder');
      const lastRow = (await page.locator('.field').evaluateAll(els => els.filter(e => /^r\d+\.num$/.test(e.dataset.id)).length)) - 1;
      assert.ok(lastRow >= 5, 'a full squad');
      const before = await ph('r0.num');
      const last = page.locator(`.field[data-id="r${lastRow}.num"] input.txt`);
      await last.fill('-3'); await last.dispatchEvent('change'); // a number below every other one: the player moves to the top
      await page.waitForFunction(([i, b]) => document.querySelector(`.field[data-id="r${i}.num"] input.txt`)?.getAttribute('placeholder') !== b || b === '-3', [0, before], { timeout: 15000 });
      await page.waitForFunction(() => document.querySelector('.field[data-id="r0.num"] input.txt')?.getAttribute('placeholder') === '-3', null, { timeout: 15000 });
      assert.equal(await page.locator(`.field[data-id="r${lastRow}.num"] input.txt`).inputValue(), '', 'the row field is back to automatic');
    }
  });
  await check('captain mark (owner 2026-12-31): a tick in the player list puts (C) after the name on both Keret graphics and it is remembered per team', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    for (const id of ['roster-women', 'rostergrid-women']) {
      await page.waitForSelector(`#templateList button[data-id="${id}"]`); await page.click(`#templateList button[data-id="${id}"]`);
      await page.selectOption('#teamSel', 'dvtkhuntherm'); await page.waitForSelector('.players button.pcap');
      const key = id === 'roster-women' ? 'r1.name' : 'r1.last';
      assert.ok(!/\(C\)/.test(await page.evaluate(k => window.__studio.current().values[k].text, key)), 'no mark before the tick');
      await page.locator('.players button.pcap').nth(1).click();
      await page.waitForFunction(k => /\(C\)$/.test(window.__studio.current().values[k]?.text || ''), key, { timeout: 15000 });
      await page.locator('.players button.pcap').nth(1).click();
      await page.waitForFunction(k => !/\(C\)/.test(window.__studio.current().values[k]?.text || ''), key, { timeout: 15000 });
    }
  });
  await check('roster graphics (Keret, Keret fotókkal): a player can be ticked off the list (left the team) and back on, the other rows close up', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    for (const id of ['roster-women', 'rostergrid-women']) {
      await page.waitForSelector(`#templateList button[data-id="${id}"]`);
      await page.click(`#templateList button[data-id="${id}"]`);
      await page.selectOption('#teamSel', 'dvtkhuntherm');
      await page.waitForSelector('.players input[type=checkbox]');
      const rows = () => page.locator('.field').evaluateAll(els => els.filter(e => /^r\d+\.num$/.test(e.dataset.id)).length);
      const n = await rows(), boxes = await page.locator('.players input[type=checkbox]').count();
      assert.equal(boxes, n, 'every player of the page is in the tick list');
      await page.locator('.players input[type=checkbox]').nth(1).uncheck();
      await page.waitForFunction(k => [...document.querySelectorAll('.field')].filter(e => /^r\d+\.num$/.test(e.dataset.id)).length === k, n - 1, { timeout: 15000 });
      assert.equal(await page.locator('.players input[type=checkbox]').count(), n, 'the switched-off player stays in the list');
      await page.locator('.players input[type=checkbox]').nth(1).check();
      await page.waitForFunction(k => [...document.querySelectorAll('.field')].filter(e => /^r\d+\.num$/.test(e.dataset.id)).length === k, n, { timeout: 15000 });
    }
  });
  await check('excel import: several files at once, league auto-detected, graphic uses Excel values, persists, can be switched off', async () => {
    await page.click('.league-toggle button[data-league="men"]'); // wrong league selected on purpose
    await page.click('#templateList button[data-id="comparison-men"]');
    await page.waitForTimeout(300);
    await page.locator('#importBox summary').click();
    await page.setInputFiles('#excelFile', [
      path.join(ROOT, 'tests/fixtures/boxscore_team_avg_women.xlsx'),
      path.join(ROOT, 'tests/fixtures/boxscore_team_avg_men.xlsx'),
      path.join(ROOT, 'tests/fixtures/statalap-layout.xlsx'),
    ]);
    await page.waitForSelector('#applyImport');
    const prev = await page.locator('#importPreview').innerText();
    assert.match(prev, /Női NB I\/A/);
    assert.match(prev, /Férfi NB I\/A/);
    assert.match(prev, /csapatstatisztika/);
    assert.match(prev, /játékosstatisztika/);
    assert.match(prev, /Munka1/);
    await page.screenshot({ path: path.join(out, 'ui-import-preview.png') });
    await page.click('#applyImport');
    await page.waitForTimeout(600);
    // men league: Falco EFF now present from the Excel
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="comparison-men"]');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', '__custom');
    await page.selectOption('#customHome', 'falcokc');
    await page.selectOption('#customAway', 'albafehervar');
    await page.waitForTimeout(400);
    let v = await page.evaluate(() => window.__studio.current().values);
    assert.equal(v['home.val'].text, '118.0');
    assert.match(v['home.val'].source, /^Excel/);
    await page.screenshot({ path: path.join(out, 'ui-comparison-men-excel.png') });
    // women league: DVTK – Csata reproduces the PSD
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="comparison-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', '__custom');
    await page.selectOption('#customHome', 'dvtkhuntherm');
    await page.selectOption('#customAway', 'csatattk');
    await page.waitForTimeout(400);
    v = await page.evaluate(() => window.__studio.current().values);
    assert.equal(v['home.val'].text, '102.8');
    assert.equal(v['home.rank.ppg'].text, '(3.)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'comparison-women-excel.png'));
    assert.equal(pngInfo(readFileSync(path.join(out, 'comparison-women-excel.png'))).width, 1920);
    await page.screenshot({ path: path.join(out, 'ui-comparison-women-excel.png') });
    // persists across reload
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('.league-toggle button[data-league="women"]');
    await page.waitForTimeout(300);
    assert.match(await page.locator('#freshness').innerText(), /Excel:/);
    const x = await page.evaluate(() => window.__studio.store.excelInfo('women'));
    assert.equal(x.files.length, 2);
    // switch off → dashboard values return; clear removes it
    await page.locator('#importBox summary').click();
    // three independent switches: team statistics / player statistics / cup games – switching one off leaves the others on
    await page.uncheck('#excelOnTeam');
    await page.waitForFunction(() => window.__studio.store.excelInfo('women').enabledTeam === false, null, { timeout: 15000 });
    let xi = await page.evaluate(() => window.__studio.store.excelInfo('women'));
    assert.deepEqual([xi.enabledTeam, xi.enabledPlayers], [false, true], 'the player Excel stays on when the team Excel is switched off');
    assert.match(await page.locator('#freshness').innerText(), /kikapcsolva: csapatstatisztika/);
    await page.uncheck('#excelOnPlayers');
    await page.waitForFunction(() => window.__studio.store.excelInfo('women').enabledPlayers === false, null, { timeout: 15000 });
    await page.check('#excelOnTeam'); await page.check('#excelOnPlayers');
    await page.waitForFunction(() => { const x = window.__studio.store.excelInfo('women'); return x.enabledTeam && x.enabledPlayers; }, null, { timeout: 15000 });
    await page.click('#excelClear');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__studio.store.excelInfo('women')), null);
    assert.notEqual(await page.evaluate(() => window.__studio.store.excelInfo('men')), null, 'men data untouched by clearing women');
  });
  await check('intro: two-line name + rank line do not overlap (DVTK Huntherm), logo stays clear', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="intro-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', '__custom');
    await page.selectOption('#customHome', 'dvtkhuntherm');
    await page.selectOption('#customAway', 'csatattk');
    await page.waitForTimeout(300);
    await page.locator('.field[data-id="home.rank"] input.vis').check();
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const g = document.getElementById('canvas').getContext('2d');
      const x0 = 440, y0 = 600, w = 400, h = 360;
      const d = g.getImageData(x0, y0, w, h).data;
      const whiteRows = [];
      for (let y = 0; y < h; y++) {
        let n = 0;
        for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] > 200 && d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245) n++; }
        if (n) whiteRows.push(y + y0);
      }
      return { whiteRows };
    });
    const nameRows = m.whiteRows.filter(y => y >= 650 && y < 850);
    const inGap = m.whiteRows.filter(y => y >= 846 && y <= 862);
    assert.ok(nameRows.length > 100, 'name drawn');
    assert.deepEqual(inGap, [], 'nothing between the name block (ends ≈842) and the rank line (starts ≈865)');
    assert.ok(Math.min(...nameRows) >= 650, `name top ${Math.min(...nameRows)} must stay below the logo (≈636)`);
    await page.screenshot({ path: path.join(out, 'ui-intro-rank-fixed.png') });
  });
  await check('base opacity: default 96.5 % inside the panel, slider and PSD value work, export keeps it', async () => {
    const alphaAt = () => page.evaluate(() => document.getElementById('canvas').getContext('2d').getImageData(380, 700, 1, 1).data[3]);
    assert.equal(await alphaAt(), 246); // 0.965 * 255
    assert.equal(await page.evaluate(() => document.getElementById('canvas').getContext('2d').getImageData(960, 1030, 1, 1).data[3] >= 0), true);
    await page.locator('#baseOpacity').fill('100');
    await page.waitForTimeout(250);
    assert.equal(await alphaAt(), 255);
    await page.locator('#baseOpacity').fill('90');
    await page.waitForTimeout(250);
    assert.equal(await alphaAt(), 230);
    await page.click('#baseOpacityPsd');
    await page.waitForTimeout(250);
    assert.equal(await alphaAt(), 255); // the intro PSD is fully opaque
    assert.match(await page.locator('#baseOpacityVal').innerText(), /PSD/);
    // outside the panel (logo strip) the opacity is untouched
    await page.locator('#baseOpacity').fill('90');
    await page.waitForTimeout(250);
    const strip = await page.evaluate(() => document.getElementById('canvas').getContext('2d').getImageData(900, 1020, 1, 1).data[3]);
    assert.ok(strip === 0 || strip > 230);
    await page.locator('#baseOpacity').fill('96.5');
    await page.waitForTimeout(250);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'intro-women-rank.png'));
    assert.equal(await alphaAt(), 246);
  });
  await check('cup games: upload sheet, European rows appear with competition logo on results and schedule', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="results-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#teamSel', 'dvtkhuntherm');
    await page.locator('#importBox').evaluate(el => { el.open = true; });
    await page.setInputFiles('#excelFile', path.join(ROOT, 'tests/fixtures/cups-women.xlsx'));
    await page.waitForSelector('#applyImport');
    const prev = await page.locator('#importPreview').innerText();
    assert.match(prev, /kupa-\/európai meccsek/);
    assert.match(prev, /Magyar Kupa/); // no logo warning
    assert.match(prev, /Olympiacos/); // skipped row reported
    await page.screenshot({ path: path.join(out, 'ui-cups-preview.png') });
    await page.click('#applyImport');
    await page.waitForTimeout(500);
    await page.click('#templateList button[data-id="schedule-women"]');
    await page.waitForTimeout(400);
    await page.selectOption('#teamSel', 'dvtkhuntherm');
    await page.waitForTimeout(400);
    const v = await page.evaluate(() => window.__studio.current().values);
    const comps = Object.entries(v).filter(([k, x]) => k.endsWith('.comp') && x.src).map(([k, x]) => x.src);
    assert.ok(comps.includes('comp/eurocup-women'), JSON.stringify(comps));
    const matches = Object.entries(v).filter(([k]) => k.endsWith('.match')).map(([, x]) => x.text);
    assert.ok(matches.some(t => /Brod na Savi/.test(t)), matches.join(' | '));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'schedule-women-cups.png'));
    await page.click('#templateList button[data-id="results-women"]');
    await page.waitForTimeout(400);
    // default = latest six games; choose the European games through the picker
    await page.selectOption('#gameFilter', 'cup');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.gamelist input').count(), 3, 'three played European games');
    while (await page.locator('#rowEdit .rowdel').count()) { await page.locator('#rowEdit .rowdel').first().click(); await page.waitForTimeout(150); } // make room: delete the automatic rows
    for (const cb of await page.locator('.gamelist input').all()) await cb.check();
    await page.waitForTimeout(400);
    assert.match(await page.locator('#selection').innerText(), /kézi választás/);
    const euro = await page.evaluate(() => Object.entries(window.__studio.current().values).filter(([k, x]) => k.endsWith('.comp') && x.src).map(([, x]) => x.src).sort());
    assert.deepEqual(euro, ['comp/eurocup-women', 'comp/eurocup-women', 'comp/euroleague-women']);
    await page.screenshot({ path: path.join(out, 'ui-results-pick-european.png') });
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl3.saveAs(path.join(out, 'results-women-european.png'));
    await page.click('#gamesAuto');
    await page.waitForTimeout(300);
    assert.match(await page.locator('#selection').innerText(), /automatikus/);
    const rv = await page.evaluate(() => window.__studio.current().values);
    assert.ok(Object.entries(rv).some(([k, x]) => k.endsWith('.comp') && x.src === 'comp/eurocup-women'));
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl2.saveAs(path.join(out, 'results-women-cups.png'));
    await page.screenshot({ path: path.join(out, 'ui-results-cups.png') });
    await page.locator('#importBox').evaluate(el => { el.open = true; });
    await page.click('#excelClear');
    await page.waitForTimeout(300);
  });
  await check('eredmenyek.com paste: DVTK page → EuroCup games on the schedule with logo, 6 rows in the page order', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="schedule-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#teamSel', 'dvtkhuntherm');
    await page.locator('#importBox').evaluate(el => { el.open = true; });
    await page.fill('#pasteBox', readFileSync(path.join(ROOT, 'tests/fixtures/eredmenyek-paste.txt'), 'utf8'));
    await page.click('#pasteRead');
    await page.waitForSelector('#applyImport');
    const prev = await page.locator('#importPreview').innerText();
    assert.match(prev, /Női NB I\/A/);
    assert.match(prev, /Brod na Savi|kupa-\/európai meccsek/);
    assert.match(prev, /7 „NB I - női” mérkőzés kihagyva/);
    await page.click('#applyImport');
    await page.waitForTimeout(500);
    const dates = await page.evaluate(() => Object.entries(window.__studio.current().values).filter(([k]) => k.endsWith('.match')).map(([, x]) => x.text));
    const eu = dates.filter(t => /Brod na Savi|Jairis/.test(t));
    assert.equal(eu.length >= 1, true, dates.join(' | '));
    const comps = await page.evaluate(() => Object.entries(window.__studio.current().values).filter(([k, x]) => k.endsWith('.comp') && x.src).map(([, x]) => x.src));
    assert.ok(comps.every(c => c === 'comp/eurocup-women') && comps.length >= 1);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'schedule-dvtk-eredmenyek.png'));
    await page.screenshot({ path: path.join(out, 'ui-paste-schedule.png') });
    await page.locator('#importBox').evaluate(el => { el.open = true; });
    await page.click('#excelClear');
    await page.waitForTimeout(300);
  });
  await check('add a European game by hand: form → schedule row with logo → delete', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="schedule-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#teamSel', 'dvtkhuntherm');
    await page.waitForTimeout(300);
    assert.match(await page.locator('#selection').innerText(), /nincs kupa-\/európai meccs/);
    await page.locator('#addGame summary').click();
    const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    await page.fill('#agDate', day);
    await page.fill('#agTime', '19:30');
    await page.selectOption('#agComp', 'EuroCup Women');
    await page.fill('#agOpp', 'Teszt Basket');
    await page.click('#agSave');
    await page.waitForTimeout(500);
    let v = await page.evaluate(() => window.__studio.current().values);
    const row = Object.entries(v).find(([k, x]) => k.endsWith('.match') && /Teszt Basket/.test(x.text));
    assert.ok(row, 'row with the added game');
    const r = row[0].split('.')[0];
    assert.equal(v[`${r}.comp`].src, 'comp/eurocup-women');
    assert.match(v[`${r}.date`].text, /19:30$/);
    assert.equal(await page.locator('.gamelist .delcup').count(), 1);
    await page.screenshot({ path: path.join(out, 'ui-add-game.png') });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'schedule-added-game.png'));
    // validation: missing opponent is refused
    await page.fill('#agDate', day); // the form clears itself after a save
    await page.fill('#agOpp', '');
    await page.click('#agSave');
    assert.match(await page.locator('#agMsg').innerText(), /ellenfelet/);
    // delete it again
    await page.locator('.gamelist .delcup').click();
    await page.waitForTimeout(400);
    v = await page.evaluate(() => window.__studio.current().values);
    assert.ok(!Object.entries(v).some(([k, x]) => k.endsWith('.match') && /Teszt Basket/.test(x.text)));
    await page.locator('#importBox').evaluate(el => { el.open = true; });
    await page.click('#excelClear');
    await page.waitForTimeout(300);
  });
  await check('picking a match puts its home team into the team line', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="intro-men"]');
    await page.waitForTimeout(300);
    const pick = await page.evaluate(() => { const s = window.__studio.store, up = s.upcoming('men'); const cur = document.querySelector('#teamSel').value; const m = up.find(x => x.homeId !== cur && x.homeId); return { url: m.url, home: m.homeId }; });
    await page.selectOption('#matchSel', pick.url);
    await page.waitForTimeout(400);
    assert.equal(await page.inputValue('#teamSel'), pick.home);
  });
  await check('match dropdown always shows the match really in use: a played game picked earlier stays the selected option (marked), picking an upcoming one then changes the graphic (owner 2026-12-16)', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="intro-men"]');
    await page.waitForTimeout(300);
    await page.check('#showPast'); await page.waitForTimeout(300);
    const old = await page.evaluate(() => { const s = window.__studio.store, f = s.league('men').fixtures; const up = new Set(s.upcoming('men').map(m => m.url)); const m = f.find(x => x.url && !up.has(x.url) && x.score); return m.url; });
    await page.selectOption('#matchSel', old); await page.waitForTimeout(400);
    await page.uncheck('#showPast'); await page.waitForTimeout(400); // the played game is no longer in the upcoming list
    assert.equal(await page.inputValue('#matchSel'), old, 'the dropdown still shows the game that is really in use');
    assert.match(await page.locator('#matchSel option:checked').innerText(), /lejátszott/, 'and says that it has been played');
    const first = await page.evaluate(() => window.__studio.store.upcoming('men')[0].url);
    await page.selectOption('#matchSel', first); await page.waitForTimeout(500);
    assert.equal(await page.inputValue('#matchSel'), first);
    assert.equal(await page.locator('#matchSel option:checked').count(), 1);
    assert.doesNotMatch(await page.locator('#matchSel option:checked').innerText(), /lejátszott/);
  });
  await check('referees graphic and intro venue fill in from the Hunbasket full schedule (women PSD sample game)', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="referees-women"]');
    await page.waitForTimeout(300);
    await page.check('#showPast');
    await page.waitForTimeout(300);
    const url = await page.evaluate(() => window.__studio.store.league('women').fixtures.find(m => m.url.endsWith('whun_135479')).url);
    await page.selectOption('#matchSel', url);
    await page.waitForTimeout(400);
    const v = await page.evaluate(() => window.__studio.current().values);
    assert.deepEqual(['ref1', 'ref2', 'ref3', 'controller'].map(k => v[k].text), ['Györfy Rúben', 'Major Ádám', 'Gombos Márk Bálint', 'Szabó Anita']);
    assert.equal(await page.locator('.field.missing').count(), 0);
    assert.match(await page.locator('#freshness').innerText(), /Játékvezetők:/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'referees-women-real.png'));
    await page.screenshot({ path: path.join(out, 'ui-referees-real.png') });
    // the same game on the intro: the arena is filled in from the data
    await page.click('#templateList button[data-id="intro-women"]');
    await page.waitForTimeout(300);
    await page.check('#showPast');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', url);
    await page.waitForTimeout(400);
    const iv = await page.evaluate(() => window.__studio.current().values);
    assert.equal(iv.venue.text, 'Olimpiai Sport Park');
    assert.match(iv.venue.source, /Hunbasket/);
    // a game without published referees is flagged for manual entry
    await page.click('#templateList button[data-id="referees-women"]');
    await page.waitForTimeout(300);
    const open = await page.evaluate(() => { const s = window.__studio.store; return s.league('women').fixtures.find(m => !s.matchStaff('women', m)?.referees?.length).url; });
    await page.check('#showOpen');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', open);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.field.missing').count(), 4);
    assert.match(await page.locator('#notices').innerText(), /nincsenek kiírva/);
  });
  await check('referee page opens on a game that already has referees: nothing to type', async () => {
    await page.evaluate(() => { localStorage.removeItem('nbia.studio.state.v1'); });
    await page.reload(); // fresh state: the tick boxes of earlier checks must not leak in
    await page.waitForSelector('body[data-ready="1"]');
    for (const lg of ['women', 'men']) {
      await page.click(`.league-toggle button[data-league="${lg}"]`);
      await page.click(`#templateList button[data-id="referees-${lg}"]`);
      await page.waitForTimeout(400);
      // default list: only games with published referees (upcoming)
      const opts = await page.$$eval('#matchSel option', os => os.map(o => o.textContent));
      const first = await page.evaluate(() => window.__studio.current().values.ref1.text);
      if (opts.length && opts[0] !== 'Nincs ilyen mérkőzés') {
        assert.ok(opts.every(o => !/nincs kiírva/.test(o)), opts.join(' | '));
        assert.notEqual(first, '—', `${lg}: first game must have referees`);
        assert.equal(await page.locator('.field.missing').count(), 0);
      }
    }
  });
  await check('next match graphic (Következik): picks any game, kick-off time as in the design, logos, optional frame, export', async () => {
    await page.evaluate(() => { localStorage.removeItem('nbia.studio.state.v1'); });
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="nextmatch-women"]');
    await page.waitForTimeout(400);
    const url = await page.evaluate(() => window.__studio.store.upcoming('women')[0].url);
    await page.selectOption('#matchSel', url);
    await page.waitForTimeout(400);
    const v = await page.evaluate(() => window.__studio.current().values);
    const m = await page.evaluate(u => { const f = window.__studio.store.league('women').fixtures.find(x => x.url === u); return { time: f.time, home: f.homeId, away: f.awayId }; }, url);
    assert.equal(v.time.text, m.time.replace(':', '.'));
    assert.equal(v['home.logo'].src, `women/${m.home}`);
    assert.equal(v['away.logo'].src, `women/${m.away}`);
    assert.equal(v.title.text, 'Következik');
    assert.equal(await page.locator('.field[data-id="frame"] input.vis').isChecked(), false, 'frame off by default');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'nextmatch-women-real.png'));
    const info = pngInfo(readFileSync(path.join(out, 'nextmatch-women-real.png')));
    assert.equal(info.width, 1920); assert.equal(info.height, 1080); assert.equal(info.colorType, 6);
    // the frame switch draws the PSD's hidden frame; text and time stay editable
    await page.locator('.field[data-id="frame"] input.vis').check();
    await page.locator('.field[data-id="time"] input.txt').fill('20.30');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__studio.current().values.time.text), '20.30');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl2.saveAs(path.join(out, 'nextmatch-women-frame.png'));
    await page.screenshot({ path: path.join(out, 'ui-nextmatch.png') });
    // men league uses the same PSD
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="nextmatch-men"]');
    await page.waitForTimeout(400);
    assert.match(await page.locator('#pickBar').innerText(), /Mérkőzés/);
  });
  await check('top button "+ Kupa-/európai meccs" opens the add form from any template', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="referees-women"]'); // a template without the form
    await page.waitForTimeout(300);
    await page.click('#quickCup');
    await page.waitForSelector('#agOpp');
    assert.equal(await page.evaluate(() => document.querySelector('#addGame').open), true);
    assert.equal(await page.evaluate(() => window.__studio.state.template.women), 'schedule-women');
    assert.ok(await page.locator('#agSave').isVisible());
  });
  await check('intro: team name / rank font sizes and offsets can be set by hand, names equalised in one click', async () => {
    await page.evaluate(() => { localStorage.removeItem('nbia.studio.state.v1'); });
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="intro-men"]');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', '__custom');
    await page.selectOption('#customHome', 'kecskemet'); // "Duna Aszfalt-DTKH Kecskemét": long, shrinks automatically
    await page.selectOption('#customAway', 'szolnok');
    await page.waitForTimeout(400);
    const sizes = () => page.evaluate(() => window.__studio.report().sizes);
    let z = await sizes();
    assert.notEqual(Math.round(z['home.name']), Math.round(z['away.name']), 'auto sizes differ: ' + JSON.stringify(z));
    // one click: both names at the smaller (currently valid) size
    await page.click('#eqNames');
    await page.waitForTimeout(400);
    z = await sizes();
    assert.ok(Math.abs(z['home.name'] - z['away.name']) < 0.05, JSON.stringify(z));
    assert.ok(await page.locator('.field[data-id="away.name"] input.sz').inputValue() !== '');
    // set sizes by hand: exactly what was typed is used, nothing is shrunk any more
    await page.locator('.field[data-id="home.name"] input.sz').fill('70');
    await page.locator('.field[data-id="away.name"] input.sz').fill('70');
    await page.waitForTimeout(300);
    z = await sizes();
    assert.equal(z['home.name'], 70); assert.equal(z['away.name'], 70);
    // the rank lines (visible after ticking) and their size / offset
    await page.locator('.field[data-id="home.rank"] input.vis').check();
    await page.locator('.field[data-id="away.rank"] input.vis').check();
    await page.waitForTimeout(300);
    await page.locator('.field[data-id="home.rank"] input.sz').fill('40');
    await page.locator('.field[data-id="away.rank"] input.sz').fill('40');
    await page.waitForTimeout(300);
    z = await sizes();
    assert.equal(z['home.rank'], 40); assert.equal(z['away.rank'], 40);
    const before = await page.evaluate(() => document.getElementById('canvas').toDataURL());
    await page.locator('.field[data-id="away.name"] input.dy').fill('25');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => document.getElementById('canvas').toDataURL());
    assert.notEqual(before, after, 'the vertical offset moves the text');
    await page.screenshot({ path: path.join(out, 'ui-intro-sizes.png') });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'intro-men-sizes.png'));
    // reset returns to the automatic size
    await page.locator('.field[data-id="home.name"] button.reset').click();
    await page.waitForTimeout(300);
    z = await sizes();
    assert.notEqual(z['home.name'], 70);
    // the size is a per-game choice: another game starts with automatic sizes again
    await page.selectOption('#customAway', 'kormend');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.field[data-id="away.name"] input.sz').inputValue(), '');
  });
  await check('layout editor: drag, snap, keyboard, inspector, global move, benchmark ("alap"), saved layouts', async () => {
    await page.evaluate(() => { localStorage.clear(); });
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="intro-women"]');
    await page.waitForTimeout(300);
    await page.selectOption('#matchSel', '__custom');
    await page.selectOption('#customHome', 'dvtkhuntherm');
    await page.selectOption('#customAway', 'csatattk');
    await page.waitForTimeout(400);
    await page.locator('#layoutBox summary').click();
    await page.check('#editMode');
    await page.waitForTimeout(300);
    const val = (id, k) => page.evaluate(([i, kk]) => window.__studio.current().values[i]?.[kk], [id, k]);
    assert.ok(await page.locator('.hit[data-id="home.logo"]').count() === 1, 'drag handle for the home logo');
    assert.ok(await page.locator('.hit[data-id="home.name"]').count() === 1);
    // ----- drag the home logo by (+120, +60) screen px
    const scale = await page.evaluate(() => 1920 / document.getElementById('canvas').getBoundingClientRect().width);
    const box = await page.locator('.hit[data-id="home.logo"]').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 30, { steps: 4 }); await page.mouse.move(cx + 120, cy + 60, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const dx = await val('home.logo', 'dx'), dy = await val('home.logo', 'dy');
    assert.ok(Math.abs(dx - Math.round(120 * scale)) <= 2 && Math.abs(dy - Math.round(60 * scale)) <= 2, `moved by ${dx},${dy} (scale ${scale})`);
    assert.equal(await page.locator('.hit.sel').getAttribute('data-id'), 'home.logo');
    assert.ok(await page.locator('#overlay .ghost').count() === 1, 'ghost shows the PSD position');
    // ----- snap back to the PSD position within 6 px
    const box2 = await page.locator('.hit[data-id="home.logo"]').boundingBox();
    const sx = box2.x + box2.width / 2, sy = box2.y + box2.height / 2;
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(sx - dx / scale + 2, sy - dy / scale + 1, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(await val('home.logo', 'dx') || 0, 0, 'snapped to the PSD x');
    assert.equal(await val('home.logo', 'dy') || 0, 0, 'snapped to the PSD y');
    // ----- keyboard nudge (needs focus outside the inputs)
    await page.locator('.hit[data-id="home.logo"]').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(200);
    assert.equal(await val('home.logo', 'dx'), 1); assert.equal(await val('home.logo', 'dy'), 10);
    // ----- inspector: exact values, scale of an image
    await page.fill('#iX', '30');
    await page.fill('#iY', '-12');
    await page.fill('#iS', '80');
    await page.waitForTimeout(300);
    assert.equal(await val('home.logo', 'dx'), 30); assert.equal(await val('home.logo', 'dy'), -12);
    assert.equal(await val('home.logo', 'scale'), 0.8);
    const b1 = await page.evaluate(() => window.__studio.report().boxes['home.logo']);
    // ----- group move: logo + name + rank of "Hazai" travel together
    await page.check('#groupMove');
    await page.waitForTimeout(100);
    // ----- global move / scale of the whole graphic
    await page.fill('#gX', '40'); await page.fill('#gS', '90');
    await page.waitForTimeout(300);
    const gl = await page.evaluate(() => window.__studio.report().global);
    assert.deepEqual([gl.dx, gl.scale], [40, 0.9]);
    await page.fill('#gX', ''); await page.fill('#gS', '');
    await page.uncheck('#groupMove');
    // ----- benchmark: save, the session changes are cleared, the benchmark keeps working
    await page.click('#benchSave');
    await page.waitForTimeout(400);
    assert.equal(await val('home.logo', 'dx'), 30);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('nbia.studio.layouts.v1')));
    assert.deepEqual(stored['intro-women'].benchmark.items['home.logo'], { dx: 30, dy: -12, scale: 0.8 });
    assert.match(await page.locator('#benchState').innerText(), /mentve/);
    // a different game starts from the benchmark
    await page.selectOption('#customAway', 'sopronbasket');
    await page.waitForTimeout(400);
    assert.equal(await val('home.logo', 'dx'), 30, 'new game starts from the benchmark');
    // the benchmark survives a reload
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('.league-toggle button[data-league="women"]');
    await page.waitForTimeout(500);
    assert.equal(await val('home.logo', 'dx'), 30);
    // ----- exported PNG is still 1920 x 1080
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    await dl.saveAs(path.join(out, 'intro-women-moved.png'));
    assert.equal(pngInfo(readFileSync(path.join(out, 'intro-women-moved.png'))).width, 1920);
    await page.screenshot({ path: path.join(out, 'ui-layout-editor.png') });
    // ----- named layout: save, drop the benchmark (PSD), load it again
    await page.fill('#layName', 'Teszt elrendezés');
    await page.click('#laySave');
    await page.waitForTimeout(300);
    await page.click('#benchClear');
    await page.waitForTimeout(300);
    assert.equal(await val('home.logo', 'dx') || 0, 0, 'back at the PSD layout');
    await page.selectOption('#layList', 'Teszt elrendezés');
    await page.click('#layLoad');
    await page.waitForTimeout(300);
    assert.equal(await val('home.logo', 'dx'), 30);
    await page.click('#layDiscard');
    await page.waitForTimeout(300);
    assert.equal(await val('home.logo', 'dx') || 0, 0);
    // per-element reset
    await page.check('#editMode');
    await page.locator('.hit[data-id="home.name"]').click();
    await page.fill('#iY', '15');
    await page.waitForTimeout(200);
    assert.equal(await val('home.name', 'dy'), 15);
    await page.click('#iReset');
    await page.waitForTimeout(300);
    assert.equal(await val('home.name', 'dy') || 0, 0);
    await page.evaluate(() => { localStorage.clear(); });
  });
  await check('schedule rows: delete, add, typed row and reorder work at once; a new team starts clean', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.waitForTimeout(400);
    await page.click('#templateList button[data-id="schedule-men"]');
    await page.waitForSelector('#rowEdit');
    await page.waitForTimeout(800);
    const matches = () => page.evaluate(() => { const v = window.__studio.current().values; return [0, 1, 2, 3, 4, 5].map(i => v[`r${i}.match`]?.text || ''); });
    const before = await matches();
    assert.ok(before.every(Boolean));
    await page.click('#rowEdit li:nth-child(2) .rowdel');
    await page.waitForTimeout(500);
    let now = await matches();
    assert.equal(now.filter(Boolean).length, 5);
    assert.ok(!now.includes(before[1]));
    await page.selectOption('#rowAddSel', { index: 1 }); // adding fills the free row at once
    await page.waitForTimeout(500);
    now = await matches();
    assert.equal(now.filter(Boolean).length, 6);
    await page.click('#rowEdit li:nth-child(1) .rowdel');
    await page.waitForTimeout(400);
    await page.evaluate(() => { document.getElementById('customRowBox').open = true; });
    await page.fill('#crMatch', 'Teszt - Párosítás'); await page.fill('#crDate', '2026.12.24. - 18:00');
    await page.click('#crAdd');
    await page.waitForTimeout(500);
    now = await matches();
    assert.equal(now[now.filter(Boolean).length - 1], 'Teszt - Párosítás');
    await page.click('#rowEdit li:last-child .rowup');
    await page.waitForTimeout(400);
    assert.equal((await matches())[4], 'Teszt - Párosítás');
    // another team: back to its own automatic list, nothing of the old rows stays
    await page.evaluate(() => { const o = (window.__studio.state.overrides['schedule-men'] ||= {}); (o['r0.match'] ||= {}).text = 'MANUAL'; (o['r1.date'] ||= {}).visible = false; });
    const opts = await page.$$eval('#teamSel option', os => os.map(o => [o.value, o.textContent]));
    await page.selectOption('#teamSel', opts.find(x => x[1].includes('Alba'))[0]);
    await page.waitForTimeout(800);
    now = await matches();
    assert.ok(now.every(m => m.includes('Alba')), now.join(' | '));
    assert.ok(!now.includes('Teszt - Párosítás') && !now.includes('MANUAL'));
    assert.equal(await page.evaluate(() => Object.keys(window.__studio.state.overrides['schedule-men'] || {}).length), 0);
    assert.equal(await page.$$eval('#rowEdit li[data-key]', l => l.length), 6);
  });

  await check('player special: photo upload, player data in the last column, own text replaces a whole line', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.waitForTimeout(400);
    await page.click('#templateList button[data-id="playerspecial-women"]');
    await page.waitForFunction(() => document.getElementById('psPhoto'));
    await page.waitForTimeout(1500);
    await page.setInputFiles('#psPhoto', path.join(ROOT, 'tests/fixtures/photo-cutout.png'));
    await page.waitForFunction(() => window.__studio.report().boxes.photo, null, { timeout: 8000 });
    const v = await page.evaluate(() => { const c = window.__studio.current().values; return { name: c.title.text, last: c['r0.c2'].text, first: c['r0.c1'].text, h2: c.h2.text, pct: c['r1.c2'].runs?.length }; });
    assert.ok(v.name && v.name !== '—');
    assert.match(v.last, /^\d+\.\d$/);
    assert.equal(v.first, ''); // other periods are never invented
    assert.match(v.h2, /idei/);
    assert.equal(v.pct, 2); // made/attempted + small "(41.4%)"
    await page.evaluate(() => { const o = (window.__studio.state.overrides['playerspecial-women'] ||= {}); (o['r1.c2'] ||= {}).text = '3/7(42.9%)'; window.__studio.render(); });
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.__studio.current().values['r1.c2'].runs.length), 1);
  });

  await check('player special: columns, rows, photo height and layering are configurable', async () => {
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    await page.fill('#psCols', '4'); await page.dispatchEvent('#psCols', 'change'); await page.waitForTimeout(500);
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    await page.fill('#psRows', '4'); await page.dispatchEvent('#psRows', 'change'); await page.waitForTimeout(500);
    let ids = await page.evaluate(() => window.__studio.render && Object.keys(window.__studio.current().values));
    assert.ok(ids.includes('r3.c4') && !ids.includes('r4.c1') && ids.includes('h4'));
    // by default all text is in front of the photo; unticking a group puts the photo in front of it
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    await page.locator('#psBox .psFront[data-k="c4"]').uncheck(); await page.waitForTimeout(500);
    const full = await page.evaluate(() => window.__studio.report().boxes.photo);
    assert.ok(full, 'photo drawn');
    assert.ok(full[3] > 900, 'photo as tall as the panel allows: ' + full[3]); // women's inner height 977
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    await page.fill('#psPhotoH', '600'); await page.dispatchEvent('#psPhotoH', 'change'); await page.waitForTimeout(500);
    assert.ok(Math.abs((await page.evaluate(() => window.__studio.report().boxes.photo))[3] - 600) < 2);
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    await page.click('#psReset'); await page.waitForTimeout(500);
    ids = await page.evaluate(() => Object.keys(window.__studio.current().values));
    assert.ok(!ids.includes('h3') && ids.includes('r5.c2'));
  });

  await check('player special (owner 2026-12-10): a source and an own N per column, colour + shadow per column, and one reset that clears everything', async () => {
    const open = () => page.evaluate(() => { document.getElementById('psBox').open = true; });
    await open();
    await page.selectOption('#psBox .psSrc[data-i="0"]', 'last'); await page.waitForTimeout(400); await open();
    await page.fill('#psBox .psColN[data-i="0"]', '2'); await page.dispatchEvent('#psBox .psColN[data-i="0"]', 'change'); await page.waitForTimeout(500);
    const head = () => page.evaluate(() => (window.__studio.current().values.h1 || {}).text || '');
    const h = await head();
    assert.ok(/^Utolsó [12]\nmeccs$/.test(h), 'column 1 is a last-N column: ' + JSON.stringify(h)); // fewer games than N on a short log: the real count is shown
    await open();
    await page.selectOption('#psBox .psSrc[data-i="1"]', 'prev'); await page.waitForTimeout(400);
    // colour + shadow of the first column in one go
    // a season picked by hand: find a player with an earlier season on the page, pick it for column 2
    await open();
    await page.selectOption('#psBox .psSrc[data-i="1"]', 'pick'); await page.waitForTimeout(500); await open();
    const nPlayers = await page.$$eval('#psPlayer option', o => o.length);
    let picked = '';
    for (let i = 0; i < Math.min(nPlayers, 14) && !picked; i++) {
      await page.selectOption('#psPlayer', { index: i }); await page.waitForTimeout(700); await open();
      picked = await page.evaluate(() => { const o = [...document.querySelectorAll('#psBox .psSeason[data-i="1"] option')].find(x => x.value); return o ? o.value : ''; });
    }
    assert.ok(picked, 'some player of the team has an earlier season on the player page');
    await page.selectOption('#psBox .psSeason[data-i="1"]', picked); await page.waitForTimeout(500);
    const h2 = await page.evaluate(() => (window.__studio.current().values.h2 || {}).text || '');
    assert.ok(h2.startsWith(picked), 'column 2 shows the picked season: ' + JSON.stringify(h2));
    await open();
    await page.evaluate(() => { const el = document.querySelector('#psBox .psCol[data-u="4"]'); el.value = '#ff0000'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(300);
    const col = await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('nbia.studio.state.v1') || 'null'); return o ? 'saved' : 'n/a'; });
    assert.ok(col);
    const painted = await page.evaluate(() => window.__studio.current().values['r0.c1'].color);
    assert.equal(painted, '#ff0000', 'column colour reaches the numbers');
    // a typed colour code (owner 2026-12-31): the column's colour and shadow can be given as #rrggbb, also short #rgb
    await open();
    await page.fill('#psBox .psColT[data-u="4"]', '12ab34'); await page.dispatchEvent('#psBox .psColT[data-u="4"]', 'change');
    await page.fill('#psBox .psShT[data-u="4"]', '#f0a'); await page.dispatchEvent('#psBox .psShT[data-u="4"]', 'change'); await page.waitForTimeout(300);
    const typed = await page.evaluate(() => { const v = window.__studio.current().values['r0.c1']; return [v.color, v.outline?.color, document.querySelector('#psBox .psCol[data-u="4"]').value]; });
    assert.deepEqual(typed, ['#12ab34', '#ff00aa', '#12ab34'], 'typed colour codes reach the numbers and the picker follows');
    await open();
    await page.click('#psReset'); await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({ c: window.__studio.current().values['r0.c1'].color, h: (window.__studio.current().values.h1 || {}).text }));
    assert.notEqual(after.c, '#ff0000', 'reset clears the colour');
    assert.ok(!/^Utolsó/.test(after.h || ''), 'reset clears the column source');
  });

  await check('content inside the frame: moves / scales text and photo, the frame stays', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.waitForTimeout(400);
    await page.click('#templateList button[data-id="playerspecial-women"]');
    await page.waitForFunction(() => document.getElementById('psPhoto'));
    await page.waitForTimeout(1500);
    await page.setInputFiles('#psPhoto', path.join(ROOT, 'tests/fixtures/photo-cutout.png'));
    await page.waitForFunction(() => window.__studio.report().boxes.photo, null, { timeout: 8000 });
    await page.evaluate(() => { document.getElementById('layoutBox').open = true; });
    await page.waitForSelector('#cX');
    const bg = () => page.evaluate(() => { const c = document.getElementById('canvas'); const d = c.getContext('2d').getImageData(1275, 400, 12, 1).data; return Array.from(d).join(','); });
    const before = await bg();
    const t0 = await page.evaluate(() => window.__studio.report().boxes.title);
    await page.fill('#cX', '30'); await page.waitForTimeout(500);
    const r = await page.evaluate(() => window.__studio.report());
    assert.equal(r.content.dx, 30);
    assert.equal(r.boxes.title[0], t0[0]); // template-space boxes are unchanged, the transform is applied on drawing
    assert.equal(await bg(), before, 'frame pixels did not move');
    await page.fill('#cS', '90'); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.__studio.report().content.scale), 0.9);
    await page.fill('#cX', ''); await page.fill('#cS', ''); await page.waitForTimeout(300);
  });

  // ───────────── phone: tabs, sticky preview, no sideways scrolling, touch zoom, export ─────────────
  const { devices } = require('playwright');
  const mctx = await hermetic(await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true }));
  const mp = await mctx.newPage();
  const merrors = [];
  mp.on('pageerror', e => merrors.push(e.message));
  mp.on('console', m => { if (m.type() === 'error') merrors.push(m.text()); });
  await mp.goto(`${URL}/graphics/index.html`);
  await mp.waitForSelector('body[data-ready="1"]');
  await mp.waitForTimeout(1200);
  await check('phone: bottom tab bar shows one section at a time; picking a template jumps to the data tab', async () => {
    assert.ok(await mp.isVisible('#tabbar'));
    const vis = sel => mp.isVisible(sel);
    await mp.evaluate(() => window.__studio.setTab('template'));
    assert.ok(await vis('#templateList') && !(await vis('#fields')) && !(await vis('#exportBtn')));
    await mp.tap('#templateList button[data-id="comparison-men"]');
    await mp.waitForTimeout(500);
    assert.equal(await mp.evaluate(() => document.body.dataset.tab), 'data');
    assert.ok(await vis('#selection') && !(await vis('#templateList')));
    await mp.tap('#tabbar button[data-tab="fields"]');
    assert.ok(await vis('#fields') && !(await vis('#selection')));
    await mp.tap('#tabbar button[data-tab="export"]');
    assert.ok(await vis('#exportBtn') && await vis('#baseOpacity'));
  });
  await check('phone: no sideways scrolling in any tab, for several templates', async () => {
    for (const [lg, id] of [['men', 'comparison-men'], ['men', 'teamstats-men'], ['women', 'schedule-women'], ['women', 'playerspecial-women'], ['men', 'intro-men']]) {
      await mp.evaluate(l => document.querySelector(`.league-toggle button[data-league="${l}"]`).click(), lg);
      await mp.waitForFunction(i => document.querySelector(`#templateList button[data-id="${i}"]`), id, { timeout: 15000 }); // the list is rebuilt for the league
      await mp.evaluate(i => document.querySelector(`#templateList button[data-id="${i}"]`).click(), id);
      await mp.waitForTimeout(600);
      for (const tab of ['data', 'fields', 'layout', 'export']) {
        await mp.evaluate(t => window.__studio.setTab(t), tab);
        await mp.waitForTimeout(150);
        const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(sw <= 391, `${id} / ${tab}: page is ${sw}px wide`);
      }
    }
  });
  await check('phone: the preview stays on screen while the controls scroll', async () => {
    await mp.evaluate(() => window.__studio.setTab('fields'));
    await mp.evaluate(() => window.scrollTo(0, 900));
    await mp.waitForTimeout(300);
    const r = await mp.evaluate(() => document.getElementById('stage').getBoundingClientRect().toJSON());
    assert.ok(r.top >= -1 && r.top < 4 && r.height > 150, JSON.stringify(r));
  });
  await check('phone: double tap zooms the preview, again resets; tap targets are finger sized', async () => {
    await mp.evaluate(() => window.scrollTo(0, 0));
    await mp.waitForTimeout(200);
    const box = await mp.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await mp.touchscreen.tap(box[0], box[1]); await mp.touchscreen.tap(box[0], box[1]);
    await mp.waitForTimeout(300);
    assert.equal(await mp.evaluate(() => window.__studio.state.stageZoom), 2.5);
    await mp.touchscreen.tap(box[0], box[1]); await mp.touchscreen.tap(box[0], box[1]);
    await mp.waitForTimeout(300);
    assert.equal(await mp.evaluate(() => window.__studio.state.stageZoom), 1);
    const small = await mp.evaluate(() => [...document.querySelectorAll('#tabbar button, .league-toggle button, #exportBtn')].filter(b => { const h = b.getBoundingClientRect().height; return h > 0 && h < 40; }).length);
    assert.equal(small, 0);
  });
  await check('phone: PNG export still works (download, full size)', async () => {
    await mp.evaluate(() => window.__studio.setTab('export'));
    await mp.waitForFunction(() => !document.getElementById('exportBtn').disabled);
    mp.on('dialog', d => d.accept());
    const [dl] = await Promise.all([mp.waitForEvent('download'), mp.tap('#exportBtn')]);
    const file = path.join(out, 'phone-export.png');
    await dl.saveAs(file);
    const info = pngInfo(readFileSync(file));
    assert.equal(info.width, 1920); assert.equal(info.height, 1080);
  });
  await check('phone landscape: preview left, controls right', async () => {
    await mp.setViewportSize({ width: 844, height: 390 });
    await mp.waitForTimeout(400);
    const [st, tl] = await mp.evaluate(() => { window.__studio.setTab('export'); return [document.getElementById('stage').getBoundingClientRect().toJSON(), document.getElementById('exportBtn').getBoundingClientRect().toJSON()]; });
    assert.ok(st.right < tl.left + 20 && st.width > 300, JSON.stringify([st.right, tl.left]));
    assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth) <= 845);
  });
  await check('phone: the dashboard has no sideways scrolling on any tab and finger sized controls', async () => {
    await mp.setViewportSize({ width: 390, height: 844 });
    await mp.goto(`${URL}/index.html`);
    await mp.waitForTimeout(3000);
    await mp.evaluate(() => { const h = document.getElementById('home'), a = document.getElementById('away'); if (h.options.length > 2) { h.selectedIndex = 1; a.selectedIndex = 2; h.dispatchEvent(new Event('change')); a.dispatchEvent(new Event('change')); } document.getElementById('go')?.click(); });
    await mp.waitForTimeout(1200);
    for (const tab of ['league', 'teams', 'matchup', 'notes', 'news', 'fb', 'sources']) {
      await mp.evaluate(t => document.querySelector(`nav button[data-tab="${t}"]`).click(), tab);
      await mp.waitForTimeout(500);
      const r = await mp.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        small: [...document.querySelectorAll('.control select, .control button, .fb-toolbar input, .league-team-picker select')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height < 40; }).length,
      }));
      assert.ok(r.sw <= 391, `${tab}: dashboard is ${r.sw}px wide`);
      assert.equal(r.small, 0, `${tab}: small controls`);
    }
  });
  await check('view switch (studio): auto → mobile → desktop → auto, remembered, works on a wide screen', async () => {
    const vp = await hermetic(await browser.newContext({ viewport: { width: 1400, height: 900 } }));
    const vpage = await vp.newPage();
    await vpage.goto(`${URL}/graphics/index.html`);
    await vpage.waitForSelector('body[data-ready="1"]');
    assert.ok(!(await vpage.isVisible('#tabbar')), 'wide screen: desktop layout');
    await vpage.click('#viewSwitch'); // → mobile
    await vpage.waitForTimeout(300);
    assert.equal(await vpage.evaluate(() => window.__studio.viewMode()), 'mobile');
    assert.ok(await vpage.isVisible('#tabbar'), 'forced mobile layout on a wide screen');
    await vpage.reload();
    await vpage.waitForSelector('body[data-ready="1"]');
    assert.ok(await vpage.isVisible('#tabbar'), 'remembered after reload');
    await vpage.click('#viewSwitch'); // → desktop
    await vpage.waitForTimeout(300);
    assert.ok(!(await vpage.isVisible('#tabbar')));
    assert.equal(await vpage.evaluate(() => document.querySelector('meta[name=viewport]').content), 'width=1280');
    await vpage.click('#viewSwitch'); // → auto
    assert.equal(await vpage.evaluate(() => window.__studio.viewMode()), 'auto');
    await vp.close();
  });
  await check('view switch (phone): forced desktop view lays the page out wide, dashboard too', async () => {
    const pc = await hermetic(await browser.newContext({ ...devices['iPhone 13'] }));
    await pc.addInitScript(() => { try { localStorage.setItem('nbia.view', 'desktop'); localStorage.setItem('nbia.dash.view', 'desktop'); } catch { /* ignore */ } });
    const pp = await pc.newPage();
    await pp.goto(`${URL}/graphics/index.html`);
    await pp.waitForSelector('body[data-ready="1"]');
    assert.ok(!(await pp.isVisible('#tabbar')), 'no mobile tab bar when desktop is forced');
    assert.ok(await pp.evaluate(() => window.innerWidth) >= 1200, 'page laid out at desktop width');
    await pp.goto(`${URL}/index.html`);
    await pp.waitForTimeout(1500);
    assert.ok(await pp.evaluate(() => window.innerWidth) >= 1200, 'dashboard laid out at desktop width');
    assert.equal(await pp.textContent('#dashView'), 'Nézet: asztali');
    await pp.click('#dashView'); // back to auto
    assert.equal(await pp.evaluate(() => document.querySelector('meta[name=viewport]').content), 'width=device-width,initial-scale=1');
    await pc.close();
  });
  await check('phone: no console errors', async () => assert.deepEqual(merrors, []));
  await mctx.close();

  await check('package: one click makes a ZIP with every graphic of the match (1920x1080 PNGs) and an _OLVASSEL.txt', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.getElementById('pkgBox').open = true; });
    const before = await page.evaluate(() => JSON.stringify(window.__studio.state.template));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#pkgBtn')]);
    const file = path.join(out, 'package.zip');
    await dl.saveAs(file);
    assert.match(dl.suggestedFilename(), /^Ferfi_Csomag_.*\.zip$/);
    const { unzipSync, strFromU8 } = await import('../graphics/vendor/fflate.js');
    const z = unzipSync(new Uint8Array(readFileSync(file)));
    const pngs = Object.keys(z).filter(n => n.endsWith('.png'));
    assert.ok(pngs.length >= 9, pngs.length + ' images');
    assert.ok(pngs.some(n => /Keret_fotokkal/.test(n)), 'the photo roster is in the package');
    for (const off of ['Intro', 'Kulcsjatekosok', 'Jatekos_kulonleges', 'Vezetoedzo_nyilatkozata']) assert.ok(!pngs.some(n => n.includes(off)), `${off} is unticked by default`);
    for (const n of pngs) { const info = pngInfo(Buffer.from(z[n])); assert.equal(info.width, 1920); assert.equal(info.height, 1080); }
    const readme = strFromU8(z['_OLVASSEL.txt']);
    assert.match(readme, /Adatok frissessége/); assert.match(readme, /GRAFIKAI CSOMAG/);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__studio.state.template)), before, 'what is on screen is untouched');
  });

  await check('package: the coach graphics are in the list, unticked by default, and can be ticked (statement of the team, warnings for the missing photo)', async () => {
    await page.evaluate(() => { localStorage.removeItem('nbia.studio.packageItems.v2'); });
    await page.click('.league-toggle button[data-league="men"]');
    await page.waitForTimeout(400);
    await page.evaluate(() => { document.getElementById('pkgItems').innerHTML = ''; });
    await page.evaluate(() => window.__studio.renderPackageItems?.());
    const state0 = await page.evaluate(() => [...document.querySelectorAll('.pkgItem')].map(x => [x.value, x.checked]));
    assert.ok(state0.length >= 20, 'list rebuilt');
    for (const id of ['coach-home', 'coach-away']) assert.deepEqual(state0.find(x => x[0] === id), [id, false], `${id} is in the list and unticked by default`);
    await page.evaluate(() => document.querySelectorAll('.pkgItem').forEach(x => { x.checked = x.value === 'coach-home' || x.value === 'coach-away'; }));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#pkgBtn')]);
    const file = path.join(out, 'package-coach.zip'); await dl.saveAs(file);
    const { unzipSync, strFromU8 } = await import('../graphics/vendor/fflate.js');
    const z = unzipSync(new Uint8Array(readFileSync(file)));
    const pngs = Object.keys(z).filter(n => n.endsWith('.png'));
    assert.equal(pngs.length, 2, 'one coach graphic per team'); assert.ok(pngs.every(n => /Vezetoedzo_nyilatkozata/.test(n)));
    for (const n of pngs) { const info = pngInfo(Buffer.from(z[n])); assert.equal(info.width, 1920); assert.equal(info.height, 1080); }
    assert.match(strFromU8(z['_OLVASSEL.txt']), /nincs fotó/, 'the package says that the photo is missing');
    await page.evaluate(() => localStorage.removeItem('nbia.studio.packageItems.v2'));
  });

  await check('dashboard: schedule starts with the newest result, last 2 rounds of results and at most 3 upcoming rounds', async () => {
    const dp = await ctx.newPage();
    await dp.goto(`${URL}/index.html`);
    await dp.waitForTimeout(2500);
    for (const lg of ['men', 'women']) {
      await dp.selectOption('#league', lg);
      await dp.waitForTimeout(800);
      const data = JSON.parse(readFileSync(path.join(ROOT, DATA_DIR, `${lg}.json`), 'utf8')).matches;
      const key = m => { const [y, mo, d] = m.date.match(/\d+/g); return `${y}${mo.padStart(2, '0')}${d.padStart(2, '0')} ${m.time || ''}`; };
      const fin = data.filter(m => m.status === 'finished').sort((a, b) => key(b).localeCompare(key(a)));
      const rows = await dp.$$eval('#fixtures tbody tr:not(.fixture-section)', trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim())));
      const sections = await dp.$$eval('#fixtures tr.fixture-section', t => t.length);
      assert.ok(rows.length && sections >= 1, lg + ': rows');
      assert.equal(rows[0][2].replace(/\s+/g, ' ').trim().length > 0, true);
      assert.equal(rows[0][1].replace(/\s+/g, ' '), `${fin[0].date} ${fin[0].time}`.replace(/\s+/g, ' '), `${lg}: first row = newest result`);
      const finRows = rows.filter(r => /\d+\s*[–-]\s*\d+/.test(r[3]));
      const rounds = new Set(finRows.map(r => r[0]));
      assert.ok(rounds.size <= 3, `${lg}: result rounds ${[...rounds]}`); // 2 rounds + the newest (possibly postponed) game
      const minResult = Math.min(...finRows.map(r => parseInt(r[0], 10)));
      const upRounds = new Set(rows.filter(r => !/\d+\s*[–-]\s*\d+/.test(r[3]) && parseInt(r[0], 10) >= minResult).map(r => r[0]));
      assert.ok(upRounds.size <= 3, `${lg}: upcoming rounds ${[...upRounds]}`); // postponed older-round games are extra
    }
    await dp.close();
  });

  await check('dashboard: Csapatok tab has Keret, full statistics (average / total / 40 min, sortable), records, zones and games', async () => {
    const dp = await ctx.newPage();
    const derrs = [];
    dp.on('pageerror', e => derrs.push(e.message));
    await dp.goto(`${URL}/index.html`);
    await dp.waitForTimeout(2500);
    await dp.evaluate(() => document.querySelector('nav button[data-tab="teams"]').click());
    assert.equal(await dp.$$eval('#teamCards .club-panel .open-team', b => b.length), 14);
    await dp.selectOption('#teamPick', { index: 2 });
    await dp.waitForTimeout(400);
    await dp.click('#teamDetail [data-sub="roster"]');
    assert.ok((await dp.$$eval('#teamDetail tbody tr', r => r.length)) >= 8, 'roster');
    await dp.click('#teamDetail [data-sub="stats"]');
    assert.equal(await dp.$$eval('#teamDetail thead th', t => t.length), 33, 'all Hunbasket columns');
    await dp.click('#teamDetail th[data-col="4"]');
    const pts = await dp.$$eval('#teamDetail tbody tr td:nth-child(5)', t => t.slice(0, 4).map(x => parseFloat(x.textContent)));
    assert.deepEqual(pts, [...pts].sort((a, b) => b - a), 'sorted by points, best first');
    for (const kind of ['total', 'per40']) { await dp.click(`#teamDetail [data-kind="${kind}"]`); assert.ok((await dp.$$eval('#teamDetail tbody tr', r => r.length)) >= 8, kind); }
    await dp.click('#teamDetail [data-sub="records"]');
    assert.ok((await dp.$$eval('#teamDetail tbody tr', r => r.length)) >= 20, 'records + zones');
    await dp.click('#teamDetail [data-sub="games"]');
    assert.ok((await dp.$$eval('#teamDetail tbody tr', r => r.length)) >= 10, 'games');
    await dp.selectOption('#teamPick', '');
    assert.ok(await dp.isVisible('#teamCards'));
    assert.deepEqual(derrs, []);
    await dp.close();
  });

  await check('dashboard: Meccslap (one-page match sheet) with story suggestions prints on a single A4 page', async () => {
    const dp = await ctx.newPage();
    const derrs = [];
    dp.on('pageerror', e => derrs.push(e.message));
    await dp.goto(`${URL}/index.html`);
    await dp.waitForTimeout(2500);
    await dp.selectOption('#league', 'men');
    await dp.waitForTimeout(400);
    await dp.selectOption('#home', { index: 3 });
    await dp.waitForTimeout(300);
    await dp.selectOption('#away', { index: 5 });
    await dp.waitForTimeout(300);
    await dp.click('#go');
    await dp.waitForTimeout(1000);
    const txt = await dp.$eval('#matchSheetCard .sheet-body', e => e.innerText);
    assert.match(txt, /MECCSLAP/); assert.match(txt, /Összevetés/i); assert.match(txt, /Kulcsjátékosok/i); assert.match(txt, /Sztori-javaslatok/i);
    assert.ok(!/\.\./.test(txt.replace(/\.\.\./g, '')), 'no double full stops');
    await dp.click('#sheetPrint');
    await dp.evaluate(() => document.body.classList.add('sheet-printing')); // headless print() ends at once and removes the class again
    const pdf = await dp.pdf({ format: 'A4', printBackground: true });
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(pages, 1, 'one page');
    assert.deepEqual(derrs, []);
    await dp.close();
  });

  await check('no console errors in the studio', async () => assert.deepEqual(errors, []));

  // the existing dashboard still loads cleanly
  await check('dashboard index.html still loads without page errors', async () => {
    const p2 = await ctx.newPage();
    const errs = [];
    p2.on('pageerror', e => errs.push(e.message));
    await p2.goto(`${URL}/index.html`);
    await p2.waitForTimeout(2500);
    assert.deepEqual(errs, []);
    await p2.close();
  });
  await check('extra (MKOSZ): photo + QR upload, proportional and free resize of the frames', async () => {
    await page.setViewportSize({ width: 1600, height: 1500 }); // preview and handles fully on screen on any runner
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="extra-men"]');
    await page.waitForTimeout(500);
    await page.setInputFiles('.xbox[data-k="A"] .xFile', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await page.setInputFiles('.xbox[data-k="B"] .xFile', path.join(ROOT, 'tests/fixtures/img/extra-qr.png'));
    await page.waitForTimeout(600);
    const size = async k => [+(await page.$eval(`.xbox[data-k="${k}"] .xW`, e => e.value)), +(await page.$eval(`.xbox[data-k="${k}"] .xH`, e => e.value))];
    const [w0, h0] = await size('B');
    assert.deepEqual([w0, h0], [316, 320]); // the PSD's QR frame
    await page.waitForSelector('.hit[data-id="frameB"]', { timeout: 15000 });
    const hit = await page.$('.hit[data-id="frameB"]'); const bb = await hit.boundingBox();
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForSelector('.hit[data-id="frameB"] .rh[data-c="se"]', { timeout: 10000 });
    const drag = async (dx, dy) => {
      const hb = await (await page.$('.hit[data-id="frameB"] .rh[data-c="se"]')).boundingBox();
      await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down(); await page.mouse.move(hb.x + 8 + dx, hb.y + 8 + dy, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(400);
    };
    await drag(60, 10); // lock on: grows by the same ratio
    const [w1, h1] = await size('B');
    assert.ok(w1 > w0 && Math.abs(w1 / h1 - w0 / h0) < 0.02, `proportional ${w1}x${h1}`);
    await page.uncheck('#xLock');
    await drag(60, 0); // lock off: only the width changes
    const [w2, h2] = await size('B');
    assert.ok(w2 > w1 && h2 === h1, `free ${w2}x${h2}`);
    const png = await page.$eval('#canvas', c => c.toDataURL('image/png'));
    assert.ok(png.length > 1000);
    await page.setViewportSize({ width: 1600, height: 1000 });
  });

  await check('player special: tick columns and move them together as a unit (and put them back)', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="playerspecial-men"]');
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.getElementById('psBox').open = true; });
    const shot = () => page.$eval('#canvas', c => c.toDataURL('image/png'));
    const base = await shot();
    await page.check('.psUnit[data-g="3. oszlop"]');
    await page.fill('#psStep', '30'); await page.dispatchEvent('#psStep', 'change');
    await page.click('.psnudge [data-d="1,0"]');
    await page.waitForTimeout(400);
    const moved = await shot();
    assert.notEqual(moved, base, 'the ticked column moved');
    await page.click('#psUnitReset');
    await page.waitForTimeout(400);
    assert.equal(await shot(), base, 'back at the PSD position');
    await page.uncheck('.psUnit[data-g="3. oszlop"]');
    await page.click('.psnudge [data-d="1,0"]'); // nothing ticked: nothing moves
    await page.waitForTimeout(300);
    assert.equal(await shot(), base);
  });

  await check('background removal (AI, in the browser): the photo gets a transparent background, the slider and undo work', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="playerspecial-men"]');
    await page.waitForTimeout(600);
    await page.setInputFiles('#psPhoto', path.join(ROOT, 'tests/fixtures/img/bg-test.png'));
    await page.waitForTimeout(500);
    await page.click('.bgrow[data-k="photo"] .bgGo');
    await page.waitForFunction(() => document.querySelector('.bgrow[data-k="photo"] .bgMsg')?.textContent.startsWith('Kész'), null, { timeout: 120000 });
    assert.equal(await page.$eval('.bgrow[data-k="photo"] .bgCut', e => e.disabled), false);
    const shot = () => page.$eval('#canvas', c => c.toDataURL('image/png'));
    const a = await shot();
    await page.$eval('.bgrow[data-k="photo"] .bgCut', e => { e.value = 95; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(500);
    assert.notEqual(await shot(), a, 'the slider changes the cut-out');
    await page.click('.bgrow[data-k="photo"] .bgUndo');
    await page.waitForTimeout(500);
    assert.equal(await page.$eval('.bgrow[data-k="photo"] .bgCut', e => e.disabled), true);
  });

  await check('all panels (frames) are resizable shapes: form, head to head and the PSD graphics (edit mode, corner handle)', async () => {
    await page.setViewportSize({ width: 1600, height: 1500 }); // the preview and all four corner handles are on screen on any runner
    for (const id of ['form-men', 'h2h-men', 'roster-men', 'results-women', 'playerspecial-men', 'comparison-men', 'intro-women']) {
      await page.click(`.league-toggle button[data-league="${id.endsWith('women') ? 'women' : 'men'}"]`);
      await page.click(`#templateList button[data-id="${id}"]`);
      await page.waitForTimeout(1800);
      await page.evaluate(() => { document.getElementById('layoutBox').open = true; });
      if (!(await page.$eval('#editMode', e => e.checked))) await page.check('#editMode');
      const shot = () => page.$eval('#canvas', c => c.toDataURL('image/png'));
      const before = await shot();
      const hit = await page.$('.hit[data-id="panel"]'); await hit.scrollIntoViewIfNeeded(); const bb = await hit.boundingBox();
      assert.ok(await selectPanel(page), `${id}: panel selectable`);
      await page.waitForTimeout(300);
      const hb = await (await page.$('.hit[data-id="panel"] .rh[data-c="se"]')).boundingBox();
      await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down(); await page.mouse.move(hb.x + 8 + 90, hb.y + 8 + 40, { steps: 4 }); await page.mouse.up();
      await page.waitForTimeout(500);
      const after = await page.$eval('.hit[data-id="panel"]', e => e.getBoundingClientRect().width);
      assert.ok(after > bb.width + 40, `${id}: panel grew (${bb.width} -> ${after})`);
      assert.notEqual(await shot(), before);
      await page.uncheck('#editMode');
    }
    await page.setViewportSize({ width: 1600, height: 1000 });
  });

  await check('frame = court + outline as one unit: moving the panel carries the court with it (pixel-identical)', async () => {
    await page.setViewportSize({ width: 1600, height: 1500 });
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="roster-men"]');
    await page.waitForTimeout(1800);
    await page.evaluate(() => { document.getElementById('layoutBox').open = true; });
    if (!(await page.$eval('#editMode', e => e.checked))) await page.check('#editMode');
    const hit = await page.$('.hit[data-id="panel"]'); await hit.scrollIntoViewIfNeeded(); const bb = await hit.boundingBox();
    assert.ok(await selectPanel(page), 'panel selectable');
    // a strip of the panel above the table header: only court + border, no dynamic element
    const strip = x => page.evaluate(x0 => Array.from(document.getElementById('canvas').getContext('2d').getImageData(x0, 62, 600, 18).data), x);
    const before = await strip(800);
    await page.focus('body');
    for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowRight'); // 10 x 10 px
    await page.waitForTimeout(600);
    const after = await strip(900);
    let diff = 0;
    for (let i = 0; i < before.length; i++) diff += Math.abs(before[i] - after[i]);
    assert.ok(diff / before.length < 1, `the court moved with the frame (mean diff ${diff / before.length})`);
    await page.uncheck('#editMode');
    await page.setViewportSize({ width: 1600, height: 1000 });
  });

  await check('dashboard: logo line shows every club of the league as a crest tile (men 14, women 11), league label, clean logos, click opens the player report', async () => {
    const dp = await (await hermetic(await browser.newContext({ viewport: { width: 1440, height: 900 } }))).newPage();
    await dp.goto(`${URL}/index.html`);
    await dp.waitForSelector('.club-ribbon .ribbon-team');
    for (const [lg, n, label] of [['men', 14, 'Férfi NB I/A'], ['women', 11, 'Női NB I/A']]) {
      if (lg === 'women') await dp.selectOption('#league', 'women');
      await dp.waitForFunction(c => document.querySelectorAll('.club-ribbon .ribbon-team').length === c && document.querySelector('.club-ribbon').dataset.league, n, { timeout: 15000 });
      assert.equal((await dp.$eval('.ribbon-label b', e => e.textContent)), label);
      assert.equal(await dp.$eval('.club-ribbon', e => e.dataset.league), lg);
      await dp.waitForFunction(() => [...document.querySelectorAll('.ribbon-team img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
      const srcs = await dp.$$eval('.ribbon-team img', is => is.map(i => i.getAttribute('src')));
      assert.ok(srcs.every(x => x.startsWith(`graphics/logos/${lg}/`)), 'transparent studio logos');
      const sizes = await dp.$$eval('.ribbon-team', ts => ts.map(t => t.offsetWidth));
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'all tiles equal');
    }
    await dp.click('.ribbon-team >> nth=0');
    await dp.waitForSelector('.player-modal, #playerReport, .player-report', { timeout: 10000 });
    await dp.context().close();
  });

  await check('dashboard Csapatok: open button sits in the card header row, way back, printable team sheet, clean crests', async () => {
    const dctx = await hermetic(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
    // the crests arrive late (as on a loaded CI runner): a crest that is lazy AND far below the fold then never starts loading, because the overview ribbon's copy is not in the cache yet (this made the check time out only on GitHub, 2026-12-27/28)
    await dctx.route(/\/graphics\/logos\//, async r => { await new Promise(res => setTimeout(res, 1200)); await r.continue(); });
    const dp = await dctx.newPage();
    await dp.addInitScript(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await dp.goto(`${URL}/index.html`);
    await dp.click('nav [data-tab="teams"]');
    await dp.waitForSelector('#teamCards .club-panel .club-panel-head .open-team');
    const same = await dp.$eval('#teamCards .club-panel', c => { const h = c.querySelector('h3').getBoundingClientRect(), b = c.querySelector('.open-team').getBoundingClientRect(); return Math.abs((h.top + h.bottom) / 2 - (b.top + b.bottom) / 2) < 30 && b.left > h.right; });
    assert.ok(same, 'button on the same line as the team name, to its right');
    await dp.waitForFunction(() => [...document.querySelectorAll('#teamCards .club-mark img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
    assert.ok((await dp.$$eval('#teamCards .club-mark img', is => is.every(i => i.getAttribute('src').startsWith('graphics/logos/')))), 'transparent studio logos');
    await dp.click('.open-team >> nth=0');
    await dp.waitForSelector('.team-back');
    await dp.click('.team-print');
    assert.equal(await dp.evaluate(() => window.__printed), 1);
    const secs = await dp.$$eval('#teamPrint h3', h => h.map(x => x.textContent));
    for (const k of ['Keret', 'Rekordok és zónák', 'Mérkőzések']) assert.ok(secs.includes(k), k);
    assert.ok(secs.filter(x => x.startsWith('Statisztika')).length >= 1);
    await dp.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.equal(await dp.evaluate(() => document.body.classList.contains('team-printing') || !!document.getElementById('teamPageStyle')), false, 'print mode cleaned up');
    await dp.click('.team-back');
    await dp.waitForFunction(() => document.getElementById('teamDetail').innerHTML === '' && getComputedStyle(document.getElementById('teamCards')).display !== 'none');
    await dp.context().close();
  });

  await check('key players: the dropdown shows the chosen player, ranks stay for a low-game player, own photo upload works with background removal controls', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="playercompare-men"]');
    await page.waitForSelector('#pc_home');
    const n = await page.$$eval('#pc_home option', o => o.length);
    await page.selectOption('#pc_home', { index: n - 2 });
    await page.waitForTimeout(800);
    const shown = await page.$eval('#pc_home', e => e.selectedIndex);
    assert.equal(shown, n - 2, 'the dropdown keeps the player the graphic uses');
    await page.setInputFiles('.pcUp[data-side="home"]', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await page.waitForSelector('.bgrow[data-k="pcHome"] .bgGo:not([disabled])', { timeout: 15000 });
    const src = await page.evaluate(() => [...document.querySelectorAll('#fields .field')].find(f => f.querySelector('.lbl span')?.textContent.startsWith('Hazai logó'))?.querySelector('.lbl em')?.title);
    assert.equal(src, 'Feltöltött fotó');
    await page.waitForFunction(() => Math.round(window.__studio.report().boxes['home.logo']?.[3]) === 900, null, { timeout: 15000 });
    const bx = await page.evaluate(() => window.__studio.report().boxes['home.logo']);
    assert.ok(Math.abs(bx[3] - 900) < 1, `uploaded photo is 900 px tall by default (${bx[3]})`);
    // pictures can be resized by their corner handles (proportional, feet stay on the panel's bottom edge)
    if (!(await page.isVisible('#editMode'))) await page.locator('#layoutBox summary').click();
    await page.check('#editMode');
    await page.waitForSelector('.hit[data-id="home.logo"]');
    // the stat texts lie over the photo, so a mouse click would hit them: send the selection events to the photo's own hit area
    await page.evaluate(() => window.__studio.selectElement('home.logo'));
    await page.waitForSelector('.hit[data-id="home.logo"] .rh[data-c="ne"]');
    const hb = await (await page.$('.hit[data-id="home.logo"] .rh[data-c="ne"]')).boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 - 60, hb.y + hb.height / 2 + 60, { steps: 6 }); await page.mouse.up();
    await page.waitForFunction(b => window.__studio.report().boxes['home.logo'][3] < b - 20, bx[3], { timeout: 10000 });
    const b2 = await page.evaluate(() => window.__studio.report().boxes['home.logo']);
    assert.ok(Math.abs((b2[0] + b2[2] / 2) - (bx[0] + bx[2] / 2)) < 2 && Math.abs((b2[1] + b2[3]) - (bx[1] + bx[3])) < 2, 'the picture keeps its centre line and its feet');
    assert.ok(Math.abs(b2[2] / b2[3] - bx[2] / bx[3]) < 0.01, 'proportional');
    await page.uncheck('#editMode');
    await page.click('.pcUpClear[data-side="home"]');
    // statistical categories: unticking rows removes them and the panel shrinks with them
    const ph = () => page.evaluate(() => window.__studio.report().boxes['panel'][3]);
    const h9 = await ph();
    for (const k of ['fg2_pct', 'fg3_pct', 'ft_pct', 'stl', 'tov']) await page.uncheck(`.pcRow[data-k="${k}"]`);
    await page.waitForFunction(h => window.__studio.report().boxes['panel'][3] < h - 400, h9, { timeout: 15000 });
    assert.ok(Math.abs((h9 - await ph()) - 5 * 90.6667) < 1, 'the panel is five rows shorter');
    assert.equal(await page.evaluate(() => Object.keys(window.__studio.report().boxes).filter(id => /^label\./.test(id)).length), 4);
    for (const k of ['fg2_pct', 'fg3_pct', 'ft_pct', 'stl', 'tov']) await page.check(`.pcRow[data-k="${k}"]`);
    await page.waitForFunction(h => Math.abs(window.__studio.report().boxes['panel'][3] - h) < 1, h9, { timeout: 15000 });
  });

  await check('live statistics: paste the feed, pick team / player / variant, values follow, no relay = clear message', async () => {
    const until = (n, fn, arg, o) => page.waitForFunction(fn, arg, o).catch(e => { throw new Error(`live test: wait #${n} timed out (${e.message.split('\n')[0]})`); });
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="livestat-women"]');
    await page.waitForSelector('#liveCode');
    await page.selectOption('#bugMode', 'auto'); // the strip is placed for the score bug of the game's host
    assert.match(await page.textContent('#liveInfo'), /Még nincs élő meccs/, 'nothing loaded: stated, nothing invented');
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    await page.fill('#liveCode', 'https://netcasting4.webpont.com/?whun_135563'); await page.dispatchEvent('#liveCode', 'change');
    if (!(await page.isVisible('#livePaste'))) await page.click('details:has(#livePaste) > summary'); // open by default while no game is loaded
    assert.equal(await page.getAttribute('#liveOpenRow a', 'href'), 'https://netcasting4.webpont.com/storage/fullwhun_135563.html', 'ready-made link to the feed of the entered game');
    await page.fill('#livePaste', '<!DOCTYPE html><html><head><title>ETO BASKET - VBW CEKK CEGLÉD</title></head></html>'); await page.click('#livePasteGo');
    await until(13, () => /weboldal \(HTML\)/.test(document.getElementById('liveInfo').textContent), null, { timeout: 15000 });
    await page.fill('#livePaste', 'half a feed {"i":'); await page.click('#livePasteGo');
    await until(1, () => /nem értelmezhető/.test(document.getElementById('liveInfo').textContent), null, { timeout: 15000 });
    await page.fill('#livePaste', feed); await page.click('#livePasteGo');
    await page.waitForSelector('#livePlayer option[value="B203034"]', { state: 'attached' });
    const val = (id, k = 'text') => page.evaluate(([i, kk]) => window.__studio.current().values?.[i]?.[kk], [id, k]);
    await until(2, () => window.__studio.current().values?.name?.text === 'GÁLOS Hanna Andrea', null, { timeout: 15000 });
    assert.equal(await val('c0.value'), '15'); assert.equal(await val('c1.value'), '5');
    assert.equal(await val('photo', 'src'), 'photo/B203034', 'the official roster photo');
    await page.selectOption('#liveVariant', 'shooting');
    await until(3, () => window.__studio.current().values?.['c1.value']?.text === '4/5 (80%)', null, { timeout: 15000 });
    await page.selectOption('#liveVariant', 'full');
    await until(4, () => window.__studio.current().values?.['c0.value']?.text === '25:18', null, { timeout: 15000 });
    await page.selectOption('#livePlayer', 'B20186');
    await until(5, () => /WENINGER/.test(window.__studio.current().values?.name?.text || ''), null, { timeout: 15000 });
    await page.selectOption('#liveSide', 'away');
    await until(6, () => /KOBOL/.test(window.__studio.current().values?.name?.text || ''), null, { timeout: 15000 });
    assert.match(await page.inputValue('#fileName'), /^Noi_Elo_statisztika_/);
    // a thin strip, on the score bug's level and centred in the gap left of it (full variant is the wide one); top-left on request; the zone guide is preview-only
    const pb = () => page.evaluate(() => window.__studio.report().boxes['panel']);
    let bx = await pb();
    assert.ok(bx[3] <= 150 && Math.abs(bx[0] + bx[2] / 2 - 600) <= 1 && Math.abs(bx[1] + bx[3] / 2 - 988) <= 12 && bx[0] + bx[2] < 1200, `strip on the score bug level, centred in the gap (${bx})`);
    await page.selectOption('#liveVariant', 'basic');
    await until(10, () => Math.round(window.__studio.report().boxes['panel'][2]) === 606, null, { timeout: 15000 });
    await page.check('.liveStat[value="stl"]'); // the commentator ticks one more stat
    await until(12, () => Math.round(window.__studio.report().boxes['panel'][2]) === 676, null, { timeout: 15000 });
    await page.selectOption('#liveCorner', 'tl');
    await until(11, () => window.__studio.report().boxes['panel'][1] < 100, null, { timeout: 15000 });
    assert.equal(await page.isVisible('#zoneGuide'), true, 'zone guide shown by default');
    await page.uncheck('#zoneToggle'); assert.equal(await page.isVisible('#zoneGuide'), false);
    await page.check('#zoneToggle'); assert.equal(await page.isVisible('#zoneGuide'), true);
    await page.selectOption('#liveCorner', 'gap');
    await until(12, () => window.__studio.report().boxes['panel'][1] > 800, null, { timeout: 15000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    const file = path.join(out, 'livestat-women-away.png'); await dl.saveAs(file);
    const info = pngInfo(readFileSync(file)); assert.equal(info.width, 1920); assert.equal(info.colorType, 6);
    // the relay (tools/serve.py /live) is intercepted so the test never touches the network: first it fails, then it answers with the saved feed
    let relayUrl = '';
    await page.route('**/live?*', route => { relayUrl = route.request().url(); route.fulfill({ status: 502, contentType: 'text/plain', body: 'upstream unreachable' }); });
    await page.click('#liveLoad');
    await until(7, () => /nem érhető el/.test(document.getElementById('liveInfo').textContent), null, { timeout: 15000 });
    assert.match(relayUrl, /\/live\?game=whun_135563&kind=full$/, 'asks the relay for the full feed of the game code');
    assert.ok(await val('name'), 'the game stays loaded when the relay fails');
    await page.unroute('**/live?*');
    await page.route('**/live?*', route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    await page.click('#liveLoad');
    await until(8, () => /végeredmény · frissítve/.test(document.getElementById('liveInfo').textContent), null, { timeout: 15000 });
    await until(9, () => /KOBOL/.test(window.__studio.current().values?.name?.text || ''), null, { timeout: 15000 }); // a refresh keeps the chosen player
    await page.unroute('**/live?*');
    await page.selectOption('#bugMode', 'off');
  });

  await check('live team comparison: scoreboard look, ticked statistics, values from the pasted feed, export', async () => {
    const until = (n, fn, arg, o) => page.waitForFunction(fn, arg, o).catch(e => { throw new Error(`live team test: wait #${n} timed out (${e.message.split('\n')[0]})`); });
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="liveteam-women"]');
    await page.waitForSelector('#liveCode');
    assert.equal(await page.isVisible('#livePlayer'), false, 'no player choice on the team comparison');
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    if (!(await page.isVisible('#livePaste'))) await page.click('details:has(#livePaste) > summary');
    await page.fill('#livePaste', feed); await page.click('#livePasteGo');
    await until(1, () => window.__studio.current().values?.scoreH?.text === '90', null, { timeout: 15000 });
    const val = (id, k = 'text') => page.evaluate(([i, kk]) => window.__studio.current().values?.[i]?.[kk], [id, k]);
    assert.equal(await val('scoreA'), '48'); assert.equal(await val('logoH', 'src'), 'women/sercounigyor');
    assert.equal(await val('r0.label'), 'FG'); assert.match(await val('r0.h'), /^\d+\/\d+ \(\d+%\)$/);
    await page.uncheck('.liveTeamStat[value="fg"]'); await page.check('.liveTeamStat[value="stl"]');
    await until(2, () => window.__studio.current().values?.['r0.label']?.text === '3P', null, { timeout: 15000 });
    assert.equal(await val('r6.label'), undefined, 'six rows so far');
    await page.check('.liveTeamStat[value="blk"]');
    await until(3, () => window.__studio.current().values?.['r6.label']?.text === 'TOV' && window.__studio.current().values?.['r5.label']?.text === 'BLK', null, { timeout: 15000 }); // one more ticked stat: one more row
    assert.equal(await val('time'), 'VÉGE', 'a finished game says VÉGE instead of a clock');
    assert.match(await page.inputValue('#fileName'), /^Noi_Elo_statisztika_/);
    await page.click('#exportBtn', { trial: true }).catch(() => {});
  });

  await check('live three leaders: top three by VAL per team, ticked stats, VAL not shown unless ticked, plain white boxes, no scores', async () => {
    const until = (n, fn, arg, o) => page.waitForFunction(fn, arg, o).catch(e => { throw new Error(`live leaders test: wait #${n} timed out (${e.message.split('\n')[0]})`); });
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="liveleaders-women"]');
    await page.waitForSelector('#liveCode');
    assert.equal(await page.isVisible('#livePlayer'), false, 'no single-player choice here');
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    if (!(await page.isVisible('#livePaste'))) await page.click('details:has(#livePaste) > summary');
    await page.fill('#livePaste', feed); await page.click('#livePasteGo');
    await until(1, () => window.__studio.current().values?.title2?.text === 'TELJESÍTMÉNYEK', null, { timeout: 15000 });
    const val = (id, k = 'text') => page.evaluate(([i, kk]) => window.__studio.current().values?.[i]?.[kk], [id, k]);
    assert.equal(await val('h0.name'), 'GÁLOS Hanna Andrea', 'the best VAL of the home team first');
    assert.deepEqual([await val('h0.c0.label'), await val('h0.c1.label'), await val('h0.c2.label')], ['PTS', 'REB', 'AST'], 'default stats, no VAL');
    assert.equal(await val('h0.c3.label'), undefined);
    assert.equal(await val('scoreH'), undefined, 'no big scores on this graphic'); assert.equal(await val('time'), undefined, 'no game time either');
    await page.fill('.liveLeaderHex[data-k="outline"]', '#ffcc00');
    await until(4, () => window.__studio.current().values?.['h0.photo']?.outline?.color === '#ffcc00' && window.__studio.current().values['h0.photo'].outline.size === 3, null, { timeout: 15000 }); // 3 px outline behind the photos, colour by hex
    await page.uncheck('#liveLeaderOutlineOn');
    await until(5, () => window.__studio.current().values?.['h0.photo']?.outline === null, null, { timeout: 15000 });
    await page.check('#liveLeaderOutlineOn');
    assert.equal(await val('h0.photo', 'shadow') !== null, true, 'shadow on by default');
    await page.uncheck('#liveLeaderShadowOn'); await until(6, () => window.__studio.current().values?.['h0.photo']?.shadow === null, null, { timeout: 15000 }); await page.check('#liveLeaderShadowOn');
    await page.fill('.liveLeaderHex[data-k="name"]', '#ff0000'); await page.fill('.liveLeaderHex[data-k="label"]', '#00ff00'); await page.fill('.liveLeaderHex[data-k="value"]', '0000ff');
    await until(3, () => { const v = window.__studio.current().values; return v?.['h0.name']?.color === '#ff0000' && v?.['a2.name']?.color === '#ff0000' && v?.['h1.c0.label']?.color === '#00ff00' && v?.['a0.c2.value']?.color === '#0000ff'; }, null, { timeout: 15000 }); // one colour per category, the same for every player
    await page.check('.liveLeaderStat[value="eff"]');
    await until(2, () => window.__studio.current().values?.['h0.c3.label']?.text === 'VAL', null, { timeout: 15000 }); // VAL ticked: one more box, like any other stat
    await page.evaluate(() => { const r = document.getElementById('liveLeaderShadowSize'); r.value = '30'; r.dispatchEvent(new Event('input', { bubbles: true })); }); // adjustable shadow size
    await until(7, () => window.__studio.current().values?.['h0.photo']?.shadow?.blur === 30, null, { timeout: 15000 });
    assert.match(await page.inputValue('#fileName'), /^Noi_Elo_statisztika_/);
    // the live settings are remembered and shared by both tabs: the men's graphic shows the same colours / outline / shadow, and they survive a reload
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="liveleaders-men"]');
    await page.waitForSelector('.liveLeaderHex[data-k="name"]');
    assert.equal(await page.inputValue('.liveLeaderHex[data-k="name"]'), '#ff0000'); assert.equal(await page.inputValue('.liveLeaderHex[data-k="outline"]'), '#ffcc00'); assert.equal(await page.inputValue('#liveLeaderShadowSize'), '30');
    await page.reload(); await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
    await page.waitForSelector('.liveLeaderHex[data-k="name"]', { timeout: 15000 });
    assert.equal(await page.inputValue('.liveLeaderHex[data-k="value"]'), '#0000ff', 'remembered after a reload'); assert.equal(await page.inputValue('#liveLeaderShadowSize'), '30');
  });

  await check('score bug: graphics keep out of the zone (large / small / off), the setting is remembered, the zone guide follows', async () => {
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="results-men"]');
    await page.waitForSelector('#bugMode');
    const panel = () => page.evaluate(() => { // the panel on the canvas, after the global move / scale (which includes the fit)
      const r = window.__studio.report(), b = r.boxes.panel, g = r.global, X = x => (x - 960) * g.scale + 960 + g.dx, Y = y => (y - 540) * g.scale + 540 + g.dy;
      return { fit: r.fit, box: [X(b[0]), Y(b[1]), X(b[0] + b[2]), Y(b[1] + b[3])] };
    });
    await page.selectOption('#bugMode', 'off');
    await page.waitForFunction(() => window.__studio.report().fit === null, null, { timeout: 15000 });
    let r = await panel(); assert.ok(r.box[2] > 1410 && r.box[3] > 945, `off: the results panel covers the corner (${r.box})`);
    assert.equal(await page.isVisible('#zoneGuide'), false, 'no zone guide when switched off');
    await page.selectOption('#bugMode', 'large');
    await page.waitForFunction(() => window.__studio.report().fit !== null, null, { timeout: 15000 });
    r = await panel(); assert.ok(r.box[3] <= 925.5 || r.box[2] <= 1200.5, `large: out of the large zone (${r.box})`);
    assert.match(await page.textContent('#renderReport'), /eredményjelző miatt/, 'the change is stated');
    assert.equal(await page.getAttribute('#zoneGuide', 'data-size'), 'large');
    await page.selectOption('#bugMode', 'small');
    await page.waitForFunction(() => window.__studio.report().fit !== null && window.__studio.report().fit.s > 0.97, null, { timeout: 15000 });
    r = await panel(); assert.ok(r.box[3] <= 945.5 || r.box[2] <= 1410.5, `small: out of the small zone (${r.box})`);
    assert.equal(await page.getAttribute('#zoneGuide', 'data-size'), 'small');
    assert.equal(await page.evaluate(() => localStorage.getItem('nbia.studio.bug.v1')), '"small"', 'the setting is remembered');
    // a graphic that does not reach the zone is not touched
    await page.click('#templateList button[data-id="form-men"]');
    await page.waitForFunction(() => window.__studio.report().boxes.panel && window.__studio.report().boxes.panel[2] > 900 && window.__studio.report().boxes.panel[1] < 100, null, { timeout: 15000 });
    // wait for the form graphic's own fit (a stale report of the results panel's fit can still be there right after the template switch), then it must be null
    await page.waitForFunction(() => window.__studio.report().fit === null, null, { timeout: 15000 }).catch(() => {});
    assert.equal(await page.evaluate(() => window.__studio.report().fit), null, 'the form graphic (top-left corner) is clear of the zone: unchanged');
    // the export itself is the fitted picture (a PNG of the standard size)
    await page.click('#templateList button[data-id="referees-men"]');
    await page.selectOption('#bugMode', 'large');
    await page.waitForFunction(() => window.__studio.report().fit?.kind === 'up', null, { timeout: 15000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    const file = path.join(out, 'referees-men-fitted.png'); await dl.saveAs(file);
    const info = pngInfo(readFileSync(file)); assert.equal(info.width, 1920); assert.equal(info.height, 1080);
    await page.selectOption('#bugMode', 'off');
  });

  await check('coach interview graphic: name + logo from the data, quote typed in both looks, long text shrinks, own photo, export', async () => {
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="coach-women"]');
    await page.waitForSelector('#coachQuote');
    await page.selectOption('#teamSel', 'sercounigyor');
    await page.waitForSelector('#coachQuote');
    const val = (id, k = 'text') => page.evaluate(([i, kk]) => window.__studio.current().values?.[i]?.[kk], [id, k]);
    const wait = (label, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).catch(e => { throw new Error(`coach test: ${label} timed out`); });
    await wait('name', () => !!window.__studio.current().values?.name?.text);
    assert.ok(await val('name'), 'the head coach comes from the Hunbasket team page');
    assert.equal(await val('logo', 'src'), 'women/sercounigyor');
    assert.match(await page.textContent('#notices'), /Még nincs nyilatkozat/, 'no quote yet: stated, nothing invented');
    assert.equal(await val('quote'), '', 'an empty quote draws nothing');
    // typed quote, the PSD's small caps by default, plain capitals on request
    await page.fill('#coachQuote', 'Els\u0151 bekezd\u00e9s a mérk\u0151z\u00e9sr\u0151l.\nM\u00e1sodik bekezd\u00e9s.'); await page.dispatchEvent('#coachQuote', 'change');
    await wait('quote', () => /Második/.test(window.__studio.current().values?.quote?.text || ''));
    assert.equal(await val('quote', 'caseMode'), 'smallcaps');
    await page.selectOption('#coachLook', 'caps');
    await wait('look', () => window.__studio.current().values?.quote?.caseMode === 'caps');
    // a long text shrinks to fit the box (it is reported as scaled), a short one keeps the PSD size
    const sizeOf = () => page.evaluate(() => window.__studio.report().sizes.quote);
    assert.ok(Math.abs(await sizeOf() - 45.83) < 0.01, 'short text: the PSD size');
    const long = Array.from({ length: 90 }, (_, i) => 'hosszú mondat a felkészülésről ' + i + '.').join(' ');
    await page.fill('#coachQuote', long); await page.dispatchEvent('#coachQuote', 'change');
    await wait('shrink', () => window.__studio.report().sizes.quote < 40);
    assert.ok(await sizeOf() < 40 && await sizeOf() >= 45.83 * 0.45 - 0.01, `long text shrinks (${await sizeOf()})`);
    // own photo (cut-out upload): drawn in the PSD's photo box, standing on the panel bottom
    await page.fill('#coachQuote', 'Röv\u00eddebb sz\u00f6veg.'); await page.dispatchEvent('#coachQuote', 'change');
    await page.setInputFiles('#coachPhoto', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await wait('photo', () => window.__studio.current().values?.photo?.src === 'upload/coachPhoto' && !!window.__studio.report().boxes.photo);
    const pb = await page.evaluate(() => window.__studio.report().boxes.photo);
    assert.ok(Math.abs(pb[1] + pb[3] - 936) < 1 && pb[0] >= 43 - 1 && pb[0] + pb[2] <= 613 + 1, `photo in the PSD's box, feet on the panel bottom (${pb})`);
    // export
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
    const file = path.join(out, 'coach-women.png'); await dl.saveAs(file);
    const info = pngInfo(readFileSync(file)); assert.equal(info.width, 1920); assert.equal(info.height, 1080); assert.equal(info.colorType, 6);
    assert.match(dl.suggestedFilename(), /^Noi_Vezetoedzo_nyilatkozata_/);
    await page.click('#coachQuoteClear');
    await wait('clear', () => window.__studio.current().values?.quote?.text === '');
    await page.click('#coachPhotoClear');
    // the collected BB1 pre-match statements (men): one click fills the quote and the speaker's name; the name can go back to the Hunbasket coach
    await page.click('.league-toggle button[data-league="men"]');
    await page.click('#templateList button[data-id="coach-men"]');
    await page.waitForSelector('#coachQuote');
    await page.selectOption('#teamSel', 'kecskemet');
    await wait('statements listed', () => document.querySelectorAll('#coachStmts .stmt').length >= 1);
    assert.match(await page.textContent('#coachStmts .stmt'), /Sztojan Ivkovics/);
    const hbName = await val('name');
    await page.click('#coachStmts .stmt');
    await wait('statement used', () => window.__studio.current().values?.name?.text === 'Sztojan Ivkovics' && (window.__studio.current().values?.quote?.text || '').length > 100);
    assert.match(await val('quote', 'source'), /BB1\.hu előzetes/);
    assert.ok((await page.inputValue('#coachQuote')).length > 100, 'the text is in the quote box (editable)');
    await page.click('#coachNameReset');
    await wait('name reset', () => window.__studio.current().values?.name?.text && window.__studio.current().values.name.text !== 'Sztojan Ivkovics');
    assert.equal(await val('name'), hbName, 'back to the Hunbasket head coach');
    // a team without collected statements says so (women: BB1 covers the men)
    await page.click('.league-toggle button[data-league="women"]');
    await page.click('#templateList button[data-id="coach-women"]');
    await page.waitForSelector('#coachStmts');
    await wait('none message', () => /nincs gyűjtött előzetes-nyilatkozat/.test(document.getElementById('coachStmts')?.textContent || ''));
  });

  await check('desktop studio: the sidebar width can be dragged, is remembered and resets on double click; nothing overflows sideways', async () => {
    const sp = await (await hermetic(await browser.newContext({ viewport: { width: 1600, height: 900 } }))).newPage();
    await sp.goto(`${URL}/graphics/index.html`);
    await sp.waitForSelector('body[data-ready="1"]');
    const w = () => sp.$eval('.controls', e => Math.round(e.getBoundingClientRect().width));
    const w0 = await w();
    const bb = await (await sp.$('#splitter')).boundingBox();
    await sp.mouse.move(bb.x + 5, bb.y + 150); await sp.mouse.down(); await sp.mouse.move(bb.x + 5 + 200, bb.y + 150, { steps: 5 }); await sp.mouse.up();
    const w1 = await w();
    assert.ok(w1 > w0 + 150, `wider ${w0} -> ${w1}`);
    await sp.reload(); await sp.waitForSelector('body[data-ready="1"]');
    assert.equal(await w(), w1, 'remembered');
    assert.equal(await sp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'no horizontal page scroll');
    await sp.dblclick('#splitter');
    assert.equal(await w(), w0, 'reset');
    await sp.context().close();
  });

  const isLive = u => u.pathname === '/live'; // exactly the relay: the glob '**/live?*' would also catch /live-state (the ? matches the dash)
  // OBS overlay: any game / graphic from a link alone, transparent, self-updating, survives a reload (the OBS "refresh cache" hotkey)
  await check('Eredményjelző: every commentator can put it on air, the codes can be typed, and the overlay draws it', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await sctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cp = await sctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); // a commentator: no admin key
    await cp.fill('#game', 'whun_135577'); await cp.dispatchEvent('#game', 'change');
    await cp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="livescore"]:not([disabled])'));
    assert.match(await cp.locator('.catLink[data-g="livescore"]').inputValue(), /\/graphics\/overlay\.html\?game=whun_135577&show=livescore$/);
    await cp.click('.onairBtn[data-g="livescore"]'); await cp.waitForSelector('#scMode');
    assert.equal(await cp.getAttribute('.scName[data-side="home"]', 'placeholder'), 'ETO', "the club's own code is the suggestion");
    await cp.selectOption('#scMode', 'name'); await cp.fill('.scName[data-side="home"]', 'etob'); await cp.dispatchEvent('.scName[data-side="home"]', 'change');
    await cp.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135577', { cache: 'no-store' })).json(); return j.state.scoreMode === 'name' && j.state.scoreNames?.home === 'ETOB'; }, null, { timeout: 15000 });
    const ov = await sctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=whun_135577&show=livescore`);
    await ov.waitForFunction(() => window.__overlay.drawn().startsWith('livescore|') && /90–48/.test(window.__overlay.status()), null, { timeout: 30000 });
  });
  await check('Kezdő 5: every commentator sees the graphics (owner 2026-12-11), the order can be shuffled and the overlay follows it', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await kctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cp = await kctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); // a commentator: no admin key
    await cp.fill('#game', 'whun_135588'); await cp.dispatchEvent('#game', 'change');
    await cp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    assert.equal(await cp.locator('.onairBtn[data-g="livestart"]').count(), 1, 'a commentator has the Kezdő 5 button'); assert.equal(await cp.locator('.catLink[data-g="livestart"]').count(), 1, 'and its link');
    const ap = await kctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defaultLook');
    await ap.fill('#game', 'whun_135588'); await ap.dispatchEvent('#game', 'change');
    await ap.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="livestart"]:not([disabled])'));
    assert.match(await ap.locator('.catLink[data-g="livestart"]').inputValue(), /\/graphics\/overlay\.html\?game=whun_135588&show=livestart$/, 'its own link');
    await ap.click('.onairBtn[data-g="livestart"]'); await ap.waitForSelector('#opts .stUp');
    const rows = () => ap.$$eval('#opts [data-side="home"][data-code]', r => r.map(e => e.dataset.code));
    const before = await rows(); assert.ok(before.length >= 2);
    await ap.locator('#opts [data-side="home"][data-code] .stDown').first().click();
    await ap.waitForFunction(() => /Mentve/.test(document.getElementById('pushInfo').textContent), null, { timeout: 15000 });
    const after = await rows(); assert.equal(after[0], before[1]); assert.equal(after[1], before[0], 'the first card moved down one place');
    const ov = await kctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=whun_135588&show=livestart`);
    await ov.waitForFunction(() => window.__overlay.drawn().startsWith('livestart|'), null, { timeout: 30000 });
    await ap.click('#opts .stReset[data-side="home"]'); assert.deepEqual(await rows(), before, 'the reset button restores the default order');
    await ap.click('.onairBtn[data-g="livecourt"]'); await ap.waitForSelector('#cMode'); assert.equal(await cp.locator('.onairBtn[data-g="livecourt"]').count(), 0, 'the court version (Pálya) is hidden from the commentators by default (owner 2026-12-12), the admin link has it');
    assert.equal(await ap.isChecked('#kOutlineOn'), false, 'the court version starts with its own outline settings');
    await ap.fill('#kOutlineHex', 'ffc929'); await ap.waitForFunction(() => document.getElementById('kOutlineColor').value === '#ffc929', null, { timeout: 5000 }); // the hexa field drives the colour picker
    await ap.check('#kOutlineOn');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135588', { cache: 'no-store' })).json(); return j.state.courtOutlineOn === true && j.state.courtOutlineColor === '#ffc929' && !j.state.startOutlineOn; }, null, { timeout: 15000 });
    await ap.selectOption('#cMode', 'circle'); await ap.click('#opts .cBigger[data-k="photo"]'); await ap.click('#opts .cBigger[data-k="photo"]');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135588', { cache: 'no-store' })).json(); return j.state.courtMode === 'circle' && j.state.courtScale?.photo === 120; }, null, { timeout: 15000 });
    await ap.fill('.cLogo[data-side="home"][data-axis="x"]', '700'); await ap.dispatchEvent('.cLogo[data-side="home"][data-axis="x"]', 'change'); await ap.click('#opts .cFitBigger');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135588', { cache: 'no-store' })).json(); return j.state.courtLogos?.home?.x === 700 && j.state.courtFit?.s === 90; }, null, { timeout: 15000 });
    const cov = await kctx.newPage(); await cov.goto(`${URL}/graphics/overlay.html?game=whun_135588&show=livecourt`); await cov.waitForFunction(() => window.__overlay.drawn().startsWith('livecourt|'), null, { timeout: 30000 });
    await ap.click('.onairBtn[data-g="livestart"]'); await ap.waitForSelector('#opts .stBigger');
    assert.equal(await ap.isChecked('#kOutlineOn'), false, 'changing the court outline did not change the card version'); assert.equal(await ap.inputValue('#kOutlineHex'), '#ffffff');
    await ap.click('#opts .stBigger'); await ap.click('#opts .stBigger'); assert.equal(await ap.textContent('#stSizeOut'), '120%', 'two clicks of "Nagyobb" = +20 % for all photos');
    await ap.check('#kOutlineOn'); await ap.waitForFunction(() => /Mentve/.test(document.getElementById('pushInfo').textContent), null, { timeout: 15000 });
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135588', { cache: 'no-store' })).json(); return j.state.startPhotoScale === 120 && j.state.startOutlineOn === true; }, null, { timeout: 15000 });
    // the club logo OR its name (default the logo), and a size for the starters' points (owner 2026-12-11)
    assert.equal(await ap.inputValue('#kTeam'), 'logo', 'default: the club logo');
    await ap.selectOption('#kTeam', 'name'); await ap.click('#opts .ptBigger'); await ap.click('#opts .ptBigger'); await ap.click('#opts .ptSmaller');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135588', { cache: 'no-store' })).json(); return j.state.startTeam === 'name' && j.state.startPtsScale === 110; }, null, { timeout: 15000 });
  });
  await check('Builder: a link per live graphic always shows its own graphic, whatever the builder has on air', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1100 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const lp = await bctx.newPage();
    await lp.goto(`${URL}/graphics/live.html`);
    // the look is the owner's global setting: a commentator's page has no look control at all (owner 2026-11-30)
    assert.equal(await lp.locator('#defaultLook').count(), 0, 'no look setting on the commentator link'); assert.equal(await lp.isVisible('#defaultsBox'), false);
    await lp.fill('#game', 'https://netcasting4.webpont.com/?whun_135570'); await lp.dispatchEvent('#game', 'change');
    await lp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    assert.equal(await lp.locator('.catLink').count(), 7, 'seven category links under the main link (team comparison, three leaders, player insert, advanced stats, scoreboard, Kezdő 5, court; the Kezdő 5 graphics are open to commentators since 2026-12-11)');
    const link = g => lp.locator(`.catLink[data-g="${g}"]`).inputValue();
    assert.match(await link('liveleaders'), /\/graphics\/overlay\.html\?game=whun_135570&show=liveleaders$/);
    await lp.click('.onairBtn[data-g="liveteam"]'); // the builder puts the team comparison on air
    const leaders = await bctx.newPage(); await leaders.goto(await link('liveleaders'));
    await leaders.waitForFunction(() => window.__overlay.drawn().startsWith('liveleaders|') && /90–48/.test(window.__overlay.status()), null, { timeout: 30000 });
    const main = await bctx.newPage(); await main.goto(await lp.inputValue('#link'));
    await main.waitForFunction(() => window.__overlay.drawn().startsWith('liveteam|'), null, { timeout: 30000 });
    // the builder switches the main link to the player insert, then off: the leaders link stays what it is
    await lp.click('.onairBtn[data-g="livestat"]'); await main.waitForFunction(() => window.__overlay.onAir().graphic === 'livestat', null, { timeout: 15000 });
    await lp.click('.onairBtn[data-g="off"]'); await main.waitForFunction(() => window.__overlay.onAir().graphic === 'off', null, { timeout: 15000 });
    assert.equal(await leaders.evaluate(() => window.__overlay.onAir().graphic), 'liveleaders', 'a category link ignores what is on air');
    assert.ok(await leaders.evaluate(() => window.__overlay.drawn().startsWith('liveleaders|')), 'and keeps drawing its graphic');
    // its settings still follow the builder: a ticked statistic of the three leaders reaches the link
    await lp.click('.onairBtn[data-g="liveleaders"]');
    await lp.waitForSelector('.lStat[value="stl"]'); await lp.check('.lStat[value="stl"]');
    await leaders.waitForFunction(() => (window.__overlay.onAir().live.leaderStats || []).includes('stl'), null, { timeout: 15000 });
    assert.equal(await leaders.evaluate(() => window.__overlay.onAir().graphic), 'liveleaders');
    await bctx.close();
  });

  await check('OBS overlay: three graphics of one game at once, from the link only, reload keeps working', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const octx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    let relayHits = 0;
    await octx.route(isLive, route => { relayHits++; route.fulfill({ status: 200, contentType: 'text/plain', body: feed }); });
    const pages = [];
    for (const g of ['liveteam', 'liveleaders', 'livestat']) {
      const op = await octx.newPage(); pages.push(op);
      await op.goto(`${URL}/graphics/overlay.html?game=whun_135563&g=${g}&refresh=2`);
      await op.waitForFunction(() => /90–48/.test(window.__overlay?.status() || ''), null, { timeout: 30000 });
    }
    const opaque = op => op.evaluate(() => { const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return [c.width, c.height, n, d[3]]; });
    for (const op of pages) { const [w, h, n, corner] = await opaque(op); assert.equal(w, 1920); assert.equal(h, 1080); assert.ok(n > 50000, 'something is drawn'); assert.equal(corner, 0, 'the rest is transparent'); }
    await pages[0].reload(); // a reload starts over from the same link
    await pages[0].waitForFunction(() => /90–48/.test(window.__overlay?.status() || ''), null, { timeout: 30000 });
    assert.ok((await opaque(pages[0]))[2] > 50000);
    const before = relayHits; await pages[1].waitForTimeout(2600); assert.ok(relayHits > before, 'polls the relay by itself');
    // a failing relay keeps the last picture and never shows an error on screen
    await octx.unroute(isLive); await octx.route(isLive, route => route.fulfill({ status: 502, body: 'down' }));
    await pages[2].waitForFunction(() => /hiba/.test(window.__overlay.status()), null, { timeout: 15000 });
    assert.ok((await opaque(pages[2]))[2] > 5000, 'the last good picture stays');
    await octx.close();
  });
  await check('Advanced stats (statbuilt): the overlay draws from /stat and keeps the picture when it fails; the builder lists every stat and puts the ticked ones on air', async () => {
    const fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8'), feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const isStat = u => u.pathname === '/stat';
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    let hits = 0, asked = '';
    await ctx.route(isStat, route => { hits++; asked = route.request().url(); route.fulfill({ status: 200, contentType: 'application/json', body: fx }); });
    await ctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const op = await ctx.newPage();
    await op.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=fg,efg,ppp,dlong,z3l&refresh=2`);
    await op.waitForFunction(() => /61–55/.test(window.__overlay?.status() || ''), null, { timeout: 30000 });
    assert.ok(await op.evaluate(() => window.__overlay.drawn().startsWith('livex|')));
    assert.match(asked, /\/stat\?gid=723615/, 'the FullField game id comes from the pair of clubs');
    assert.ok(!/token=/.test(asked), 'no token in the link means none is sent');
    const opaque = p => p.evaluate(() => { const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return [n, d[3]]; });
    const [n, corner] = await opaque(op); assert.ok(n > 50000, 'something is drawn'); assert.equal(corner, 0, 'the rest is transparent');
    const before = hits; await op.waitForTimeout(2600); assert.ok(hits > before, 'polls by itself');
    await ctx.unroute(isStat); await ctx.route(isStat, route => route.fulfill({ status: 502, body: 'down' }));
    await op.waitForFunction(() => /hiba/.test(window.__overlay.status()), null, { timeout: 15000 });
    assert.ok((await opaque(op))[0] > 50000, 'the last good picture stays');
    // a game that is not in the list: nothing is drawn, a status explains
    const np = await ctx.newPage(); await np.goto(`${URL}/graphics/overlay.html?game=hun_999999&g=livex&refresh=2`);
    await np.waitForFunction(() => /nincs a haladó/.test(window.__overlay?.status() || ''), null, { timeout: 15000 });
    await ctx.unroute(isStat); await ctx.route(isStat, route => route.fulfill({ status: 200, contentType: 'application/json', body: fx }));
    // the builder: every stat is a tick, the ones without data are greyed, a click puts the choice on air
    const lp = await ctx.newPage(); await lp.goto(`${URL}/graphics/live.html`);
    await lp.fill('#game', '723615'); await lp.dispatchEvent('#game', 'change'); // the statbuilt id is turned into the Hunbasket code of the same game
    await lp.waitForFunction(() => document.getElementById('game').value === 'hun_134875', null, { timeout: 15000 });
    await lp.fill('#game', '134875'); await lp.dispatchEvent('#game', 'change'); // the bare Hunbasket number works as well
    await lp.waitForFunction(() => document.getElementById('game').value === 'hun_134875', null, { timeout: 15000 });
    await lp.waitForFunction(() => /723615/.test(document.getElementById('idInfo').textContent) && /hun_134875/.test(document.getElementById('idInfo').textContent), null, { timeout: 15000 });
    await lp.waitForFunction(() => document.querySelectorAll('.onairBtn[data-g="livex"]:not([disabled])').length === 1);
    await lp.click('.onairBtn[data-g="livex"]');
    // rows without data are hidden by themselves (and a category with nothing left disappears); one switch brings them back, greyed
    await lp.waitForFunction(() => document.querySelectorAll('.xStat').length >= 40 && /üres sor elrejtve/.test(document.getElementById('opts').textContent), null, { timeout: 15000 });
    assert.equal(await lp.locator('.xStat[value="z3h"]').count(), 0, 'a shot group nobody attempted is hidden'); assert.equal(await lp.locator('.xStat[value="fg"]').count(), 1, 'a row with data stays');
    assert.equal(await lp.locator('details.xGroup').count(), 9, 'every category has rows with data here (the live fixture also has a projected score)');
    await lp.check('#xShowEmpty'); await lp.waitForSelector('.xStat[value="z3h"]');
    assert.ok(await lp.evaluate(() => document.querySelector('.xStat[value="z3h"]').closest('label').classList.contains('noData')), 'with the switch on, the empty row is back and greyed');
    assert.ok(await lp.locator('.xStat').count() >= 80); await lp.uncheck('#xShowEmpty'); await lp.waitForFunction(() => !document.querySelector('.xStat[value="z3h"]'));    await lp.evaluate(() => { document.querySelectorAll('.xStat:checked').forEach(e => { e.checked = false; }); const e = document.querySelector('.xStat[value="z3l"]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await lp.waitForFunction(() => (window.__builder.state().xStats || []).join() === 'z3l');
    assert.match(await lp.locator('.catLink[data-g="livex"]').inputValue(), /show=livex/);
    await ctx.close();
  });
  await check('OBS overlay: ő / ű lost in the feed are taken from the mkosz.hu names (by player number)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whunu18_142813.partial.txt'), 'utf8');
    const nctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    let asked = '';
    await nctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    await nctx.route('**/mkosz?*', route => { asked = route.request().url(); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ names: { 201536: 'Halasy Enikő', 245564: 'Csősz Orsolya' } }) }); });
    const np = await nctx.newPage();
    await np.goto(`${URL}/graphics/overlay.html?game=whunu18_142813&g=livestat&player=201536&refresh=2`);
    await np.waitForFunction(() => /–/.test(window.__overlay?.status() || ''), null, { timeout: 30000 });
    await np.waitForFunction(() => window.__overlay.names && window.__overlay.names().Halasy, null, { timeout: 20000 });
    assert.match(asked, /\/mkosz\?game=whunu18_142813$/, 'asks the server for the official names of this game');
    assert.equal(await np.evaluate(() => window.__overlay.names().Halasy), 'Halasy Enikő');
    await nctx.close();
  });

  await check('Builder: one fixed link per game; clicking a graphic changes what the fixed overlay shows (no change in OBS)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1100 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed })); // the feed is stubbed, /live-state is the real server
    const lp = await bctx.newPage();
    await lp.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); // the owner's page: the look controls exist (they set the ONE global look of the server)
    await lp.waitForSelector('#defaultLook');
    await lp.fill('#game', 'https://netcasting4.webpont.com/?whun_135563'); await lp.dispatchEvent('#game', 'change');
    await lp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    const link = await lp.inputValue('#link');
    assert.match(link, /\/graphics\/overlay\.html\?game=whun_135563$/, 'the link holds the game only');
    assert.equal(await lp.locator('.onairBtn').count(), 9, 'four graphics + Eredményjelző + Kezdő 5 and Kezdő 5 – pálya + Statisztika (admin only) + off');
    // the fixed link of the game in OBS (a second page)
    const ov = await bctx.newPage(); await ov.goto(link);
    await ov.waitForFunction(() => document.body.dataset.ready === '1');
    const opaque = () => ov.evaluate(() => { const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
    // a game nobody has put on air before: the team comparison comes up by default (owner 2026-11-27), without any click
    await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'liveteam' && window.__overlay.drawn().startsWith('liveteam|'), null, { timeout: 15000 });
    assert.ok(await opaque() > 50000, 'team comparison drawn by default');
    assert.equal(await lp.locator('.onairBtn.primary').getAttribute('data-g'), 'liveteam', 'the builder shows it as the one on air');
    // an explicit "Nincs adásban" is a saved choice: it stays off after a reload of the builder
    await lp.click('.onairBtn[data-g="off"]'); await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'off', null, { timeout: 15000 });
    assert.equal(await opaque(), 0, 'off = transparent');
    await lp.reload(); await lp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    assert.equal(await lp.locator('.onairBtn.primary').getAttribute('data-g'), 'off', 'a saved off is not replaced by the default');
    const pick = async g => { await lp.click(`.onairBtn[data-g="${g}"]`); await ov.waitForFunction(x => window.__overlay.onAir().graphic === x && window.__overlay.drawn().startsWith(x + '|') && /90–48/.test(window.__overlay.status()), g, { timeout: 15000 }); }; // drawn(): the canvas really shows it (the status text alone is still the old graphic's)
    await pick('liveteam'); assert.ok(await opaque() > 50000, 'team comparison drawn');
    assert.equal(await lp.isChecked('.tStat[value="reb"]'), true, 'the default package is shown ticked'); assert.equal(await lp.isChecked('.tStat[value="fg2"]'), false);
    await lp.check('.tStat[value="fg2"]'); // a tick travels too
    await ov.waitForFunction(() => (window.__overlay.onAir().live.teamStats || []).includes('fg2'), null, { timeout: 15000 });
    await pick('liveleaders'); assert.ok(await opaque() > 50000, 'three leaders drawn');
    await pick('livestat'); assert.ok(await opaque() > 5000, 'player insert drawn');
    await lp.click('.onairBtn[data-g="off"]'); await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'off', null, { timeout: 15000 });
    await ov.waitForFunction(() => { const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return false; return true; }, null, { timeout: 10000 });
    // the look options of the builder reach the overlay: a picked colour changes the pixels, the outline look replaces the filled boxes
    const countPx = (test) => ov.evaluate(t => { const c = document.getElementById('c'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, f = new Function('r', 'g', 'b', 'a', 'return ' + t); let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d[i], d[i + 1], d[i + 2], d[i + 3])) n++; return n; }, test);
    await pick('liveleaders');
    const reds0 = await countPx('a > 200 && r > 220 && g < 60 && b < 60');
    const draws0 = await ov.evaluate(() => window.__overlay.draws());
    await lp.evaluate(() => { const e = document.querySelector('.lColor[data-k="name"]'); e.value = '#ff0000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await ov.waitForFunction(d => window.__overlay.onAir().live.leaderColors?.name === '#ff0000' && window.__overlay.draws() > d, draws0, { timeout: 15000 }); // the state arrived AND the canvas was redrawn
    assert.ok(await countPx('a > 200 && r > 220 && g < 60 && b < 60') > reds0 + 300, 'the red name colour is drawn');
    await lp.evaluate(() => { const e = document.querySelector('#lShadowSize'); e.value = '30'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await ov.waitForFunction(() => window.__overlay.onAir().live.leaderShadowSize === 30, null, { timeout: 15000 });
    await lp.evaluate(() => { const e = document.querySelector('#lOutlineOn'); e.checked = false; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await ov.waitForFunction(() => window.__overlay.onAir().live.leaderOutlineOn === false, null, { timeout: 15000 });
    await pick('liveteam');
    const greens = () => countPx('a > 200 && r < 40 && g > 120 && g < 170 && b < 90');
    assert.equal(await lp.inputValue('#teamLook'), 'outline', 'the builder starts with the outline look (the default since 2026-11-27)');
    await lp.selectOption('#teamLook', 'fill'); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|fill', null, { timeout: 15000 });
    const filled = await greens();
    await lp.selectOption('#teamLook', 'outline');
    await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|outline', null, { timeout: 15000 });
    const outlined = await greens();
    // the soft look is an extra option (owner 2026-11-29): the old looks stay selectable; "make default" is remembered in this browser
    assert.deepEqual(await lp.locator('#teamLook option').evaluateAll(o => o.map(x => x.value)), ['outline', 'fill', 'numbers', 'soft', 'clear', 'bars'], 'all six looks are offered');
    await lp.selectOption('#teamLook', 'soft'); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|soft', null, { timeout: 15000 });
    assert.equal(await lp.inputValue('#defaultLook'), 'soft', 'the box at the top shows the same global look');
    await lp.selectOption('#teamLook', 'outline'); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|outline', null, { timeout: 15000 });
    assert.ok(filled > 20000, `filled look: big green boxes (${filled})`); assert.ok(outlined > 500 && outlined < filled * 0.6, `outline look: only green outlines, no filled boxes (${outlined} vs ${filled})`);
    await lp.selectOption('#teamLook', 'numbers'); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|numbers', null, { timeout: 15000 });
    assert.equal(await ov.evaluate(() => window.__overlay.onAir().live.teamLook), undefined, 'the look is never part of a game state');
    await lp.selectOption('#teamLook', 'outline'); await lp.click('.onairBtn[data-g="off"]'); await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'off', null, { timeout: 15000 });
    // a reload of the overlay (OBS cache refresh) keeps the choice: it is on the server
    await lp.click('.onairBtn[data-g="liveleaders"]'); await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'liveleaders', null, { timeout: 15000 });
    await ov.reload(); await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'liveleaders' && /90–48/.test(window.__overlay.status()), null, { timeout: 20000 });
    // a second builder page of the same game starts from what is on air
    const lp2 = await bctx.newPage(); await lp2.goto(`${URL}/graphics/live.html`);
    await lp2.waitForFunction(() => window.__builder && window.__builder.state().graphic === 'liveleaders', null, { timeout: 15000 });
    await bctx.close();
  });

  await check('Builder: the owner\'s ticks are the default of every game without ticks of its own; a commentator\'s ticks stay per game; advanced-stat categories fold away', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'), fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    await bctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx }));
    const cfg = () => bctx.request.get(`${URL}/live-config`).then(r => r.json());
    const until = async (pred, what) => { for (let i = 0; i < 60; i++) { if (pred(await cfg())) return; await new Promise(r => setTimeout(r, 250)); } assert.fail('timeout: ' + what); };
    const openGame = async (p, code) => { await p.fill('#game', code); await p.dispatchEvent('#game', 'change'); await p.waitForFunction(c => { const st = window.__builder.state(); return st.game === c && st.graphic === 'liveteam'; }, code, { timeout: 15000 }); await p.waitForSelector('.tStat'); }; // wait for the game's own load (the page first shows the game it remembered)
    const ticked = (p, cls) => p.evaluate(c => [...document.querySelectorAll('.' + c + ':checked')].map(e => e.value).join(), cls);
    // the owner sets the defaults on the admin page with NO game picked
    const ap = await bctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defaultLook');
    assert.equal(await ap.inputValue('#game'), '', 'no game is picked'); assert.match(await ap.locator('#defaults').innerText(), /Alapértelmezett pipák/);
    await ap.click('#defaults details[data-def="teamStats"] > summary');
    await ap.evaluate(() => { document.querySelectorAll('.dTeam:checked').forEach(e => { e.checked = false; }); for (const v of ['fg2', 'oreb']) { const e = document.querySelector(`.dTeam[value="${v}"]`); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); } });
    await until(c => c.defaults?.teamStats?.join() === 'fg2,oreb', 'team default fg2,oreb');
    await ap.click('#defaults details[data-def="xStats"] > summary');
    await ap.evaluate(() => { document.querySelectorAll('.dX:checked').forEach(e => { e.checked = false; }); const e = document.querySelector('.dX[value="ppp"]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(c => c.defaults?.xStats?.join() === 'ppp' && c.defaults?.teamStats?.join() === 'fg2,oreb', 'x default ppp, team default kept');
    assert.ok(await ap.evaluate(() => document.querySelector('#defaults details[data-def="teamStats"]').open), 'the open panel stays open');
    // ticking inside a game as the admin is only that game's own choice
    await ap.fill('#game', 'hun_134875'); await ap.dispatchEvent('#game', 'change'); await ap.waitForSelector('.onairBtn[data-g="liveteam"]:not([disabled])');
    await ap.click('.onairBtn[data-g="liveteam"]'); await ap.waitForSelector('.tStat');
    await ap.evaluate(() => { const e = document.querySelector('.tStat[value="tov"]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await ap.waitForFunction(() => /Mentve/.test(document.getElementById('pushInfo').textContent), null, { timeout: 15000 });
    await new Promise(r => setTimeout(r, 900)); assert.equal((await cfg()).defaults.teamStats.join(), 'fg2,oreb', 'a tick inside a game does not change the default');
    // a commentator opens ANOTHER game: it starts with the owner's ticks; the overlay of a never-touched game draws them too
    const ccx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } })); // a commentator's own browser: no admin key
    await ccx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed })); await ccx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx }));
    const cp = await ccx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await openGame(cp, 'hun_134880');
    assert.equal(await ticked(cp, 'tStat'), 'fg2,oreb', 'the owner\'s default ticks on a fresh game');
    const ov = await ccx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=hun_134880&show=liveteam`);
    await ov.waitForFunction(() => window.__overlay.drawn().startsWith('liveteam|'), null, { timeout: 30000 });
    assert.equal(await ov.evaluate(() => window.__overlay.keys()), 'fg2,oreb', 'the overlay of a game nobody touched draws the owner\'s rows');
    // the commentator changes it: saved for that game only; a later change of the owner does not touch it
    await cp.evaluate(() => { const e = document.querySelector('.tStat[value="blk"]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await cp.waitForFunction(() => /Mentve/.test(document.getElementById('pushInfo').textContent), null, { timeout: 15000 });
    assert.equal((await cfg()).defaults.teamStats.join(), 'fg2,oreb', 'a commentator never changes the default');
    await ov.waitForFunction(() => window.__overlay.keys() === 'fg2,oreb,blk', null, { timeout: 15000 }); // and that game's overlay follows the commentator
    await ap.evaluate(() => { const e = document.querySelector('.dTeam[value="stl"]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(c => c.defaults?.teamStats?.join() === 'fg2,oreb,stl', 'owner changed the default again');
    const cp2 = await ccx.newPage(); await cp2.goto(`${URL}/graphics/live.html`); await openGame(cp2, 'hun_134880');
    await cp2.waitForFunction(() => document.querySelector('.tStat[value="blk"]')?.checked === true, null, { timeout: 15000 });
    assert.equal(await ticked(cp2, 'tStat'), 'oreb,blk,fg2'.split(',').sort((a, b) => ['fg2', 'oreb', 'blk'].indexOf(a) - ['fg2', 'oreb', 'blk'].indexOf(b)).join(), "the commentator's own ticks of that game stay");
    const cp3 = await ccx.newPage(); await cp3.goto(`${URL}/graphics/live.html`); await openGame(cp3, 'hun_134881');
    assert.equal(await ticked(cp3, 'tStat'), 'fg2,oreb,stl', 'a game nobody touched follows the owner\'s newest ticks');
    // the advanced-stat categories fold away; the state is remembered in this browser; counts follow the ticks
    await cp3.click('.onairBtn[data-g="livex"]'); await cp3.waitForSelector('details.xGroup');
    assert.equal(await ticked(cp3, 'xStat'), 'ppp', 'advanced stats start from the owner\'s ticks too');
    assert.equal(await cp3.locator('details.xGroup[open]').count(), 9, 'all categories open at first');
    await cp3.click('details.xGroup[data-key="zone"] > summary'); assert.equal(await cp3.locator('details.xGroup[open]').count(), 8);
    await cp3.click('#xCloseAll'); assert.equal(await cp3.locator('details.xGroup[open]').count(), 0);
    assert.match(await cp3.locator('.xCount[data-key="eff"]').innerText(), /^1\/3$/, 'the count of ticked rows stays visible when folded');
    await cp3.reload(); await cp3.fill('#game', 'hun_134881'); await cp3.dispatchEvent('#game', 'change'); await cp3.click('.onairBtn[data-g="livex"]'); await cp3.waitForSelector('details.xGroup');
    assert.equal(await cp3.locator('details.xGroup[open]').count(), 0, 'remembered after a reload');
    await cp3.click('#xOpenAll'); assert.equal(await cp3.locator('details.xGroup[open]').count(), 9);
    await ccx.close(); await bctx.close();
  });

  await check('Advanced stats: the owner switches rows and categories off for everybody (picker and graphic), a commentator cannot', async () => {
    const fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8'), feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await ctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx })); await ctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cfg = () => ctx.request.get(`${URL}/live-config`).then(r => r.json());
    assert.equal((await ctx.request.post(`${URL}/live-config`, { data: { hiddenX: ['ppp'] } })).status(), 403, 'a commentator cannot switch rows off');
    const ap = await ctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defaultLook');
    await ap.click('#defaults details[data-def="hiddenX"] > summary');
    await ap.uncheck('.hxRow[value="ppp"]');
    for (let i = 0; i < 40 && !(await cfg()).hiddenX.includes('ppp'); i++) await new Promise(r => setTimeout(r, 250));
    assert.deepEqual((await cfg()).hiddenX, ['ppp']);
    await ap.uncheck('.hxCat[data-g="ctx"]'); for (let i = 0; i < 40 && (await cfg()).hiddenX.length < 15; i++) await new Promise(r => setTimeout(r, 250));
    assert.ok((await cfg()).hiddenX.includes('ccatch') && (await cfg()).hiddenX.includes('ppp'), 'the whole category is switched off');
    assert.ok(await ap.evaluate(() => document.querySelector('#defaults details[data-def="hiddenX"]').open), 'the panel stays open');
    // a commentator's list has neither the row nor the category; the graphic drops the row too
    const cctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await cctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx })); await cctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cp = await cctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.fill('#game', 'hun_134875'); await cp.dispatchEvent('#game', 'change');
    await cp.waitForSelector('.onairBtn[data-g="livex"]:not([disabled])'); await cp.click('.onairBtn[data-g="livex"]'); await cp.waitForSelector('.xStat');
    assert.equal(await cp.locator('.xStat[value="ppp"]').count(), 0, 'the switched-off row is not offered'); assert.equal(await cp.locator('details.xGroup[data-key="ctx"]').count(), 0, 'the switched-off category is not offered');
    assert.equal(await cp.locator('.xStat[value="efg"]').count(), 1);
    await cctx.route('**/live-state*', route => route.continue());
    const ov = await cctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=efg,ppp&refresh=2`);
    await ov.waitForFunction(() => window.__overlay?.draws() > 0, null, { timeout: 30000 });
    assert.equal(await ov.evaluate(() => window.__overlay.xKeys()), 'efg', 'the graphic shows the ticked rows without the switched-off one');
    await ap.check('.hxCat[data-g="ctx"]'); await ap.check('.hxRow[value="ppp"]'); for (let i = 0; i < 40 && (await cfg()).hiddenX.length; i++) await new Promise(r => setTimeout(r, 250));
    assert.deepEqual((await cfg()).hiddenX, [], 'switched back on'); await cctx.close(); await ctx.close();
  });

  await check('Overlay self-heal: a page whose polls stopped for a long time counts as stuck (reload, like OBS Properties); a healthy one does not', async () => {
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 900 } })), op = await ctx.newPage();
    await op.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&refresh=2`); await op.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
    assert.equal(await op.evaluate(() => window.__overlay.stuck(5000)), false, 'five seconds without a poll is normal');
    assert.equal(await op.evaluate(() => window.__overlay.stuck(10 * 60000)), true, 'ten minutes without any poll run ending is a frozen page');
    await ctx.close();
  });

  await check('Live graphics: the corner box (QR) saved from corner.html (admin only) comes in with the advanced stat and is gone when removed', async () => {
    const fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8'), feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await ctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx })); await ctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cfg = () => ctx.request.get(`${URL}/live-config`).then(r => r.json());
    assert.equal((await ctx.request.post(`${URL}/live-config`, { data: { cornerX: { content: { kind: 'qr' } } } })).status(), 403, 'a commentator cannot set it');
    const np = await ctx.newPage(); await np.goto(`${URL}/graphics/corner.html`); await np.waitForSelector('#reset');
    assert.equal(await np.locator('#liveBox').isHidden(), true, 'no admin link: no live box');
    const ap = await ctx.newPage(); await ap.goto(`${URL}/graphics/corner.html?admin=e2e-admin-key`); await ap.waitForSelector('#liveBox:not([hidden])');
    await ap.locator('#liveBox').evaluate(el => { el.open = true; }); await ap.click('#liveSave');
    for (let i = 0; i < 40 && !(await cfg()).cornerX; i++) await new Promise(r => setTimeout(r, 250));
    assert.equal((await cfg()).cornerX.content.kind, 'qr');
    const ov = await ctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=efg&refresh=2`);
    await ov.waitForFunction(() => window.__overlay?.draws() > 0 && window.__overlay.cornerX().phase === 'open', null, { timeout: 30000 });
    const px = () => ov.evaluate(() => { const d = document.getElementById('cx').getContext('2d').getImageData(0, 0, 1920, 1080).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; return n; });
    assert.ok(await px() > 5000, 'the box is on screen beside the stat');
    const lp = await ctx.newPage(); await lp.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await lp.waitForSelector('details[data-def="cornerX"]'); await lp.locator('details[data-def="cornerX"] summary').click();
    assert.equal(await lp.locator('#cornerXOn').isChecked(), true, 'the live page shows the saved box as on'); await lp.uncheck('#cornerXOn');
    for (let i = 0; i < 40 && !(await cfg()).cornerXHidden; i++) await new Promise(r => setTimeout(r, 250)); assert.equal((await cfg()).cornerXHidden, true, 'the live page can hide it');
    await lp.check('#cornerXOn'); for (let i = 0; i < 40 && (await cfg()).cornerXHidden; i++) await new Promise(r => setTimeout(r, 250));
    await ap.check('#liveHide'); await ov.waitForFunction(() => window.__overlay.cornerX().hidden && window.__overlay.cornerX().phase === 'closed', null, { timeout: 30000 });
    assert.equal(await px(), 0, 'hidden: nothing is drawn, the box stays saved'); assert.ok((await cfg()).cornerX);
    await ap.uncheck('#liveHide'); await ov.waitForFunction(() => window.__overlay.cornerX().phase === 'open', null, { timeout: 30000 });
    await ap.click('#liveClear'); for (let i = 0; i < 40 && (await cfg()).cornerX; i++) await new Promise(r => setTimeout(r, 250));
    await ov.waitForFunction(() => window.__overlay.cornerX().phase === 'closed', null, { timeout: 30000 });
    assert.equal(await px(), 0, 'removed: nothing is drawn'); await ctx.close();
  });
  await check('Live graphics: the owner\'s partner logo (admin only) is drawn on the overlay at the chosen place; a commentator cannot set it', async () => {
    const fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8'), feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1500 } }));
    await ctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx })); await ctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cfg = () => ctx.request.get(`${URL}/live-config`).then(r => r.json());
    assert.equal((await ctx.request.post(`${URL}/live-config`, { data: { logo: { graphic: 'livex', on: true } } })).status(), 403, 'a commentator cannot set the logo');
    const cp = await ctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.waitForSelector('#defaultsBox', { state: 'attached' });
    assert.equal(await cp.locator('#logoOn').count(), 0, 'the commentators\' page has no logo controls');
    const ap = await ctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#logoOn'); await ap.selectOption('#logoG', 'livex'); // each graphic has its own logo setting
    await ap.fill('#logoX', '960'); await ap.dispatchEvent('#logoX', 'change'); await ap.fill('#logoY', '1000'); await ap.dispatchEvent('#logoY', 'change'); await ap.fill('#logoW', '300'); await ap.dispatchEvent('#logoW', 'change'); await ap.check('#logoOn');
    for (let i = 0; i < 40 && !((await cfg()).logo.livex.on && (await cfg()).logo.livex.w === 300 && (await cfg()).logo.livex.x === 960); i++) await new Promise(r => setTimeout(r, 250));
    assert.deepEqual(await cfg().then(c => c.logo.livex), { on: true, kind: 'tippmix', x: 960, y: 1000, w: 300 });
    assert.ok(Object.entries(await cfg().then(c => c.logo)).every(([g, l]) => g === 'livex' || !l.on), 'no other graphic got the logo');
    const ov = await ctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=efg&refresh=2`);
    await ov.waitForFunction(() => window.__overlay?.draws() > 0 && window.__overlay.drawn().endsWith('|logo'), null, { timeout: 30000 });
    const alpha = () => ov.evaluate(() => { const d = document.getElementById('c').getContext('2d').getImageData(900, 975, 120, 50).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; return n; });
    assert.ok(await alpha() > 300, 'the logo is drawn where the owner put it');
    await ap.uncheck('#logoOn'); for (let i = 0; i < 40 && (await cfg()).logo.livex.on; i++) await new Promise(r => setTimeout(r, 250));
    await ov.waitForFunction(() => !window.__overlay.drawn().endsWith('|logo'), null, { timeout: 30000 });
    assert.equal(await alpha(), 0, 'switched off: nothing is drawn there'); await ctx.close();
  });

  await check('Advanced stats: a finished game can be replayed at a minute (link &at=), a live link is never replayed', async () => {
    const live = JSON.parse(readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8'));
    const ev = (per, clock, side, kind, pts = 0) => ({ per, clock, side, kind, pts });
    const oldest = [ev('Q1', '9:00', 'h', 'p2m', 2), ev('Q1', '8:00', 'a', 'tpm', 3), ev('Q2', '5:00', 'h', 'ftm', 1), ev('Q3', '5:00', 'a', 'p2m', 2), ev('Q3', '4:00', 'h', 'tpm', 3), ev('Q4', '1:00', 'a', 'p2m', 2)];
    const fin = { ...live, state: { h: 6, a: 7, period: 'Q4', clock: '0:00', live: false, final: true }, feed: [...oldest].reverse() };
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } })); let body = JSON.stringify(fin);
    await ctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body }));
    const p = await ctx.newPage(); await p.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=fg,proj&at=25&refresh=2`);
    await p.waitForFunction(() => /visszajátszás: 25\. perc/.test(window.__overlay?.status() || ''), null, { timeout: 30000 });
    assert.match(await p.evaluate(() => window.__overlay.status()), /NSO 3–5 DEA/, 'the score of minute 25 (Q3 5:00) from the play-by-play, not the final one');
    const q = await ctx.newPage(); await q.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=fg,proj&refresh=2`);
    await q.waitForFunction(() => /NSO 6–7 DEA/.test(window.__overlay?.status() || ''), null, { timeout: 30000 }); assert.ok(!/visszajátszás/.test(await q.evaluate(() => window.__overlay.status())), 'without &at= the game is shown as it is');
    body = JSON.stringify(live); const r = await ctx.newPage(); await r.goto(`${URL}/graphics/overlay.html?game=hun_134875&g=livex&xStats=fg&at=10&refresh=2`);
    await r.waitForFunction(() => /NSO 61–55 DEA/.test(window.__overlay?.status() || ''), null, { timeout: 30000 }); assert.ok(!/visszajátszás/.test(await r.evaluate(() => window.__overlay.status())), 'a live game is never replayed');
    await ctx.close();
  });

  await check('Live graphics: the court background is ONE global setting (colour / black and white) that only the admin link changes and every live graphic follows', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'), fx = readFileSync(path.join(ROOT, 'tests/fixtures/statbuilt/game.json'), 'utf8');
    const ctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    await ctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    await ctx.route(u => u.pathname === '/stat', route => route.fulfill({ status: 200, contentType: 'application/json', body: fx }));
    const cfg = () => ctx.request.get(`${URL}/live-config`).then(r => r.json());
    // every draw with the grey court sets ctx.filter = 'grayscale(1)' once: counted by a spy (the court itself is almost black, so pixel colours alone are a weak signal)
    await ctx.addInitScript(() => { const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter'); window.__gray = 0; Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', { get() { return d.get.call(this); }, set(v) { if (v === 'grayscale(1)') window.__gray++; d.set.call(this, v); } }); });
    const gray = p => p.evaluate(() => window.__gray);
    // colourfulness of the court strip between the frame and the boxes (team comparison only: the others lay out differently)
    const tint = p => p.evaluate(() => { const d = document.getElementById('c').getContext('2d').getImageData(70, 290, 24, 130).data; let t = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { t += Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]); n++; } return n ? t / n : -1; });
    const graphics = [['whun_135563', 'liveteam'], ['whun_135563', 'liveleaders'], ['whun_135563', 'livestat'], ['hun_134875', 'livex']];
    const pages = [];
    for (const [game, g] of graphics) { const p = await ctx.newPage(); await p.goto(`${URL}/graphics/overlay.html?game=${game}&g=${g}&refresh=2`); await p.waitForFunction(() => window.__overlay?.draws() > 0, null, { timeout: 30000 }); pages.push(p); }
    assert.equal((await cfg()).background, 'color', 'the coloured court is the default');
    for (const p of pages) assert.equal(await gray(p), 0, 'the coloured court is drawn as it is');
    const colour = await tint(pages[0]); assert.ok(colour > 1, `the coloured court has colour in it (${colour})`);
    // a commentator cannot change it, the owner can; the builder shows the control to the owner only
    assert.equal((await ctx.request.post(`${URL}/live-config`, { data: { background: 'bw' } })).status(), 403);
    const cp = await ctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.waitForSelector('#game'); assert.equal(await cp.locator('#defaultBg').count(), 0, 'no background control for commentators');
    const ap = await ctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defaultBg');
    await ap.selectOption('#defaultBg', 'bw');
    for (const p of pages) await p.waitForFunction(() => window.__overlay.drawn().endsWith('|bw'), null, { timeout: 20000 });
    assert.equal((await cfg()).background, 'bw');
    for (let i = 0; i < pages.length; i++) assert.ok(await gray(pages[i]) > 0, `${graphics[i][1]}: the court is drawn through the grey filter`);
    const bwTint = await tint(pages[0]); assert.ok(bwTint >= 0 && bwTint < 0.5 && bwTint < colour / 3, `the team comparison's court is grey (${bwTint} against ${colour})`);
    await ap.reload(); await ap.waitForSelector('#defaultBg'); assert.equal(await ap.inputValue('#defaultBg'), 'bw', 'the control shows the stored setting');
    await ap.selectOption('#defaultBg', 'color');
    for (const p of pages) await p.waitForFunction(() => !window.__overlay.drawn().endsWith('|bw'), null, { timeout: 20000 });
    assert.equal((await cfg()).background, 'color'); await ctx.close();
  });

  await check('Builder: the team comparison look is ONE global setting that only the admin link can change', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1100 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const game = 'https://netcasting4.webpont.com/?whun_135571', cfg = (q = '') => bctx.request.get(`${URL}/live-config${q}`).then(r => r.json());
    const post = (q, look) => bctx.request.post(`${URL}/live-config${q}`, { data: { look } });
    // a commentator: no look setting anywhere, and the server refuses a change
    const cp = await bctx.newPage(); await cp.goto(`${URL}/graphics/live.html`);
    await cp.fill('#game', game); await cp.dispatchEvent('#game', 'change'); await cp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    await cp.waitForSelector('.tStat');
    assert.equal(await cp.locator('#defaultLook, #teamLook').count(), 0, 'the commentator page has no look control'); assert.equal(await cp.isVisible('#defaultsBox'), false);
    assert.equal((await post('', 'soft')).status(), 403, 'no admin key: refused'); assert.equal((await post('?admin=nope', 'soft')).status(), 403, 'wrong admin key: refused');
    assert.equal((await cfg()).look, 'outline', 'nothing changed');
    // a wrong key in the link: no controls, a message, and the wrong key is not remembered
    const wp = await bctx.newPage(); await wp.goto(`${URL}/graphics/live.html?admin=wrong-key`);
    await wp.waitForFunction(() => document.getElementById('adminInfo').textContent.includes('hibás'));
    assert.equal(await wp.locator('#defaultLook').count(), 0); assert.equal(await wp.evaluate(() => localStorage.getItem('nbia.live.admin')), '');
    // the owner: controls appear, the key leaves the address bar and is remembered, the change reaches the server and the overlay
    const ap = await bctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`);
    await ap.waitForSelector('#defaultLook'); assert.ok(!ap.url().includes('admin='), 'the key is taken out of the address bar');
    await ap.fill('#game', game); await ap.dispatchEvent('#game', 'change'); await ap.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    await ap.waitForSelector('#teamLook'); assert.equal(await ap.locator('#teamLookDefault').count(), 0);
    const ov = await bctx.newPage(); await ov.goto(await ap.inputValue('#link')); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|outline', null, { timeout: 30000 });
    await ap.selectOption('#defaultLook', 'clear');
    await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|clear', null, { timeout: 15000 });
    assert.equal((await cfg()).look, 'clear', 'stored on the server'); assert.equal(await ap.inputValue('#teamLook'), 'clear', 'both selects show the global look');
    await ap.selectOption('#teamLook', 'soft'); await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|soft', null, { timeout: 15000 });
    assert.equal(await ap.inputValue('#defaultLook'), 'soft');
    // a look saved in an old game state is ignored by the overlay
    await bctx.request.post(`${URL}/live-state?game=whun_135571`, { data: { state: { graphic: 'liveteam', teamLook: 'fill' } } });
    await ov.waitForFunction(() => window.__overlay.onAir().graphic === 'liveteam', null, { timeout: 15000 }); await ov.waitForTimeout(2500);
    assert.equal(await ov.evaluate(() => window.__overlay.drawn()), 'liveteam|soft', 'the global look wins over a saved per-game look');
    // a commentator's page now shows the same look in its preview and still has no control; an unknown look is refused
    assert.equal((await post('?admin=e2e-admin-key', 'bogus')).status(), 400);
    assert.equal((await post('?admin=e2e-admin-key', 'outline')).status(), 200); // back to the default for the other checks
    await ov.waitForFunction(() => window.__overlay.drawn() === 'liveteam|outline', null, { timeout: 15000 });
    await bctx.close();
  });
  await check('Builder: the version stamp is for everybody, the "Frissítés most" button only for the admin link', async () => {
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1100 } }));
    const cp = await bctx.newPage(); await cp.goto(`${URL}/graphics/live.html`);
    await cp.waitForFunction(() => /Szerver verzió/.test(document.getElementById('versionInfo').textContent), null, { timeout: 15000 });
    assert.equal(await cp.isVisible('#updateNow'), false, 'a commentator has no update button');
    assert.doesNotMatch(await cp.textContent('#versionInfo'), /legfrissebb|újabb változat/, 'and no update status');
    const ap = await bctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`);
    await ap.waitForSelector('#updateNow', { state: 'visible', timeout: 15000 });
    await ap.waitForFunction(() => /Szerver verzió.*(nem sikerült|legfrissebb|érhető el)/.test(document.getElementById('versionInfo').textContent), null, { timeout: 15000 });
    ap.once('dialog', d => d.accept());
    await ap.click('#updateNow');
    await ap.waitForFunction(() => /próba: nem történt változás/.test(document.getElementById('updateMsg').textContent), null, { timeout: 15000 });
    // a wrong key: no button, the server refuses
    const wp = await bctx.newPage(); await wp.goto(`${URL}/graphics/live.html?admin=wrong-key`);
    await wp.waitForFunction(() => document.getElementById('adminInfo').textContent.includes('hibás'));
    assert.equal(await wp.isVisible('#updateNow'), false);
    assert.equal((await bctx.request.post(`${URL}/live-update?admin=wrong-key`)).status(), 403);
    await bctx.close();
  });
  await check('Webshop insert: title, QR code and photos can be swapped; the phone can slide up instead of turning in', async () => {
    const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
    const solid = (r, g, b) => { const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2; const raw = Buffer.alloc(8 * (1 + 24)); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = y * 25 + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; }
      return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
    const f = (name, c) => ({ name, mimeType: 'image/png', buffer: solid(...c) });
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    const near = (a, b, tol = 12) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
    const total = await wp.evaluate(() => window.__webshop.total());
    assert.ok(total > 3 && total < 7, `an empty slideshow still loops (${total} s)`);
    // photos: two solid pictures show on the phone's screen, in the order of the list
    await wp.setInputFiles('#photoFiles', [f('red.png', [220, 30, 30]), f('blue.png', [30, 60, 220])]);
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 2);
    const tShow = 0.8 + 1.2 + 0.6; // the first photo is fully shown (no cross-fade yet)
    await wp.waitForFunction(([t, c]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(244, 768, 1, 1).data; return Math.abs(d[0] - c[0]) < 12 && Math.abs(d[2] - c[2]) < 12 && d[3] === 255; }, [tShow, [220, 30, 30]], { timeout: 15000 });
    await wp.locator('.photo-row [data-a=down]').first().click(); // swap the order
    await wp.waitForFunction(([t]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(244, 768, 1, 1).data; return d[2] > 180 && d[0] < 80; }, [tShow], { timeout: 15000 });
    // QR code: before the upload the tile is white with a grey "QR", afterwards the picture fills it
    const qrXY = [244, 165 + 133 + 40];
    assert.ok(near(await px(3, ...qrXY), [255, 255, 255, 255], 6), 'the empty QR tile is white');
    await wp.setInputFiles('#qrFile', f('qr.png', [0, 0, 0]));
    await wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return d[0] < 20 && d[3] === 255; }, [3, ...qrXY], { timeout: 15000 });
    // title: a picture replaces the text plate
    const plateXY = [244, 165 + 57];
    await wp.check('input[name=tMode][value=image]');
    await wp.setInputFiles('#titleImage', f('title.png', [0, 160, 0]));
    await wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return d[1] > 140 && d[0] < 30; }, [3, ...plateXY], { timeout: 15000 });
    // the phone slides up from below instead of turning in: at 1.0 s it is still below the picture edge, 'rotate' already shows its side
    await wp.selectOption('#motion', 'slide');
    assert.equal((await px(1.0, 244, 768))[3], 0, 'sliding phone: not yet in place at 1.0 s');
    assert.equal((await px(tShow, 244, 768))[3], 255, 'sliding phone: in place while the photos run');
    assert.ok(await wp.evaluate(() => window.__webshop.state().phone.ang === 0), 'sliding phone stays front-on');
    await wp.selectOption('#motion', 'spin');
    // everything is remembered after a reload
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const kept = await wp.evaluate(() => { const c = window.__webshop.config(); return [c.photos.length, !!c.qr.image, c.title.mode, c.motion]; });
    assert.deepEqual(kept, [2, true, 'image', 'spin'], 'photos, QR and title survive a reload');
    await wp.click('#reset'); // confirm dialog
    await wctx.close();
  });

  await check('key players (owner 2026-12-16): a side can compare games X–Y in playing order (first six against the last two), with a games-count hint; no rank for it, the other side stays', async () => {
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1100 } }));
    const kp = await kctx.newPage(); await kp.goto(`${URL}/graphics/`);
    await kp.waitForSelector('#templateList button', { timeout: 30000 });
    await kp.click('.league-toggle button[data-league="men"]'); await kp.click('#templateList button[data-id="playercompare-men"]');
    await kp.waitForSelector('#pc_home', { timeout: 30000 });
    const rank = side => kp.evaluate(s => window.__studio.current().values[`${s}.rank.ppg`], side);
    const season = await kp.evaluate(() => window.__studio.current().values['home.ppg'].text);
    await kp.selectOption('.pcSrc[data-side="home"]', 'range');
    await kp.waitForSelector('.pcFrom[data-side="home"]', { state: 'visible', timeout: 15000 });
    await kp.fill('.pcFrom[data-side="home"]', '1'); await kp.dispatchEvent('.pcFrom[data-side="home"]', 'change');
    await kp.fill('.pcTo[data-side="home"]', '6'); await kp.dispatchEvent('.pcTo[data-side="home"]', 'change');
    await kp.selectOption('.pcSrc[data-side="away"]', 'last');
    await kp.waitForSelector('.pcN[data-side="away"]', { state: 'visible', timeout: 15000 });
    await kp.fill('.pcN[data-side="away"]', '2'); await kp.dispatchEvent('.pcN[data-side="away"]', 'change');
    await kp.waitForFunction(() => /1\.–6\. meccs \/ utolsó 2 meccs/.test(window.__studio.current().values.subtitle.text), null, { timeout: 15000 });
    assert.equal((await rank('home')).visible, false, 'range: no rank'); assert.equal((await rank('away')).visible, false, 'last N: no rank');
    assert.match(await kp.locator('.pcFrom[data-side="home"]').evaluate(e => e.parentElement.textContent), /meccse van a naplóban/, 'the games count is shown beside the range');
    await kp.fill('.pcTo[data-side="home"]', '99'); await kp.dispatchEvent('.pcTo[data-side="home"]', 'change'); // too big: limited to the games played
    await kp.waitForFunction(() => /1\.–\d+\. meccs/.test(window.__studio.current().values.subtitle.text) && !/1\.–99/.test(window.__studio.current().values.subtitle.text), null, { timeout: 15000 });
    await kctx.close();
  });
  await check('key players (owner 2026-12-10): a side can compare the last N games instead of the season average; no league rank for it, the other side stays', async () => {
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1100 } }));
    const kp = await kctx.newPage(); await kp.goto(`${URL}/graphics/`);
    await kp.waitForSelector('#templateList button', { timeout: 30000 });
    await kp.click('.league-toggle button[data-league="men"]'); await kp.click('#templateList button[data-id="playercompare-men"]');
    await kp.waitForSelector('#pc_home', { timeout: 30000 });
    const rank = side => kp.evaluate(s => window.__studio.current().values[`${s}.rank.ppg`], side);
    assert.ok((await rank('home')).text, 'season average: rank present');
    await kp.selectOption('.pcSrc[data-side="home"]', 'last');
    await kp.waitForSelector('.pcN[data-side="home"]', { state: 'visible', timeout: 15000 });
    await kp.fill('.pcN[data-side="home"]', '2'); await kp.dispatchEvent('.pcN[data-side="home"]', 'change');
    await kp.waitForFunction(() => /utolsó|nincs adat/.test(window.__studio.current().values.subtitle.text), null, { timeout: 15000 });
    assert.equal((await rank('home')).visible, false, 'last N: no rank');
    assert.ok((await rank('away')).text, 'the other side keeps its rank');
    await kctx.close();
  });

  await check('key players: a team per side (also the same team twice), the rank columns switch off, columns move as one, the subtitle line is free, both photo boxes are reachable', async () => {
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1100 } }));
    const kp = await kctx.newPage(); await kp.goto(`${URL}/graphics/`);
    await kp.waitForSelector('#templateList button', { timeout: 30000 });
    await kp.click('.league-toggle button[data-league="men"]'); await kp.click('#templateList button[data-id="playercompare-men"]');
    await kp.waitForSelector('#pc_home', { timeout: 30000 });
    // nothing of the options is clipped by the sidebar: the away photo box and the away selects lie inside it (they were pushed out of sight)
    const inside = await kp.evaluate(() => { const c = document.querySelector('.controls').getBoundingClientRect(); return ['#pc_away', '#pcTeam_away', '.pcUp[data-side="away"]', '.pcRank[data-side="away"]'].map(q => document.querySelector(q).getBoundingClientRect().right <= c.right + 1); });
    assert.deepEqual(inside, [true, true, true, true], 'the Vendég controls are inside the sidebar');
    // both photo boxes: two ordinary landscape photos must not cover each other
    await kp.setInputFiles('.pcUp[data-side="home"]', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await kp.waitForSelector('.pcUpClear[data-side="home"]:not([disabled])', { timeout: 15000 });
    await kp.setInputFiles('.pcUp[data-side="away"]', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await kp.waitForSelector('.pcUpClear[data-side="away"]:not([disabled])', { timeout: 15000 });
    await kp.waitForFunction(() => { const b = window.__studio.report().boxes; return b['home.logo'] && b['away.logo']; }, null, { timeout: 15000 });
    const pb = await kp.evaluate(() => { const b = window.__studio.report().boxes; return [b['home.logo'], b['away.logo']]; });
    assert.ok(pb[0][2] <= 601 && pb[1][2] <= 601, `uploaded photos are at most about half the panel wide (${pb[0][2]}, ${pb[1][2]})`);
    assert.ok(pb[0][0] + pb[0][2] - pb[1][0] < 120, 'the two photos hardly overlap');
    await kp.click('.pcUpClear[data-side="home"]'); await kp.click('.pcUpClear[data-side="away"]');
    // a team per side, also the same team twice
    const homeTeam = await kp.$eval('#pcTeam_home', e => e.value);
    await kp.selectOption('#pcTeam_away', homeTeam);
    await kp.waitForFunction(() => document.querySelector('#pcTeam_away').value === document.querySelector('#pcTeam_home').value && document.querySelector('#pcTeamsReset'), null, { timeout: 15000 });
    const names = await kp.evaluate(() => [document.querySelector('#pc_home').selectedOptions[0].textContent, document.querySelector('#pc_away').selectedOptions[0].textContent]);
    assert.notEqual(names[0], names[1], `two different players of the same team (${names})`);
    const sub = () => kp.evaluate(() => window.__studio.current().values.subtitle.text);
    assert.ok((await sub()).includes(names[0].split(' (')[0]) && (await sub()).includes(names[1].split(' (')[0]), 'the subtitle names both');
    await kp.click('#pcTeamsReset'); await kp.waitForSelector('#pcTeamsReset', { state: 'detached', timeout: 15000 });
    // the whole league-rank column of one side switches off
    const has = id => kp.evaluate(i => !!window.__studio.report().boxes[i], id);
    assert.ok(await has('home.rank.ppg') && await has('away.rank.ppg'));
    await kp.uncheck('.pcRank[data-side="home"]'); await kp.waitForFunction(() => !window.__studio.report().boxes['home.rank.ppg'], null, { timeout: 15000 });
    assert.ok(!(await has('home.rank.val')) && await has('away.rank.ppg') && await has('home.ppg'), 'only that side\'s ranks disappear');
    await kp.uncheck('.pcRank[data-side="away"]'); await kp.waitForFunction(() => !window.__studio.report().boxes['away.rank.ppg'], null, { timeout: 15000 });
    await kp.check('.pcRank[data-side="home"]'); await kp.check('.pcRank[data-side="away"]');
    await kp.waitForFunction(() => window.__studio.report().boxes['home.rank.ppg'] && window.__studio.report().boxes['away.rank.ppg'], null, { timeout: 15000 });
    // one number moves a whole column
    const x = id => kp.evaluate(i => window.__studio.report().boxes[i][0], id);
    const [a0, b0, c0] = [await x('home.ppg'), await x('home.val'), await x('away.ppg')];
    await kp.fill('.pcCol[data-col="home"][data-a="dx"]', '-40');
    await kp.waitForFunction(v => Math.abs(window.__studio.report().boxes['home.ppg'][0] - (v - 40)) < 1.5, a0, { timeout: 15000 });
    assert.ok(Math.abs(await x('home.val') - (b0 - 40)) < 1.5, 'every row of the column moved');
    assert.ok(Math.abs(await x('away.ppg') - c0) < 1.5, 'the other columns stayed');
    await kp.click('#pcColReset'); await kp.waitForFunction(v => Math.abs(window.__studio.report().boxes['home.ppg'][0] - v) < 1.5, a0, { timeout: 15000 });
    // the subtitle: a typed text replaces the WHOLE line (not only the source name at its end)
    await kp.click('button[data-tab="fields"]').catch(() => {});
    await kp.fill('#fields .field[data-id="subtitle"] input.txt', 'Saját alcím – két kulcsjátékos');
    await kp.waitForFunction(() => window.__studio.current().values.subtitle.text === 'Saját alcím – két kulcsjátékos' && window.__studio.current().values.subtitle.runs.length === 1, null, { timeout: 15000 });
    await kctx.close();
  });

  await check('Webshop insert: a short video among the photos, a size per element, a fixed total length', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    // a photo and a video in one box, in the order chosen
    await wp.setInputFiles('#photoFiles', [path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'), path.join(ROOT, 'tests/fixtures/img/clip.webm')]);
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.photos.length === 2 && c.photos[1].kind === 'video' && window.__webshop.videoReady(c.photos[1].vid); }, null, { timeout: 30000 });
    assert.equal(await wp.locator('.photo-row .vthumb').count(), 1, 'the video row has its own marker');
    const vdur = await wp.evaluate(() => window.__webshop.config().photos[1].vdur);
    assert.ok(vdur > 1.2 && vdur < 1.8, `the video's own length is known (${vdur} s)`);
    assert.ok(Math.abs(await wp.evaluate(() => window.__webshop.timeline().durs[1]) - vdur) < 0.01, 'a video slide runs for its own length');
    // the loop gets a fixed total length: the slides share what is left
    await wp.fill('#total', '20');
    await wp.waitForFunction(() => Math.abs(window.__webshop.total() - 20) < 0.01, null, { timeout: 15000 });
    assert.match(await wp.textContent('#lenInfo'), /pontosan 20\.000 mp/);
    // the video's frame (solid green) shows on the phone's screen in its own slide
    const at = await wp.evaluate(() => { const tl = window.__webshop.timeline(); return tl.showStart + tl.starts[1] + 1; });
    await wp.waitForFunction(([t]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(244, 768, 1, 1).data; return d[1] > 150 && d[0] < 70 && d[2] < 70 && d[3] === 255; }, [at], { timeout: 30000 });
    // when the show is over the phone is still on screen for a moment: its screen must keep the video's last frame (it used to flash grey / blank)
    const endPx = await wp.evaluate(() => { const tl = window.__webshop.timeline(); window.__webshop.draw(tl.showStart + tl.starts[1] + 1, null); // a frame inside the video slide first (fills the frame copy)
      const c = window.__webshop.draw(tl.showEnd + 0.3, null), d = c.getContext('2d').getImageData(244, 768, 1, 1).data; return Array.from(d); }); // ONE draw right after: no time for the browser's seek to finish
    assert.ok(endPx[1] > 150 && endPx[0] < 70 && endPx[3] === 255, `the video is still on the phone's screen after the show (${endPx})`);
    await wp.fill('#total', '4'); // 2 slides do not fit into 4 s together with the phone's coming and going
    await wp.waitForFunction(() => /nem fér el/.test(document.getElementById('lenInfo').textContent), null, { timeout: 15000 });
    await wp.fill('#total', '');
    await wp.waitForFunction(() => window.__webshop.config().total === 0 && /Automatikus hossz/.test(document.getElementById('lenInfo').textContent), null, { timeout: 15000 });
    // sizes: the plate alone gets bigger (wider, and the QR tile below it moves down)
    await wp.evaluate(() => window.__webshop.seek(3));
    assert.equal((await px(3, 430, 222))[3], 0, 'default plate: nothing at x 430');
    assert.equal((await px(3, 244, 310))[3], 255, 'default: the QR tile starts at y 298');
    await wp.fill('#plateWPx', '412'); await wp.fill('#plateHPx', '138');
    await wp.waitForFunction(() => window.__webshop.config().plateW === 412 && window.__webshop.config().plateH === 138, null, { timeout: 15000 });
    assert.equal((await px(3, 430, 222))[3], 255, 'a 412 px wide plate reaches x 430');
    assert.equal((await px(3, 244, 310))[3], 0, 'the QR tile moved down (the column re-stacks)');
    await wp.fill('#plateWPx', '343'); await wp.fill('#phoneWPx', '119'); await wp.fill('#phoneHPx', '238');
    await wp.waitForFunction(() => Math.round(window.__webshop.config().phoneW) === 119 && Math.round(window.__webshop.config().phoneH) === 238, null, { timeout: 15000 });
    // the settings and the video survive a reload (the video file is kept in the browser's IndexedDB)
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.photos.length === 2 && c.photos[1].kind === 'video' && window.__webshop.videoReady(c.photos[1].vid) && Math.round(c.phoneW) === 119; }, null, { timeout: 30000 });
    // deleting the video row removes the slide
    await wp.locator('.photo-row [data-a=del]').nth(1).click();
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 1, null, { timeout: 15000 });
    await wp.click('#reset');
    await wctx.close();
  });

  await check('Webshop insert: the video export with a transparent background is a VP9 WebM file', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.equal(await wp.inputValue('#keyBg'), 'transparent', 'transparent is the default background of the export');
    const [dl] = await Promise.all([wp.waitForEvent('download', { timeout: 90000 }), wp.click('#video')]);
    assert.equal(dl.suggestedFilename(), 'webshop.webm');
    const file = path.join(out, 'webshop-transparent.webm'); await dl.saveAs(file);
    const bytes = readFileSync(file);
    assert.ok(bytes.length > 20000, `a real video (${bytes.length} bytes)`);
    assert.deepEqual([...bytes.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3], 'a WebM (Matroska) file');
    assert.ok(bytes.includes(Buffer.from('V_VP9')), 'VP9, the WebM codec that carries an alpha channel');
    await wctx.close();
  });

  await check('Webshop insert: sections can be closed (and stay closed), the preview stays in view, the QR code is made from a typed link', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 800 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    assert.equal(await wp.isVisible('#line1'), true, 'the title box is open by default');
    assert.equal(await wp.isVisible('#plateWPx'), false, 'the sizes box is closed by default');
    await wp.click('details[data-key=title] > summary');
    assert.equal(await wp.isVisible('#line1'), false, 'a closed section hides its fields');
    await wp.click('details[data-key=sizes] > summary'); assert.equal(await wp.isVisible('#plateWPx'), true);
    await wp.waitForFunction(() => { try { const o = JSON.parse(localStorage.getItem('nbia.webshop.open') || '{}'); return o.sizes === true && o.title === false; } catch (e) { return false; } }, null, { timeout: 15000 }); // the state is saved when the toggle event fires
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    assert.equal(await wp.isVisible('#line1'), false, 'the closed state is remembered');
    assert.equal(await wp.isVisible('#plateWPx'), true, 'and so is the open one');
    await wp.click('#closeAll'); assert.equal(await wp.locator('details.box[open]').count(), 0); await wp.click('#openAll'); assert.equal(await wp.locator('details.box:not([open])').count(), 0);
    // the preview stays in view while the settings column is scrolled
    await wp.evaluate(() => window.scrollTo(0, 700));
    const top = await wp.evaluate(() => document.getElementById('stage').getBoundingClientRect().top);
    assert.ok(top >= 0 && top < 40, `the preview sticks near the top while scrolling (${top})`);
    await wp.evaluate(() => window.scrollTo(0, 0));
    // QR from a link
    await wp.fill('#qrUrl', 'https://example.com/webshop?x=1'); await wp.press('#qrUrl', 'Enter');
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return !!c.qr.image && c.qr.url === 'https://example.com/webshop?x=1'; }, null, { timeout: 15000 });
    const dark = await wp.evaluate(() => { const g = window.__webshop.draw(3, null).getContext('2d'); let n = 0, w = 0; for (let y = 304; y < 460; y += 3) for (let x = 170; x < 320; x += 3) { const d = g.getImageData(x, y, 1, 1).data; if (d[3] === 255 && d[0] < 60) n++; else if (d[0] > 200) w++; } return [n, w]; });
    assert.ok(dark[0] > 60 && dark[1] > 60, `the QR tile shows black modules on white (${dark})`);
    await wp.fill('#qrUrl', ''); await wp.click('#qrMake');
    assert.match(await wp.textContent('#warn'), /Írd be a linket/, 'an empty link is said, nothing is made');
    await wp.click('#clearQr'); await wp.waitForFunction(() => !window.__webshop.config().qr.image && !window.__webshop.config().qr.url, null, { timeout: 15000 });
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: in real time a video waits on its first frame while the phone turns in, plays when it has arrived and holds its last frame while the phone leaves', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    await wp.setInputFiles('#photoFiles', [path.join(ROOT, 'tests/fixtures/img/clip.webm')]);
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.photos.length === 1 && window.__webshop.videoReady(c.photos[0].vid); }, null, { timeout: 30000 });
    const vid = await wp.evaluate(() => window.__webshop.config().photos[0].vid), vdur = await wp.evaluate(() => window.__webshop.config().photos[0].vdur);
    const tl = await wp.evaluate(() => window.__webshop.timeline());
    assert.ok(Math.abs(tl.durs[0] - vdur) < 0.01, 'the slide lasts as long as the video (no cap)');
    // run one real-time loop from the start and record the video element's state every frame
    await wp.evaluate(([vid]) => { window.__rec = []; window.__webshop.play(0); const first = { t: 0 }; const iv = setInterval(() => { const s = window.__webshop.state(); window.__rec.push({ t: s.t, ang: s.phone.ang, ...window.__webshop.videoProbe(vid) }); if (window.__rec.length > 20 && s.t < window.__rec[window.__rec.length - 2].t) { clearInterval(iv); window.__recDone = true; } }, 10); }, [vid]);
    await wp.waitForFunction(() => window.__recDone, null, { timeout: 40000 });
    const rec = await wp.evaluate(() => window.__rec);
    const inPh = (a, b) => rec.filter(r => r.t >= a && r.t < b);
    const turning = inPh(tl.phoneStart + 0.1, tl.showStart - 0.05); assert.ok(turning.length > 10, 'samples while the phone turns in');
    assert.ok(turning.every(r => r.paused && r.ct < 0.05), `first frame while turning in (${JSON.stringify(turning.slice(0, 2))})`);
    const playing = inPh(tl.showStart + 0.3, tl.showEnd - 0.25); assert.ok(playing.length > 5);
    assert.ok(playing.every(r => !r.paused || r.ended) && Math.abs(playing[playing.length - 1].ct - (playing[playing.length - 1].t - tl.showStart)) < 0.4, `it plays in step (${JSON.stringify(playing[playing.length - 1])})`);
    const leaving = inPh(tl.showEnd + 0.05, tl.outEnd).filter(r => Math.cos(r.ang) > 0.1); assert.ok(leaving.length > 5, 'samples while the screen is still visible as the phone turns out'); // once it is turned edge-on the screen is not drawn and the video may rewind
    assert.ok(leaving.every(r => r.ct > vdur - 0.12), `last frame held while leaving (vdur ${vdur}, ${JSON.stringify(leaving.filter(r => !(r.ct > vdur - 0.12)).slice(0, 3))})`);
    await wp.click('#reset'); await wctx.close();
  });

  await check('Corner insert: QR from a link, hex colours and gradient, any corner and entry side, sizes (also proportional), settings survive a reload', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__corner.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    assert.equal((await px(0, 60, 690))[3], 0, 'nothing on screen at the start of the loop');
    // default: bottom-left, solid #1c2bb8; headline bar at x 40, y 670 (the box is 300 × 370 above the bottom margin of 40)
    const bar = await px(3, 60, 673); assert.deepEqual(bar.slice(0, 3), [0x1c, 0x2b, 0xb8]); assert.equal(bar[3], 255);
    assert.equal((await px(3, 60, 600))[3], 0, 'above the box is empty');
    // a QR code from a typed link
    await wp.fill('#qrUrl', 'https://example.com/a'); await wp.press('#qrUrl', 'Enter');
    await wp.waitForFunction(() => !!window.__corner.config().content.qrImage, null, { timeout: 15000 });
    const darkNow = () => { const g = window.__corner.draw(3, null).getContext('2d'); let n = 0, w = 0; for (let y = 760; y < 1030; y += 4) for (let x = 60; x < 330; x += 4) { const d = g.getImageData(x, y, 1, 1).data; if (d[0] < 60 && d[2] < 60) n++; else if (d[0] > 200 && d[2] > 200) w++; } return [n, w]; };
    await wp.waitForFunction(`(${darkNow.toString()})()[0] > 50`, null, { timeout: 15000 }); // the QR image is decoded asynchronously
    const dark = await wp.evaluate(darkNow);
    assert.ok(dark[0] > 50 && dark[1] > 50, `the panel shows the QR code (${dark})`);
    // hex colours: a good code is used, a bad one is marked and the previous colour stays; short form works
    await wp.fill('#f1T', '#ff0000');
    await wp.waitForFunction(() => window.__corner.config().fill.c1 === '#ff0000', null, { timeout: 15000 });
    await wp.fill('#f1T', '#12');
    assert.equal(await wp.evaluate(() => document.getElementById('f1T').classList.contains('bad')), true); assert.equal(await wp.evaluate(() => window.__corner.config().fill.c1), '#ff0000', 'the previous colour stays');
    await wp.fill('#f1T', '#00f'); await wp.waitForFunction(() => window.__corner.config().fill.c1 === '#0000ff', null, { timeout: 15000 });
    // gradient: red on the left edge, blue on the right edge of the headline bar
    await wp.check('input[name=fillMode][value=gradient]'); await wp.fill('#f1T', '#ff0000'); await wp.fill('#f2T', '#0000ff'); await wp.fill('#fAngle', '90');
    await wp.waitForFunction(() => window.__corner.config().fill.mode === 'gradient' && window.__corner.config().fill.c2 === '#0000ff' && window.__corner.config().fill.c1 === '#ff0000', null, { timeout: 15000 });
    const left = await px(3, 44, 673), right = await px(3, 335, 673);
    assert.ok(left[0] > 200 && left[2] < 60, `left edge red (${left})`); assert.ok(right[2] > 200 && right[0] < 60, `right edge blue (${right})`);
    // top-right corner, coming in from the top
    await wp.selectOption('#corner', 'tr');
    assert.deepEqual(await wp.evaluate(() => [...document.querySelectorAll('#from option')].map(o => o.value)), ['right', 'top'], 'the two edges next to the top-right corner');
    await wp.selectOption('#from', 'top');
    await wp.waitForFunction(() => window.__corner.config().corner === 'tr' && window.__corner.config().from === 'top', null, { timeout: 15000 });
    assert.equal((await px(3, 1860, 45))[3], 255, 'the box sits in the top-right corner'); assert.equal((await px(3, 60, 690))[3], 0, 'and no longer in the bottom-left');
    await wp.selectOption('#corner', 'bl'); assert.equal(await wp.inputValue('#from'), 'left', 'a side that does not fit the new corner falls back to a valid one');
    // size: separate by default, the tick makes everything follow, the % scales the whole box about its corner
    await wp.fill('#wPx', '500'); await wp.waitForFunction(() => window.__corner.config().w === 500, null, { timeout: 15000 });
    assert.equal(await wp.evaluate(() => window.__corner.config().bh + window.__corner.config().hh), 370, 'the width does not touch the height');
    await wp.fill('#wPx', '300'); await wp.check('#lock'); await wp.fill('#wPx', '600');
    await wp.waitForFunction(() => { const c = window.__corner.config(); return c.w === 600 && Math.abs(c.hh - 140) < 0.2 && Math.abs(c.bh - 600) < 0.2; }, null, { timeout: 15000 });
    await wp.uncheck('#lock'); await wp.fill('#wPx', '300'); await wp.fill('#hhPx', '70');
    await wp.waitForFunction(() => { const c = window.__corner.config(); return c.w === 300 && c.hh === 70; }, null, { timeout: 15000 });
    await wp.fill('#scale', '50');
    await wp.waitForFunction(() => Math.abs(window.__corner.layout().w - 150) < 0.01, null, { timeout: 15000 });
    assert.equal((await px(3, 60, 1030))[3] > 0 || (await px(3, 60, 1035))[3] > 0, true, 'the bottom-left corner stays on its margin when scaled'); await wp.fill('#scale', '100');
    // free placement: the middle point of the box in px, any of the four edges to come in from
    assert.equal(await wp.isVisible('#cx'), false, 'the X / Y fields are hidden while the box is in a corner');
    const before = await wp.evaluate(() => { const L = window.__corner.layout(); return [Math.round(L.x + L.w / 2), Math.round(L.y + L.h / 2)]; });
    await wp.check('#free');
    assert.equal(await wp.isVisible('#cx'), true); assert.equal(await wp.isVisible('#mx'), false, 'a free box has no margins'); assert.equal(await wp.isVisible('#corner'), false, 'and no corner');
    assert.deepEqual(await wp.evaluate(() => [...document.querySelectorAll('#from option')].map(o => o.value)), ['left', 'right', 'top', 'bottom'], 'any of the four edges');
    assert.deepEqual(await wp.evaluate(() => [window.__corner.config().cx, window.__corner.config().cy]), before, 'it starts where the box was (the middle of the box in its corner)');
    await wp.fill('#cx', '960'); await wp.fill('#cy', '540'); await wp.selectOption('#from', 'right');
    await wp.waitForFunction(() => window.__corner.config().cx === 960 && window.__corner.config().cy === 540 && window.__corner.config().from === 'right', null, { timeout: 15000 });
    const Lf = await wp.evaluate(() => window.__corner.layout()); assert.deepEqual([Lf.x + Lf.w / 2, Lf.y + Lf.h / 2], [960, 540], 'the middle point of the box is (960, 540)');
    assert.equal((await px(3, Lf.x + 4, Lf.y + 3))[3], 255, 'the headline bar sits in the middle of the picture'); assert.equal((await px(3, 60, 690))[3], 0, 'and not in the corner');
    await wp.fill('#cx', '500'); await wp.fill('#cy', '300');
    await wp.waitForFunction(() => window.__corner.config().cx === 500 && window.__corner.config().cy === 300, null, { timeout: 15000 });
    const L2 = await wp.evaluate(() => window.__corner.layout()); assert.deepEqual([L2.x + L2.w / 2, L2.y + L2.h / 2], [500, 300]);
    await wp.uncheck('#free'); assert.equal(await wp.isVisible('#corner'), true, 'back to the corner placement');
    assert.equal(await wp.inputValue('#from'), 'left', 'a side that fits the corner');
    assert.equal((await px(3, 60, 690))[3], 255, 'the box is back in the bottom-left corner');
    await wp.check('#free'); await wp.fill('#cx', '700'); await wp.fill('#cy', '400');
    await wp.waitForFunction(() => window.__corner.config().cx === 700, null, { timeout: 15000 });
    // the settings survive a reload
    await wp.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('nbia.corner.v1')).fill.mode === 'gradient'; } catch (e) { return false; } }, null, { timeout: 15000 });
    await wp.reload(); await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    const kept = await wp.evaluate(() => { const c = window.__corner.config(); return [c.fill.mode, c.fill.c2, !!c.content.qrImage, c.corner]; });
    assert.deepEqual(kept, ['gradient', '#0000ff', true, 'bl']);
    assert.deepEqual(await wp.evaluate(() => { const c = window.__corner.config(); return [c.free, c.cx, c.cy]; }), [true, 700, 400], 'the free position survives a reload');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Corner insert: an optional extra QR code between headline and picture / video, and the order flips (picture, QR, text) when it comes in from the top', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    assert.equal(await wp.isVisible('#xqr'), false, 'a QR-code panel has no extra QR code to add');
    await wp.check('input[name=kind][value=image]'); assert.equal(await wp.isVisible('#xqr'), true);
    await wp.setInputFiles('#imgFile', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await wp.waitForFunction(() => !!window.__corner.config().content.image, null, { timeout: 15000 });
    const L0 = await wp.evaluate(() => window.__corner.layout()); assert.equal(L0.qrPanel, null, 'off by default');
    assert.equal(await wp.isVisible('#xqrUrl'), false, 'the fields appear when it is ticked');
    await wp.check('#xqr'); assert.equal(await wp.isVisible('#xqrUrl'), true);
    const L1 = await wp.evaluate(() => window.__corner.layout());
    assert.equal(L1.h, L0.h + 170, 'the box grows by the extra QR panel'); assert.ok(L1.head.y < L1.qrPanel.y && L1.qrPanel.y < L1.panel.y, 'headline, QR code, picture from top to bottom');
    assert.equal(await wp.inputValue('#hPx'), String(Math.round(L1.h)), 'the height field is headline + panel + QR panel');
    await wp.fill('#xqrUrl', 'https://example.com/extra'); await wp.press('#xqrUrl', 'Enter');
    await wp.waitForFunction(() => !!window.__corner.config().content.xqrImage && window.__corner.config().content.xurl === 'https://example.com/extra', null, { timeout: 15000 });
    const darkIn = r => { const g = window.__corner.draw(3, null).getContext('2d'); let n = 0; for (let y = Math.round(r.y); y < r.y + r.h; y += 3) for (let x = Math.round(r.x); x < r.x + r.w; x += 3) { const d = g.getImageData(x, y, 1, 1).data; if (d[0] < 60 && d[1] < 60 && d[2] < 60 && d[3] === 255) n++; } return n; };
    await wp.waitForFunction(`(${darkIn.toString()})(${JSON.stringify(L1.qrPanel)}) > 30`, null, { timeout: 15000 }); // decoded asynchronously
    // the extra QR panel has its OWN background (owner 2026-12-31): it follows the picture panel until set, then keeps its own colour
    assert.equal(await wp.inputValue('#xqrBgT'), await wp.inputValue('#pBgT'), 'follows the panel background until changed');
    await wp.fill('#xqrBgT', '#ffcc00'); await wp.press('#xqrBgT', 'Enter');
    await wp.waitForFunction(() => window.__corner.config().xqrBg === '#ffcc00', null, { timeout: 15000 });
    assert.notEqual(await wp.inputValue('#pBgT'), '#ffcc00', 'the picture panel keeps its own colour');
    // the QR panel can be made taller / shorter
    await wp.fill('#qh', '250'); await wp.waitForFunction(() => window.__corner.layout().qh === 250, null, { timeout: 15000 });
    // from the top the order flips: picture / video, extra QR, text from top to bottom
    await wp.selectOption('#corner', 'tr'); await wp.selectOption('#from', 'top');
    await wp.waitForFunction(() => window.__corner.config().corner === 'tr' && window.__corner.config().from === 'top', null, { timeout: 15000 });
    const F = await wp.evaluate(() => window.__corner.layout());
    assert.equal(F.flip, true); assert.ok(F.panel.y < F.qrPanel.y && F.qrPanel.y < F.head.y, 'picture, QR code, text from top to bottom'); assert.equal(F.head.y + F.head.h, F.y + F.h, 'the text is at the bottom of the box');
    // the text is dark-on-colour at the bottom: the box colour pixel at the bottom edge, the white panel at the top
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__corner.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    assert.deepEqual((await px(3, F.x + 3, F.y + F.h - 3)).slice(0, 3), [0x1c, 0x2b, 0xb8], 'the coloured headline bar is at the bottom');
    assert.deepEqual((await px(3, F.x + F.w / 2, F.y + F.pad / 2)).slice(0, 3), [0x1c, 0x2b, 0xb8], 'a thin frame of the box colour runs along the top');
    // the order can be forced either way
    await wp.selectOption('#order', 'first'); assert.equal(await wp.evaluate(() => window.__corner.layout().flip), false, 'text first even from the top');
    await wp.selectOption('#order', 'last'); await wp.selectOption('#corner', 'bl'); await wp.selectOption('#from', 'left');
    assert.equal(await wp.evaluate(() => window.__corner.layout().flip), true, 'text last even from the side');
    await wp.selectOption('#order', 'auto'); assert.equal(await wp.evaluate(() => window.__corner.layout().flip), false, 'automatic: from the side the text is on top');
    // while the panel unrolls it grows out of the headline (upward when the text is last)
    await wp.selectOption('#corner', 'tl'); await wp.selectOption('#from', 'top');
    const Fl = await wp.evaluate(() => window.__corner.layout()), tl = await wp.evaluate(() => window.__corner.timeline());
    const midT = tl.wipeEnd + 0.225; // half way through the unroll
    const above = await px(midT, Fl.x + Fl.w / 2, Fl.y + 8), near = await px(midT, Fl.x + Fl.w / 2, Fl.y + Fl.h - Fl.hh - 8);
    assert.equal(above[3], 0, 'the far end of the body is not unrolled yet'); assert.equal(near[3], 255, 'the part next to the headline is');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Corner insert: the output picture can be any ratio – corners follow it, PNG frame has the size', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    await wp.click('#openAll');
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__corner.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    assert.equal(await wp.evaluate(() => [window.__corner.draw(3, null).width, window.__corner.draw(3, null).height].join('x')), '1920x1080');
    await wp.selectOption('#outPreset', '4:5');
    await wp.waitForFunction(() => document.getElementById('c').width === 1080 && document.getElementById('c').height === 1350, null, { timeout: 15000 });
    const L = await wp.evaluate(() => window.__corner.layout());
    assert.equal(L.y + L.h, 1350 - 40, 'the bottom-left box sits on the bottom margin of the 4:5 picture');
    assert.equal((await px(3, 60, 1350 - 60))[3], 255, 'and is drawn there'); assert.equal((await px(3, 60, 600))[3], 0);
    await wp.selectOption('#outPreset', '9:16'); await wp.selectOption('#corner', 'tr');
    await wp.waitForFunction(() => document.getElementById('c').height === 1920 && window.__corner.config().corner === 'tr', null, { timeout: 15000 });
    const R = await wp.evaluate(() => window.__corner.layout()); assert.equal(R.x + R.w, 1080 - 40, 'top-right of a 9:16 picture'); assert.equal((await px(3, 1030, 60))[3], 255, 'drawn in the top-right corner'); assert.equal((await px(3, 1070, 60))[3], 0, 'the margin to the right is empty');
    await wp.check('#free'); const F = await wp.evaluate(() => window.__corner.layout());
    await wp.fill('#cx', '540'); await wp.fill('#cy', '1700');
    await wp.waitForFunction(() => window.__corner.config().cy === 1700, null, { timeout: 15000 });
    const F2 = await wp.evaluate(() => window.__corner.layout()); assert.deepEqual([F2.x + F2.w / 2, F2.y + F2.h / 2], [540, 1700], 'a free point far down the tall picture');
    assert.equal((await px(3, 540, 1700))[3], 255);
    const [png] = await Promise.all([wp.waitForEvent('download', { timeout: 30000 }), wp.click('#png')]);
    const pf = path.join(out, 'corner-916.png'); await png.saveAs(pf); const b = readFileSync(pf); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1920], 'the PNG is 1080 × 1920');
    await wp.click('#reset'); await wp.waitForFunction(() => document.getElementById('c').width === 1920, null, { timeout: 15000 });
    await wctx.close();
  });

  await check('Corner insert: the picture / video can be zoomed and moved inside its panel (like the Webshop phone screen)', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    assert.equal(await wp.isVisible('#zoom'), false, 'a QR-code panel has no zoom / shift');
    await wp.check('input[name=kind][value=image]'); assert.equal(await wp.isVisible('#zoom'), true);
    await wp.setInputFiles('#imgFile', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await wp.waitForFunction(() => !!window.__corner.config().content.image, null, { timeout: 15000 });
    const P = await wp.evaluate(() => window.__corner.layout().panel), cx = Math.round(P.x + P.w / 2), cy = Math.round(P.y + P.h / 2);
    const at = (x, y) => wp.evaluate(([x, y]) => Array.from(window.__corner.draw(3, null).getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);
    const blue = c => c[2] > 150 && c[0] < 140 && c[3] === 255, white = c => c[0] > 240 && c[1] > 240 && c[2] > 240 && c[3] === 255;
    await wp.waitForFunction(([x, y]) => { const d = window.__corner.draw(3, null).getContext('2d').getImageData(x, y, 1, 1).data; return d[2] > 150 && d[0] < 140; }, [cx + 40, cy + 60], { timeout: 15000 }); // decoded asynchronously: the picture is in the panel
    assert.ok(blue(await at(cx + 40, cy + 60)), 'the picture fills the middle of the panel'); assert.ok(white(await at(P.x + 3, cy)), 'a whole portrait picture leaves white strips at the sides');
    // shift: 100 % of the panel width to the right moves the whole picture out of the panel
    await wp.fill('#ox', '100'); await wp.waitForFunction(() => window.__corner.config().content.ox === 100, null, { timeout: 15000 });
    assert.ok(white(await at(cx - 40, cy + 60)), 'shifted right: its old place is empty');
    await wp.fill('#ox', '0'); await wp.waitForFunction(() => window.__corner.config().content.ox === 0, null, { timeout: 15000 });
    // zoom out: a small picture in the middle, the area around it is the panel colour
    await wp.fill('#zoom', '30'); await wp.waitForFunction(() => window.__corner.config().content.zoom === 30, null, { timeout: 15000 });
    assert.ok(blue(await at(cx, cy)), 'a small picture in the middle'); assert.ok(white(await at(cx, P.y + 6)), 'and the panel colour around it');
    // zoom in: it fills the whole panel (no strips at the sides any more), also after cover
    await wp.fill('#zoom', '100'); await wp.selectOption('#fit', 'cover'); await wp.fill('#zoom', '250');
    await wp.waitForFunction(() => window.__corner.config().content.zoom === 250 && window.__corner.config().content.fit === 'cover', null, { timeout: 15000 });
    assert.ok(blue(await at(P.x + 4, cy)) || !white(await at(P.x + 4, cy)), 'zoomed in: no white strip at the side');
    // vertical shift, reload, reset
    await wp.fill('#oy', '-40'); await wp.waitForFunction(() => window.__corner.config().content.oy === -40, null, { timeout: 15000 });
    await wp.reload(); await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.deepEqual(await wp.evaluate(() => { const c = window.__corner.config().content; return [c.zoom, c.ox, c.oy, c.fit]; }), [250, 0, -40, 'cover'], 'the placement is kept after a reload');
    assert.equal(await wp.inputValue('#zoom'), '250'); assert.equal(await wp.inputValue('#oy'), '-40');
    await wp.click('#placeReset');
    assert.deepEqual(await wp.evaluate(() => { const c = window.__corner.config().content; return [c.zoom, c.ox, c.oy]; }), [100, 0, 0], '↺ puts it back'); assert.equal(await wp.inputValue('#zoom'), '');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Corner insert: in real time a video waits on its first frame while the box opens, plays when it is open and holds its last frame while it rolls up', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    await wp.check('input[name=kind][value=video]'); await wp.setInputFiles('#vidFile', path.join(ROOT, 'tests/fixtures/img/clip.webm'));
    await wp.waitForFunction(() => window.__corner.config().content.kind === 'video' && !!window.__corner.config().content.vid && window.__corner.videoReady(), null, { timeout: 30000 });
    const vdur = await wp.evaluate(() => window.__corner.config().content.vdur), tl = await wp.evaluate(() => window.__corner.timeline());
    assert.ok(vdur > 1.2 && vdur < 1.8 && Math.abs(tl.hold - vdur) < 0.01, 'the box stays open as long as the video');
    // the video's solid green frame is on the panel when the box is open
    await wp.waitForFunction(([t]) => { const d = window.__corner.draw(t, null).getContext('2d').getImageData(190, 850, 1, 1).data; return d[1] > 150 && d[0] < 70 && d[2] < 70 && d[3] === 255; }, [tl.showStart + 0.5], { timeout: 30000 });
    await wp.evaluate(() => { window.__rec = []; window.__recDone = false; window.__corner.play(0); const iv = setInterval(() => { const s = window.__corner.state(); window.__rec.push({ t: s.t, unroll: s.unroll, ...window.__corner.videoProbe() }); if (window.__rec.length > 20 && s.t < window.__rec[window.__rec.length - 2].t) { clearInterval(iv); window.__recDone = true; } }, 10); });
    await wp.waitForFunction(() => window.__recDone, null, { timeout: 40000 });
    const rec = await wp.evaluate(() => window.__rec), inPh = (a, b) => rec.filter(r => r.t >= a && r.t < b);
    const opening = inPh(0.1, tl.showStart - 0.05); assert.ok(opening.length > 10);
    assert.ok(opening.every(r => r.paused && r.ct < 0.05), `first frame while the box opens (${JSON.stringify(opening[0])})`);
    const playing = inPh(tl.showStart + 0.3, tl.showEnd - 0.25); assert.ok(playing.length > 5);
    assert.ok(playing.every(r => !r.paused || r.ended) && Math.abs(playing[playing.length - 1].ct - (playing[playing.length - 1].t - tl.showStart)) < 0.4, 'it plays in step');
    const rolling = inPh(tl.showEnd + 0.05, tl.rollEnd).filter(r => r.unroll > 0.05); assert.ok(rolling.length > 3, 'samples while the panel rolls up');
    assert.ok(rolling.every(r => r.ct > vdur - 0.12), `last frame held while it rolls up (vdur ${vdur}, ${JSON.stringify(rolling.filter(r => !(r.ct > vdur - 0.12)).slice(0, 2))})`);
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: typed hex colours, hide an object, appear / disappear seconds for the plate and the QR tile', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const px = (t, x, y) => wp.evaluate(([t, x, y]) => Array.from(window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [t, x, y]);
    // typed hex colours next to every colour picker
    await wp.fill('#plateBgT', '#ff0000');
    await wp.waitForFunction(() => window.__webshop.config().plateBg === '#ff0000', null, { timeout: 15000 });
    const red = await px(3, 80, 172); assert.ok(red[0] > 240 && red[1] < 15 && red[2] < 15, `the plate is red (${red})`);
    await wp.fill('#plateBgT', '#12'); assert.equal(await wp.evaluate(() => document.getElementById('plateBgT').classList.contains('bad')), true, 'a wrong code is marked'); assert.equal(await wp.evaluate(() => window.__webshop.config().plateBg), '#ff0000', 'the previous colour stays');
    await wp.fill('#plateBgT', '#00f'); await wp.waitForFunction(() => window.__webshop.config().plateBg === '#0000ff', null, { timeout: 15000 });
    await wp.fill('#qrBgT', '#123456'); await wp.fill('#screenBgT', '#abcdef'); await wp.fill('#c1T', '#00ff00'); await wp.fill('#c2T', '#ff00ff');
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.qrBg === '#123456' && c.screenBg === '#abcdef' && c.title.c1 === '#00ff00' && c.title.c2 === '#ff00ff'; }, null, { timeout: 15000 });
    assert.equal(await wp.inputValue('#qrBg'), '#123456', 'the picker follows the typed code');
    await wp.fill('#plateBgT', '#ffffff'); await wp.fill('#qrBgT', '#ffffff');
    await wp.waitForFunction(() => window.__webshop.config().plateBg === '#ffffff' && window.__webshop.config().qrBg === '#ffffff', null, { timeout: 15000 });
    // hide an object: it is gone, the others do not move
    assert.equal((await px(3, 244, 222))[3], 255); assert.equal((await px(3, 244, 310))[3], 255);
    await wp.uncheck('#plateShow'); await wp.waitForFunction(() => window.__webshop.config().plateShow === false, null, { timeout: 15000 });
    assert.equal((await px(3, 244, 222))[3], 0, 'the hidden plate is not drawn'); assert.equal((await px(3, 244, 310))[3], 255, 'the QR tile stays where it was');
    await wp.check('#plateShow'); await wp.uncheck('#qrShow');
    assert.equal((await px(3, 244, 310))[3], 0, 'the QR tile can be hidden too'); assert.equal((await px(3, 244, 222))[3], 255);
    await wp.uncheck('#phoneShow'); const phoneOn = async () => (await px(3, 244, 768))[3]; await wp.waitForFunction(() => window.__webshop.config().phoneShow === false, null, { timeout: 15000 });
    assert.equal(await phoneOn(), 0, 'the phone can be hidden'); await wp.check('#phoneShow'); await wp.check('#qrShow');
    await wp.waitForFunction(() => window.__webshop.config().phoneShow !== false && window.__webshop.config().qrShow !== false, null, { timeout: 15000 });
    assert.equal(await phoneOn(), 255, 'and shown again');
    // appear / disappear seconds for the QR tile
    await wp.fill('#qrOn', '2'); await wp.fill('#qrOff', '4');
    await wp.waitForFunction(() => window.__webshop.config().qrOn === 2 && window.__webshop.config().qrOff === 4, null, { timeout: 15000 });
    assert.equal((await px(1, 244, 310))[3], 0, 'the QR tile is not there before its second'); assert.equal((await px(1, 244, 222))[3], 255, 'the plate is');
    assert.equal((await px(3, 244, 310))[3], 255, 'it is there in between'); assert.equal((await px(4.6, 244, 310))[3], 0, 'and gone after its off second');
    assert.equal((await px(4.6, 244, 222))[3], 255, 'the plate does not follow the QR tile\'s timer');
    await wp.fill('#plateOff', '2.5'); await wp.waitForFunction(() => window.__webshop.config().plateOff === 2.5, null, { timeout: 15000 });
    assert.equal((await px(3.5, 244, 222))[3], 0, 'the plate has its own off second');
    // the settings survive a reload; emptying the fields brings the old behaviour back
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    assert.deepEqual(await wp.evaluate(() => { const c = window.__webshop.config(); return [c.qrOn, c.qrOff, c.plateOff]; }), [2, 4, 2.5]);
    await wp.click('#openAll'); await wp.fill('#qrOn', ''); await wp.fill('#qrOff', ''); await wp.fill('#plateOff', '');
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.qrOn === 0 && c.qrOff === 0 && c.plateOff === 0; }, null, { timeout: 15000 });
    assert.equal((await px(4.6, 244, 310))[3], 255, 'blank = the whole loop again');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: the output picture can be any ratio (9:16, 4:5, 1:1 …) – preview, PNG frame, custom size, kept after a reload', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const dims = () => wp.evaluate(() => { const c = document.getElementById('c'), o = window.__webshop.draw(3, null), r = document.getElementById('stage').getBoundingClientRect(); return [c.width, c.height, o.width, o.height, Math.round(r.width / r.height * 1000) / 1000]; });
    assert.deepEqual(await dims(), [1920, 1080, 1920, 1080, 1.778], 'the broadcast picture by default');
    assert.equal(await wp.inputValue('#outPreset'), '16:9');
    await wp.selectOption('#outPreset', '9:16');
    await wp.waitForFunction(() => document.getElementById('c').width === 1080 && document.getElementById('c').height === 1920, null, { timeout: 15000 });
    const d916 = await dims(); assert.deepEqual(d916.slice(0, 4), [1080, 1920, 1080, 1920], 'preview and export canvas follow'); assert.ok(Math.abs(d916[4] - 0.5625) < 0.01, `the preview frame has the ratio (${d916[4]})`);
    assert.match(await wp.textContent('#outInfo'), /1080 × 1920/); assert.equal(await wp.inputValue('#outW'), '1080'); assert.equal(await wp.inputValue('#outH'), '1920');
    const bottom = await wp.evaluate(() => { const g = window.__webshop.draw(3, null).getContext('2d'); return [g.getImageData(244, 768, 1, 1).data[3], g.getImageData(540, 1800, 1, 1).data[3]]; });
    assert.deepEqual(bottom, [255, 0], 'the objects are where they were (px), the rest of the tall picture is transparent');
    await wp.selectOption('#outPreset', '4:5'); await wp.waitForFunction(() => document.getElementById('c').height === 1350, null, { timeout: 15000 });
    assert.deepEqual((await dims()).slice(0, 4), [1080, 1350, 1080, 1350]);
    // a PNG frame has the new size
    const [png] = await Promise.all([wp.waitForEvent('download', { timeout: 30000 }), wp.click('#png')]);
    const pf = path.join(out, 'webshop-45.png'); await png.saveAs(pf); const b = readFileSync(pf);
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1350], 'the PNG is 1080 × 1350');
    // a custom size: odd numbers are made even, the preset shows "custom"
    await wp.fill('#outW', '1001'); await wp.fill('#outH', '501');
    await wp.waitForFunction(() => document.getElementById('c').width === 1000 && document.getElementById('c').height === 500, null, { timeout: 15000 });
    assert.equal(await wp.inputValue('#outPreset'), 'custom');
    await wp.selectOption('#outPreset', '1:1'); await wp.waitForFunction(() => document.getElementById('c').width === 1080 && document.getElementById('c').height === 1080, null, { timeout: 15000 });
    assert.deepEqual(await wp.evaluate(() => [document.getElementById('outW').value, document.getElementById('outH').value]), ['1080', '1080'], 'the fields show the preset even when one of them was still focused');
    await wp.waitForFunction(() => { try { const c = JSON.parse(localStorage.getItem('nbia.webshop.v1')); return c.outW === 1080 && c.outH === 1080; } catch (e) { return false; } }, null, { timeout: 15000 });
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    assert.deepEqual((await dims()).slice(0, 4), [1080, 1080, 1080, 1080], 'the size is kept after a reload');
    assert.equal(await wp.inputValue('#outPreset'), '1:1');
    await wp.click('#reset'); await wp.waitForFunction(() => document.getElementById('c').width === 1920 && document.getElementById('c').height === 1080, null, { timeout: 15000 });
    await wctx.close();
  });

  await check('Webshop insert: every picture can be fitted, zoomed and shifted on the phone screen', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/solid-red.png'));
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 1, null, { timeout: 15000 });
    const tShow = 0.8 + 1.2 + 0.6, spot = [170, 950]; // a point near the lower left corner of the phone's screen
    const red = () => wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return d[0] > 180 && d[1] < 80; }, [tShow, ...spot], { timeout: 15000 });
    const grey = () => wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return Math.abs(d[0] - 107) < 12 && Math.abs(d[2] - 120) < 12 && d[3] === 255; }, [tShow, ...spot], { timeout: 15000 });
    await red(); // a square picture 'covers' the tall screen
    await wp.selectOption('.slide .fitSel', 'contain'); await red(); // the whole picture: the bars above and below take the picture's own edge colour (red)
    await wp.uncheck('.slide .edgeIn'); await grey(); // …unless that is switched off: then the screen colour shows
    await wp.selectOption('.slide .fitSel', 'cover'); await red();
    await wp.fill('.slide .zoomIn', '40'); await grey(); // smaller than the screen
    await wp.fill('.slide .zoomIn', ''); await red();
    await wp.fill('.slide .oxIn', '100'); await grey(); // pushed aside by a whole screen width
    await wp.click('.slide .fitReset'); await red();
    assert.deepEqual(await wp.evaluate(() => { const p = window.__webshop.config().photos[0]; return [p.fit, p.zoom, p.ox, p.oy, p.edge]; }), [undefined, undefined, undefined, undefined, undefined], 'reset clears the settings');
    await wctx.close();
  });

  await check('Webshop insert: every object has its own width AND height (px), never linked, the column re-stacks', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.deepEqual(await wp.evaluate(() => ['plateWPx', 'plateHPx', 'qrWPx', 'qrHPx', 'phoneWPx', 'phoneHPx'].map(i => +document.getElementById(i).value)), [343, 115, 177, 175, 238, 476], 'the default sizes in px');
    const alpha = (x, y) => wp.evaluate(([x, y]) => window.__webshop.draw(3, null).getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    await wp.fill('#plateWPx', '480');
    await wp.waitForFunction(() => window.__webshop.config().plateW === 480, null, { timeout: 15000 });
    assert.equal(await wp.evaluate(() => window.__webshop.config().plateH), 115, 'the height did not move with the width');
    assert.equal(await wp.locator('#sPlate').count(), 0, 'no linked % field any more: width and height are separate');
    assert.equal(await alpha(470, 222), 255, 'the plate is 480 px wide now (x 4 … 484)');
    await wp.fill('#plateHPx', '250'); // 200 x 250 style: the height on its own
    await wp.waitForFunction(() => window.__webshop.config().plateH === 250, null, { timeout: 15000 });
    assert.equal(await alpha(244, 310), 255, 'the plate is taller (y 165 … 415)'); assert.equal(await alpha(244, 425), 0, 'a gap under the plate');
    assert.equal(await alpha(244, 440), 255, 'the QR tile moved down to y 433');
    await wp.fill('#plateWPx', '200'); // the width on its own again: the height stays 250
    await wp.waitForFunction(() => window.__webshop.config().plateW === 200, null, { timeout: 15000 });
    assert.equal(await wp.evaluate(() => window.__webshop.config().plateH), 250, 'changing the width never touches the height');
    await wp.fill('#phoneHPx', '300');
    await wp.waitForFunction(() => window.__webshop.config().phoneH === 300, null, { timeout: 15000 });
    assert.equal(await wp.evaluate(() => window.__webshop.config().phoneW), 238, 'changing the height never touches the width');
    await wp.fill('#qrWPx', '354');
    await wp.waitForFunction(() => window.__webshop.config().qrW === 354 && window.__webshop.config().qrH === 175, null, { timeout: 15000 });
    // each part moves up / down on its own (the QR tile alone, 40 px down)
    await wp.fill('#qrDy', '40');
    await wp.waitForFunction(() => window.__webshop.config().qrDy === 40, null, { timeout: 15000 });
    assert.equal(await alpha(244, 480), 255, 'the QR tile moved down (it started at y 433 here, now 473)'); assert.equal(await alpha(244, 440), 0, 'and its old place under the plate is empty');
    assert.equal(await alpha(244, 310), 255, 'the plate did not move');
    await wp.fill('#qrDy', '0');
    await wp.waitForFunction(() => window.__webshop.config().qrDy === 0, null, { timeout: 15000 });
    // the optional 'arányos' tick: the other side follows with the box's ratio
    await wp.check('#plateLock'); await wp.fill('#plateWPx', '400');
    await wp.waitForFunction(() => window.__webshop.config().plateW === 400 && Math.abs(window.__webshop.config().plateH - 400 * 250 / 200) < 0.2, null, { timeout: 15000 });
    await wp.fill('#plateHPx', '500');
    await wp.waitForFunction(() => window.__webshop.config().plateH === 500 && Math.abs(window.__webshop.config().plateW - 400) < 0.2, null, { timeout: 15000 });
    await wp.uncheck('#plateLock'); await wp.fill('#plateWPx', '300');
    await wp.waitForFunction(() => window.__webshop.config().plateW === 300, null, { timeout: 15000 });
    assert.equal(await wp.evaluate(() => window.__webshop.config().plateH), 500, 'without the tick the height stays');
    await wp.fill('#plateWPx', '343'); await wp.fill('#plateHPx', '115');
    await wp.waitForFunction(() => window.__webshop.config().plateW === 343 && window.__webshop.config().plateH === 115, null, { timeout: 15000 });
    assert.equal(await alpha(470, 222), 0);
    await wctx.close();
  });

  await check('Webshop insert: box colours with opacity (also see-through), a box takes the proportions of its picture, edge-coloured strips', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); wp.on('dialog', d => d.accept()); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    const pix = (x, y) => wp.evaluate(([x, y]) => Array.from(window.__webshop.draw(3, null).getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);
    assert.deepEqual(await pix(94, 175), [255, 255, 255, 255], 'the plate is white by default');
    await wp.fill('#plateBg', '#ff0000');
    await wp.waitForFunction(() => window.__webshop.config().plateBg === '#ff0000', null, { timeout: 15000 });
    assert.deepEqual(await pix(94, 175), [255, 0, 0, 255], 'the plate takes the chosen colour');
    await wp.fill('#plateBgA', '0'); await wp.waitForFunction(() => window.__webshop.config().plateBgA === 0, null, { timeout: 15000 });
    assert.equal((await pix(94, 175))[3], 0, '0 % opacity: see-through');
    await wp.uncheck('#plateBorder'); assert.equal((await pix(73.5, 222))[3], 0, 'no gold edge'); await wp.check('#plateBorder');
    assert.equal((await pix(244, 768))[3], 255, 'the phone screen is grey by default');
    await wp.fill('#screenBgA', '0'); await wp.waitForFunction(() => window.__webshop.config().screenBgA === 0, null, { timeout: 15000 });
    assert.equal((await pix(244, 768))[3], 0, 'a 0 % screen is see-through (the body has a hole)');
    assert.ok((await pix(244 - 118, 768))[3] > 0, 'the phone body itself stays');
    // a box takes the proportions of its picture: the QR image is a square, the phone's first slide a landscape photo
    await wp.setInputFiles('#qrFile', path.join(ROOT, 'tests/fixtures/img/solid-red.png'));
    await wp.waitForFunction(() => !!window.__webshop.config().qr.image, null, { timeout: 15000 });
    await wp.fill('#qrWPx', '300'); await wp.fill('#qrHPx', '100'); await wp.click('.fitPic[data-obj="qr"]');
    await wp.waitForFunction(() => window.__webshop.config().qrH === 300, null, { timeout: 15000 }); // (300 - 24) / 1 + 24: a square picture, so the tile becomes square
    await wp.click('.fitPic[data-obj="phone"]');
    assert.match(await wp.textContent('#warn'), /Előbb tölts fel/, 'no slide yet: it says so instead of guessing');
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 1, null, { timeout: 15000 });
    await wp.click('.fitPic[data-obj="phone"]');
    await wp.waitForFunction(() => window.__webshop.config().phoneH !== 476, null, { timeout: 15000 });
    // strips beside a picture shown whole take the colour of its edges; switchable per picture
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/solid-red.png'));
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 2, null, { timeout: 15000 });
    await wp.click('#reset'); // back to the defaults for a clean strip test
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 0 && window.__webshop.config().plateBg === '#ffffff', null, { timeout: 15000 });
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/solid-red.png'));
    await wp.waitForFunction(() => window.__webshop.config().photos.length === 1, null, { timeout: 15000 });
    const tShow = 0.8 + 1.2 + 0.6, spot = [170, 950];
    const at = () => wp.evaluate(([t, x, y]) => Array.from(window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data), [tShow, ...spot]);
    await wp.selectOption('.slide .fitSel', 'contain');
    await wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return d[0] > 180 && d[1] < 80; }, [tShow, ...spot], { timeout: 15000 });
    await wp.uncheck('.slide .edgeIn');
    await wp.waitForFunction(([t, x, y]) => { const d = window.__webshop.draw(t, null).getContext('2d').getImageData(x, y, 1, 1).data; return Math.abs(d[0] - 107) < 12 && Math.abs(d[2] - 120) < 12; }, [tShow, ...spot], { timeout: 15000 });
    await wctx.close();
  });

  await check('Webshop insert: a key-colour video is rendered frame by frame (constant 60 fps MP4), the transparent one stays a real-time WebM', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/clip.webm'));
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.photos.length === 1 && window.__webshop.videoReady(c.photos[0].vid); }, null, { timeout: 30000 });
    assert.match(await wp.textContent('#status'), /szaggathat/, 'a video in the phone + a transparent background: the page warns about the real-time recording');
    await wp.selectOption('#keyBg', 'magenta');
    assert.ok(!/szaggathat/.test(await wp.textContent('#status')), 'no warning on a key colour');
    await wp.fill('#total', '5.437'); // the length can be given to the millisecond
    await wp.waitForFunction(() => Math.abs(window.__webshop.total() - 5.437) < 1e-9, null, { timeout: 15000 });
    assert.match(await wp.textContent('#lenInfo'), /pontosan 5\.437 mp/);
    const h264 = await wp.evaluate(async () => typeof VideoEncoder === 'function' && (await VideoEncoder.isConfigSupported({ codec: 'avc1.64002A', width: 1920, height: 1080, bitrate: 16e6, framerate: 60 }).catch(() => ({}))).supported === true);
    const [dl] = await Promise.all([wp.waitForEvent('download', { timeout: 120000 }), wp.click('#video')]);
    const file = path.join(out, 'webshop-key.mp4'), total = await wp.evaluate(() => window.__webshop.total());
    assert.equal(dl.suggestedFilename(), h264 ? 'webshop.mp4' : dl.suggestedFilename());
    await dl.saveAs(file); const bytes = readFileSync(file);
    assert.ok(bytes.length > 20000, `a real video (${bytes.length} bytes)`);
    if (h264) { // frame by frame: an MP4 whose length and frame count are exact (the real-time recorder cannot promise that)
      assert.equal(bytes.subarray(4, 8).toString('latin1'), 'ftyp', 'an MP4 file');
      const mvhd = bytes.indexOf(Buffer.from('mvhd')); assert.ok(mvhd > 0, 'has a movie header');
      const timescale = bytes.readUInt32BE(mvhd + 4 + 4 + 4 + 4), duration = bytes.readUInt32BE(mvhd + 4 + 4 + 4 + 4 + 4);
      assert.ok(Math.abs(duration / timescale - 5.437) < 0.0015, `exactly 5.437 s long (${(duration / timescale).toFixed(4)} s)`);
      const stsz = bytes.indexOf(Buffer.from('stsz')); assert.ok(stsz > 0); assert.equal(bytes.readUInt32BE(stsz + 4 + 4 + 4), Math.ceil(5.437 * 60), 'one sample per 1/60 s frame, the last one shortened to the exact length');
    }
    await wctx.close();
  });

  await check('Corner insert: the key-colour video is an exact frame-by-frame MP4, the transparent one a WebM, and a PNG frame can be saved', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 });
    await wp.fill('#hold', '1.5'); await wp.waitForFunction(() => Math.abs(window.__corner.total() - (0.5 + 0.45 + 1.5 + 0.4 + 0.45 + 0.5)) < 1e-9, null, { timeout: 15000 });
    const total = await wp.evaluate(() => window.__corner.total());
    const [png] = await Promise.all([wp.waitForEvent('download', { timeout: 30000 }), wp.click('#png')]);
    assert.equal(png.suggestedFilename(), 'sarok-betet.png');
    const pf = path.join(out, 'corner.png'); await png.saveAs(pf); assert.equal(readFileSync(pf).subarray(1, 4).toString('latin1'), 'PNG');
    const h264 = await wp.evaluate(async () => typeof VideoEncoder === 'function' && (await VideoEncoder.isConfigSupported({ codec: 'avc1.64002A', width: 1920, height: 1080, bitrate: 16e6, framerate: 60 }).catch(() => ({}))).supported === true);
    await wp.selectOption('#keyBg', 'magenta');
    const [dl] = await Promise.all([wp.waitForEvent('download', { timeout: 120000 }), wp.click('#video')]);
    const file = path.join(out, 'corner-key.mp4'); await dl.saveAs(file); const bytes = readFileSync(file);
    assert.ok(bytes.length > 10000, `a real video (${bytes.length} bytes)`);
    if (h264) {
      assert.equal(dl.suggestedFilename(), 'sarok-betet.mp4'); assert.equal(bytes.subarray(4, 8).toString('latin1'), 'ftyp');
      const mvhd = bytes.indexOf(Buffer.from('mvhd')), timescale = bytes.readUInt32BE(mvhd + 16), duration = bytes.readUInt32BE(mvhd + 20);
      assert.ok(Math.abs(duration / timescale - total) < 0.0015, `exactly ${total} s long (${(duration / timescale).toFixed(4)} s)`);
      const stsz = bytes.indexOf(Buffer.from('stsz')); assert.equal(bytes.readUInt32BE(stsz + 12), Math.ceil(total * 60 - 1e-9), 'one sample per 1/60 s frame');
    }
    await wp.selectOption('#keyBg', 'transparent');
    const [wm] = await Promise.all([wp.waitForEvent('download', { timeout: 120000 }), wp.click('#video')]);
    assert.equal(wm.suggestedFilename(), 'sarok-betet.webm'); const wf = path.join(out, 'corner.webm'); await wm.saveAs(wf); assert.ok(readFileSync(wf).length > 5000, 'a transparent WebM');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: optional sound – the clip own audio plus a soundbite end up in the MP4 (AAC / Opus) and the transparent WebM (Opus)', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    await wp.setInputFiles('#photoFiles', path.join(ROOT, 'tests/fixtures/img/clip-audio.webm'));
    await wp.waitForFunction(() => { const c = window.__webshop.config(); return c.photos.length === 1 && window.__webshop.videoReady(c.photos[0].vid); }, null, { timeout: 30000 });
    assert.equal(await wp.evaluate(() => (window.__webshop.config().sound || {}).on === true), false, 'sound is off by default');
    await wp.check('#sndOn');
    await wp.setInputFiles('#sndIntro', path.join(ROOT, 'tests/fixtures/img/bite.wav'));
    await wp.waitForFunction(() => window.__webshop.config().sound.introId === 'snd-intro', null, { timeout: 15000 });
    const cues = await wp.evaluate(() => window.__webshop.soundCues());
    assert.equal(cues.length, 2, 'the clip and the soundbite');
    await wp.selectOption('#keyBg', 'magenta');
    const aac = await wp.evaluate(async () => typeof AudioEncoder === 'function' && (await Promise.all(['mp4a.40.2', 'opus'].map(c => AudioEncoder.isConfigSupported({ codec: c, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }).catch(() => ({}))))).some(r => r.supported === true));
    const h264 = await wp.evaluate(async () => typeof VideoEncoder === 'function' && (await VideoEncoder.isConfigSupported({ codec: 'avc1.64002A', width: 1920, height: 1080, bitrate: 16e6, framerate: 60 }).catch(() => ({}))).supported === true);
    const [dl] = await Promise.all([wp.waitForEvent('download', { timeout: 180000 }), wp.click('#video')]);
    const file = path.join(out, 'webshop-sound.mp4'); await dl.saveAs(file); const bytes = readFileSync(file);
    if (h264 && aac) assert.ok((bytes.includes(Buffer.from('mp4a')) || bytes.includes(Buffer.from('Opus'))) && bytes.includes(Buffer.from('soun')), 'the MP4 has an audio track (AAC or Opus)');
    else if (h264) assert.match(await wp.textContent('#warn'), /hang nélkül/, 'no audio encoder: the page says the file has no sound');
    await wp.selectOption('#keyBg', 'transparent');
    const [wm] = await Promise.all([wp.waitForEvent('download', { timeout: 180000 }), wp.click('#video')]);
    const wf = path.join(out, 'webshop-sound.webm'); await wm.saveAs(wf);
    assert.ok(readFileSync(wf).includes(Buffer.from('A_OPUS')), 'the real-time WebM has an Opus audio track');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Corner insert: optional sound – the clip own audio plus a soundbite end up in the MP4 (AAC / Opus) and the transparent WebM (Opus)', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/corner.html`);
    await wp.waitForFunction(() => window.__corner && window.__corner.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    await wp.check('input[name=kind][value=video]'); await wp.setInputFiles('#vidFile', path.join(ROOT, 'tests/fixtures/img/clip-audio.webm'));
    await wp.waitForFunction(() => window.__corner.videoReady(), null, { timeout: 30000 });
    assert.equal(await wp.evaluate(() => (window.__corner.config().sound || {}).on === true), false, 'sound is off by default');
    await wp.check('#sndOn');
    await wp.setInputFiles('#sndIntro', path.join(ROOT, 'tests/fixtures/img/bite.wav'));
    await wp.waitForFunction(() => window.__corner.config().sound.introId === 'snd-intro', null, { timeout: 15000 });
    const cues = await wp.evaluate(() => window.__corner.soundCues());
    assert.equal(cues.length, 2, 'the clip and the soundbite');
    await wp.selectOption('#keyBg', 'magenta');
    const aac = await wp.evaluate(async () => typeof AudioEncoder === 'function' && (await Promise.all(['mp4a.40.2', 'opus'].map(c => AudioEncoder.isConfigSupported({ codec: c, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }).catch(() => ({}))))).some(r => r.supported === true));
    const h264 = await wp.evaluate(async () => typeof VideoEncoder === 'function' && (await VideoEncoder.isConfigSupported({ codec: 'avc1.64002A', width: 1920, height: 1080, bitrate: 16e6, framerate: 60 }).catch(() => ({}))).supported === true);
    const [dl] = await Promise.all([wp.waitForEvent('download', { timeout: 180000 }), wp.click('#video')]);
    const file = path.join(out, 'corner-sound.mp4'); await dl.saveAs(file); const bytes = readFileSync(file);
    if (h264 && aac) assert.ok((bytes.includes(Buffer.from('mp4a')) || bytes.includes(Buffer.from('Opus'))) && bytes.includes(Buffer.from('soun')), 'the MP4 has an audio track (AAC or Opus)');
    else if (h264) assert.match(await wp.textContent('#warn'), /hang nélkül/, 'no audio encoder: the page says the file has no sound');
    await wp.selectOption('#keyBg', 'transparent');
    const [wm] = await Promise.all([wp.waitForEvent('download', { timeout: 180000 }), wp.click('#video')]);
    const wf = path.join(out, 'corner-sound.webm'); await wm.saveAs(wf);
    assert.ok(readFileSync(wf).includes(Buffer.from('A_OPUS')), 'the real-time WebM has an Opus audio track');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: a single title line stands in the middle of the plate, two lines with long vowels keep apart', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 });
    // ink rows (red line 1 / green line 2) inside the plate (x 244 ± 160, y 165 … 280 at the default size, full opacity at t = 2)
    const rows = () => wp.evaluate(() => {
      const c = window.__webshop.draw(2, null), d = c.getContext('2d').getImageData(100, 170, 290, 105).data, red = [], green = [];
      for (let y = 0; y < 105; y++) for (let x = 0; x < 290; x++) { const i = (y * 290 + x) * 4; if (d[i + 3] > 200 && d[i] > 120 && d[i + 1] < 70 && d[i + 2] < 70) { red.push(y + 170); break; } }
      for (let y = 0; y < 105; y++) for (let x = 0; x < 290; x++) { const i = (y * 290 + x) * 4; if (d[i + 3] > 200 && d[i + 1] > 80 && d[i] < 60 && d[i + 2] < 100) { green.push(y + 170); break; } }
      return { red, green };
    });
    await wp.fill('#line1', 'Csak egy sor'); await wp.fill('#line2', ''); await wp.waitForTimeout(300);
    let r = await rows(); assert.ok(r.red.length > 20 && !r.green.length, 'only line 1 is drawn');
    const mid = (Math.min(...r.red) + Math.max(...r.red)) / 2; assert.ok(Math.abs(mid - (165 + 115 / 2)) < 5, `one line is in the middle of the plate (${mid})`);
    await wp.fill('#line1', 'ŐRSÉGI ŰR'); await wp.fill('#line2', 'ÖRÖMŰZŐK'); await wp.waitForTimeout(300);
    r = await rows(); assert.ok(r.red.length && r.green.length);
    assert.ok(Math.min(...r.green) - Math.max(...r.red) >= 3, `a clear gap between the lines (${Math.max(...r.red)} / ${Math.min(...r.green)})`);
    await wp.click('#reset'); await wctx.close();
  });

  await check('Overlay: the player insert can follow the last scorer (auto) and the builder tick ends when a player is picked by hand', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1100 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const { parseGame, decodeFeed } = await import('../graphics/js/live.js');
    const want = parseGame(decodeFeed(feed), 'whun_135563').lastScore;
    const op = await bctx.newPage(); await op.goto(`${URL}/graphics/overlay.html?game=whun_135563&g=livestat&auto=1&refresh=2`);
    await op.waitForFunction(() => window.__overlay.drawn().startsWith('livestat|') && window.__overlay.auto(), null, { timeout: 30000 });
    assert.equal(await op.evaluate(() => window.__overlay.auto()), want.code, 'the last scorer of the game is on screen, not the first player of the list');
    // the builder: the tick is on after it is set, and picking a player by hand switches it off
    const lp = await bctx.newPage(); await lp.goto(`${URL}/graphics/live.html`);
    await lp.fill('#game', 'https://netcasting4.webpont.com/?whun_135563'); await lp.dispatchEvent('#game', 'change');
    await lp.waitForFunction(() => /–/.test(document.getElementById('gameInfo').textContent));
    await lp.click('.onairBtn[data-g="livestat"]'); await lp.waitForSelector('#autoScorer');
    assert.equal(await lp.isChecked('#autoScorer'), true, 'a game that was never set up starts with the last scorer on automatically');
    await lp.check('#autoScorer');
    await lp.waitForFunction(async () => { const r = await fetch('../live-state?game=whun_135563'); return (await r.json()).state?.auto === true; }, null, { timeout: 15000 });
    await lp.waitForFunction(() => [...document.querySelectorAll('#player option')].filter(o => o.value).length > 2, null, { timeout: 20000 }); // the player list arrives with the feed (with the tick already on by default no click re-renders it)
    const opts = await lp.$$eval('#player option', os => os.map(o => o.value).filter(Boolean)); assert.ok(opts.length > 2);
    await lp.selectOption('#player', opts[1]);
    assert.equal(await lp.isChecked('#autoScorer'), false, 'a manual pick ends the automatic mode');
    await lp.waitForFunction(async () => { const r = await fetch('../live-state?game=whun_135563'); return (await r.json()).state?.auto !== true; }, null, { timeout: 15000 });
    await bctx.close();
  });

  await check('Control page (owner 2026-12-11): one screen at 1920x1080, keys masked but copied in full, lock, keys 1-7, a colour theme that changes nothing in the links', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const cctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 }, permissions: ['clipboard-read', 'clipboard-write'] }));
    await cctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cp = await cctx.newPage(); await cp.goto(`${URL}/graphics/live.html`);
    await cp.fill('#token', 'sekret123'); await cp.fill('#game', 'whun_135563'); await cp.dispatchEvent('#game', 'change');
    await cp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="livestat"]:not([disabled])'), null, { timeout: 30000 });
    assert.ok(await cp.evaluate(() => document.documentElement.scrollHeight <= 1080 && document.documentElement.scrollWidth <= 1920), 'no scrolling at 1920x1080');
    assert.equal(await cp.locator('.lc-col').count(), 7, 'seven columns for a commentator (the Kezdő 5 graphics are open to everybody since 2026-12-11)');
    const shown = await cp.inputValue('.catLink[data-g="liveteam"]'); assert.ok(!shown.includes('sekret123') && shown.includes('token=••••••••'), 'the key is masked in the link field');
    await cp.click('.catCopy[data-g="liveteam"]'); assert.equal(await cp.evaluate(() => navigator.clipboard.readText()), await cp.evaluate(() => window.__builder.catLink('liveteam')), 'copy gives the full link');
    assert.match(await cp.evaluate(() => navigator.clipboard.readText()), /game=whun_135563&show=liveteam&token=sekret123$/);
    assert.equal(await cp.textContent('.catCopy[data-g="liveteam"]'), 'Másolva ✓');
    await cp.click('#tokBtn'); assert.ok((await cp.inputValue('.catLink[data-g="liveteam"]')).includes('sekret123'), 'Token mutatása shows it'); await cp.click('#tokBtn');
    await cp.locator('body').click({ position: { x: 3, y: 3 } }); await cp.keyboard.press('3'); await cp.waitForFunction(() => window.__builder.state().graphic === 'liveleaders');
    await cp.click('#game'); await cp.keyboard.type('4'); assert.equal(await cp.evaluate(() => window.__builder.state().graphic), 'liveleaders', 'a key typed into a field does not switch');
    await cp.fill('#game', 'whun_135563'); await cp.locator('body').click({ position: { x: 3, y: 3 } }); await cp.keyboard.press('1'); await cp.waitForSelector('.pchip');
    const before = await cp.locator('input.pStat').evaluateAll(a => a.map(x => x.checked).join());
    await cp.click('.lc-switch'); assert.equal(await cp.evaluate(() => document.getElementById('opts').inert), true, 'locked');
    await cp.mouse.click(...await cp.locator('label:has(input.pStat)').last().boundingBox().then(r => [r.x + 20, r.y + 20]));
    assert.equal(await cp.locator('input.pStat').evaluateAll(a => a.map(x => x.checked).join()), before, 'the lock ignores clicks'); await cp.click('.lc-switch');
    const links = () => cp.evaluate(() => ({ m: window.__builder.link(), c: window.__builder.catLink('livex') }));
    const l0 = await links(); await cp.click('#themeBox summary'); await cp.click('[data-preset="Világos"]');
    assert.deepEqual(await links(), l0, 'the theme changes no link'); assert.equal(await cp.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(238, 241, 246)');
    await cp.fill('[data-hex="text"]', '#eeeeee'); await cp.dispatchEvent('[data-hex="text"]', 'input'); assert.match(await cp.textContent('.lc-warn-box'), /kontraszt/, 'low contrast is warned about');
    await cp.reload(); await cp.waitForSelector('#themeBox'); assert.equal(await cp.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--lc-text').trim()), '#eeeeee', 'the theme is remembered in this browser');
    await cp.click('#themeBox summary'); await cp.click('#themeReset');
    await cctx.close();
  });

  await check('Control page: the preview can be made bigger (S / M / L, kept after a reload), the picture fills its box and the links stay the same', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const zctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    await zctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const zp = await zctx.newPage(); await zp.goto(`${URL}/graphics/live.html`); await zp.fill('#game', 'whun_135563'); await zp.dispatchEvent('#game', 'change');
    await zp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="liveteam"]:not([disabled])'), null, { timeout: 30000 });
    const box = () => zp.evaluate(() => ({ w: Math.round(document.getElementById('prevWrap').getBoundingClientRect().width), pic: Math.round(document.getElementById('prev').getBoundingClientRect().width), page: document.documentElement.scrollHeight, link: window.__builder.link() }));
    const sizes = {}; for (const k of ['s', 'm', 'l']) { await zp.click(`[data-psize="${k}"]`); await zp.waitForFunction(w => Math.abs(document.getElementById('prev').getBoundingClientRect().width - document.getElementById('prevWrap').getBoundingClientRect().width) < 3, null, { timeout: 5000 }); sizes[k] = await box(); }
    assert.ok(sizes.s.w < sizes.m.w && sizes.m.w < sizes.l.w, 'each size is bigger than the one before'); assert.ok(sizes.l.page <= 1080, 'the page itself never scrolls');
    assert.equal(sizes.s.link, sizes.l.link, 'the size changes no link');
    await zp.reload(); await zp.waitForSelector('#prevFull'); assert.ok(await zp.evaluate(() => document.body.classList.contains('prev-l')), 'the size is remembered in this browser');
    await zctx.close();
  });

  await check('Webshop insert: the phone swing angle, side and tempo can be set (and kept after a reload)', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.equal(await wp.inputValue('#spinAngle'), '75'); assert.equal(await wp.isVisible('#spinRow'), true);
    await wp.fill('#spinAngle', '40'); await wp.selectOption('#spinDir', 'right'); await wp.fill('#turnIn', '0.6'); await wp.fill('#turnOut', '0.5');
    const r = await wp.evaluate(() => { const c = window.__webshop.config(), tl = window.__webshop.timeline(), a = window.__webshop.state(); return { c: [c.spinAngle, c.spinDir, c.turnIn, c.turnOut], inS: tl.showStart - tl.phoneStart, outS: tl.outEnd - tl.showEnd }; });
    assert.deepEqual(r.c, [40, 'right', 0.6, 0.5]); assert.ok(Math.abs(r.inS - 0.6) < 1e-9 && Math.abs(r.outS - 0.5) < 1e-9, 'the timeline follows the tempo');
    await wp.selectOption('#motion', 'slide'); assert.equal(await wp.isVisible('#spinRow'), false, 'the angle row is only for the spin');
    await wp.selectOption('#motion', 'spin'); assert.equal(await wp.isVisible('#spinRow'), true);
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.equal(await wp.inputValue('#spinAngle'), '40'); assert.equal(await wp.inputValue('#spinDir'), 'right'); assert.equal(await wp.inputValue('#turnIn'), '0.6');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Webshop insert: the sway can be a constant swing about the vertical axis (kind, angle, speed), kept after a reload', async () => {
    const wctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const wp = await wctx.newPage(); await wp.goto(`${URL}/graphics/webshop.html`);
    await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.equal(await wp.isVisible('#swayRow'), false, 'the old rock is the default: no angle row');
    await wp.selectOption('#swayKind', 'yaw'); assert.equal(await wp.isVisible('#swayRow'), true);
    await wp.fill('#swayAngle', '30'); await wp.fill('#swayPeriod', '3'); await wp.fill('#hold', '8'); // an 8 s slide: the sway runs undisturbed between the come-in and the go-out
    const r = await wp.evaluate(() => { const c = window.__webshop.config(), tl = window.__webshop.timeline(); let mx = 0; for (let x = tl.showStart + 1; x < tl.showEnd - 1; x += 0.05) { window.__webshop.seek(x); mx = Math.max(mx, Math.abs(window.__webshop.state().phone.ang)); } return { c: [c.swayKind, c.swayAngle, c.swayPeriod], mx }; });
    assert.deepEqual(r.c, ['yaw', 30, 3]); assert.ok(r.mx > 0.45 && r.mx < 0.55, `swings about 30° (${(r.mx * 180 / Math.PI).toFixed(1)}°)`);
    await wp.reload(); await wp.waitForFunction(() => window.__webshop && window.__webshop.ready, null, { timeout: 30000 }); await wp.click('#openAll');
    assert.equal(await wp.inputValue('#swayKind'), 'yaw'); assert.equal(await wp.inputValue('#swayAngle'), '30');
    await wp.click('#reset'); await wctx.close();
  });

  await check('Shot-flow page: players from the zone history, seasons, frame drawn, size choice, PNG download', async () => {
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const sp = await sctx.newPage(); await sp.goto(`${URL}/graphics/shotflow.html`);
    await sp.waitForFunction(() => window.__shotflow && window.__shotflow.ready, null, { timeout: 30000 }); await sp.evaluate(() => window.__shotflow.ready); await sp.waitForTimeout(300);
    assert.ok(await sp.locator('#player option').count() >= 1, 'a player is listed');
    const r = await sp.evaluate(() => { const s = window.__shotflow, ss = s.seasons(); s.seek(3); const x = document.getElementById('cv').getContext('2d').getImageData(960, 540, 1, 1).data; return { n: ss.length, att: ss.reduce((a, z) => a + z.att, 0), total: s.total(), px: [...x] }; });
    assert.ok(r.n >= 1 && r.att > 0 && r.total > 5 && r.px[3] === 255, JSON.stringify(r));
    await sp.fill('#find', 'zzzz'); assert.equal(await sp.evaluate(() => document.querySelector('#player option').hidden), true, 'a name that does not match is hidden');
    await sp.fill('#find', 'perl'); assert.equal(await sp.evaluate(() => document.querySelector('#player option').hidden), false, 'accent-free, case-free match');
    await sp.selectOption('#size', '1280x720'); assert.equal(await sp.evaluate(() => document.getElementById('cv').width), 1280);
    const [dl] = await Promise.all([sp.waitForEvent('download', { timeout: 20000 }), sp.click('#png')]); assert.ok(/\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    await sctx.close();
  });

  await check('Shot-flow page: an own player photo can be uploaded (kept in the browser), switched back to the original and removed', async () => {
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }));
    const sp = await sctx.newPage(); await sp.goto(`${URL}/graphics/shotflow.html`);
    await sp.waitForFunction(() => window.__shotflow && window.__shotflow.ready, null, { timeout: 30000 }); await sp.evaluate(() => window.__shotflow.ready);
    assert.equal(await sp.locator('#photoSrc').isDisabled(), true, 'no upload yet: the switch is off');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await sp.setInputFiles('#photoFile', { name: 'me.png', mimeType: 'image/png', buffer: png });
    await sp.waitForFunction(() => !document.getElementById('photoSrc').disabled, null, { timeout: 15000 });
    const own = await sp.evaluate(() => { const c = window.__shotflow.config(); return c.photo && c.photo.width; });
    assert.equal(await sp.locator('#photoSrc').inputValue(), 'mine'); assert.equal(own, 1, 'the uploaded picture is the one drawn');
    await sp.selectOption('#photoSrc', 'orig');
    assert.notEqual(await sp.evaluate(() => { const c = window.__shotflow.config(); return c.photo && c.photo.width; }), 1, 'back to the original');
    await sp.click('#photoDel'); assert.equal(await sp.locator('#photoSrc').isDisabled(), true, 'removed');
    await sctx.close();
  });

  await check('Shot-flow page: Hunbasket partner logos on the LED boards, each partner can be ticked off (kept in the browser)', async () => {
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const sp = await sctx.newPage(); await sp.goto(`${URL}/graphics/shotflow.html`);
    await sp.waitForFunction(() => window.__shotflow && window.__shotflow.ready, null, { timeout: 30000 }); await sp.evaluate(() => window.__shotflow.ready);
    const n = await sp.locator('#partnerList input[data-n]').count(); assert.ok(n >= 5, `partners listed (${n})`);
    assert.equal(await sp.evaluate(() => window.__shotflow.config().partners.length), n, 'all of them are on the boards');
    await sp.click('summary:has-text("Partnerek")'); // the list is folded away until opened
    await sp.locator('#partnerList input[data-n]').nth(1).uncheck();
    assert.equal(await sp.evaluate(() => window.__shotflow.config().partners.length), n - 1, 'one ticked off');
    await sp.reload(); await sp.waitForFunction(() => window.__shotflow && window.__shotflow.ready, null, { timeout: 30000 }); await sp.evaluate(() => window.__shotflow.ready);
    assert.equal(await sp.locator('#partnerList input[data-n]:checked').count(), n - 1, 'remembered after a reload');
    await sp.click('summary:has-text("Partnerek")'); await sp.click('#partnersAll'); assert.equal(await sp.evaluate(() => window.__shotflow.config().partners.length), n);
    await sctx.close();
  });
  await check('Shot-flow page: team mode with the club crest, and the seasons can be ticked', async () => {
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const sp = await sctx.newPage(); await sp.goto(`${URL}/graphics/shotflow.html`);
    await sp.waitForFunction(() => window.__shotflow && window.__shotflow.ready, null, { timeout: 30000 }); await sp.evaluate(() => window.__shotflow.ready);
    await sp.selectOption('#mode', 'team'); await sp.waitForFunction(() => window.__shotflow.seasons().length === 2 && window.__shotflow.config().photoContain, null, { timeout: 15000 });
    assert.equal(await sp.locator('#seasons input').count(), 2, 'one tick per available season');
    const all = await sp.evaluate(() => ({ n: window.__shotflow.seasons().length, att: window.__shotflow.seasons().reduce((a, z) => a + z.att, 0), total: window.__shotflow.total() }));
    await sp.uncheck('#seasons input >> nth=0');
    const one = await sp.evaluate(() => ({ n: window.__shotflow.seasons().length, att: window.__shotflow.seasons().reduce((a, z) => a + z.att, 0), total: window.__shotflow.total(), ticks: window.__shotflow.ticks() }));
    assert.equal(one.n, 1); assert.ok(one.att < all.att && one.total < all.total && one.ticks.length === 1, JSON.stringify([all, one]));
    await sp.click('#noSeasons'); assert.ok((await sp.textContent('#warn')).includes('legalább egy'), 'asks for at least one season');
    await sp.click('#allSeasons'); assert.equal(await sp.evaluate(() => window.__shotflow.seasons().length), 2);
    await sctx.close();
  });

  // ───────────── owner round 2026-12-10 ─────────────
  await check('Keret: the hand changes are remembered per team and come back when the team is picked again (owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="roster-men"]');
    await page.click('#templateList button[data-id="roster-men"]'); await page.waitForSelector('#teamSel');
    await page.selectOption('#teamSel', 'falcokc'); await page.waitForTimeout(300);
    await page.evaluate(() => { (window.__studio.state.overrides['roster-men'] ||= {})['r0.name'] = { color: '#ff0000' }; window.__studio.render(); });
    await page.selectOption('#teamSel', 'kecskemet'); await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => window.__studio.state.overrides['roster-men']), {}, 'another team starts clean');
    await page.selectOption('#teamSel', 'falcokc'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__studio.state.overrides['roster-men']?.['r0.name']?.color), '#ff0000', 'the first team gets its changes back');
  });
  await check('Forma: a team change drops the hand-changed logo / badge options even when another graphic is open (owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="form-men"]');
    await page.click('#templateList button[data-id="form-men"]'); await page.waitForSelector('#teamSel');
    await page.selectOption('#teamSel', 'falcokc'); await page.waitForTimeout(300);
    await page.evaluate(() => { (window.__studio.state.overrides['form-men'] ||= {})['t0.g0.logo'] = { visible: false }; });
    await page.click('#templateList button[data-id="intro-men"]'); await page.waitForTimeout(300);
    await page.selectOption('#teamSel', 'kecskemet'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__studio.state.overrides['form-men']), undefined, 'the Forma changes of the old team are gone');
  });
  await check('Következik: an optional court + outline background can be ticked on (off by default, owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="nextmatch-men"]');
    await page.click('#templateList button[data-id="nextmatch-men"]'); await page.waitForSelector('#teamSel');
    await page.waitForFunction(() => window.__studio.report() && window.__studio.report().boxes);
    assert.equal(await page.evaluate(() => !!window.__studio.report().boxes.panel), false, 'transparent by default');
    await page.evaluate(() => { (window.__studio.state.overrides['nextmatch-men'] ||= {}).panel = { visible: true }; window.__studio.render(); });
    await page.waitForFunction(() => !!window.__studio.report().boxes.panel);
    const w = await page.evaluate(() => window.__studio.report().boxes.panel[2]); assert.ok(w > 300 && w < 600, `panel width ${w}`);
  });
  await check('Minitabella: renamed, content size and colour / edge colour per kind of text (owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="tiebreak-men"]');
    await page.click('#templateList button[data-id="tiebreak-men"]'); await page.waitForSelector('#tbSize');
    assert.ok((await page.textContent('#templateList button[data-id="tiebreak-men"]')).includes('Minitabella'));
    await page.fill('#tbSize', '80'); await page.dispatchEvent('#tbSize', 'change');
    await page.waitForFunction(() => window.__studio.state.overrides['tiebreak-men']?.__content?.scale === 0.8);
    await page.fill('.tbHex[data-k="name"][data-f="color"]', '#123456'); await page.dispatchEvent('.tbHex[data-k="name"][data-f="color"]', 'change');
    await page.fill('.tbHex[data-k="name"][data-f="outline"]', '#abcdef'); await page.dispatchEvent('.tbHex[data-k="name"][data-f="outline"]', 'change');
    await page.waitForFunction(() => window.__studio.current().values?.['r0.name']?.color === '#123456' && window.__studio.current().values['r0.name'].outline?.color === '#abcdef');
    // each kind of text has its OWN size (not the whole table scaled): the name only
    await page.fill('.tbSize[data-k="name"]', '40'); await page.dispatchEvent('.tbSize[data-k="name"]', 'change');
    await page.waitForFunction(() => window.__studio.current().values?.['r0.name']?.size === 40 && window.__studio.current().values?.['r1.name']?.size === 40);
    assert.equal(await page.evaluate(() => window.__studio.current().values['r0.wl'].size), undefined, 'the other kinds keep their own size');
    // owner rule: lines are measured against each other – different text sizes, ONE middle line (middle = baseline − 0.3715 × size)
    await page.fill('.tbSize[data-k="rank"]', '64'); await page.dispatchEvent('.tbSize[data-k="rank"]', 'change');
    await page.evaluate(() => { (window.__studio.state.overrides['tiebreak-men'] ||= {})['r0.wl'] = { size: 24 }; window.__studio.render(); });
    await page.waitForFunction(() => window.__studio.current().values?.['r0.rank']?.size === 64);
    const mids = await page.evaluate(async () => { const { TEMPLATES } = await import('./js/templates.js'), t = TEMPLATES.find(x => x.id === 'tiebreak-men'), v = window.__studio.current().values; return ['r0.rank', 'r0.name', 'r0.wl', 'r0.all'].map(id => { const el = t.elements.find(e => e.id === id), x = v[id]; return Math.round(((x.geom?.y ?? el.y) + (x.dy || 0) - 0.3715 * (x.size ?? el.size)) * 100) / 100; }); });
    assert.ok(mids.every(m => Math.abs(m - mids[0]) < 0.02), 'one middle line for all sizes: ' + JSON.stringify(mids));
    // a single field has its own colour-code boxes too
    await page.evaluate(() => { document.querySelector('#fields .field[data-id="r0.rank"] .hex')?.scrollIntoView?.(); });
    assert.ok(await page.locator('#fields .field[data-id="r0.rank"] input.hex').count(), 'colour code box on a field');
    assert.ok(await page.locator('#fields .field[data-id="r0.rank"] input.ohex').count(), 'edge colour box on a field');
  });
  await check('Coach photo: a photo scaled up beyond the panel can still be grabbed and moved by itself (owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="coach-men"]');
    await page.click('#templateList button[data-id="coach-men"]'); await page.waitForSelector('#coachPhoto');
    await page.setInputFiles('#coachPhoto', path.join(ROOT, 'tests/fixtures/img/extra-photo.jpg'));
    await page.waitForFunction(() => window.__studio.current().values?.photo?.src === 'upload/coachPhoto' && !!window.__studio.report().boxes.photo);
    await page.evaluate(() => { (window.__studio.state.overrides['coach-men'] ||= {}).photo = { scale: 2.5 }; window.__studio.render(); });
    await page.evaluate(() => { const c = document.getElementById('editMode'); if (!c.checked) c.click(); });
    await page.waitForSelector('.hit[data-id="photo"]');
    await page.evaluate(() => document.getElementById('canvas').scrollIntoView({ block: 'center' }));
    const hit = await page.evaluate(() => { // the middle of the part of the photo that is inside the canvas and the window (a scaled-up photo reaches far outside)
      const r = document.querySelector('.hit[data-id="photo"]').getBoundingClientRect(), c = document.getElementById('canvas').getBoundingClientRect();
      const x0 = Math.max(r.left, c.left, 0), x1 = Math.min(r.right, c.right, innerWidth), y0 = Math.max(r.top, c.top, 0), y1 = Math.min(r.bottom, c.bottom, innerHeight);
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; });
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.dataset?.id, [hit.x, hit.y]), 'photo', 'the photo, not the panel, is under the cursor');
    await page.mouse.move(hit.x, hit.y); await page.mouse.down(); await page.mouse.move(hit.x + 50, hit.y + 20, { steps: 5 }); await page.mouse.up();
    const o = await page.evaluate(() => window.__studio.state.overrides['coach-men']);
    assert.ok(o.photo.dx > 0 && !o.panel, JSON.stringify(o));
    await page.evaluate(() => { const c = document.getElementById('editMode'); if (c.checked) c.click(); });
  });

  await check('Minitabella: row height and the column widths can be enlarged and the panel grows with them (owner 2026-12-10)', async () => {
    await page.click('.league-toggle button[data-league="men"]'); await page.waitForSelector('#templateList button[data-id="tiebreak-men"]');
    await page.click('#templateList button[data-id="tiebreak-men"]'); await page.waitForSelector('.tbDim[data-k="row"]');
    await page.waitForFunction(() => !!window.__studio.report()?.boxes?.panel);
    const b0 = await page.evaluate(() => window.__studio.report().boxes.panel.slice());
    await page.fill('.tbDim[data-k="row"]', '120'); await page.dispatchEvent('.tbDim[data-k="row"]', 'change');
    await page.fill('.tbDim[data-k="colW"]', '190'); await page.dispatchEvent('.tbDim[data-k="colW"]', 'change');
    await page.waitForFunction(b => { const p = window.__studio.report().boxes.panel; return p[3] > b[3] + 40 && p[2] > b[2] + 40; }, b0);
    await page.fill('.tbDim[data-k="row"]', ''); await page.dispatchEvent('.tbDim[data-k="row"]', 'change');
    await page.fill('.tbDim[data-k="colW"]', ''); await page.dispatchEvent('.tbDim[data-k="colW"]', 'change');
    await page.waitForFunction(b => { const p = window.__studio.report().boxes.panel; return Math.abs(p[3] - b[3]) < 1 && Math.abs(p[2] - b[2]) < 1; }, b0);
  });

  await check('Own scoreboard (scoreboard.html): automatic from the feed, items switched to manual by the buttons, clock counts, OBS page shows the same state (owner 2026-12-11)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const bctx = await hermetic(await browser.newContext({ viewport: { width: 1400, height: 1500 } }));
    await bctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const bp = await bctx.newPage(); await bp.goto(`${URL}/graphics/scoreboard.html?game=whun_135563`);
    await bp.waitForFunction(() => document.body.dataset.ready === '1' && window.__scoreboard.S.feed, null, { timeout: 30000 });
    const auto = await bp.evaluate(() => window.__scoreboard.view());
    assert.ok(/^\d+$/.test(auto.home.score) && /^\d+$/.test(auto.away.score), 'automatic: the score comes from the feed ' + JSON.stringify(auto.home));
    await bp.click('.team[data-side=home] [data-d="3"]');
    const v1 = await bp.evaluate(() => window.__scoreboard.view());
    assert.equal(Number(v1.home.score), Number(auto.home.score) + 3, 'a +3 on an automatic score switches that item to manual, starting from the feed score');
    assert.equal(await bp.evaluate(() => window.__scoreboard.S.state.src.fouls), 'auto', 'the other items stay automatic');
    await bp.click('.team[data-side=away] .fPlus'); await bp.click('.team[data-side=away] .fPlus');
    assert.equal(await bp.evaluate(() => window.__scoreboard.view().away.fouls), (auto.away.fouls || 0) + 2);
    await bp.fill('#cm', '9'); await bp.fill('#cs', '25'); await bp.click('#setClock');
    assert.equal(await bp.evaluate(() => window.__scoreboard.view().clockText), '9:25');
    await bp.click('#toggle'); await bp.waitForTimeout(2200); await bp.click('#toggle');
    const t = await bp.evaluate(() => window.__scoreboard.view().clockText); assert.ok(['9:22', '9:23', '9:24'].includes(t), 'the clock counted down: ' + t);
    await bp.click('#s14'); assert.equal(await bp.evaluate(() => window.__scoreboard.view().shotText), '14');
    await bp.click('#periods button[data-p="6"]');
    assert.equal(await bp.evaluate(() => window.__scoreboard.view().periodText), 'OT2'); assert.equal(await bp.evaluate(() => window.__scoreboard.view().clockText), '5:00');
    const op = await bctx.newPage(); await op.goto(`${URL}/graphics/scoreboard-overlay.html?game=whun_135563`);
    await op.waitForFunction(() => document.body.dataset.ready === '1' && window.__scoreboard.view().periodText === 'OT2', null, { timeout: 15000 });
    assert.equal(await op.evaluate(() => window.__scoreboard.view().home.score), v1.home.score, 'the OBS page shows the saved manual score');
    const lit = await op.evaluate(() => { const d = document.getElementById('c').getContext('2d').getImageData(1600, 982, 1, 1).data; return d[3]; });
    assert.ok(lit > 200, 'the bar is drawn at its place');
    // the key travels by itself: the Élő grafikák page's button opens the scoreboard with the key and the game (owner 2026-12-11)
    const lp2 = await bctx.newPage(); await lp2.goto(`${URL}/graphics/live.html?token=sekret123`); await lp2.fill('#game', 'whun_135563'); await lp2.dispatchEvent('#game', 'change');
    await lp2.waitForFunction(() => /token=sekret123/.test(document.getElementById('sbOpen').href) && /game=whun_135563/.test(document.getElementById('sbOpen').href), null, { timeout: 5000 });
    const sp2 = await bctx.newPage(); await sp2.goto(`${URL}/graphics/scoreboard.html`); assert.equal(await sp2.inputValue('#token'), 'sekret123', 'the scoreboard page already knows the key of this browser');
    await bctx.close();
  });

  await check('Stream Dock keys: the dock is pointed at a game on the scoreboard page, a key press changes the manual score / clock, an automatic item refuses, the page shows the last key (owner 2026-12-19)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const dctx = await hermetic(await browser.newContext({ viewport: { width: 1400, height: 1500 } }));
    await dctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const dp = await dctx.newPage(); await dp.goto(`${URL}/graphics/scoreboard.html?game=whun_135563`);
    await dp.waitForFunction(() => document.body.dataset.ready === '1' && window.__scoreboard.S.feed, null, { timeout: 30000 });
    await dp.fill('#dockName', 'e2edock'); await dp.dispatchEvent('#dockName', 'change');
    await dp.click('#dockSet'); await dp.waitForFunction(() => /e2edock dock meccse: whun_135563/.test(document.getElementById('dockInfo').textContent), null, { timeout: 8000 });
    const act = async d => (await dp.request.get(`${URL}/scoreboard-action?dock=e2edock&do=${d}`));
    await dp.click('#allAuto'); await dp.waitForFunction(() => window.__scoreboard.S.state.src.score === 'auto'); // an earlier check may have left this game on manual
    const refused = await act('home-plus2'); assert.equal(refused.status(), 409, 'an automatic score is not changed by a key'); assert.match((await refused.json()).msg, /KÉZIRE/);
    await dp.click('#allManual'); await dp.waitForFunction(() => window.__scoreboard.S.state.src.score === 'manual');
    const base = Number(await dp.evaluate(() => window.__scoreboard.view().home.score));
    assert.equal((await act('home-plus2')).status(), 200);
    await dp.waitForFunction(b => Number(window.__scoreboard.view().home.score) === b + 2, base, { timeout: 8000 });
    assert.equal((await act('clock-toggle')).status(), 200); await dp.waitForFunction(() => window.__scoreboard.S.state.clock.running === true, null, { timeout: 8000 });
    await dp.waitForFunction(() => /clock-toggle – rendben/.test(document.getElementById('dockInfo').textContent), null, { timeout: 8000 });
    assert.equal((await dp.request.get(`${URL}/scoreboard-action?dock=nobody&do=home-plus1`)).status(), 409, 'a dock without a game refuses');
    await dctx.close();
  });
  await check('Own scoreboard on a phone: the phone layout comes by itself, minus needs a second tap, the desktop switch works and is remembered (owner 2026-12-11)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const mctx = await hermetic(await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }));
    await mctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const mp = await mctx.newPage(); await mp.goto(`${URL}/graphics/scoreboard.html?game=whun_135563`);
    await mp.waitForFunction(() => document.body.dataset.ready === '1' && window.__scoreboard.S.feed, null, { timeout: 30000 });
    assert.equal(await mp.evaluate(() => document.body.classList.contains('m')), true, 'a narrow screen gets the phone layout by itself');
    assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll');
    assert.ok(await mp.evaluate(() => document.getElementById('toggle').getBoundingClientRect().height) >= 48, 'big start / stop button');
    assert.equal(await mp.isVisible('#obsRow'), false, 'the setup part is folded away'); await mp.tap('#gear'); assert.equal(await mp.isVisible('#obsRow'), true, 'the gear opens it'); await mp.tap('#gear');
    const score = () => mp.evaluate(() => window.__scoreboard.view().home.score);
    const s0 = Number(await score()); await mp.tap('.team[data-side=home] [data-d="2"]'); assert.equal(Number(await score()), s0 + 2, 'plus works at once');
    await mp.tap('.team[data-side=home] [data-d="-1"]'); assert.equal(Number(await score()), s0 + 2, 'the first tap on a minus button only arms it');
    await mp.tap('.team[data-side=home] [data-d="-1"]'); assert.equal(Number(await score()), s0 + 1, 'the second tap subtracts');
    await mp.tap('#viewSw'); assert.equal(await mp.evaluate(() => document.body.classList.contains('m')), false, 'the desktop switch works');
    await mp.reload(); await mp.waitForFunction(() => document.body.dataset.ready === '1');
    assert.equal(await mp.evaluate(() => document.body.classList.contains('m')), false, 'and is remembered');
    await mctx.close();
  });

  await check('Statisztika (box score): commentators see it but have no options, the admin has the colours; the colours of the players on the floor / the others are the owner\'s; the overlay draws it (owner 2026-12-11)', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    const xctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    await xctx.route(isLive, route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cp = await xctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.fill('#game', 'whun_135563'); await cp.dispatchEvent('#game', 'change');
    await cp.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent));
    assert.equal(await cp.locator('.onairBtn[data-g="livebox"]').count(), 1, 'Statisztika is visible for a commentator (owner 2026-12-12)');
    await cp.click('.onairBtn[data-g="livebox"]'); await cp.waitForSelector('#opts .hint', { state: 'attached' }); assert.equal(await cp.locator('#bxOn, #bxShadow, .bxReset').count(), 0, 'a commentator only picks the game and copies the link: no colour options');
    const ap = await xctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defaultLook');
    await ap.fill('#game', 'whun_135563'); await ap.dispatchEvent('#game', 'change');
    await ap.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="livebox"]:not([disabled])'));
    await ap.click('.onairBtn[data-g="livebox"]'); await ap.waitForSelector('#bxOn');
    assert.equal(await ap.inputValue('#bxOnHex'), '#ffffff'); assert.equal(await ap.inputValue('#bxOffHex'), '#37b3fd');
    const cfg = f => ap.waitForFunction(async f => { const j = await (await fetch('../live-config?admin=e2e-admin-key', { cache: 'no-store' })).json(); return new Function('b', 'return ' + f)(j.boxStyle); }, f, { timeout: 15000 });
    await ap.fill('#bxOffHex', 'ff00ff'); await ap.fill('#bxOnHex', '#ffc929'); await cfg("b.on === '#ffc929' && b.off === '#ff00ff'");
    const ov = await xctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=whun_135563`);
    await ov.waitForFunction(() => window.__overlay.drawn().startsWith('livebox'), null, { timeout: 30000 });
    await ov.waitForFunction(() => { const c = document.getElementById('c').getContext('2d').getImageData(0, 0, 1300, 960).data; let gold = 0, pink = 0; for (let i = 0; i < c.length; i += 4) { if (c[i + 3] > 200 && c[i] > 240 && c[i + 1] > 180 && c[i + 1] < 215 && c[i + 2] < 70) gold++; if (c[i + 3] > 200 && c[i] > 240 && c[i + 1] < 40 && c[i + 2] > 240) pink++; } return gold > 100 && pink > 100; }, null, { timeout: 20000 });
    // ETO Basket is the host (large score bug): the Statisztika keeps out of the bug's zone (owner 2026-12-31)
    const inZone = await ov.evaluate(() => { const c = document.getElementById('c').getContext('2d'), d = c.getImageData(1200, 925, 720, 155).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
    assert.equal(inZone, 0, 'nothing of the box is drawn in the large score bug zone');
    await ap.fill('#bxShadowHex', 'ff0000'); await ap.fill('#bxHeadHex', '00ff00'); await ap.fill('#bxLineHex', '123456'); await cfg("b.shadow === '#ff0000' && b.head === '#00ff00' && b.line === '#123456'");
    await ap.click('#opts .bxReset'); await cfg("!b.on && !b.off && !b.shadow && !b.head && !b.line");
    await xctx.close();
  });

  await check('Three leaders: hex fields, text shadow colour / thickness and round photos are admin options (owner 2026-12-12)', async () => {
    const lctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'); await lctx.route(u => u.pathname === '/live', route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const open = async (url) => { const pg = await lctx.newPage(); await pg.goto(url); await pg.fill('#game', 'whun_135563'); await pg.dispatchEvent('#game', 'change'); await pg.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="liveleaders"]:not([disabled])')); await pg.click('.onairBtn[data-g="liveleaders"]'); await pg.waitForSelector('.lColor'); return pg; };
    const cp = await open(`${URL}/graphics/live.html`);
    assert.equal(await cp.locator('.lColorHex, #lRound, #lTextShadow').count(), 0, 'a commentator has none of the new options');
    const ap = await open(`${URL}/graphics/live.html?admin=e2e-admin-key`);
    await ap.fill('.lColorHex[data-k="shadow"]', 'ff0000'); await ap.check('#lRound');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_135563', { cache: 'no-store' })).json(); return j.state.leaderRound === true && j.state.leaderColors?.shadow === '#ff0000'; }, null, { timeout: 15000 });
    await lctx.close();
  });

  await check('Court centre logo: the owner switches the Tippmix logo in the centre circle on (opacity, white circle) for every live graphic; commentators have no control (owner 2026-12-12)', async () => {
    const cctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'); await cctx.route(u => u.pathname === '/live', route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cfg = () => cctx.request.get(`${URL}/live-config`).then(r => r.json());
    assert.equal((await cctx.request.post(`${URL}/live-config`, { data: { courtLogo: { on: true } } })).status(), 403, 'a commentator cannot set it');
    const cp = await cctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.waitForSelector('#defaultsBox', { state: 'attached' });
    assert.equal(await cp.locator('#courtOn').count(), 0, 'no control on the commentators\' page');
    const ap = await cctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#courtOn');
    await ap.check('#courtWhite'); await ap.check('#courtOn');
    for (let i = 0; i < 40 && !((await cfg()).courtLogo.on && (await cfg()).courtLogo.white); i++) await new Promise(r => setTimeout(r, 250));
    assert.deepEqual((await cfg()).courtLogo, { on: true, opacity: 60, white: true });
    await cctx.request.post(`${URL}/live-state?game=whun_135563`, { data: { state: { graphic: 'liveteam' } } });
    const ov = await cctx.newPage(); await ov.goto(`${URL}/graphics/overlay.html?game=whun_135563`);
    await ov.waitForFunction(() => window.__overlay.drawn().startsWith('liveteam'), null, { timeout: 30000 });
    await ov.waitForFunction(() => { const d = document.getElementById('c').getContext('2d').getImageData(480, 240, 270, 620).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235 && d[i + 3] > 200) n++; return n > 5000; }, null, { timeout: 20000 }); // the white disc of the centre circle
    await ap.uncheck('#courtOn'); for (let i = 0; i < 40 && (await cfg()).courtLogo.on; i++) await new Promise(r => setTimeout(r, 250));
    await cctx.close();
  });

  await check('Owner defaults for every graphic\'s look options: a new game starts from them, a change for one game stays with that game (owner 2026-12-12)', async () => {
    const dctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'); await dctx.route(u => u.pathname === '/live', route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const cfg = () => dctx.request.get(`${URL}/live-config`).then(r => r.json()), st = () => dctx.request.get(`${URL}/live-state?game=whun_990001`).then(r => r.json());
    const ap = await dctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('#defEdit');
    await ap.click('#defEdit'); await ap.waitForSelector('#defView'); await ap.selectOption('#defView', 'liveleaders'); await ap.waitForSelector('#lRound', { state: 'attached' });
    await ap.check('#lRound');
    for (let i = 0; i < 40 && !(await cfg()).optDefaults.leaderRound; i++) await new Promise(r => setTimeout(r, 250));
    assert.equal((await cfg()).optDefaults.leaderRound, true, 'saved as the owner default'); assert.equal((await st()).rev ?? 0, 0, 'nothing was put on air for the game while editing the defaults');
    await ap.click('#defDone');
    await ap.fill('#game', 'whun_990001'); await ap.dispatchEvent('#game', 'change');
    await ap.waitForFunction(() => /90–48/.test(document.getElementById('gameInfo').textContent) && document.querySelector('.onairBtn[data-g="liveleaders"]:not([disabled])'));
    await ap.click('.onairBtn[data-g="liveleaders"]'); await ap.waitForSelector('#lRound', { state: 'attached' });
    assert.equal(await ap.isChecked('#lRound'), true, 'a game nobody touched starts from the default');
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_990001', { cache: 'no-store' })).json(); return j.state.graphic === 'liveleaders' && j.state.leaderRound === true; }, null, { timeout: 15000 });
    await ap.uncheck('#lRound'); // only for this game
    await ap.waitForFunction(async () => { const j = await (await fetch('../live-state?game=whun_990001', { cache: 'no-store' })).json(); return j.state.leaderRound !== true; }, null, { timeout: 15000 });
    assert.equal((await cfg()).optDefaults.leaderRound, true, 'the owner default is untouched by a game\'s change');
    await dctx.close();
  });

  await check('Referee change alert: the admin link shows a change of an already known referee (the loaded game in red), the commentators see nothing, "Rendben" removes it for good (owner 2026-12-13)', async () => {
    const rctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8'); await rctx.route(u => u.pathname === '/live', route => route.fulfill({ status: 200, contentType: 'text/plain', body: feed }));
    const at = new Date(FIXED_NOW).toISOString();
    await rctx.route(u => u.pathname === '/referee-changes', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ updated_at: at, changes: [
      { id: `whun_135563|referees|${at}`, game: 'whun_135563', league: 'women', url: 'x', home: 'ETO', away: 'Cegléd', kind: 'referees', at, old: ['Egy E.', 'Kiss P.', 'Három H.'], new: ['Egy E.', 'Nagy B.', 'Három H.'], removed: ['Kiss P.'], added: ['Nagy B.'] },
      { id: `hun_1|referees|${at}`, game: 'hun_1', league: 'men', url: 'y', home: 'DVTK', away: 'Vasas', kind: 'referees', at, old: ['A'], new: ['B'], removed: ['A'], added: ['B'] }] }) }));
    const ap = await rctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`);
    await ap.waitForFunction(() => document.querySelectorAll('#refAlert .ra').length === 2, null, { timeout: 15000 });
    assert.match(await ap.locator('#refAlert').innerText(), /Kiss P\. helyett Nagy B\./); assert.match(await ap.locator('#refAlert').innerText(), /A helyett B/);
    await ap.fill('#game', 'whun_135563'); await ap.dispatchEvent('#game', 'change');
    await ap.waitForFunction(() => document.querySelector('#refAlert .ra.cur') && /ez a betöltött meccs/.test(document.querySelector('#refAlert .ra.cur').innerText), null, { timeout: 15000 });
    await ap.click('#refAlert .ra.cur .refOk'); await ap.waitForFunction(() => document.querySelectorAll('#refAlert .ra').length === 1);
    await ap.reload(); await ap.waitForFunction(() => document.querySelectorAll('#refAlert .ra').length === 1 && /DVTK/.test(document.getElementById('refAlert').innerText), null, { timeout: 15000 });
    const cctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } })); await cctx.route(u => u.pathname === '/referee-changes', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ changes: [{ id: 'z', game: 'hun_1', home: 'A', away: 'B', kind: 'referees', at, removed: ['A'], added: ['B'] }] }) }));
    const cp = await cctx.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.waitForSelector('#onair .onairBtn', { state: 'attached' }); await cp.waitForTimeout(1500);
    assert.equal(await cp.locator('#refAlert .ra').count(), 0, 'the commentators see no alert');
    await rctx.close(); await cctx.close();
  });

  await check('The owner hides a graphic from the commentators\' page (default: Pálya hidden, Statisztika visible); the admin link still sees all (owner 2026-12-12)', async () => {
    const hctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const cfg = () => hctx.request.get(`${URL}/live-config`).then(r => r.json());
    assert.deepEqual((await cfg()).hiddenG, ['livecourt']);
    assert.equal((await hctx.request.post(`${URL}/live-config`, { data: { hiddenG: [] } })).status(), 403, 'a commentator cannot change it');
    const cctx2 = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } })), cp = await cctx2.newPage(); await cp.goto(`${URL}/graphics/live.html`); await cp.waitForSelector('.onairBtn[data-g="livebox"]', { state: 'attached' });
    await cp.waitForFunction(() => !document.querySelector('.onairBtn[data-g="livecourt"]'), null, { timeout: 15000 });
    const ap = await hctx.newPage(); await ap.goto(`${URL}/graphics/live.html?admin=e2e-admin-key`); await ap.waitForSelector('.gVis[value="livecourt"]', { state: 'attached' });
    assert.equal(await ap.isChecked('.gVis[value="livecourt"]'), false); assert.equal(await ap.isChecked('.gVis[value="livebox"]'), true);
    assert.ok(await ap.locator('.onairBtn[data-g="livecourt"]').count() === 1, 'the admin still sees Pálya');
    await ap.check('.gVis[value="livecourt"]'); await ap.uncheck('.gVis[value="livebox"]');
    for (let i = 0; i < 40 && !((await cfg()).hiddenG.includes('livebox') && !(await cfg()).hiddenG.includes('livecourt')); i++) await new Promise(r => setTimeout(r, 250));
    const cp2 = await cctx2.newPage(); await cp2.goto(`${URL}/graphics/live.html`); await cp2.waitForSelector('.onairBtn[data-g="liveteam"]', { state: 'attached' });
    await cp2.waitForFunction(() => !document.querySelector('.onairBtn[data-g="livebox"]') && document.querySelector('.onairBtn[data-g="livecourt"]'), null, { timeout: 15000 });
    await ap.uncheck('.gVis[value="livecourt"]'); await ap.check('.gVis[value="livebox"]'); for (let i = 0; i < 40 && (await cfg()).hiddenG.includes('livebox'); i++) await new Promise(r => setTimeout(r, 250));
    await hctx.close(); await cctx2.close();
  });

  await check('Fact-sheet page (story.html): tick finished games → one Hungarian sheet each, copy-all enabled', async () => {
    const sctx = await hermetic(await browser.newContext({ viewport: { width: 1500, height: 1000 } }));
    const feedText = readFileSync(path.join(ROOT, 'tests/fixtures/live/whun_135563.full.txt'), 'utf8');
    await sctx.route(u => u.pathname === '/live', r => r.fulfill({ contentType: 'text/plain; charset=utf-8', body: feedText }));
    const sp = await sctx.newPage(); await sp.goto(`${URL}/graphics/story.html`);
    await sp.locator('#gameList input[type=checkbox]').first().waitFor();
    await sp.locator('#gameList input[type=checkbox]').nth(0).check(); await sp.locator('#gameList input[type=checkbox]').nth(1).check();
    await sp.click('#make');
    await sp.waitForFunction(() => document.querySelectorAll('#out .sheet').length === 2 && /^Kész:/.test(document.getElementById('status').textContent), null, { timeout: 20000 });
    const txt = await sp.locator('#out .sheet pre').first().textContent();
    if (!(await sp.locator('#out .sheet .sb .sc b').first().innerText()).trim() || !(await sp.locator('#out .sheet .cmp').count())) throw new Error('visual cards missing');
    if (!/NEGYEDRŐL NEGYEDRE/.test(txt) || /NaN|undefined/.test(txt)) throw new Error('bad sheet: ' + txt.slice(0, 200));
    if (await sp.locator('#copyAll').isDisabled()) throw new Error('copy-all stays disabled: ' + await sp.locator('#status').innerText() + ' / ' + (await sp.locator('#out').innerText()).slice(0, 300));
    await sp.check('input[name=view][value=plain]');
    if (!(await sp.locator('#out .sheet pre.plain').first().isVisible()) || await sp.locator('#out .sheet .view').first().isVisible()) throw new Error('plain view switch broken');
    await sp.check('input[name=view][value=cards]');
    if (!(await sp.locator('#out .sheet .view').first().isVisible())) throw new Error('card view switch broken');
    const [dl] = await Promise.all([sp.waitForEvent('download'), sp.click('#dlAll')]);
    if (!/^[A-Za-z0-9+_-]+_[A-Za-z0-9+_-]+\.txt$/.test(dl.suggestedFilename()) || /^meccs-/.test(dl.suggestedFilename())) throw new Error('file name has no matchups: ' + dl.suggestedFilename());
    await sctx.close();
  });

  await check('Post-game pack page (postgame.html): finished games listed, three graphics ticked, make needs a tick', async () => {
    const pctx = await hermetic(await browser.newContext({ viewport: { width: 1300, height: 900 } }));
    const pp = await pctx.newPage(); await pp.goto(`${URL}/graphics/postgame.html`);
    await pp.locator('#gameList input[type=checkbox]').first().waitFor();
    if ((await pp.locator('#gfx input').count()) !== 3) throw new Error('expected 3 graphics');
    await pp.click('#make');
    if (!/Jelölj ki/.test(await pp.locator('#status').innerText())) throw new Error('make without a tick must ask for one');
    await pp.check('input[name=lg][value=women]'); await pp.locator('#gameList input[type=checkbox]').first().waitFor();
    await pctx.close();
  });

  await check('Control page (live.html): "Kép mentése (PNG)" has the three post-game graphics and asks for a game first (owner 2026-12-31)', async () => {
    const lctx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    const lp = await lctx.newPage(); await lp.goto(`${URL}/graphics/live.html`);
    await lp.locator('#pngBtns button').first().waitFor();
    if ((await lp.locator('#pngBtns button').count()) !== 3) throw new Error('expected 3 PNG buttons');
    await lp.click('#pngBtns button >> nth=0');
    if (!/Előbb tölts be/.test(await lp.locator('#pngMsg').innerText())) throw new Error('without a game the button must ask for one');
    await lctx.close();
  });

  await check('Magyar Kupa – ágrajz (owner 2026-12-31): both leagues draw the bracket in the cup tab, the quarter-final cards are filled, later rounds stay empty until a result is entered', async () => {
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1000 } }));
    for (const lg of ['men', 'women']) await kctx.route(new RegExp(`/data/magyar_kupa_${lg}\\.json`), r => r.fulfill({ contentType: 'application/json', body: readFileSync(path.join(ROOT, DATA_DIR, `magyar_kupa_${lg}.json`)) }));
    const kp = await kctx.newPage(); await kp.goto(`${URL}/graphics/index.html`); await kp.waitForSelector('#templateList button');
    await kp.click('#cupTab'); await kp.waitForSelector('#templateList button[data-id="cupbracket-men"]');
    for (const lg of ['men', 'women']) {
      if (lg === 'women') await kp.click('[data-cuplg="women"]');
      await kp.click(`#templateList button[data-id="cupbracket-${lg}"]`);
      await kp.waitForFunction(() => window.__studio.current().values?.['q0.name']?.text);
      const v = await kp.evaluate(() => { const x = window.__studio.current().values; return { q: [0, 1, 2, 3, 4, 5, 6, 7].map(i => x[`q${i}.name`].text), s0: x['s0.name'].text, w: x['w.name'].text }; });
      assert.ok(v.q.every(Boolean), `${lg}: eight quarter-final cards ${v.q}`); assert.equal(v.s0, ''); assert.equal(v.w, '');
    }
    // Enter in a team name field = a second line (owner 2026-12-31): the field is a textarea and the typed line break reaches the graphic
    const ta = kp.locator('.field[data-id="q1.name"] textarea.txt'); await ta.waitFor();
    await ta.fill('NHSZ-SZOLNOKI\nOLAJBÁNYÁSZ'); await ta.dispatchEvent('change');
    await kp.waitForFunction(() => /\n/.test(window.__studio.current().values['q1.name']?.text || ''), null, { timeout: 15000 });
    await kctx.close();
  });

  await check('Magyar Kupa tab (owner 2026-12-26): its own entity – league inside, round + pairing, the team of the pairing; the cup graphics are only there; NB I/A keeps its own picks', async () => {
    const kctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1000 } }));
    for (const lg of ['men', 'women']) await kctx.route(new RegExp(`/data/magyar_kupa_(winners_)?${lg}\\.json`), r => r.fulfill({ contentType: 'application/json', body: readFileSync(path.join(ROOT, DATA_DIR, r.request().url().split('/data/')[1].split('?')[0])) }));
    const kp = await kctx.newPage(); await kp.goto(`${URL}/graphics/index.html`); await kp.waitForSelector('#templateList button');
    await kp.click('#cupTab'); await kp.waitForSelector('#cupPair');
    const ids = await kp.$$eval('#templateList button', bs => bs.map(b => b.dataset.id));
    assert.deepEqual(ids.slice(0, 5), ['cupdraw-men', 'cupwin-men', 'cupqual-men', 'cupbracket-men', 'cupintro-men']); assert.ok(!ids.includes('intro-men'), 'the cup tab has its own Intro'); assert.ok(ids.includes('cupintro-men') && ids.includes('h2h-men') && !ids.includes('livestat-men') && ids.includes('liveteam-men'), ids.join());
    assert.match(await kp.textContent('#cupPair'), /Falco.*Szolnok/);
    await kp.click('[data-cuplg="women"]'); await kp.waitForFunction(() => document.querySelector('[data-cuplg="women"].on'));
    assert.match(await kp.textContent('#templateList button[data-id="cupdraw-women"]'), /Magyar Kupa/);
    assert.equal(await kp.$$eval('#cupPair option', o => o.length), 4); assert.equal(await kp.$eval('#teamSel', e => e.value), 'sopronbasket');
    assert.match(await kp.textContent('#prevSel'), /Sopron Basket 106–64 BEAC Újbuda/, 'the pairing\'s earlier meeting of the season is offered (owner 2026-12-26)');
    assert.match(await kp.textContent('#templateList button[data-id="liveteam-women"]'), /Eddigi meccs – csapatok összevetése/); assert.match(await kp.textContent('#templateList button[data-id="liveleaders-women"]'), /Eddigi meccs – három vezető/); assert.match(await kp.textContent('#templateList button[data-id="livebox-women"]'), /Eddigi meccs – Statisztika/);
    await kp.click('#templateList button[data-id="cupdraw-women"]'); await kp.waitForSelector('#cdRound');
    assert.match(await kp.textContent('#cdRound'), /Negyeddöntő \(4 párosítás\)/);
    const vals = await kp.evaluate(() => { const v = window.__studio.current().values; return ['r0.hname', 'r0.aname', 'r3.hname', 'r0.hseed', 'round', 'window'].map(k => v[k]?.text); });
    assert.deepEqual(vals, ['SOPRON BASKET', 'BEAC ÚJBUDA', 'DVTK HUNTHERM', '1', 'NEGYEDDÖNTŐ', '2027.01.15-17.']);
    assert.match(await kp.textContent('#notices'), /nincs megadva/);
    await kp.selectOption('#cupPair', { index: 1 }); await kp.waitForFunction(() => /Csata/.test(document.getElementById('teamSel').textContent));
    assert.equal(await kp.$eval('#teamSel', e => e.value), 'csatattk'); assert.equal(await kp.$$eval('#teamSel option', o => o.length), 2, 'only the two teams of the pairing');
    await kp.click('#templateList button[data-id="h2h-women"]'); await kp.waitForFunction(() => window.__studio.current().values?.panel?.stroke === '#5f4991');
    await kp.fill('#cupBorderHex', '#ffaa00'); await kp.dispatchEvent('#cupBorderHex', 'change'); await kp.waitForFunction(() => window.__studio.current().values?.panel?.stroke === '#ffaa00');
    await kp.click('#cupBorderReset'); await kp.waitForFunction(() => window.__studio.current().values?.panel?.stroke === '#5f4991');
    await kp.click('#templateList button[data-id="cupintro-women"]'); await kp.waitForFunction(() => /^Magyar Kupa - Negyeddöntő - 2027\.01\.15-17\.$/.test(window.__studio.current().values?.round?.text || ''));
    await kp.click('[data-cuplg="men"]'); await kp.waitForFunction(() => document.querySelector('[data-cuplg="men"].on'));
    await kp.click('#templateList button[data-id="cupwin-men"]'); await kp.waitForFunction(() => window.__studio.current().values?.['r0.name']?.text === 'Szolnoki Olajbányász');
    await kp.click('.league-toggle button[data-league="women"]'); await kp.waitForSelector('#matchSel');
    assert.ok(!(await kp.$$eval('#templateList button', bs => bs.some(b => /^cup/.test(b.dataset.id)))), 'back in NB I/A: no cup graphic');
    assert.notEqual(await kp.$eval('#matchSel', e => e.value), '__custom', 'the cup pairing did not leak into the NB I/A match');
    await kctx.close();
  });

  // Youth Final Eight All Star five + MVP (owner 2026-12-30): the studio graphics with a season chooser, and the real-time OBS page (allstar.html)
  await check('youth All Star + MVP (studio): the five and the MVP of the chosen season, the medal teams keep a place, the MVP only from the final', async () => {
    const yctx = await hermetic(await browser.newContext({ viewport: { width: 1600, height: 1000 } }));
    const yp = await yctx.newPage();
    await yp.goto(`${URL}/graphics/index.html?youth=1&ydata=../tests/fixtures/youth/x2526/`);
    await yp.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
    await yp.click('[data-comp=whunu16]');
    await yp.waitForSelector('#templateList button[data-id="allstar-women"]', { timeout: 30000 });
    await yp.click('#templateList button[data-id="allstar-women"]');
    await yp.waitForSelector('#seasonSel');
    const names = () => yp.evaluate(() => [0, 1, 2, 3, 4].map(i => window.__studio.current().values?.[`r${i}.name`]?.text));
    await yp.waitForFunction(() => window.__studio.current().values?.['r0.name']?.text);
    const a = await names();
    assert.equal(a.length, 5); assert.ok(a.includes('Halasy Enikő'), `Csata (a medal team) has a place: ${a}`);
    assert.deepEqual(await yp.$$eval('#seasonSel option', o => o.map(x => x.textContent)), ['2025/26', '2024/25'], 'the past two seasons, newest first');
    assert.deepEqual(await yp.evaluate(() => [0, 1, 2, 3, 4].map(i => window.__studio.current().values?.[`r${i}.tag`]?.text)).then(t => t.filter(x => x === 'ÉRMES CSAPAT').length), 3, 'three fixed places');
    await yp.selectOption('#seasonSel', 'x2425');
    await yp.waitForFunction(() => window.__studio.current().values?.['r0.name']?.text === 'MARA JÚLIA ESZTER' || window.__studio.current().values?.['r0.name']?.text === 'Mara Júlia Eszter');
    assert.ok((await names()).includes('Hölzl-Szabó Emília'), 'the other year, its own medal-team place');
    await yp.click('#templateList button[data-id="mvp-women"]');
    await yp.waitForSelector('#seasonSel');
    await yp.waitForFunction(() => /Mara/.test(window.__studio.current().values?.name?.text || ''));
    assert.equal(await yp.evaluate(() => window.__studio.current().values.val.text), '33');
    await yp.selectOption('#seasonSel', 'x2526');
    await yp.waitForFunction(() => /Székely/.test(window.__studio.current().values?.name?.text || ''));
    assert.equal(await yp.evaluate(() => window.__studio.current().values.val.text), '19');
    // the OBS page link with the remembered partner-strip option (owner 2026-12-31)
    assert.match(await yp.inputValue('#asObsLink'), /allstar\.html\?comp=whunu16&show=mvp&token=/); assert.ok(!/strip=1/.test(await yp.inputValue('#asObsLink')));
    await yp.check('#asObsStrip'); assert.match(await yp.inputValue('#asObsLink'), /&strip=1&/);
    await yp.reload(); await yp.waitForSelector('body[data-ready="1"]', { timeout: 30000 }); await yp.click('[data-comp=whunu16]'); await yp.click('#templateList button[data-id="allstar-women"]'); await yp.waitForSelector('#asObsStrip');
    assert.equal(await yp.isChecked('#asObsStrip'), true, 'the tick is remembered');
    await yctx.close();
  });
  await check('youth All Star + MVP (OBS page allstar.html): real time from the feeds of the final, a stored past season, never an error on air', async () => {
    const feed = readFileSync(path.join(ROOT, 'tests/fixtures/youth/feed_whunu16_132441.full.txt'), 'utf8');
    const octx = await hermetic(await browser.newContext({ viewport: { width: 1920, height: 1080 } }));
    let asked = [];
    await octx.route(isLive, route => { const g = new globalThis.URL(route.request().url()).searchParams.get('game'); asked.push(g); return g === 'whunu16_132441' ? route.fulfill({ status: 200, contentType: 'text/plain', body: feed }) : route.fulfill({ status: 404, body: 'none' }); });
    await octx.route(u => u.pathname === '/mkosz', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"names":{}}' }));
    const base = `${URL}/graphics/allstar.html?comp=whunu16&ydata=../tests/fixtures/youth/x2526/&refresh=2`;
    const op = await octx.newPage(); const errs = []; op.on('pageerror', e => errs.push(e.message));
    await op.goto(`${base}&show=mvp&today=2026-05-24`);
    await op.waitForFunction(() => window.__allstar?.draws() > 0, null, { timeout: 30000 });
    let s = await op.evaluate(() => { const x = window.__allstar.summary(); return { mvp: x.mvp?.player.name, val: x.mvp?.val, fin: x.mvp?.final, started: x.games.started, total: x.games.total }; });
    assert.deepEqual(s, { mvp: 'Székely Lia', val: 19, fin: true, started: 1, total: 12 }, 'only the final has a feed: its MVP, 1 of 12 games');
    assert.ok(asked.includes('whunu16_132439') && asked.includes('whunu16_132441'), 'every game of the final day is asked');
    const px = await op.evaluate(() => { const c = document.getElementById('c'); const d = c.getContext('2d').getImageData(0, 0, 1920, 1080).data; let a = 0; for (let i = 3; i < d.length; i += 4000) if (d[i] > 0) a++; return a; });
    assert.ok(px > 200, 'something is drawn on the transparent canvas');
    asked = [];
    await op.waitForTimeout(2600);
    assert.ok(!asked.includes('whunu16_132441'), 'a finished game is never asked again');
    await op.close(); // (its own polling would fill the list below)
    // the day before the final: nothing of the final day is asked yet
    asked = []; const earlier = await octx.newPage(); await earlier.goto(`${base}&show=allstar&today=2026-05-21`); await earlier.waitForFunction(() => document.body.dataset.ready === '1'); await earlier.waitForTimeout(1500);
    assert.equal(asked.length, 0, 'games of later days are not asked');
    // a stored past season, the All Star five
    const st = await octx.newPage(); await st.goto(`${base}&show=allstar&season=x2425`);
    await st.waitForFunction(() => window.__allstar?.draws() > 0, null, { timeout: 30000 });
    const five = await st.evaluate(() => window.__allstar.summary().five.map(r => r.player.name));
    assert.equal(five.length, 5); assert.ok(five.includes('Hölzl-Szabó Emília'), `${five}`);
    // the partner strip is an option of the link (owner 2026-12-31): more is drawn with &strip=1
    const alpha = async url => { const pg = await octx.newPage(); await pg.goto(url); await pg.waitForFunction(() => window.__allstar?.draws() > 0, null, { timeout: 30000 }); await pg.waitForTimeout(800); const n = await pg.evaluate(() => { const d = document.getElementById('c').getContext('2d').getImageData(0, 0, 1920, 1080).data; let a = 0; for (let i = 3; i < d.length; i += 40) if (d[i] > 0) a++; return a; }); await pg.close(); return n; };
    const plain = await alpha(`${base}&show=allstar&season=x2425`), withStrip = await alpha(`${base}&show=allstar&season=x2425&strip=1`);
    assert.ok(withStrip > plain, `the strip adds pixels (${plain} -> ${withStrip})`);
    assert.deepEqual(errs, [], 'no page errors');
    await octx.close();
  });

} finally {
  await browser.close();
  server.kill();
}
if (listOnly) { console.log(JSON.stringify(names)); process.exit(0); }
for (const r of results) console.log(r.join(' | '));
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - failed}/${results.length} passed`);
writeFileSync(path.join(out, 'summary.json'), JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
