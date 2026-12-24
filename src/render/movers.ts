import * as THREE from 'three';

/** Numbers there are to give away. 0 is the world with everything that stands still in it, 255 whatever is held in front of the camera; the two below it are the glass of mirrors, in which something else is seen. */
const MOST = 252;
export const PANES = [254, 253] as const;
/** How many times its own height something may be away to get a number for every bone, and to get one at all. */
const CLOSE = 16, FAR = 90;

interface Track {
  /** The bones that carry something, and the number of each bone of the body. */
  used: readonly number[];
  no: Uint8Array;
  /** Where these bones are in this picture and where they were in the last one: matrices, one after the other. */
  now: Float64Array;
  was: Float64Array;
  frame: number;
  /** Distance in heights: the smaller, the larger it looks. */
  away: number;
  /** Numbers it has: none, one for everything, or one for every used bone. */
  has: number;
  due: number;
}

/** What stands in the table for a part that is no longer there: it went far away. */
const GONE = 1e4;
const ONE = [0] as const, one = [new THREE.Matrix4()], back = new THREE.Matrix4(), m = new THREE.Matrix4();

/**
 * Tells the temporal filter how everything that moves got to where it is. Every bone of a creature and every loose
 * thing has a number, which is drawn into the picture along with it, and a table says for each number where its points
 * were one picture ago. That way fur stays sharp in a gallop, and the filter knows of every pixel whether it saw the
 * same thing there before, or whether a leg has just covered or uncovered it.
 */
export class Movers {
  /** Relative to the camera, for each number: three rows of a matrix that lead from the place of a point to its place one picture ago, and where the part is. */
  readonly table = new Float32Array(256 * 16);
  readonly u: { uMoves: { value: THREE.DataTexture } };
  private readonly tracks = new WeakMap<object, Track>();
  private list: Track[] = [];
  /** Numbers nobody has; the ones given back last are given out last. */
  private readonly free = Array.from({ length: MOST }, (_, i) => i + 1);
  private frame = 0;
  private readonly eye = new THREE.Vector3();

  constructor() {
    const t = new THREE.DataTexture(this.table, 4, 256, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    this.u = { uMoves: { value: t } };
  }

  /** A new picture, seen from `eye`. Whoever was in the last one shares the numbers with the others: what looks largest comes first. */
  begin(eye: THREE.Vector3) {
    const last = this.frame++, seen = this.list.filter((t) => t.frame === last).sort((a, b) => a.away - b.away);
    this.eye.copy(eye);
    let left = MOST;
    seen.forEach((t, i) => {
      const all = t.used.length, close = t.away < (t.has > 1 ? CLOSE * 1.15 : CLOSE) && left - all >= seen.length - i - 1;
      t.due = close ? all : left > 0 && t.away < FAR ? 1 : 0;
      left -= t.due;
    });
    for (const t of this.list) if (t.frame !== last || t.has !== t.due) this.release(t);
    for (const t of seen) if (!t.has && t.due) { const n = this.free.splice(0, t.due); t.used.forEach((b, i) => { t.no[b] = n[Math.min(i, n.length - 1)]!; }); t.has = t.due; }
    this.list = seen;
  }
  private release(t: Track) {
    if (t.has) for (const no of new Set(t.used.map((b) => t.no[b]!))) { this.free.push(no); this.table.fill(GONE, no * 16, no * 16 + 16); }
    t.no.fill(0);
    t.has = 0;
  }

  /** The numbers for all bones of `who`, whose bones are now at these places of the world. Only the `used` ones carry something; the first of them stands for all where there are too few numbers. `tall` is its height. */
  of(who: object, bones: readonly THREE.Matrix4[], used: readonly number[], tall: number): Uint8Array {
    let t = this.tracks.get(who);
    if (!t || t.used !== used) this.tracks.set(who, (t = { used, no: new Uint8Array(bones.length), now: new Float64Array(used.length * 16), was: new Float64Array(used.length * 16), frame: -1, away: 0, has: 0, due: 0 }));
    if (t.frame === this.frame) return t.no;
    const known = t.frame === this.frame - 1;
    [t.now, t.was] = [t.was, t.now];
    used.forEach((b, i) => t.now.set(bones[b]!.elements, i * 16));
    if (!known) { t.was.set(t.now); this.list.push(t); }
    t.frame = this.frame;
    t.away = Math.hypot(t.now[12]! - this.eye.x, t.now[13]! - this.eye.y, t.now[14]! - this.eye.z) / Math.max(tall, 0.01);
    return t.no;
  }
  /** The number of something in one piece. */
  one(who: object, at: THREE.Matrix4, tall: number): number { one[0] = at; return this.of(who, one, ONE, tall)[0]!; }

  /** Everything has been drawn: writes the table. */
  end() {
    for (const t of this.list) if (t.has && t.frame === this.frame) for (let i = 0; i < t.has; i++) this.write(t.no[t.used[i]!]!, t, i * 16);
    this.u.uMoves.value.needsUpdate = true;
  }
  private write(no: number, t: Track, i: number) {
    const e = m.fromArray(t.was, i).multiply(back.fromArray(t.now, i).invert()).elements, { x, y, z } = this.eye, d = this.table;
    for (let r = 0, k = no * 16; r < 3; r++, k += 4) {
      const c = r === 0 ? x : r === 1 ? y : z;
      d[k] = e[r]!; d[k + 1] = e[r + 4]!; d[k + 2] = e[r + 8]!;
      d[k + 3] = e[r]! * x + e[r + 4]! * y + e[r + 8]! * z + e[r + 12]! - c;
      d[no * 16 + 12 + r] = t.now[i + 12 + r]! - c;
    }
  }
}

/** The other side, for the shader: which part a pixel shows, and where a point relative to the camera was one picture ago if it belongs to that part. */
export const MOVERS_GLSL = /* glsl */ `
uniform sampler2D uPart, uMoves;
int partAt(ivec2 px) { return int(texelFetch(uPart, px, 0).r * 255.0 + 0.5); }
vec3 before(vec3 p, int no) { if (no == 0) return p; vec4 q = vec4(p, 1.0); return vec3(dot(texelFetch(uMoves, ivec2(0, no), 0), q), dot(texelFetch(uMoves, ivec2(1, no), 0), q), dot(texelFetch(uMoves, ivec2(2, no), 0), q)); }
vec3 partCentre(int no) { return texelFetch(uMoves, ivec2(3, no), 0).xyz; }
`;
