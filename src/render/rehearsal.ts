import * as THREE from 'three';

/** Something in one of the scenes, the material it is drawn with, and the picture it is drawn into: null is the screen. */
export interface Act { mesh: THREE.Mesh; look: THREE.Material; into: (() => THREE.WebGLRenderTarget) | null }

/** One of everything in some scenes that has a material of its own. `dress`: what it wears instead. */
export function acts(scenes: Iterable<THREE.Scene | undefined>, into: Act['into'], dress = (m: THREE.Material) => m): Act[] {
  const all = new Map<THREE.Material, Act>();
  for (const s of scenes) for (const mesh of (s?.children ?? []) as THREE.Mesh[]) { const look = dress(mesh.material as THREE.Material); if (!all.has(look)) all.set(look, { mesh, look, into }); }
  return [...all.values()];
}

const camera = new THREE.Camera(), nothing = new THREE.BufferGeometry();

/**
 * A shader is only made when something is drawn with it for the first time, and until then the picture stands still: for up to a tenth of a second on a weak chip, whenever
 * the first butterfly comes along, the first drop of rain or the first jelly. So all of them are made while the world loads, at once and on the side, and a little of
 * everything is drawn where nobody sees it. That is part of it: a browser asks for the result of its work, and a chip puts the last touches to a shader, only when it is used.
 */
export class Rehearsal {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly left: Act[];
  private readonly all: number;
  /** The smallest pictures there are of each kind. */
  private readonly small = new Map<Act['into'], THREE.WebGLRenderTarget | null>([[null, null]]);
  private readonly stage = new THREE.Scene();
  private readonly one = new THREE.Mesh();

  /**
   * `also`: what is in every picture. It gets drawn soon enough, but is asked for together with the rest. `ask`: whether to ask for all of them right away. Where shaders
   * cannot be made on the side, whoever uses the first one would then have to wait for the last.
   */
  constructor(renderer: THREE.WebGLRenderer, what: readonly Act[], also: readonly THREE.Material[] = [], ask = renderer.extensions.has('KHR_parallel_shader_compile')) {
    this.renderer = renderer;
    this.left = [...what];
    this.all = what.length;
    this.one.frustumCulled = false;
    this.stage.add(this.one);
    if (!ask) return;
    const list = new THREE.Scene();
    for (const m of [...also, ...what.map((a) => a.look)]) list.add(new THREE.Mesh(nothing, m));
    renderer.compile(list, camera);
  }

  /** Draws some of what is ready, for about so many milliseconds. `make`: also what has not been asked for yet, although that takes longer. Returns the share of everything that is done, 0..1. */
  go(ms: number, make = true): number {
    const r = this.renderer, { left } = this, from = performance.now(), was = r.getRenderTarget(), { autoClear } = r;
    if (!left.length) return 1;
    for (let i = 0; i < left.length && performance.now() - from <= ms;) {
      const act = left[i]!, made = (r.properties.get(act.look) as { currentProgram?: { isReady(): boolean } }).currentProgram;
      if (made ? !made.isReady() : !make) { i++; continue; }
      left.splice(i, 1);
      // the world goes on meanwhile, and a stroke of lightning is over by the time it is its turn
      if (act.mesh.parent) try { this.show(act); } catch (e) { console.error(`${act.look.name}:`, e); }
    }
    r.autoClear = autoClear;
    r.setRenderTarget(was);
    if (!left.length) this.end();
    return 1 - left.length / this.all;
  }

  /** The first triangle of the first one, on the shape that belongs to it: not every chip draws without one. */
  private show({ mesh: { geometry: g }, look, into }: Act) {
    const r = this.renderer, { one } = this, { start, count } = g.drawRange, many = g instanceof THREE.InstancedBufferGeometry ? g : null, n = many?.instanceCount;
    if (!this.small.has(into)) { const t = into!().clone(); t.setSize(8, 8); this.small.set(into, t); }
    one.geometry = g; one.material = look;
    g.setDrawRange(0, 3);
    if (many) many.instanceCount = 1;
    r.autoClear = into !== null; // the picture on the screen is somebody else's
    r.setRenderTarget(this.small.get(into)!);
    try { r.render(this.stage, camera); } finally { g.setDrawRange(start, count); if (many) many.instanceCount = n!; }
  }

  /** Throws away what it has needed for itself. */
  end() {
    for (const t of this.small.values()) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.small.clear();
    this.one.geometry = nothing;
  }
}
