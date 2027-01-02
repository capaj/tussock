import { Box3, Matrix4, Quaternion, Triangle, Vector3 } from 'three';
import type { Game } from '../game/game.ts';
import { clear, rests } from '../game/physics.ts';
import type { Impact } from '../game/use.ts';
import { plantFaces } from '../render/blooms.ts';
import { prepare } from '../render/boxes.ts';
import type { Contact } from '../render/engine.ts';
import type { Skin } from '../render/fur.ts';
import type { ItemBox } from '../render/models.ts';
import { COBWEB, KIND } from '../world/blocks.ts';
import { BIT, blockFaces, DIRS, GRID, TAN } from '../world/mesher.ts';
import type { Arm } from './hands.ts';
import type { Rig } from './rig.ts';

/** Metres per second at the working end. Slow the hand before striking again. */
const STRIKE = 1.6, REST = 0.8;
const pose = () => ({ grip: new Vector3(), turn: new Quaternion(), model: new Matrix4() });
/** The same boxes and local rotations that the item renderer uses, without the grip. */
function workingParts(boxes: ItemBox[]) {
  return prepare(boxes).filter((_, i) => !boxes[i]!.handle).map(({ half, m }) => {
    const radius = new Vector3(...half);
    return { m, local: new Box3(radius.clone().negate(), radius), start: new Vector3() };
  });
}
type WorkingPart = ReturnType<typeof workingParts>[number];
interface Step { tool: WorkingPart; bounds: Box3; inverse: Matrix4; time: number }
const one = new Vector3(1, 1, 1), position = new Vector3(), turn = new Quaternion(), scale = new Vector3(), pivot = new Vector3();
const world = new Matrix4(), model = new Matrix4(), offset = new Matrix4(), part = new Matrix4(), half = new Vector3();
const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), bounds = new Box3(), tri = new Triangle();
const zero = [0, 0, 0] as const;

/** The base surface of a creature in a headset. Same corner normals and diagonals as
 * boxVert and PLAIN in fur.ts. Extra subdivisions on flat fur panels don't change the skin. */
type Shape = Pick<Skin, 'half' | 'round' | 'cut'> & { fur?: number };
const skins = new WeakMap<Shape, { of: string; mesh: Vector3[] }>(); // one skin serves every hem in turn, see giveWay
function surface(s: Shape) {
  const of = `${s.half}|${s.cut}`, was = skins.get(s);
  if (was?.of === of) return was.mesh;
  const mesh: Vector3[] = [];
  const h = new Vector3(...s.half).subScalar(s.round).max(new Vector3());
  for (let f = 0; f < 6; f++) {
    const n = new Vector3(...DIRS[f]!), u = new Vector3(...TAN[f]!), v = new Vector3(...BIT[f]!);
    const points: Vector3[] = [], arc = [-1, 0, 0, 1];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const normal = n.clone().addScaledVector(u, arc[i]!).addScaledVector(v, arc[j]!).normalize();
      const p = n.clone().addScaledVector(u, i < 2 ? -1 : 1).addScaledVector(v, j < 2 ? -1 : 1).multiply(h).addScaledVector(normal, s.round);
      if (!s.fur && s.cut) { p.x *= 1 - s.cut[0] * p.y / s.half[1]; p.z *= 1 - s.cut[1] * p.y / s.half[1]; }
      points.push(p);
      const k = points.length - 1;
      if (i && j && (s.round || (i === 2 && j === 2))) mesh.push(points[k - 5]!, points[k - 4]!, p, points[k - 1]!);
    }
  }
  skins.set(s, { of, mesh });
  return mesh;
}

/** One stroke can land only once. The hand and all potential targets are drawn at different
 * times in the frame, so keep the earliest contact along the arc until the frame is complete. */
export class Swing implements Contact {
  private before = pose();
  private current = pose();
  private arm: Arm | null = null;
  private boxes: ItemBox[] | null = null;
  private last = 0;
  private spent = false;
  private parts: WorkingPart[] = [];
  private readonly path: Step[] = [];
  private count = 0;
  private readonly extent = new Box3();
  private readonly targets = new Map<object, Impact>();
  private best = Infinity;
  private hit: Impact | null = null;
  private readonly point = new Vector3();
  private readonly head = new Vector3();
  private readonly hand = new Vector3();
  private readonly from = new Vector3();

  reset() { this.arm = this.hit = null; this.targets.clear(); this.spent = false; }

  begin(game: Game, rig: Rig, arm: Arm, now: number): boolean {
    const { edge } = arm, dt = now - this.last, prev = this.current, cur = this.before;
    this.last = now; this.current = cur; this.before = prev;
    this.hit = null; this.best = Infinity; this.targets.clear();
    // Undo the view transform. Walking, turning and moving the head cannot supply the stroke.
    cur.model.copy(rig.near).invert().multiply(edge.at);
    cur.model.decompose(position, cur.turn, scale);
    cur.grip.copy(arm.at);
    if (arm !== this.arm || edge.boxes !== this.boxes || dt <= 0 || dt > 0.1) {
      if (edge.boxes !== this.boxes) { this.boxes = edge.boxes; this.parts = workingParts(edge.boxes); }
      this.arm = arm; this.spent = false;
      return false;
    }
    let far = 0;
    for (const p of this.parts) {
      a.setFromMatrixPosition(p.m);
      p.start.copy(a).applyMatrix4(prev.model);
      far = Math.max(far, p.start.distanceTo(a.applyMatrix4(cur.model)));
      rig.out(p.start, p.start);
    }
    const speed = far / dt;
    if (speed < REST) this.spent = false;
    if (this.spent || speed < STRIKE || speed > 16 || far > 0.65) return false;

    // Interpolate about the grip, including wrist rotation. Sample more finely than a blade
    // is thick. Neither endpoint is extended beyond the tracked poses.
    world.compose(rig.origin, rig.spin, one);
    pivot.copy(cur.grip).applyMatrix4(offset.copy(cur.model).invert());
    offset.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
    const n = Math.ceil((far + 0.1 * prev.turn.angleTo(cur.turn)) / 0.012);
    this.count = 0; this.extent.makeEmpty();
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      position.lerpVectors(prev.grip, cur.grip, t);
      turn.slerpQuaternions(prev.turn, cur.turn, t);
      model.compose(position, turn, scale).multiply(offset).premultiply(world);
      for (const tool of this.parts) {
        const s = this.path[this.count] ??= { tool, bounds: new Box3(), inverse: new Matrix4(), time: 0 };
        this.count++;
        s.time = t; s.tool = tool;
        part.multiplyMatrices(model, tool.m);
        s.bounds.copy(tool.local).applyMatrix4(part);
        s.inverse.copy(part).invert();
        this.extent.union(s.bounds);
      }
    }
    rig.out(prev.grip, this.from);
    rig.out(rig.head, this.head);
    rig.out(arm.at, this.hand);
    this.blocks(game);
    if (this.best === 0) return false; // already touching at the start, including on withdrawal
    for (const m of game.use.foes()) this.targets.set('figure' in m ? m.figure.wanderer : m, m);
    for (const r of game.rides.list) if (r !== game.player.ride) this.targets.set(r, r);
    return true;
  }

  private blocks({ get, engine }: Game) {
    const { min, max } = this.extent;
    // Small objects resting on furniture can be offset into the neighbouring cell.
    for (let y = Math.floor(min.y) - 1; y <= Math.floor(max.y) + 1; y++)
      for (let x = Math.floor(min.x) - 1; x <= Math.floor(max.x) + 1; x++)
        for (let z = Math.floor(min.z) - 1; z <= Math.floor(max.z) + 1; z++) {
          const v = get(x, y, z), kind = KIND[v & 255];
          if (!kind || kind === 4) continue;
          if (kind !== 2) {
            bounds.min.set(x, y, z); bounds.max.set(x + 1, y + 1, z + 1);
            if (kind === 3) bounds.expandByScalar(0.35);
            if (!bounds.intersectsBox(this.extent)) continue;
          }
          const struck = (face: number) => {
            const p = this.point;
            this.hit = { x, y, z, v, face, t: p.distanceTo(this.head), fx: p.x - x, fy: p.y - y, fz: p.z - z };
          };
          if (kind === 3) {
            const plant = engine.vegetation.plant(v);
            if (plant) plantFaces(plant, engine.origin, get, x, y, z, v, (u, v, w) => {
              a.copy(u); b.copy(v); c.copy(w); d.copy(w);
              if (this.quad(true)) struck(2);
            });
            continue;
          }
          if ((v & 255) === COBWEB) { // its threads are too thin to be hit
            const at = (p: Vector3, f: number, u: number, w: number) => p.fromArray(DIRS[f]!).addScaledVector(pivot.fromArray(TAN[f]!), u).addScaledVector(pivot.fromArray(BIT[f]!), w).addScalar(1).multiplyScalar(0.5).add(pivot.set(x, y, z));
            for (let f = 0; f < 6; f++) { at(a, f, -1, -1); at(b, f, 1, -1); at(c, f, 1, 1); at(d, f, -1, 1); if (this.quad()) struck(f); }
            continue;
          }
          const off = rests(get, x, y, z, v) ?? zero;
          const corner = (p: Vector3, q: readonly number[]) => p.set(
            x + Math.round((q[0]! / 16 + off[0]) * GRID) / GRID,
            y + Math.round((q[1]! / 16 + off[1]) * GRID) / GRID,
            z + Math.round((q[2]! / 16 + off[2]) * GRID) / GRID);
          blockFaces(get, x, y, z, v, (face, points) => {
            corner(a, points[0]!); corner(b, points[1]!); corner(c, points[2]!); corner(d, points[3]!);
            if (this.quad()) struck(face);
          });
          if (this.best === 0) return;
        }
  }

  body(who: object, at: Matrix4, skin: Shape) {
    const target = this.targets.get(who);
    if (!target || !this.best) return;
    half.fromArray(skin.half).max(position.setScalar(skin.round));
    if (skin.cut) { half.x *= 1 + Math.abs(skin.cut[0]); half.z *= 1 + Math.abs(skin.cut[1]); }
    bounds.max.copy(half); bounds.min.copy(half).negate();
    if (!bounds.applyMatrix4(at).intersectsBox(this.extent)) return;
    const mesh = surface(skin);
    for (let i = 0; i < mesh.length; i += 4) {
      a.copy(mesh[i]!).applyMatrix4(at); b.copy(mesh[i + 1]!).applyMatrix4(at);
      c.copy(mesh[i + 2]!).applyMatrix4(at); d.copy(mesh[i + 3]!).applyMatrix4(at);
      if (this.quad()) this.hit = target;
    }
  }

  item(who: object, at: Matrix4, boxes: ItemBox[]) {
    if (!this.targets.has(who)) return;
    for (const p of prepare(boxes)) this.body(who, part.multiplyMatrices(at, p.m), { half: p.half, round: 0 });
  }

  /** Broad bounds only reject. Test both face triangles in each moving part's own coordinates. */
  private quad(leaf = false): boolean {
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).expandByPoint(d);
    if (!this.extent.intersectsBox(bounds)) return false;
    for (let i = 0; i < this.count; i++) {
      const s = this.path[i]!;
      if (s.time >= this.best) break;
      if (!s.bounds.intersectsBox(bounds)) continue;
      tri.a.copy(a).applyMatrix4(s.inverse); tri.b.copy(b).applyMatrix4(s.inverse); tri.c.copy(c).applyMatrix4(s.inverse);
      const first = s.tool.local.intersectsTriangle(tri);
      if (!first) {
        if (leaf) continue;
        tri.b.copy(tri.c); tri.c.copy(d).applyMatrix4(s.inverse);
        if (!s.tool.local.intersectsTriangle(tri)) continue;
      }
      // A pick may be fully buried when the hand comes to rest. Crossing the back of a
      // face on the way out is not another hit, even if neither endpoint touches it.
      if (!leaf && s.time && !Triangle.isFrontFacing(a, first ? b : c, first ? c : d, position.subVectors(a, s.tool.start))) continue;
      this.best = s.time;
      tri.closestPointToPoint(position.setScalar(0), this.point).applyMatrix4(model.copy(s.inverse).invert());
      return true;
    }
    return false;
  }

  finish(game: Game) {
    const { hit, head, hand, point } = this;
    this.hit = null;
    if (!hit || !this.best) return;
    this.spent = true;
    hand.lerp(this.from, 1 - this.best);
    // Occlusion can veto a contact but never supply one. Allow the struck face itself.
    const get = 'fz' in hit ? (x: number, y: number, z: number) => x === hit.x && y === hit.y && z === hit.z ? 0 : game.get(x, y, z) : game.get;
    if (clear(get, head.x, head.y, head.z, hand.x, hand.y, hand.z) && clear(get, hand.x, hand.y, hand.z, point.x, point.y, point.z)) game.use.lash(hit);
  }
}
