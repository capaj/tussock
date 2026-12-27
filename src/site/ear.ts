// Runs in the audio thread while dictating: batches mono samples and transfers them back to the page.
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, kind: new () => AudioWorkletProcessor): void;

const CHUNK = 2048;

registerProcessor('feedback-ear', class extends AudioWorkletProcessor {
  private buf = new Float32Array(CHUNK);
  private at = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<string>) => {
      if (data === 'flush' && this.at > 0) this.send();
    };
  }

  private send() {
    const out = this.at === CHUNK ? this.buf : this.buf.slice(0, this.at);
    this.port.postMessage(out, [out.buffer]);
    this.buf = new Float32Array(CHUNK);
    this.at = 0;
  }

  process([input]: Float32Array[][]) {
    const sound = input?.[0];
    if (!sound) return true;
    let offset = 0;
    while (offset < sound.length) {
      const take = Math.min(CHUNK - this.at, sound.length - offset);
      this.buf.set(sound.subarray(offset, offset + take), this.at);
      this.at += take;
      offset += take;
      if (this.at >= CHUNK) this.send();
    }
    return true;
  }
});
