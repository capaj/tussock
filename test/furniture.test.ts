import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RECORDS, score } from '../src/audio/records.ts';
import { SOUNDS } from '../src/audio/voices.ts';
import { MATERIALS } from '../src/data/materials.ts';
import { DYES, PALETTE } from '../src/data/palette.ts';
import { PICTURES } from '../src/data/pictures.ts';
import { otherHalf } from '../src/game/furnish.ts';
import { spoken } from '../src/game/housework.ts';
import type { Slot, Stack } from '../src/game/inventory.ts';
import { ITEMS, bakes, fits } from '../src/game/items.ts';
import { SHELVES, WARES, have, make, price, short } from '../src/game/joiner.ts';
import { hold } from '../src/game/pistons.ts';
import * as B from '../src/world/blocks.ts';
import { COVERS, UNDER, coverOf } from '../src/world/covers.ts';
import { ID, ORDER, PIECE, PIECES, build, fresh, itemOf, read, shape, variants, write, type Look, type Piece, type PieceKey } from '../src/world/furniture.ts';
import { halves } from '../src/world/pieces/piece.ts';
import { placed, type Link, type ModelBox } from '../src/world/shapes.ts';
import { Play, Workshop } from './workshop.ts';

type At = readonly [number, number, number];
const Y = 11, one = (key: string, n = 1): Stack => ({ key, n }), kind = (key: PieceKey): Piece => PIECE[ID[key]!]!;
const of = (key: PieceKey, look: Partial<Look> = {}) => B.voxel(ID[key]!, write(kind(key), look, fresh(kind(key), look)));
const lookAt = (w: Workshop, ...at: At): Look & { key: string } => { const v = w.get(...at), p = PIECE[v & 255]; return p ? { key: p.key, ...read(p, v >> 8) } : { key: B.BLOCKS[v & 255]!.key } as Look & { key: string }; };
/** Uses whatever is in the hand on a point, and waits until the hand is free again. */
const use = (w: Play, held: Slot, at: At, sneak = false) => { w.hands(held, null); if (sneak) w.act(2, { sneak }); w.aim(...at); w.act(1, { use: true, sneak }); w.act(8, { sneak }); };
const left = (w: Workshop) => w.things.drops.map((d) => [d.s.key, d.s.n] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** Every state in which a piece can be, each in some wood and some colour. */
function* states(p: Piece): Generator<number> {
  const { bits: b } = p, n = (has: unknown, k: number) => (has === undefined ? 1 : k);
  let k = 0;
  for (let facing = 0; facing < n(b.facing, 4); facing++) for (let style = 0; style < n(b.style, p.styles?.length ?? 1); style++) for (let on = 0; on < n(b.on, 2); on++) for (let up = 0; up < (halves(p) ? 2 : 1); up++) for (let more = 0; more < (p.kinds?.length ?? n(b.more, 1 << (b.more?.[1] ?? 0))); more++, k++) yield write(p, { facing, style, on: on > 0, up: up > 0, more, finish: k % 8, colour: (k * 5) % 8 });
}

describe('every piece of furniture', () => {
  it('keeps its number: worlds know it by that', () => {
    expect(new Set(ORDER).size).toBe(PIECES.length);
    ORDER.forEach((key, i) => expect(ID[key], key).toBe(170 + i));
    expect((['chair', 'table', 'bookcase', 'tub', 'bed_foot', 'picture', 'column'] as const).map((k) => ID[k])).toEqual([171, 180, 188, 196, 208, 213, 229]);
  });
  it('says in its state what it looks like, and nothing gets in the way of anything else', () => {
    for (const p of PIECES) for (const s of states(p)) {
      expect(write(p, read(p, s)), p.key).toBe(s);
      for (const [what, to] of Object.entries({ facing: 2, finish: 5, colour: 6, on: true, more: 1 }) as [keyof Look, never][]) if (p.bits[what as 'facing'] !== undefined) expect(read(p, write(p, { [what]: to }, s)), `${p.key} ${what}`).toEqual({ ...read(p, s), [what]: to });
      expect(s, p.key).toBeLessThan(256);
    }
  });
  it('can be drawn in every state, alone and among others of its kind', () => {
    const bad = new Set<string>(), whole = (a: number | number[]) => (typeof a === 'number' ? [a] : a);
    for (const p of PIECES) for (const s of states(p)) for (const v of [0, B.voxel(ID[p.key]!, s)]) {
      const parts = build(ID[p.key]!, s, () => v, s & 7);
      if (!parts.length && !(v && p.key === 'curtain' && read(p, s).on)) bad.add(`${p.key} ${s} is not there`); // drawn aside there is nothing in the middle
      for (const q of parts) {
        const numbers = [...q.from, ...q.to, ...(q.frame ?? []), q.tint ?? 0, q.glow ?? 0, q.soft ?? 0, q.round ?? 0];
        if (!numbers.every(Number.isFinite)) bad.add(`${p.key} ${s} is no shape`);
        if (q.to.some((n, i) => n < q.from[i]!)) bad.add(`${p.key} ${s} is inside out`);
        if (whole(q.tex).some((t) => !MATERIALS[t])) bad.add(`${p.key} ${s} is made of nothing`);
        if ((q.tint ?? 0) >= PALETTE.length) bad.add(`${p.key} ${s} has no such colour`);
      }
    }
    expect([...bad]).toEqual([]);
  });
  it('is all of one piece where it takes two blocks', () => {
    /** How far the parts reach from the middle of their cell in a direction, in sixteenths: the highest of them, or all. */
    const reach = (l: readonly ModelBox[], dir: At) => Math.max(...l.flatMap((q) => Array.from({ length: 8 }, (_, i) => {
      const c = [0, 1, 2].map((k) => (i >> k & 1 ? q.to[k]! : q.from[k]!)) as [number, number, number], w = q.warp ? q.warp(c) : c, p = q.frame ? placed(q.frame, ...w) : w;
      return (p[0] - 8) * dir[0] + (p[1] - 8) * dir[1] + (p[2] - 8) * dir[2];
    })));
    let pairs = 0;
    for (const p of PIECES) if (p.key !== 'bed_head' && (p.tall || p.twin)) for (const facing of p.bits.facing === undefined ? [0] : [0, 1, 2, 3]) {
      const v = of(p.key as PieceKey, { facing }), o = otherHalf(v)!, [x, y, z] = o.at, next = (at: At, n: number): Link => (a, b, c) => (a === at[0] && b === at[1] && c === at[2] ? n : 0), one = build(v & 255, v >> 8, next(o.at, o.v)), two = build(o.v & 255, o.v >> 8, next([-x, -y, -z], v));
      expect(reach(one, [x, y, z]), `${p.key} ${facing}`).toBeGreaterThan(7.9);
      expect(reach(two, [-x, -y, -z]), `${p.key} ${facing}`).toBeGreaterThan(7.9);
      pairs++;
      if (p.key !== 'bed_foot') continue;
      // the boards stand at the ends, and the higher one where the pillow is
      const high = (l: readonly ModelBox[]) => { const top = Math.max(...l.map((q) => q.to[1])); return l.filter((q) => q.to[1] > top - 1.5); };
      expect(reach(high(one), [x, y, z]), `foot ${facing}`).toBeLessThan(-5);
      expect(reach(high(two), [-x, -y, -z]), `head ${facing}`).toBeLessThan(-5);
      expect(shape(o.v & 255, o.v >> 8, () => 0, false).some(([x0, , z0, x1, y1, z1]) => y1 > 12 && ((x0 + x1) / 2 - 8) * x + ((z0 + z1) / 2 - 8) * z > 5), `head ${facing}`).toBe(true);
    }
    expect(pairs).toBeGreaterThan(20);
  });
  it('has a place to point at, and is solid if it looks solid', () => {
    for (const p of PIECES) for (const s of states(p)) for (const v of [0, B.voxel(ID[p.key]!, s)]) {
      const id = ID[p.key]!, picks = shape(id, s, () => v, true), solid = shape(id, s, () => v, false);
      expect(picks.length, `${p.key} ${s}`).toBeGreaterThan(0);
      if (B.SOLID[id]) expect(picks.length && solid.length, `${p.key} ${s}`).toBeGreaterThan(0); else expect(solid.length, `${p.key} ${s}`).toBe(0);
      for (const [x0, y0, z0, x1, y1, z1] of [...picks, ...solid]) expect(x0 < x1 && y0 < y1 && z0 < z1 && Math.min(x0, y0, z0) >= -1 && Math.max(x1, z1) <= 17 && y1 <= 24, `${p.key} ${s}: ${[x0, y0, z0, x1, y1, z1]}`).toBe(true);
    }
  });
  it('is an item in every wood, colour and style, and that is what one gets back', () => {
    const names = new Set<string>();
    for (const p of PIECES) {
      if (p.key === 'bed_head') continue; // goes with the foot of it
      for (const { key, name, look } of variants(p)) {
        const it = ITEMS.get(key)!, s = it.voxel! >> 8;
        expect([it.voxel! & 255, it.name, itemOf(p, read(p, s))], key).toEqual([ID[p.key], name, key]);
        expect(B.BLOCKS[ID[p.key]!]!.drops(s).map(([k, n]) => [k, n]), key).toEqual([[key, 1]]);
        expect(names.has(name), name).toBe(false); names.add(name);
        expect(look, key).toEqual(expect.objectContaining(Object.fromEntries(Object.entries(look).map(([k]) => [k, read(p, s)[k as keyof Look]]))));
      }
    }
  });
  it('leaves only things behind that exist, whatever its state', () => { for (const key of ORDER) for (let s = 0; s < 256; s++) for (const [k, n] of B.BLOCKS[ID[key]!]!.drops(s)) expect(ITEMS.has(k) && n > 0, `${key} ${s}: ${k}`).toBe(true); });
  it('shows a picture that is there', () => {
    expect(PICTURES).toHaveLength(32);
    expect(new Set(PICTURES).size).toBe(32);
    PICTURES.forEach((_, i) => { expect(existsSync(new URL(`../public/textures/pictures/${i}.avif`, import.meta.url)), `${i}`).toBe(true); expect(ITEMS.has(`picture_${i}`)).toBe(true); });
  });
});

describe('the bench of a joiner', () => {
  /** Exactly what something costs, tags as the first thing that serves. */
  const enough = (cost: readonly (readonly [string, number])[]): Slot[] => { const all: Slot[] = cost.map(([need, n]) => one([...ITEMS.keys()].find((k) => fits(need, k))!, n)); return [...all, null, null, null]; };
  it('has all that is for a home, and each thing on one shelf', () => {
    const made = new Set<string>(), shelves = new Set<string>(SHELVES.map(([k]) => k));
    for (const w of WARES) { expect(shelves.has(w.shelf), w.id).toBe(true); for (let f = 0; f < (w.finish ? 8 : 1); f++) for (let c = 0; c < (w.colour ? 8 : 1); c++) { const key = w.key(f, c); expect(made.has(key), key).toBe(false); made.add(key); } }
    expect([...ITEMS.values()].filter((d) => d.tab === 'home' && !made.has(d.key)).map((d) => d.key)).toEqual([]);
    expect([...made].filter((k) => ITEMS.get(k)?.tab !== 'home')).toEqual([]);
    expect(new Set(WARES.map((w) => w.name)).size).toBe(WARES.length);
  });
  it('makes a thing from just what it asks for, and not from less', () => {
    for (const w of WARES) for (const [f, c] of [[0, 0], [3, 6], [5, 2]] as const) {
      const cost = price(w, f, c), out = one(w.key(f, c), w.makes), slots = enough(cost);
      expect(cost.length, w.id).toBeGreaterThan(0);
      for (const [need] of cost) expect([...ITEMS.keys()].some((k) => fits(need, k)), `${w.id} needs ${need}`).toBe(true);
      expect(make(slots, cost, out, 5), w.id).toBe(1);
      expect(slots.filter(Boolean), w.id).toEqual([out]);
      for (let i = 0; i < cost.length; i++) { const less = enough(cost); less[i] = less[i]!.n > 1 ? one(less[i]!.key, less[i]!.n - 1) : null; const before = JSON.stringify(less); expect(make(less, cost, out, 1), w.id).toBe(0); expect(JSON.stringify(less)).toBe(before); expect(short(less, cost)![0]).toBe(cost[i]![0]); }
    }
  });
  it('takes wood of the right kind for the woods that grow, and any for those that are painted', () => {
    const chair = WARES.find((w) => w.id === 'chair')!, planks = (f: number) => price(chair, f, 0)[0]![0];
    expect([0, 1, 2, 3, 4, 7].map(planks)).toEqual(['oak_planks', 'birch_planks', 'pine_planks', 'blossom_planks', '#planks', '#planks']);
    expect([0, 5].map((c) => price(chair, 0, c).find(([k]) => k.startsWith('wool'))![0])).toEqual(['wool_white', 'wool_teal']);
    expect(have([one('oak_planks', 3), null, one('pine_planks', 4)], '#planks')).toBe(7);
  });
});

describe('furniture that somebody puts down', () => {
  it('looks at them, but a chair looks at the table next to it', () => {
    const w = new Play();
    use(w, one('chair_oak_russet'), [0.5, Y, -1.5]);
    expect(lookAt(w, 0, Y, -2)).toMatchObject({ key: 'chair', facing: 0, finish: 0, colour: 2 });
    expect(w.player.inv.main).toBeNull();
    w.world.set(2, Y, -2, of('table'));
    use(w, one('chair_oak_russet'), [1.5, Y, -1.5]);
    expect(lookAt(w, 1, Y, -2)).toMatchObject({ key: 'chair', facing: 1 });
  });
  it('stands two blocks high if that is how it is made, and comes down as one', () => {
    const w = new Play();
    use(w, one('floor_lamp_brass_white'), [0.5, Y, -1.5]);
    expect([lookAt(w, 0, Y, -2), lookAt(w, 0, Y + 1, -2)]).toMatchObject([{ key: 'floor_lamp', up: false }, { key: 'floor_lamp', up: true }]);
    w.breakBlock(0, Y + 1, -2, { drops: true }); w.run(4);
    expect([w.id(0, Y, -2), w.id(0, Y + 1, -2), left(w)]).toEqual([0, 0, [['floor_lamp_brass_white', 1]]]);
    w.things.drops.length = 0;
    w.put(0, Y + 1, -2, B.STONE);
    use(w, one('floor_lamp_brass_white'), [0.5, Y, -1.5]);
    expect([w.id(0, Y, -2), w.said.at(-1), w.player.inv.main?.n]).toEqual([0, 'There is not enough room above it', 1]);
  });
  it('lies two blocks long, away from them or towards them, wherever there is room', () => {
    for (const wall of [false, true]) {
      const w = new Play(); if (wall) w.put(0, Y, -3, B.STONE);
      use(w, one('tub_white'), [0.5, Y, -1.5]);
      const [near, far] = wall ? [-1, -2] : [-2, -3];
      expect([lookAt(w, 0, Y, near), lookAt(w, 0, Y, far)]).toMatchObject([{ key: 'tub', up: false }, { key: 'tub', up: true }]);
      w.breakBlock(0, Y, far, { drops: true }); w.run(4);
      expect([w.id(0, Y, near), left(w).filter(([k]) => k.startsWith('tub'))]).toEqual([0, [['tub_white', 1]]]);
    }
  });
  it('hangs on a wall for as long as there is one', () => {
    const w = new Play();
    use(w, one('picture_6'), [0.5, Y, -1.5]);
    expect([w.id(0, Y, -2), w.said.at(-1)]).toEqual([0, 'It needs a wall behind it']);
    w.put(0, Y + 1, -3, B.STONE);
    use(w, one('picture_6'), [0.5, Y + 1.5, -2]);
    expect(lookAt(w, 0, Y + 1, -2)).toMatchObject({ key: 'picture', facing: 0, more: 6 });
    w.world.set(0, Y + 1, -3, 0); w.run(4);
    expect([w.id(0, Y + 1, -2), left(w)]).toEqual([0, [['picture_6', 1]]]);
  });
  it('hangs from the ceiling, one below the other, and all of it shines or none', () => {
    const w = new Play(); w.put(0, Y + 4, -2, B.STONE);
    use(w, one('pendant_enamel_white', 2), [0.5, Y + 4, -1.5]);
    use(w, w.player.inv.main, [0.5, Y + 3.5, -1.5]);
    const chain = () => [Y + 3, Y + 2].map((y) => lookAt(w, 0, y, -2)), light = () => [Y + 3, Y + 2].map((y) => B.lightWarm(w.get(0, y, -2)));
    expect(chain()).toMatchObject([{ key: 'pendant', on: true }, { key: 'pendant', on: true }]);
    expect(Math.max(...light())).toBeGreaterThan(9);
    use(w, null, [0.5, Y + 2.4, -1.5]);
    expect([chain().map((l) => l.on), light()]).toEqual([[false, false], [0, 0]]);
    w.world.set(0, Y + 4, -2, 0); w.run(6);
    expect([w.id(0, Y + 3, -2), w.id(0, Y + 2, -2), left(w)]).toEqual([0, 0, [['pendant_enamel_white', 1], ['pendant_enamel_white', 1]]]);
  });
  it('stands on a table when it is small, and falls when the table goes', () => {
    const w = new Play(); w.put(0, Y, -2, ID.table!);
    use(w, one('vase_white'), [0.5, Y + 13 / 16, -1.5]);
    expect(lookAt(w, 0, Y + 1, -2)).toMatchObject({ key: 'vase' });
    w.breakBlock(0, Y, -2, { drops: true }); w.run(4);
    expect(left(w)).toEqual([['table_oak', 1], ['vase_white', 1]]);
  });
  it('puts up to four candles on one plate', () => {
    const w = new Play();
    use(w, one('candles_white', 9), [0.5, Y, -1.5]);
    for (let i = 0; i < 5; i++) use(w, w.player.inv.main, [0.5, Y + 0.2, -1.5]);
    expect(lookAt(w, 0, Y, -2).more).toBe(3);
    const dim = B.lightWarm(of('candles')), four = B.lightWarm(w.get(0, Y, -2));
    expect(four).toBeGreaterThan(dim);
    w.breakBlock(0, Y, -2, { drops: true });
    expect(left(w).reduce((n, [k, m]) => n + (k === 'candles_white' ? m : 0), 0)).toBe(4);
  });
  it('stands on the rug that lies there, and the rug stays when it goes', () => {
    const w = new Play();
    use(w, one('rug_kilim_teal'), [0.5, Y, -1.5]);
    const rug = w.get(0, Y, -2);
    use(w, one('table_oak'), [0.5, Y + 0.05, -1.5]);
    expect([lookAt(w, 0, Y, -2).key, w.world.laidAt(0, Y, -2, UNDER)]).toEqual(['table', rug]);
    w.breakBlock(0, Y, -2, { drops: true });
    expect([w.get(0, Y, -2), left(w)]).toEqual([rug, [['table_oak', 1]]]);
    // and one can be pushed under a table, and pulled out again with shears
    const v = new Play(); v.put(0, Y, -2, ID.table!);
    use(v, one('rug_kilim_teal'), [0.5, Y + 0.5, -1]);
    expect([v.world.laidAt(0, Y, -2, UNDER) & 255, v.player.inv.main]).toEqual([ID.rug, null]);
    use(v, one('shears'), [0.5, Y + 0.5, -1]);
    expect([v.world.laidAt(0, Y, -2, UNDER), v.has('rug_kilim_teal'), lookAt(v, 0, Y, -2).key]).toEqual([0, 1, 'table']);
  });
  it('is not put where somebody stands', () => {
    const w = new Play(); w.aim(0.5, Y, 0.5);
    use(w, one('cabinet_oak_wood'), [0.5, Y, 0.35]);
    expect([w.id(0, Y, 0), w.player.inv.main?.n]).toEqual([0, 1]);
  });
});

describe('somebody at home', () => {
  it('sits down on whatever is made for it, looks around, and gets up in front of it', () => {
    for (const key of ORDER.filter((k) => kind(k).seat)) {
      const w = new Play(), p = w.player, twin = kind(key).twin === key;
      w.world.set(0, Y, -2, of(key)); if (twin) w.world.set(0, Y, -3, of(key, { up: true }));
      const top = Math.max(...shape(ID[key]!, 0, w.get, true).map((b) => b[4])) / 16;
      use(w, null, twin ? [0.5, Y + 0.78, -2.5] : [0.5, Y + Math.min(top, 0.5) - 0.03, -1.5]);
      expect(p.seat, key).not.toBeNull();
      expect(Math.hypot(p.body.x - 0.5, p.body.z + (twin ? 2.5 : 1.5)), key).toBeLessThan(0.3);
      w.act(20);
      expect([p.seat !== null, p.body.y, p.dead], key).toEqual([true, Y, false]);
      w.act(12, { sneak: true });
      expect(p.seat, key).toBeNull();
      w.act(10);
      expect(Math.abs(p.body.y - Y) < 0.01 && !w.id(Math.floor(p.body.x), Y, Math.floor(p.body.z)), `${key}: ${[p.body.x, p.body.y, p.body.z]}`).toBe(true);
    }
  });
  it('does not sit on somebody\'s lap, and gets up when the chair is taken away', () => {
    const w = new Play(); w.world.set(0, Y, -2, of('chair')); w.seats.add(`0,${Y},-2`);
    use(w, null, [0.5, Y + 0.45, -1.5]);
    expect([w.player.seat, w.said.at(-1)]).toEqual([null, 'Somebody sits there already']);
    w.seats.clear();
    use(w, null, [0.5, Y + 0.45, -1.5]);
    expect(w.player.seat).not.toBeNull();
    w.world.set(0, Y, -2, 0); w.act(2);
    expect(w.player.seat).toBeNull();
  });
  it('switches lamps, taps, hearths and music on and off again', () => {
    for (const key of ['table_lamp', 'floor_lamp', 'wall_lamp', 'chandelier', 'candles', 'paper_lantern', 'fairy_lights', 'fireplace', 'aquarium', 'gramophone', 'washbasin', 'sink', 'curtain', 'screen'] as const) {
      const w = new Play(), at: At = [0, Y + 1, -2]; w.put(0, Y, -2, B.STONE); w.put(0, Y + 1, -3, B.STONE); w.put(0, Y + 2, -2, kind(key).put === 'ceiling' ? B.STONE : 0);
      w.world.set(...at, of(key)); if (kind(key).tall) w.world.set(0, Y + 2, -2, of(key, { up: true }));
      const was = lookAt(w, ...at).on, middle = (): At => { const [x0, y0, z0, x1, y1, z1] = shape(ID[key]!, w.state(...at), w.get, true)[0]!; return [(x0 + x1) / 32, Y + 1 + (y0 + y1) / 32, -2 + (z0 + z1) / 32]; };
      use(w, null, middle());
      expect(lookAt(w, ...at).on, key).toBe(!was);
      if (kind(key).tall) expect(lookAt(w, 0, Y + 2, -2).on, key).toBe(!was);
      use(w, null, middle());
      expect(lookAt(w, ...at).on, key).toBe(was);
      for (const name of w.heard) if (!name.includes(' ')) expect(SOUNDS[name], `${key}: ${name}`).toBeDefined();
      if (kind(key).light) expect(B.lightWarm(of(key, { on: true })) > B.lightWarm(of(key, { on: false })), key).toBe(true);
    }
  });
  it('draws all curtains of a window together', () => {
    const w = new Play(); for (let x = -1; x < 2; x++) for (let y = Y; y < Y + 3; y++) { w.put(x, y, -3, B.GLASS); w.world.set(x, y, -2, of('curtain', { style: 0, on: false })); }
    use(w, null, [0.2, Y + 1.5, -1.9]);
    for (let x = -1; x < 2; x++) for (let y = Y; y < Y + 3; y++) expect(lookAt(w, x, y, -2).on).toBe(true);
  });
  it('lets the cloth of a curtain drawn aside run on from block to block, held by one cord at each end', () => {
    const v = of('curtain', { on: true }), is = (q: ModelBox, what: string) => MATERIALS[q.tex as number]!.name === what;
    /** From where to where the cloth reaches at a height, in sixteenths. */
    const reach = (l: readonly ModelBox[], y: number) => { const x = l.filter((q) => is(q, 'weave') && q.warp).flatMap((q) => [0, 1, 2, 3].map((i) => placed(q.frame!, ...q.warp!([i & 1 ? q.to[0] : 0, i & 2 ? q.to[1] : 0, 0])))).filter((c) => Math.abs(c[1] - y) < 0.01).map((c) => c[0]); return [Math.min(...x), Math.max(...x)] as const; };
    for (let wide = 1; wide < 5; wide++) for (let high = 1; high < 6; high++) for (let x = 0; x < wide; x++) {
      const row = Array.from({ length: high }, (_, y) => build(v & 255, v >> 8, (a, b, c) => (c === 0 && x + a >= 0 && x + a < wide && y + b >= 0 && y + b < high ? v : 0))), end = x === 0 || x === wide - 1, name = `${wide} x ${high}, ${x}`;
      expect(row.filter((l) => l.some((q) => is(q, 'knit'))).length, name).toBe(end ? 1 : 0);
      if (!end) { expect(row.flat().some((q) => is(q, 'weave')), name).toBe(false); continue; }
      for (let y = 0; y + 1 < high; y++) { const [a0, a1] = reach(row[y]!, 16), [b0, b1] = reach(row[y + 1]!, 0); expect(a1 - a0, name).toBeGreaterThan(2); expect([a0 - b0, a1 - b1].every((d) => Math.abs(d) < 0.01), `${name}, ${y}: ${[a0, a1, b0, b1]}`).toBe(true); }
      const [top0, top1] = reach(row[high - 1]!, 14.7), all = row.flatMap((_, y) => [0, 16].map((h) => reach(row[y]!, h))).filter((r) => Number.isFinite(r[0])); for (const [l, r] of all) { expect(l, name).toBeGreaterThan(top0 - 0.01); expect(r, name).toBeLessThan(top1 + 0.01); }
    }
  });
  it('fills a bookcase with seven books, and takes them out again', () => {
    const w = new Play(); w.world.set(0, Y, -2, of('bookcase'));
    use(w, one('book', 9), [0.5, Y + 0.5, -1.5]);
    for (let i = 0; i < 9; i++) use(w, w.player.inv.main, [0.5, Y + 0.5, -1.5]);
    expect([lookAt(w, 0, Y, -2).more, w.player.inv.main?.n]).toEqual([7, 2]);
    use(w, null, [0.5, Y + 0.5, -1.5]);
    expect([lookAt(w, 0, Y, -2).more, w.has('book')]).toEqual([6, 1]);
    w.breakBlock(0, Y, -2, { drops: true });
    expect(left(w)).toEqual([['book', 6], ['bookcase_oak', 1]]);
  });
  it('lays a cloth on a table and gets the one back that was on it', () => {
    const w = new Play(), top: At = [0.5, Y + 0.7, -1]; w.world.set(0, Y, -2, of('table'));
    use(w, one('carpet_rose'), top);
    expect([DYES[lookAt(w, 0, Y, -2).more - 1]![0], w.player.inv.main]).toEqual(['rose', null]);
    use(w, one('carpet_teal'), top);
    expect([DYES[lookAt(w, 0, Y, -2).more - 1]![0], w.has('carpet_rose'), w.has('carpet_teal')]).toEqual(['teal', 1, 0]);
    use(w, null, top, true);
    expect([lookAt(w, 0, Y, -2).more, w.has('carpet_teal')]).toEqual([0, 1]);
  });
  it('puts flowers into a vase, hears the time from a clock, and plays the piano', () => {
    const w = new Play(); w.world.set(0, Y, -2, of('cabinet')); w.world.set(0, Y + 1, -2, of('vase'));
    use(w, one('flower_1', 2), [0.5, Y + 1.3, -1.5]);
    expect([lookAt(w, 0, Y + 1, -2).more > 0, w.player.inv.main?.n]).toEqual([true, 1]);
    use(w, null, [0.5, Y + 1.3, -1.5]);
    expect([lookAt(w, 0, Y + 1, -2).more, w.has('flower_1')]).toEqual([0, 1]);
    expect([0, 6000, 12000, 18000, 3500, 7250].map(spoken)).toEqual(["six o'clock in the morning", 'noon', "six o'clock in the evening", 'midnight', 'half past nine in the morning', 'a quarter past one in the afternoon']);
    w.world.set(0, Y + 1, -2, 0); w.world.set(0, Y, -2, of('grandfather_clock')); w.world.set(0, Y + 1, -2, of('grandfather_clock', { up: true })); w.clock = 3500;
    use(w, null, [0.5, Y + 0.6, -1.5]);
    expect(w.said.at(-1)).toBe('It is half past nine in the morning');
    w.world.set(0, Y, -2, 0); w.world.set(0, Y + 1, -2, 0); w.world.set(0, Y, -2, of('piano')); w.heard.length = 0;
    for (const x of [0.2, 0.5, 0.8]) use(w, null, [x, Y + 0.72, -1.05]);
    const notes = w.heard.filter((n) => n.startsWith('piano_')).map((n) => Number(n.slice(6)));
    expect(notes).toHaveLength(3);
    expect(notes[0]! < notes[1]! && notes[1]! < notes[2]!, notes.join()).toBe(true);
  });
  it('keeps things in cupboards, and both halves of a wardrobe are one', () => {
    for (const key of ORDER.filter((k) => kind(k).room)) {
      const w = new Play(), wall = kind(key).put === 'wall' ? 1 : 0; w.put(0, Y + wall, -3, B.STONE);
      w.world.set(0, Y + wall, -2, of(key)); if (kind(key).tall) w.world.set(0, Y + 1, -2, of(key, { up: true }));
      const seen: unknown[] = []; w.openBox = (...what: unknown[]) => { seen.push(what); };
      use(w, null, [0.5, Y + 0.5 + wall, -1.4]); if (kind(key).tall) use(w, null, [0.5, Y + 1.5, -1.5]);
      expect(seen, key).toEqual(Array(kind(key).tall ? 2 : 1).fill([key, [0, Y + wall, -2]]));
      const slots = w.sim.box(key as 'cabinet', [0, Y + wall, -2])!;
      expect(slots, key).toHaveLength(kind(key).room!);
      slots[2] = one('coal', 5);
      w.breakBlock(0, Y + (kind(key).tall ? 1 : wall), -2, { drops: true }); w.run(4);
      expect(left(w).map(([k]) => k).sort(), key).toEqual(['coal', itemOf(kind(key), {})].sort());
    }
  });
  it('cooks on a stove, but smelts nothing there', () => {
    expect(['raw_beef', 'raw_iron'].map((k) => bakes(B.STOVE, k))).toEqual(['roast_beef', null]);
    const w = new Workshop(); w.put(0, Y, 0, B.STOVE);
    const k = w.sim.kiln(0, Y, 0); k.slots[0] = one('raw_beef', 1); k.slots[1] = one('coal', 1);
    w.run(5);
    expect(lookAt(w, 0, Y, 0).on).toBe(true);
    w.run(410);
    expect(k.slots[2]).toEqual(one('roast_beef'));
  });
  it('puts things on a shelf, and all of them come down with it', () => {
    const w = new Play(); w.put(0, Y + 1, -3, B.STONE); w.world.set(0, Y + 1, -2, of('wall_shelf'));
    for (const [x, key] of [[0.2, 'clock'], [0.5, 'book'], [0.8, 'bread']] as const) use(w, one(ITEMS.has(key) ? key : 'apple', 3), [x, Y + 1.56, -1.8]);
    const on = () => w.sim.shown.values().next().value!.map((s) => s?.key ?? null);
    expect([on().filter(Boolean).length, w.player.inv.main?.n]).toEqual([3, 2]);
    use(w, null, [0.5, Y + 1.56, -1.8]);
    expect([on()[1], w.has('book')]).toEqual([null, 1]);
    w.breakBlock(0, Y + 1, -2, { drops: true });
    expect([left(w).length, w.sim.shown.size]).toEqual([3, 0]);
    expect(w.sim.exhibit(0, Y + 1, -2, 0, one('book'))).toBeUndefined();
  });
  it('paints with a brush, a whole sofa at once, and turns things about', () => {
    const w = new Play(); for (let x = -1; x < 2; x++) w.world.set(x, Y, -2, of('sofa', { colour: 1 }));
    use(w, one('paintbrush'), [0.5, Y + 0.4, -1.4]);
    expect([-1, 0, 1].map((x) => lookAt(w, x, Y, -2).colour)).toEqual([2, 2, 2]);
    use(w, one('paintbrush'), [0.5, Y + 0.4, -1.4], true);
    expect([-1, 0, 1].map((x) => lookAt(w, x, Y, -2).finish)).toEqual([1, 1, 1]);
    const v = new Play(); v.world.set(0, Y, -2, of('armchair'));
    for (const facing of [1, 2, 3, 0]) { use(v, null, [0.5, Y + 0.4, -1.5], true); expect(lookAt(v, 0, Y, -2).facing).toBe(facing); }
  });
  it('sleeps in a bed of the joiner\'s, and opens the bench itself', () => {
    const w = new Play();
    use(w, one('bed_foot_oak_white'), [0.5, Y, -1.5]);
    expect([lookAt(w, 0, Y, -2).key, lookAt(w, 0, Y, -3).key]).toEqual(['bed_foot', 'bed_head']);
    use(w, null, [0.5, Y + 0.5, -1.5]);
    expect(w.opened).toEqual([`bed 0,${Y},-2`]);
    w.breakBlock(0, Y, -3, { drops: true }); w.run(4);
    expect([w.id(0, Y, -2), left(w)]).toEqual([0, [['bed_foot_oak_white', 1]]]);
    w.world.set(0, Y, -2, ID.joiners_bench!);
    use(w, null, [0.5, Y + 0.5, -1]);
    expect(w.opened.at(-1)).toBe('joiner');
  });
  it('has cupboards that no piston moves, chairs that it pushes and vases that it breaks', () => {
    const firm = (key: PieceKey) => hold(of(key));
    expect((['cabinet', 'wardrobe', 'stove', 'desk', 'counter'] as const).map(firm)).toEqual([3, 3, 3, 3, 3]);
    expect((['chair', 'sofa', 'table', 'column', 'joiners_bench'] as const).map(firm)).toEqual([2, 2, 2, 2, 2]);
    expect((['vase', 'plate', 'picture', 'pendant', 'rug', 'floor_lamp', 'tub', 'bed_foot', 'showcase'] as const).map(firm)).toEqual(Array(9).fill(1));
    const w = new Workshop();
    w.put(0, Y, 0, B.PISTON, 0); w.put(1, Y, 0, ID.chair!); w.put(2, Y, 0, ID.table!); w.put(2, Y + 1, 0, ID.vase!);
    w.put(0, Y + 1, 0, B.THRUM_BLOCK); w.run(10);
    expect([lookAt(w, 2, Y, 0).key, lookAt(w, 3, Y, 0).key]).toEqual(['chair', 'table']);
  });
  it('listens to four records, each a tune of its own', () => {
    expect(new Set(RECORDS).size).toBe(4);
    RECORDS.forEach((name, i) => { const s = score(i); expect(s.length, name).toBeGreaterThan(30); expect(s.notes.length, name).toBeGreaterThan(60); for (const n of s.notes) expect(n.at >= 0 && n.at < s.length && n.s > 0 && n.note > 20 && n.note < 109 && n.vel > 0, name).toBe(true); });
  });
});

describe('paper, paint and tiles', () => {
  const PAPER = 'wallpaper_damask_teal', room = () => { const w = new Play(); for (let x = -2; x < 3; x++) for (let y = Y; y < Y + 3; y++) w.put(x, y, -3, B.OAK_PLANKS); return w; }, front: At = [0.5, Y + 1.5, -2], laid = (w: Workshop, x = 0, y = Y + 1) => COVERS[w.world.laidAt(x, y, -3, 4)]?.key ?? null;
  it('go on one side of a block, and come off again', () => {
    const w = room();
    use(w, one(PAPER, 3), front);
    expect([laid(w), w.player.inv.main?.n, w.laid.on.size]).toEqual([PAPER, 2, 1]);
    use(w, one('paint_rose', 3), front); // over it goes the paint
    expect([laid(w), w.has(PAPER), w.player.inv.main?.n]).toEqual(['paint_rose', 1, 2]);
    use(w, one('shears'), front);
    expect([laid(w), w.has('paint_rose')]).toEqual([null, 1]);
  });
  it('cover the whole wall for somebody who sneaks, as far as they go', () => {
    const w = room();
    use(w, one(PAPER, 64), front, true);
    expect([w.laid.on.size, w.player.inv.main?.n]).toEqual([15, 49]);
    const few = room();
    use(few, one(PAPER, 4), front, true);
    expect([few.laid.on.size, few.player.inv.main]).toEqual([4, null]);
    use(w, one('paintbrush'), front, true);
    expect([laid(w, -2, Y), laid(w, 2, Y + 2)]).toEqual(['wallpaper_damask_indigo', 'wallpaper_damask_indigo']);
    use(w, one('shears'), front, true);
    expect([w.laid.on.size, w.has('wallpaper_damask_indigo')]).toEqual([0, 15]);
  });
  it('come down with the wall, and nothing of them stays in the air', () => {
    const w = room();
    use(w, one(PAPER), front);
    w.breakBlock(0, Y + 1, -3, { drops: true });
    expect([left(w), w.laid.on.size]).toEqual([[['oak_planks', 1], [PAPER, 1]], 0]);
    w.put(0, Y + 1, -3, B.OAK_PLANKS);
    expect(laid(w)).toBeNull();
  });
  it('do not hold on sand, leaves or books', () => {
    for (const id of [B.SAND, B.OAK_LEAVES, B.BOOKSHELF, B.GLASS, B.STAIRS[0]!]) { const w = new Play(); w.put(0, Y + 1, -3, id); use(w, one(PAPER), front); expect([laid(w), w.player.inv.main?.n, w.said.length > 0], B.BLOCKS[id]!.key).toEqual([null, 1, true]); }
  });
  it('are all there, each under its own number', () => {
    expect(new Set(COVERS.map((c) => c?.key)).size).toBe(COVERS.length);
    COVERS.forEach((c, i) => { if (c) { expect(coverOf(c.key)).toBe(i); expect(ITEMS.get(c.key)?.cover).toBe(i); expect(MATERIALS[c.tex]).toBeDefined(); expect(c.tint).toBeLessThan(PALETTE.length); } });
    expect([coverOf(PAPER), coverOf('paint_white'), coverOf('marble_white')]).toEqual([6, 33, 73]); // worlds know them by these
  });
});
