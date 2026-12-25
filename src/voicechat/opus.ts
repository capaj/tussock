import { FRAME, LONGEST } from './packet.ts';

/** What native/voice/src/lib.rs exports. */
interface Opus { memory: WebAssembly.Memory; pcm(): number; packet(): number; mouth(bits: number, effort: number): number; pack(mouth: number): number; breathe(mouth: number): void; ear(): number; unpack(ear: number, bytes: number): number; clear(ear: number): void; close(ear: number): void }

/** Bits for a second of speech, and how much work goes into choosing them, 0 to 10. */
const BITS = 32000, EFFORT = 8;

/** Packs speech and unpacks it again, 20 ms at a time. The same in every browser, whether it can do so by itself or not. */
export class Codec {
  private readonly o: Opus;
  private readonly mouth: number;
  private constructor(o: Opus) { this.o = o; this.mouth = o.mouth(BITS, EFFORT); }
  static async from(bytes: BufferSource): Promise<Codec> { return new Codec((await WebAssembly.instantiate(bytes, {})).instance.exports as unknown as Opus); }

  // its memory may grow, and then every view of it is worth nothing any more
  private get pcm() { return new Float32Array(this.o.memory.buffer, this.o.pcm(), FRAME); }

  /** Something new is said, which has nothing to do with what came before. */
  breathe() { this.o.breathe(this.mouth); }
  /** Puts what is said into `to` from `at` on, and returns how many bytes that took. */
  pack(speech: Float32Array, to: Uint8Array, at: number): number {
    const { o } = this;
    this.pcm.set(speech);
    const n = o.pack(this.mouth);
    if (n <= 0 || n > LONGEST) return 0;
    to.set(new Uint8Array(o.memory.buffer, o.packet(), n), at);
    return n;
  }

  /** Somebody else is heard. Each of them needs an ear of their own. */
  ear(): number { return this.o.ear(); }
  /** What was said. Without `data` it is made up from what came before, for a piece that never arrived. Null if that was no speech. */
  unpack(ear: number, data: Uint8Array | null): Float32Array<ArrayBuffer> | null {
    const { o } = this;
    if (data && (!data.length || data.length > LONGEST)) return null;
    if (data) new Uint8Array(o.memory.buffer, o.packet(), data.length).set(data);
    if (o.unpack(ear, data?.length ?? 0) !== FRAME) return null;
    const pcm = this.pcm.slice();
    for (let i = 0; i < FRAME; i++) { const v = pcm[i]!; pcm[i] = v > 1 ? 1 : v > -1 ? v : v === v ? -1 : 0; } // strangers send whatever they like, and one wrong number would silence the whole game
    return pcm;
  }
  clear(ear: number) { this.o.clear(ear); }
  close(ear: number) { this.o.close(ear); }
}
