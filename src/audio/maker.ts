/// <reference lib="webworker" />
import { made } from './making.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = ({ data: name }: MessageEvent<string>) => { const w = made(name); scope.postMessage(w, w ? [w.buffer] : []); };
