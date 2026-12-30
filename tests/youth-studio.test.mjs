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
