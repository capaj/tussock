import * as THREE from 'three';
import { COMMON, FULLSCREEN_VS, HEAD } from './glsl.ts';
import { G } from './globals.ts';

export type Uniforms = Record<string, THREE.IUniform>;

/** Shader material wired to the global uniforms. */
export function shader(name: string, vs: string, fs: string, uniforms: Uniforms = {}, opts: Partial<THREE.ShaderMaterialParameters> = {}): THREE.RawShaderMaterial {
  const m = new THREE.RawShaderMaterial({
    name,
    glslVersion: THREE.GLSL3,
    vertexShader: HEAD + COMMON + vs,
    fragmentShader: HEAD + COMMON + fs,
    uniforms: { ...G, ...uniforms },
    ...opts,
  });
  return m;
}

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
const quadCam = new THREE.Camera();

/** One fullscreen draw with its own fragment shader. */
export class Pass {
  readonly mat: THREE.RawShaderMaterial;
  readonly scene = new THREE.Scene();
  constructor(name: string, fs: string, uniforms: Uniforms = {}, opts: Partial<THREE.ShaderMaterialParameters> = {}) {
    this.mat = new THREE.RawShaderMaterial({
      name, glslVersion: THREE.GLSL3, vertexShader: FULLSCREEN_VS, fragmentShader: HEAD + COMMON + fs,
      uniforms: { ...G, ...uniforms }, depthTest: false, depthWrite: false, ...opts,
    });
    const mesh = new THREE.Mesh(tri, this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.scene.matrixWorldAutoUpdate = false;
  }
  get u() { return this.mat.uniforms; }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0) {
    r.setRenderTarget(target, layer);
    r.render(this.scene, quadCam);
  }
}

/** Throws away what is in some scenes. */
export function scrap(scenes: Iterable<THREE.Scene>) { for (const s of scenes) for (const o of s.children as THREE.Mesh[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }

export interface TargetOpts { type?: THREE.TextureDataType; format?: THREE.PixelFormat; linear?: boolean; repeat?: boolean; depth?: boolean; mips?: boolean }

export function target(w: number, h: number, o: TargetOpts = {}): THREE.WebGLRenderTarget {
  const f = o.linear === false ? THREE.NearestFilter : THREE.LinearFilter;
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: o.type ?? THREE.HalfFloatType, format: o.format ?? THREE.RGBAFormat,
    minFilter: o.mips ? THREE.LinearMipmapLinearFilter : f, magFilter: f, depthBuffer: o.depth ?? false, generateMipmaps: false,
    wrapS: o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  t.texture.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Packed HDR colour without alpha: half the memory traffic of RGBA16F. */
export const hdrTarget = (w: number, h: number) => target(w, h, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat });

/** GPU timings per pass via timer queries; silently does nothing where unsupported. */
export class GpuTimer {
  enabled = false;
  readonly ms = new Map<string, number>();
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly open: { name: string; q: WebGLQuery }[] = [];
  private readonly free: WebGLQuery[] = [];
  private active = false;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  begin(name: string) {
    if (!this.enabled || !this.ext || this.open.length > 160) return;
    if (this.active) this.end();
    const q = this.free.pop() ?? this.gl.createQuery()!;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.open.push({ name, q });
    this.active = true;
  }
  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.active = false;
  }
  poll() {
    if (!this.ext) return;
    const gl = this.gl;
    while (this.open.length > (this.active ? 1 : 0)) {
      const o = this.open[0]!;
      if (!gl.getQueryParameter(o.q, gl.QUERY_RESULT_AVAILABLE)) break;
      const t = gl.getQueryParameter(o.q, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) this.ms.set(o.name, (this.ms.get(o.name) ?? t) * 0.9 + t * 0.1);
      this.free.push(o.q);
      this.open.shift();
    }
  }
  get total() { let s = 0; for (const v of this.ms.values()) s += v; return s; }
}
