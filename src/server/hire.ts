import { Worker } from 'node:worker_threads';
import type { Helper } from '../world/pool.ts';

/** A worker for the server, shaped like the ones in a browser. */
export function hire(file: string | URL = new URL('./worker.ts', import.meta.url)): Helper {
  const w = new Worker(file), h: Helper = { onmessage: null, onerror: null, postMessage: (m, transfer) => w.postMessage(m, transfer as ArrayBuffer[]), terminate: () => w.terminate() };
  w.on('message', (data) => h.onmessage?.({ data }));
  w.on('error', (e: Error) => h.onerror?.(e));
  return h;
}
