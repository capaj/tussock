import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Vegetation } from '../src/render/detail.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import { G } from '../src/render/globals.ts';
import { boxInAny, boxInside, casting, frustumPlanes } from '../src/render/planes.ts';
import { type CascadeView, Shadows } from '../src/render/shadows.ts';
import { SHADOW_VP } from '../src/render/terrain.ts';
import type { Tile } from '../src/render/worldview.ts';
import * as B from '../src/world/blocks.ts';
import { CS } from '../src/world/gen/generate.ts';
import { PAD, PW } from '../src/world/light.ts';
import { meshChunk } from '../src/world/mesher.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** What somebody sees from there. A yaw of 0 looks to the north, and half a turn to the south. */
function sight(eye: THREE.Vector3, yaw: number, pitch: number, fov = 72, aspect = 16 / 9) {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.05, 2000);
  c.position.copy(eye); c.rotation.set(pitch, yaw, 0, 'YXZ'); c.updateMatrixWorld();
  return frustumPlanes(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
}
const holds = (p: Float64Array, q: THREE.Vector3) => boxInside(p, q.x, q.y, q.z, q.x, q.y, q.z);
/** Goes from a point away from the light and says for how long that leads through the picture, in metres. Less than nothing: it misses it by some way. */
function shades(seen: Float64Array, q: THREE.Vector3, light: THREE.Vector3): number {
  let from = 0, to = Infinity;
  for (let i = 0; i < 20; i += 4) {
    const at = seen[i]! * q.x + seen[i + 1]! * q.y + seen[i + 2]! * q.z + seen[i + 3]!, gain = -(seen[i]! * light.x + seen[i + 1]! * light.y + seen[i + 2]! * light.z);
    if (gain > 0) from = Math.max(from, -at / gain); else if (gain < 0) to = Math.min(to, at / -gain); else if (at < 0) return -Infinity;
  }
  return to - from;
}

describe('what casts a shadow into the picture', () => {
  const rng = new Rng(11), some = (a: number, b: number) => rng.range(a, b), light = () => V(some(-1, 1), some(0.03, 1), some(-1, 1)).normalize();
  it('is told from what does not, wherever one looks and wherever the sun is', () => {
    let yes = 0, no = 0;
    for (let i = 0; i < 400; i++) {
      const eye = V(some(-20, 20), some(20, 90), some(-20, 20)), seen = sight(eye, some(-4, 4), some(-1.5, 1.5), some(20, 110), some(0.5, 2.4)), sun = light(), all = Float64Array.from(casting(seen, sun));
      for (let k = 0; k < 60; k++) {
        const q = V(some(-50, 50), some(-50, 50), some(-50, 50)).add(eye), long = shades(seen, q, sun);
        if (Math.abs(long) < 1e-6) continue;
        expect(holds(all, q), `view ${i}, point ${k}`).toBe(long > 0);
        if (long > 0) yes++; else no++;
      }
    }
    expect(Math.min(yes, no)).toBeGreaterThan(4000);
  });
  it('may as well stand a little beside the picture, for soft edges', () => {
    for (let i = 0; i < 400; i++) {
      const eye = V(0, 70, 0), yaw = some(-4, 4), pitch = some(-1.4, 1.4), seen = sight(eye, yaw, pitch), sun = light(), all = Float64Array.from(casting(seen, sun, 1.5));
      // somewhere in the picture, most of it near the edge
      const e = V(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), at = eye.clone().addScaledVector(e, some(0.1, 40));
      let step = V(some(-1, 1), some(-1, 1), some(-1, 1)).normalize(); while (holds(seen, at)) at.add(step); at.sub(step); if (!holds(seen, at)) continue;
      step = V(some(-1, 1), some(-1, 1), some(-1, 1)).normalize();
      expect(holds(all, at.addScaledVector(step, 1.49).addScaledVector(sun, some(0, 200)))).toBe(true);
    }
  });
});

/** A graphics card that does whatever it is told. */
const card: THREE.WebGLRenderer = new Proxy(() => {}, { get: () => card, apply: () => card, set: () => true }) as unknown as THREE.WebGLRenderer;

describe('a shadow map', () => {
  type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
  /** Draws for some time and says what each map was asked to show last. */
  function draw(seen: Parameters<Shadows['update']>[4], turns = false, size = 2048) {
    const s = new Shadows(size), last: CascadeView[] = [];
    s.turns = turns;
    G.uLightDir.value.set(0.3, 0.6, -0.5).normalize(); // it comes from ahead
    for (let i = 0; i < 30; i++) s.update(card, V(0, 70, 0), V(0, 0, -1), V(0, 0, 0), seen, (c) => { last[c.index] = c; });
    expect(last.length).toBe(4);
    return last.map((c) => c.casters);
  }
  const ahead = sight(V(0, 70, 0), 0, 0), glass = sight(V(0, 70, -4), Math.PI, 0);
  const behind: Box = [-0.5, 70, 5, 0.5, 71, 6], before: Box = [-0.5, 74, -9, 0.5, 75, -8];
  it('that is drawn anew every time leaves out what nobody would miss', () => {
    const maps = draw({ planes: ahead, mirrors: [] });
    expect(maps.map((m) => boxInAny(m, ...before))).toEqual([true, true, true, true]);
    expect(maps.map((m) => boxInAny(m, ...behind))).toEqual([false, false, true, true]); // the others last until one may have turned around
  });
  it('has what a mirror shows as well', () => {
    const maps = draw({ planes: ahead, mirrors: [{ planes: glass }] });
    for (const thing of [behind, before]) expect(maps.every((m) => boxInAny(m, ...thing))).toBe(true);
  });
  it('has everything around if it is used for longer, or for more than the picture', () => {
    for (const maps of [draw({ planes: ahead, mirrors: [] }, true), draw(null)]) for (const thing of [behind, before]) expect(maps.every((m) => boxInAny(m, ...thing))).toBe(true);
  });
  it('knows of everything on the way to the sun, however high it is, and of nothing beside it', () => {
    const sun = G.uLightDir.value.clone().normalize();
    for (const [i, m] of draw(null).entries()) {
      const at = (far: number, aside: number) => { const p = V(0, 70, 0).addScaledVector(sun, far).addScaledVector(V(1, 0, 0).cross(sun).normalize(), aside); return boxInAny(m, p.x, p.y, p.z, p.x, p.y, p.z); };
      expect([at(0, 0), at(400, 0), at(5000, 0), at(0, [40, 120, 400, 2000][i]!)]).toEqual([true, true, true, false]);
    }
  });
});

describe('grass and leaves', () => {
  const GROUND = 20, H = 48, eye = V(17.3, GROUND + 2.6, 15.2);
  // a meadow with bushes in it
  const blocks = new Uint16Array(PW * PW * H);
  for (let z = -PAD; z < CS + PAD; z++) for (let x = -PAD; x < CS + PAD; x++) for (let y = 0; y < H; y++) {
    const bush = (x & 7) > 4 && (z & 7) > 4 && y > GROUND && y < GROUND + 4;
    blocks[((z + PAD) * PW + x + PAD) * H + y] = y < GROUND ? B.DIRT : y === GROUND ? B.TURF : bush ? B.OAK_LEAVES : B.AIR;
  }
  const mesh = meshChunk({ blocks, H, cx: 0, cz: 0, climate: new Uint8Array(CS * CS).fill(128), seed: 1 });
  /** It goes on in every direction, and each of its parts knows where it is. */
  const land: Tile[] = [];
  for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
    const here = (d: typeof mesh.grass) => { const data = d.data.slice(); for (let i = 0; i < data.length; i += 4) { const a = data[i]!; data[i] = (a & 0xfff00000) | (((a & 31) + x * CS) & 1023) | (((((a >>> 10) & 31) + z * CS) & 1023) << 10); } return { ...d, data }; };
    land.push({ ...mesh, level: 0, x: x * CS, z: z * CS, span: CS, chunk: {}, grass: here(mesh.grass), leaves: here(mesh.leaves) } as unknown as Tile);
  }
  /** One batch as a graphics card gets it: which blocks, and how many blades or leaves for each of them. */
  type Sent = { make: { each: number }; batch: { n: number; data: Uint32Array; mesh: THREE.Mesh } };
  type Insides = { seen: { grass: Sent[]; leaves: Sent[] }; shadowGrass: Sent[]; shadowLeaves: Sent[][]; uGrass: { value: THREE.Vector4 }; uLeaf: { value: THREE.Vector4 } };
  const FACES = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)];
  /** All that grows there, the way it is told apart in the shaders. */
  const growing = (kind: 'grass' | 'leaves') => land.flatMap((t) => Array.from({ length: t[kind]!.data.length / 4 }, (_, i) => {
    const key = t[kind]!.data[i * 4]!, far = (v: number) => ((v + 512) & 1023) - 512, face = kind === 'leaves' ? FACES[key >>> 28]! : V(0, 1, 0), at = V(far(key & 1023) + 0.5, ((key >>> 20) & 255) + 0.5, far((key >>> 10) & 1023) + 0.5);
    return { key, face, at: at.addScaledVector(face, 0.55) };
  }));
  const grass = growing('grass'), leaves = growing('leaves');
  /**
   * Is everything there that anybody would see, and next to nothing else? The shaders know how many blades are left at a distance, but they can only draw those that they are given.
   * `most`: the share of them that there is at best. `within`: what is in the picture, or casts a shadow into it. Returns how many blocks have to be there.
   */
  function complete(lods: Sent[], all: typeof grass, { x: n, y: full, z: reach }: THREE.Vector4, most: number, within: Float64Array, needed: (g: (typeof all)[number]) => boolean): number {
    const got = new Map<number, number>();
    for (const { make, batch: { n: count, data, mesh: m } } of lods) for (let i = 0; i < count; i++) { const k = data[i * 4]!; if (got.has(k)) expect.fail(`${k} is sent twice`); got.set(k, m.geometry.drawRange.count / make.each); }
    let looked = 0;
    for (const { key, at, face } of all) {
      const d = eye.distanceTo(at), there = got.get(key), near = d < 14 && all === grass ? 2 : 12; // from some way off only whole parts of a chunk are told apart, and those of a hedge always
      if (there && !boxInside(within, at.x - near, at.y - near, at.z - near, at.x + near, at.y + near, at.z + near)) expect.fail(`nobody sees ${at.toArray()}`);
      if (d > reach - 1 || !needed({ key, at, face })) continue;
      looked++;
      if ((there ?? 0) < Math.floor(n * Math.min(1, most, Math.pow(full / d, 1.35)) - 0.5)) expect.fail(`${there} at ${at.toArray()}, ${d.toFixed(1)} m away`);
    }
    return looked;
  }
  /** Straight on, down at one's feet and up. */
  const VIEWS = [[0, -0.12], [0.8, -0.1], [1.7, -1.25], [2.1, -0.2], [3.0, -1.5], [3.6, -0.12], [4.4, -0.8], [5.3, 0.35]] as const;
  const looking = (yaw: number, pitch: number) => ({ eye, origin: V(0, 0, 0), planes: sight(eye, yaw, pitch), mirrors: [], view: { visible: land, active: land } }) as unknown as FrameInfo;

  it.each([['a good graphics chip', 1, false, false], ['a weak one', 0.22, true, false], ['a headset', 0.3, false, true]] as const)('are drawn wherever one looks on %s', (_, density, thrift, worn) => {
    const veg = new Vegetation(density, thrift, worn), made = veg as unknown as Insides;
    let blocks = 0, faces = 0;
    for (const [yaw, pitch] of VIEWS) {
      const f = looking(yaw, pitch);
      if (worn) veg.plenty(yaw / 6);
      veg.update(f);
      blocks += complete(made.seen.grass, grass, made.uGrass.value, 1, f.planes, (g) => holds(f.planes, g.at));
      faces += complete(made.seen.leaves, leaves, made.uLeaf.value, 1, f.planes, (g) => holds(f.planes, g.at) && g.face.dot(V(0, 0, 0).subVectors(eye, g.at)) > 0);
    }
    expect(blocks).toBeGreaterThan(600); expect(faces).toBeGreaterThan(300);
  });
  it('cast every shadow that falls into the picture', () => {
    const veg = new Vegetation(1), made = veg as unknown as Insides, sun = G.uLightDir.value.set(0.5, 0.45, 0.3).normalize().clone();
    let blocks = 0, faces = 0;
    for (const [yaw, pitch] of VIEWS) {
      const f = looking(yaw, pitch), way = V(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), done: number[] = [];
      new Shadows(2048).update(card, eye, way, V(0, 0, 0), f, (c) => {
        if (!veg.shadow(c, f)) return;
        done.push(c.index);
        // it only counts as far as the map reaches
        const falls = (g: (typeof grass)[number]) => { const p = g.at.clone().applyMatrix4(SHADOW_VP.value); return Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.98 && shades(f.planes, g.at, sun) > 0; };
        const within = Float64Array.from(casting(f.planes, sun, 1.5));
        if (!c.index) blocks += complete(made.shadowGrass, grass, made.uGrass.value, 0.34, within, falls);
        faces += complete(made.shadowLeaves[c.index]!, leaves, made.uLeaf.value, c.index ? 0.4 : 0.75, within, (g) => g.face.dot(sun) > 0 && falls(g));
      });
      expect(done).toEqual([0, 1]);
    }
    expect(blocks).toBeGreaterThan(1000); expect(faces).toBeGreaterThan(600);
  });
});
