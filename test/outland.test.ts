import { describe, expect, it } from 'vitest';
import type { MobKey } from '../src/entity/species.ts';
import * as B from '../src/world/blocks.ts';
import { cageFor } from '../src/world/caged.ts';
import { findings, ruinsIn, type RuinKind } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, Terrain } from '../src/world/gen/terrain.ts';
import { END, HUB, LAVA, NETHER, ROOF, realmOf } from '../src/world/realms.ts';
import { Land, Workshop } from './workshop.ts';

const SEED = 7, t = new Terrain(SEED), land = new Land(SEED);
/** Real land with somebody in it whom nothing can hurt. */
function visit(x: number, y: number, z: number) {
  const w = new Workshop(10, B.STONE, land);
  Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map(), request: () => {} });
  const p = w.person(x, y, z);
  return { w, p };
}
type Visit = ReturnType<typeof visit>;
/** Only lets them come, for so many seconds, and says how many of whom did. */
function come({ w, p }: Visit, seconds: number) {
  const n: Partial<Record<MobKey, number>> = {};
  let most = 0;
  for (let i = 0; i < seconds * 5; i++) {
    w.tick += 4;
    const had = new Set(w.mobs.list);
    w.mobs.comers.tick(p);
    for (const m of w.mobs.list) if (!had.has(m)) { n[m.kind] = (n[m.kind] ?? 0) + 1; seen.push(m); }
    most = Math.max(most, w.mobs.list.length);
    if (i % 100 === 99) w.mobs.list.length = 0; // room for others
  }
  return { n, kinds: Object.keys(n).sort(), most };
}
/** As dark as in a cave, with so much light of fire everywhere. */
const lit = (block: number) => () => ({ sky: 0, block, warm: block, cool: 0 });
const seen: Workshop['mobs']['list'] = [];
/** Lets the spawner at a place do its work for so many seconds, and says how many of its kind there were around it at the most. */
function brood({ w }: Visit, at: { x: number; y: number; z: number }, kind: MobKey, seconds: number): number {
  let most = 0;
  w.sim.arrive(land.chunk(at.x >> 5, at.z >> 5));
  w.run(seconds * 20, () => { most = Math.max(most, w.mobs.list.filter((m) => m.kind === kind && Math.hypot(m.body.x - at.x, m.body.z - at.z) < 8).length); });
  return most;
}
/** Somewhere in the Nether where somebody can stand in a part of a kind. */
function standing(biome: number): [number, number, number] {
  for (let k = 0; k < 4000; k++) {
    const a = k * 2.4, d = 24 * Math.sqrt(k), x = Math.floor(HUB[NETHER] + Math.cos(a) * d), z = Math.floor(Math.sin(a) * d);
    if (land.biomeAt(x, z) !== biome) continue;
    if (ruinsIn(t, x - 80, z - 80, x + 80, z + 80, 'fort').length) continue;
    for (let y = LAVA + 3; y < 100; y++) if (B.OPAQUE[land.get(x, y - 1, z) & 255] && !land.get(x, y, z) && !land.get(x, y + 1, z)) return [x + 0.5, y, z + 0.5];
  }
  throw new Error(`nowhere to stand in ${biome}`);
}
const ruin = (kind: RuinKind, x = 0) => { for (let r = 400; r < 6400; r *= 2) { const q = ruinsIn(t, x - r, -r, x + r, r, kind); if (q[0]) return q[0]; } throw new Error(`no ${kind}`); };

describe('who lives beyond the portals', () => {
  it('is at home in one part of the Nether each, stands on firm ground and comes to nobody\'s feet', () => {
    const at = (b: number) => { const v = visit(...standing(b)); return { v, ...come(v, 240) }; };
    seen.length = 0;
    const wastes = at(Biome.Wastes), crimson = at(Biome.Crimson), warped = at(Biome.Warped), souls = at(Biome.Souls), deltas = at(Biome.Deltas);
    expect(wastes.n.hollow_brock).toBeGreaterThan((wastes.n.brock ?? 0) * 2);
    expect(crimson.kinds).toEqual(expect.arrayContaining(['brock', 'razorback']));
    expect(warped.kinds).toContain('lankin');
    expect(souls.kinds).toEqual(expect.arrayContaining(['dirge', 'skeleton']));
    expect(deltas.kinds).toContain('magma_slime');
    for (const { v, kinds, most } of [wastes, crimson, warped, souls, deltas]) {
      expect(kinds.filter((k) => ['zombie', 'spider', 'cragling', 'bat', 'witch', 'puffcap', 'nightkite', 'wolf'].includes(k))).toEqual([]);
      expect(most).toBeLessThan(40);
      expect(v.w.mobs.list.every((m) => m.body.y < ROOF)).toBe(true);
    }
    for (const m of seen) if (!m.spec.flies && m.kind !== 'ember_heron' && !m.on) { const b = m.body, under = land.get(Math.floor(b.x), Math.floor(b.y) - 1, Math.floor(b.z)) & 255; expect([m.kind, B.SOLID[under]]).toEqual([m.kind, 1]); expect(under).not.toBe(B.ROOTROCK); }
  }, 120_000);
  it('leaves a peaceful Nether to the herons on its magma', () => {
    const v = visit(...standing(Biome.Wastes));
    v.w.peaceful = true;
    expect(come(v, 200).kinds.filter((k) => k !== 'ember_heron')).toEqual([]);
    const shores = [Biome.Wastes, Biome.Deltas, Biome.Souls].flatMap((b) => { const u = visit(...standing(b)); u.w.peaceful = true; return come(u, 200).kinds; });
    expect(shores).toContain('ember_heron');
  }, 60_000);
  it('are tall strangers in the End, and nobody else', () => {
    const x = HUB[END] + 40, { kinds, n } = come(visit(x + 0.5, land.topSolid(x, 0) + 1, 0.5), 120);
    expect(kinds).toEqual(['lankin']);
    expect(n.lankin).toBeGreaterThan(10);
  }, 60_000);
  it('keeps the fortresses and the spawners in them', () => {
    const q = ruin('fort', HUB[NETHER]), fire = findings(t, q).marks.find((m) => m.what === 'blaze')!, v = visit(fire.x + 2.5, fire.y, fire.z + 0.5);
    expect(v.w.get(fire.x, fire.y, fire.z)).toBe(cageFor('kindler'));
    v.w.world.lightAt = lit(11);
    const most = brood(v, fire, 'kindler', 200);
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThan(10);
    expect(come(visit(q.x + 0.5, fire.y - 2, q.z + 0.5), 240).kinds).toEqual(expect.arrayContaining(['kindler', 'sootbones']));
  }, 60_000);
});

describe('who lives in old walls of the Overworld', () => {
  it('are silverfish around the portal of a stronghold, as long as somebody is there', () => {
    const q = ruin('hold'), nest = findings(t, q).marks.find((m) => m.what === 'nest')!, v = visit(nest.x + 3.5, nest.y, nest.z + 0.5);
    expect(v.w.get(nest.x, nest.y, nest.z)).toBe(cageFor('silverfish'));
    v.w.world.lightAt = lit(0);
    expect(brood(v, nest, 'silverfish', 120)).toBeGreaterThan(1);
    v.w.mobs.list.length = 0;
    v.w.world.lightAt = lit(14);
    expect(brood(v, nest, 'silverfish', 60)).toBe(0);
    v.w.world.lightAt = lit(0);
    v.p.body.x += 20;
    expect(brood(v, nest, 'silverfish', 60)).toBe(0);
  }, 60_000);
  it('is only one in a city of the deep, and it comes when somebody is too loud', () => {
    const q = ruin('city'), heart = findings(t, q).marks.find((m) => m.what === 'heart')!, v = visit(heart.x + 0.5, heart.y + 1, heart.z + 6.5), { w, p } = v;
    w.world.lightAt = lit(0);
    const inside = () => w.mobs.list.filter((m) => m.body.x > q.x0 && m.body.x < q.x1 && m.body.z > q.z0 && m.body.z < q.z1 && m.body.y >= q.y0 && m.body.y <= q.y1);
    for (let i = 0; i < 5 * 120; i++) { w.tick += 4; w.mobs.comers.tick(p); }
    expect(inside().filter((m) => !['bat', 'silverfish'].includes(m.kind)).map((m) => m.kind)).toEqual([]);
    for (let i = 0; i < 5 * 240 && !w.mobs.list.some((m) => m.kind === 'delver'); i++) { w.tick += 4; w.din(p.body.x, p.body.y, p.body.z, 4, p); w.mobs.comers.tick(p); }
    expect(p.told.length).toBeGreaterThanOrEqual(3);
    expect(w.mobs.list.some((m) => m.kind === 'delver')).toBe(true);
  }, 60_000);
  it('never builds a house beyond the portals, and the sun burns nobody there', () => {
    for (const hub of [HUB[NETHER], HUB[END]]) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) expect(homesteadAt(t, Math.floor(hub / 224) + i, j)).toBeNull();
    const { w } = visit(...standing(Biome.Souls));
    w.clock = 6000;
    expect(w.sunny).toBe(true);
    const [p] = w.people, m = w.mobs.add('skeleton', p!.body.x + 1, p!.body.y, p!.body.z), d = w.mobs.add('dirge', p!.body.x, p!.body.y + 6, p!.body.z);
    expect(realmOf(m.body.x)).toBe(NETHER);
    expect([m.sunlit, d.wit!.afield]).toEqual([false, false]);
  });
});
