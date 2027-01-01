import * as THREE from 'three';
import type { Engine } from './engine.ts';
import type { Eye } from './eyes.ts';
import { G } from './globals.ts';
import { target } from './gfx.ts';

/** Only values that can differ between the two views. The viewport, near/far and (zero) jitter are common. */
const vectors = ['uCam', 'uRayF', 'uRayR', 'uRayU', 'uTorchAt'] as const;
const matrices = ['uViewProj', 'uInvViewProj', 'uClearViewProj'] as const;
const names = [...vectors, ...matrices, 'uEyeF', 'uEyeR', 'uEyeU', 'uPix', 'uEyeShift'].join('|');
const identifier = new RegExp(`\\b(${names})\\b`, 'g');
const declarationOrUse = new RegExp(`\\buniform\\s+[^;]+;|\\b(${names})\\b`, 'g');

/** The same sources serve the two-pass renderer. Turn individual uniforms into arrays, including in comma-separated declarations. */
function stereo(source: string, vertex: boolean) {
  const header = '#extension GL_OVR_multiview2 : require\n#define MULTIVIEW 1\n' + (vertex ? 'layout(num_views = 2) in;\n' : '');
  // The other players' lights are relative to the head. All of them move by the same amount for a given eye.
  const lit = source.replaceAll('uLampAt[i].xyz', '(uLampAt[i].xyz + uEyeShift)');
  return header + 'uniform highp vec3 uEyeShift[2];\n' + lit.replace(declarationOrUse, (s, use) => use ? `${s}[gl_ViewID_OVR]` : s.replace(identifier, '$&[2]'));
}

const pair = () => ({ value: [new THREE.Vector3(), new THREE.Vector3()] });
const matrixPair = () => ({ value: [new THREE.Matrix4(), new THREE.Matrix4()] });

/** One submission to a two-layer framebuffer. Shared shadows, exposure and sky have already been drawn with ordinary shaders. */
export class Multiview {
  private readonly rayF = pair();
  private readonly rayR = pair();
  private readonly rayU = pair();
  private readonly rightMask = target(1, 1, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
  private readonly uniforms = {
    uViewProj: matrixPair(), uInvViewProj: matrixPair(), uClearViewProj: matrixPair(),
    uCam: pair(), uTorchAt: pair(), uEyeShift: pair(), uPix: { value: new Float32Array(2) },
    uRayF: this.rayF, uRayR: this.rayR, uRayU: this.rayU, uEyeF: this.rayF, uEyeR: this.rayR, uEyeU: this.rayU,
    uRightMask: { value: this.rightMask.texture },
  };
  private readonly variants = new Map<THREE.Material, THREE.RawShaderMaterial>();
  private readonly originals: THREE.Material[] = [];

  material(source: THREE.Material) {
    const known = this.variants.get(source);
    if (known) return known;
    const m = source as THREE.RawShaderMaterial, result = new THREE.RawShaderMaterial();
    // ShaderMaterial.copy would clone textures and disconnect the live uniforms. Panels even replace uHeldAt after warmup.
    THREE.Material.prototype.copy.call(result, m);
    result.name = `${m.name} multiview`;
    result.glslVersion = THREE.GLSL3;
    result.defines = { ...m.defines };
    result.uniforms = Object.assign(Object.create(m.uniforms), this.uniforms);
    result.vertexShader = stereo(m.vertexShader, true);
    result.fragmentShader = stereo(m.fragmentShader, false);
    this.variants.set(m, result);
    m.addEventListener('dispose', () => { this.variants.delete(m); result.dispose(); });
    return result;
  }

  /** Quest Browser can compile synchronously for several seconds. Let the loading screen update between programs. */
  async compile(r: THREE.WebGLRenderer, camera: THREE.Camera, tri: THREE.BufferGeometry, looks: THREE.Material[], pause: (share: number) => Promise<void>) {
    const gl = r.getContext(), list = new THREE.Scene(), parallel = r.extensions.has('KHR_parallel_shader_compile');
    const variants = looks.map((m) => this.material(m));
    if (parallel) {
      for (const m of variants) list.add(new THREE.Mesh(tri, m));
      await r.compileAsync(list, camera);
    }
    let start = performance.now();
    for (const [i, m] of variants.entries()) {
      if (!parallel) {
        list.clear().add(new THREE.Mesh(tri, m));
        r.compile(list, camera);
      }
      const { currentProgram } = r.properties.get(m) as { currentProgram?: { program: WebGLProgram } };
      if (!currentProgram || !gl.getProgramParameter(currentProgram.program, gl.LINK_STATUS)) {
        throw new Error(`${m.name}: ${currentProgram ? gl.getProgramInfoLog(currentProgram.program) : 'no program'}`);
      }
      if (performance.now() - start > 4) {
        await pause((i + 1) / variants.length);
        start = performance.now();
      }
    }
  }

  /** Keep the per-eye values from Engine.aim, before it aims the shared camera at the next eye. */
  private capture(i: number, head: THREE.Vector3, eye: THREE.Vector3) {
    const u = this.uniforms;
    for (const key of vectors) u[key].value[i]!.copy(G[key].value);
    for (const key of matrices) u[key].value[i]!.copy(G[key].value);
    u.uPix.value[i] = G.uPix.value;
    u.uTorchAt.value[i]!.add(u.uEyeShift.value[i]!.subVectors(head, eye));
  }

  render(e: Engine, each: Eye[], stage: THREE.Scene, camera: THREE.Camera, to: THREE.WebGLRenderTarget) {
    const { renderer: r, fur } = e, { originals } = this;
    for (let i = 0; i < 2; i++) {
      const s = each[i]!.sight;
      e.aim(s, 1);
      this.capture(i, e.cam.pos, s.eye);
      // The occasional spectral silhouette needs a separate mask for each eye. Finish both before touching the XR framebuffer.
      if (fur.hasOutline) fur.drawMask(r, camera, i ? this.rightMask : fur.mask, s.w, s.h);
    }
    const meshes = stage.children as THREE.Mesh[];
    if (fur.hasOutline) meshes.push(fur.edge.scene.children[0] as THREE.Mesh);
    try {
      for (const mesh of meshes) {
        const m = mesh.material as THREE.Material;
        originals.push(m);
        mesh.material = this.material(m);
      }
      r.setRenderTarget(to);
      r.render(stage, camera);
    } finally {
      for (let i = 0; i < originals.length; i++) meshes[i]!.material = originals[i]!;
      originals.length = 0;
      if (fur.hasOutline) meshes.pop();
    }
  }

  dispose() {
    this.rightMask.dispose();
    for (const m of this.variants.values()) m.dispose();
    this.variants.clear();
  }
}
