import test from 'node:test';
import assert from 'node:assert/strict';
import { CORNER_DEFAULTS, FROM_OF, SIDES, sidesFor, fixPlacement, timeline, stateAt, holdSeconds, layout, wipeRect, slideOffset, gradientLine, normHex, fitRect, T, W, H } from '../graphics/js/corner-anim.js';

const cfg = (over = {}) => ({ ...JSON.parse(JSON.stringify(CORNER_DEFAULTS)), ...over });

test('corner: the box can sit in any corner and come in from either screen edge next to it', () => {
  assert.deepEqual(FROM_OF.bl, ['left', 'bottom']); assert.deepEqual(FROM_OF.tr, ['right', 'top']);
  assert.deepEqual(fixPlacement({ corner: 'tr', from: 'bottom' }), { corner: 'tr', from: 'right', free: false }, 'bottom is not next to the top-right corner: the first valid side');
  assert.deepEqual(fixPlacement({ corner: 'tr', from: 'top' }), { corner: 'tr', from: 'top', free: false });
  assert.deepEqual(fixPlacement({ corner: 'zz', from: 'x' }), { corner: 'bl', from: 'left', free: false }, 'a silly value falls back');
});

test('corner: the box is anchored to its corner with the margins, whatever its size', () => {
  const bl = layout(cfg({ corner: 'bl', mx: 40, my: 30, w: 300, hh: 70, bh: 300 }));
  assert.equal(bl.x, 40); assert.equal(bl.y + bl.h, H - 30, 'bottom edge 30 px above the bottom'); assert.equal(bl.h, 370);
  const tr = layout(cfg({ corner: 'tr', mx: 40, my: 30, w: 300 }));
  assert.equal(tr.x + tr.w, W - 40); assert.equal(tr.y, 30);
  assert.equal(layout(cfg({ corner: 'br' })).x + 300, W - 40); assert.equal(layout(cfg({ corner: 'tl' })).y, 40);
  const l = layout(cfg({})); assert.equal(l.head.y + l.head.h, l.body.y, 'the panel area starts under the headline bar'); assert.equal(l.panel.x, l.x + l.pad);
});

test('corner: the loop is wipe in → unroll → hold → roll up → wipe out, a pure function of time', () => {
  const c = cfg({ hold: 5 }), tl = timeline(c);
  assert.ok(Math.abs(tl.total - (T.wipeIn + T.unroll + 5 + T.rollUp + T.wipeOut + T.tail)) < 1e-9);
  assert.deepEqual(stateAt(0, c), stateAt(tl.total, c), 'the loop repeats');
  const a = stateAt(0.01, c); assert.ok(a.wipe < 0.2 && a.unroll === 0, 'at the start only the first bit of the headline');
  const b = stateAt(tl.wipeEnd + 0.01, c); assert.ok(b.wipe > 0.99 && b.unroll < 0.05, 'the headline is in, the panel starts to unroll');
  const o = stateAt(tl.showStart + 1, c); assert.equal(o.wipe, 1); assert.equal(o.unroll, 1, 'open');
  const r = stateAt(tl.showEnd + 0.2, c); assert.ok(r.unroll < 1 && r.unroll > 0 && r.wipe === 1, 'the panel rolls up first, the headline stays');
  const w = stateAt(tl.rollEnd + 0.2, c); assert.equal(w.unroll, 0); assert.ok(w.wipe < 1 && w.wipe > 0, 'then the headline wipes out');
  const gone = stateAt(tl.outEnd + 0.1, c); assert.equal(gone.wipe, 0); assert.equal(gone.unroll, 0);
});

test('corner: a video keeps first frame until the box is open, plays, then its last frame stays while the box rolls up', () => {
  const c = cfg({ content: { ...CORNER_DEFAULTS.content, kind: 'video', vid: 'v', vdur: 4 } }), tl = timeline(c);
  assert.equal(holdSeconds(c), 4, 'the box stays as long as the video');
  for (const t of [0, 0.3, tl.wipeEnd, tl.showStart - 0.01, tl.showStart]) assert.ok(stateAt(t, c).li < 1e-9, 'first frame at ' + t);
  assert.ok(Math.abs(stateAt(tl.showStart + 1, c).li - 1) < 1e-9, 'plays once the box is open');
  for (const t of [tl.showEnd, tl.showEnd + 0.2, tl.rollEnd + 0.2]) { const li = stateAt(t, c).li; assert.ok(li > 3.99 && li <= 4, 'last frame at ' + t + ': ' + li); }
  assert.equal(holdSeconds(cfg({ hold: 9, content: { ...CORNER_DEFAULTS.content, kind: 'video', vdur: 4 } })), 9, 'an own number wins');
  assert.equal(holdSeconds(cfg({})), 6, 'a QR code / picture: 6 s');
});

test('corner: the headline wipes in from the side it comes in from, the box drifts in from that edge', () => {
  const head = { x: 100, y: 200, w: 300, h: 70 };
  assert.deepEqual(wipeRect(head, 'left', 0.5), [100, 200, 150, 70]); assert.deepEqual(wipeRect(head, 'right', 0.5), [250, 200, 150, 70]);
  assert.deepEqual(wipeRect(head, 'top', 0.5), [100, 200, 300, 35]); assert.deepEqual(wipeRect(head, 'bottom', 0.5), [100, 235, 300, 35]);
  assert.deepEqual(wipeRect(head, 'left', 1), [100, 200, 300, 70], 'fully in');
  assert.deepEqual(slideOffset('left', 1), [-60, 0]); assert.deepEqual(slideOffset('right', 1), [60, 0]); assert.deepEqual(slideOffset('top', 1), [0, -60]); assert.deepEqual(slideOffset('bottom', 1), [0, 60]);
  assert.ok(slideOffset('left', 0).every(v => v === 0) && slideOffset('bottom', 0).every(v => v === 0), 'no drift when it is in place');
});

test('corner: hex codes are accepted in the short and long form, a gradient follows its angle', () => {
  assert.equal(normHex('#1C2BB8'), '#1c2bb8'); assert.equal(normHex('fff'), '#ffffff'); assert.equal(normHex(' #0af '), '#00aaff');
  for (const bad of ['', '#12', '#12345', 'red', '#gggggg', null, undefined]) assert.equal(normHex(bad), null, String(bad));
  // 90° = to the right: from the left edge to the right edge at the middle height; 180° = to the bottom; 0° = to the top
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  assert.ok(near(gradientLine(0, 0, 200, 100, 90), [0, 50, 200, 50])); assert.ok(near(gradientLine(0, 0, 200, 100, 180), [100, 0, 100, 100])); assert.ok(near(gradientLine(0, 0, 200, 100, 0), [100, 100, 100, 0]));
  const d = gradientLine(0, 0, 200, 100, 45); assert.ok(d[0] < 100 && d[2] > 100 && d[1] > 50 && d[3] < 50, 'a diagonal runs corner to corner');
});

test('corner: a picture is fitted whole (contain) or fills the area (cover)', () => {
  assert.deepEqual(fitRect(200, 100, 0, 0, 100, 100, 'contain'), [0, 25, 100, 50]);
  assert.deepEqual(fitRect(200, 100, 0, 0, 100, 100, 'cover'), [-50, 0, 200, 100]);
});

test('corner: the whole box can be scaled in % (about its corner), width / headline / panel are separate sizes in px', () => {
  const a = layout(cfg({ corner: 'bl', w: 300, hh: 70, bh: 300, mx: 40, my: 40 })), b = layout(cfg({ corner: 'bl', w: 300, hh: 70, bh: 300, mx: 40, my: 40, scale: 200 }));
  assert.equal(b.w, 600); assert.equal(b.hh, 140); assert.equal(b.bh, 600); assert.equal(b.h, 740);
  assert.equal(b.x, a.x, 'the corner stays where it is'); assert.equal(b.y + b.h, a.y + a.h, 'the bottom edge stays on the margin');
  const tr = layout(cfg({ corner: 'tr', scale: 50 })); assert.equal(tr.x + tr.w, W - 40); assert.equal(tr.y, 40);
  assert.equal(layout(cfg({ scale: 'x' })).w, 300, 'a silly number counts as 100 %');
  const wide = layout(cfg({ w: 500 })), tall = layout(cfg({ hh: 70, bh: 500 })); assert.equal(wide.h, 370, 'the width does not touch the height'); assert.equal(tall.w, 300, 'the height does not touch the width');
});

test('corner: free placement – the middle point of the box is given in px, the box can come in from any of the four edges', () => {
  const c = cfg({ free: true, cx: 960, cy: 540, w: 300, hh: 70, bh: 300 }), L = layout(c);
  assert.equal(L.x + L.w / 2, 960); assert.equal(L.y + L.h / 2, 540, 'the middle of the whole box (headline + panel) is (960, 540)'); assert.equal(L.x, 810); assert.equal(L.y, 355);
  const at = layout(cfg({ free: true, cx: 300, cy: 200 })); assert.equal(at.x + at.w / 2, 300); assert.equal(at.y + at.h / 2, 200);
  assert.equal(layout(cfg({ free: true, cx: 960, cy: 540, corner: 'tr', mx: 5, my: 5 })).x, 810, 'the corner and the margins are ignored while it is free');
  assert.deepEqual(sidesFor(cfg({ free: true })), SIDES); assert.deepEqual(sidesFor(cfg({ corner: 'tr' })), ['right', 'top'], 'in a corner only the two edges next to it');
  assert.equal(fixPlacement(cfg({ free: true, from: 'bottom' })).from, 'bottom', 'free: any edge, also the one that does not fit the corner'); assert.equal(fixPlacement(cfg({ free: false, corner: 'tr', from: 'bottom' })).from, 'right');
  const s = layout(cfg({ free: true, cx: 700, cy: 400, scale: 200 })); assert.equal(s.x + s.w / 2, 700); assert.equal(s.y + s.h / 2, 400, 'scaling keeps the middle point where it is');
  assert.equal(layout(cfg({ free: true, cx: 'x', cy: '' })).x + 150, 960, 'a silly number counts as the screen centre');
  assert.equal(layout(cfg({ free: false, cx: 100, cy: 100 })).x, 40, 'not free: the corner placement as before');
});
