// Sound for the two insert pages (Webshop, Corner), owner request 2026-12-03:
// the sound is ALWAYS the video clip's own audio, and it starts when the clip starts (Webshop: when the phone has arrived and the slide begins,
// Corner: when the box is open); the roll-in / slide-in is silent unless the operator adds an optional "soundbite" (one uploaded audio file).
// Everything is OFF by default (`sound.on`), so a page without the tick behaves exactly as before.
// Pure part (cue lists) is unit-tested (tests/soundmix.test.mjs); the browser part decodes the files, mixes them with an OfflineAudioContext
// (frame-by-frame MP4: AAC through WebCodecs), schedules them on a live AudioContext (preview, real-time recording).

export const INTRO_ID = 'snd-intro'; // key of the soundbite file in the page's IndexedDB store (next to the videos)
export const SOUND_DEFAULTS = { on: false, clip: true, vol: 100, introId: null, introName: '', introAt: 0, introVol: 100 };

const num = (v, d) => (Number.isFinite(+v) && v !== '' && v !== null ? +v : d);
export const normSound = s => {
  const o = { ...SOUND_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  return { on: !!o.on, clip: o.clip !== false, vol: Math.min(200, Math.max(0, num(o.vol, 100))), introId: o.introId || null, introName: String(o.introName || ''), introAt: Math.max(0, num(o.introAt, 0)), introVol: Math.min(200, Math.max(0, num(o.introVol, 100))) };
};

/** A cue = one sound on the loop's timeline: { id (file key), at (s from the loop start), dur (max seconds it may sound), gain (0..2), label }. */
function introCue(sd) { return sd.introId ? [{ id: sd.introId, at: sd.introAt, dur: Infinity, gain: sd.introVol / 100 * sd.vol / 100, label: sd.introName || 'hangeffekt' }] : []; }

/** Webshop: every video slide's own sound starts at its slide clock 0 (after the phone has arrived) and ends with the slide. */
export function webshopCues(cfg, tl) {
  const sd = normSound(cfg.sound); if (!sd.on) return [];
  const cues = [];
  if (sd.clip) (cfg.photos || []).forEach((p, i) => { if (p && p.kind === 'video' && p.vid && tl.durs[i] > 0) cues.push({ id: p.vid, at: tl.showStart + tl.starts[i], dur: Math.min(tl.durs[i], +p.vdur > 0 ? +p.vdur : Infinity), gain: sd.vol / 100, label: p.name || 'videó' }); });
  return cues.concat(introCue(sd));
}
/** Corner: the video's own sound starts when the box is open (the video's clock 0) and ends with the open phase. */
export function cornerCues(cfg, tl) {
  const sd = normSound(cfg.sound); if (!sd.on) return [];
  const c = cfg.content || {}, cues = [];
  if (sd.clip && c.kind === 'video' && c.vid) cues.push({ id: c.vid, at: tl.showStart, dur: Math.min(tl.hold, +c.vdur > 0 ? +c.vdur : Infinity), gain: sd.vol / 100, label: c.name || 'videó' });
  return cues.concat(introCue(sd));
}

// ───────────────────────── browser part ─────────────────────────
/** Decodes the audio track of a video / audio file (an OfflineAudioContext only decodes; playback resamples). null = no audio track / not decodable. */
export async function decodeBlob(blob) {
  try { return await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer()); } catch (e) { return null; }
}
/** id → AudioBuffer | null for every file the cues need; `cache` keeps what was decoded before (delete an id when its file changes). */
export async function loadBuffers(cues, getBlob, cache) {
  for (const c of cues) {
    if (cache.has(c.id)) continue;
    let b = null; try { const blob = await getBlob(c.id); if (blob) b = await decodeBlob(blob); } catch (e) { b = null; }
    cache.set(c.id, b);
  }
  return cache;
}
/** Starts every cue on `ctx` so that loop second `fromT` sounds at context time `when`; returns the started nodes (stop them to cancel). A short fade-out avoids a click where a clip is cut. */
export function scheduleCues(ctx, dest, cues, bufs, fromT, when, total) {
  const nodes = [];
  for (const c of cues) {
    const b = bufs.get(c.id); if (!b) continue;
    const end = Math.min(c.at + Math.min(c.dur, b.duration), total); if (end <= fromT) continue;
    const off = Math.max(0, fromT - c.at), delay = Math.max(0, c.at - fromT), len = end - c.at - off; if (len <= 0) continue;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b;
    const t0 = when + delay; g.gain.setValueAtTime(c.gain, t0); g.gain.setValueAtTime(c.gain, t0 + Math.max(0, len - 0.03)); g.gain.linearRampToValueAtTime(0, t0 + len);
    src.connect(g); g.connect(dest); src.start(t0, off, len); nodes.push(src);
  }
  return nodes;
}
/** The whole loop's sound as one stereo AudioBuffer (null when no cue has a sound). */
export async function renderMix(cues, bufs, total, rate = 48000) {
  if (!cues.some(c => bufs.get(c.id))) return null;
  const oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * rate)), rate);
  scheduleCues(oc, oc.destination, cues, bufs, 0, 0, total);
  return oc.startRendering();
}
/** Which audio codec can this browser put into the frame-by-frame MP4? AAC when it can (plays everywhere), else Opus (Chromium without proprietary codecs; OBS / VLC / ffmpeg play it). null = none. */
export async function pickAudioCodec(rate = 48000) {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
  for (const [enc, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const r = await AudioEncoder.isConfigSupported({ codec: enc, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 }).catch(() => null);
    if (r && r.supported) return { enc, mux };
  }
  return null;
}
/** Encodes the mix into an mp4-muxer created with `audio: { codec: codec.mux, numberOfChannels: 2, sampleRate }`. */
export async function encodeAudio(mix, muxer, codec) {
  const rate = mix.sampleRate; let err = null;
  const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => { err = e; } });
  enc.configure({ codec: codec.enc, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 });
  const L = mix.getChannelData(0), R = mix.getChannelData(Math.min(1, mix.numberOfChannels - 1)), N = 4096;
  for (let i = 0; i < mix.length; i += N) {
    const n = Math.min(N, mix.length - i), data = new Float32Array(n * 2); data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / rate), data });
    enc.encode(ad); ad.close(); if (err) throw err;
  }
  await enc.flush(); enc.close(); if (err) throw err;
}

/** The preview's sound: starts the cues at loop second `fromT`; `stop()` cancels. Needs a user gesture once (browser rule), otherwise it stays silent. */
export function makePreview(getCues, getTotal, getBlob) {
  const cache = new Map(); let ac = null, nodes = [], seq = 0;
  const stop = () => { seq++; for (const n of nodes) { try { n.stop(); } catch (e) { /* already stopped */ } } nodes = []; };
  return {
    stop, cache,
    async start(fromT) {
      stop(); const my = seq, cues = getCues(); if (!cues.length) return;
      await loadBuffers(cues, getBlob, cache); if (my !== seq) return;
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); try { await ac.resume(); } catch (e) { /* no gesture yet */ }
      if (ac.state !== 'running' || my !== seq) return;
      nodes = scheduleCues(ac, ac.destination, cues, cache, fromT, ac.currentTime + 0.03, getTotal());
    },
    forget(id) { cache.delete(id); },
  };
}

/** Wires the sound section (ids sndOn, sndClip, sndVol, sndIntro, sndIntroName, sndIntroAt, sndIntroVol, sndIntroClear, sndNote) of either page. */
export function bindSoundUi({ $, getCfg, save, idb, preview, onChange }) {
  const sd = () => (getCfg().sound = normSound(getCfg().sound));
  const show = () => {
    const s = sd(); $('sndOn').checked = s.on; $('sndClip').checked = s.clip; $('sndVol').value = s.vol; $('sndIntroAt').value = s.introAt; $('sndIntroVol').value = s.introVol;
    $('sndIntroName').textContent = s.introId ? `Hangeffekt: ${s.introName}` : 'Nincs hangeffekt feltöltve.'; $('sndIntroClear').hidden = !s.introId;
    $('sndFields').hidden = !s.on;
  };
  const upd = () => { save(); show(); onChange(); };
  $('sndOn').onchange = () => { sd().on = $('sndOn').checked; upd(); };
  $('sndClip').onchange = () => { sd().clip = $('sndClip').checked; upd(); };
  $('sndVol').oninput = () => { const v = parseFloat($('sndVol').value); if (v >= 0) { sd().vol = v; save(); onChange(); } };
  $('sndIntroAt').oninput = () => { const v = parseFloat($('sndIntroAt').value); sd().introAt = v >= 0 ? v : 0; save(); onChange(); };
  $('sndIntroVol').oninput = () => { const v = parseFloat($('sndIntroVol').value); if (v >= 0) { sd().introVol = v; save(); onChange(); } };
  $('sndIntro').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 20 * 1024 * 1024) { $('sndNote').textContent = 'A hangfájl legfeljebb 20 MB lehet.'; return; }
    await idb.put(INTRO_ID, f); preview.forget(INTRO_ID); const s = sd(); s.introId = INTRO_ID; s.introName = f.name; upd();
  };
  $('sndIntroClear').onclick = async () => { await idb.del(INTRO_ID).catch(() => {}); preview.forget(INTRO_ID); const s = sd(); s.introId = null; s.introName = ''; upd(); };
  show();
  return { show };
}

/** Section markup shared by both pages (inserted into <details class="box" data-key="sound">). */
export const SOUND_HTML = `
      <div class="row"><label class="chk"><input type="checkbox" id="sndOn"> Hang (a felvételben és az előnézetben)</label></div>
      <div id="sndFields">
        <div class="row"><label class="chk"><input type="checkbox" id="sndClip"> A videó saját hangja (akkor indul, amikor a videó)</label><label>hangerő % <input type="number" id="sndVol" min="0" max="200" step="5"></label></div>
        <div class="row"><label>Hangeffekt a bejövetelhez (nem kötelező) <input type="file" id="sndIntro" accept="audio/*"></label><button type="button" id="sndIntroClear" class="ghost">Törlés</button></div>
        <div class="row"><span id="sndIntroName"></span></div>
        <div class="row"><label>indul (mp a kör elejétől) <input type="number" id="sndIntroAt" min="0" step="0.1"></label><label>hangerő % <input type="number" id="sndIntroVol" min="0" max="200" step="5"></label></div>
        <small class="hint" id="sndNote"></small>
      </div>
      <small class="hint">Alapból nincs hang. A videó saját hangja pontosan akkor indul, amikor a videó elindul. A bejövetel (becsúszás) alapból néma; ide egy hangfájl tehető. Az átlátszó WebM valós időben veszi fel (a hang a képpel egy időben indul, de itt a szinkron a gép terhelésétől kicsit függhet). A kocka-kocka MP4 hangja AAC (vagy, ha a böngésző azt nem tudja, Opus; az OBS és a VLC mindkettőt játssza). Ha a böngésző egyiket sem tudja kódolni, a fájl hang nélkül készül, és ezt kiírja.</small>`;
