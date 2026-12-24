import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Piece } from '../src/entity/body.ts';
import { CLOAK, FAN, FLAP_L, FLAP_R, HEAD, HIPS, LEG_L, LEG_R, RIBS, SKIRT, TAIL, TRAIN, WING, dressed } from '../src/entity/clothes.ts';
import { Figure, type Stance } from '../src/entity/figure.ts';
import { AVATARS, BEARDS, CHOICES, EXTRAS, FRAMES, HAIRS, HATS, WEARS, bit, pack, same, stranger, surprise, unpack, type Look } from '../src/entity/look.ts';
import { Wanderer, still, type Act } from '../src/entity/wanderer.ts';
import { ARMOR_KEYS, ITEMS, WINGS } from '../src/game/items.ts';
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

describe('wings on somebody', () => {
  const WORN = [null, WINGS, null, null], soar = (o: Partial<Act> = {}): Partial<Act> => ({ tipped: 1, tip: Math.PI / 2, open: 1, flex: 0.12, speed: 1.2, headPitch: -0.9, ...o });
  const wide = (b: THREE.Box3) => b.max.x - b.min.x, isWing = (p: Piece) => p.bone >= FAN;
  /** Only what belongs to the wings. */
  const wings = (d: ReturnType<typeof draw>) => { const box = new THREE.Box3(), v = new THREE.Vector3(); for (const { p, m, s } of d.parts) if (isWing(p)) for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? s.half[0] : -s.half[0], i & 2 ? s.half[1] : -s.half[1], i & 4 ? s.half[2] : -s.half[2]).applyMatrix4(m)); return box; };
  it('hang down the back on the ground, where they neither drag nor stick out far', () => {
    for (const frame of [0, 1]) for (const act of [{}, { pace: 1, speed: 0.28, walked: 0.6 }, { pace: 1, speed: 0.28, walked: 1.8 }, { sneak: 1 }] as Partial<Act>[]) {
      const b = wings(draw(like({ frame }), act, WORN)), what = `${FRAMES[frame]} ${JSON.stringify(act)}`;
      expect(b.min.y, what).toBeGreaterThan(-0.02);
      expect(b.max.y, what).toBeLessThan(1.6);
      expect(wide(b), what).toBeLessThan(1.65);
      expect((b.min.z + b.max.z) / 2, what).toBeLessThan(-0.15);
    }
  });
  it('span more than two metres in the air, above somebody who lies on their belly', () => {
    for (const frame of [0, 1]) {
      const d = draw(like({ frame }), soar(), WORN), b = wings(d), at = (bone: number) => { const l = d.parts.filter((q) => q.p.bone === bone).map((q) => new THREE.Vector3().setFromMatrixPosition(q.m)); return l.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(l.length); };
      expect(wide(b)).toBeGreaterThan(2);
      expect(wide(b)).toBeLessThan(3);
      expect(at(HEAD).z - at(LEG_L).z).toBeGreaterThan(0.9); // the head first
      expect(Math.abs(at(HIPS).y - at(LEG_L).y)).toBeLessThan(0.25);
      expect(b.max.y).toBeGreaterThan(at(HIPS).y);
      expect(d.box.min.y).toBeGreaterThan(-0.2);
    }
    const flat = draw(base, soar(), WORN).parts, rolled = draw(base, soar({ bank: 0.8 }), WORN).parts, tip = (l: typeof flat, side: number) => new THREE.Vector3().setFromMatrixPosition(l.find((q) => q.p.bone === FAN + side * WING)!.m).y;
    expect(Math.abs(tip(flat, 0) - tip(flat, 1))).toBeLessThan(0.05);
    expect(Math.abs(tip(rolled, 0) - tip(rolled, 1))).toBeGreaterThan(0.3);
  });
  it('have skin from rib to rib, however far they are open', () => {
    for (const open of [0, 0.25, 0.6, 1]) {
      const { parts } = draw(base, soar({ open, tipped: open ? 1 : 0 }), WORN), v = new THREE.Vector3(), q = new THREE.Vector3();
      let n = 0, far = 0;
      for (const side of [0, 1]) for (let i = 0; i < RIBS - 1; i++) {
        const of = (bone: number) => parts.find((k) => k.p.bone === FAN + side * WING + bone)!, web = of(i * 2 + 1), h = web.s.half, cut = web.s.cut![0]!;
        expect(web.p.tag).toBe('web');
        for (const rib of [of(i * 2), of(i * 2 + 2)]) { // the outer corner lies on the line of the rib
          const back = rib.m.clone().invert(), off = Math.min(...[-1, 1].map((x) => { v.set(x * h[0] * (1 + cut), -h[1], 0).applyMatrix4(web.m); q.copy(v).applyMatrix4(back); return Math.hypot(q.x, q.z); }));
          far = Math.max(far, off); n++;
        }
      }
      expect(n).toBe(16);
      expect(far, `open ${open}`).toBeLessThan(0.16);
    }
  });
  it('leave no room for a coat, a cloak or a bedroll', () => {
    const laden = like({ more: bit('Cloak') | bit('Bedroll') }), bones = (gear: (string | null)[]) => dressed(gear, laden).pieces.map((p) => p.bone);
    expect(bones(BARE).some((b) => b === CLOAK || b === TRAIN)).toBe(true);
    expect(bones(WORN).some((b) => b === CLOAK || b === TRAIN)).toBe(false);
    expect([dressed(WORN, laden).winged, dressed(BARE, laden).winged, dressed([null, 'iron_coat', null, null], laden).winged]).toEqual([true, false, false]);
    expect(bones(BARE).some((b) => b >= FAN)).toBe(false);
  });
  it('fit through a gap of one block together with whoever crawls', () => {
    for (const walked of [0, 0.4, 0.8, 1.2]) for (const gear of [WORN, BARE]) {
      const { box } = draw(base, { tipped: 1, tip: 1.52, crawl: 1, walked, pace: 0.4, speed: 0.05, headPitch: -1.05 }, gear);
      expect(box.max.y, `${walked}`).toBeLessThan(1);
      expect(box.min.y, `${walked}`).toBeGreaterThan(-0.12);
    }
  });
  // ---------------------------------------------------------- while they move
  const stance = (o: Partial<Stance> = {}): Stance => ({ x: 0, y: 0, z: 0, dx: 0, dz: 0, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swimming: false, sitting: false, flying: false, astride: false, row: 0, climbing: false, grounded: true, swing: 0, draw: -1, eat: -1, item: null, dead: false, fall: 0, ...o });
  const act = (f: Figure) => (f as unknown as { act: Act }).act, go = (f: Figure, seconds: number, s: Partial<Stance>) => { let most = 0; for (let t = 0; t < seconds; t += 1 / 60) { f.update(1 / 60, t, stance(s)); most = Math.max(most, act(f).flex); } return most; };
  const AIR = { gliding: true, grounded: false, eye: 0.4, dz: -1.4 } satisfies Partial<Stance>;
  it('open with a beat, and close again on the ground', () => {
    const f = new Figure();
    go(f, 0.5, {});
    expect([act(f).tipped, act(f).open]).toEqual([0, expect.closeTo(0, 5)]);
    const beat = go(f, 0.5, AIR);
    expect(beat).toBeGreaterThan(0.3);
    go(f, 1.5, AIR);
    expect([act(f).tipped > 0.99, act(f).open > 0.95, act(f).tip]).toEqual([true, true, Math.PI / 2]);
    expect(act(f).flex).toBeLessThan(0.2);
    go(f, 1.5, {});
    expect([act(f).tipped, act(f).crawl, Math.abs(act(f).open) < 0.02]).toEqual([0, 0, true]);
  });
  it('fold up in a dive, roll into a turn, and never shake', () => {
    const dive = new Figure(), turn = new Figure();
    go(dive, 2, { ...AIR, dz: -0.3, vy: -2.4, pitch: -1.4 });
    expect(act(dive).open).toBeLessThan(0.35);
    expect(act(dive).tip).toBeCloseTo(Math.PI / 2 + 1.4, 5);
    go(turn, 1, AIR);
    expect(Math.abs(act(turn).bank)).toBeLessThan(0.01);
    go(turn, 1, { ...AIR, dx: -0.7, dz: -1.2 }); // they still go a little to one side of where they look
    const left = act(turn).bank;
    go(turn, 1, { ...AIR, dx: 0.7, dz: -1.2 });
    expect(Math.abs(left)).toBeGreaterThan(0.3);
    expect(act(turn).bank).toBeCloseTo(-left, 1);
    const slow = new Figure();
    for (let i = 0; i < 40; i++) slow.update(0.25, i / 4, stance({ ...AIR, vy: Math.sin(i) })); // four pictures a second
    for (const k of ['open', 'flex', 'bank', 'tipped'] as const) expect(Math.abs(act(slow)[k]), k).toBeLessThan(1.6);
  });
  it('are as wide open for a rocket, which is held out ahead', () => {
    const f = new Figure();
    go(f, 2, { ...AIR, boosting: true, item: 'rocket' });
    expect(act(f).pulled).toBeGreaterThan(0.95);
    const { hand, left } = f.wanderer;
    expect(hand.z - left.z).toBeLessThan(-0.7); // they look towards -z
  });
});
