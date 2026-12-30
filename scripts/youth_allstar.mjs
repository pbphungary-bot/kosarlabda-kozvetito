#!/usr/bin/env node
// Youth Final Eight: the per-player VAL of every game of the A final, for the All Star five and the MVP (owner 2026-12-30: "the past 2 years MVP and All Star teams, where I can choose the year").
// Reads the games of each season's final from data/youth_history_<code>.json (`finalGames`, the Döntő page in bracket order; the current season from data/youth_<code>.json), names the rounds with the
// studio's own graphics/js/youth-data.js, fetches the netcasting box score of each game (polite: one request every 1.5 s, a finished game stored once is never asked again) and decodes it with the
// studio's own graphics/js/live.js, so the VAL is exactly the one the live graphics show. Output data/youth_allstar_<code>.json: { code, label, seasons: { x2526: { label, games: [record] } } } (records: youth-allstar.js).
// Usage: node scripts/youth_allstar.mjs [--only <code>] [--out <dir>] [--keep 2]   (the latest `keep` seasons with a final + the current season when its final has begun)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeFeed, parseGame, needsOfficialNames } from '../graphics/js/live.js';
import { finalGames } from '../graphics/js/youth-data.js';
import { recordFromGame } from '../graphics/js/youth-allstar.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(ROOT, 'data')), ONLY = arg('--only', null), KEEP = Number(arg('--keep', 2));
const readJson = f => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FEED = code => `https://netcasting4.webpont.com/storage/full${code}.html`;
const label = k => `20${k.slice(1, 3)}/${k.slice(3, 5)}`;

const PLAYER_LINK = /<a\s+href="https?:\/\/(?:www\.)?mkosz\.hu\/jatekos\/[^/"]+\/[^/"]+\/(\d+)\/[^"]*"\s+title="([^"]*)"/gi;
/** {player number: official name} from the mkosz.hu match page of a game (the same page tools/mkosz_names.py reads; the feed loses ő / ű). */
async function officialNames(key, game) {
  const r = await fetch(`https://mkosz.hu/merkozes/${key}/${game.split('_')[0]}/${game}`, { headers: { 'User-Agent': 'kosarlabda-kozvetito-allstar-collector' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return {};
  const html = await r.text(), out = {};
  for (const m of html.matchAll(PLAYER_LINK)) { const n = m[2].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); if (n && !out[m[1]]) out[m[1]] = n; }
  return out;
}
async function fetchFeed(code) {
  const r = await fetch(FEED(code), { headers: { 'User-Agent': 'kosarlabda-kozvetito-allstar-collector' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/** An official name replaces the feed's by player number whenever the page has one (the number is the very one the feed uses). */
function applyNames(pg, names) { for (const p of pg.players) if (names[p.code]) p.name = names[p.code]; }

/** The games (with their round names) of one season's final: from the history file, or the current season's data file. */
function seasonGames(comp, key, hist, cur) {
  const list = hist?.seasons?.[key]?.finalGames;
  const doc = list?.length ? { phases: [{ final: true, games: list }] } : (cur?.season === key ? cur : null);
  return doc ? finalGames(doc, comp).filter(g => g.game) : [];
}

export async function collect(comp, old, { hist, cur, fetchText = fetchFeed, fetchNames = officialNames, wait = () => sleep(1500), log = console.error } = {}) {
  const histKeys = Object.keys(hist?.seasons || {}).filter(k => hist.seasons[k].finalGames?.length).sort();
  const keys = histKeys.slice(-KEEP);
  if (cur?.season && !keys.includes(cur.season) && finalGames(cur, comp).some(g => g.homeScore != null || g.score)) keys.push(cur.season);
  const seasons = {};
  for (const key of keys.sort()) {
    const games = [], missing = [], prev = new Map((old?.seasons?.[key]?.games || []).map(g => [g.game, g]));
    for (const g of seasonGames(comp, key, hist, cur)) {
      const had = prev.get(g.game);
      if (had?.finished) { games.push({ ...had, round: g.name || had.round }); continue; } // a finished game never changes
      try {
        const pg = parseGame(decodeFeed(await fetchText(g.game)), g.game);
        if (!pg || (!pg.finished && !pg.players.some(p => (p.seconds ?? 0) > 0 || p.stat.pts > 0))) { if (had) games.push(had); else if (g.homeScore != null || g.score) missing.push(g.game); continue; } // not played yet (or a played game whose box score is empty: listed as missing)
        if (needsOfficialNames(pg)) { try { applyNames(pg, await fetchNames(key, g.game)); } catch (e) { log(`${comp.code} ${g.game}: names: ${e.message}`); } }
        games.push(recordFromGame(pg, g.name || null, { home: g.home, away: g.away }, hist?.teams || {}));
      } catch (e) { log(`${comp.code} ${g.game}: ${e.message}`); if (had) games.push(had); else if (g.homeScore != null || g.score) missing.push(g.game); } // a PLAYED game without a box score is listed, never silently left out
      await wait();
    }
    if (games.length) seasons[key] = { label: label(key), games, ...(missing.length ? { missing } : {}) };
  }
  return { code: comp.code, label: comp.label, seasons };
}

async function main() {
  const cfg = readJson(path.join(ROOT, 'data', 'youth_competitions.json'));
  for (const comp of cfg.competitions) {
    if ((ONLY && comp.code !== ONLY) || comp.kind === 'league') continue;
    const file = path.join(OUT, `youth_allstar_${comp.code}.json`), old = readJson(file);
    const doc = await collect(comp, old, { hist: readJson(path.join(ROOT, 'data', `youth_history_${comp.code}.json`)), cur: readJson(path.join(ROOT, 'data', `youth_${comp.code}.json`)) });
    const text = JSON.stringify(doc) + '\n';
    const same = old && JSON.stringify(old) + '\n' === text;
    if (!same) fs.writeFileSync(file, text);
    console.log(`${comp.code}: ${same ? 'unchanged' : 'written'} - ${Object.entries(doc.seasons).map(([k, s]) => `${k.slice(1)}:${s.games.length} games`).join(', ') || 'no finals'}`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
