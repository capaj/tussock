import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Rehearsal, acts } from '../src/render/rehearsal.ts';

/** A graphics card that needs its time for a shader, and writes down what it is told to draw. `aside`: it can make several of them at once, without anybody having to wait. */
class Card {
  readonly drawn: { look: THREE.Material; into: THREE.WebGLRenderTarget | null; corners: number; copies: number; wiped: boolean }[] = [];
  readonly asked = new Set<THREE.Material>();
  readonly ready = new Set<THREE.Material>();
  autoClear = true;
  /** One that cannot be drawn. */
  broken: THREE.Material | null = null;
  private into: THREE.WebGLRenderTarget | null = null;
  readonly extensions: { has: (name: string) => boolean };
  readonly properties = { get: (m: THREE.Material) => (this.asked.has(m) ? { currentProgram: { isReady: () => this.ready.has(m) } } : {}) };
  constructor(aside: boolean) { this.extensions = { has: (name) => aside && name === 'KHR_parallel_shader_compile' }; }
  compile(s: THREE.Scene) { for (const o of s.children as THREE.Mesh[]) this.asked.add(o.material as THREE.Material); }
  getRenderTarget() { return this.into; }
  setRenderTarget(t: THREE.WebGLRenderTarget | null) { this.into = t; }
  render(s: THREE.Scene) {
    const { geometry: g, material } = s.children[0] as THREE.Mesh, look = material as THREE.Material;
    this.asked.add(look); this.ready.add(look);
    if (look === this.broken) throw new Error('no');
    this.drawn.push({ look, into: this.into, corners: g.drawRange.count, copies: g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1, wiped: this.autoClear });
  }
  get renderer() { return this as unknown as THREE.WebGLRenderer; }
}

describe('getting the shaders ready before anybody sees the world', () => {
  let scene: THREE.Scene, looks: THREE.Material[], picture: THREE.WebGLRenderTarget;
  const put = (look: THREE.Material, g: THREE.BufferGeometry = new THREE.BufferGeometry()) => { const m = new THREE.Mesh(g, look); scene.add(m); return m; };
  beforeEach(() => {
    scene = new THREE.Scene(); picture = new THREE.WebGLRenderTarget(640, 360, { count: 2 });
    looks = ['sheep', 'rain', 'jelly'].map((name) => { const m = new THREE.Material(); m.name = name; put(m); return m; });
  });

  it('takes one of everything that looks different', () => {
    const more = put(looks[1]!), other = new THREE.Scene(), odd = new THREE.Material();
    other.add(new THREE.Mesh(new THREE.BufferGeometry(), odd), new THREE.Mesh(new THREE.BufferGeometry(), looks[0]));
    const all = acts([scene, undefined, other], null);
    expect(all.map((a) => a.look)).toEqual([...looks, odd]);
    expect(all.some((a) => a.mesh === more)).toBe(false);
    expect(acts([scene], null, () => odd).map((a) => a.look)).toEqual([odd]); // all of them dressed the same
  });

  it('asks for all at once, and draws each as soon as it is there', () => {
    const card = new Card(true), always = new THREE.Material(), r = new Rehearsal(card.renderer, acts([scene], () => picture), [always]);
    expect([...card.asked]).toEqual([always, ...looks]);
    expect([r.go(50), card.drawn.length]).toEqual([0, 0]); // nobody waits for them
    card.ready.add(looks[1]!);
    expect(r.go(50)).toBeCloseTo(1 / 3);
    expect(card.drawn.map((d) => d.look)).toEqual([looks[1]]);
    for (const m of looks) card.ready.add(m);
    expect([r.go(50), r.go(50)]).toEqual([1, 1]);
    expect(card.drawn.map((d) => d.look)).toEqual([looks[1], looks[0], looks[2]]); // and each of them only once
  });

  it('makes them one by one where they cannot be made on the side, but never while somebody is watching', () => {
    const card = new Card(false), r = new Rehearsal(card.renderer, acts([scene], () => picture));
    expect(card.asked.size).toBe(0);
    expect([r.go(50, false), card.drawn.length]).toEqual([0, 0]);
    expect(r.go(-1)).toBe(0); // no time left
    expect([r.go(50), card.drawn.length]).toEqual([1, 3]);
    const later = new Card(false);
    new Rehearsal(later.renderer, acts([scene], () => picture), [], true);
    expect(later.asked.size).toBe(3);
  });

  it('draws a single triangle into a small picture of the same kind, and leaves everything the way it was', () => {
    const card = new Card(true), many = new THREE.InstancedBufferGeometry(), look = new THREE.Material(), own = new THREE.WebGLRenderTarget(4, 4);
    many.setDrawRange(6, 900); many.instanceCount = 77; put(look, many);
    card.setRenderTarget(own);
    const seen: THREE.WebGLRenderTarget[] = [], gone = vi.fn(), into = () => { seen.push(picture); return picture; }, r = new Rehearsal(card.renderer, acts([scene], into));
    for (const m of [...looks, look]) card.ready.add(m);
    r.go(-1); // not even one
    const show = card.render.bind(card);
    card.render = (s) => { card.getRenderTarget()!.addEventListener('dispose', gone); show(s); };
    expect(r.go(50)).toBe(1);
    expect(card.drawn).toHaveLength(4);
    for (const d of card.drawn) expect([d.corners, d.copies, d.wiped, d.into!.width, d.into!.height, d.into!.textures.length]).toEqual([3, 1, true, 8, 8, 2]);
    expect(new Set(card.drawn.map((d) => d.into)).size).toBe(1);
    expect(seen).toHaveLength(1);
    expect([many.drawRange.start, many.drawRange.count, many.instanceCount]).toEqual([6, 900, 77]);
    expect([card.getRenderTarget(), card.autoClear, picture.width]).toEqual([own, true, 640]);
    expect(gone).toHaveBeenCalled(); // the small one is thrown away in the end
  });

  it('does not wipe the picture on the screen', () => {
    const card = new Card(false), r = new Rehearsal(card.renderer, acts([scene], null));
    r.go(50);
    expect(card.drawn.map((d) => [d.into, d.wiped])).toEqual(looks.map(() => [null, false]));
    expect(card.autoClear).toBe(true);
  });

  it('leaves out what is not there any more, and is not stopped by one that fails', () => {
    const card = new Card(true), said = vi.spyOn(console, 'error').mockImplementation(() => {}), all = acts([scene], () => picture), r = new Rehearsal(card.renderer, all);
    for (const m of looks) card.ready.add(m);
    all[0]!.mesh.removeFromParent();
    card.broken = looks[1]!;
    const g = all[1]!.mesh.geometry, { count } = g.drawRange;
    expect(r.go(50)).toBe(1);
    expect(card.drawn.map((d) => d.look)).toEqual([looks[2]]);
    expect([said.mock.calls.length, said.mock.calls[0]![0], g.drawRange.count]).toEqual([1, 'rain:', count]);
    said.mockRestore();
  });
});
