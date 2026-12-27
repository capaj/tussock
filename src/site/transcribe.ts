/// <reference lib="webworker" />
// Dedicated worker for local speech-to-text. Imported lazily only after the visitor presses Dictate.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline, type ProgressInfo } from '@huggingface/transformers';

const MODEL = 'onnx-community/whisper-tiny.en';
/** Approximate combined size of quantized encoder + decoder + tokenizer weights (~40.5 MB). */
const EXPECTED_BYTES = 40_500_000;

export type ToTranscriber =
  | { type: 'load' }
  | { type: 'transcribe'; id: number; audio: Float32Array };

export type FromTranscriber =
  | { type: 'progress'; loaded: number; total: number; ratio: number }
  | { type: 'ready' }
  | { type: 'result'; id: number; text: string }
  | { type: 'error'; id?: number; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const tell = (m: FromTranscriber) => scope.postMessage(m);

// Hugging Face's CloudFront WAF returns a 404 without CORS headers when Referer ends in workers.dev; omitting Referer lets normal CORS succeed.
const rawFetch = scope.fetch.bind(scope);
const noReferrerFetch: typeof fetch = (input, init) => rawFetch(input, { ...init, referrerPolicy: 'no-referrer' });
scope.fetch = noReferrerFetch;
env.fetch = noReferrerFetch;

env.allowLocalModels = false;
env.useBrowserCache = true;
// Pure CPU WASM is ~12 MB smaller than the WebGPU asyncify build and works reliably on Meta Quest and desktop browsers.
if (env.backends.onnx.wasm) {
  const ver = env.backends.onnx.versions?.web;
  if (ver) {
    const base = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ver}/dist/`;
    env.backends.onnx.wasm.wasmPaths = {
      mjs: `${base}ort-wasm-simd-threaded.mjs`,
      wasm: `${base}ort-wasm-simd-threaded.wasm`,
    };
  }
  // Without Cross-Origin Isolation headers, single-threaded WASM avoids SharedArrayBuffer errors.
  if (!scope.crossOriginIsolated) env.backends.onnx.wasm.numThreads = 1;
}

let loading: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
const files = new Map<string, { loaded: number; total: number }>();

function report(info: ProgressInfo) {
  if (info.status === 'progress') {
    files.set(info.file, { loaded: info.loaded, total: info.total });
  } else if (info.status === 'done') {
    const had = files.get(info.file);
    if (had) files.set(info.file, { loaded: had.total, total: had.total });
  } else if (info.status === 'ready') {
    tell({ type: 'progress', loaded: EXPECTED_BYTES, total: EXPECTED_BYTES, ratio: 1 });
    return;
  } else {
    return;
  }
  let loaded = 0, total = 0;
  for (const f of files.values()) { loaded += f.loaded; total += f.total; }
  const denom = Math.max(total, EXPECTED_BYTES);
  const ratio = Math.min(0.99, denom > 0 ? loaded / denom : 0);
  tell({ type: 'progress', loaded, total: denom, ratio });
}

function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!loading) {
    files.clear();
    loading = pipeline('automatic-speech-recognition', MODEL, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: report,
    }).catch((e: unknown) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}

scope.addEventListener('message', (ev: MessageEvent<ToTranscriber>) => {
  const msg = ev.data;
  if (msg.type === 'load') {
    void load().then(
      () => tell({ type: 'ready' }),
      (e: unknown) => tell({ type: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return;
  }
  if (msg.type === 'transcribe') {
    void load().then(async (asr) => {
      const out = await asr(msg.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
      tell({ type: 'result', id: msg.id, text });
    }).catch((e: unknown) => {
      tell({ type: 'error', id: msg.id, message: e instanceof Error ? e.message : String(e) });
    });
  }
});
