/*
 * A piece of land has 262144 blocks, but the rock below and the sky above are the same everywhere, and in between there are rarely more than sixteen kinds in
 * one layer. So a server that keeps the surroundings of many people awake writes them down in short, in about an eighth of the room.
 */

const COLUMNS = 1024, LAYERS = 16, PLACES = COLUMNS * 16, NONE = new Uint8Array(0);
/** While something is folded: where each number is in the list of its layer. */
const where = new Int16Array(65536).fill(-1);

/** 32 x 32 columns of 256 numbers up to 65535, addressed like the blocks of a chunk: column * 256 + height. */
export class Folded {
  /** Per layer of 16: what occurs in it, */
  private readonly lists: number[][] = [];
  /** with how many bits a place says which of them it is, 0 = there is only one, 16 = it says the number itself, */
  private readonly bits = new Uint8Array(LAYERS);
  /** and the places. */
  private readonly places: Uint8Array[] = [];

  /** Takes a copy. */
  constructor(from: Uint16Array) {
    for (let p = 0; p < LAYERS; p++) {
      const list: number[] = [];
      for (let c = 0; c < COLUMNS; c++) for (let i = (c << 8) | (p << 4), end = i + 16; i < end; i++) { const v = from[i]!; if (where[v]! < 0) { where[v] = list.length; list.push(v); } }
      const bits = list.length < 2 ? 0 : list.length <= 16 ? 4 : list.length <= 256 ? 8 : 16, data = bits ? new Uint8Array((PLACES * bits) >> 3) : NONE;
      for (let c = 0; bits && c < COLUMNS; c++) for (let y = 0; y < 16; y++) {
        const v = from[(c << 8) | (p << 4) | y]!, n = (c << 4) | y, k = where[v]!;
        if (bits === 4) data[n >> 1]! |= k << ((n & 1) << 2); else if (bits === 8) data[n] = k; else { data[n * 2] = v & 255; data[n * 2 + 1] = v >> 8; }
      }
      for (const v of list) where[v] = -1;
      this.bits[p] = bits;
      this.lists.push(bits < 16 ? list : []);
      this.places.push(data);
    }
  }

  at(i: number): number {
    const p = (i >> 4) & 15, n = ((i >> 8) << 4) | (i & 15), data = this.places[p]!, bits = this.bits[p]!;
    if (bits === 4) return this.lists[p]![(data[n >> 1]! >> ((n & 1) << 2)) & 15]!;
    if (bits === 0) return this.lists[p]![0]!;
    return bits === 8 ? this.lists[p]![data[n]!]! : data[n * 2]! | (data[n * 2 + 1]! << 8);
  }

  put(i: number, v: number) {
    const p = (i >> 4) & 15, n = ((i >> 8) << 4) | (i & 15), list = this.lists[p]!;
    let k = 0;
    if (this.bits[p]! < 16) {
      k = list.indexOf(v);
      if (k < 0) { if (list.length >= 1 << this.bits[p]!) this.widen(p); k = this.bits[p]! < 16 ? list.push(v) - 1 : 0; }
    }
    const data = this.places[p]!, bits = this.bits[p]!;
    if (bits === 4) { const s = (n & 1) << 2; data[n >> 1] = (data[n >> 1]! & ~(15 << s)) | (k << s); } else if (bits === 8) data[n] = k; else if (bits === 16) { data[n * 2] = v & 255; data[n * 2 + 1] = v >> 8; }
  }
  /** Something new comes to a layer whose places have no room for one more. */
  private widen(p: number) {
    const bits = this.bits[p]! ? this.bits[p]! * 2 : 4, data = new Uint8Array((PLACES * bits) >> 3), old = this.places[p]!, list = this.lists[p]!;
    if (bits === 8) for (let n = 0; n < PLACES; n++) data[n] = (old[n >> 1]! >> ((n & 1) << 2)) & 15;
    if (bits === 16) { for (let n = 0; n < PLACES; n++) { const v = list[old[n]!]!; data[n * 2] = v & 255; data[n * 2 + 1] = v >> 8; } list.length = 0; }
    this.bits[p] = bits;
    this.places[p] = data;
  }

  /** Writes the lowest `H` places of a column, a multiple of 16, to `out`. */
  run(column: number, H: number, out: Uint16Array, to: number) {
    for (let p = 0; p < H >> 4; p++) {
      const list = this.lists[p]!, data = this.places[p]!, bits = this.bits[p]!, o = to + (p << 4), n = column << 4;
      if (bits === 0) { const v = list[0]!; for (let y = 0; y < 16; y++) out[o + y] = v; }
      else if (bits === 4) for (let y = 0; y < 16; y += 2) { const two = data[(n + y) >> 1]!; out[o + y] = list[two & 15]!; out[o + y + 1] = list[two >> 4]!; }
      else if (bits === 8) for (let y = 0; y < 16; y++) out[o + y] = list[data[n + y]!]!;
      else for (let y = 0; y < 16; y++) out[o + y] = data[(n + y) * 2]! | (data[(n + y) * 2 + 1]! << 8);
    }
  }

  /** Is there anything in this layer that `what` says yes to? It may also have been there and be gone. */
  some(layer: number, what: (v: number) => boolean): boolean { return this.bits[layer] === 16 || this.lists[layer]!.some(what); }

  /** How many bytes the places take. */
  get size() { return this.places.reduce((n, d) => n + d.length, 0); }
}
