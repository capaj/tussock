import * as THREE from 'three';
import type { Eye } from '../render/eyes.ts';
import { Pass } from '../render/gfx.ts';
import { sight } from '../render/sight.ts';

/** three.js draws into what belongs to somebody else as well. Only its types keep quiet about that. */
type Painter = THREE.WebGLRenderer & { setRenderTargetTextures(t: THREE.WebGLRenderTarget, color: WebGLTexture): void; setRenderTargetFramebuffer(t: THREE.WebGLRenderTarget, to: WebGLFramebuffer | null): void };

/** Several looks at every point smooth the edges. There is nothing else in a headset that would. */
const LOOKS = 4;
const RANGE = { depthNear: 0.05, depthFar: 3600 };
/** A browser that has not given less of a picture after being asked for it so many times does not do that. */
const DEAF = 30;
const COPY_FS = /* glsl */ `out vec4 o; uniform sampler2D uFrom; void main() { o = vec4(texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;

/** Alpha-to-coverage on grass and leaves needs multisampling, which plain OVR_multiview2 lacks. */
export function multiviewExtension(gl: WebGL2RenderingContext): OCULUS_multiview | null {
  const ext = (gl.getExtension('OCULUS_multiview') ?? gl.getExtension('OVR_multiview2')) as OCULUS_multiview | null;
  return typeof ext?.framebufferTextureMultisampleMultiviewOVR === 'function' ? ext : null;
}

/** The headset rotates its colour arrays every frame. We keep the same two depth slices until the layer changes size. */
class MultiviewTarget extends THREE.WebGLRenderTarget {
  private readonly gl: WebGL2RenderingContext;
  private readonly buffer: WebGLFramebuffer;
  private readonly slices: WebGLTexture;
  private fresh = true;

  constructor(renderer: Painter, w: number, h: number) {
    // The extension resolves the four samples itself when the framebuffer is unbound.
    super(w, h, { samples: 0 });
    const gl = this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.buffer = gl.createFramebuffer();
    this.slices = gl.createTexture();
    if (!this.buffer || !this.slices) { this.dispose(); throw new Error('Could not allocate the multiview framebuffer'); }
    renderer.setRenderTargetFramebuffer(this, this.buffer);
  }

  attach(state: THREE.WebGLRenderer['state'], ext: OCULUS_multiview, color: WebGLTexture) {
    const { gl } = this, draw = gl.DRAW_FRAMEBUFFER, before = state.getBoundFramebuffer(draw);
    state.bindFramebuffer(draw, this.buffer);
    try {
      ext.framebufferTextureMultisampleMultiviewOVR(draw, gl.COLOR_ATTACHMENT0, color, 0, LOOKS, 0, 2);
      if (this.fresh) {
        state.bindTexture(gl.TEXTURE_2D_ARRAY, this.slices);
        try { gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, this.width, this.height, 2); }
        finally { state.unbindTexture(); }
        ext.framebufferTextureMultisampleMultiviewOVR(draw, gl.DEPTH_ATTACHMENT, this.slices, 0, LOOKS, 0, 2);
        if (gl.checkFramebufferStatus(draw) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Incomplete multiview framebuffer');
        this.fresh = false;
      }
    } finally { state.bindFramebuffer(draw, before); }
  }

  override dispose() {
    this.gl.deleteFramebuffer(this.buffer);
    this.gl.deleteTexture(this.slices);
    super.dispose();
  }
}

/**
 * Where the pictures go that a headset shows. On the headset itself they are drawn right there, and its chip smooths the edges while it has them at hand. A headset on a cable
 * gets them from a picture of our own, because not every browser smooths anything in its.
 */
export class Display {
  /** What each eye sees: where in the common picture, and how far to the sides. Where the eye is, somebody else has to say. */
  readonly each: Eye[] = [];
  target: THREE.WebGLRenderTarget | null = null;
  private readonly renderer: Painter;
  private readonly gl: WebGL2RenderingContext;
  private readonly binding: XRWebGLBinding | null = null;
  private ext: OCULUS_multiview | null = null;
  private direct: XRProjectionLayer | null = null;
  private readonly session: XRSession;
  private readonly layer: XRWebGLLayer | null = null;
  private readonly out = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private copy: Pass | null = null;
  /** How fine the pictures of the headset are themselves, and the ones that take their place as soon as the browser is ready. */
  private made = 1;
  private next: XRProjectionLayer | null = null;
  private deaf = 0;
  private edges = 0;

  constructor(renderer: THREE.WebGLRenderer, session: XRSession, enableMultiview = false) {
    const gl = this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.renderer = renderer as Painter; this.session = session;
    if (session.enabledFeatures?.includes('layers') && typeof XRWebGLBinding !== 'undefined' && 'createProjectionLayer' in XRWebGLBinding.prototype) {
      this.binding = new XRWebGLBinding(session, gl);
      if (enableMultiview) this.ext = multiviewExtension(gl);
      this.direct = this.make(1);
    } else void session.updateRenderState({ ...RANGE, baseLayer: (this.layer = new XRWebGLLayer(session, gl, { antialias: false, depth: false })) });
  }

  /** 0..1: how much less there is at the edges, where nobody looks sharply. Only headsets with a chip of their own can do that. */
  set blunt(k: number) { this.edges = k; const l = this.direct ?? this.layer; if (l && 'fixedFoveation' in l) l.fixedFoveation = k; }

  get multiview() { return this.ext !== null && this.target instanceof MultiviewTarget; }

  private make(fine: number): XRProjectionLayer {
    let layer: XRProjectionLayer | undefined;
    try {
      layer = this.binding!.createProjectionLayer({ textureType: this.ext ? 'texture-array' : 'texture', colorFormat: this.gl.RGBA8, depthFormat: 0, scaleFactor: fine });
      if (this.ext && layer.textureArrayLength !== 2) throw new Error('Expected two slices in the XR projection layer');
      // Coverage from fur and jelly belongs to the game. The compositor always gets an opaque picture, as in COPY_FS.
      layer.blendTextureSourceAlpha = false;
      void this.session.updateRenderState({ ...RANGE, layers: [layer] });
      return layer;
    } catch (e) {
      layer?.destroy();
      if (!this.ext) throw e;
      console.warn('Multiview layer unavailable, using separate eyes', e);
      this.ext = null;
      return this.make(fine);
    }
  }
  /** Return to separate eyes for the rest of this session, even if a resize was already queued. */
  fallback() {
    if (!this.ext) return;
    this.ext = null;
    const pending = this.next;
    this.next = this.make(this.made);
    pending?.destroy();
  }
  /** Not every browser gives less of a picture to whoever asks for it. There the pictures themselves are made smaller, which takes a moment. */
  private shrink(fine: number) {
    const { next, session } = this;
    if (next) {
      if (!session.renderState.layers?.includes(next)) return;
      this.free();
      this.direct!.destroy();
      this.direct = next; this.next = null; this.blunt = this.edges;
    } else if (this.deaf >= DEAF && fine !== this.made) { this.made = fine; this.next = this.make(fine); }
  }

  /** A picture of this size, unless there is one already. */
  private fit(w: number, h: number): THREE.WebGLRenderTarget {
    const old = this.target;
    if (old?.width === w && old.height === h) return old;
    this.free();
    const t = this.target = new THREE.WebGLRenderTarget(w, h, { samples: LOOKS, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      // nobody needs to know afterwards how far away things were
      ...(this.direct ? { depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), resolveDepthBuffer: false, storeMultisampledDepthBuffer: false } : {}) });
    t.texture.colorSpace = THREE.NoColorSpace;
    return t;
  }

  /** The picture for these views begins. `fine`: 0..1, how fine it is to be; whoever asks for less gets less a picture later. */
  begin(views: readonly XRView[], fine: number) {
    if (this.direct) this.shrink(fine);
    const less = this.deaf < DEAF ? fine : 1;
    if (!this.ext) {
      // updateRenderState takes effect at a frame boundary. Never draw a regular shader into the old array.
      if (this.direct?.textureArrayLength === 2) { this.each.length = 0; return; }
      this.views(views, less);
      return;
    }
    try {
      if (views.length !== 2) throw new Error('Multiview needs two views');
      const color = this.views(views, less), a = this.each[0]!, b = this.each[1]!, { textureWidth: w, textureHeight: h } = this.direct!;
      if (!color || a.x !== b.x || a.y !== b.y || a.sight.w !== b.sight.w || a.sight.h !== b.sight.h
        || a.sight.w <= 0 || a.sight.h <= 0 || a.x < 0 || a.y < 0 || a.x + a.sight.w > w || a.y + a.sight.h > h) throw new Error('Multiview needs matching viewports');
      const target = this.target instanceof MultiviewTarget ? this.target : (this.target = new MultiviewTarget(this.renderer, w, h));
      target.attach(this.renderer.state, this.ext, color);
    } catch (e) {
      console.warn('Multiview unavailable, using separate eyes', e);
      this.each.length = 0;
      this.fallback();
    }
  }

  private views(views: readonly XRView[], less: number) {
    const { binding, direct, layer, each } = this;
    let color: WebGLTexture | undefined;
    each.length = views.length;
    views.forEach((v, i) => {
      v.requestViewportScale?.(less);
      let at: XRViewport;
      if (binding && direct) {
        const sub = binding.getViewSubImage(direct, v);
        at = sub.viewport;
        // the headset has several of them and hands out the next one every time
        if (this.ext) {
          if (sub.imageIndex !== i || (i && color !== sub.colorTexture)) throw new Error('Unexpected multiview texture layout');
          color = sub.colorTexture;
        } else if (!i) this.renderer.setRenderTargetTextures(this.fit(direct.textureWidth, direct.textureHeight), sub.colorTexture);
        if (!i && less < 1) this.deaf = at.height > direct.textureHeight * (less + 1) / 2 ? this.deaf + 1 : 0;
      } else { at = layer!.getViewport(v)!; this.fit(layer!.framebufferWidth, layer!.framebufferHeight); }
      const e = (each[i] ??= { sight: sight(), x: 0, y: 0 }), { sight: s } = e, p = v.projectionMatrix;
      e.x = at.x; e.y = at.y; s.w = at.width; s.h = at.height; s.near = RANGE.depthNear;
      s.half.set(1 / p[0]!, 1 / p[5]!); s.mid.set(p[8]! / p[0]!, p[9]! / p[5]!);
    });
    return color;
  }
  /** It is done. */
  end() {
    const { layer, target, out, renderer } = this;
    if (target instanceof MultiviewTarget && renderer.getRenderTarget() === target) this.gl.invalidateFramebuffer(this.gl.DRAW_FRAMEBUFFER, [this.gl.DEPTH_ATTACHMENT]);
    if (!layer || !target) { renderer.setRenderTarget(null); return; }
    out.setSize(layer.framebufferWidth, layer.framebufferHeight);
    renderer.setRenderTargetFramebuffer(out, layer.framebuffer);
    this.copy ??= new Pass('picture for the headset', COPY_FS, { uFrom: { value: null } });
    this.copy.u.uFrom!.value = target.texture;
    this.copy.render(renderer, out);
    renderer.setRenderTarget(null);
  }

  private free() {
    const { target: t } = this;
    if (!t) return;
    // the picture belongs to the headset, and only what was made for it here goes
    if (this.direct && !(t instanceof MultiviewTarget)) this.renderer.setRenderTargetTextures(t, this.gl.createTexture());
    t.dispose();
    this.target = null;
  }
  dispose() { this.free(); this.out.dispose(); this.copy?.mat.dispose(); }
}
