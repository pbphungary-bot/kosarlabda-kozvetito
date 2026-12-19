// Key files for a hardware key pad (Stream Dock, owner 2026-12-19). One tiny file per key: it calls the central computer's one-press action
// (/scoreboard-action?dock=<name>&do=<action>&token=<key>), which does what the matching button of the scoreboard page does (tools/sb_actions.py).
// The files carry the access key, so they are made in the browser of the person who owns the pad and are never stored in the repository.
import { zipSync, strToU8 } from '../vendor/fflate.js';

/** id (= `do=` of the link, kept equal to tools/sb_actions.py by tests/sb_actions.test.py), label of the key, group of the suggested pad layout */
export const DOCK_ACTIONS = [
  ['home-plus1', 'HAZAI +1'], ['home-plus2', 'HAZAI +2'], ['home-plus3', 'HAZAI +3'], ['home-minus1', 'HAZAI −1'],
  ['home-foul', 'HAZAI HIBA +'], ['home-foul-undo', 'HAZAI HIBA −'], ['home-timeout', 'HAZAI IDŐKÉRÉS'], ['home-timeout-undo', 'HAZAI IDŐKÉRÉS VISSZA'],
  ['away-plus1', 'VENDÉG +1'], ['away-plus2', 'VENDÉG +2'], ['away-plus3', 'VENDÉG +3'], ['away-minus1', 'VENDÉG −1'],
  ['away-foul', 'VENDÉG HIBA +'], ['away-foul-undo', 'VENDÉG HIBA −'], ['away-timeout', 'VENDÉG IDŐKÉRÉS'], ['away-timeout-undo', 'VENDÉG IDŐKÉRÉS VISSZA'],
  ['clock-toggle', 'ÓRA INDÍT / ÁLL'], ['clock-plus1', 'ÓRA +1 mp'], ['clock-minus1', 'ÓRA −1 mp'],
  ['shot-24', 'TÁMADÓIDŐ 24'], ['shot-14', 'TÁMADÓIDŐ 14'], ['shot-off', 'TÁMADÓIDŐ KI'],
  ['period-next', 'KÖVETKEZŐ NEGYED'], ['period-prev', 'ELŐZŐ NEGYED'],
].map(([id, label]) => ({ id, label }));

export const cleanDock = name => String(name || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'dock1';
export const keyUrl = (base, dock, token, id) => `${String(base).replace(/\/+$/, '')}/scoreboard-action?dock=${encodeURIComponent(cleanDock(dock))}&do=${id}${token ? '&token=' + encodeURIComponent(token) : ''}`;
/** Silent version (no window): a Windows script that makes the web request. */
export const vbsText = url => `Set h = CreateObject("MSXML2.XMLHTTP")\r\nh.open "GET", "${url.replace(/"/g, '')}", False\r\nOn Error Resume Next\r\nh.send\r\n`;
/** Fallback: a batch file with curl (a console window flashes for a moment). */
export const batText = url => `@echo off\r\ncurl.exe -s -m 5 -o NUL "${url.replace(/%/g, '%%')}"\r\n`;
export const keyFileBase = (i, a) => `${String(i + 1).padStart(2, '0')}_${a.id.replace(/-/g, '_')}`;

export function readmeText(dock, base) {
  const L = ['STREAM DOCK GOMBOK – eredményjelző', '', `Dock neve: ${dock}`, `Központi gép címe: ${base}`, '',
    'EZ A MAPPA A HOZZÁFÉRÉSI KULCSOT TARTALMAZZA – ne oszd meg, ne tedd fel sehova.', '',
    'Mit kell csinálni (egyszer):',
    '1. Csomagold ki ezt a mappát egy tartós helyre (pl. C:\\StreamDock\\), ne az Letöltések mappába.',
    '2. A Stream Dock programban kattints egy üres gombra, a Toolbox listából húzd rá az „Open an app” (vagy „Open”) műveletet.',
    '3. Válaszd ki hozzá a megfelelő fájlt innen (a *.vbs csendes, nem nyit ablakot; a *.bat tartalék, rövid ablak villan).',
    '4. Írd a gombra a felirat oszlop szövegét (az alábbi lista).', '',
    'Mely meccset vezérli: azt, amelyiket az eredményjelző oldalon (scoreboard.html) a „Ez legyen a dock meccse” gombbal beállítasz. Új meccsnél csak ezt kell megnyomni, a gombokat nem kell újra beállítani.',
    'Fontos: a gombok csak a KÉZI elemeket vezérlik (pontszám, negyed, hiba, időkérés). Az óra és a támadóidő mindig kézi.', '', 'Fájl → a gomb felirata:'];
  DOCK_ACTIONS.forEach((a, i) => L.push(`  ${keyFileBase(i, a)}.vbs  →  ${a.label}`));
  return L.join('\r\n');
}

/** ZIP bytes with a .vbs and a .bat per key and the read-me. */
export function buildDockZip(base, dock, token) {
  const d = cleanDock(dock), o = {};
  DOCK_ACTIONS.forEach((a, i) => { const url = keyUrl(base, d, token, a.id), b = keyFileBase(i, a); o[`${b}.vbs`] = [strToU8(vbsText(url)), { level: 6 }]; o[`${b}.bat`] = [strToU8(batText(url)), { level: 6 }]; });
  o['_OLVASSEL.txt'] = [strToU8(readmeText(d, base)), { level: 6 }];
  return zipSync(o);
}
