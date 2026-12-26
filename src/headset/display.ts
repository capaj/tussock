import * as THREE from 'three';
import type { Eye } from '../render/eyes.ts';
import { Pass } from '../render/gfx.ts';
import { sight } from '../render/sight.ts';

/** three.js draws into what belongs to somebody else as well. Only its types keep quiet about that. */
type Painter = THREE.WebGLRenderer & { setRenderTargetTextures(t: THREE.WebGLRenderTarget, color: WebGLTexture): void; setRenderTargetFramebuffer(t: THREE.WebGLRenderTarget, to: WebGLFramebuffer | null): void };

/** Several looks at every point smooth the edges. There is nothing else in a headset that would. */
const LOOKS = 4;
/** A browser that has not given less of a picture after being asked for it so many times does not do that. */
const DEAF = 30;
const COPY_FS = /* glsl */ `out vec4 o; uniform sampler2D uFrom; void main() { o = vec4(texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;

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

  constructor(renderer: THREE.WebGLRenderer, session: XRSession) {
    const gl = this.gl = renderer.getContext() as WebGL2RenderingContext, state = { depthNear: 0.05, depthFar: 3600 };
    this.renderer = renderer as Painter; this.session = session;
    if (session.enabledFeatures?.includes('layers') && typeof XRWebGLBinding !== 'undefined' && 'createProjectionLayer' in XRWebGLBinding.prototype) {
      this.binding = new XRWebGLBinding(session, gl);
      this.direct = this.make(1);
      void session.updateRenderState({ ...state, layers: [this.direct] });
    } else void session.updateRenderState({ ...state, baseLayer: (this.layer = new XRWebGLLayer(session, gl, { antialias: false, depth: false })) });
  }

  /** 0..1: how much less there is at the edges, where nobody looks sharply. Only headsets with a chip of their own can do that. */
  set blunt(k: number) { this.edges = k; const l = this.direct ?? this.layer; if (l && 'fixedFoveation' in l) l.fixedFoveation = k; }

  private make(fine: number) { return this.binding!.createProjectionLayer({ textureType: 'texture', colorFormat: this.gl.RGBA8, depthFormat: 0, scaleFactor: fine }); }
  /** Not every browser gives less of a picture to whoever asks for it. There the pictures themselves are made smaller, which takes a moment. */
  private shrink(fine: number) {
    const { next, session } = this;
    if (next) {
      if (!session.renderState.layers?.includes(next)) return;
      this.direct!.destroy();
      this.direct = next; this.next = null; this.blunt = this.edges;
    } else if (this.deaf >= DEAF && fine !== this.made) { this.made = fine; this.next = this.make(fine); void session.updateRenderState({ layers: [this.next] }); }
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
    const { binding, direct, layer, each } = this, less = this.deaf < DEAF ? fine : 1;
    each.length = views.length;
    views.forEach((v, i) => {
      v.requestViewportScale?.(less);
      let at: XRViewport;
      if (binding && direct) {
        const sub = binding.getViewSubImage(direct, v);
        at = sub.viewport;
        // the headset has several of them and hands out the next one every time
        if (!i) this.renderer.setRenderTargetTextures(this.fit(direct.textureWidth, direct.textureHeight), sub.colorTexture);
        if (!i && less < 1) this.deaf = at.height > direct.textureHeight * (less + 1) / 2 ? this.deaf + 1 : 0;
      } else { at = layer!.getViewport(v)!; this.fit(layer!.framebufferWidth, layer!.framebufferHeight); }
      const e = (each[i] ??= { sight: sight(), x: 0, y: 0 }), { sight: s } = e, p = v.projectionMatrix;
      e.x = at.x; e.y = at.y; s.w = at.width; s.h = at.height; s.near = 0.05;
      s.half.set(1 / p[0]!, 1 / p[5]!); s.mid.set(p[8]! / p[0]!, p[9]! / p[5]!);
    });
  }
  /** It is done. */
  end() {
    const { layer, target, out, renderer } = this;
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
    if (this.direct) this.renderer.setRenderTargetTextures(t, this.gl.createTexture());
    t.dispose();
    this.target = null;
  }
  dispose() { this.free(); this.out.dispose(); this.copy?.mat.dispose(); }
}
