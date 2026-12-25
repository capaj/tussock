import { readFileSync, readdirSync } from 'node:fs';
import type { RawShaderMaterial, ShaderMaterialParameters } from 'three';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BoxRenderer } from '../src/render/boxes.ts';
import { Engine, PRESETS } from '../src/render/engine.ts';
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

/** The textures a shader can get to from its main function. Those that are only declared cost nothing. */
function textures(source: string): string[] {
  const code = source.replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), bodies = new Map<string, string>(), seen = new Set<string>();
  const add = (name: string, body: string) => bodies.set(name, `${bodies.get(name) ?? ''} ${body}`);
  for (const [, name, body] of code.matchAll(/^\s*#define\s+(\w+)(.*)$/gm)) add(name!, body!);
  for (let i = 0, depth = 0, from = 0, name = ''; i < code.length; i++) {
    if (code[i] === '{' && !depth++) { name = /(\w+)\s*\([^()]*\)\s*$/.exec(code.slice(from, i))?.[1] ?? ''; from = i; }
    else if (code[i] === '}' && !--depth) { add(name, code.slice(from, i)); from = i + 1; }
  }
  const visit = (name: string) => { if (seen.has(name)) return; seen.add(name); for (const [word] of (bodies.get(name) ?? '').matchAll(/[A-Za-z_]\w*/g)) visit(word); };
  visit('main');
  return [...new Set([...code.matchAll(/\buniform\s+(?:\w+\s+)?[iu]?sampler\w+\s+([^;]+);/g)].flatMap(([, names]) => names!.split(',').map((n) => n.trim())))].filter((n) => seen.has(n));
}

describe('what the shaders ask of a graphics card', () => {
  beforeAll(() => {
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
  });
  afterAll(() => vi.unstubAllGlobals());

  it('is known of every one of them', () => {
    const dir = new URL('../src/render/', import.meta.url), names = readdirSync(dir).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/\b(?:shader|new Pass)\(\s*'([^']+)'/g)].map((m) => m[1]!));
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter((n) => !made.some((m) => m.name === n))).toEqual([]); // make those that are missing above as well
  });

  // Nothing more is certain, and phones, Macs and browsers on Windows have no more. A shader with 17 is not drawn at all there: the land stays black.
  it('is no more than 16 textures', () => {
    const count = new Map(made.flatMap((m) => [[m.name, textures(m.fragmentShader)], [`${m.name}, corners`, textures(m.vertexShader)]] as const));
    expect(count.get('lighting')).toContain('uAlbedo');
    expect(count.get('rain, corners')).toContain('uMeter');
    expect([...count].filter(([, t]) => t.length > 16).map(([name, t]) => `${name}: ${t.length}, ${t.join(' ')}`)).toEqual([]); // put two of them into the channels of one
  });
});
