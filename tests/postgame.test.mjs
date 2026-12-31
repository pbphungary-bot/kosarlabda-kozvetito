import test from 'node:test';
import assert from 'node:assert/strict';
import { PACK_GRAPHICS, pictureName, isoDate, overlayLink } from '../graphics/js/postgame.js';

test('post-game pack: graphics, file names, overlay links', () => {
  assert.deepEqual(PACK_GRAPHICS.map(g => g.id), ['livebox', 'liveteam', 'livex']);
  assert.equal(isoDate('2026. 12. 7.'), '2026-12-07');
  const m = { home: 'Délút-SZTE-Szedeák', away: 'Kométa-KVGY Kaposvári KK', date: '2026. 12. 30.' };
  assert.equal(pictureName(m, PACK_GRAPHICS[1]), '2026-12-30_Delut-SZTE-Szedeak_Kometa-KVGY-Kaposvari-KK_Csapatstatisztika.png');
  assert.equal(overlayLink('hun_135563', 'livebox', ''), 'overlay.html?game=hun_135563&g=livebox&refresh=5');
  assert.match(overlayLink('whun_1', 'livex', 'a b'), /&token=a%20b$/);
});
