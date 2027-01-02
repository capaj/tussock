import { readFileSync, readdirSync } from 'node:fs';
import type { RawShaderMaterial, ShaderMaterialParameters } from 'three';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Display } from '../src/headset/display.ts';
import { Marks } from '../src/headset/marks.ts';
import { Panel } from '../src/headset/panel.ts';
import { Atmosphere } from '../src/render/atmosphere.ts';
import { BoxRenderer } from '../src/render/boxes.ts';
import { Engine, PRESETS, WIRED, WORN, type FrameInfo, type Quality } from '../src/render/engine.ts';
import { Eyes } from '../src/render/eyes.ts';
import { MARKS } from '../src/render/fur.ts';
import { G } from '../src/render/globals.ts';
import { Multiview } from '../src/render/multiview.ts';
import { Shadows } from '../src/render/shadows.ts';
import { Studio } from '../src/render/studio.ts';
import type { WorkerPool } from '../src/world/pool.ts';
import { World } from '../src/world/world.ts';

/** Every shader that was made, and a graphics card that agrees to everything and does nothing. */
const { made, card } = vi.hoisted(() => {
  const card: object = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : card), apply: () => card, set: () => true });
  return { made: [] as RawShaderMaterial[], card };
});
vi.mock('three', async (original) => {
  const three = await original<typeof THREE>();
  return {
    ...three,
    WebGLRenderer: class { constructor() { return card; } },
    RawShaderMaterial: class extends three.RawShaderMaterial { constructor(o: ShaderMaterialParameters) { super(o); made.push(this); } },
  };
});

/** What a shader is given and can get to from its main function, and how many places of the card each of that takes: four numbers go into one, and what is only declared costs nothing. */
function given(source: string): { name: string; kind: string; takes: number }[] {
  const code = source.replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), bodies = new Map<string, string>(), seen = new Set<string>();
  const add = (name: string, body: string) => bodies.set(name, `${bodies.get(name) ?? ''} ${body}`);
  for (const [, name, body] of code.matchAll(/^\s*#define\s+(\w+)(.*)$/gm)) add(name!, body!);
  for (let i = 0, depth = 0, from = 0, name = ''; i < code.length; i++) {
    if (code[i] === '{' && !depth++) { name = /(\w+)\s*\([^()]*\)\s*$/.exec(code.slice(from, i))?.[1] ?? ''; from = i; }
    else if (code[i] === '}' && !--depth) { add(name, code.slice(from, i)); from = i + 1; }
  }
  const visit = (name: string) => { if (seen.has(name)) return; seen.add(name); for (const [word] of (bodies.get(name) ?? '').matchAll(/[A-Za-z_]\w*/g)) visit(word); };
  visit('main');
  const all = [...code.matchAll(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+([^;]+);/g)].flatMap(([, kind, names]) => names!.split(',').map((n) => { const [, name, many] = /(\w+)(?:\s*\[\s*(\w+)\s*\])?/.exec(n)!; return { name: name!, kind: kind!, takes: (/^mat(\d)/.exec(kind!)?.[1] ?? 1) as number * Number(many ?? 1) }; }));
  return [...new Map(all.map((u) => [u.name, u])).values()].filter((u) => seen.has(u.name));
}
/** How many lines of four numbers a shader hands on from the corners to the middle of its triangles. Small ones move into the gaps that three leave. */
function passes(source: string): number {
  const n = [0, 0, 0, 0, 0];
  for (const [, kind, names] of source.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').matchAll(/\bout\s+(\w+)\s+([^;()]+);/g)) n[Number(/(\d)$/.exec(kind!)?.[1] ?? 1)]! += names!.split(',').length * (kind!.startsWith('mat') ? Number(kind![3]) : 1);
  const [, one, two, three, four] = n as [number, number, number, number, number], pairs = Math.ceil(two / 2);
  return four + three + pairs + Math.max(0, Math.ceil((one - three - (two % 2) * 2) / 4));
}
const textures = (source: string) => given(source).filter((u) => /sampler/.test(u.kind)).map((u) => u.name);

beforeAll(() => {
  vi.stubGlobal('document', { baseURI: 'https://example.org/', createElement: () => ({ getContext: () => card, addEventListener: () => {} }) });
  vi.stubGlobal('Worker', class { postMessage() {} });
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  (G.uNoise as THREE.IUniform).value = { image: { data: new Uint8Array(65536) } };
});
afterAll(() => vi.unstubAllGlobals());

/** The same card, but some of what it is told is heard. */
const heard = (by: Record<string, unknown>) => new Proxy(card, { get: (_, k) => by[k as string] ?? (card as Record<PropertyKey, unknown>)[k] }) as THREE.WebGLRenderer;
/** The game with a world that has no land yet. */
function game(quality: Quality, renderer?: THREE.WebGLRenderer) {
  const engine = new Engine(card as HTMLCanvasElement, quality, renderer);
  engine.wave = new THREE.Texture();
  engine.attach(new World(7, { submit() {} } as unknown as WorkerPool));
  return engine;
}

const looks = (s: THREE.Scene) => (s.children as THREE.Mesh[]).map((o) => o.material as RawShaderMaterial);
/** What shows in a headset instead of everything that there is in the world. */
function twins(engine: Engine): RawShaderMaterial[] {
  const eyes = new Eyes(engine) as unknown as { scenes: () => THREE.Scene[]; twin: (m: THREE.Material) => RawShaderMaterial };
  return eyes.scenes().flatMap(looks).map((m) => eyes.twin(m));
}

describe('what the shaders ask of a graphics card', () => {
  /** What is only drawn in a headset. */
  const worn: RawShaderMaterial[] = [];
  beforeAll(() => {
    const engine = game(PRESETS.ultra), weak = game(WORN, heard({ capabilities: { maxVaryings: 30 } }));
    // these are only made when somebody needs them
    new Studio(engine.renderer);
    BoxRenderer.icons(engine.renderer, [], 8, 1);
    const from = made.length;
    for (const e of [engine, weak]) twins(e);
    const eyes = new Eyes(weak);
    for (const m of weak.view.materials) eyes['wardrobe'](m);
    new Panel(8, 8, 1); new Marks();
    const stereo = new Multiview();
    for (const m of made.slice(from)) {
      if (m.name !== 'light around the head' && m.name !== 'colours for the eyes') stereo.material(m);
    }
    for (const m of [engine.fur.edge.mat, ...looks(weak.fur.bodies)]) stereo.material(m);
    vi.stubGlobal('XRWebGLLayer', class { framebufferWidth = 8; framebufferHeight = 8; getViewport() { return { x: 0, y: 0, width: 8, height: 8 }; } });
    const display = new Display(engine.renderer, { updateRenderState() {} } as unknown as XRSession);
    display.begin([{ projectionMatrix: new Float32Array(16).fill(1) } as unknown as XRView], 1); display.end();
    worn.push(...made.slice(from));
  });

  it('is known of every one of them', () => {
    const names = ['render', 'headset'].map((d) => new URL(`../src/${d}/`, import.meta.url)).flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/\b(?:shader|new Pass)\(\s*'([^']+)'/g)].map((m) => m[1]!)));
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter((n) => !made.some((m) => m.name === n))).toEqual([]); // make those that are missing above as well
  });

  // The pictures of players once stayed empty because the caves had been given a light of the same name.
  it('gives every name only once', () => {
    const twice = (source: string) => { const kinds = new Map<string, Set<string>>(); for (const [, kind, names] of source.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').matchAll(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+([^;]+);/g)) for (const n of names!.split(',')) { const name = /\w+/.exec(n)![0]; kinds.set(name, (kinds.get(name) ?? new Set()).add(kind!)); } return [...kinds].filter(([, k]) => k.size > 1).map(([name]) => name); };
    expect(twice('uniform vec3 uA, uB; uniform float uB;')).toEqual(['uB']);
    expect(made.flatMap((m) => [m.vertexShader, m.fragmentShader].flatMap(twice).map((name) => `${m.name}: ${name}`))).toEqual([]);
  });

  // Nothing more is certain, and phones, Macs and browsers on Windows have no more. A shader with 17 is not drawn at all there: the land stays black.
  it('is no more than 16 textures', () => {
    const count = new Map(made.flatMap((m) => [[m.name, textures(m.fragmentShader)], [`${m.name}, corners`, textures(m.vertexShader)]] as const));
    expect(count.get('lighting')).toContain('uAlbedo');
    expect(count.get('rain, corners')).toContain('uMeter');
    expect([...count].filter(([, t]) => t.length > 16).map(([name, t]) => `${name}: ${t.length}, ${t.join(' ')}`)).toEqual([]); // put two of them into the channels of one
  });

  it('is no more than 15 lines from the corners to the middle of a triangle', () => {
    const count = new Map(made.filter((m) => !worn.includes(m)).map((m) => [m.name, passes(m.vertexShader)]));
    expect(count.get('creature boxes')).toBeGreaterThan(10);
    expect([...count].filter(([, n]) => n > 15)).toEqual([]); // some phones have no more
  });

  it('skips the fullscreen veil at rest and draws it for each visible effect', () => {
    const engine = game(PRESETS.low), eyes = new Eyes(engine), f = engine.post.final.u;
    expect(eyes['needsVeil']()).toBe(false);
    for (const effect of [eyes.shut, eyes.narrow, f.uHurt!]) {
      effect.value = 0.5;
      expect(eyes['needsVeil']()).toBe(true);
      effect.value = 1e-8;
      expect(eyes['needsVeil']()).toBe(false);
    }
    f.uDaze!.value.x = 0.4;
    expect(eyes['needsVeil']()).toBe(true);
    f.uDaze!.value.x = 0;
    f.uFade!.value = 0;
    expect(eyes['needsVeil']()).toBe(true);
    eyes.dispose();
  });

  it('keeps depth samplers compatible when entering, resizing and leaving VR', () => {
    const shadows = new Shadows(512), raw = shadows.u.uShadow, filtered = shadows.compared;
    expect(raw.value).toBe(shadows.atlas.depthTexture);
    expect(filtered.value).toBeNull();
    shadows.dirty.fill(false);
    shadows.compare(true);
    const atlas = shadows.atlas;
    expect(shadows.dirty.every(Boolean)).toBe(true);
    expect(raw.value).toBeNull();
    expect(filtered.value).toBe(atlas.depthTexture);
    expect(filtered.value).toMatchObject({ compareFunction: THREE.LessEqualCompare, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    shadows.compare(true);
    expect(shadows.atlas).toBe(atlas);
    shadows.resize(1024);
    expect(filtered.value).toBe(shadows.atlas.depthTexture);
    expect(filtered.value?.compareFunction).toBe(THREE.LessEqualCompare);
    expect(shadows.u.uShadowTexel.value).toBe(1 / 2048);
    shadows.compare(false);
    expect(filtered.value).toBeNull();
    expect(raw.value).toBe(shadows.atlas.depthTexture);
    expect(raw.value).toMatchObject({ compareFunction: null, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  });

  it('uses filtered shadow comparisons and linear albedo only in the headset', () => {
    for (const m of worn.filter((m) => m.name === 'light around the head' || m.name.startsWith('terrain for two eyes') || m.name.startsWith('water for two eyes'))) {
      expect(given(m.fragmentShader).find((u) => u.name === 'uShadow')?.kind, m.name).toBe('sampler2DShadow');
      expect(m.fragmentShader).not.toContain('texelFetch(uShadow,');
      expect(m.fragmentShader).not.toContain('oAlbedo = vec4(sqrt(');
    }
    expect(made.find((m) => m.name === 'lighting')!.fragmentShader).toContain('uniform sampler2D uShadow;');
    expect(made.find((m) => m.name === 'terrain')!.fragmentShader).toContain('oAlbedo = vec4(sqrt(');
  });

  it('reserves the split terrain and vertex-lit blades for frugal VR and warms all weather variants', () => {
    for (const [quality, limit] of [[WORN, 30], [WORN, 15], [WIRED, 30], [PRESETS.low, 30]] as const) {
      const e = game(quality, heard({ capabilities: { maxVaryings: limit } })), eyes = new Eyes(e);
      const grass = twins(e).filter((m) => m.name === 'grass for two eyes');
      expect(grass.length).toBeGreaterThan(0);
      for (const m of grass) expect(m.vertexShader.includes('lightBlade();')).toBe(quality === WORN);
      const terrain = e.view.materials[0]!, variants = eyes['wardrobe'](terrain);
      if (quality !== WORN || limit < 19) { expect(variants).toHaveLength(1); continue; }
      const [fair, wet, dive, rest] = variants;
      expect(rest!.vertexShader).toContain('if (!odd(w.xyz))');
      expect(rest!.fragmentShader).toContain('whole();');
      for (const m of [fair, wet, dive]) expect(m!.vertexShader).toContain('if (odd(w.xyz))');
      const ground = G.uGround.value.clone(), submerged = G.uSubmerged.value;
      try {
        G.uSubmerged.value = 0;
        G.uGround.value.set(0, 0, 0, 92);
        expect(eyes['twin'](terrain)).toBe(fair);
        G.uGround.value.y = 1;
        expect(eyes['twin'](terrain)).toBe(wet);
        G.uSubmerged.value = 1;
        expect(eyes['twin'](terrain)).toBe(dive);
      } finally { G.uGround.value.copy(ground); G.uSubmerged.value = submerged; }
    }
  });

  it('draws special blocks once per tile and restores the original material on leaving VR', () => {
    const e = game(WORN, heard({ capabilities: { maxVaryings: 30 } })), eyes = new Eyes(e), scene = e.view.solidScene;
    const tile = scene.children[0] as THREE.Mesh, original = tile.material;
    tile.visible = true;
    eyes['take'](scene);
    const stage = eyes['stage'], other = stage.children[1] as THREE.Mesh<THREE.BufferGeometry, RawShaderMaterial>;
    expect(stage.children).toHaveLength(2);
    expect(other.geometry).toBe(tile.geometry);
    expect(other.matrixWorld).toBe(tile.matrixWorld);
    expect(other.material.defines.REST).toBe(1);
    expect(other.material.uniforms.uAt).toBe((tile.material as RawShaderMaterial).uniforms.uAt);
    stage.children.length = 0;
    eyes['take'](scene);
    expect(stage.children[1]).toBe(other);
    eyes.undress();
    expect(tile.material).toBe(original);
  });

  it('anchors grass shadows before the wind bends the blade in both headset paths', () => {
    for (const suffix of [' for two eyes', ' for two eyes multiview']) {
      const blades = worn.filter((m) => m.name === 'grass' + suffix);
      const plants = worn.filter((m) => m.name === 'plants' + suffix && m.defines.GRASS);
      expect(blades.length).toBeGreaterThan(0);
      expect(plants).toHaveLength(4); // tall and dry grass, for a strong chip and for a weak one
      for (const m of [...blades, ...plants]) {
        expect(m.defines).toMatchObject({ GRASS: 1, LEAN: 1 });
        const lighting = m.vertexShader.includes('lightBlade();') ? m.vertexShader : m.fragmentShader;
        expect(lighting).toContain('p = vGrassRest;');
        expect(lighting).toContain('textureLod(uShadow,');
      }
      for (const m of blades) {
        expect(m.vertexShader).toContain('vGrassRest = P +');
        expect(m.vertexShader).toContain('vec3(-rest.z, slope, rest.x)');
      }
      for (const m of plants) expect(m.vertexShader).toMatch(/vGrassRest = p;[^]*p\.xz \+= D;/);
    }
  });

  it('is no more than a headset has', () => {
    const both = ['terrain for two eyes', 'water for two eyes', 'rain for two eyes', 'dome', 'veil', 'panel', 'mark in the world'];
    expect(worn.map((m) => m.name)).toEqual(expect.arrayContaining([...both, ...both.map((name) => `${name} multiview`)]));
    const takes = (source: string) => given(source).reduce((n, u) => n + u.takes, 0), most = (of: (m: RawShaderMaterial) => string) => Math.max(...worn.map((m) => takes(of(m))));
    expect(takes(worn.find((m) => m.name === 'terrain for two eyes')!.fragmentShader)).toBeGreaterThan(150); // the palette alone takes 41
    expect(most((m) => m.vertexShader)).toBeLessThanOrEqual(256);
    expect(most((m) => m.fragmentShader)).toBeLessThanOrEqual(224);
    expect(Math.max(...worn.map((m) => passes(m.vertexShader)))).toBeLessThanOrEqual(30);
    // it reads what it has just drawn only at a high price: then it has to put the whole picture away and fetch it again
    expect(worn.filter((m) => [m.vertexShader, m.fragmentShader].flatMap(textures).some((t) => /^u(Scene|Fluid|Albedo|Normal)/.test(t))).map((m) => m.name).filter((n) => !n.startsWith('cracks for two eyes'))).toEqual([]); // of the cracks in the window a headset draws nothing, it has its own
  });

  // Small turned furniture knobs, dials and rod caps can have collapsed integer UV gradients; unguarded normalize(0) once produced NaNs that dilated into shifting black squares and bled into glass reflections.
  it('guards degenerate loose tangents, half-vectors, and glass TAA reprojection', () => {
    const terrain = made.find((m) => m.name === 'terrain')!.fragmentShader;
    expect(terrain).not.toContain('sign(ex.x * ey.y - ey.x * ex.y)');
    expect(terrain).toContain('float det = ex.x * ey.y - ey.x * ex.y;');
    expect(terrain).toContain('if (nl2 > 1e-12)');
    expect(terrain).toContain('if (tl2 > 1e-12)');

    const light = made.find((m) => m.name === 'lighting')!.fragmentShader;
    expect(light).not.toContain('normalize(L + V)');
    const water = made.find((m) => m.name === 'water')!.fragmentShader;
    expect(water).not.toContain('normalize(uLightDir - dir)');
    expect(water).not.toContain('normalize(L - dir)');
    const leanWater = worn.find((m) => m.name === 'water for two eyes')!.fragmentShader;
    expect(leanWater).not.toContain('normalize(L - dir)');

    const taa = made.find((m) => m.name === 'taa')!.fragmentShader;
    expect(taa).toContain('vec3 sane(vec3 c)');
    expect(taa).toContain('bool trans = near2 < near1;');
    expect(taa).toContain('vec2 huv1 = placed(P1, part1);');
  });
});

// The chip of a headset works out every hidden layer of a coat. Up close that took nearly half of its time, until the layers got a shader of their own there.
describe('coats of fur', () => {
  const lean = (all: RawShaderMaterial[]) => all.filter((m) => m.defines?.FRUGAL).map((m) => m.name);

  it.each(Object.entries({ ...PRESETS, WIRED }))('are not made any simpler for a good graphics card: %s', (_, quality) => {
    const engine = game(quality);
    expect(lean([...looks(engine.fur.gbuffer), ...twins(engine)])).toEqual([]);
    expect(engine.fur.bodies.children).toEqual([]);
  });

  it('are lit at their corners on a headset without a computer', () => {
    const engine = game(WORN), { gbuffer, bodies } = engine.fur, flat = looks(gbuffer), worn = twins(engine), layers = worn.filter((m) => m.defines.FRUGAL);
    expect(new Set(lean(worn))).toEqual(new Set(['fur shells for two eyes', 'held fur for two eyes']));
    for (const m of layers) {
      expect(m.alphaToCoverage).toBe(true);
      expect(m.fragmentShader).toContain('in mediump vec4 vAll'); // that chip is twice as quick with half the digits
      // neither sky nor lamps are looked up point by point
      expect(textures(m.fragmentShader).sort()).toEqual(['uBlue', 'uEyeGrade', 'uNoise', 'uShadow']);
    }
    // below each coat in the world lies something that hides what is behind it, in the same place and with as many layers above it
    const coats = (gbuffer.children as THREE.Mesh[]).filter((o) => (o.material as THREE.Material).name === 'fur shells'), lowest = bodies.children as THREE.Mesh[], count = (o: THREE.Mesh) => o.geometry.index!.count, first = (o: THREE.Mesh) => Math.floor(o.geometry.index!.getX(0) / 384);
    expect(lowest.map((o) => (o.material as RawShaderMaterial).uniforms.uShells)).toEqual(coats.map((o) => (o.material as RawShaderMaterial).uniforms.uShells));
    coats.forEach((o, i) => { const layer = (o.material as RawShaderMaterial).uniforms.uShells!.value as number; expect([count(o) / count(lowest[i]!), first(lowest[i]!)]).toEqual([layer + 1, layer]); });
    expect(looks(bodies).every((m) => !m.colorWrite && m.depthWrite && m.depthTest)).toBe(true);
    // those without wool and pattern have a shader to themselves
    expect(flat.filter((m) => m.defines.PLAIN).length).toBe(coats.length / 2);
  });

  it('go with the quality they were made for', () => {
    const engine = game(PRESETS.low), gone = new Set<THREE.Material>();
    engine.setQuality(WORN);
    const old = [...looks(engine.fur.gbuffer), ...looks(engine.fur.bodies)];
    expect(lean(old).length).toBeGreaterThan(0);
    for (const m of old) m.addEventListener('dispose', () => gone.add(m));
    engine.setQuality(WIRED);
    expect(old.filter((m) => !gone.has(m)).map((m) => m.name)).toEqual([]);
    expect(engine.fur.bodies.children).toEqual([]);
  });

  // only the cells next to a point are searched for a speckle, and of those only the ones behind an edge that is close
  it('show every speckle whole', () => {
    const [, low, high] = /near = ivec3\(lessThan\(a, vec3\(([\d.]+)\)\)\) \+ ivec3\(greaterThan\(a, vec3\(([\d.]+)\)\)\)/.exec(MARKS)!.map(Number), [, size, more, from, spread] = /smoothstep\(0\.0, [\d.]+, ([\d.]+) \+ ([\d.]+) \* w\.w - length\(id \+ o \+ ([\d.]+) \+ w\.xyz \* ([\d.]+) - g\)\)/.exec(MARKS)!.map(Number), widest = size! + more!;
    expect(from! + spread! + widest - 1).toBeLessThan(low!); // from the left
    expect(from! - widest).toBeGreaterThan(high! - 1); // from the right
  });
});

// Making one takes a weak chip up to a tenth of a second. The first butterfly once made the picture stand still, and so did the first drop of rain, the first rope and the first mirror.
describe('the shaders of the game', () => {
  const like = (m: THREE.Material) => { const { name, vertexShader, fragmentShader, defines } = m as RawShaderMaterial; return JSON.stringify([name, defines ?? {}, vertexShader, fragmentShader]); }, said = (l: string) => JSON.parse(l).slice(0, 2).map((x: unknown) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');

  it.each(['lowest', 'low', 'medium', 'high', 'ultra'] as const)('are all known before the world is shown: %s', (tier) => {
    const from = made.length, engine = game(PRESETS[tier]), { acts, always } = engine.repertoire, known = new Set([...acts.map((a) => a.look), ...always].map(like));
    // drawn once while everything loads, or not at all where there is no haze in the light
    const never = ['transmittance', 'multiscatter', 'cloud detail', ...(PRESETS[tier].vol ? [] : ['volumetrics'])];
    expect(made.length - from).toBeGreaterThan(50);
    expect([...new Set(made.slice(from).filter((m) => !never.includes(m.name)).map(like))].filter((l) => !known.has(l)).map(said)).toEqual([]); // put it into one of the scenes that Engine.repertoire looks through
    // and by the time of the first picture all of them have something to draw
    const f = { dt: 0, now: 0, eye: new THREE.Vector3(), origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), planes: new Float64Array(24), view: engine.view, renderer: engine.renderer, mirrors: [] } as unknown as FrameInfo;
    engine.fur.collect = () => {};
    engine.deferred.resize(8, 8);
    for (const l of engine.layers) l.update?.(f);
    const reads = (m: THREE.Material) => [...(m as RawShaderMaterial).vertexShader.matchAll(/^\s*in\s+\w+\s+([^;]+);/gm)].flatMap(([, names]) => names!.split(',').map((n) => n.trim()));
    expect(acts.flatMap(({ look, mesh: { geometry } }) => reads(look).filter((a) => !(a in geometry.attributes)).map((a) => `${look.name}: ${a}`))).toEqual([]);
  });

  it('stay when the quality changes', () => {
    const gone = new Set<THREE.Material>(), asked: { looks: THREE.Material[]; gone: number }[] = [];
    const compile = (s: THREE.Scene) => { asked.push({ looks: (s.children as THREE.Mesh[]).map((o) => o.material as THREE.Material), gone: gone.size }); };
    const engine = game(PRESETS.high, heard({ compile }));
    engine.rehearse();
    const old = engine.repertoire.acts.map((a) => a.look);
    for (const m of old) m.addEventListener('dispose', () => gone.add(m));
    engine.setQuality(PRESETS.low);
    const now = engine.repertoire.acts.map((a) => a.look);
    // a shader is thrown away with the last one that uses it, so the new ones have to be there before the old ones go
    expect(asked.map((a) => a.gone)).toEqual([0, 0]);
    expect(asked[1]!.looks).toEqual(expect.arrayContaining(now));
    // and nothing stays behind
    expect(gone.size).toBeGreaterThan(20);
    expect(old.filter((m) => !now.includes(m) && !gone.has(m)).map((m) => m.name)).toEqual([]);
    expect(now.filter((m) => gone.has(m)).map((m) => m.name)).toEqual([]);
  });
});

// All of them at once take a weak chip half a second. Every start once drew them three times: twice the same, and once for nobody.
describe('the clouds', () => {
  it('are drawn once for the first picture, and from then on a little at a time', () => {
    let into!: THREE.WebGLRenderTarget, drawn: { on: THREE.Texture; rows: number }[] = [];
    const render = (s: THREE.Scene) => { if (((s.children[0] as THREE.Mesh).material as THREE.Material).name === 'clouds') drawn.push({ on: into.texture, rows: into.scissorTest ? into.scissor.w : into.height }); };
    const r = heard({ render, setRenderTarget: (t: THREE.WebGLRenderTarget) => { into = t; } }), sky = new Atmosphere(r, 7, 256), eye = new THREE.Vector3(0, 70, 0);
    const picture = () => { drawn = []; sky.setTime(0.45); sky.update(r, 0.02, eye, eye); return drawn; }, shown = () => { const { uCloudA: a, uCloudB: b, uCloudMix: mix } = sky.u; return [a.value, b.value, mix.value]; };
    sky.thrift = true;
    const [whole, band, ...more] = picture(), first = whole!.on;
    expect([whole!.rows, more]).toEqual([64, []]);
    expect(band!.rows).toBeLessThan(16);
    expect(shown()).toEqual([first, first, 1]);
    // nobody sees the next ones before they are finished
    for (let rows = band!.rows; rows < 64;) {
      expect(shown()).toEqual([first, first, 1]);
      const now = picture();
      expect([now.length, now[0]!.on]).toEqual([1, band!.on]);
      rows += now[0]!.rows;
    }
    expect(shown().slice(0, 2)).toEqual([first, band!.on]);
    expect(shown()[2]).toBe(0);
    expect(picture()[0]!.on).not.toBe(band!.on);
    expect(shown()[2]).toBeGreaterThan(0);
  });
});
