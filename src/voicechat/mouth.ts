// Runs in the audio thread of the microphone: cuts what it hears into pieces of 20 ms and passes them on to the worker.
import { FRAME, RATE } from './packet.ts';
import { Resampler } from './rate.ts';

// what an audio thread offers
declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, kind: new () => AudioWorkletProcessor): void;

registerProcessor('mouth', class extends AudioWorkletProcessor {
  private to: MessagePort | null = null;
  private readonly pieces = new Resampler(sampleRate, RATE, FRAME);
  constructor() { super(); this.port.onmessage = ({ data }: MessageEvent<MessagePort | null>) => { this.to = data; }; }
  process([input]: Float32Array[][]) {
    const sound = input?.[0], { to } = this;
    if (sound && to) this.pieces.put(sound, (p) => to.postMessage(p, [p.buffer]));
    return true;
  }
});
