// Lazily loaded only when the user wants to dictate feedback: manages local microphone capture and the transcription worker.
import earUrl from './ear.ts?worker&url';
import type { FromTranscriber, ToTranscriber } from './transcribe.ts';

/** Whisper expects 16 kHz mono PCM. */
export const TARGET_RATE = 16000;
/** Stop automatically after two minutes so a forgotten microphone cannot run forever. */
export const MAX_SECONDS = 120;

const SILENCE_ONLY = /^(?:\[[^\]]*\]|\([^)]*\)|♪|\s|[.,!?…-])+$/u;

/** Cleans Whisper output and rejects pure silence markers like "[BLANK_AUDIO]". */
export function cleanTranscript(raw: string): string {
  const text = raw
    .replace(/\[(?:BLANK_AUDIO|SILENCE|NOISE|INAUDIBLE|MUSIC|APPLAUSE|LAUGHTER)\]/gi, ' ')
    .replace(/\((?:silence|inaudible|music|applause|laughter|blank audio)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || SILENCE_ONLY.test(text)) return '';
  return text;
}

/** Appends a dictated phrase to existing textarea content while respecting the character limit. */
export function appendTranscript(existing: string, added: string, maxLength: number): string {
  const clean = added.trim();
  if (!clean) return existing;
  if (!existing.trim()) return clean.slice(0, maxLength);
  const sep = /\s$/.test(existing) ? '' : ' ';
  return `${existing}${sep}${clean}`.slice(0, maxLength);
}

/** Joins recorded PCM chunks into a single Float32Array. */
export function mergeChunks(chunks: readonly Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** Box-averaged downsampling (or linear resampling) to 16 kHz for browsers without OfflineAudioContext. */
export function resampleLinear(samples: Float32Array, fromRate: number, toRate = TARGET_RATE): Float32Array {
  if (!samples.length || fromRate <= 0 || fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const length = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(length);
  if (ratio > 1) {
    for (let i = 0; i < length; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j]!;
      out[i] = sum / (end - start);
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(samples.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Uses the browser's native resampler when available, falling back to resampleLinear. */
export async function resampleTo16k(samples: Float32Array, fromRate: number): Promise<Float32Array> {
  if (!samples.length || fromRate === TARGET_RATE) return samples;
  if (typeof OfflineAudioContext === 'function') {
    try {
      const targetLen = Math.max(1, Math.ceil((samples.length * TARGET_RATE) / fromRate));
      const offline = new OfflineAudioContext(1, targetLen, TARGET_RATE);
      const buffer = offline.createBuffer(1, samples.length, fromRate);
      buffer.copyToChannel(new Float32Array(samples), 0);
      const src = offline.createBufferSource();
      src.buffer = buffer;
      src.connect(offline.destination);
      src.start();
      const rendered = await offline.startRendering();
      return rendered.getChannelData(0).slice();
    } catch { /* fall through to pure JS resampler */ }
  }
  return resampleLinear(samples, fromRate, TARGET_RATE);
}

/** True when the recording is long and loud enough to contain actual speech rather than dead silence. */
export function hasSpeech(samples: Float32Array, rate = TARGET_RATE): boolean {
  if (samples.length < rate * 0.2) return false;
  let peak = 0;
  let energy = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]!);
    if (v > peak) peak = v;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / samples.length);
  return peak >= 0.008 && rms >= 0.0012;
}

export interface Progress { loaded: number; total: number; ratio: number }
export interface DictationCallbacks {
  onProgress(p: Progress): void;
  onListening(): void;
  onLevel(level: number, elapsedSec: number): void;
  onTranscribing(): void;
  onDone(text: string): void;
  onError(message: string): void;
}

interface ActiveCapture {
  stream: MediaStream;
  ctx: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode | ScriptProcessorNode;
  sink: GainNode;
  chunks: Float32Array[];
  startedAt: number;
  timer: number;
  rate: number;
}

/** Singleton controller that keeps the local Whisper worker warm across dictations in the same page visit. */
export class LocalDictator {
  private worker: Worker | null = null;
  private ready = false;
  private loadPromise: Promise<void> | null = null;
  private progressListeners = new Set<(p: Progress) => void>();
  private pending = new Map<number, { ok: (text: string) => void; fail: (err: Error) => void }>();
  private nextId = 1;
  private active: ActiveCapture | null = null;
  private canceled = false;
  private loadingStream: { stream: MediaStream; ctx: AudioContext } | null = null;

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./transcribe.ts', import.meta.url), { type: 'module' });
      this.worker.addEventListener('message', (ev: MessageEvent<FromTranscriber>) => this.handle(ev.data));
      this.worker.addEventListener('error', (ev) => {
        const err = new Error(ev.message || 'The local speech worker failed');
        for (const p of this.pending.values()) p.fail(err);
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
        this.ready = false;
        this.loadPromise = null;
      });
    }
    return this.worker;
  }

  private handle(msg: FromTranscriber) {
    if (msg.type === 'progress') {
      for (const fn of this.progressListeners) fn(msg);
    } else if (msg.type === 'result') {
      const p = this.pending.get(msg.id);
      if (p) { this.pending.delete(msg.id); p.ok(msg.text); }
    } else if (msg.type === 'error' && msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (p) { this.pending.delete(msg.id); p.fail(new Error(msg.message)); }
    }
  }

  private ensureModel(onProgress: (p: Progress) => void): Promise<void> {
    if (this.ready) return Promise.resolve();
    this.progressListeners.add(onProgress);
    if (!this.loadPromise) {
      const w = this.ensureWorker();
      this.loadPromise = new Promise<void>((resolve, reject) => {
        const onMsg = (ev: MessageEvent<FromTranscriber>) => {
          if (ev.data.type === 'ready') {
            cleanup();
            this.ready = true;
            resolve();
          } else if (ev.data.type === 'error' && ev.data.id === undefined) {
            cleanup();
            this.loadPromise = null;
            reject(new Error(ev.data.message));
          }
        };
        const onErr = (ev: ErrorEvent) => {
          cleanup();
          this.loadPromise = null;
          reject(new Error(ev.message || 'Could not load the speech model'));
        };
        const cleanup = () => {
          w.removeEventListener('message', onMsg);
          w.removeEventListener('error', onErr);
        };
        w.addEventListener('message', onMsg);
        w.addEventListener('error', onErr);
        w.postMessage({ type: 'load' } satisfies ToTranscriber);
      });
    }
    return this.loadPromise.finally(() => { this.progressListeners.delete(onProgress); });
  }

  private transcribe(audio: Float32Array): Promise<string> {
    const w = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((ok, fail) => {
      this.pending.set(id, { ok, fail });
      w.postMessage({ type: 'transcribe', id, audio } satisfies ToTranscriber, [audio.buffer]);
    });
  }

  private releaseStream(stream: MediaStream, ctx: AudioContext) {
    for (const t of stream.getTracks()) t.stop();
    void ctx.close().catch(() => {});
  }

  /** Lazily loads the local model if needed, then starts recording from the already-permitted microphone. */
  async start(stream: MediaStream, ctx: AudioContext, cb: DictationCallbacks): Promise<void> {
    this.canceled = false;
    this.loadingStream = { stream, ctx };
    try {
      await this.ensureModel(cb.onProgress);
    } catch (e) {
      this.loadingStream = null;
      this.releaseStream(stream, ctx);
      if (!this.canceled) cb.onError(`Could not download the local speech model. Check your connection and try again.${e instanceof Error && e.message ? ` (${e.message})` : ''}`);
      return;
    }
    this.loadingStream = null;
    if (this.canceled) {
      this.releaseStream(stream, ctx);
      return;
    }

    try {
      if (ctx.state === 'suspended') await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const sink = ctx.createGain();
      sink.gain.value = 0;
      const chunks: Float32Array[] = [];
      const startedAt = Date.now();
      let node: AudioWorkletNode | ScriptProcessorNode;

      const push = (buf: Float32Array) => {
        chunks.push(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
        const rms = Math.sqrt(sum / Math.max(1, buf.length));
        const level = Math.min(1, rms * 6.5);
        cb.onLevel(level, Math.floor((Date.now() - startedAt) / 1000));
      };

      if (ctx.audioWorklet) {
        await ctx.audioWorklet.addModule(earUrl);
        const worklet = new AudioWorkletNode(ctx, 'feedback-ear', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
        worklet.port.onmessage = ({ data }: MessageEvent<Float32Array>) => push(data);
        node = worklet;
      } else {
        const proc = ctx.createScriptProcessor(2048, 1, 1);
        proc.onaudioprocess = (ev) => push(ev.inputBuffer.getChannelData(0).slice());
        node = proc;
      }

      source.connect(node);
      node.connect(sink);
      sink.connect(ctx.destination);

      const timer = window.setTimeout(() => { void this.stop(cb); }, MAX_SECONDS * 1000);
      this.active = { stream, ctx, source, node, sink, chunks, startedAt, timer, rate: ctx.sampleRate };

      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (this.active?.stream === stream) void this.stop(cb);
        });
      }
      cb.onListening();
    } catch (e) {
      this.releaseStream(stream, ctx);
      cb.onError(e instanceof Error ? e.message : 'Could not start listening from the microphone');
    }
  }

  /** Cancels either a model download in progress or an active recording without transcribing. */
  cancel() {
    this.canceled = true;
    if (this.loadingStream) {
      this.releaseStream(this.loadingStream.stream, this.loadingStream.ctx);
      this.loadingStream = null;
    }
    const a = this.active;
    if (!a) return;
    this.active = null;
    clearTimeout(a.timer);
    try { a.source.disconnect(); a.node.disconnect(); a.sink.disconnect(); } catch { /* already disconnected */ }
    this.releaseStream(a.stream, a.ctx);
  }

  /** Stops recording, resamples to 16 kHz mono, and runs local Whisper transcription in the worker. */
  async stop(cb: DictationCallbacks): Promise<void> {
    const a = this.active;
    if (!a) return;
    this.active = null;
    clearTimeout(a.timer);

    if ('port' in a.node) {
      a.node.port.postMessage('flush');
      await new Promise((ok) => setTimeout(ok, 30));
    }
    try { a.source.disconnect(); a.node.disconnect(); a.sink.disconnect(); } catch { /* already disconnected */ }
    this.releaseStream(a.stream, a.ctx);

    const merged = mergeChunks(a.chunks);
    const audio = await resampleTo16k(merged, a.rate);
    if (!hasSpeech(audio)) {
      cb.onDone('');
      return;
    }

    cb.onTranscribing();
    try {
      const raw = await this.transcribe(audio);
      cb.onDone(cleanTranscript(raw));
    } catch (e) {
      cb.onError(e instanceof Error ? `Transcription failed: ${e.message}` : 'Transcription failed');
    }
  }
}

let shared: LocalDictator | null = null;
export const dictator = () => (shared ??= new LocalDictator());
