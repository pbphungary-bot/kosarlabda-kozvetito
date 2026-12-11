// Shared by the OBS page (scoreboard-overlay.html) and the control page (scoreboard.html): polls the central computer's state of a game (every 0.5 s) and the netcasting feed
// (every 1 s, relayed by the server), computes the picture and draws it. An error never changes the picture (the last good one stays).
import { loadFonts } from './engine.js';
import { decodeFeed, parseGame, gameCode } from './live.js';
import { fullState, viewOf } from './scoreboard-state.js';
import { drawBoard } from './scoreboard-anim.js';

export const STATE_MS = 500, FEED_MS = 1000;
const leagueOf = code => (/^w/.test(code) ? 'women' : 'men');

export function startBoard({ canvas, game, token = '', onChange = () => {}, dir = '' }) {
  const code = gameCode(game), league = code ? leagueOf(code) : 'men', q = t => `game=${code}${token ? '&token=' + encodeURIComponent(token) : ''}${t || ''}`;
  const S = { state: fullState(), rev: -1, offset: 0, feed: null, feedText: null, status: 'indul…', mark: null, logos: {}, logoImgs: {}, seq: 0, lastKey: '', draws: 0, ready: false };
  const now = () => Date.now() / 1000 + S.offset; // server time
  const view = () => viewOf(S.state, S.feed, league, now());
  function paint(force) {
    const v = view(), key = JSON.stringify(v);
    if (!force && key === S.lastKey) return;
    for (const side of ['home', 'away']) { // club logos (graphics/logos/<league>/<id>.png), loaded once; a redraw follows when one arrives
      const id = v[side].logo, k = `${league}/${id}`;
      if (!id) { S.logos[side] = null; continue; }
      if (S.logoImgs[k]) S.logos[side] = S.logoImgs[k] || null;
      else if (S.logoImgs[k] === undefined) { S.logoImgs[k] = false; const img = new Image(); img.onload = () => { S.logoImgs[k] = img; paint(true); }; img.src = `${dir}logos/${k}.png`; S.logos[side] = null; }
    }
    S.lastKey = key; S.draws++; drawBoard(canvas, v, S.mark, S.logos); onChange(S, v);
  }
  async function getState() {
    const seq = S.seq, t0 = Date.now() / 1000, r = await fetch(new URL(`../scoreboard-state?${q()}`, location.href), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás vagy hiányzó kulcs a linkben' : `a kiszolgáló ${r.status}`);
    const j = await r.json();
    if (seq !== S.seq) return; // a click was made while this was loading: it must not be overwritten (the next poll brings the saved state)
    S.offset = j.now - (t0 + Date.now() / 1000) / 2; S.rev = j.rev; S.state = fullState(j.state); paint();
  }
  async function getFeed() {
    const r = await fetch(new URL(`../live?game=${code}&kind=full${token ? '&token=' + encodeURIComponent(token) : ''}`, location.href), { cache: 'no-store' });
    if (!r.ok) throw new Error(`a meccs adatforrása nem érhető el (${r.status})`);
    const text = await r.text();
    if (text === S.feedText) return;
    S.feedText = text; const f = decodeFeed(text); if (f) { S.feed = parseGame(f, code); paint(); }
  }
  const guarded = (fn, tag) => { let busy = false; return async () => { if (busy) return; busy = true; try { await fn(); S.status = 'rendben'; } catch (e) { S.status = `${tag}: ${e.message} (az utolsó jó kép marad)`; } finally { busy = false; onChange(S, null); } }; };
  /** Send a patch: applied here at once (optimistic), saved on the central computer, the answer replaces the local copy. */
  async function patch(p) {
    S.seq++; S.state = fullState({ ...S.state, ...p, clock: p.clock ? { ...S.state.clock, ...p.clock, at: now() } : S.state.clock, shot: p.shot ? { ...S.state.shot, ...p.shot, at: now() } : S.state.shot }); paint();
    const r = await fetch(new URL(`../scoreboard-state?${q()}`, location.href), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patch: p }) });
    if (!r.ok) throw new Error(r.status === 403 ? 'hibás kulcs' : `a kiszolgáló ${r.status}`);
    const j = await r.json(); S.seq++; S.rev = j.rev; S.state = fullState(j.state); paint();
  }
  const tickState = guarded(getState, 'állapot'), tickFeed = guarded(getFeed, 'adat');
  (async () => {
    try { await loadFonts(dir + 'fonts/'); } catch { /* the page still works with the fallback font */ }
    await new Promise(res => { const img = new Image(); img.onload = () => { S.mark = img; res(); }; img.onerror = res; img.src = dir + 'assets/partners/board/hunbasket-mark.png'; });
    S.ready = true; await tickState(); await tickFeed(); paint(true);
    setInterval(tickState, STATE_MS); setInterval(tickFeed, FEED_MS); setInterval(() => paint(), 200); // the clock counts between two answers
    document.body.dataset.ready = '1';
  })();
  return { S, code, league, view, now, patch, paint: () => paint(true) };
}
