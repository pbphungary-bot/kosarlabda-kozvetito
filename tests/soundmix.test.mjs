import test from 'node:test';
import assert from 'node:assert/strict';
import { normSound, webshopCues, cornerCues, SOUND_DEFAULTS, INTRO_ID } from '../graphics/js/soundmix.js';
import { timeline as wsTimeline } from '../graphics/js/webshop-anim.js';
import { timeline as coTimeline } from '../graphics/js/corner-anim.js';
import { WEBSHOP_DEFAULTS } from '../graphics/js/webshop-anim.js';
import { CORNER_DEFAULTS } from '../graphics/js/corner-anim.js';

test('sound is off by default: no cues', () => {
  assert.equal(SOUND_DEFAULTS.on, false);
  const ws = { ...WEBSHOP_DEFAULTS, photos: [{ kind: 'video', vid: 'v1', vdur: 3, name: 'a.webm' }] };
  assert.deepEqual(webshopCues(ws, wsTimeline(ws)), []);
  const co = { ...CORNER_DEFAULTS, content: { kind: 'video', vid: 'v2', vdur: 3, name: 'b.webm' } };
  assert.deepEqual(cornerCues(co, coTimeline(co)), []);
});

test('normSound repairs bad values', () => {
  const s = normSound({ on: 1, vol: 'x', introAt: -4, introVol: 999 });
  assert.deepEqual([s.on, s.vol, s.introAt, s.introVol, s.clip], [true, 100, 0, 200, true]);
});

test('webshop: a video\'s sound starts when ITS slide starts (the phone has arrived), the intro soundbite at its own second', () => {
  const ws = { ...WEBSHOP_DEFAULTS, sound: { on: true, introId: INTRO_ID, introName: 'whoosh.wav', introAt: 0.4 },
    photos: [{ src: 'x', name: 'p' }, { kind: 'video', vid: 'v1', vdur: 3, name: 'a.webm' }, { kind: 'video', vid: 'v2', vdur: 2, name: 'b.webm' }] };
  const tl = wsTimeline(ws), cues = webshopCues(ws, tl);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].id, 'v1'); assert.ok(Math.abs(cues[0].at - (tl.showStart + tl.starts[1])) < 1e-9); assert.ok(cues[0].at > tl.phoneStart, 'never during the roll-in');
  assert.equal(cues[1].id, 'v2'); assert.ok(Math.abs(cues[1].at - (tl.showStart + tl.starts[2])) < 1e-9);
  assert.equal(cues[2].id, INTRO_ID); assert.equal(cues[2].at, 0.4);
});

test('webshop: the clip sound can be switched off while the soundbite stays; the clip never sounds longer than its slide', () => {
  const ws = { ...WEBSHOP_DEFAULTS, sound: { on: true, clip: false, introId: INTRO_ID, introName: 'w' }, photos: [{ kind: 'video', vid: 'v1', vdur: 3, name: 'a', dur: 1 }] };
  assert.deepEqual(webshopCues(ws, wsTimeline(ws)).map(c => c.id), [INTRO_ID]);
  const ws2 = { ...ws, sound: { on: true } }, c = webshopCues(ws2, wsTimeline(ws2))[0];
  assert.ok(c.dur <= 1.0001, `cut at the slide's end (${c.dur})`);
});

test('corner: the video sound starts when the box is open and lasts at most the open phase', () => {
  const co = { ...CORNER_DEFAULTS, hold: 2, sound: { on: true, vol: 50 }, content: { kind: 'video', vid: 'v2', vdur: 5, name: 'b' } };
  const tl = coTimeline(co), cues = cornerCues(co, tl);
  assert.equal(cues.length, 1); assert.equal(cues[0].at, tl.showStart); assert.equal(cues[0].dur, 2); assert.equal(cues[0].gain, 0.5);
  const qr = { ...co, content: { kind: 'qr' } }; assert.deepEqual(cornerCues(qr, coTimeline(qr)), [], 'a QR panel has no sound');
});
