import { FAR, HEAD, HUSH, GOT, KNOCK, LONGEST, NEAR, TALK, WHISPER, got, two } from '../voicechat/packet.ts';
import type { Guest } from './guest.ts';

/** The second line to somebody's computer, which only carries voices. */
export interface Throat { send(data: Uint8Array): void; close(why: string): void }

/** How long a word lets somebody in, how long a new line may take to say one, and after how much silence it counts as dead, in ms. */
const GOOD = 30000, LATE = 8000, DEAD = 20000;
/** How many lines may wait at the door. */
const WAITING = 24;
/** Pieces somebody may say in a second. They last 20 ms, but the network may bring many at once, and the seconds of a busy server are long. Whoever sends far more than that, of whatever kind, has to go. */
const PACE = 120, FLOOD = 600;
/** How many pieces of one voice may be on their way to somebody. More only pile up, and would be heard far too late. */
const OWED = 45;

/** Somebody with voice chat on: they can be heard, and they hear others. */
export class Ear {
  /** Null until they have said the word they were given. */
  guest: Guest | null = null;
  readonly line: Throat;
  readonly since = Date.now();
  heard = Date.now();
  /** Whom they do not want to hear. */
  readonly hushed = new Set<number>();
  /** Pieces that were sent to them, and how many of those have arrived. */
  sent = 0;
  got = 0;
  /** Pieces that came from them, altogether and in this second, and messages of any kind. */
  said = 0;
  pace = 0;
  messages = 0;
  /** Whose voices they were sent in this second and in the one before. */
  now = new Set<number>();
  was = new Set<number>();
  constructor(line: Throat) { this.line = line; }
}

/**
 * Who hears whom. The server alone decides that, by where everybody stands: a page never gets to hear anything that is too far away.
 * Voices are passed on the moment they come in, and kept nowhere.
 */
export class Earshot {
  /** Whether people may talk here at all. */
  on: boolean;
  private readonly ears = new Map<number, Ear>();
  private readonly waiting = new Set<Ear>();
  private readonly words = new Map<string, { g: Guest; until: number }>();
  private readonly changed: () => void;
  /** `changed`: somebody else has voice chat on than before. */
  constructor(on: boolean, changed: () => void) { this.on = on; this.changed = changed; }

  /** Who has voice chat on, or null if there is none here. */
  get who(): number[] | null { return this.on ? [...this.ears.keys()] : null; }

  /** A word that opens one line for them, once and soon. '' = there is no voice chat here. */
  word(g: Guest): string {
    const now = Date.now(), word = crypto.randomUUID();
    if (!this.on) return '';
    for (const [w, p] of this.words) if (p.g === g || p.until < now) this.words.delete(w);
    this.words.set(word, { g, until: now + GOOD });
    return word;
  }
  /** Somebody has opened a line. Who it is turns out once they say their word. */
  meet(line: Throat): Ear | null {
    if (!this.on || this.waiting.size >= WAITING) { line.close('Nobody can talk here'); return null; }
    const e = new Ear(line);
    this.waiting.add(e);
    return e;
  }
  hear(e: Ear, data: string | Uint8Array) {
    e.heard = Date.now();
    if (++e.messages > FLOOD) { e.line.close('Too much at once'); this.over(e); return; }
    if (typeof data === 'string') { if (!e.guest) this.greet(e, data); return; }
    if (!e.guest || this.ears.get(e.guest.id) !== e) return;
    const what = data[0];
    if (what === TALK) this.talk(e, e.guest, data);
    else if (what === GOT && data.length === 3) e.got = two(data, 1);
    else if (what === HUSH && data.length === 3) { if (data[2]) e.hushed.add(data[1]!); else e.hushed.delete(data[1]!); }
    else if (what === KNOCK && data.length < 9) e.line.send(data);
  }
  private greet(e: Ear, word: string) {
    const p = this.words.get(word);
    this.words.delete(word);
    this.waiting.delete(e);
    if (!p || p.until < e.heard || !this.on) { e.line.close('That word opens nothing'); return; }
    const old = this.ears.get(p.g.id);
    e.guest = p.g;
    this.ears.set(p.g.id, e);
    if (old) old.line.close('There is a new line'); else this.changed();
  }
  private talk(e: Ear, g: Guest, d: Uint8Array) {
    e.said = (e.said + 1) & 0xffff;
    if (e.said % 5 === 0) e.line.send(got(e.said));
    if (++e.pace > PACE || d.length < HEAD || d.length > HEAD + LONGEST || !g.here || g.dead) return;
    const { x, y, z } = g.body, far = d[1]! & WHISPER ? NEAR : FAR;
    g.spoke = e.heard;
    d[4] = g.id;
    for (const o of this.ears.values()) {
      const q = o.guest!, b = q.body;
      if (o === e || !q.here || o.hushed.has(g.id) || (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2 > far * far) continue;
      o.now.add(g.id);
      if (((o.sent - o.got) & 0xffff) >= OWED * Math.max(o.now.size, o.was.size)) continue;
      o.sent = (o.sent + 1) & 0xffff;
      o.line.send(d);
    }
  }

  /** A line is gone. */
  over(e: Ear) {
    this.waiting.delete(e);
    if (!e.guest || this.ears.get(e.guest.id) !== e) return;
    this.ears.delete(e.guest.id);
    this.changed();
  }
  /** Somebody has left the world, and with that everything there is to hear. */
  leave(g: Guest) {
    const e = this.ears.get(g.id);
    for (const [w, p] of this.words) if (p.g === g) this.words.delete(w);
    for (const o of this.ears.values()) o.hushed.delete(g.id); // somebody else may get their number
    if (e?.guest === g) { this.over(e); e.line.close(''); }
  }
  /** Allows it, or puts an end to it. */
  allow(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (!on) this.end();
    this.changed();
  }
  /** Nobody hears anybody any more. */
  end() {
    const all = [...this.ears.values(), ...this.waiting];
    this.ears.clear(); this.waiting.clear(); this.words.clear();
    for (const e of all) e.line.close('');
  }
  /** Once a second. */
  tick() {
    const now = Date.now();
    for (const e of [...this.waiting, ...this.ears.values()]) {
      e.pace = e.messages = 0; e.was = e.now; e.now = new Set();
      if (e.guest ? now - e.heard > DEAD : now - e.since > LATE) { this.over(e); e.line.close('No answer'); }
    }
  }
}
