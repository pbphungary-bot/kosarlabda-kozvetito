// Scoreboard graphic (Eredményjelző): the small score bug of the Hunbasket broadcast, drawn by us for the games whose broadcast has none (KSC Szekszárd, BKG, ETO Basket).
// Pure rules, no DOM. Owner 2026-12-09: no clock; team fouls and timeouts left are welcome; in Hungary a team has 2 timeouts in the first half and 3 in the second.
import { clubAbbr, clubIdStrict } from './clubs.js';

/** Timeouts a team has in the half (or overtime) of this period: 2 in the first half (periods 1–2), 3 in the second (3–4), 1 in each overtime. */
export const timeoutAllowance = period => (period <= 2 ? 2 : period <= 4 ? 3 : 1);
/** The periods that share one allowance with this period (unused first-half timeouts do not carry over). */
export const halfPeriods = period => (period <= 2 ? [1, 2] : period <= 4 ? [3, 4] : [period]);
/** Timeouts a team has left in the current half / overtime. `game.timeoutsByPeriod[side]` = timeouts taken per period (from the feed's timeout events). */
export function timeoutsLeft(game, side) {
  const period = game?.clock?.period || 1, used = halfPeriods(period).reduce((n, p) => n + ((game?.timeoutsByPeriod?.[side] || [])[p - 1] || 0), 0);
  return { left: Math.max(0, timeoutAllowance(period) - used), allowance: timeoutAllowance(period) };
}
/** Team fouls of the current period (the five segments above a team): five = the bonus. */
export const teamFouls = (game, side) => ((game?.foulsByPeriod?.[side] || [])[(game?.clock?.period || 1) - 1] || 0);
/** "1ST" … "4TH", "OT", "2OT" like the broadcast's bar. */
export const periodText = period => (period <= 4 ? ['1ST', '2ND', '3RD', '4TH'][Math.max(1, period) - 1] : period === 5 ? 'OT' : `${period - 4}OT`);
export const SCORE_MODES = { name: 'Csak a rövid név', both: 'Logó + rövid név', logo: 'Csak a logó' };
export const scoreMode = m => (SCORE_MODES[m] ? m : 'both'); // default: logo + short name (owner 2026-12-09: the logos belong on it)
/** The code shown for a team: the owner's own text for this game when there is one (max 4 letters / digits), else the club's code. */
export function teamCode(league, game, side, override) {
  const o = String(override ?? '').trim().toUpperCase().replace(/[^A-Z0-9ÁÉÍÓÖŐÚÜŰ]/g, '').slice(0, 4);
  if (o) return o;
  const t = game.teams[side];
  return clubAbbr(league, clubIdStrict(league, t.short) || clubIdStrict(league, t.name) || null, t.short || t.name);
}
