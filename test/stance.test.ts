import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TAU } from '../src/core/math.ts';
import { ASTRIDE, EDGE } from '../src/entity/acts.ts';
import { BODIES, LOOKS, type Body } from '../src/entity/body.ts';
import { strideOf } from '../src/entity/bodies/people.ts';
import { HIPS } from '../src/entity/bodies/stance.ts';
import type { Motion } from '../src/entity/flesh.ts';
import { drawn, through, type Box } from './checkup.ts';

/** Everybody who has the body of a person: all villagers in all they wear, the pedlars, the people in the city, and those under the spell of the moon. */
const PEOPLE: [string, Body][] = (['settler', 'pedlar', 'citizen', 'moonstruck'] as const).flatMap((k) => (LOOKS[k] ?? [BODIES[k]]).map((b, i): [string, Body] => [`${k} ${i}`, b]));
const GOWNS = PEOPLE.filter(([, b]) => b.shape!.gown), VILLAGERS = PEOPLE.filter(([k]) => k.startsWith('settler'));
const corners = ({ m, s: { half: [x, y, z] } }: Box) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? x : -x, i & 2 ? y : -y, i & 4 ? z : -z).applyMatrix4(m));
const span = (l: Box[], axis: 'x' | 'y' | 'z') => { const all = l.flatMap(corners).map((v) => v[axis]); return [Math.min(...all), Math.max(...all)] as const; };
const SEEDS = [0.04, 0.17, 0.33, 0.46, 0.58, 0.71, 0.86, 0.97], close = (a: number, b: number, by: number) => Math.abs(a - b) <= by;
/** Where the hips are, and whether every part of every limb is where the part before it ends. */
function whole(body: Body, m: Partial<Motion>, who: string) {
  drawn(body, m);
  const s = body.shape!, at = (i: 0 | 1, of: 'knees' | 'ankles') => s[of][i]!;
  for (const i of [0, 1] as const) {
    const [k, a, h] = [at(i, 'knees'), at(i, 'ankles'), s.at], out = i ? -1 : 1;
    expect(Math.hypot(k[0]! - h[0]! - out * 0.11, k[1]! - h[1]!, k[2]! - h[2]!), `${who}: the thigh comes off the hips`).toBeLessThan(0.43);
    expect(Math.abs(Math.hypot(k[0]! - a[0]!, k[1]! - a[1]!, k[2]! - a[2]!) - 0.302), `${who}: the shin comes off the knee`).toBeLessThan(0.02);
  }
  return s;
}

describe('people on their feet', () => {
  it('stay on the ground with the foot that carries them, whether they walk or run', () => {
    for (const [who, body] of [VILLAGERS[0]!, VILLAGERS[3]!, ...PEOPLE.filter(([k]) => k === 'pedlar 0' || k === 'citizen 0')]) for (const gait of [0.2, 0.3, 0.44, 0.6, 0.8, 1]) {
      const long = strideOf(gait), n = 120, feet = new Set(body.bones.flatMap((_, i) => (body.pieces.some((p) => p.bone === i && p.at[1] < -0.03 && p.at[1] > -0.05 && p.at[2] === 0.034) ? [i] : []))), last: (number | null)[] = [null, null], from = [0, 0];
      let slid = 0, air = 0;
      for (let j = 0; j <= n * 2; j++) {
        const how = { gait, stride: (j / n) * TAU }, s = whole(body, how, `${who} at ${gait}`), on = (j / n) * long, [low] = span(drawn(body, how).filter((q) => feet.has(q.p.bone)), 'y');
        for (const i of [0, 1] as const) {
          const [, y, z] = s.ankles[i]!, boots = y! < 0.081;
          expect(y!, `${who}: a foot in the ground`).toBeGreaterThan(0.07);
          if (!boots) { last[i] = null; continue; }
          if (last[i] === null) from[i] = on + z!;
          last[i] = on + z!;
          slid = Math.max(slid, Math.abs(on + z! - from[i]!));
        }
        expect(low, `${who} at ${gait}: a sole in the ground`).toBeGreaterThan(-0.045); // but for the tip of a boot, which would bend
        if (low > 0.03) air++;
      }
      expect(slid, `${who} at ${gait} slides`).toBeLessThan(0.05);
      if (gait < 0.5) expect(air, `${who} at ${gait} floats`).toBe(0); else if (gait === 1 && !body.shape!.gown) expect(air, `${who} never gets off the ground`).toBeGreaterThan(20);
    }
  });
  it('swing the arm opposite to the leg that goes ahead', () => {
    for (const [who, body] of VILLAGERS.slice(0, 8)) for (const gait of [0.3, 0.44, 1]) {
      let with_ = 0, against = 0;
      for (let j = 0; j < 40; j++) { const s = whole(body, { gait, stride: (j / 40) * TAU }, who), legs = s.ankles[0]![2]! - s.ankles[1]![2]!, arms = s.fists[0]![2]! - s.fists[1]![2]!; if (Math.abs(legs) > 0.15) { if (legs * arms < 0) against++; else with_++; } }
      expect(against, `${who} at ${gait}`).toBeGreaterThan(15);
      expect(with_, `${who} at ${gait}`).toBeLessThan(against * 0.3);
    }
  });
  it('stand upright, with both soles on the ground', () => {
    for (const [who, body] of PEOPLE) for (const time of [0, 3.7, 11.2, 19.9]) {
      const s = whole(body, { time }, who), [low, top] = span(drawn(body, { time }), 'y');
      expect(s.at[1]!, who).toBeGreaterThan(HIPS - 0.03);
      expect(low, `${who} stands in the ground`).toBeGreaterThan(-0.02);
      expect(low, `${who} floats`).toBeLessThan(0.02);
      expect(top, who).toBeGreaterThan(1.6);
    }
  });
});

describe('people who sit', () => {
  it('have their seat, their feet and their legs on the ground at night, and the trunk on top of the hips', () => {
    for (const [who, body] of PEOPLE) for (const seed of SEEDS) for (const time of [0, 1.4, 2.9]) {
      const [, tall] = span(drawn(body, { seed }).filter((q) => q.p.bone === 2), 'y'), m = { sit: 1, seed, time }, s = whole(body, m, `${who} (${seed})`), all = drawn(body, m), [low] = span(all, 'y'), head = all.filter((q) => q.p.bone === 2);
      expect(s.at[1]!, `${who}: the hips`).toBeGreaterThan(0.07);
      expect(s.at[1]!, `${who}: the hips`).toBeLessThan(0.14); // somebody sits on the ground, and does not hang in the air
      expect(low, `${who} sinks into the ground`).toBeGreaterThan(-0.055);
      expect(span(head, 'y')[1], `${who} is as tall as somebody on their feet`).toBeLessThan(tall - 0.55);
      for (const i of [0, 1] as const) {
        const sole = s.ankles[i]![1]! - 0.078;
        expect(close(sole, 0, 0.02), `${who}: a foot hangs ${sole.toFixed(2)} m above the ground`).toBe(true);
        expect(s.knees[i]![1]!, `${who}: the knees are as high as the chin`).toBeLessThan(0.50);
        expect(s.knees[i]![2]!, `${who}: the knees are not in front`).toBeGreaterThan(0.1);
      }
      expect(span(head.filter((q) => q.s.fur === 0 || q.s.fur === undefined), 'y')[0], `${who}: the head is between the knees`).toBeGreaterThan(0.45);
    }
  });
  it('sit on a chair as high as it is, with their feet down or hanging', () => {
    for (const [who, body] of PEOPLE.filter((_, i) => i % 3 === 0)) for (const seat of [0.44, 0.475, 0.5375, 0.775]) for (const seed of SEEDS) {
      const s = whole(body, { sit: 1, seat, seed }, who);
      expect(close(s.at[1]!, seat + 0.118, 0.02), `${who}: the hips are ${(s.at[1]! - seat).toFixed(2)} m above a seat ${seat} m high`).toBe(true);
      for (const i of [0, 1] as const) {
        expect(close(s.knees[i]![1]!, s.at[1]!, 0.16), `${who}: the thighs are not level on a seat ${seat} m high`).toBe(true);
        expect(s.ankles[i]![1]!, `${who}: a foot in the ground`).toBeGreaterThan(0.07);
        expect(s.ankles[i]![1]!, `${who}: the shins do not hang down`).toBeLessThan(s.knees[i]![1]! - 0.2);
      }
    }
  });
  it('let their legs hang over an edge, and have them on both sides of whatever they ride', () => {
    for (const [who, body] of PEOPLE.filter((_, i) => i % 3 === 0)) for (const seed of SEEDS) {
      const s = whole(body, { sit: 1, seat: EDGE, seed }, who);
      for (const i of [0, 1] as const) expect(s.ankles[i]![1]!, who).toBeLessThan(0);
      const r = whole(body, { sit: 1, seat: ASTRIDE, seed }, who);
      expect(r.knees[0]![0]! - r.knees[1]![0]!, who).toBeGreaterThan(0.55);
    }
  });
  it('sit down and get up without falling apart', () => {
    for (const [who, body] of VILLAGERS.slice(0, 8)) for (const seat of [0, 0.475, EDGE]) for (let k = 0; k <= 1.001; k += 0.05) whole(body, { sit: k, seat, seed: 0.3 }, who);
  });
});

describe('people in bed', () => {
  it('lie on the mattress with all of their body, on their back or on one side', () => {
    const ways = new Set<string>();
    for (const [who, body] of VILLAGERS) for (const seed of [...SEEDS, 0.12, 0.25, 0.39, 0.52, 0.65, 0.79, 0.91]) {
      const all = drawn(body, { graze: 1, seed }).filter((q) => q.p.bone <= 3 || !q.p.tag), [low, high] = span(all.filter((q) => (q.s.fur ?? 0) === 0), 'y'), [, feet] = span(all, 'z'), [head] = span(all, 'z'), [l, r] = span(all, 'x');
      expect(low, `${who} (${seed}) lies in the mattress`).toBeGreaterThan(-0.12);
      expect(high, `${who} (${seed}) sits up in bed`).toBeLessThan(0.78);
      expect(feet, `${who} (${seed})`).toBeLessThan(0.1);
      expect(head, `${who} (${seed})`).toBeGreaterThan(-2.05);
      expect(Math.max(-l, r), `${who} (${seed}) hangs over the side of the bed`).toBeLessThan(0.5);
      ways.add(body.shape!.folded ? 'side' : 'back');
    }
    expect([...ways].sort()).toEqual(['back', 'side']);
  });
});

describe('a gown', () => {
  it('covers the legs of whoever stands, walks and runs in it', () => {
    expect(GOWNS.length).toBeGreaterThan(8);
    for (const [who, body] of GOWNS) for (const gait of [0, 0.2, 0.44, 0.7, 1]) for (let j = 0; j < (gait ? 24 : 1); j++) {
      const by = through(body, { gait, stride: (j / 24) * TAU, seed: 0.3 });
      expect(by, `a leg of ${who} comes ${(by * 100).toFixed(1)} cm through the gown at ${gait}, ${j}/24 of a stride`).toBeLessThan(0.02);
      if (gait < 0.8) expect(body.shape!.tight, `${who} at ${gait}`).toBe(false);
    }
  });
  it('hangs free of the ground, and never opens like an umbrella', () => {
    for (const [who, body] of GOWNS) for (const gait of [0, 0.44, 1]) for (let j = 0; j < 24; j++) {
      const hem = drawn(body, { gait, stride: (j / 24) * TAU, seed: 0.3 }).filter((q) => q.p.tag === 'hem'), [low] = span(hem, 'y'), [a, b] = span(hem, 'z');
      expect(low, who).toBeGreaterThan(0.06);
      expect(b - a, `${who} at ${gait}`).toBeLessThan(1.25);
    }
  });
});
