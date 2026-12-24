import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Piece } from '../src/entity/body.ts';
import { FLAP_L, FLAP_R, HEAD, LEG_L, LEG_R, SKIRT, TAIL, dressed } from '../src/entity/clothes.ts';
import { AVATARS, BEARDS, CHOICES, EXTRAS, FRAMES, HAIRS, HATS, WEARS, bit, pack, same, stranger, surprise, unpack, type Look } from '../src/entity/look.ts';
import { Wanderer, still, type Act } from '../src/entity/wanderer.ts';
import { ARMOR_KEYS, ITEMS } from '../src/game/items.ts';
import { loadSettings, lookOf, wear } from '../src/game/settings.ts';
import type { FurRenderer, PartLight, Skin } from '../src/render/fur.ts';
import { Movers } from '../src/render/movers.ts';

const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, BARE = [null, null, null, null], rng = new Rng(3), dice = () => rng.next();
const valid = (l: Look) => (Object.keys(CHOICES) as (keyof Look)[]).every((k) => Number.isInteger(l[k]) && l[k] >= 0 && l[k] < CHOICES[k]);
const base = AVATARS[1]!.look, like = (o: Partial<Look>): Look => ({ ...base, hat: 0, more: 0, ...o }), ALL = (1 << EXTRAS.length) - 1;

/** What would be drawn of somebody, piece by piece, with their eyes open. */
function draw(look: Look, act: Partial<Act> = {}, gear: (string | null)[] = BARE) {
  const w = new Wanderer(look), parts: { p: Piece; m: THREE.Matrix4; s: Skin }[] = [], pieces = dressed(gear, look).pieces.filter((p) => p.tag !== 'lid'), box = new THREE.Box3(), v = new THREE.Vector3();
  const fur = { movers: new Movers(), eye: new THREE.Vector3(), add: (m: THREE.Matrix4, s: Skin) => { parts.push({ p: pieces[parts.length]!, m: m.clone(), s: { ...s, half: [...s.half], cut: s.cut && [...s.cut] } }); } } as unknown as FurRenderer;
  w.pose(0, 0, 0, 0, 0, { ...still(), shut: false, ...act }); // once for the bones, once more now that it is known what they wear
  w.draw(fur, gear, light, 0, false);
  parts.length = 0;
  w.pose(0, 0, 0, 0, 0, { ...still(), shut: false, ...act });
  w.draw(fur, gear, light, 0, false);
  for (const { m, s } of parts) for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? s.half[0] : -s.half[0], i & 2 ? s.half[1] : -s.half[1], i & 4 ? s.half[2] : -s.half[2]).applyMatrix4(m));
  return { parts, box, count: pieces.length };
}

describe('what somebody looks like', () => {
  it('travels as a few small whole numbers and comes back the same', () => {
    for (const l of [...AVATARS.map((a) => a.look), ...Array.from({ length: 300 }, () => surprise(dice))]) {
      const sent = JSON.parse(JSON.stringify(pack(l))) as unknown;
      expect(JSON.stringify(sent).length).toBeLessThan(45);
      expect(unpack(sent, stranger(3))).toEqual(l);
      expect(same(unpack(sent), l)).toBe(true);
    }
  });
  it('keeps what makes sense and replaces the rest', () => {
    const or = stranger(4);
    for (const bad of [null, undefined, 7, 'look', {}, [], [NaN], ['1', '2'], Array(12).fill(-1), Array(12).fill(1e9), Array(12).fill(0.5), Array(12).fill(null)]) expect(unpack(bad, or)).toEqual(or);
    expect(unpack([1, 99, 3], or)).toEqual({ ...or, frame: 1, eyes: 3 });
    expect(unpack([...pack(base), 1, 2, 3], or)).toEqual(base); // from a newer version that knows more
  });
  it('offers as many women as men to start from, all of them different', () => {
    expect(AVATARS.length).toBe(12);
    expect(AVATARS.filter((a) => a.look.frame === 1).length).toBe(6);
    expect(new Set(AVATARS.map((a) => a.name)).size).toBe(12);
    expect(new Set(AVATARS.map((a) => pack(a.look).join())).size).toBe(12);
    for (const { name, look } of AVATARS) { expect(valid(look), name).toBe(true); if (look.frame === 1) expect(look.beard, name).toBe(0); }
  });
  it('surprises with everything there is, and with nothing there is not', () => {
    const seen = Object.fromEntries(Object.keys(CHOICES).map((k) => [k, new Set<number>()])) as Record<keyof Look, Set<number>>;
    for (let i = 0; i < 4000; i++) { const l = surprise(dice); expect(valid(l)).toBe(true); for (const k of Object.keys(CHOICES) as (keyof Look)[]) seen[k].add(l[k]); }
    for (const k of Object.keys(CHOICES) as (keyof Look)[]) if (k !== 'more') expect(seen[k].size, k).toBe(CHOICES[k]);
    for (const e of EXTRAS) expect([...seen.more].some((m) => m & bit(e)), e).toBe(true);
    for (const r of [0, 0.999999, 1]) expect(valid(surprise(() => r))).toBe(true);
  });
  it('is remembered, and a new choice always counts as newer', () => {
    const s = loadSettings(); // nowhere to load from here, so as if for the first time
    expect(s.since).toBe(0);
    expect(AVATARS.some((a) => same(a.look, lookOf(s)))).toBe(true);
    wear(s, like({ frame: 1 }));
    expect([lookOf(s).frame, s.since > 1.7e12]).toEqual([1, true]);
    s.since = Date.now() + 1e9; // the clock was wrong back then
    const before = s.since;
    wear(s, base);
    expect(s.since).toBeGreaterThan(before);
  });
});

describe('clothes', () => {
  it('stand on the ground and stay close to the body, whatever is combined', () => {
    let n = 0;
    for (let frame = 0; frame < FRAMES.length; frame++) for (let w = 0; w < WEARS.length; w++) for (let hair = 0; hair < HAIRS.length; hair++) for (let hat = 0; hat < HATS.length; hat++) {
      const l = like({ frame, wear: w, hair, hat, beard: n % BEARDS.length, more: n % 3 ? ALL : 0 }), what = `${FRAMES[frame]}, ${WEARS[w]}, ${HAIRS[hair]}, ${HATS[hat]}`, { parts, box, count } = draw(l, {}, n % 4 ? BARE : ARMOR_KEYS.map((k, i) => (n >> (2 + i)) & 1 ? `iron_${k}` : null));
      expect(parts.length, what).toBe(count);
      for (const { m, s } of parts) if (!m.elements.every(Number.isFinite) || !s.half.every((h) => h > 0)) throw new Error(`broken piece: ${what}`);
      expect(Math.abs(box.min.y), what).toBeLessThan(0.03);
      expect(box.max.y, what).toBeGreaterThan(1.72); expect(box.max.y, what).toBeLessThan(2.12);
      expect(Math.max(box.max.x, -box.min.x), what).toBeLessThan(0.56);
      expect(Math.max(box.max.z, -box.min.z), what).toBeLessThan(0.46);
      n++;
    }
    expect(n).toBe(924);
  });
  it('look different for each choice', () => {
    const key = (l: Look) => JSON.stringify(dressed(BARE, l).pieces);
    for (const frame of [0, 1]) for (const k of Object.keys(CHOICES) as (keyof Look)[]) {
      if (k === 'more' || (k === 'beard' && frame)) continue; // a woman has no beard, whatever the number says
      const from = like({ frame, hair: 3, wear: 4, hat: 3 }), all = new Set(Array.from({ length: CHOICES[k] }, (_, i) => key({ ...from, [k]: i })));
      expect(all.size, `${k} of a ${FRAMES[frame]}`).toBe(CHOICES[k]);
    }
    for (const e of EXTRAS) expect(key(like({ more: bit(e) })), e).not.toBe(key(like({})));
    expect(key(like({ frame: 1, beard: 4 }))).toBe(key(like({ frame: 1, beard: 0 })));
  });
  it('make a woman slimmer than a man, and as tall', () => {
    const wide = (frame: number) => { const { box } = draw(like({ frame, wear: 1, hair: 1 })); return [box.max.x - box.min.x, box.max.y] as const; }, [man, m] = wide(0), [woman, w] = wide(1);
    expect(woman).toBeLessThan(man - 0.05);
    expect(Math.abs(m - w)).toBeLessThan(0.02);
  });
  it('let no hair grow through a hat', () => {
    const lines = (l: Look) => dressed(BARE, l).pieces.map((p) => JSON.stringify(p));
    for (const hat of ['Straw hat', 'Felt hat', 'Knitted cap', 'Headscarf'] as const) for (let hair = 1; hair < HAIRS.length; hair++) for (const frame of [0, 1]) {
      const l = like({ frame, hair, hat: HATS.indexOf(hat) }), bald = new Set(lines({ ...l, hair: 0 })), own = lines(l).filter((p) => !bald.has(p)).map((p) => JSON.parse(p) as Piece);
      expect(own.length, HAIRS[hair]).toBeGreaterThan(0);
      for (const p of own) if (p.bone === HEAD || p.bone === TAIL) expect((p.bone === TAIL ? 0.345 : 0) + p.at[1] + p.skin.half[1], `${HAIRS[hair]} below the ${hat}`).toBeLessThan(0.346);
    }
  });
  it('of cloth give way to the legs, however somebody moves', () => {
    const local = new THREE.Vector3(), into = new THREE.Matrix4();
    let looked = 0;
    for (const w of ['Tunic', 'Dress', 'Long coat'] as const) for (const frame of [0, 1]) for (const act of [...Array.from({ length: 12 }, (_, i): Partial<Act> => ({ walked: i * 0.2, pace: 1, speed: 0.28 })), ...Array.from({ length: 6 }, (_, i): Partial<Act> => ({ walked: i * 0.4, pace: 0.5, speed: 0.12, sneak: 1 })), { sit: 1 }, { air: 0.4 }, { climb: 1, y: 2.3 }]) {
      const { parts } = draw(like({ frame, wear: WEARS.indexOf(w) }), act), skirts = parts.filter((q) => q.p.tag === 'hem' && q.s.half[1] > 0.05), legs = parts.filter((q) => (q.p.bone === LEG_R || q.p.bone === LEG_L) && q.p.at[1] === -0.305);
      expect([skirts.length, legs.length]).toEqual([w === 'Long coat' ? 2 : 1, 2]);
      for (const leg of legs) {
        const skirt = skirts.find((q) => q.p.bone === (w === 'Long coat' ? (leg.p.bone === LEG_R ? FLAP_R : FLAP_L) : SKIRT))!, { half, cut } = skirt.s;
        into.copy(skirt.m).invert();
        for (let i = 0; i <= 10; i++) for (const z of [-1, 1]) {
          local.set(0, leg.s.half[1] * (1 - i / 5), leg.s.half[2] * z * 0.96).applyMatrix4(leg.m).applyMatrix4(into);
          if (Math.abs(local.y) > half[1]) continue; // above or below the cloth
          looked++;
          const room = half[2] * (1 - cut![1] * (local.y / half[1])) + 0.012; // a little may touch
          if (Math.abs(local.z) > room) throw new Error(`a leg comes through the ${w} of a ${FRAMES[frame]} by ${(Math.abs(local.z) - room).toFixed(3)} m: ${JSON.stringify(act)}`);
        }
      }
    }
    expect(looked).toBeGreaterThan(500);
  });
  it('make room for armour: trousers below plates, and hair below a helmet', () => {
    const iron = ARMOR_KEYS.map((k) => `iron_${k}`);
    for (const frame of [0, 1]) for (let w = 0; w < WEARS.length; w++) {
      const all = dressed(iron, like({ frame, wear: w, hat: 1, hair: 6 }));
      expect(all.pieces.some((p) => p.tag === 'hem'), WEARS[w]).toBe(false);
      expect(all.pieces.some((p) => p.bone === HEAD && p.skin.half[0] > 0.3), 'no straw hat over a helmet').toBe(false);
      expect(all.skirted).toBe(false);
    }
  });
  it('show every piece of gear there is, and leave the hair below a crown alone', () => {
    const worn = [...ITEMS.values()].filter((d) => d.armor), seen = new Set<string>(), on = (key: string, slot: number) => BARE.map((_, i) => (i === slot ? key : null));
    expect(worn.map((d) => d.key)).toEqual(expect.arrayContaining(['iron_hood', 'turtle_hood', 'crown']));
    expect(worn.length).toBeGreaterThan(17);
    for (const { key, armor } of worn) for (const frame of [0, 1]) for (let hair = 0; hair < HAIRS.length; hair++) {
      const l = like({ frame, hair, hat: 1, wear: hair % WEARS.length }), gear = on(key, armor!.slot), what = `${key} on a ${FRAMES[frame]}, ${HAIRS[hair]}`, { parts, box } = draw(l, {}, gear), all = JSON.stringify(dressed(gear, l).pieces);
      for (const { m, s } of parts) if (!m.elements.every(Number.isFinite) || !s.half.every((h) => h > 0) || ![...s.root, ...s.tip].every(Number.isFinite)) throw new Error(`broken piece: ${what}`);
      expect(all === JSON.stringify(dressed(BARE, l).pieces), what).toBe(false);
      expect(box.max.y, what).toBeLessThan(2.12);
      if (!hair && !frame) seen.add(all);
    }
    expect(seen.size).toBe(worn.length); // none is mistaken for another
    const own = (gear: (string | null)[], hat: number) => dressed(gear, like({ hair: 3, hat })).pieces.filter((p) => p.bone === HEAD && p.skin.fur > 0).length;
    expect([own(on('crown', 0), 1), own(on('turtle_hood', 0), 0) < own(BARE, 0)]).toEqual([own(BARE, 0), true]);
  });
  it('close their eyes and open them again', () => {
    const w = new Wanderer(base), lids = (act: Partial<Act>) => { let n = 0; w.pose(0, 0, 0, 0, 0, { ...still(), ...act }); w.draw({ movers: new Movers(), eye: new THREE.Vector3(), add: () => { n++; } } as unknown as FurRenderer, BARE, light, 0, false); return n; }, open = lids({ shut: false });
    expect(lids({ shut: true })).toBe(open + 2);
    const blinks = Array.from({ length: 1200 }, (_, i) => lids({ time: i / 60 }) - open);
    expect(new Set(blinks)).toEqual(new Set([0, 2]));
    const share = blinks.filter(Boolean).length / blinks.length;
    expect(share).toBeGreaterThan(0.01); expect(share).toBeLessThan(0.12);
  });
});
