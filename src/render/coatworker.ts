/// <reference lib="webworker" />
import wasm from './coat.wasm?url';
import { HEAD, PICTURE, RECORD, type FromCoats, type ToCoats } from './coatwire.ts';

/** What native/src/lib.rs exports. */
interface Solver { memory: WebAssembly.Memory; create(): number; input(s: number): number; output(s: number): number; noise(s: number): number; advance(s: number, boxes: number): number }

const scope = self as unknown as DedicatedWorkerGlobalScope;
let solver: Solver, stage = 0;

scope.onmessage = async (e: MessageEvent<ToCoats>) => {
  const m = e.data;
  if ('noise' in m) {
    const { instance } = await WebAssembly.instantiate(await (await fetch(wasm)).arrayBuffer(), {});
    solver = instance.exports as unknown as Solver;
    stage = solver.create();
    new Uint8Array(solver.memory.buffer, solver.noise(stage), m.noise.length).set(m.noise);
    scope.postMessage({ ready: true } satisfies FromCoats);
    return;
  }
  const t = performance.now(), size = HEAD + RECORD * m.boxes;
  new Float32Array(solver.memory.buffer, solver.input(stage), size).set(m.input.subarray(0, size));
  const nodes = solver.advance(stage, m.boxes);
  m.pictures.set(new Uint16Array(solver.memory.buffer, solver.output(stage), PICTURE * m.boxes));
  scope.postMessage({ ...m, nodes, ms: performance.now() - t } satisfies FromCoats, [m.input.buffer, m.pictures.buffer]);
};
