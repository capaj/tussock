import { Rng, hash3 } from '../core/math.ts';
import { FACING } from '../game/places.ts';
import { COATS, coatOf, type Calling } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { Biome } from '../world/gen/biomes.ts';
import { things } from '../world/gen/houses.ts';
import { BEDS, front, kerb, lane, spot, type HouseKind, type Plot, type Village } from '../world/gen/villages.ts';
import type { MobKey } from './species.ts';
import type { Spot } from './wit.ts';

/** What people do in which house. */
const CALLING: Partial<Record<HouseKind, Calling>> = { smithy: 'smith', library: 'scribe', mapper: 'mapper', mason: 'mason', weaver: 'weaver', butcher: 'butcher', tanner: 'tanner', fletcher: 'hunter', chapel: 'healer', fisher: 'fisher', farm: 'farmer', field: 'farmer' };

/** Somebody who belongs to a village from the first day. */
export interface Dweller {
  kind: MobKey;
  /** The piece of land together with which they come into being. */
  cx: number; cz: number;
  /** Where they are by day and by night, in the middle of a cell. */
  day: Spot; night: Spot;
  young: boolean;
  coat?: number;
  /** What they know from the beginning. */
  own?: Record<string, number>;
}

/** Inside a house, right behind its door. */
export const indoors = (p: Plot): Spot => { const [x, z] = spot(p, p.w >> 1, p.d - 2); return [x, p.y, z]; };
/** The middle of the place where somebody works. */
export const worksite = (p: Plot): Spot => { const [x, z] = spot(p, p.w >> 1, p.d >> 1); return [x, p.y, z]; };
const beds = new WeakMap<Village, number>();
/** How many people a village has room for. */
export function room(v: Village): number { let n = beds.get(v); if (n === undefined) beds.set(v, (n = v.plots.reduce((k, p) => k + (BEDS[p.kind] ?? 0), 0))); return n; }
/** Where somebody with this trade could work, as close to their home as possible. */
export function employ(v: Village, job: Calling, [x, , z]: Spot): Spot | null {
  let best = Infinity, at: Spot | null = null;
  for (const p of v.plots) if (CALLING[p.kind] === job) { const s = worksite(p), d = (s[0] - x) ** 2 + (s[2] - z) ** 2; if (d < best) { best = d; at = s; } }
  return at;
}
/** The house somebody belongs to who stands here. */
export function lodging(v: Village, x: number, z: number): Spot | null {
  let best = Infinity, at: Spot | null = null;
  for (const p of v.plots) if (BEDS[p.kind]) { const s = indoors(p), d = (s[0] - x) ** 2 + (s[2] - z) ** 2; if (d < best) { best = d; at = s; } }
  return at;
}

const known = new WeakMap<Village, Dweller[]>();
/** Everybody who lives in a village when somebody comes there for the first time: as many people as there are beds, each with something to do, and all their animals. */
export function town(v: Village): Dweller[] {
  let all = known.get(v);
  if (!all) known.set(v, (all = v.lost ? ghosts(v) : people(v)));
  return all;
}

const mid = ([x, y, z]: Spot): Spot => [x + 0.5, y, z + 0.5];
/** On the street in front of a house. */
const outside = (v: Village, p: Plot, r: Rng): Spot => mid(lane(v, kerb(v, ...front(p)), r.int(-1, 1)));

function people(v: Village): Dweller[] {
  const r = new Rng(hash3(v.i, 17, v.j, v.seed)), out: Dweller[] = [], works = v.plots.filter((p) => CALLING[p.kind]), took = new Map<Plot, number>();
  const join = (p: Plot, kind: MobKey, day: Spot, night = day, young = false, coat?: number, own?: Record<string, number>) => { out.push({ kind, cx: p.x >> 5, cz: p.z >> 5, day, night, young, coat, own }); };
  /** The next place that needs somebody, not too far from home. Every one gets one before any gets two, and then the fields come first. */
  const work = ([x, , z]: Spot): Plot | null => {
    let best = Infinity, found: Plot | null = null;
    for (const p of works) { const s = worksite(p), d = (took.get(p) ?? 0) * 1000 - (took.get(p) && CALLING[p.kind] === 'farmer' ? 500 : 0) + Math.sqrt((s[0] - x) ** 2 + (s[2] - z) ** 2); if (d < best) { best = d; found = p; } }
    if (found) took.set(found, (took.get(found) ?? 0) + 1);
    return found;
  };
  for (const p of v.plots) {
    const n = BEDS[p.kind];
    if (!n) continue;
    const kids = n > 3 ? r.int(1, 2) : n > 1 && r.chance(0.35) ? 1 : 0, home = indoors(p), [hx, hy, hz] = home;
    for (let k = 0; k < n; k++) {
      const young = k >= n - kids, [nx, nz] = spot(p, (p.w >> 1) + [0, -1, 1, 0][k % 4]!, p.d - (k > 2 ? 3 : 2)), post = young ? null : work(home), at = post && worksite(post);
      join(p, 'settler', outside(v, post && r.chance(0.7) ? post : p, r), mid([nx, p.y, nz]), young, post ? coatOf(CALLING[post.kind]!, r.chance(0.5)) : r.int(0, COATS - 1), { hx, hy, hz, ...(at ? { px: at[0], py: at[1], pz: at[2] } : {}) });
    }
  }
  // somebody has to look after all of them, and starts beside the bell
  const [gx, gz] = spot(v.plots[0]!, 4, 12), post: Spot = [gx, v.plots[0]!.y, gz], dry = v.biome === Biome.Dunes || v.biome === Biome.Canyon, homes = v.plots.filter((p) => BEDS[p.kind]);
  join(v.plots[0]!, 'iron_golem', mid(post), mid(post), false, 0, { made: 0, x: post[0], y: post[1], z: post[2] });
  for (let k = Math.max(1, Math.min(5, room(v) >> 2)); k > 0; k--) { const p = r.pick(homes), at = outside(v, p, r); join(p, 'cat', at); }
  for (const p of v.plots) {
    const put = (kind: MobKey, u: number, w: number, young = false) => { const [x, z] = spot(p, u, w); join(p, kind, mid([x, p.y, z]), undefined, young); };
    switch (p.kind) {
      case 'pen': {
        const kind = r.pick<MobKey>(dry ? ['drumlin', 'llama', 'drumlin'] : ['drumlin', 'shagbrow', 'pig', 'drumlin']), n = r.int(2, 4);
        for (let k = 0; k < n; k++) if (k < 3) put(kind, 3 + k * 2, p.d - (k & 1 ? 3 : 2)); else put(kind, 2, 3, true);
        if (r.chance(0.5)) for (let k = r.int(2, 3); k > 0; k--) put('hen', 1 + k, p.d - 4 + (k & 1));
        break;
      }
      case 'weaver': put('drumlin', 9, 4); put('drumlin', 9, 6); break;
      case 'butcher': put(dry ? 'drumlin' : 'pig', 9, 4); put(dry ? 'drumlin' : 'pig', 9, 6); break;
      case 'stable': { const kind: MobKey = v.biome === Biome.Dunes ? 'camel' : r.chance(0.3) ? 'donkey' : 'horse'; put(kind, 3, p.d - 3); put(kind, p.w - 4, p.d - 3); break; }
      case 'grove': for (const q of things(v, p)) if ((q.v & 255) === B.HIVE) { const [dx, dz] = FACING[(q.v >> 8) & 3]!; for (let k = 0; k < 2; k++) join(p, 'bee', [q.x + dx + 0.5, q.y + 0.1 + k * 0.7, q.z + dz + 0.5]); } break; // before the door of their home
    }
  }
  return out;
}
/** Nobody has lived here for a long time, but not everybody has left. */
function ghosts(v: Village): Dweller[] {
  const r = new Rng(hash3(v.i, 18, v.j, v.seed)), out: Dweller[] = [];
  for (const p of v.plots) {
    if (!BEDS[p.kind]) continue;
    const at = mid(indoors(p)), street = outside(v, p, r);
    if (r.chance(0.8)) out.push({ kind: 'moonstruck', cx: p.x >> 5, cz: p.z >> 5, day: at, night: at, young: false, own: { stays: 1 } });
    if (r.chance(0.6)) out.push({ kind: 'cat', cx: p.x >> 5, cz: p.z >> 5, day: street, night: street, young: false });
  }
  return out;
}
