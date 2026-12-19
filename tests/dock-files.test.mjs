import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from '../graphics/vendor/fflate.js';
import { DOCK_ACTIONS, keyUrl, vbsText, batText, buildDockZip, cleanDock } from '../graphics/js/dock-files.js';

test('Stream Dock key files: one link per action, silent .vbs + fallback .bat, the key only inside the files (owner 2026-12-19)', () => {
  const url = keyUrl('https://live.example.eu/', 'dock 1!', 'sec%ret', 'home-plus2');
  assert.equal(url, 'https://live.example.eu/scoreboard-action?dock=dock1&do=home-plus2&token=sec%25ret');
  assert.match(vbsText(url), /MSXML2\.XMLHTTP/); assert.ok(!vbsText(url).includes('""'));
  assert.ok(batText(url).includes('sec%%25ret'), 'a percent sign is doubled in a batch file');
  assert.equal(cleanDock('  '), 'dock1'); assert.equal(cleanDock('a b/c'), 'abc');
  const files = unzipSync(buildDockZip('http://127.0.0.1:8000', 'dockA', 'k'));
  const names = Object.keys(files);
  assert.equal(names.filter(n => n.endsWith('.vbs')).length, DOCK_ACTIONS.length); assert.equal(names.filter(n => n.endsWith('.bat')).length, DOCK_ACTIONS.length);
  assert.ok(names.includes('_OLVASSEL.txt')); assert.match(strFromU8(files['01_home_plus1.vbs']), /dock=dockA&do=home-plus1&token=k/);
  assert.match(strFromU8(files['_OLVASSEL.txt']), /HAZAI \+1/);
});
