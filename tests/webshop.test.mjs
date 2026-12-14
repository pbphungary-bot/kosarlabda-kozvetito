import test from 'node:test';
import assert from 'node:assert/strict';
import { WEBSHOP_DEFAULTS, stateAt, timeline, slots, T, OVERHEAD, columnLayout, baseSeconds, objSize, migrateSizes, rgba, normHex, outSize, OUT_PRESETS, slideDist, SLIDE_DIST, BASE } from '../graphics/js/webshop-anim.js';

const cfg = (over = {}) => ({ ...JSON.parse(JSON.stringify(WEBSHOP_DEFAULTS)), ...over });
const photos = n => Array.from({ length: n }, (_, i) => ({ src: 'x' + i }));

test('webshop: the loop length follows the number of photos (8 photos × 2 s ≈ the 20 s of the sample)', () => {
  const tl = timeline(cfg({ photos: photos(8) }));
  assert.ok(Math.abs(tl.total - 20) < 0.05, tl.total);
  assert.equal(slots(cfg()), 1, 'no photo: one blank hold, the phone still appears');
  assert.ok(timeline(cfg({ photos: photos(3), hold: 4 })).total > timeline(cfg({ photos: photos(3) })).total);
  assert.ok(timeline(cfg({ hold: 0 })).hold >= 0.5, 'a silly hold is clamped');
});
test('webshop: the picture is a pure function of time and the loop repeats', () => {
  const c = cfg({ photos: photos(4) }), total = timeline(c).total;
  assert.deepEqual(stateAt(3.3, c), stateAt(3.3, c));
  assert.deepEqual(stateAt(3.3, c).photo, stateAt(3.3 + total, c).photo);
  assert.deepEqual(stateAt(-1, c).phone, stateAt(total - 1, c).phone);
});
test('webshop: plate and QR slide in, the phone arrives after them and everything is gone at the end of the loop', () => {
  const c = cfg({ photos: photos(2) }), tl = timeline(c);
  const s0 = stateAt(0, c); assert.equal(s0.plate.a, 0); assert.equal(s0.phone.a, 0);
  const s1 = stateAt(T.plateIn + 0.01, c); assert.ok(s1.plate.a > 0.95 && s1.qr.a > 0);
  assert.equal(stateAt(tl.showStart + 0.1, c).phone.a, 1);
  const end = stateAt(tl.total - 0.01, c); assert.equal(end.plate.a, 0); assert.equal(end.phone.a, 0);
});
test('webshop: photos run in order, each cross-fades into the next, the last one does not fade into anything', () => {
  const c = cfg({ photos: photos(3), hold: 2, fade: 0.5 }), tl = timeline(c);
  const p0 = stateAt(tl.showStart + 0.5, c).photo; assert.deepEqual([p0.i, p0.j, p0.mix], [0, 1, 0]); assert.ok(Math.abs(p0.li - 0.5) < 1e-9, 'seconds into the slide');
  const mid = stateAt(tl.showStart + 1.75, c).photo; assert.equal(mid.i, 0); assert.equal(mid.j, 1); assert.ok(mid.mix > 0.4 && mid.mix < 0.6, mid.mix);
  assert.equal(stateAt(tl.showStart + 2.5, c).photo.i, 1);
  const last = stateAt(tl.showStart + 5.9, c).photo; assert.equal(last.i, 2); assert.equal(last.mix, 0);
});
test('webshop: the phone spins about its own axis in place (default), squeezes in from the side (old) or slides up from below (motion)', () => {
  const sp = cfg({ photos: photos(2) }), tls = timeline(sp);
  assert.equal(sp.motion, 'spin', 'the spin is the default');
  for (const x of [tls.phoneStart + 0.05, tls.phoneStart + 0.6, tls.showEnd + 0.4]) { const q = stateAt(x, sp).phone; assert.ok(q.dx === 0 && q.dy === 0, 'never moves sideways or up / down'); }
  assert.ok(stateAt(tls.phoneStart + 0.01, sp).phone.a < 0.2, 'fades in while it starts turning'); assert.ok(Math.abs(Math.abs(stateAt(tls.phoneStart + 0.001, sp).phone.ang) - 75 * Math.PI / 180) < 0.01, 'starts 75° off front-on: a swing, never a full turn');
  const settled = stateAt(tls.showStart + 0.5, sp).phone; assert.deepEqual([settled.a, settled.ang, settled.sc], [1, 0, 1], 'front-on, full size while the photos run');
  const endS = stateAt(tls.outEnd - 0.001, sp).phone; assert.ok(Math.abs(Math.abs(endS.ang) - 75 * Math.PI / 180) < 0.01 && endS.a < 0.05, 'swung back to the same angle and faded out at the end');
  assert.ok(Math.abs(stateAt(tls.phoneStart + 0.001, sp).phone.ang) > 0 && stateAt(tls.phoneStart + 0.001, sp).phone.ang === -stateAt(tls.phoneStart + 0.001, cfg({ photos: photos(2), spinDir: 'right' })).phone.ang, 'the side can be chosen');
  const wide = cfg({ photos: photos(2), spinAngle: 200 }), none = cfg({ photos: photos(2), spinAngle: 0 }); assert.ok(Math.abs(stateAt(timeline(wide).phoneStart + 0.001, wide).phone.ang) > Math.PI, 'a bigger angle is allowed'); assert.equal(stateAt(timeline(none).phoneStart + 0.001, none).phone.ang, 0, '0° = no turn, only the fade');
  const fast = cfg({ photos: photos(2), turnIn: 0.5, turnOut: 0.4 }), tf = timeline(fast), tn = timeline(cfg({ photos: photos(2) }));
  assert.ok(Math.abs(tf.showStart - tf.phoneStart - 0.5) < 1e-9 && Math.abs(tf.outEnd - tf.showEnd - 0.4) < 1e-9, 'the tempo sets how long the phone takes'); assert.ok(Math.abs((tn.total - tf.total) - (1.2 + 0.9 - 0.5 - 0.4)) < 1e-9, 'and the loop gets shorter by the same amount');
  const fixed = cfg({ photos: photos(2), turnIn: 2, turnOut: 2, total: 20 }); assert.ok(Math.abs(timeline(fixed).total - 20) < 1e-9, 'a fixed total length still holds with a slower phone');
  assert.equal(cfg({ motion: 'rotate', photos: photos(2) }).motion, 'rotate'); assert.ok(stateAt(tls.phoneStart + 0.6, cfg({ motion: 'rotate', photos: photos(2) })).phone.dx === 0, 'an old saved rotate is treated as the spin');
  const rot = cfg({ photos: photos(2), motion: 'side' }), sl = cfg({ photos: photos(2), motion: 'slide' }), tl = timeline(rot);
  const a = stateAt(tl.phoneStart + 0.05, rot).phone; assert.ok(Math.abs(a.ang) > 2.5, 'starts turned away (back of the phone)'); assert.ok(a.dx < 0 && a.dy === 0);
  assert.equal(stateAt(tl.showStart + 1, rot).phone.ang, 0, 'front-on while the photos run');
  const b = stateAt(tl.phoneStart + 0.05, sl).phone; assert.equal(b.ang, 0); assert.equal(b.dx, 0); assert.ok(b.dy > 500, 'starts below the picture edge');
  const mid = stateAt(tl.showStart + 1, sl).phone; assert.equal(mid.dy, 0, 'in place while the photos run');
  const out = stateAt(tl.showEnd + tl.hold * 0 + 0.8, sl).phone; assert.ok(out.dy > 300, 'sinks back down at the end');
});
test('webshop: the sway can be a constant swing about the vertical axis (angle, speed), joined smoothly to the come-in and go-out', () => {
  const c = cfg({ photos: photos(2), swayKind: 'yaw', swayAngle: 30, swayPeriod: 4 }), tl = timeline(c), deg = r => r * 180 / Math.PI;
  assert.equal(stateAt(tl.showStart + 1, c).phone.sway, 0, 'no in-plane rock any more');
  assert.ok(Math.abs(stateAt(tl.showStart + 0.001, c).phone.ang) < 0.01 && Math.abs(stateAt(tl.showEnd - 0.001, c).phone.ang) < 0.01, 'starts and ends at 0° (no jump into / out of the come-in and go-out)');
  let max = 0, min = 0; for (let x = tl.showStart + 1; x < tl.showEnd - 1; x += 0.05) { const a = deg(stateAt(x, c).phone.ang); max = Math.max(max, a); min = Math.min(min, a); }
  assert.ok(max > 28 && max <= 30.001 && min < -28 && min >= -30.001, `swings about ±30° (${min.toFixed(1)} … ${max.toFixed(1)})`);
  const big = cfg({ photos: photos(2), swayKind: 'yaw', swayAngle: 170 }); let m2 = 0; for (let x = timeline(big).showStart + 1; x < timeline(big).showEnd - 1; x += 0.05) m2 = Math.max(m2, Math.abs(deg(stateAt(x, big).phone.ang))); assert.ok(m2 <= 80.001, 'limited to 80° so the screen always faces the camera');
  const off = cfg({ photos: photos(2), swayKind: 'yaw', tilt: false }); assert.equal(stateAt(timeline(off).showStart + 1.3, off).phone.ang, 0, 'the sway tick switches it off');
  const old = cfg({ photos: photos(2) }); assert.ok(Math.abs(stateAt(timeline(old).showStart + 1.3, old).phone.sway) > 0, 'the old small rock is still the default');
});
test('webshop: the sway can be switched off', () => {
  const c = cfg({ photos: photos(2), tilt: false }), tl = timeline(c);
  assert.equal(stateAt(tl.showStart + 1, c).phone.sway, 0);
  assert.notEqual(stateAt(tl.showStart + 1, cfg({ photos: photos(2) })).phone.sway, 0);
});

const video = (vdur, extra = {}) => ({ kind: 'video', vid: 'v1', name: 'a.mp4', vdur, ...extra });
test('webshop: a video slide runs for its own length (at most videoMax), the operator can give any slide its own seconds', () => {
  const c = cfg({ photos: [{ src: 'a' }, video(3), video(20), { src: 'b', dur: 5 }, video(4, { dur: 1.5 })], hold: 2, videoMax: 6 });
  assert.deepEqual([0, 1, 2, 3, 4].map(i => baseSeconds(c.photos[i], c)), [2, 3, 6, 5, 1.5]);
  const tl = timeline(c); assert.deepEqual(tl.durs, [2, 3, 6, 5, 1.5]); assert.deepEqual(tl.starts, [0, 2, 5, 11, 16]);
  const at = tl.showStart + 5.5; const ph = stateAt(at, c).photo;
  assert.equal(ph.i, 2); assert.ok(Math.abs(ph.li - 0.5) < 1e-9, 'a video is asked for the second it has to show');
  const fadeIn = stateAt(tl.showStart + 2 + 2.8, c).photo; // 0.2 s before the next slide starts: video 1 fades into video 2, which starts at its own 0
  assert.equal(fadeIn.i, 1); assert.equal(fadeIn.j, 2); assert.ok(fadeIn.lj >= 0 && fadeIn.lj < 0.3, fadeIn.lj);
});
test('webshop: a fixed total length scales the photos so that the loop lasts exactly that long; a video keeps its own length', () => {
  const c = cfg({ photos: [{ src: 'a' }, video(4), { src: 'c' }], total: 30 });
  const tl = timeline(c);
  assert.ok(Math.abs(tl.total - 30) < 1e-9 && tl.fits, tl.total);
  assert.ok(Math.abs(tl.durs.reduce((a, b) => a + b, 0) - (30 - OVERHEAD)) < 1e-9, 'the slides fill what is left');
  assert.equal(tl.durs[1], 4, 'the phone must not leave before the video has ended: it keeps its own length');
  assert.ok(Math.abs(tl.durs[0] - tl.durs[2]) < 1e-9 && Math.abs(tl.durs[0] - (30 - OVERHEAD - 4) / 2) < 1e-9, 'the photos share the rest');
  const only = timeline(cfg({ photos: [video(4), video(2)], total: 30 })); // nothing else can stretch: everything is scaled in proportion
  assert.ok(Math.abs(only.total - 30) < 1e-9 && only.durs[0] > only.durs[1], 'only videos: scaled in proportion');
  const tight = timeline(cfg({ photos: [{ src: 'a' }, video(20)], total: 20 })); // the video would leave too little for the photo: proportional again
  assert.ok(Math.abs(tight.total - 20) < 1e-9 && tight.durs[1] < 20);
  assert.equal(timeline(cfg({ photos: [{ src: 'a' }], total: 0 })).total, timeline(cfg({ photos: [{ src: 'a' }] })).total, '0 = automatic');
  const tooShort = timeline(cfg({ photos: photos(8), total: 6 })); assert.equal(tooShort.fits, false); assert.ok(tooShort.total > 6 && tooShort.minTotal > 6);
});
test('webshop: a video plays to its end by default (no cap); the optional cap shortens it', () => {
  assert.equal(WEBSHOP_DEFAULTS.videoMax, 0);
  assert.equal(baseSeconds(video(20), cfg({})), 20, 'a 20 s video lasts 20 s');
  assert.equal(baseSeconds(video(20), cfg({ videoMax: 8 })), 8);
});
test('webshop: while the phone turns in the first video waits on its first frame, it starts when the phone has arrived, and it holds its last frame while the phone turns out', () => {
  const c = cfg({ photos: [video(4)] }), tl = timeline(c);
  for (const t of [tl.phoneStart, tl.phoneStart + 0.5, tl.showStart - 0.01, tl.showStart]) assert.equal(stateAt(t, c).photo.li, 0, 'first frame at ' + t);
  assert.ok(stateAt(tl.showStart + 1, c).photo.li > 0.99, 'plays once the phone is in place');
  const dur = tl.durs[0];
  assert.equal(dur, 4, 'the slide lasts exactly as long as the video');
  for (const t of [tl.showEnd, tl.showEnd + 0.3, tl.outEnd - 0.01]) { const li = stateAt(t, c).photo.li; assert.ok(li > dur - 0.01 && li <= dur, 'last frame at ' + t + ': ' + li); }
});

test('webshop: plate, QR and phone each have their own width AND height and the column re-stacks itself', () => {
  const d = columnLayout(cfg());
  assert.deepEqual([d.plateTop, d.qrTop, d.phoneCy], [165, 298, 768], 'default: the positions of the sample');
  assert.deepEqual([d.plate.w, d.plate.h, d.qr.w, d.qr.h, d.phone.w, d.phone.h], [343, 115, 177, 175, 238, 476]);
  const tall = columnLayout(cfg({ plateW: 200, plateH: 250 })); // "200 x 250"
  assert.deepEqual([tall.plate.w, tall.plate.h], [200, 250], 'width and height are independent');
  assert.equal(tall.qrTop, 165 + 250 + 18, 'a taller plate pushes the QR tile down');
  assert.equal(tall.qr.w, 177, 'the other objects are untouched');
  const wide = columnLayout(cfg({ phoneW: 400, phoneH: 300 })); assert.ok(wide.phone.w === 400 && wide.phone.h === 300 && wide.phoneCy === 298 + 175 + 57 + 150);
  assert.deepEqual(objSize(cfg({ qrW: 0, qrH: 'x' }), 'qr'), { w: 177, h: 175 }, 'no / silly value = the default');
  assert.equal(objSize(cfg({ plateW: 99999 }), 'plate').w, 1500); assert.equal(objSize(cfg({ plateH: 3 }), 'plate').h, 20, 'limited to 20–1500 px');
});
test('webshop: settings saved by the earlier version (one % per object) become the same sizes in px', () => {
  const m = migrateSizes({ sPlate: 200, sQr: 50, sPhone: 100, hold: 3 });
  assert.deepEqual([m.plateW, m.plateH, m.qrW, m.qrH, m.phoneW, m.phoneH], [686, 230, 89, 88, 238, 476]);
  assert.ok(!('sPlate' in m) && m.hold === 3);
  assert.equal(migrateSizes({ plateW: 300, sPlate: 200 }).plateW, 300, 'a px size already saved wins');
  assert.equal(migrateSizes(null), null);
});
test('webshop: box colours with an opacity, a transparent box has 0 %', () => {
  assert.equal(rgba('#ff0000', 50), 'rgba(255,0,0,0.5)'); assert.equal(rgba('#00ff00', 0), 'rgba(0,255,0,0)'); assert.equal(rgba('#0000ff'), 'rgba(0,0,255,1)');
  assert.equal(rgba('nonsense', 100), 'rgba(255,255,255,1)', 'a silly colour counts as white'); assert.equal(rgba('#112233', 999), 'rgba(17,34,51,1)', 'opacity is limited to 0–100');
  assert.deepEqual([WEBSHOP_DEFAULTS.plateBg, WEBSHOP_DEFAULTS.plateBgA, WEBSHOP_DEFAULTS.screenBg, WEBSHOP_DEFAULTS.screenBgA], ['#ffffff', 100, '#6b6f78', 100], 'the defaults are the sample\'s look');
  assert.deepEqual(BASE, { plate: [343, 115], qr: [177, 175], phone: [238, 476] });
});

test('webshop: every picture can be fitted, zoomed and shifted on the phone screen', async () => {
  const { slideFit } = await import('../graphics/js/webshop-anim.js');
  const box = [0, 0, 220, 458]; // the phone's screen
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  // a landscape photo: 'cover' fills the screen (the sides are cropped), 'contain' shows all of it
  const cov = slideFit(1500, 1000, ...box, {}), con = slideFit(1500, 1000, ...box, { fit: 'contain' });
  assert.ok(Math.abs(cov[3] - 458) < 1e-6 && cov[2] > 220, 'cover: as tall as the screen, wider than it');
  assert.ok(Math.abs(con[2] - 220) < 1e-6 && con[3] < 458, 'contain: as wide as the screen, shorter than it');
  assert.ok(near([cov[0] + cov[2] / 2, cov[1] + cov[3] / 2], [110, 229]), 'centred');
  // zoom scales about the centre; shifts are percentages of the screen
  const z = slideFit(1500, 1000, ...box, { zoom: 50 }); assert.ok(Math.abs(z[2] - cov[2] / 2) < 1e-6 && near([z[0] + z[2] / 2, z[1] + z[3] / 2], [110, 229]));
  const s = slideFit(1500, 1000, ...box, { ox: 10, oy: -20 }); assert.ok(near([s[0] - cov[0], s[1] - cov[1]], [22, -91.6]));
  assert.ok(near(slideFit(800, 600, ...box, { zoom: 0 }), slideFit(800, 600, ...box, {})), 'no / zero zoom = 100 %');
  assert.ok(slideFit(800, 600, ...box, { zoom: 9999 })[2] <= slideFit(800, 600, ...box, {})[2] * 5.0001, 'zoom is limited');
});

test('webshop: a video slide never jumps back at its start (the next slide waits on its first frame while it fades in)', () => {
  const c = cfg({ photos: [video(4), video(4)], hold: 2, fade: 0.5 }), tl = timeline(c);
  const during = stateAt(tl.showStart + tl.durs[0] - 0.3, c).photo; // the second video fades in
  assert.equal(during.i, 0); assert.equal(during.j, 1); assert.ok(during.mix > 0 && during.mix < 1);
  assert.equal(during.lj, 0, 'the next video stays on its first frame during the fade');
  const at = stateAt(tl.showStart + tl.durs[0], c).photo; assert.equal(at.i, 1); assert.equal(at.li, 0, 'it starts playing at 0 when it becomes the current slide');
  const after = stateAt(tl.showStart + tl.durs[0] + 1, c).photo; assert.ok(Math.abs(after.li - 1) < 1e-9, 'and runs on from there');
  assert.equal(stateAt(tl.showStart + 0.7, c).photo.li > 0.69 && stateAt(tl.showStart + 0.7, c).photo.li < 0.71, true, 'the first slide plays from the start of the show');
});
test('webshop: the total length keeps millisecond precision', () => {
  for (const total of [12.345, 8.347, 20.001, 9.999]) {
    const tl = timeline(cfg({ photos: [{ src: 'a' }, video(3), { src: 'c' }], total }));
    assert.ok(Math.abs(tl.total - total) < 1e-9 && tl.fits, String(total));
  }
});

test('webshop: after the last slide a video holds its last frame (its clock never wraps back to the start)', () => {
  const c = cfg({ photos: [video(4)], hold: 2 }), tl = timeline(c), dur = tl.durs[0];
  for (const dt of [0, 0.1, 0.5, 0.85]) { const li = stateAt(tl.showEnd + dt, c).photo.li; assert.ok(li > dur - 0.01 && li < dur, `dt ${dt}: ${li}`); }
  assert.ok(stateAt(tl.showEnd - 1, c).photo.li < dur - 0.9, 'and it still plays normally before');
});

test('webshop: every part can be moved up / down on its own, nothing else moves, there is no x shift', () => {
  const base = columnLayout(cfg({})), moved = columnLayout(cfg({ qrDy: 40, phoneDy: -25 }));
  assert.equal(moved.plateTop, base.plateTop, 'the plate stays'); assert.equal(moved.qrTop, base.qrTop + 40); assert.equal(moved.phoneCy, base.phoneCy - 25);
  const tall = columnLayout(cfg({ plateH: 200, qrDy: 40 })); assert.equal(tall.qrTop, columnLayout(cfg({ plateH: 200 })).qrTop + 40, 'the shift is on top of the re-stacked column');
  assert.equal(columnLayout(cfg({ plateDy: 'x' })).plateTop, base.plateTop, 'a silly number counts as 0');
  assert.equal(columnLayout(cfg({ plateDy: 99999 })).plateTop, base.plateTop + 2000, 'limited');
});

test('webshop: the plate and the QR tile each have their own appear / disappear second (the phone has none); blank = as before', () => {
  const c0 = cfg({ photos: photos(3) }), tl = timeline(c0);
  assert.ok(stateAt(2, c0).plate.a > 0.99 && stateAt(2, c0).qr.a > 0.99, 'default: both are there from the start');
  assert.ok(stateAt(tl.outEnd + 0.5, c0).plate.a < 0.4, 'and leave at the natural end');
  const c = cfg({ photos: photos(3), qrOn: 3, qrOff: 5, plateOff: 4 });
  assert.equal(stateAt(1, c).qr.a, 0, 'the QR tile is not there before its second'); assert.ok(stateAt(1, c).plate.a > 0.99, 'the plate is');
  assert.ok(stateAt(3 + T.qrDelay + T.qrIn + 0.01, c).qr.a > 0.99, 'the QR tile has come in after its second (and its small delay)');
  assert.ok(stateAt(4.5, c).qr.a > 0.99 && stateAt(5 + T.plateOut + 0.01, c).qr.a === 0, 'it fades out from its off second');
  assert.ok(stateAt(3.9, c).plate.a > 0.99 && stateAt(4 + T.plateOut + 0.01, c).plate.a === 0, 'the plate has its own off second');
  assert.ok(stateAt(2, c).phone.a === 1 || stateAt(2, c).phone.a === 0, 'the phone is unaffected: it follows its own timeline');
  assert.deepEqual(stateAt(tl.showStart + 1, c).phone, stateAt(tl.showStart + 1, c0).phone, 'the timers do not touch the phone');
  assert.equal(timeline(c).total, tl.total, 'and not the length of the loop');
  const late = stateAt(0.2, cfg({ plateOn: 2 })).plate; assert.equal(late.a, 0, 'a late plate is not on screen yet'); assert.ok(late.dx < 0, 'and waits outside to slide in');
  assert.equal(stateAt(3, cfg({ qrOn: 'x', qrOff: -4 })).qr.a > 0.99, true, 'silly numbers count as blank');
});
test('webshop: the typed hex colours – short and long form, anything else is refused', () => {
  assert.equal(normHex('#A3191F'), '#a3191f'); assert.equal(normHex('0af'), '#00aaff');
  for (const bad of ['', '#12', 'blue', '#gggggg', null]) assert.equal(normHex(bad), null);
});
test('webshop: the new settings have defaults that change nothing', () => {
  assert.equal(WEBSHOP_DEFAULTS.plateShow, true); assert.equal(WEBSHOP_DEFAULTS.qrShow, true); assert.equal(WEBSHOP_DEFAULTS.phoneShow, true);
  assert.deepEqual([WEBSHOP_DEFAULTS.plateOn, WEBSHOP_DEFAULTS.plateOff, WEBSHOP_DEFAULTS.qrOn, WEBSHOP_DEFAULTS.qrOff], [0, 0, 0, 0]);
});

test('output size: presets for the usual ratios, custom sizes are limited and made even, the default is the broadcast picture', () => {
  assert.deepEqual(outSize({}), { w: 1920, h: 1080 }); assert.deepEqual(outSize(cfg({})), { w: 1920, h: 1080 });
  const by = id => OUT_PRESETS.find(p => p.id === id);
  for (const [id, a, b] of [['16:9', 16, 9], ['9:16', 9, 16], ['4:5', 4, 5], ['1:1', 1, 1], ['4:3', 4, 3], ['3:4', 3, 4]]) assert.ok(Math.abs(by(id).w / by(id).h - a / b) < 1e-9, id + ' really has that ratio');
  assert.deepEqual(outSize({ outW: by('9:16').w, outH: by('9:16').h }), { w: 1080, h: 1920 });
  assert.deepEqual(outSize({ outW: 1001, outH: 501 }), { w: 1000, h: 500 }, 'odd numbers are made even (video encoders need even sizes)');
  assert.deepEqual(outSize({ outW: 50, outH: 99999 }), { w: 200, h: 4096 }, 'limited to 200–4096');
  assert.deepEqual(outSize({ outW: 'x', outH: -3 }), { w: 1920, h: 1080 }, 'a silly number counts as the default');
  for (const p of OUT_PRESETS) assert.ok(p.w % 2 === 0 && p.h % 2 === 0 && p.w <= 1920 && p.h <= 1920, p.id + ' is encoder friendly');
});
test('output size: on a taller picture the sliding phone really leaves the picture', () => {
  assert.equal(slideDist(cfg({})), SLIDE_DIST, 'the usual picture: the sample\'s distance');
  const tall = cfg({ outW: 1080, outH: 1920, motion: 'slide', photos: photos(2) }), tl = timeline(tall), L = columnLayout(tall), top = L.phoneCy - L.phone.h / 2;
  assert.ok(top + slideDist(tall) >= 1920, 'below the bottom edge of the 1080 × 1920 picture');
  assert.ok(top + stateAt(tl.phoneStart + 0.001, tall).phone.dy >= 1920 - 1, 'at the moment it appears it is still outside');
});

import { captionSplit, WEBSHOP_DEFAULTS as WD_CAP } from '../graphics/js/webshop-anim.js';
import { CORNER_DEFAULTS as CD_CAP } from '../graphics/js/corner-anim.js';
test('QR caption (owner 2026-12-14): off by default on both inserts, takes a band only when ticked AND filled', () => {
  assert.equal(WD_CAP.qrCap, false); assert.equal(CD_CAP.qrCap, false); assert.deepEqual(WD_CAP.qrCapSt, {}); assert.deepEqual(CD_CAP.qrCapSt, {});
  assert.deepEqual(captionSplit(false, 'hunbasket.hu', 175), { text: '', capH: 0 });
  assert.deepEqual(captionSplit(true, '   ', 175), { text: '', capH: 0 });
  const c = captionSplit(true, ' hunbasket.hu/shop ', 175); assert.equal(c.text, 'hunbasket.hu/shop'); assert.equal(c.capH, 35);
  assert.equal(captionSplit(true, 'x', 10).capH, 5); assert.equal(captionSplit(true, 'x', 1000).capH, 90);
});

import { normStyle, isPlain, sizeK, familyOf, fixStyles, STYLE_DEFAULTS } from '../graphics/js/textstyle.js';
test('text style (owner 2026-12-14): defaults are plain, silly numbers are limited, size % is a factor, font is Regular / Italic only', () => {
  assert.ok(isPlain({})); assert.ok(isPlain(null)); assert.deepEqual(normStyle({}), STYLE_DEFAULTS);
  assert.equal(sizeK({ size: 150 }), 1.5); assert.equal(sizeK({ size: 'x' }), 1); assert.equal(sizeK({ size: 5000 }), 5);
  assert.equal(normStyle({ shadowColor: 'nonsense' }).shadowColor, '#000000'); assert.equal(normStyle({ shadowColor: '#abc' }).shadowColor, '#aabbcc');
  assert.equal(familyOf({}, { regular: 'R', italic: 'I' }), '"R"'); assert.equal(familyOf({ italic: true }, { regular: 'R', italic: 'I' }), '"I"');
  assert.ok(!isPlain({ shadow: true }));
  assert.equal(captionSplit(true, 'x', 175, 2).capH, 70); assert.equal(captionSplit(true, 'x', 175, 10).capH, 88);
});
test('text style: saved settings of the first caption version (flat shadow keys) become a style; every style slot is an object', () => {
  const c = fixStyles({ title: { s1: 'junk' }, qrCapShadow: true, qrCapShadowColor: '#ff0000' });
  assert.equal(c.qrCapSt.shadow, true); assert.equal(c.qrCapSt.shadowColor, '#ff0000'); assert.deepEqual(c.title.s1, {}); assert.ok(!('qrCapShadow' in c));
});
