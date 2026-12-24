import { describe, expect, it } from 'vitest';
import { hash3, Rng } from '../src/core/math.ts';
import { town } from '../src/entity/town.ts';
import { ITEMS, item } from '../src/game/items.ts';
import { stock, table } from '../src/game/loot.ts';
import { Mover, moveBy } from '../src/game/physics.ts';
import { vista } from '../src/game/spawn.ts';
import * as B from '../src/world/blocks.ts';
import { generateChunk } from '../src/world/gen/generate.ts';
import { things } from '../src/world/gen/houses.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, SEA, Terrain } from '../src/world/gen/terrain.ts';
import { BEDS, REGION, SPAN, TRADE, entry, extent, front, middle, onPlot, onward, spot, type HouseKind, type Village } from '../src/world/gen/villages.ts';
import { LOD_CELLS, meshLod } from '../src/world/lod.ts';
import { skin } from '../src/world/skyline.ts';
import { bareOf, chunkKey } from '../src/world/world.ts';
import { Land, Workshop } from './workshop.ts';

const seven = new Terrain(7), land = new Land(7);
/** The villages of all squares that are not further away than that. */
const around = (t: Terrain, far = 4) => { const out: Village[] = []; for (let j = -far; j < far; j++) for (let i = -far; i < far; i++) { const v = t.villages.of(i, j); if (v) out.push(v); } return out; };
const all = around(seven);
/** One from each kind of land. */
const each = [...new Map(all.map((v) => [v.biome, v] as const)).values()];
/** Two that nobody lives in any more: in seed 3 and seed 2024. */
const ruin = (seed: number, x: number, z: number) => new Terrain(seed).villages.at(x, z)!;
const name = (v: number) => B.BLOCKS[v & 255]!.key;
/** The pieces of land on which a village stands, with so many more around it. */
const pieces = (v: Village, by = 0) => { const out: [number, number][] = []; for (let cz = (v.z0 >> 5) - by; cz <= (v.z1 >> 5) + by; cz++) for (let cx = (v.x0 >> 5) - by; cx <= (v.x1 >> 5) + by; cx++) out.push([cx, cz]); return out; };
/** All squares around the middle of the world, as the worlds have them that are older than the villages. */
const nowhere = (far: number) => { const out: string[] = []; for (let j = -far; j < far; j++) for (let i = -far; i < far; i++) out.push(`${i},${j}`); return out.join(' '); };

describe('villages', () => {
  it('are the same for everybody, whoever comes from which side', () => {
    const [v] = all, there = new Terrain(7);
    around(there, 2); // has already been elsewhere
    expect(JSON.stringify(new Terrain(7).villages.of(v!.i, v!.j))).toBe(JSON.stringify(there.villages.of(v!.i, v!.j)));
    for (const [cx, cz] of pieces(v!).filter((_, n) => n % 5 === 0)) expect(generateChunk(there, cx, cz).blocks).toEqual(land.chunk(cx, cz).blocks);
  });
  it('stay where they are, or worlds already begun would lose the houses people know', () => {
    const brief = (v: Village) => `${v.name} ${v.x} ${v.y} ${v.z}, ${v.plots.length} plots, ${v.plots.reduce((n, p) => hash3(n, p.x * 7 + p.y, p.z * 7 + p.f, p.kind.length), 0)}`;
    expect(([[-1, -1], [-1, 0], [0, 0], [3, -1], [-2, -4]] as const).map(([i, j]) => brief(seven.villages.of(i, j)!))).toMatchInlineSnapshot(`
      [
        "Badgerholt -243 76 -116, 33 plots, 2182441796",
        "Swallowrest -266 79 307, 25 plots, 669403321",
        "Claywick 201 69 199, 28 plots, 494414862",
        "Owlfield 1877 79 -372, 28 plots, 3291922956",
        "Tallowton -707 69 -2080, 24 plots, 1358372454",
      ]
    `);
  });
  it('are found in three squares of four, on every kind of land people like', () => {
    const land = new Set<number>();
    for (const seed of [7, 1, 42]) {
      const list = around(new Terrain(seed));
      expect(list.length).toBeGreaterThan(40);
      expect(list.length).toBeLessThan(56);
      for (const v of list) land.add(v.biome);
    }
    expect([...land].sort((a, b) => a - b)).toEqual([Biome.Meadow, Biome.Broadleaf, Biome.Birchwood, Biome.Blossom, Biome.Maple, Biome.Taiga, Biome.Snowfield, Biome.Dunes, Biome.Canyon].sort((a, b) => a - b));
  });
  it('do not repeat each other, neither across the origin of the world nor in their names', () => {
    const list = around(new Terrain(2024), 12), plans = new Set(list.map((v) => v.plots.map((p) => `${p.kind}${p.x - v.x},${p.z - v.z}`).join()));
    expect(plans.size).toBe(list.length);
    const last = new Map<string, Village>();
    for (const v of list) { const w = last.get(v.name); if (w) expect([v.name, Math.hypot(w.i - v.i, w.j - v.j) > 20]).toEqual([v.name, true]); last.set(v.name, v); }
    expect(last.size).toBeGreaterThan(300);
  });
  it('have a square with a bell, streets with lamps, and for everybody a bed and something to do', () => {
    const kinds = new Set<HouseKind>();
    for (const v of all) {
      const count = (what: (kind: HouseKind) => boolean) => v.plots.filter((p) => what(p.kind)).length, beds = v.plots.reduce((n, p) => n + (BEDS[p.kind] ?? 0), 0);
      expect([v.name, count((k) => k === 'square'), beds >= 9, count((k) => TRADE.has(k)) >= 5, v.ways.length > 3, v.lamps.length > 9]).toEqual([v.name, 1, true, true, true, true]);
      expect(things(v, v.plots[0]!).some((t) => (t.v & 255) === B.BELL), v.name).toBe(true);
      expect(v.plots.reduce((n, p) => n + things(v, p).filter((t) => (t.v & 255) === B.BED && !((t.v >> 8) & 4)).length, 0), v.name).toBe(beds);
      for (const p of v.plots) kinds.add(p.kind);
    }
    expect([...kinds].sort()).toEqual(['butcher', 'chapel', 'cot', 'farm', 'field', 'fisher', 'fletcher', 'garden', 'grove', 'hall', 'house', 'library', 'mapper', 'mason', 'pen', 'smithy', 'square', 'stable', 'stack', 'stall', 'tanner', 'weaver']);
  });
  it('leave room between the houses, turn every front to a street, and stay inside of their square and above the water', () => {
    for (const v of all) {
      expect([v.x0 >= v.i * REGION, v.z0 >= v.j * REGION, v.x1 <= (v.i + 1) * REGION, v.z1 <= (v.j + 1) * REGION, v.y > SEA]).toEqual([true, true, true, true, true]);
      v.plots.forEach((p, n) => {
        const [w, d] = extent(p);
        for (const q of v.plots.slice(n + 1)) { const [e, g] = extent(q); expect(Math.max(q.x - p.x - w, p.x - q.x - e, q.z - p.z - d, p.z - q.z - g)).toBeGreaterThanOrEqual(3); }
        expect(Math.max(Math.abs(p.x - v.x), Math.abs(p.z - v.z))).toBeLessThan(SPAN);
        if (!n) return;
        const [x, z] = front(p, 1);
        expect(v.ways.some((o) => Array.from(o.off).some((_, s) => { const [a, b] = middle(o, s); return Math.max(Math.abs(a - x), Math.abs(b - z)) < 8; })), `${p.kind} in ${v.name}`).toBe(true);
      });
    }
  });
  it('have ways that lead from every house to every other one', () => {
    for (const v of each) for (const p of v.plots) for (const q of [v.plots[0]!, v.plots.at(-1)!]) {
      let [x, z] = front(p) as [number, number];
      const [tx, tz] = front(q, 0);
      let n = 0;
      for (; n < 60; n++) { const next = onward(v, x, z, tx, tz); if (!next) break; [x, , z] = next; }
      expect([v.name, p.kind, q.kind, n < 60, Math.hypot(x - tx, z - tz) < 16]).toEqual([v.name, p.kind, q.kind, true, true]);
    }
  });
});

describe('the houses of a village', () => {
  it('stand as they were planned, also where two pieces of land meet, and everything in them has something to hold on to', () => {
    for (const v of each) {
      const g = new Workshop(v.y - 1, B.TURF, land);
      for (const p of v.plots) for (const t of things(v, p)) expect(g.get(t.x, t.y, t.z), `${name(t.v)} in the ${p.kind} at ${t.x} ${t.y} ${t.z}`).toBe(t.v);
      for (const [cx, cz] of pieces(v)) for (let z = cz * 32; z < cz * 32 + 32; z++) for (let x = cx * 32; x < cx * 32 + 32; x++) for (let y = v.y - 14; y < v.y + 34; y++) {
        const q = land.get(x, y, z), b = B.BLOCKS[q & 255]!;
        if ((b.kind === 'plant' || b.kind === 'model') && !g.sim.supported(x, y, z, q)) throw new Error(`${b.key} at ${x} ${y} ${z} in ${v.name} holds on to nothing`);
      }
    }
  });
  it('let people in and out through every door, also from the lower edge of a path', () => {
    let doors = 0;
    for (const v of each) {
      const g = new Workshop(v.y - 1, B.TURF, land);
      for (const p of v.plots) for (const t of things(v, p)) {
        const s = t.v >> 8;
        if (!B.DOORS.has(t.v & 255) || s & 8) continue;
        const [dx, dz] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[s & 3]!, m = new Mover(0.6, 1.8);
        if (TRADE.has(p.kind) || BEDS[p.kind]) if ((s & 3) === p.f) expect([p.kind, ...spot(p, entry(p), 0)].slice(0, p.f & 1 ? 3 : 2).at(-1)).toBe(p.f & 1 ? t.z : t.x); // where the streets believe it to be
        for (const h of [0, 1]) g.world.set(t.x, t.y + h, t.z, g.get(t.x, t.y + h, t.z) | (4 << 8)); // open it
        m.put(t.x + 0.5 + dx * 1.6, t.y + 1.2, t.z + 0.5 + dz * 1.6);
        const go = (way: number) => { for (let i = 0; i < 40; i++) { m.vy = Math.max(-0.5, m.vy - 0.08); moveBy(g.get, m, -dx * 0.1 * way, m.vy, -dz * 0.1 * way, 0.6); if (m.onGround) m.vy = 0; } return (m.x - t.x - 0.5) * dx + (m.z - t.z - 0.5) * dz; };
        go(0);
        expect(go(1), `into the ${p.kind} at ${t.x} ${t.y} ${t.z} in ${v.name}`).toBeLessThan(-0.9);
        expect(go(-1), `out of the ${p.kind} at ${t.x} ${t.y} ${t.z} in ${v.name}`).toBeGreaterThan(0.9);
        doors++;
      }
    }
    expect(doors).toBeGreaterThan(80);
  });
  it('can all be reached on foot, straight from the street, with every bed, crate and tool in them', () => {
    for (const v of each) {
      const id = (x: number, y: number, z: number) => land.get(x, y, z) & 255, key = (x: number, y: number, z: number) => `${x},${y},${z}`, seen = new Set<string>(), todo: [number, number, number][] = [];
      const open = (x: number, y: number, z: number) => { const k = id(x, y, z); return !B.SOLID[k] || B.DOORS.has(k) || B.GATES.has(k) || B.LOW[k] === 1; }, railed = (k: number) => B.FENCES.has(k) || B.WALLS.has(k) || B.GATES.has(k) || B.DOORS.has(k);
      const stand = (x: number, y: number, z: number) => { const k = id(x, y - 1, z), at = id(x, y, z); return open(x, y, z) && open(x, y + 1, z) && B.SOLID[k] === 1 && B.LOW[k] !== 1 && !railed(k) && at !== B.WATER && at !== B.CACTUS; };
      /** One step to the side, up a block or down some, with room for the head all the way. */
      const step = (x: number, y: number, z: number, a: number, c: number): number => { if (stand(a, y, c)) return y; if (open(x, y + 2, z) && stand(a, y + 1, c)) return y + 1; if (open(a, y, c) && open(a, y + 1, c)) for (let k = 1; k < 4; k++) { if (stand(a, y - k, c)) return y - k; if (!open(a, y - k, c)) break; } return -1; };
      const go = (x: number, y: number, z: number) => { if (y < 0 || seen.has(key(x, y, z))) return; seen.add(key(x, y, z)); todo.push([x, y, z]); };
      const [sx, sz] = middle(v.ways[0]!, 0);
      go(sx, [3, 2, 1, 0, -1, -2].map((k) => v.y + k).find((y) => stand(sx, y, sz))!, sz);
      for (let c = todo.pop(); c; c = todo.pop()) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const [x, y, z] = c, a = x + dx, b = z + dz; if (a > v.x0 && b > v.z0 && a < v.x1 && b < v.z1) go(a, step(x, y, z, a, b), b); }
      for (const p of v.plots) for (const t of things(v, p)) {
        const k = t.v & 255, where = `${name(t.v)} in the ${p.kind} at ${t.x} ${t.y} ${t.z} in ${v.name}`;
        if (k === B.HIVE || k === B.BELL || (B.DOORS.has(k) && (t.v >> 8) & 8)) continue;
        expect([-1, 0, 1].some((dx) => [-1, 0, 1].some((dz) => [-2, -1, 0, 1].some((dy) => seen.has(key(t.x + dx, t.y + dy, t.z + dz))))), where).toBe(true);
        if (!B.DOORS.has(k)) continue;
        const [dx, dz] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[(t.v >> 8) & 3]!;
        let y = [3, 2, 1, 0, -1, -2, -3].map((k) => t.y + k).find((y) => stand(t.x + dx * 3, y, t.z + dz * 3)) ?? -1;
        for (let k = 2; k >= -1 && y >= 0; k--) y = step(t.x + dx * (k + 1), y, t.z + dz * (k + 1), t.x + dx * k, t.z + dz * k);
        expect(y, `straight through the ${where}`).toBe(t.y);
      }
    }
  });
  it('are joined by streets on which nobody has to climb or duck', () => {
    for (const v of each) for (const w of v.ways) {
      let was = NaN;
      for (let s = 0; s < w.h.length; s++) {
        const [x, z] = middle(w, s);
        let y = v.y + 12;
        while (!B.SOLID[land.get(x, y, z) & 255] || B.IS_LEAF[land.get(x, y, z) & 255]) y--;
        for (const h of [1, 2]) expect(B.SOLID[land.get(x, y + h, z) & 255], `${name(land.get(x, y + h, z))} above the street at ${x} ${z} in ${v.name}`).toBe(0);
        if (s) expect(Math.abs(y - was), `at ${x} ${z} in ${v.name}`).toBeLessThan(2);
        was = y;
      }
    }
  });
  it('hold what their people need, and nothing that does not exist', () => {
    const kinds = new Set<HouseKind>();
    let some = 0, none = 0;
    for (const v of all) for (const p of v.plots) {
      if (!kinds.has(p.kind)) for (const [key, often, least, most] of table(v, p.kind)) expect([key, ITEMS.has(key), often > 0, least > 0 && least <= most && most <= item(key).stack]).toEqual([key, true, true, true]);
      kinds.add(p.kind);
      for (const t of things(v, p)) if ((t.v & 255) === B.CRATE) if (stock(v, p, B.CRATE, new Rng(hash3(t.x, t.y, t.z, 7))).some(Boolean)) some++; else none++;
    }
    expect(some).toBeGreaterThan(300);
    expect(none).toBe(0);
  });
  it('give a crate its things once, whether somebody opens or breaks it', () => {
    const v = all[0]!, g = new Workshop(v.y - 1, B.TURF, land), [a, b] = v.plots.flatMap((p) => things(v, p)).filter((t) => (t.v & 255) === B.CRATE);
    (g.world as unknown as { terrain: Terrain }).terrain = seven;
    const list = g.sim.crate(a!.x, a!.y, a!.z);
    expect(list.filter(Boolean).length).toBeGreaterThan(0);
    list.fill(null);
    expect(g.sim.crate(a!.x, a!.y, a!.z).some(Boolean)).toBe(false);
    g.breakBlock(b!.x, b!.y, b!.z, { drops: true });
    expect(g.things.drops.filter((d) => d.s.key !== 'crate').length).toBeGreaterThan(0);
    g.put(b!.x, b!.y, b!.z, B.CRATE);
    expect(g.sim.crate(b!.x, b!.y, b!.z).some(Boolean)).toBe(false);
  });
});

describe('land that is older than its villages', () => {
  it('stays as it was wherever people have been, and has villages everywhere else', () => {
    const v = all[0]!, old = new Terrain(7, nowhere(5)), here = chunkKey(v.x >> 5, v.z >> 5), bare = bareOf(7, { mobs: { chunks: [here, chunkKey((v.x >> 5) + 1, v.z >> 5)] } }, []), now = new Terrain(7, bare);
    expect(bare).toBe(`${v.i},${v.j}`);
    expect(now.villages.of(v.i, v.j)).toBeNull();
    expect(around(now).length).toBe(all.length - 1);
    for (const [cx, cz] of pieces(v, 1).filter((_, n) => n % 4 === 0)) expect(generateChunk(now, cx, cz).blocks).toEqual(generateChunk(old, cx, cz).blocks);
  });
  it('is looked after as soon as somebody has built or walked near the edge of a village', () => {
    const v = all[0]!, at = (dx: number) => bareOf(7, { mobs: { chunks: [] } }, [chunkKey((v.x1 + dx) >> 5, v.z >> 5)]);
    expect(at(-8)).toBe(`${v.i},${v.j}`);
    expect(at(25)).toBe(`${v.i},${v.j}`);
    expect(at(120)).toBe('');
  });
  it('is asked about only once: later the world itself knows', () => {
    const v = all[0]!, seen = [chunkKey(v.x >> 5, v.z >> 5)];
    expect(bareOf(7, { bare: '', mobs: { chunks: seen } }, seen)).toBe(''); // begun with its villages
    expect(bareOf(7, { bare: '4,4', mobs: { chunks: seen } }, seen)).toBe('4,4');
    expect(bareOf(7, null, [])).toBe('');
  });
  it('keeps every homestead that does not stand in the way', () => {
    const old = new Terrain(7, nowhere(6));
    let kept = 0, gone = 0;
    for (let j = -8; j < 8; j++) for (let i = -8; i < 8; i++) {
      const was = homesteadAt(old, i, j), is = homesteadAt(seven, i, j);
      if (is) { expect(is).toEqual(was); kept++; } else if (was) { expect(seven.villages.at(was.x, was.z, 30)).not.toBeNull(); gone++; }
    }
    expect(kept).toBeGreaterThan(80);
    expect(gone).toBeGreaterThan(0);
  });
});

describe('villages somebody gave up long ago', () => {
  const v = ruin(3, 400, 894), there = new Land(3);
  it('are rare', () => {
    let n = 0, lost = 0;
    for (const seed of [1, 2, 3, 5, 11, 42]) for (const w of around(new Terrain(seed), 6)) { n++; if (w.lost) lost++; }
    expect(lost / n).toBeGreaterThan(0.01);
    expect(lost / n).toBeLessThan(0.06);
  });
  it('are dark, stand open and have holes in their walls, but their crates still hold something', () => {
    expect(v.lost).toBe(true);
    let gaps = 0, crates = 0;
    for (const [cx, cz] of pieces(v)) for (const q of there.chunk(cx, cz).blocks) if ((q & 255) === B.LANTERN || (q & 255) === B.TORCH || B.DOORS.has(q & 255)) throw new Error(`${name(q)} in ${v.name}`);
    for (const p of v.plots) for (const t of things(v, p)) { if ((t.v & 255) !== B.CRATE) continue; crates++; expect(there.get(t.x, t.y, t.z)).toBe(t.v); }
    for (const p of v.plots) if (BEDS[p.kind]) { const [w, d] = extent(p); for (let x = p.x + 1; x < p.x + w - 1; x++) for (let z = p.z + 1; z < p.z + d - 1; z++) { let y = p.y + 14; while (y > p.y && !there.get(x, y, z)) y--; if (y < p.y + 2) gaps++; } }
    expect(crates).toBeGreaterThan(3);
    expect(gaps).toBeGreaterThan(0);
  });
  it('belong to the moonstruck and the cats', () => {
    const who = town(v), kinds = new Set(who.map((d) => d.kind));
    expect([...kinds].sort()).toEqual(['cat', 'moonstruck']);
    for (const d of who) if (d.kind === 'moonstruck') expect(v.plots.some((p) => BEDS[p.kind] && onPlot(p, d.night[0], d.night[2]))).toBe(true);
  });
});

describe('a village on the horizon', () => {
  const v = all.find((w) => w.biome === Biome.Broadleaf)!;
  /** The middles of all faces of a kind in the tiles around the village, in blocks, and how large these faces are altogether. */
  const look = (t: Terrain, size: number, layers: ReadonlySet<number>) => {
    const reach = size * LOD_CELLS, at: [number, number, number][] = [];
    let area = 0;
    for (let z = Math.floor(v.z0 / reach) * reach; z < v.z1; z += reach) for (let x = Math.floor(v.x0 / reach) * reach; x < v.x1; x += reach) {
      const { solid: m } = meshLod(t, x, z, size), k = size / 128;
      for (let q = 0; q < m.quads; q++) {
        if (!layers.has(m.face[q * 4]! & 255)) continue;
        const p = [0, 1, 2].map((i) => [0, 1, 2, 3].map((n) => m.pos[(q * 4 + n) * 4 + i]! * k)), wide = p.map((c) => Math.max(...c) - Math.min(...c)).filter((n) => n > 0), [px, py, pz] = p.map((c) => (Math.min(...c) + Math.max(...c)) / 2) as [number, number, number];
        area += (wide[0] ?? 0) * (wide[1] ?? 0);
        at.push([x + px - reach, py, z + pz - reach]);
      }
    }
    return { at, area };
  };
  /** Is this wall of a tile for the horizon one of the smithy of a village? */
  const hull = (m: ReturnType<typeof meshLod>['solid'], q: number, X: number, Z: number, w: Village) => { const p = w.plots.find((o) => o.kind === 'smithy')!, c = [0, 2].map((i) => [0, 1, 2, 3].reduce((n, k) => n + m.pos[(q * 4 + k) * 4 + i]! / 32, 0)); return onPlot(p, X + c[0]! - 512, Z + c[1]! - 512, 1) && !((m.pos[q * 16]! % 128) === 0 && (m.pos[q * 16 + 2]! % 128) === 0); };
  /** What only houses are made of. */
  const cover = new Set([B.ROOF_TILE, B.ROOF_SLATE, B.PLASTER].flatMap((id) => [0, 2, 4].map((d) => B.FACE_TEX[id * 6 + d]!)));
  it('shows every wall and roof once, however many tiles it is spread over', () => {
    for (const size of [2, 4]) {
      const { at, area } = look(seven, size, cover);
      let all = 0;
      for (const p of v.plots) for (const f of skin(v, p, size === 2).faces) if (cover.has(f.layer)) { const wide = [f.x1 - f.x0, f.y1 - f.y0, f.z1 - f.z0].filter((n) => n > 0); all += (wide[0] ?? 0) * (wide[1] ?? 0); }
      expect(at.length).toBeGreaterThan(100);
      expect(area / all).toBeCloseTo(1, 2);
    }
  });
  it('has its houses where they stand, at every distance', () => {
    for (const size of [2, 4, 8, 16]) for (const [x, y, z] of look(seven, size, cover).at) { const w = seven.villages.at(x, z)!; expect([size, y > w.y - 12 && y < w.y + 34, w.plots.some((p) => onPlot(p, x, z, 7))]).toEqual([size, true, true]); }
  });
  it('is not left out when another one is close by', () => {
    // the widest tiles are nearly as large as the squares: most of them see parts of several villages
    let tiles = 0;
    for (let z = 6; z < 11; z++) for (let x = 6; x < 11; x++) {
      const list = seven.villages.within(x * 512, z * 512, x * 512 + 511, z * 512 + 511).filter((w) => w.x > x * 512 && w.z > z * 512 && w.x < x * 512 + 511 && w.z < z * 512 + 511);
      if (list.length < 2) continue;
      const { solid: m } = meshLod(seven, x * 512, z * 512, 16), seen = new Set<Village>();
      for (let q = 0; q < m.quads; q++) if (((m.face[q * 4]! >>> 24) & 7) !== 2) for (const w of list) if (hull(m, q, x * 512, z * 512, w)) seen.add(w);
      expect(seen.size).toBe(list.length);
      tiles++;
    }
    expect(tiles).toBeGreaterThan(3);
  });
  it('is not there where there is no village', () => {
    const bare = new Terrain(7, nowhere(5));
    for (const size of [2, 16]) expect(look(bare, size, cover).at.length).toBe(0);
  });
});

describe('the place where a new world begins', () => {
  it('is never in the middle of a village, but often in sight of one', () => {
    let near = 0;
    for (const seed of [7, 1, 2, 42, 99, 2024]) {
      const t = new Terrain(seed), at = vista(t);
      expect(t.villages.at(at.x, at.z, 20), `seed ${seed}`).toBeNull();
      if (t.villages.at(at.x, at.z, 220)) near++;
    }
    expect(near).toBeGreaterThan(2);
  });
});
