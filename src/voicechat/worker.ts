/// <reference lib="webworker" />
import { arrived } from './files.ts';
import { Gate, loudness } from './gate.ts';
import wasm from './opus.wasm?url';
import { Codec } from './opus.ts';
import type { FromWorker, How, ToEars, ToWorker } from './orders.ts';
import { GOT, HEAD, HUSH, KNOCK, LAST, LONGEST, TALK, WHISPER, ahead, got, two } from './packet.ts';

/** How many of the player's own pieces may be on their way, and how many bytes may wait in here. What is said beyond that is lost, for later nobody wants to hear it any more. */
const OWED = 40, HEAP = 3000;
/** How often the server is told what has arrived, how often it is asked for a sign of life, and after how much silence the line is dead, in ms. */
const TOLD = 200, KNOCKS = 5000, DEAD = 13000;
/** So many missing pieces are made up. After more of them somebody simply goes on, and after so many ms without any they have stopped. */
const MADE = 3, OVER = 400;

const scope = self as unknown as DedicatedWorkerGlobalScope, tell = (m: FromWorker) => scope.postMessage(m), gate = new Gate();
let codec: Codec | null = null, ears: MessagePort | null = null, mouth: MessagePort | null = null, ws: WebSocket | null = null;

// ------------------------------------------------------------ the player

/** Numbers of pieces go on while nobody speaks: they are the clock by which the others put them in order. */
let number = 0, hold: How = 0, live: How = 0, sent = 0, taken = 0, meter = false, levels = 0, peak = -90;
const packet = new Uint8Array(HEAD + LONGEST);

function hear(piece: Float32Array) {
  const db = loudness(piece);
  number = (number + 1) & 0xffff;
  if (meter) { peak = Math.max(peak, db); if (++levels >= 3) { tell({ level: peak }); levels = 0; peak = -90; } }
  const was = gate.open, { out, last } = gate.hear(piece, db);
  if (!codec || ws?.readyState !== WebSocket.OPEN) { show(0); return; }
  if (gate.open && !was) codec.breathe();
  out.forEach((p, i) => say(p, number - out.length + 1 + i));
  if (last) say(null, number);
  show(gate.open ? (hold === 2 ? 2 : 1) : 0);
}
function say(piece: Float32Array | null, n: number) {
  if (piece && (((sent - taken) & 0xffff) >= OWED || ws!.bufferedAmount > HEAP)) return;
  const long = piece ? codec!.pack(piece, packet, HEAD) : 0;
  if (piece && !long) return;
  packet[0] = TALK; packet[1] = (hold === 2 ? WHISPER : 0) | (piece ? 0 : LAST); packet[2] = (n >> 8) & 255; packet[3] = n & 255; packet[4] = 0;
  ws!.send(packet.subarray(0, HEAD + long));
  sent = (sent + 1) & 0xffff;
}
function show(how: How) { if (how !== live) tell({ live: (live = how) }); }

// ------------------------------------------------------------ the others

interface Voice { ear: number; n: number; how: How; seen: number }
const voices = new Map<number, Voice>(), seats = new Map<number, number>();
let count = 0, told = 0;

function listen(d: Uint8Array) {
  const now = performance.now(), id = d[4]!, n = two(d, 2), flags = d[1]!, seat = seats.get(id);
  count = (count + 1) & 0xffff;
  if (now - told > TOLD) { told = now; ws!.send(got(count)); }
  if (!codec) return;
  let v = voices.get(id);
  if (!v) voices.set(id, (v = { ear: codec.ear(), n, how: 0, seen: now }));
  const play = (k: number, pcm: Float32Array<ArrayBuffer> | null, last = false) => { if (seat !== undefined) ears?.postMessage({ seat, n: k & 0xffff, pcm, last } satisfies ToEars, pcm ? [pcm.buffer] : []); };
  if (d.length > HEAD) {
    const gap = v.how ? ahead(n, v.n) - 1 : MADE + 1;
    if (gap > MADE || gap < 0) codec.clear(v.ear); else for (let i = gap; i > 0; i--) play(n - i, codec.unpack(v.ear, null));
    const pcm = codec.unpack(v.ear, d.subarray(HEAD));
    if (pcm) play(n, pcm);
  }
  v.n = n; v.seen = now;
  if (flags & LAST) play(n, null, true);
  speaks(id, v, flags & LAST ? 0 : flags & WHISPER ? 2 : 1);
}
function speaks(id: number, v: Voice, how: How) { if (v.how !== how) { v.how = how; tell({ who: id, how }); } }
setInterval(() => { const now = performance.now(); for (const [id, v] of voices) if (v.how && now - v.seen > OVER) speaks(id, v, 0); }, 100);

// ------------------------------------------------------------ the line

let heard = 0;
function hang() { const old = ws; ws = null; if (old) { old.onclose = old.onmessage = null; old.close(); } for (const [id, v] of voices) speaks(id, v, 0); }
function dial(url: string, word: string, hushed: number[]) {
  hang();
  const mine = (ws = new WebSocket(url));
  sent = taken = count = 0;
  heard = performance.now();
  mine.binaryType = 'arraybuffer';
  mine.onopen = () => { mine.send(word); for (const id of hushed) mine.send(Uint8Array.of(HUSH, id, 1)); mine.send(Uint8Array.of(KNOCK)); };
  mine.onclose = () => { if (ws === mine) { hang(); tell({ line: false }); } };
  let open = false;
  mine.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    heard = performance.now();
    if (typeof data === 'string') return;
    const d = new Uint8Array(data);
    if (!open) { open = true; tell({ line: true }); } // it only answers those it knows
    if (d[0] === TALK && d.length >= HEAD) listen(d); else if (d[0] === GOT) taken = two(d, 1);
  };
}
setInterval(() => {
  if (!ws) return;
  if (performance.now() - heard > DEAD) { hang(); tell({ line: false }); } else if (ws.readyState === WebSocket.OPEN) { ws.send(Uint8Array.of(KNOCK)); ws.send(got(count)); }
}, KNOCKS);

// ------------------------------------------------------------ what the page wants

let hushed: number[] = [];
scope.onmessage = ({ data: m }: MessageEvent<ToWorker>) => {
  if ('mouth' in m) { if (mouth) mouth.onmessage = null; mouth = m.mouth; gate.reset(); hold = 0; show(0); if (mouth) mouth.onmessage = (e: MessageEvent<Float32Array>) => hear(e.data); }
  else if ('ears' in m) ears = m.ears;
  else if ('line' in m) { if (m.line) dial(m.line, m.word, hushed); else hang(); }
  else if ('push' in m) { if (m.push !== gate.push) gate.reset(); gate.push = m.push; gate.level = m.level; gate.muted = m.muted; }
  else if ('hold' in m) { if (m.hold) hold = m.hold; gate.held = m.hold > 0; }
  else if ('seats' in m) {
    const now = new Map(m.seats);
    for (const [id, seat] of now) if (seats.get(id) !== seat) ears?.postMessage({ seat } satisfies ToEars);
    seats.clear();
    for (const [id, seat] of now) seats.set(id, seat);
    for (const [id, v] of voices) if (!now.has(id)) { codec?.close(v.ear); voices.delete(id); }
  } else if ('hush' in m) {
    if (ws?.readyState === WebSocket.OPEN) for (const id of new Set([...hushed, ...m.hush])) if (hushed.includes(id) !== m.hush.includes(id)) ws.send(Uint8Array.of(HUSH, id, m.hush.includes(id) ? 1 : 0));
    hushed = m.hush;
  } else if ('meter' in m) { meter = m.meter; levels = 0; peak = -90; }
};
arrived(wasm).then((b) => Codec.from(b)).then((c) => { codec = c; tell({ ready: true }); }, (e: unknown) => tell({ failed: String(e) }));
