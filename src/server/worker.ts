import { parentPort } from 'node:worker_threads';
import { work, type Job } from '../world/jobs.ts';

parentPort!.on('message', (j: Job) => { const { r, transfer } = work(j); parentPort!.postMessage({ id: j.id, r }, transfer as ArrayBuffer[]); });
