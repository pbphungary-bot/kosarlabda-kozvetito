import test from 'node:test';
import assert from 'node:assert/strict';
import { bindRoster } from '../graphics/js/binders.js';
import { TEMPLATES } from '../graphics/js/templates.js';
import { loadStore } from './helpers.mjs';

test('Keret (Fotókkal): an own photo fills a player without a Hunbasket photo, never replaces a real one (owner 2026-12-19)', async () => {
  const store = await loadStore(), lg = 'men', tid = store.clubs(lg).find(c => store.teamPage(lg, c.id))?.id, tpl = TEMPLATES.find(t => t.id === 'rostergrid-men');
  const first = bindRoster(store, lg, tid, tpl, new Set()); // no downloaded photos at all: every player is a placeholder
  assert.ok(first.noPhoto.length > 0 && first.values['r0.photo'].src === 'photo/none');
  const key = first.players[0].key, own = bindRoster(store, lg, tid, tpl, new Set(), {}, [], new Set([key]));
  assert.equal(own.values['r0.photo'].src, `upload/rp:${key}`); assert.equal(own.values['r1.photo'].src, 'photo/none');
  const id = (String(first.players[0].url).match(/\/([A-Z]\d+)\//) || [])[1];
  const real = bindRoster(store, lg, tid, tpl, new Set([id]), {}, [], new Set([key]));
  assert.equal(real.values['r0.photo'].src, `photo/${id}`, 'a Hunbasket photo wins over an upload');
});
