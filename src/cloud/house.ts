import { seedFromText } from '../core/math.ts';
import { greeting } from '../server/greeting.ts';
import { Realm, type RealmSave } from '../server/realm.ts';
import { Solo } from '../server/solo.ts';
import { LONGEST_WORD, named, type Change, type Entry, type Founded, type Trouble, type Wish } from './api.ts';
import { Clockwork, type Works } from './clockwork.ts';
import { start } from './hills.ts';
import { Keep, type Plan } from './keep.ts';
import type { Socket, Storage } from './platform.ts';
import { alike, digest, locked, random } from './secrets.ts';
import { sleepers, thin } from './thin.ts';
import { Wire, tube } from './wire.ts';

/** Where all houses are known, see register.ts. */
export interface Town {
  /** There is a new house, and this is the view from its door. */
  found(e: Entry, view: string): Promise<void>;
  /** Somebody is at the door of a house that sleeps. Says why it cannot wake up, or nothing. */
  rise(id: string): Promise<string>;
  /** What there is to tell about a house. Says why it has to go to sleep, or nothing. */
  news(e: Entry, awake: boolean): Promise<string>;
  gone(id: string): Promise<void>;
}

/** How long everything takes, in ms. */
export interface Pace {
  /** Between two saves, and from the moment somebody leaves until the next one. */ save: number; soon: number;
  /** How long a house stays awake with nobody in it. */ last: number;
  /** When a line counts as dead: with a world on the screen, and while that is still being built. */ silent: number; loading: number;
  /** When somebody who does nothing has to go. Whoever only talks may stay four times as long. */ idle: number;
  /** Between two reports to the register: regular ones, and those about something new. */ news: number; stir: number;
}
export const PACE: Pace = { save: 20000, soon: 1000, last: 25000, silent: 20000, loading: 90000, idle: 15 * 60000, news: 60000, stir: 2000 };

/** Pieces of land that may be awake in one thread. However many houses run in it, they share its memory. */
const LAND = 440;
/** How many changed blocks a world may have, how many animals may be asleep in it, and how many names it remembers. */
const CHANGES = 400000, ASLEEP = 9000, NAMES = 500;
/** A world whose text is longer than that goes to sleep for a moment, so that what nobody needs any more is left out. It does so at most this often, in ms. */
const HEAVY = 10e6, REFRESH = 6 * 3600000;
const HELP = '/kick name, /ban name, /pardon name, /free name (whoever comes next gets the name and what belongs to it), /list', GONE = 'There is no server at this address any more', NOT_YOURS = 'Only the owner of a server may do that';

const awake = new Set<House>();
function share() {
  for (const h of awake) if (h.lifeless) awake.delete(h);
  for (const h of awake) h.room(Math.floor(LAND / awake.size));
}

/**
 * A public server. It wakes up when somebody comes, and goes to sleep a while after the last one has left; only its database remains then.
 * Everything runs in a single thread, see clockwork.ts.
 */
export class House implements Works {
  private readonly keep: Keep;
  private readonly town: Town;
  private readonly built: () => Promise<number>;
  private readonly master: string;
  private readonly pace: Pace;
  private plan: Plan | null;
  private realm: Realm | null = null;
  private pool = new Solo();
  private rising: Promise<string> | null = null;
  private readonly wires = new Set<Wire>();
  private readonly clockwork = new Clockwork(this);
  private looked = 0;
  private risen = 0;
  /** When it was saved last, whether anything has changed since, and when it should be saved because somebody left. */
  private saved = 0;
  private changed = false;
  private soon = Infinity;
  private failed = 0;
  /** When the register heard of us last, and whether there is something new. */
  private told = 0;
  private stir = false;
  /** Since when nobody is here. */
  private alone = 0;
  private readonly still = new Map<Wire, { where: string; since: number }>();
  private troubles = 0;

  /** `built`: how new the pages are that are handed out. `master`: a key that opens every house, '' = there is none. */
  constructor(store: Storage, town: Town, built: () => Promise<number>, master = '', pace: Pace = PACE) {
    this.keep = new Keep(store); this.town = town; this.built = built; this.master = master; this.pace = pace;
    this.plan = this.keep.plan();
  }

  // ------------------------------------------------------------ what its owner decides

  /** Settles everything about a new server. Somebody has already looked at what they want, see `wishes`. */
  async found(id: string, w: Wish): Promise<Founded | Trouble> {
    if (this.plan) return { error: 'There is a server at this address already' };
    const salt = random(), key = random(), seed = w.seed ? seedFromText(w.seed) : crypto.getRandomValues(new Uint32Array(1))[0]!, { spawn, view } = start(seed);
    const plan: Plan = { id, name: w.name, mode: w.mode, peaceful: w.peaceful, duel: w.duel, most: w.most, listed: w.listed, voice: w.voice, seed, spawn, clock: 1000, days: 0, made: Date.now(), seen: 0, salt, owner: await digest(salt, key), lock: w.password ? await locked(salt, w.password) : '' };
    this.keep.found(plan);
    this.plan = plan;
    await this.town.found(this.entry(plan), view);
    return { id, key };
  }
  async owns(key: string): Promise<boolean> { const { plan, master } = this; return !!plan && !!key && ((!!master && alike(key, master)) || alike(await digest(plan.salt, key), plan.owner)); }
  async change(key: string, c: Change): Promise<Entry | Trouble> {
    const { plan } = this;
    if (!plan) return { error: GONE };
    if (!(await this.owns(key))) return { error: NOT_YOURS };
    if (c.password !== undefined) plan.lock = c.password ? await locked(plan.salt, c.password.slice(0, LONGEST_WORD)) : '';
    if (c.name !== undefined) plan.name = named(c.name) || plan.name;
    if (c.most !== undefined) plan.most = c.most;
    if (c.listed !== undefined) plan.listed = c.listed;
    if (c.voice !== undefined) plan.voice = c.voice;
    if (this.realm) { this.realm.name = plan.name; this.realm.most = plan.most; this.realm.earshot.allow(plan.voice !== false); }
    this.keep.note(plan);
    const e = this.entry(plan);
    await this.town.news(e, !!this.realm);
    return e;
  }
  /** Takes it away for good, together with its world. */
  async remove(key: string): Promise<Trouble | null> { return !this.plan ? null : !(await this.owns(key)) ? { error: NOT_YOURS } : this.raze(); }
  /** The same where nobody has ever been in the first days. */
  async clear() { if (this.plan && !this.plan.seen && !this.wires.size) await this.raze(); }
  private async raze(): Promise<null> {
    const { plan } = this;
    this.plan = null;
    this.empty('This server has been taken away by its owner');
    this.rest();
    await this.keep.wipe();
    if (plan) await this.town.gone(plan.id);
    return null;
  }
  private entry({ id, name, mode, peaceful, duel, most, listed, voice, clock, days, made, seen, lock }: Plan): Entry {
    const r = this.realm;
    return { id, name, mode, peaceful, duel, most, listed, voice: voice !== false, locked: !!lock, players: r?.guests.size ?? 0, clock: r?.clock ?? clock, days: r?.days ?? days, made, seen };
  }

  // ------------------------------------------------------------ at the door

  /** Somebody has come. `from`: the address of their computer, of which nothing is kept but a mark that tells it from others. */
  greet(ws: Socket, from: string) {
    const w = new Wire(ws);
    if (this.wires.size > (this.plan?.most ?? 0) + 24) { w.refuse('Too many people are at the door. Try again in a moment'); return; }
    this.wires.add(w);
    const late = setTimeout(() => w.end(1000, 'No greeting'), 8000);
    w.onHeard = this.clockwork.heard;
    w.onOver = (code) => { clearTimeout(late); this.wires.delete(w); this.still.delete(w); if (w.guest) this.realm?.leave(w.guest, code === 1006 ? 'the connection broke off' : ''); };
    w.onText = (first) => {
      w.onText = () => {}; // nothing else counts before they are inside
      clearTimeout(late);
      this.admit(w, first, from).catch((e: unknown) => { console.error('at the door:', e); w.end(1001, 'Something went wrong at the door'); });
    };
  }
  private async admit(w: Wire, first: string | Uint8Array, from: string) {
    const o = typeof first === 'string' ? greeting(first, await this.built()) : null, { plan } = this;
    if (!o) { w.end(1000, 'No greeting'); return; }
    if ('no' in o) { w.refuse(o.no, o.what); return; }
    if (!plan) { w.refuse(GONE); return; }
    const [who, where] = await Promise.all([o.me ? digest(plan.salt, o.me) : '', digest(plan.salt, from)]);
    w.me = o.me;
    w.from = where;
    w.owner = await this.owns(o.key);
    if (!w.owner) {
      if (this.keep.barred([who, where])) { w.refuse('The owner of this server does not let you in'); return; }
      if (plan.lock && !alike(await locked(plan.salt, o.password.slice(0, LONGEST_WORD)), plan.lock)) { w.refuse(o.password ? 'That is not the password' : 'This server asks for a password'); return; }
    }
    // here a name belongs to whoever came with it first, or anybody could take what somebody else has gathered. An owner could free it anyway, so they get it at once
    const whose = this.keep.whose(o.name);
    if (whose && whose !== who && !w.owner) { w.refuse(`Somebody else plays as ${o.name} here. Choose another name. If that is you on another device, the owner can type /free ${o.name} in the chat`); return; }
    if (whose === null && this.keep.count() > NAMES * 2) { w.refuse('Too many new people have come here today. Try again tomorrow'); return; }
    const why = await this.wake(), { realm } = this;
    if (why) { w.refuse(why); return; }
    if (!realm || w.over) { w.refuse('The server has just gone to sleep. Try again'); return; }
    const g = await realm.admit(o.name, w, o.like);
    if (typeof g === 'string') { w.refuse(g); return; }
    if (w.over || this.realm !== realm) { realm.leave(g); return; }
    w.guest = g;
    w.onText = (d) => { if (!(w.owner && typeof d === 'string' && this.order(w, d))) realm.hear(g, d); };
    this.keep.meet(o.name, who, (plan.seen = Date.now()));
    this.keep.note(plan);
    this.stir = true;
  }
  /** Somebody who is inside opens a second line, for voices. Nobody is woken up for that. */
  voice(ws: Socket) { if (this.realm) tube(ws, this.realm.earshot, () => this.clockwork.heard(null)); else { ws.accept(); ws.close(1000, 'Nobody is here'); } }
  /** Everybody has to go, and nobody's page comes back in by itself. */
  private empty(why: string) { for (const w of [...this.wires]) if (w.guest && this.realm) this.realm.leave(w.guest, why); else w.refuse(why); }

  /** What its owner says with a stroke in front is for the house, not for the others. */
  private order(w: Wire, text: string): boolean {
    if (!text.startsWith('["say","/')) return false;
    const [, line] = JSON.parse(text) as [string, string], [, what = '', whom = ''] = /^\/(\S*)\s*(.*?)\s*$/.exec(line) ?? [], say = (t: string) => w.tell(['say', null, t]), there = [...this.wires].find((q) => q.guest?.name.toLowerCase() === whom.toLowerCase());
    if (what === 'weather') return false; // the world itself looks after that
    if (what === 'list') say([...this.wires].flatMap((q) => (q.guest ? [q.guest.name] : [])).join(', '));
    else if (!whom || !['kick', 'ban', 'pardon', 'free'].includes(what)) say(HELP);
    else if (what === 'pardon') say(this.keep.pardon(whom) ? `${whom} may come back` : `${whom} was never sent away for good`);
    else if (what === 'free') say(this.keep.free(whom) ? `Whoever comes next as ${whom} gets the name` : `Nobody has the name ${whom}`);
    else if (there === w) say('That is you');
    else if (what === 'kick') { if (there) this.realm!.leave(there.guest!, 'The owner of this server has sent you away'); else say(`Nobody here is called ${whom}`); }
    else {
      const who = this.keep.whose(whom);
      if (!who && !there) { say(`Nobody called ${whom} was ever here`); return true; }
      this.keep.bar(whom, [who ?? '', there?.from ?? '']);
      if (there) this.realm!.leave(there.guest!, 'The owner of this server does not let you in any more');
      say(`${whom} cannot come back. /pardon ${whom} undoes that`);
    }
    return true;
  }

  // ------------------------------------------------------------ awake and asleep

  private wake(): Promise<string> { return this.realm ? Promise.resolve('') : (this.rising ??= this.rise().finally(() => { this.rising = null; })); }
  private async rise(): Promise<string> {
    const why = await this.town.rise(this.plan!.id), { plan } = this;
    if (why) return why;
    if (!plan) return GONE;
    const { save, edits } = this.keep.world(), pool = new Solo(), realm = new Realm(pool, plan, plan.spawn), now = Date.now();
    realm.world.patience = 5;
    for (const [k, m] of edits) realm.world.edits.set(k, m);
    if (save) realm.restore(this.fitted(thin(save, realm.world.terrain, (k) => edits.has(k), ASLEEP)));
    realm.onLeave = () => { this.stir = true; this.soon = Math.min(this.soon, Date.now() + this.pace.soon); };
    this.realm = realm; this.pool = pool;
    this.saved = this.looked = this.alone = this.risen = now;
    this.told = this.failed = this.troubles = 0; this.soon = Infinity; this.changed = false; this.stir = true;
    this.clockwork.start(now);
    awake.add(this);
    share();
    return '';
  }
  /** Whoever was here longest ago is forgotten once too many have come by. */
  private fitted(s: RealmSave): RealmSave {
    const old = new Set(this.keep.known().slice(NAMES));
    if (!old.size) return s;
    this.keep.forget([...old]);
    const left = <T extends [string, ...unknown[]]>(l: T[] = []) => l.filter(([n]) => !old.has(n));
    return { ...s, people: left(s.people), numbers: left(s.numbers), looks: left(s.looks), slept: left(s.slept) };
  }
  /** How many pieces of land it may keep awake. */
  room(n: number) { if (this.realm) this.realm.land = n; }
  /** The platform may have dropped it without a word. */
  get lifeless() { return Date.now() - this.clockwork.due > 60000; }

  // what the clockwork wants of a house
  get crowd() { return this.realm?.guests.size ?? 0; }
  get waiting() { return this.pool.pending; }
  raise() { this.attempt(() => this.pool.work()); }
  tick(now: number) {
    const { realm } = this;
    if (!realm) return;
    this.attempt(() => { if (realm.step()) this.changed = true; });
    if (now - this.looked >= 1000) { this.looked = now; this.look(realm, now); }
  }
  private attempt(f: () => void) { try { f(); } catch (e) { if (this.troubles++ < 20) console.error(e); } }

  /** Once a second: is everybody still there, and is there anything to save or to tell? */
  private look(realm: Realm, now: number) {
    const { pace } = this;
    for (const w of [...this.wires]) {
      const g = w.guest;
      if (now - w.heard > (g?.here ? pace.silent : pace.loading)) { w.end(1001, 'The connection broke off'); continue; }
      if (!g) continue;
      w.call(now);
      const s = g.state, where = s ? [s.x, s.y, s.z, s.yaw, s.pitch].join() : '', at = this.still.get(w);
      if (!at || at.where !== where) this.still.set(w, { where, since: now }); else if (now - Math.max(at.since, Math.min(g.spoke, at.since + 3 * pace.idle)) > pace.idle) realm.leave(g, 'You have not moved for a while, so your place was given up');
    }
    if (this.wires.size) this.alone = now;
    if (now >= this.soon || (this.changed && now - this.saved >= pace.save)) this.save(realm, now);
    if (now - this.told >= pace.news || (this.stir && now - this.told >= pace.stir)) this.tell(now, true);
    if (now - this.alone >= pace.last) this.rest();
  }
  /** Returns false if the world could not be written down. */
  private save(realm: Realm, now: number): boolean {
    const { plan } = this;
    if (!plan) return true;
    let edits = 0, long = 0;
    for (const m of realm.world.edits.values()) edits += m.size;
    realm.full = edits >= CHANGES;
    if (realm.guests.size) plan.seen = now;
    plan.clock = realm.clock; plan.days = realm.days;
    this.saved = now; this.soon = Infinity;
    try { long = this.keep.save(realm, plan); } catch (e) { this.failed++; this.changed = true; console.error('saving failed:', e); return false; }
    this.changed = false; this.failed = 0;
    if (long > HEAVY && now - this.risen > REFRESH) for (const w of [...this.wires]) w.end(1001, 'The server starts over'); // their pages come back in by themselves
    return true;
  }
  private tell(now: number, up: boolean) {
    this.told = now; this.stir = false;
    if (this.plan) this.town.news(this.entry(this.plan), up).then((why) => { if (why && up && this.realm) { this.empty(why); this.rest(); } }, (e: unknown) => console.error('the register does not answer:', e));
  }
  /** Goes to sleep. Nobody is there any more. */
  private rest() {
    const now = Date.now(), { realm } = this;
    if (!realm || ((this.changed || this.soon < Infinity) && !this.save(realm, now) && this.failed < 30)) return; // tries again in a second
    this.clockwork.stop();
    realm.earshot.end();
    this.realm = null;
    this.pool.dispose();
    awake.delete(this);
    share();
    this.tell(now, false);
  }
  /** How it is doing, for whoever looks after it. */
  async health(key: string) {
    const { realm: r, pool, clockwork: c } = this;
    if (!r || !(await this.owns(key))) return null;
    return { players: r.guests.size, voices: r.earshot.who?.length ?? 0, land: r.world.chunks.size, room: r.land, houses: awake.size, creatures: r.mobs.list.length, asleep: sleepers(r.save()), waiting: pool.pending, ticks: c.ticks, late: Math.round(c.late), lost: Math.round(c.lost), troubles: this.troubles, pings: [...this.wires].map((w) => Math.round(w.ping)) };
  }
}
