import * as THREE from 'three';
import type { LodResult } from '../world/lod.ts';
import { GRID, MARGIN, type DetailSet, type MeshResult, type QuadMesh } from '../world/mesher.ts';
import { OVERWORLD, realmOf } from '../world/realms.ts';
import { ruinsIn } from '../world/gen/ruins.ts';
import { chunkKey, type Chunk, type World } from '../world/world.ts';
import { boxInside, frustumPlanes, inMirror, inSight, type Watched } from './planes.ts';
import { disposeQuads, quadGeometry, SHADOW_VP, terrainMaterial, terrainShadowMaterial } from './terrain.ts';

export { boxInside, frustumPlanes, inMirror, inSight };

export interface Tile {
  level: number;
  x: number;
  z: number;
  /** Edge length in blocks. */
  span: number;
  yMin: number;
  yMax: number;
  solid: THREE.Mesh | null;
  shadow: THREE.Mesh | null;
  fluid: THREE.Mesh | null;
  surfaceQuads: number;
  quads: number;
  used: number;
  chunk: Chunk | null;
  grass: DetailSet | null;
  leaves: DetailSet | null;
  plants: DetailSet | null;
  sea: DetailSet | null;
  seaTop: Uint8Array | null;
  emitters: Float32Array;
}

const LEVELS = 5; // 0 = real chunks, 1..4 = distant terrain with 2, 4, 8 and 16 block cells
const spanOf = (level: number) => 32 << level;

export interface Bounds { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }

/** Decides which terrain is on screen, from real chunks at the feet to coarse tiles on the horizon. */
export class WorldView {
  readonly solidScene = new THREE.Scene();
  readonly shadowScene = new THREE.Scene();
  readonly fluidScene = new THREE.Scene();
  private readonly tiles: Map<number, Tile>[] = Array.from({ length: LEVELS }, () => new Map());
  private readonly pending = new Set<string>();
  private readonly world: World;
  private readonly gl: WebGL2RenderingContext;
  private readonly mats: THREE.RawShaderMaterial[];
  private readonly shadowMats: THREE.RawShaderMaterial[];
  fluidMat: THREE.Material | null = null;
  /** Tiles that make up the current view, before frustum culling. */
  active: Tile[] = [];
  /** Subset inside the camera frustum. */
  visible: Tile[] = [];
  /** Radius of full detail chunks and of all terrain. */
  near = 160;
  far = 1700;
  /** For a headset: caves are only drawn where they are quite near, and never into the shadow maps, because the sun hardly ever finds them. */
  spare = false;
  private readonly beam = new Float64Array(24);
  onTile: (t: Tile) => void = () => {};
  /** A chunk was put away. */
  onDrop: (c: Chunk) => void = () => {};
  private readonly ready: (() => void)[] = [];
  missing = 0;

  constructor(world: World, gl: WebGL2RenderingContext) {
    this.world = world;
    this.gl = gl;
    this.mats = Array.from({ length: LEVELS }, (_, l) => terrainMaterial(l > 0, l ? (1 << l) / 128 : 1 / GRID));
    this.shadowMats = Array.from({ length: LEVELS }, (_, l) => terrainShadowMaterial(l ? (1 << l) / 128 : 1 / GRID));
    for (const s of [this.solidScene, this.shadowScene, this.fluidScene]) { s.matrixAutoUpdate = false; s.matrixWorldAutoUpdate = false; }
    world.onMesh = (c, m) => this.ready.push(() => this.accept(c, m));
  }

  get materials() { return this.mats; }
  get arrivals() { return this.ready.length; }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, scene: THREE.Scene, order: number): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.matrixAutoUpdate = false;
    o.matrixWorldAutoUpdate = false;
    o.renderOrder = order;
    o.visible = false;
    scene.add(o);
    return o;
  }

  private fill(t: Tile, solid: QuadMesh, fluid: QuadMesh) {
    this.clear(t);
    if (solid.quads) {
      const g = quadGeometry(this.gl, solid);
      t.solid = this.mesh(g, this.mats[t.level]!, this.solidScene, t.level);
      t.shadow = this.mesh(g, this.shadowMats[t.level]!, this.shadowScene, 0);
      let whole = 0;
      t.shadow.onBeforeRender = () => { whole = g.drawRange.count; if (this.spare) g.drawRange.count = Math.min(whole, t.surfaceQuads * 6); };
      t.shadow.onAfterRender = () => { g.drawRange.count = whole; };
    }
    if (fluid.quads && this.fluidMat) {
      t.fluid = this.mesh(quadGeometry(this.gl, fluid), this.fluidMat, this.fluidScene, 0);
      const scale = t.level ? (1 << t.level) / 128 : 1 / GRID;
      t.fluid.onBeforeRender = (_r, _s, _c, _g, m) => { (m as THREE.RawShaderMaterial).uniforms.uScale!.value = scale; (m as THREE.RawShaderMaterial).uniformsNeedUpdate = true; }; // for a headset another one is in use, see eyes.ts
    }
    t.quads = solid.quads;
  }

  private clear(t: Tile) {
    if (t.solid) { this.solidScene.remove(t.solid); this.shadowScene.remove(t.shadow!); disposeQuads(t.solid.geometry); }
    if (t.fluid) { this.fluidScene.remove(t.fluid); disposeQuads(t.fluid.geometry); }
    t.solid = t.shadow = t.fluid = null;
  }

  private newTile(level: number, x: number, z: number): Tile {
    return { level, x, z, span: spanOf(level), yMin: 0, yMax: 0, solid: null, shadow: null, fluid: null, surfaceQuads: 0, quads: 0, used: 0, chunk: null, grass: null, leaves: null, plants: null, sea: null, seaTop: null, emitters: new Float32Array(0) };
  }

  private accept(c: Chunk, m: MeshResult) {
    const k = chunkKey(c.cx, c.cz);
    let t = this.tiles[0]!.get(k);
    if (!t) this.tiles[0]!.set(k, (t = this.newTile(0, c.cx * 32, c.cz * 32)));
    t.chunk = c;
    t.used = this.now;
    t.yMin = m.yMin;
    t.yMax = m.yMax;
    t.surfaceQuads = m.surfaceQuads;
    t.grass = m.grass;
    t.leaves = m.leaves;
    t.plants = m.plants;
    t.sea = m.sea;
    t.seaTop = m.seaTop;
    t.emitters = m.emitters;
    this.fill(t, m.solid, m.fluid);
    this.onTile(t);
  }

  private now = 0;

  private request(level: number, tx: number, tz: number) {
    const id = `${level}:${tx}:${tz}`;
    if (this.pending.has(id)) return;
    this.pending.add(id);
    const span = spanOf(level), size = 1 << level, x = tx * span, z = tz * span;
    this.world.pool.submit<LodResult>(
      () => ({ job: { type: 'lod', seed: this.world.seed, x, z, size }, transfer: [] }),
      (r) => this.ready.push(() => {
        this.pending.delete(id);
        const t = this.newTile(level, x, z);
        t.yMin = r.yMin;
        t.yMax = r.yMax;
        t.surfaceQuads = r.solid.quads;
        t.used = this.now;
        this.fill(t, r.solid, r.fluid);
        this.tiles[level]!.set(chunkKey(tx, tz), t);
      }),
      // the coarse horizon first, then outwards from the player
      () => { const dx = x + span / 2 - this.world.focusX, dz = z + span / 2 - this.world.focusZ; return (dx * dx + dz * dz) * (level === 4 ? 0.02 : level === 3 ? 0.1 : 0.6); },
    );
  }

  /** Collects tiles for one node; returns false if part of it cannot be drawn yet. */
  private visit(level: number, tx: number, tz: number, out: Tile[]): boolean {
    const span = spanOf(level), x = tx * span, z = tz * span;
    const dx = Math.max(x - this.ex, 0, this.ex - x - span), dz = Math.max(z - this.ez, 0, this.ez - z - span), d = Math.hypot(dx, dz);
    if (level === 0) {
      const ok = this.world.ensureMesh(tx, tz, this.now);
      const t = this.tiles[0]!.get(chunkKey(tx, tz));
      if (!ok || !t) return false;
      t.used = this.now;
      out.push(t);
      return true;
    }
    const own = this.tiles[level]!.get(chunkKey(tx, tz));
    if (own) own.used = this.now;
    const split = d < this.near * (1 << (level - 1)) * (level === 1 ? 1 : 0.95);
    if (!split) {
      if (d > this.far) return true;
      if (own) { out.push(own); return true; }
      this.request(level, tx, tz);
      this.missing++;
      return false;
    }
    const mark = out.length;
    let ok = true;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) ok = this.visit(level - 1, tx * 2 + i, tz * 2 + j, out) && ok;
    if (ok) return true;
    if (own) { out.length = mark; out.push(own); this.missing++; return true; }
    if (level >= 2) this.request(level, tx, tz); // something to show meanwhile
    this.missing++;
    return false; // children that did arrive stay in the list; a hole is better than nothing at start-up
  }
  private ex = 0;
  private ez = 0;

  update(eye: THREE.Vector3, now: number, budgetQuads: number) {
    this.now = now;
    this.ex = eye.x;
    this.ez = eye.z;
    this.world.focusX = eye.x;
    this.world.focusZ = eye.z;
    for (let used = 0; this.ready.length && used < budgetQuads;) { const n = this.ready.shift()!; n(); used += 6000; }
    this.missing = 0;
    this.active.length = 0;
    const top = LEVELS - 1, span = spanOf(top), r = this.far;
    for (let z = Math.floor((eye.z - r) / span); z <= Math.floor((eye.z + r) / span); z++) for (let x = Math.floor((eye.x - r) / span); x <= Math.floor((eye.x + r) / span); x++) this.visit(top, x, z, this.active);
  }

  /** Releases tiles that have been out of use for a while. */
  collect() {
    for (let l = 0; l < LEVELS; l++) for (const [k, t] of this.tiles[l]!) if (this.now - t.used > (l === 0 ? 8 : 20)) {
      this.clear(t);
      this.tiles[l]!.delete(k);
      if (t.chunk) t.chunk.meshed = 0; // the chunk itself may stay; whoever comes back to it needs a new mesh
    }
    this.world.evict(this.now, this.near + 96, (c) => { this.onDrop(c); const k = chunkKey(c.cx, c.cz), t = this.tiles[0]!.get(k); if (t) { this.clear(t); this.tiles[0]!.delete(k); } });
  }

  /** Frustum culls the active tiles and places them relative to the floating origin. */
  cull(planes: Float64Array, origin: THREE.Vector3, eye: THREE.Vector3, underground: boolean) {
    for (const s of [this.solidScene, this.fluidScene]) for (const o of s.children) o.visible = false;
    this.visible.length = 0;
    // in the Nether and the End everything is a cave, or a rim over the void
    const within = realmOf(eye.x) !== OVERWORLD ? Infinity : underground && this.hall(eye) ? 170 : this.spare ? (underground ? 40 : 24) : underground ? 90 : 42;
    for (const t of this.active) {
      if (!boxInside(planes, t.x - 1 - origin.x, t.yMin - 1 - origin.y, t.z - 1 - origin.z, t.x + t.span + 1 - origin.x, t.yMax + 1 - origin.y, t.z + t.span + 1 - origin.z)) continue;
      this.visible.push(t);
      const e = (o: THREE.Mesh | null) => { if (!o) return; o.visible = true; const b = t.level ? t.span : MARGIN; o.matrixWorld.makeTranslation(t.x - b - origin.x, -origin.y, t.z - b - origin.z); };
      e(t.solid);
      e(t.fluid);
      if (t.solid && t.level === 0) {
        const near = Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - 32), Math.max(t.z - eye.z, 0, eye.z - t.z - 32)) < within;
        t.solid.geometry.setDrawRange(0, (near ? t.quads : t.surfaceQuads) * 6);
      }
    }
  }

  /** Is there a city of the deep around somebody? Its hall is so wide that one would look out of the world at the other end of it. */
  private hall({ x, y, z }: THREE.Vector3): boolean {
    const X = x >> 4, Z = z >> 4, { terrain } = this.world, key = X * 65536 + Z;
    if (key !== this.asked) { this.asked = key; this.wide = !!terrain && ruinsIn(terrain, X * 16 - 24, Z * 16 - 24, X * 16 + 40, Z * 16 + 40, 'city').length > 0; }
    return this.wide && y < 60;
  }
  private asked = NaN;
  private wide = false;

  /** Shows exactly the tiles a shadow cascade can see. */
  shadowTiles(center: THREE.Vector3, radius: number, dir: THREE.Vector3, origin: THREE.Vector3, minLevel: number, maxLevel: number): number {
    let n = 0;
    for (const o of this.shadowScene.children) o.visible = false;
    if (this.spare) { frustumPlanes(SHADOW_VP.value, this.beam); this.beam.fill(0, 16, 19); this.beam[19] = 1; } // whatever is nearer to the sun than the map casts a shadow on it as well
    for (const t of this.active) {
      if (!t.shadow || t.level < minLevel || t.level > maxLevel) continue;
      if (this.spare && !boxInside(this.beam, t.x - 1 - origin.x, t.yMin - 1, t.z - 1 - origin.z, t.x + t.span + 1 - origin.x, t.yMax + 1, t.z + t.span + 1 - origin.z)) continue;
      // distance from the box centre to the light axis, compared with its bounding radius
      const cx = t.x + t.span / 2 - origin.x - center.x, cy = (t.yMin + t.yMax) / 2 - origin.y - center.y, cz = t.z + t.span / 2 - origin.z - center.z;
      const along = cx * dir.x + cy * dir.y + cz * dir.z, d2 = cx * cx + cy * cy + cz * cz - along * along, reach = radius * 1.42 + Math.hypot(t.span * 0.71, (t.yMax - t.yMin) / 2);
      if (d2 > reach * reach) continue;
      t.shadow.visible = true;
      const b = t.level ? t.span : MARGIN; // meshes are stored with an offset, see mesher.ts and lod.ts
      t.shadow.matrixWorld.makeTranslation(t.x - b - origin.x, -origin.y, t.z - b - origin.z);
      n++;
    }
    return n;
  }

  lightAt(x: number, y: number, z: number) { return this.world.lightAt(x, y, z); }
  tileAt(cx: number, cz: number) { return this.tiles[0]!.get(chunkKey(cx, cz)); }
  dispose() { for (const m of this.tiles) for (const t of m.values()) this.clear(t); }
}

/** Is a whole tile in the picture, or in a mirror there? */
export const tileInSight = (f: Watched & { origin: THREE.Vector3 }, t: Tile) => inSight(f, t.x - 1 - f.origin.x, t.yMin - 1 - f.origin.y, t.z - 1 - f.origin.z, t.x + t.span + 1 - f.origin.x, t.yMax + 1 - f.origin.y, t.z + t.span + 1 - f.origin.z);
