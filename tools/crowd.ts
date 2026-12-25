/** Sends a crowd of simulated players to a server and measures it: node tools/crowd.ts [host:port or example.com/s/name] [people] [seconds] [metres they spread over] [password] [how many of them talk all the time] */
import { WebSocket } from 'ws';
import { lineTo } from '../src/net/join.ts';
import { Eye, DIALECT, Pen, SNAPSHOT, STATE, getSnapshot, putPerson, type FromServer, type Welcome } from '../src/net/wire.ts';
import { HEAD, KNOCK, PIECE, TALK, got } from '../src/voicechat/packet.ts';

const [host = 'localhost:4270', count = '32', seconds = '30', spread = '440', password = '', talk = '0'] = process.argv.slice(2);
let bytes = 0, reports = 0, late = 0, worst = 0, bad = 0, said = 0, voices = 0, took: number[] = [];
/** The second line of somebody with voice chat on. What they say is only as long as speech, and carries the time at which it was said. */
function voice(word: string, talks: boolean) {
  const ws = new WebSocket(lineTo(host, 'voice')), piece = new Uint8Array(HEAD + 76), at = new DataView(piece.buffer, HEAD);
  let heard = 0, n = 0, over = false, timer: NodeJS.Timeout | undefined;
  ws.binaryType = 'nodebuffer';
  ws.on('open', () => {
    ws.send(word); ws.send(Uint8Array.of(KNOCK));
    if (!talks) return;
    const since = performance.now();
    timer = setInterval(() => { while (n * PIECE < performance.now() - since) { piece[0] = TALK; piece[2] = (++n >> 8) & 255; piece[3] = n & 255; at.setFloat64(0, performance.now()); ws.send(piece.slice()); said++; } }, 5);
  });
  ws.on('message', (d: Buffer) => { bytes += d.length; if (d[0] !== TALK) return; voices++; took.push(performance.now() - d.readDoubleBE(HEAD)); if (++heard % 10 === 0) ws.send(got(heard & 0xffff)); });
  ws.on('close', (code) => { clearInterval(timer); if (!over) console.log(`a line for voices is gone: ${code}`); });
  return { close: () => { over = true; clearInterval(timer); ws.close(); } };
}
const bots = Array.from({ length: Number(count) }, (_, i) => {
  const ws = new WebSocket(lineTo(host)), pen = new Pen();
  let w: Welcome | null = null, x = 0, y = 90, z = 0, walked = 0, last = 0, timer: NodeJS.Timeout | undefined, seq = 0, second: { close: () => void } | null = null;
  const a = i * 2.399, far = ((1 + (i % 8)) / 8) * Number(spread);
  ws.binaryType = 'nodebuffer';
  ws.on('open', () => ws.send(JSON.stringify(['hello', { dialect: DIALECT, name: `Bot ${i + 1}`, password }])));
  ws.on('message', (d: Buffer, binary) => {
    bytes += d.length;
    if (binary) {
      const e = new Eye(d);
      if (e.u8() !== SNAPSHOT) return;
      const s = getSnapshot(e), now = performance.now();
      if (e.left) bad++;
      reports++;
      if (last) { const gap = now - last; if (gap > 75) late++; worst = Math.max(worst, gap); }
      last = now;
      const me = s.people.find((p) => p.id === w!.id);
      if (me && Math.hypot(me.x - x, me.z - z) > 3) bad++;
      return;
    }
    const m = JSON.parse(d.toString()) as FromServer;
    if (m[0] === 'no') throw new Error(m[1]);
    if (m[0] === 'ping') { ws.send(JSON.stringify(['pong', m[1]])); return; }
    if (m[0] === 'voice' && m[1]) second = voice(m[1], i < Number(talk));
    if (m[0] !== 'welcome') return;
    w = m[1];
    const [sx, sy, sz] = w.spawn;
    x = sx + Math.cos(a) * far; z = sz + Math.sin(a) * far; y = sy + 12;
    setTimeout(() => ws.send('["here"]'), 500);
    if (Number(talk)) setTimeout(() => ws.send('["voice"]'), 1500 + i * 50);
    let n = 0;
    timer = setInterval(() => {
      n++;
      const h = a + n * 0.01;
      x += Math.cos(h) * 0.216; z += Math.sin(h) * 0.216; walked += 0.216;
      pen.at = 0; pen.u8(STATE);
      putPerson(pen, { id: 0, x, y, z, vy: 0, yaw: h, pitch: 0, walked, pace: 1, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: 'iron_pick', aside: 'torch', gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0 });
      ws.send(pen.done());
      if (n % 7 === 0) ws.send(JSON.stringify(['audio', 'step', 'grass', x, y, z, 0.3]));
      if (n % 40 === 0) ws.send(JSON.stringify(['set', ++seq, Math.floor(x), Math.floor(y), Math.floor(z), 1, 0]));
    }, 50);
  });
  return { close: () => { clearInterval(timer); second?.close(); ws.close(); }, reset: () => { last = 0; } };
});
setTimeout(() => {
  bytes = reports = late = worst = said = voices = 0; took = [];
  const t0 = performance.now();
  setTimeout(() => {
    const s = (performance.now() - t0) / 1000, n = bots.length;
    console.log(`${n} players for ${s.toFixed(0)} s: ${(reports / s / n).toFixed(1)} reports a second each, ${(bytes / s / n / 1024).toFixed(0)} KB/s each, ${((bytes * 8) / s / 1e6).toFixed(1)} Mbit/s in total, ${late} of ${reports} later than 75 ms, longest gap ${worst.toFixed(0)} ms, ${bad} wrong`);
    took.sort((a, b) => a - b);
    if (said) console.log(`${talk} of them talk, ${(said / s / Number(talk)).toFixed(1)} pieces a second each: ${(voices / said).toFixed(1)} people hear every piece, half of them within ${took[took.length >> 1]?.toFixed(0)} ms, 99% within ${took[Math.floor(took.length * 0.99)]?.toFixed(0)} ms`);
    for (const b of bots) b.close();
  }, Number(seconds) * 1000);
}, 8000);
