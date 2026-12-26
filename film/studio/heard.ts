/** Renders what every take has heard to out/sound/<shot>.wav (stereo, 32 bit float, second 0 of the shot at sample 0), by the rules of the game's src/audio/audio.ts. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { made } from '../game/src/audio/making.ts';
import { RATE, type Wave } from '../game/src/audio/synth.ts';
import { FAR } from '../game/src/audio/audio.ts';
import { Rng, clamp } from '../game/src/core/math.ts';

type Heard = [ms: number, how: string, args: (string | number)[], at: [number, number, number, number]];
const VAST: Record<string, readonly [number, number]> = { dragon: [40, 14], barrow_king: [20, 9], pegasus: [16, 3] };
const cache = new Map<string, Wave | null>(), get = (n: string) => { if (!cache.has(n)) cache.set(n, made(n)); return cache.get(n)!; };
const missing = new Set<string>(), TAIL = 2.5;
const only = process.argv.slice(2);
for (const file of readdirSync('takes').filter((f) => f.endsWith('.json'))) {
  const shot = file.slice(0, -5);
  if (shot === 'test' || (only.length && !only.includes(shot))) continue;
  const take = JSON.parse(readFileSync(`takes/${file}`, 'utf8')) as { frames: number; heard: Heard[] };
  const n = Math.ceil((take.frames / 60 + TAIL) * RATE), L = new Float32Array(n), R = new Float32Array(n), r = new Rng(4711), crowd = new Map<string, number>();
  const emit = (name: string, many: number, ms: number, x: number, y: number, z: number, at: Heard[3], vol: number, rate: number, reach: number) => {
    const wave = get(`${name}:${r.int(0, many - 1)}`);
    if (!wave) { missing.add(name); return; }
    // dozens of the same thing at once only make a hum
    const key = `${name}@${Math.round(ms / 30)}`, c = (crowd.get(key) ?? 0) + 1;
    crowd.set(key, c);
    if (c > 5) return;
    const dx = x - at[0], dy = y - at[1], dz = z - at[2], d = Math.hypot(dx, dy, dz), g = (vol * reach) / (reach + 1.25 * Math.max(0, d - reach));
    const right = dx * Math.cos(at[3]) - dz * Math.sin(at[3]), flat = Math.hypot(dx, dz), p = flat < 0.3 ? 0.5 : (Math.asin(clamp(right / flat, -1, 1)) / Math.PI + 0.5), l = Math.cos((p * Math.PI) / 2) * g, q = Math.sin((p * Math.PI) / 2) * g;
    const from = Math.round((ms / 1000) * RATE), len = Math.floor(wave.length / rate);
    for (let i = 0; i < len; i++) { const o = from + i; if (o < 0) continue; if (o >= n) break; const u = i * rate, k = Math.floor(u), f = u - k, v = wave[k]! * (1 - f) + (wave[k + 1] ?? 0) * f; L[o]! += v * l; R[o]! += v * q; }
  };
  for (const [ms, how, a, at] of take.heard) {
    const vary = r.range(0.92, 1.09), num = (i: number, or = 0) => (typeof a[i] === 'number' ? (a[i] as number) : or);
    if (how === 'play') emit(`sound:${a[0]}`, 5, ms + num(6) * 1000, num(1), num(2), num(3), at, num(4, 1), num(5, vary), FAR[a[0] as string] ?? 3);
    else if (how === 'step' || how === 'hoof') emit(`${how}:${a[0]}`, 5, ms, num(1), num(2), num(3), at, num(4, 0.3), vary, 3);
    else if (how === 'dig') emit(`dig:${a[0]}`, 5, ms, num(1), num(2), num(3), at, 0.42, vary * 0.9, 3);
    else if (how === 'shatter') emit(`break:${a[0]}`, 5, ms, num(1), num(2), num(3), at, 0.85, vary, 3);
    else if (how === 'place') emit(`put:${a[0]}`, 5, ms, num(1), num(2), num(3), at, 0.7, vary * 0.92, 3);
    else if (how === 'voice') {
      const [who, what] = a as [string, string], loud = what === 'howl' || what === 'alert' || what === 'death';
      emit(`voice:${who}:${what}`, 4, ms, num(2), num(3), num(4), at, what === 'idle' || what === 'purr' ? 0.55 : 0.85, clamp(num(5, 1), 0.6, 1.7) * vary, VAST[who]?.[loud ? 0 : 1] ?? (what === 'howl' ? 20 : what === 'alert' ? 7 : 4));
    } else missing.add(how);
  }
  save(`out/sound/${shot}.wav`, L, R);
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
  console.log(shot, `${(n / RATE).toFixed(2)} s, ${take.heard.length} sounds, peak ${peak.toFixed(2)}`);
}
/** Single sounds for the opening and the end. */
if (!only.length) for (const name of `dig:stone:0 dig:stone:1 dig:stone:2 break:stone:0 put:stone:0 put:stone:1 put:stone:2 put:stone:3 put:stone:4 put:grass:0 put:grass:1 put:grass:2 step:grass:0 step:grass:1 step:grass:2 step:grass:3 step:wood:0 step:wood:1 step:wood:2 sound:blast:0 sound:blast:1 sound:blast:2 sound:boom:0 sound:thunder:0 sound:gong:0 sound:spell:0 sound:fuse:0 sound:rocket:0 sound:rocket:1 sound:flap:0 sound:flap:1 sound:sweep:0 sound:sweep:1 sound:strikeSteel:0 voice:dragon:howl:0 voice:dragon:alert:0 voice:zombie:alert:0 voice:zombie:alert:1 voice:zombie:alert:2 voice:zombie:idle:0 voice:zombie:idle:1 voice:zombie:idle:2 voice:skeleton:alert:0 voice:skeleton:alert:1 voice:skeleton:idle:0 voice:skeleton:idle:1 air:rush air:wind air:deep hum:lava felt:33 felt:45 felt:57 felt:59 felt:61 felt:64 felt:66 felt:68 felt:69 felt:71 felt:73 felt:76 felt:81`.split(' ')) {
  const w = get(name);
  if (w) save(`out/sound/one-${name.replaceAll(':', '-')}.wav`, w, w); else missing.add(name);
}
if (missing.size) console.log('missing:', [...missing].join(' '));
function save(path: string, l: Float32Array, r: Float32Array) {
  const n = l.length, b = Buffer.alloc(44 + n * 8);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) { b.writeFloatLE(l[i]!, 44 + i * 8); b.writeFloatLE(r[i]!, 48 + i * 8); }
  writeFileSync(path, b);
}
process.exit(0);
