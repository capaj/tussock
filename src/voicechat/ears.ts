// Runs in the audio thread of the game: every voice comes out at a place of its own, and from there on it is a sound like any other.
import { Flow } from './flow.ts';
import type { ToEars } from './orders.ts';

// what an audio thread offers
declare const sampleRate: number, currentTime: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, kind: new (o?: AudioWorkletNodeOptions) => AudioWorkletProcessor): void;

registerProcessor('ears', class extends AudioWorkletProcessor {
  private readonly flows: Flow[];
  constructor({ numberOfOutputs = 1 }: AudioWorkletNodeOptions = {}) {
    super();
    this.flows = Array.from({ length: numberOfOutputs }, () => new Flow(sampleRate));
    const hear = ({ data: m }: MessageEvent<ToEars>) => {
      if ('port' in m) { m.port.onmessage = hear; return; }
      const f = this.flows[m.seat];
      if (m.n === undefined) f?.clear(); else f?.put(m.n, m.pcm ?? null, !!m.last, now());
    }, now = () => currentTime * 1000;
    this.port.onmessage = (e: MessageEvent<ToEars | 'tell'>) => { if (e.data === 'tell') this.port.postMessage(this.flows.map((f) => ({ need: f.need, ...f.tally }))); else hear(e as MessageEvent<ToEars>); };
  }
  process(_: Float32Array[][], out: Float32Array[][]) {
    const now = currentTime * 1000;
    for (let i = 0; i < out.length; i++) { const to = out[i]![0]; if (to) this.flows[i]!.read(to, now); }
    return true;
  }
});
