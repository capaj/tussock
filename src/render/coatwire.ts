/** What passes between the page and the worker that simulates fur. The layout of the buffers is that of native/src/lib.rs. */
export const SLOTS = 128, HEAD = 8, RECORD = 32;
/** Guide strands along one edge of a face; a picture holds six faces twice, for the middles and the tips of the strands. */
export const MOST = 6, ROW = MOST * 12, PICTURE = ROW * MOST * 4;

export interface Buffers { input: Float32Array<ArrayBuffer>; pictures: Uint16Array<ArrayBuffer> }
export type ToCoats = { noise: Uint8Array } | (Buffers & { boxes: number });
export type FromCoats = { ready: true } | (Buffers & { boxes: number; nodes: number; ms: number });
