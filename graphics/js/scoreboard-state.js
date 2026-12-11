// Own scoreboard (owner 2026-12-11, graphics/scoreboard.html): the small Hunbasket score bar, fed automatically from the netcasting feed, by hand, or a mix per item.
// Pure rules, no DOM. The state lives on the central computer (/scoreboard-state, patches); every browser computes the same picture from it.
import { teamFouls, timeoutsLeft, timeoutAllowance, teamCode, scoreMode } from './scoreboard.js';
import { clubIdStrict } from './clubs.js';

export const SRC_ITEMS = { score: 'Pontszám', period: 'Negyed', fouls: 'Csapathibák', timeouts: 'Időkérések' };
export const DEFAULT_STATE = {
  src: { score: 'auto', period: 'auto', fouls: 'auto', timeouts: 'auto' }, // per item: 'auto' (feed) | 'manual' (the buttons)
  score: { home: 0, away: 0 }, fouls: { home: 0, away: 0 }, timeouts: { home: 0, away: 0 }, // manual values; timeouts = used in this half / overtime
  period: 1, names: { home: '', away: '' },
  clock: { secs: 600, running: false, at: 0 }, shot: { secs: 24, running: false, at: 0, on: false },
  opts: { clock: true, timeouts: true, mode: 'both', credit: 'Az MTVA hozzájárulásával' },
};
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
const side2 = (o, d = 0) => ({ home: num(o?.home, d), away: num(o?.away, d) });

/** The state with every missing key filled in (a game nobody touched yet shows the defaults). */
export function fullState(s = {}) {
  const d = DEFAULT_STATE;
  return {
    src: { ...d.src, ...(s.src || {}) },
    score: side2(s.score), fouls: side2(s.fouls), timeouts: side2(s.timeouts),
    period: Math.max(1, Math.min(12, Math.round(num(s.period, 1)))),
    names: { home: String(s.names?.home ?? ''), away: String(s.names?.away ?? '') },
    clock: { ...d.clock, ...(s.clock || {}) }, shot: { ...d.shot, ...(s.shot || {}) },
    opts: { ...d.opts, ...(s.opts || {}) },
  };
}

/** Seconds left on a stopwatch-like counter { secs, running, at } at server time `now` (it stops at 0). */
export const secsLeft = (c, now) => Math.max(0, c.running ? c.secs - Math.max(0, now - (c.at || now)) : c.secs);
/** "9:25" (below 1 minute the tenths are not shown: whole seconds, like the broadcast's bar). */
export const clockText = secs => { const s = Math.ceil(Math.max(0, secs) - 1e-9); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** "1ST" … "4TH", then OT1, OT2, OT3 … (owner's wording). */
export const periodLabel = period => (period <= 4 ? ['1ST', '2ND', '3RD', '4TH'][Math.max(1, period) - 1] : `OT${period - 4}`);
/** Length of a period in seconds: 10 minutes, overtime 5. */
export const periodSecs = period => (period <= 4 ? 600 : 300);

/** What is drawn: every item from the feed (`game` from live.js parseGame, may be null) or from the manual values, as the state says. A missing feed shows "–", nothing is invented. */
export function viewOf(state, game, league, now) {
  const s = fullState(state), auto = k => s.src[k] === 'auto';
  const period = auto('period') ? (game ? (game.finished ? null : game.clock.period) : null) : s.period;
  const view = { period, periodText: auto('period') ? (!game ? '–' : game.finished ? 'VÉGE' : periodLabel(period)) : periodLabel(period) };
  const per = period || (game?.clock?.period ?? 4), allow = timeoutAllowance(per);
  for (const side of ['home', 'away']) {
    const code = s.names[side].trim() ? teamCode(league, { teams: { [side]: { short: '', name: '' } } }, side, s.names[side]) : game ? teamCode(league, game, side) : side === 'home' ? 'HAZ' : 'VEN';
    const used = s.timeouts[side];
    view[side] = {
      code,
      score: auto('score') ? (game ? String(game.score[side]) : '–') : String(s.score[side]),
      fouls: auto('fouls') ? (game ? teamFouls(game, side) : 0) : s.fouls[side],
      toLeft: auto('timeouts') ? (game ? timeoutsLeft(game, side).left : 0) : Math.max(0, allow - used),
    };
  }
  for (const side of ['home', 'away']) { const t = game?.teams?.[side]; view[side].logo = t ? (clubIdStrict(league, t.short) || clubIdStrict(league, t.name) || null) : null; }
  view.mode = scoreMode(s.opts.mode); // 'both' (logo + short name, default) | 'name' | 'logo'
  view.toAllow = allow;
  view.timeouts = !!s.opts.timeouts;
  view.clockText = s.opts.clock ? clockText(secsLeft(s.clock, now)) : null;
  view.shotText = s.opts.clock && s.shot.on ? String(Math.ceil(secsLeft(s.shot, now) - 1e-9)) : null;
  view.shotWarn = view.shotText !== null && Number(view.shotText) <= 5;
  view.credit = String(s.opts.credit ?? '');
  return view;
}

/** Patch for a change of the manual period: the new period starts with no team fouls; the timeouts used start again when the half changes (2 + 3 + 1 per overtime). */
export function periodPatch(state, period) {
  const s = fullState(state), p = Math.max(1, Math.min(12, Math.round(period)));
  const patch = { period: p, fouls: { home: 0, away: 0 } };
  if (timeoutAllowance(p) !== timeoutAllowance(s.period) || p > 4 || (p <= 2) !== (s.period <= 2)) patch.timeouts = { home: 0, away: 0 };
  patch.clock = { secs: periodSecs(p), running: false };
  if (s.shot.on) patch.shot = { ...s.shot, secs: 24, running: false };
  return patch;
}
/** Patches of the clock buttons. `now` = server time; the server stamps `at`. */
export function clockPatch(state, now, what, arg) {
  const s = fullState(state), left = secsLeft(s.clock, now), shotLeft = secsLeft(s.shot, now);
  switch (what) {
    case 'toggle': { const run = !s.clock.running; return { clock: { secs: left, running: run }, ...(s.shot.on ? { shot: { on: true, secs: shotLeft, running: run } } : {}) }; }
    case 'set': return { clock: { secs: Math.max(0, Math.round(arg)), running: false } };
    case 'nudge': return { clock: { secs: Math.max(0, left + arg), running: s.clock.running } };
    case 'shot': return { shot: { on: true, secs: arg, running: s.clock.running } }; // 24 / 14 start again, running with the game clock
    case 'shotOff': return { shot: { on: false, secs: 24, running: false } };
    default: return {};
  }
}
