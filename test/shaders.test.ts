import { readFileSync, readdirSync } from 'node:fs';
import type { RawShaderMaterial, ShaderMaterialParameters } from 'three';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Display } from '../src/headset/display.ts';
import { Marks } from '../src/headset/marks.ts';
import { Panel } from '../src/headset/panel.ts';
import { BoxRenderer } from '../src/render/boxes.ts';
import { Engine, PRESETS } from '../src/render/engine.ts';
import { Eyes } from '../src/render/eyes.ts';
import { G } from '../src/render/globals.ts';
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

describe('what the shaders ask of a graphics card', () => {
  /** What is only drawn in a headset. */
  const worn: RawShaderMaterial[] = [];
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => card, addEventListener: () => {} }) });
    vi.stubGlobal('Worker', class { postMessage() {} });
    vi.stubGlobal('ImageData', class {});
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    (G.uNoise as THREE.IUniform).value = { image: { data: new Uint8Array(65536) } };
    const engine = new Engine(card as HTMLCanvasElement, PRESETS.ultra);
    engine.wave = new THREE.Texture();
    engine.attach(new World(7, { submit() {} } as unknown as WorkerPool));
    // these are only made when somebody needs them
    (engine.mirrors as unknown as { make: (no: number) => unknown }).make(0);
    new Studio(engine.renderer);
    BoxRenderer.icons(engine.renderer, [], 8, 1);
    const from = made.length, eyes = new Eyes(engine) as unknown as { scenes: () => THREE.Scene[]; twin: (m: THREE.Material) => unknown };
    // there is no land here yet that would be made of these
    for (const m of [...eyes.scenes().flatMap((s) => (s.children as THREE.Mesh[]).map((o) => o.material as THREE.Material)), ...made.filter((m) => /terrain$|^water$/.test(m.name))]) eyes.twin(m);
    new Panel(8, 8, 1); new Marks();
    vi.stubGlobal('XRWebGLLayer', class { framebufferWidth = 8; framebufferHeight = 8; getViewport() { return { x: 0, y: 0, width: 8, height: 8 }; } });
    const display = new Display(engine.renderer, { updateRenderState() {} } as unknown as XRSession);
    display.begin([{ projectionMatrix: new Float32Array(16).fill(1) } as unknown as XRView], 1); display.end();
    worn.push(...made.slice(from));
  });
  afterAll(() => vi.unstubAllGlobals());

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

  it('is no more than a headset has', () => {
    expect(worn.map((m) => m.name)).toEqual(expect.arrayContaining(['terrain for two eyes', 'water for two eyes', 'rain for two eyes', 'dome', 'veil', 'panel', 'mark in the world']));
    const takes = (source: string) => given(source).reduce((n, u) => n + u.takes, 0), most = (of: (m: RawShaderMaterial) => string) => Math.max(...worn.map((m) => takes(of(m))));
    expect(takes(worn.find((m) => m.name === 'terrain for two eyes')!.fragmentShader)).toBeGreaterThan(150); // the palette alone takes 41
    expect(most((m) => m.vertexShader)).toBeLessThanOrEqual(256);
    expect(most((m) => m.fragmentShader)).toBeLessThanOrEqual(224);
    expect(Math.max(...worn.map((m) => passes(m.vertexShader)))).toBeLessThanOrEqual(30);
    // it reads what it has just drawn only at a high price: then it has to put the whole picture away and fetch it again
    expect(worn.filter((m) => [m.vertexShader, m.fragmentShader].flatMap(textures).some((t) => /^u(Scene|Fluid|Albedo|Normal)/.test(t))).map((m) => m.name).filter((n) => n !== 'cracks for two eyes')).toEqual([]); // of the cracks in the window a headset draws nothing, it has its own
  });
});
