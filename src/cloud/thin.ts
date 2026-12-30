import type { MobSave } from '../entity/mobs.ts';
import { SPECIES } from '../entity/species.ts';
import type { StoneSave } from '../game/waystones.ts';
import type { RealmSave } from '../server/realm.ts';
import { homesteadAt } from '../world/gen/structures.ts';
import type { Terrain } from '../world/gen/terrain.ts';
import { VILLAGES, hamletIn, villageIn } from '../world/gen/villages.ts';

/** People and their guards and cats, which live in one place, and whoever is only there once. */
const SETTLED = new Set<string>(['settler', 'iron_golem', 'cat', 'pedlar', 'great_angler', 'dragon', 'barrow_king', 'pegasus']);
/** Nobody would miss it: a wild one like those that come with every piece of land. */
const wild = (m: MobSave) => !SETTLED.has(m.kind) && !!SPECIES[m.kind] && !SPECIES[m.kind].hostile && !SPECIES[m.kind].boss && !m.owner && !m.tied && !m.saddled && !m.sheared && !m.packs && !m.load && !m.held && !m.stray;

/** Whether a piece of land belongs to a village, of the first day or of today: which of the two a world has is only known once it is awake. */
const inVillage = (t: Terrain, x: number, z: number) => [hamletIn, villageIn].some((at) => { const q = at(t, Math.floor(x / VILLAGES), Math.floor(z / VILLAGES)); return !!q && q.x1 >= x && q.x0 <= x + 31 && q.z1 >= z && q.z0 <= z + 31; });

export const sleepers = (s: RealmSave) => (s.mobs.asleep as [number, MobSave[]][]).reduce((n, [, l]) => n + l.length, 0);

/**
 * The herds of every piece of land that anybody ever saw are kept, and a public server has little room. Once there are more than `most` animals asleep, the
 * herds go that nobody has seen for longest, and their land is settled anew when somebody comes back. Where people have built, or live, everybody stays.
 */
export function thin(s: RealmSave, terrain: Terrain, built: (chunk: number) => boolean, most: number): RealmSave {
  let n = sleepers(s);
  if (n <= most) return s;
  const gone = new Set<number>(), asleep = (s.mobs.asleep as [number, MobSave[]][]).filter(([k, l]) => {
    if (n <= most * 0.8 || built(k) || !l.every(wild)) return true;
    const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768, h = homesteadAt(terrain, Math.floor(cx / 7), Math.floor(cz / 7));
    if ((h && h.x >> 5 === cx && h.z >> 5 === cz) || inVillage(terrain, cx * 32, cz * 32)) return true; // what stands in their pens never comes back
    n -= l.length;
    gone.add(k);
    return false;
  });
  return { ...s, mobs: { ...s.mobs, chunks: s.mobs.chunks.filter((k) => !gone.has(k)), asleep: asleep as RealmSave['mobs']['asleep'] } };
}

/** Without what those people had with them, how they looked and what waystones know about them, by lower-case names. A waystone of theirs belongs to the next one who touches it. Their animals stay as they are. */
export function without(s: RealmSave, gone: ReadonlySet<string>): RealmSave {
  const left = <T extends [string, ...unknown[]]>(l: T[] = []) => l.filter(([n]) => !gone.has(n));
  const stones = (s.sim.stones ?? []).map(([at, name, owner, known]): StoneSave[number] => [at, name, owner !== null && gone.has(owner) ? null : owner, known.filter((n) => !gone.has(n))]);
  return { ...s, people: left(s.people), numbers: left(s.numbers), looks: left(s.looks), slept: left(s.slept), sim: { ...s.sim, stones } };
}
