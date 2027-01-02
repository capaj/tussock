import { clamp } from '../../core/math.ts';
import * as B from '../../world/blocks.ts';
import { dice } from '../bodies/timing.ts';
import type { Doer, Errand, Steps } from '../errands.ts';
import type { Place } from '../haunts.ts';
import type { Spot } from '../wit.ts';

/** At the pond and at the well. Nobody takes a drop or a fish out of it that would be missing afterwards. */

/** Ticks that each of these takes, see bodies/clips/water.ts. */
const CAST = 34, REEL = 46, MEND = 62, WATERS = 88, WASH = 176, SKIM = 132, LIFTS = 38;
/** Ticks to draw water: deep well, shallow basin, and scooping from a pond, with one pail or two. */
const DRAW_WELL = 292, DRAW_WELL2 = 580, DRAW_BASIN = 208, DRAW_BASIN2 = 410, DRAW_POND = 98, DRAW_POND2 = 184;
/** What `far` says when putting something down or picking it up again: on the ground, upright beside it, and after a rest. */
const SET = 3, FREE = 5, REST = 8;
/** How far they go for it. */
const WAY = 52;

/** Ticks for so many rounds of a clip, matching each person's own pace in bodies/people.ts. */
const rounds = (d: Doer, one: number, n: number) => Math.ceil((one * n) / (0.94 + 0.12 * dice(1, d.m.seed)));

/** How many cells of open water there are that way. */
function room(d: Doer, [x, y, z]: Spot, dx: number, dz: number): number {
  const { get } = d.g;
  let n = 0;
  while (n < 6 && (get(x + dx * n, y, z + dz * n) & 255) === B.WATER && !(get(x + dx * n, y + 1, z + dz * n) & 255)) n++;
  return n;
}
/** Goes to the middle of a cell and turns to face `to`. */
function* step(d: Doer, at: Spot, to: Spot, pace?: number): Steps<boolean> {
  if (!(yield* d.go(at, 0.35, pace))) return false;
  if (!(yield* d.close(at[0] + 0.5, at[2] + 0.5))) return false;
  yield* d.wait(10, { to });
  return true;
}
/** Puts down what they carry with `pail` or `yoke`, or picks it up again, moving `far` smoothly so nothing jumps. */
function* sets(d: Doer, act: 'pail' | 'yoke', thing: string, down: boolean, to?: Spot, rest = false): Steps {
  const { m } = d, bend = act === 'yoke' ? 34 : 18, rise = act === 'yoke' ? 0 : 14;
  d.now = act; d.thing = thing;
  if (down) {
    for (let i = 1; i <= bend; i++) { d.far = ((act === 'yoke' ? FREE : SET) * i) / bend; if (to) m.face(to[0] + 0.5, to[2] + 0.5, 0.25); m.halt(); yield 0; }
    for (let i = 1; i <= rise; i++) { d.far = SET + ((FREE - SET) * i) / rise; m.halt(); yield 0; }
    if (rest) for (let i = 1; i <= 48; i++) { d.far = FREE + ((REST - FREE) * i) / 48; m.halt(); yield 0; }
  } else {
    for (let i = rise - 1; i >= 0; i--) { d.far = SET + ((FREE - SET) * i) / Math.max(1, rise); if (to) m.face(to[0] + 0.5, to[2] + 0.5, 0.25); m.halt(); yield 0; }
    for (let i = bend - 1; i >= 0; i--) { d.far = ((act === 'yoke' ? FREE : SET) * i) / bend; if (to) m.face(to[0] + 0.5, to[2] + 0.5, 0.25); m.halt(); yield 0; }
  }
}
/** Stands on the bank beside the water `on`, sits down there, and throws out a line so many times. Returns what was caught last, or null. */
export function* angling(d: Doer, on: Spot, casts: number): Steps<string | null> {
  const { r } = d, [x, , z] = d.here, dx = Math.sign(on[0] - x), dz = dx ? 0 : Math.sign(on[2] - z), n = Math.max(1, room(d, on, dx, dz));
  if (!d.who.perch && r.chance(0.7)) yield* d.dangle([dx, dz]);
  const near = d.who.perch ? 0.26 : 0.5;
  let caught: string | null = null;
  for (let i = 0; i < casts; i++) {
    const far = clamp(r.range(near + n * 0.5, near + n - 0.25), near + 0.4, 6.2), fish = r.chance(0.75) ? (r.chance(0.35) ? 'raw_char' : 'raw_trout') : null;
    yield* d.act('cast', CAST, { with: 'rod', far, to: on });
    yield* d.act('fish', r.int(140, 460), { with: 'rod', far, to: on });
    yield* d.act('reel', REEL, { with: fish ?? 'rod', far, to: on });
    if (fish) { caught = fish; if (r.chance(0.5)) d.say(); yield* d.act('boast', r.int(45, 80), { with: fish }); } else yield* d.wait(r.int(10, 40));
  }
  yield* d.up();
  return caught;
}
/** One can throw out a line or skip stones there. */
const wide = (d: Doer, least = 2) => (p: Place) => !!p.at && room(d, p.on, p.on[0] - p.at[0], p.on[2] - p.at[2]) >= least;
/** Is this well a deep shaft, rather than a shallow fountain basin? */
const deep = (d: Doer, [x, y, z]: Spot) => (d.g.get(x, y - 1, z) & 255) === B.WATER;

/** Fishers fish, or look after their nets where they keep the catch. */
export function* fishery(d: Doer, on: Spot, v: number): Steps {
  const { r } = d, [x, , z] = d.here;
  if ((v & 255) === B.WATER && room(d, on, Math.sign(on[0] - x), Math.sign(on[2] - z)) >= 2) yield* angling(d, on, r.int(1, 3));
  else yield* d.act('mend', rounds(d, MEND, r.int(3, 5)), { with: null, to: on, far: 1 });
}

/** Skips flat stones over open water, alone or with a friend beside them. */
function* skipping(d: Doer, pace = 1.3): Steps {
  const { r } = d, p = d.find('shore', WAY, { fit: wide(d, 3) }) ?? d.find('shore', WAY, { fit: wide(d, 2) });
  if (!p?.at) return;
  if (r.chance(0.35)) {
    const q = d.pal(18), party = q && d.party();
    if (q) d.ask(q, party!, function* (o) {
      const next = o.find('shore', 6, { from: p.on, fit: wide(o, 2) });
      if (!next?.at || !(yield* step(o, next.at, next.on, pace))) return;
      const n = room(o, next.on, next.on[0] - next.at[0], next.on[2] - next.at[2]);
      yield* o.act('skim', rounds(o, SKIM, 8), { with: null, to: next.on, far: clamp(n + 0.5, 2.2, 6.2) });
    });
  }
  if (!(yield* step(d, p.at, p.on, pace))) return;
  const n = room(d, p.on, p.on[0] - p.at[0], p.on[2] - p.at[2]);
  yield* d.act('skim', rounds(d, SKIM, r.int(3, 6)), { with: null, to: p.on, far: clamp(n + 0.5, 2.2, 6.2) });
}

export const WATER: readonly Errand[] = [
  {
    name: 'fish', on: 'day', wet: true, rest: 3600,
    urge: (d) => (d.has('shore', WAY) ? (d.job === 'fisher' ? 0.4 : 1.3) : 0),
    *run(d) {
      const { r } = d, p = d.find('shore', WAY, { fit: wide(d) });
      if (!p?.at) return;
      d.take('rod');
      if (r.chance(0.4)) { // takes somebody along
        const q = d.pal(20), party = q && d.party();
        if (q) d.ask(q, party!, function* (o) {
          const next = o.find('shore', 7, { from: p.on, fit: wide(o) });
          if (!next?.at) return;
          o.take('rod');
          if (yield* o.go(next.at, 0.3)) yield* angling(o, next.on, 9);
        });
      }
      if (!(yield* d.go(p.at, 0.3))) return;
      const caught = yield* angling(d, p.on, r.int(2, 4));
      if (!caught) return;
      const home = d.find('store', 30);
      d.take(caught, 'pail');
      if (home && (yield* d.to(home, 1.15))) yield* sets(d, 'pail', caught, true, home.on);
      d.drop();
    },
  },
  {
    name: 'water_fetch', on: 'day', wet: true, rest: 3200,
    urge: (d) => (d.has('well', WAY) || d.has('shore', WAY) ? (d.job === 'farmer' || d.job === 'healer' || d.job === null ? 1.3 : 0.85) : 0),
    *run(d) {
      const { r } = d, well = d.find('well', WAY), p = well ?? d.find('shore', WAY, { fit: (q) => !!q.at });
      if (!p?.at) return;
      const two = r.chance(0.45), carry: 'yoke' | 'pail' = two ? 'yoke' : 'pail', shallow = !!well && !deep(d, well.on);
      d.take('bucket', carry);
      if (!(yield* step(d, p.at, p.on, two ? 1.1 : 1.2))) return;
      if (two) yield* sets(d, 'yoke', 'bucket', true, p.on);
      const ticks = well ? (shallow ? (two ? DRAW_BASIN2 : DRAW_BASIN) : two ? DRAW_WELL2 : DRAW_WELL) : two ? DRAW_POND2 : DRAW_POND;
      yield* d.act('draw', ticks, { with: 'bucket', to: p.on, far: (shallow ? 1 : 0) + (two ? 4 : 0) });
      if (two) yield* d.act('yoke', LIFTS, { with: 'water_bucket', to: p.on });
      d.take('water_bucket', carry);
      const bed = !two && !d.bad && r.chance(0.45) ? d.find('crop', 28) ?? d.find('flower', 24) : null;
      if (bed && (yield* d.to(bed, 1.05))) {
        yield* d.act('pour', WATERS, { with: 'water_bucket', to: bed.on, far: 0.35 });
        d.take('bucket', 'pail');
      }
      const home = d.find('store', 30);
      if (home ? yield* d.to(home, 1.05) : yield* d.go(d.home, 1.4, 1.05)) yield* sets(d, carry, d.thing ?? 'water_bucket', true, home?.on, r.chance(0.5));
      d.drop();
    },
  },
  {
    name: 'water_plants', on: 'day', rest: 2800,
    urge: (d) => (d.has('pot', 36) || d.has('flower', 32) || d.has('crop', 36) ? (d.job === 'farmer' || d.job === 'healer' ? 1.3 : 0.85) : 0),
    *run(d) {
      const { r } = d;
      d.take('bowl', 'pail');
      let from = d.home, done = 0;
      for (let i = r.int(2, 4), vain = 0; i > 0 && vain < 3; i--) {
        const pick = r.chance(0.5) ? d.find('pot', 28, { from, among: 6 }) : null;
        const p = pick ?? d.find('flower', 26, { from, among: 6 }) ?? d.find('crop', 28, { from, among: 6 });
        if (!p) break;
        const at = d.beside(p.on);
        if (!at || !(yield* d.go(at, 0.35, 1.15))) { d.shun(p.on); vain++; i++; continue; }
        const high = clamp(p.on[1] - at[1] + (pick ? 0.25 : 0.3), 0.3, 1.45);
        yield* d.act('pour', rounds(d, WATERS, r.int(1, 2)), { with: null, to: p.on, far: high });
        from = p.on; done++;
      }
      if (done) {
        const home = d.find('store', 28);
        if (home && (yield* d.to(home, 1.15))) yield* sets(d, 'pail', 'bowl', true, home.on);
      }
      d.drop();
    },
  },
  {
    name: 'water_wash', on: 'day', rest: 3600,
    urge: (d) => (d.has('shore', WAY) ? (d.job === null || d.job === 'weaver' ? 1.2 : 0.7) : 0),
    *run(d) {
      const { r } = d, p = d.find('shore', WAY, { fit: (q) => !!q.at });
      if (!p?.at) return;
      d.take('wool_white', 'pail');
      if (!(yield* step(d, p.at, p.on, 1.05))) return;
      yield* sets(d, 'pail', 'wool_white', true, p.on);
      yield* d.act('rinse', rounds(d, WASH, r.int(2, 4)), { with: null, to: p.on });
      yield* sets(d, 'pail', 'wool_white', false, p.on);
      d.take('wool_white', 'pail');
      const home = d.find('store', 32);
      if (home ? yield* d.to(home, 1.05) : yield* d.go(d.home, 1.4, 1.05)) yield* sets(d, 'pail', 'wool_white', true, home?.on);
      d.drop();
    },
  },
  {
    name: 'water_mend', on: 'day', wet: true, rest: 3400,
    urge: (d) => (d.has('shore', WAY) ? (d.job === 'fisher' ? 1.3 : 0.55) : 0),
    *run(d) {
      const { r } = d, seat = r.chance(0.55) ? d.find('seat', 28, { among: 6, fit: (q) => d.vacant(q) }) : null;
      const crate = !seat && r.chance(0.5) ? d.find('store', 26, { among: 4 }) : null;
      const shore = !seat && !crate ? d.find('shore', WAY, { fit: (q) => !!q.at }) : null;
      if (!seat && !crate && !shore) return;
      d.take('twine', 'pail');
      if (seat) {
        if (!(yield* d.sit(seat))) return;
        yield* d.act('mend', rounds(d, MEND, r.int(4, 8)), { with: null });
        yield* d.up();
      } else if (crate) {
        if (!(yield* d.to(crate, 1.15))) return;
        yield* d.act('mend', rounds(d, MEND, r.int(4, 7)), { with: null, to: crate.on, far: 1 });
      } else if (shore?.at) {
        if (!(yield* step(d, shore.at, shore.on, 1.15))) return;
        yield* d.down(Math.atan2(shore.on[0] - shore.at[0], shore.on[2] - shore.at[2]));
        yield* d.act('mend', rounds(d, MEND, r.int(4, 7)), { with: null, to: shore.on });
        yield* d.up();
      }
      d.take('twine', 'pail');
      const home = d.find('store', 30);
      if (home && (yield* d.to(home, 1.15))) yield* sets(d, 'pail', 'twine', true, home.on);
      d.drop();
    },
  },
  {
    name: 'water_skim', on: 'day', rest: 3000,
    urge: (d) => (d.has('shore', WAY) ? 0.65 : 0),
    *run(d) { yield* skipping(d, 1.25); },
  },
  {
    name: 'water_skim_child', on: 'child', rest: 2400,
    urge: (d) => (d.has('shore', WAY) ? 1.1 : 0),
    *run(d) { yield* skipping(d, 1.85); },
  },
];
