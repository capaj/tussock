import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/render/engine.ts';
import { shader } from '../src/render/gfx.ts';
import { G } from '../src/render/globals.ts';
import { Multiview } from '../src/render/multiview.ts';
import { lens, sight } from '../src/render/sight.ts';

describe('the single-pass headset renderer', () => {
  it('uses the two asymmetric projections, camera rays and eye-relative lights in one draw', () => {
    const stereo = new Multiview(), stage = new THREE.Scene(), camera = new THREE.Camera(), to = new THREE.WebGLRenderTarget();
    const pos = new THREE.Vector3(501, 70, 90), origin = new THREE.Vector3(480, 0, 80);
    const each = [-1, 1].map((side) => {
      const s = sight();
      s.eye.copy(pos).addScaledVector(s.right, 0.032 * side);
      s.half.set(1.1, 1.2 + 0.1 * side); s.mid.set(0.12 * side, -0.07);
      s.w = 1600; s.h = 1800;
      return { x: 0, y: 0, sight: s };
    });
    const m = shader('test', 'uniform vec3 uRayF, uRayR, uRayU; uniform float uPix; void main() { gl_Position = uViewProj * vec4(uCam + uRayF, 1.0); }',
      'uniform vec3 uTorchAt, uBox; uniform vec4 uLampAt[6]; uniform vec3 uEyeF; out vec4 o; void main() { int i = 0; o = vec4(uLampAt[i].xyz + uTorchAt + uEyeF, 1.0); }',
      {}, { alphaToCoverage: true, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    stage.add(mesh);
    const torch = G.uTorchAt.value.clone(), lamp = G.uLampAt.value[0]!.clone();
    const variant = stereo.material(m);
    expect(variant.vertexShader).toContain('layout(num_views = 2) in;');
    expect(variant.vertexShader).toContain('uniform vec3 uRayF[2], uRayR[2], uRayU[2]');
    expect(variant.fragmentShader).toContain('uniform vec3 uTorchAt[2], uBox;');
    expect(variant.fragmentShader).toContain('uLampAt[i].xyz + uEyeShift[gl_ViewID_OVR]');
    expect(variant).toMatchObject({ transparent: true, alphaToCoverage: true, depthWrite: false });
    // The panels and controller marks can acquire a different uniform after warmup.
    m.uniforms.uHeldAt = { value: pos };
    expect(variant.uniforms.uHeldAt).toBe(m.uniforms.uHeldAt);
    const renderer = { setRenderTarget: vi.fn(), render: vi.fn(() => {
      expect(mesh.material).toBe(variant);
      const u = mesh.material.uniforms;
      each.forEach(({ sight: s }, i) => {
        const cam = s.eye.clone().sub(origin);
        const vp = lens(s, true).multiply(new THREE.Matrix4().makeTranslation(-cam.x, -cam.y, -cam.z));
        expect(u.uViewProj!.value[i]).toEqual(vp);
        expect(u.uInvViewProj!.value[i]).toEqual(vp.clone().invert());
        expect(u.uCam!.value[i]).toEqual(cam);
        expect(u.uEyeF!.value[i]).toEqual(new THREE.Vector3(s.mid.x, s.mid.y, -1));
        expect(u.uEyeR!.value[i]).toEqual(new THREE.Vector3(s.half.x, 0, 0));
        expect(u.uPix!.value[i]).toBeCloseTo(2 * s.half.y / s.h, 7);
        expect(u.uTorchAt!.value[i]).toEqual(torch.clone().add(pos.clone().sub(s.eye)));
      });
    }) };
    const e = { renderer, origin, cam: { pos }, fur: { hasOutline: false }, aim: Engine.prototype.aim, deferred: { proj: new THREE.Vector2() } } as unknown as Engine;
    stereo.render(e, each, stage, camera, to);
    expect(renderer.render).toHaveBeenCalledExactlyOnceWith(stage, camera);
    expect(renderer.setRenderTarget).toHaveBeenCalledExactlyOnceWith(to);
    expect(G.uTorchAt.value).toEqual(torch);
    expect(G.uLampAt.value[0]).toEqual(lamp);
    expect(mesh.material).toBe(m);
    expect(m.vertexShader).not.toContain('gl_ViewID_OVR');
    renderer.render.mockImplementation(() => { throw new Error('interrupted draw'); });
    expect(() => stereo.render(e, each, stage, camera, to)).toThrow('interrupted draw');
    expect(mesh.material).toBe(m);
    stereo.dispose();
  });
});
