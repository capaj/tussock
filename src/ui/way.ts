import { clamp } from '../core/math.ts';
import { realmOf } from '../world/realms.ts';

export interface Spot { x: number; y: number; z: number }
/** Where something is for somebody who stands somewhere and looks somewhere. */
export interface Way { /** Degrees clockwise from straight ahead, -180..180. */ off: number; /** Metres, or Infinity to another world, where no compass points. */ away: number; /** Well above (1) or below (-1), so that going there also means climbing. */ rise: number }

export const DEG = 180 / Math.PI;
/** The view looks towards -z, which is north, at yaw 0. */
export function wayTo(from: Spot, yaw: number, to: Spot): Way {
  if (realmOf(from.x) !== realmOf(to.x)) return { off: 0, away: Infinity, rise: 0 };
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, flat = Math.hypot(dx, dz), turn = (Math.atan2(dx, -dz) + yaw) * DEG;
  return { off: ((((turn + 180) % 360) + 360) % 360) - 180, away: Math.hypot(flat, dy), rise: Math.abs(dy) > 8 && Math.abs(dy) > flat * 0.35 ? Math.sign(dy) : 0 };
}
/** Which way somebody looks, in degrees clockwise from north, 0..360. */
export const northOf = (yaw: number) => (((-yaw * DEG) % 360) + 360) % 360;
/** How big somebody's dot is: full size nearby, less than half far off. */
export const sizeAt = (away: number) => 1 - 0.58 * clamp(Math.log(Math.max(1, away) / 24) / Math.log(400 / 24), 0, 1);
/** How somebody says it who is not there. */
export const yonder = (x: number) => ['in the Overworld', 'in the Nether', 'in the End'][realmOf(x)]!;
export const metres = (away: number) => (away < 1000 ? `${Math.round(away)} m` : `${(away / 1000).toFixed(1)} km`);
/** How good a line is, from its ms: 4 like at home .. 1 hard to play with, 0 = not known yet. */
export const lineOf = (ms: number) => (ms < 0 ? 0 : ms <= 60 ? 4 : ms <= 150 ? 3 : ms <= 300 ? 2 : 1);
