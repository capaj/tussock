/// <reference lib="webworker" />
import { work, type Job } from './jobs.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (e: MessageEvent<Job>) => { const { r, transfer } = work(e.data); scope.postMessage({ id: e.data.id, r }, transfer as Transferable[]); };
