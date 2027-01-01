import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Display } from '../src/headset/display.ts';

type Layer = { textureWidth: number; textureHeight: number; textureArrayLength: number; blendTextureSourceAlpha: boolean; fixedFoveation: number; destroy: () => void };

/** A headset which hands out another colour texture every frame and only applies a layer change at a frame boundary. */
function headset(options: { enable?: boolean; plain?: boolean; reject?: boolean } = {}) {
  const attach = vi.fn(), depth = { local: true }, framebuffer = { eyes: true }, before = { previous: true };
  const gl = {
    DRAW_FRAMEBUFFER: 1, COLOR_ATTACHMENT0: 2, DEPTH_ATTACHMENT: 3, TEXTURE_2D_ARRAY: 4, DEPTH_COMPONENT24: 5, FRAMEBUFFER_COMPLETE: 6, RGBA8: 7,
    getExtension: (name: string) => options.plain ? name === 'OVR_multiview2' ? { framebufferTextureMultiviewOVR: vi.fn() } : null : { framebufferTextureMultisampleMultiviewOVR: attach },
    createFramebuffer: () => framebuffer, createTexture: () => depth, texStorage3D: vi.fn(), deleteFramebuffer: vi.fn(), deleteTexture: vi.fn(),
    checkFramebufferStatus: vi.fn(() => 6), invalidateFramebuffer: vi.fn(),
  };
  const state = { bindFramebuffer: vi.fn(), getBoundFramebuffer: () => before, bindTexture: vi.fn(), unbindTexture: vi.fn() };
  const renderer = { getContext: () => gl, state, setRenderTargetFramebuffer: vi.fn(), setRenderTargetTextures: vi.fn(), setRenderTarget: vi.fn(), getRenderTarget: (): unknown => display.target };
  const session = {
    enabledFeatures: ['layers'], renderState: { layers: [] as Layer[] }, pending: [] as Layer[],
    updateRenderState({ layers }: { layers: Layer[] }) { this.pending = layers; },
    advance() { this.renderState.layers = this.pending; return this.pending[0]!; },
  };
  const swap = { color: { frame: 1 }, offset: 0, index: 1 };
  const views = [0, 1].map((i) => ({ index: i, requestViewportScale: vi.fn(), projectionMatrix: [1, 0, 0, 0, 0, 2, 0, 0, i - 0.5, 0] })) as unknown as XRView[];
  vi.stubGlobal('XRWebGLBinding', class {
    createProjectionLayer({ textureType, scaleFactor }: XRProjectionLayerInit) {
      const both = textureType === 'texture-array';
      if (both && options.reject) throw new Error('Unsupported texture type');
      return { textureWidth: (both ? 100 : 200) * scaleFactor!, textureHeight: 120 * scaleFactor!, textureArrayLength: both ? 2 : 1, blendTextureSourceAlpha: true, fixedFoveation: 0, destroy: vi.fn() };
    }
    getViewSubImage(layer: Layer, { index }: { index: number }) {
      const both = layer.textureArrayLength === 2, width = layer.textureWidth / (both ? 1 : 2);
      return { colorTexture: swap.color, imageIndex: index && swap.index, viewport: { x: index * (both ? swap.offset : width), y: 0, width, height: layer.textureHeight } };
    }
  });
  const display = new Display(renderer as unknown as THREE.WebGLRenderer, session as unknown as XRSession, options.enable ?? true);
  return { display, session, layer: session.advance(), views, renderer, gl, swap, attach, framebuffer, depth, before };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a multiview display', () => {
  it('uses the compositor colour array, local depth and four samples per eye across successive frames', () => {
    const { display, layer, views, renderer, gl, swap, attach, framebuffer, depth, before } = headset();
    expect(layer.textureArrayLength).toBe(2);
    expect(layer.blendTextureSourceAlpha).toBe(false);
    display.begin(views, 1);
    expect(display.multiview).toBe(true);
    expect(display.each.map((e) => e.sight.mid.x)).toEqual([-0.5, 0.5]);
    expect(display.target).toMatchObject({ width: 100, height: 120, samples: 0 });
    expect(renderer.setRenderTargetFramebuffer).toHaveBeenCalledWith(display.target, framebuffer);
    expect(renderer.setRenderTargetTextures).not.toHaveBeenCalled();
    expect(gl.texStorage3D).toHaveBeenCalledWith(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, 100, 120, 2);
    expect(attach).toHaveBeenCalledWith(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, swap.color, 0, 4, 0, 2);
    expect(attach).toHaveBeenCalledWith(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, depth, 0, 4, 0, 2);
    expect(renderer.state.bindFramebuffer).toHaveBeenLastCalledWith(gl.DRAW_FRAMEBUFFER, before);
    display.end();
    expect(gl.invalidateFramebuffer).toHaveBeenCalledWith(gl.DRAW_FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    swap.color = { frame: 2 };
    display.begin(views, 1);
    expect(attach).toHaveBeenLastCalledWith(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, swap.color, 0, 4, 0, 2);
    expect(gl.texStorage3D).toHaveBeenCalledOnce();
    display.end();
    display.dispose();
    expect(gl.deleteTexture).toHaveBeenCalledExactlyOnceWith(depth);
    expect(gl.deleteFramebuffer).toHaveBeenCalledExactlyOnceWith(framebuffer);
  });

  it.each([{ enable: false }, { plain: true }, { reject: true }])('keeps the original antialiased path for %o', (options) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { display, layer, views, renderer, swap } = headset(options);
    display.begin(views, 1);
    expect(layer.textureArrayLength).toBe(1);
    expect(layer.blendTextureSourceAlpha).toBe(false);
    expect(display.multiview).toBe(false);
    expect(display.each.map((e) => e.x)).toEqual([0, 100]);
    expect(display.target!.samples).toBe(4);
    expect(renderer.setRenderTargetTextures).toHaveBeenCalledWith(display.target, swap.color);
  });

  it.each(['incomplete framebuffer', 'different viewports', 'wrong slice', 'one view', 'shader failure'])('falls back at a frame boundary on %s', (failure) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { display, layer, session, views, gl, swap, renderer } = headset();
    if (failure === 'incomplete framebuffer') gl.checkFramebufferStatus.mockReturnValue(0);
    if (failure === 'different viewports') swap.offset = 1;
    if (failure === 'wrong slice') swap.index = 0;
    display.begin(failure === 'one view' ? views.slice(0, 1) : views, 1);
    if (failure === 'shader failure') display.fallback();
    else expect(display.each).toHaveLength(0);
    display.begin(views, 1); // old array is still active
    expect(display.each).toHaveLength(0);
    expect(renderer.setRenderTargetTextures).not.toHaveBeenCalled();
    expect(layer.destroy).not.toHaveBeenCalled();
    expect(session.advance().textureArrayLength).toBe(1);
    display.begin(views, 1);
    expect(layer.destroy).toHaveBeenCalledOnce();
    expect(display.multiview).toBe(false);
    expect(display.each.map((e) => e.x)).toEqual([0, 100]);
    expect(display.target!.samples).toBe(4);
  });

  it('replaces both depth slices and preserves foveation when the headset ignores viewport scaling', () => {
    const { display, layer, session, views, gl } = headset();
    display.blunt = 0.7;
    for (let i = 0; i < 31; i++) display.begin(views, 0.8);
    expect(layer.destroy).not.toHaveBeenCalled();
    expect(display.target!.width).toBe(100);
    const next = session.advance();
    display.begin(views, 0.8);
    expect(display.multiview).toBe(true);
    expect(next.fixedFoveation).toBe(0.7);
    expect(display.target!.width).toBe(80);
    expect(layer.destroy).toHaveBeenCalledOnce();
    expect(gl.deleteTexture).toHaveBeenCalledOnce();
    expect(gl.texStorage3D).toHaveBeenLastCalledWith(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, 80, 96, 2);
  });

  it('can fall back while another array layer is being made', () => {
    const { display, session, views } = headset();
    for (let i = 0; i < 31; i++) display.begin(views, 0.8);
    const pending = session.pending[0]!;
    display.fallback();
    expect(pending.destroy).toHaveBeenCalledOnce();
    expect(session.advance().textureArrayLength).toBe(1);
    display.begin(views, 0.8);
    expect(display.multiview).toBe(false);
    expect(display.each.map((e) => e.sight.w)).toEqual([80, 80]);
  });
});
