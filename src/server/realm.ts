import { CLOTHS, COLOURS, pack, stranger, unpack, type Look } from '../entity/look.ts';
import { Mob, costs } from '../entity/mobs.ts';
import { Ride, Rides, STEED, Steed, isRide, type RideSave } from '../entity/rides.ts';
import { Post, SNAP, isPost, type End } from '../entity/tethers.ts';
import { Things, arrow, lobbed, picked, reaches, thrown, within, type DropSave, type Shot } from '../entity/things.ts';
import { bundle, portion, stow, type Slot } from '../game/inventory.ts';
import { bang, decent as filled, unpacked } from '../game/fireworks.ts';
import { HelixEvents } from '../game/helix_events.ts';
import { ITEMS, hangs, hatches, item } from '../game/items.ts';
import type { Mode, PlayerSave } from '../game/player.ts';
import { EFFECT, type Brew } from '../game/potions.ts';
import { beside } from '../game/landing.ts';
import { sense, type Hit } from '../game/physics.ts';
import { isRail } from '../game/rails.ts';
import { CRIPPLED, MOST_FREED, proper as decent, runic } from '../game/runes.ts';
import { coverable, covers, seatAt, sheetKey, upFrom } from '../game/furnish.ts';
import { unX, unY, unZ } from '../game/places.ts';
import { BOXES, hold, pos, wording, type SimSave } from '../game/sim.ts';
import { vista } from '../game/spawn.ts';
import { Rng, clamp } from '../core/math.ts';
import { ASTRIDE } from '../entity/acts.ts';
import { DAY, Stage, type Fx, type Noises, type Person } from '../game/stage.ts';
import { priced } from '../game/trades.ts';
import { WARPS, doorstep } from '../game/waystones.ts';
import { MADE, SKIES, wished, type WeatherSave } from '../game/weather.ts';
import { blown } from '../game/wind.ts';
import { ABSENT, AUDIO, DICE, DROP, Eye, FALL, FX, MOB, MOST_PEOPLE, ORB, PERSON, Pen, RIDE, SHOT, STATE, TETHER, breaking, getPerson, putDrop, putEdits, putFall, putFlock, putHead, putMob, putOrb, putPerson, putRide, putShot, putTether, type EndState, type FlierState, type FromClient, type FromServer, type Shift, type Welcome } from '../net/wire.ts';
import * as B from '../world/blocks.ts';
import { COVERS, UNDER } from '../world/covers.ts';
import { worldKind } from '../world/gen/terrain.ts';
import type { WorkerPool } from '../world/pool.ts';
import { World, chunkKey } from '../world/world.ts';
import { Bans } from './bans.ts';
import { Earshot } from './earshot.ts';
import { Guest, num, proper, slotOf, spot, tidy, triple, voxelOk, whole, type Line } from './guest.ts';

export interface RealmSave {
  name: string; seed: number; flat?: boolean; helix?: boolean; mode: Mode; peaceful: boolean; clock: number; days: number; spawn: [number, number, number, number];
  sim: Omit<SimSave, 'time'>; weather?: WeatherSave; mobs: { chunks: number[]; mobs: never[]; asleep: [number, never[]][] }; drops: DropSave[]; rides?: RideSave[]; ropes?: number[][]; people: [string, PlayerSave][]; numbers?: [string, number][]; looks?: [name: string, look: number[], since: number][]; laid?: [number, number[]][]; slept?: [string, number][]; barred?: [string, string[]][];
}
/** What the owner of a server may do with its guests. Without one, nobody has such powers. */
export interface Ruler {
  barred(): string[];
  kick(by: Guest, target: Guest): void;
  ban(by: Guest, target: Guest): void;
  pardon(by: Guest, name: string): void;
}
/** What somebody who knocks says about their looks. */
export interface Likeness { look?: unknown; since?: unknown }
export interface RealmOptions { name: string; seed: number; flat?: boolean; helix?: boolean; mode: Mode; peaceful: boolean; duel: boolean; most: number; /** Whether people may talk to each other, yes if it is missing. */ voice?: boolean }

/** How close to a waystone somebody has to be to go to another one, and for how many ticks their animals wait to be brought along. */
const AT_STONE = 12, WAITS = 200;
const HEAR = 64, REACH = 3; // chunks kept awake around everybody, in each direction
/** Voices that carry over whole valleys, and effects that are seen from a little farther away. */
const VAST = new Set<unknown>(['dragon', 'barrow_king', 'pegasus']), WIDE = new Set(['blast', 'breath', 'mist']), TOLLS = new Set<unknown>(['gateEnd', 'stars', 'bolt']);
const NUMBERS = 250, EVER = 1e14;
const nameless = (n: string) => n.toLowerCase();

/** Arrows need the permission of the house to hurt a fellow player. */
class HouseThings extends Things {
  protected override wound(who: Person, a: Shot, amount: number, from: [number, number]) {
    if (!(a.by instanceof Guest)) return super.wound(who, a, amount, from);
    if (!(this.game as Realm).duel) return;
    const hit = who.hurt(amount, a.by === who ? 'their own arrow' : `an arrow from ${a.by.name}`, { from, push: a.push ?? 0.35, kind: 'arrow', ...(a.fire ? { fire: a.fire } : {}) });
    if (hit && a.dose) who.dose(a.dose, 1, a.by.name);
    (this.game as Realm).feud(a.by, who as Guest);
  }
  protected override touches(who: Person, a: Shot, brew: Brew) { return !EFFECT[brew.effect].bad || !(a.by instanceof Guest) || a.by === who || (this.game as Realm).duel; }
  /** Whoever threw it has already seen and heard that. */
  private known<T>(a: Shot, what: (by: Guest | null) => T): T {
    const r = this.game as Realm;
    r.ahead = a.by instanceof Guest && a.by.threw(a.id) ? a.by : null;
    const done = what(r.ahead);
    r.ahead = null;
    return done;
  }
  protected override thud(a: Shot, d: readonly [number, number, number], hit: Hit, fx: Fx, audio: Noises): boolean { return this.known(a, () => super.thud(a, d, hit, fx, audio)); }
  protected override shards(a: Shot, x: number, y: number, z: number, fx: Fx, audio: Noises) { this.known(a, () => super.shards(a, x, y, z, fx, audio)); }
  /** Their own gust has carried them off there as well. */
  protected override whirl(a: Shot, x: number, y: number, z: number, fx: Fx, audio: Noises) { this.known(a, (by) => super.whirl(a, x, y, z, fx, audio, [...this.game.people.filter((p) => p !== by), ...this.game.mobs.list, ...this.game.rides.list])); }
  /** Every screen shows how a piston moves a block, and moves whoever stands on it. */
  override slide(x: number, y: number, z: number, v: number, d: number) { super.slide(x, y, z, v, d); (this.game as Realm).nearby(x, z, ['slide', x, y, z, v, d]); }
}
/** Whoever sits at the oars, or in the saddle, moves the boat or the animal on their own computer. */
class HouseRides extends Rides {
  override guide(m: Mob) {
    const who = m.rider, s = who instanceof Guest ? who.state : null, b = m.body;
    if (!who || !s || s.ride !== m.seat.id) { m.drive(null); return; }
    this.trail(m, who, s.turn);
    b.onGround = s.grounded;
    b.landed = b.onGround ? b.fallen : 0;
    b.fallen = b.onGround || b.wet > 0.2 ? 0 : b.fallen + Math.max(0, b.py - b.y);
    sense(this.game.get, b, 0);
  }
  /** What somebody steers goes all the way to where their own computer has taken it by now. */
  bring(who: Guest) {
    who.hurry();
    const r = this.of(who), s = who.state;
    if (!r || s?.ride !== r.id) return;
    const { m } = r, { vx, vy, vz } = m;
    if (r instanceof Steed) { if (r.mob.guided) this.trail(r.mob, who, s.turn); } else if (r.boat && r.riders[0] === who) this.follow(r, who, s.turn);
    m.vx = vx; m.vy = vy; m.vz = vz; // no faster than it was
  }
  /** Whoever gets off leaves it there. */
  override alight(who: Person) { if (who instanceof Guest) this.bring(who); super.alight(who); }
  protected override helmed(r: Ride): boolean {
    const who = r.riders[0], s = who instanceof Guest ? who.state : null, { m } = r;
    if (!who || !s || s.ride !== r.id) return false;
    this.follow(r, who, s.turn);
    m.vx = m.x - m.px; m.vz = m.z - m.pz; m.vy = 0;
    r.row[0] = Math.max(-1, Math.min(1, s.push + s.side)); r.row[1] = Math.max(-1, Math.min(1, s.push - s.side));
    return true;
  }
}

/** The world as the server keeps it: everything that is shared happens here, for up to 32 people. */
export class Realm extends Stage {
  name: string;
  readonly mode: Mode;
  readonly duel: boolean;
  most: number;
  /** Where memory is short: how many pieces of land may be awake, and whether there is no room left for further changes to the world. */
  land = Infinity;
  full = false;
  readonly spawn: [number, number, number, number];
  /** Everybody connected, and among them those whose world is on screen. */
  readonly guests = new Map<number, Guest>();
  people: Guest[] = [];
  readonly belongings = new Map<string, PlayerSave>();
  readonly fx: Fx;
  readonly audio: Noises;
  readonly earshot: Earshot;
  readonly bans = new Bans();
  ruler: Ruler | null = null;
  log: (text: string) => void = () => {};
  onLeave: () => void = () => {};
  /** Set while something happens that the people themselves already show each other. */
  private hush = false;
  /** Who has already seen for themselves what happens right now. */
  ahead: Guest | null = null;
  /** Whose doings are being carried out. What follows from them at once has already happened on their screen. */
  private doer: Guest | null = null;
  private readonly sets = new Map<number, [number, number, number]>();
  /** Everybody keeps their number for as long as this world lasts. */
  private readonly numbers = new Map<string, number>();
  /** What everybody looks like who was ever here, and when they chose that, by the clock of their own computer. */
  private readonly looks = new Map<string, { look: Look; since: number }>();
  private asleep = '';
  /** For how many ticks there was nobody whose world was on screen yet. */
  private dozed = 0;
  private readonly pen = new Pen();
  private readonly out = new Pen();
  /** Traffic so far, for the curious. */
  sent = 0;

  constructor(pool: WorkerPool, o: RealmOptions, spawn?: Realm['spawn']) {
    const world = new World(o.seed, pool, worldKind(o));
    super(world);
    this.name = o.name; this.mode = o.mode; this.peaceful = o.peaceful; this.duel = o.duel; this.most = Math.min(MOST_PEOPLE, Math.max(1, o.most));
    this.things = new HouseThings(this);
    this.rides = new HouseRides(this);
    this.fx = this.relay<Fx>('fx', FX);
    this.audio = this.relay<Noises>('audio', AUDIO);
    this.earshot = new Earshot(o.voice !== false, () => this.shout(['voices', this.earshot.who]));
    world.dark = true;
    world.onBlock = (x, y, z, now, before) => { this.sim.changed(x, y, z, now, before); this.sets.set(pos(x, y, z), [x, y, z]); };
    world.onTorn = (x, y, z, side, v) => { this.torn(x, y, z, side, v); this.shout(['laid', x, y, z, side, 0], this.doer); };
    world.onChunk = (c) => { this.rides.arrive(c); this.mobs.arrive(c); this.sim.arrive(c); };
    if (world.terrain.helix) {
      const ev = new HelixEvents(this);
      ev.onChange = () => { for (const q of this.guests.values()) q.tell(['helixEvent', ev.view(q.name)]); };
      ev.onAnnounce = (text) => { this.shout(['say', null, text]); this.shout(['note', text]); this.log(text); };
      this.events = ev;
    }
    if (spawn) this.spawn = spawn; else { const v = vista(world.terrain); this.spawn = [v.x + 0.5, v.y, v.z + 0.5, v.yaw]; }
  }
  get creative() { return this.mode === 'creative'; }

  // ------------------------------------------------------------ telling people

  private relay<T>(what: 'fx' | 'audio', names: Record<string, number>): T {
    return Object.fromEntries(Object.keys(names).map((k) => [k, (...a: unknown[]) => { if (!this.hush) this.spread(what, k, a, this.ahead); }])) as T;
  }
  /** Passes an effect on to everybody close enough to notice, except the one who caused it. */
  private spread(what: 'fx' | 'audio', name: string, args: readonly unknown[], but: Guest | null) {
    const at = (what === 'fx' ? FX : AUDIO)[name]!, x = args[at] as number, z = args[at + 2] as number, far = WIDE.has(name) || args[0] === 'blast' || args[0] === 'bell' ? HEAR * 2 : name === 'voice' && VAST.has(args[0]) ? HEAR * 4 : TOLLS.has(name) || TOLLS.has(args[0]) || (typeof args[0] === 'string' && args[0].startsWith('horn')) ? HEAR * 5 : HEAR;
    let text = '';
    for (const g of this.people) if (g !== but && Math.abs(g.body.x - x) < far && Math.abs(g.body.z - z) < far) g.line.send((text ||= JSON.stringify([what, name, ...args])));
  }
  /** Tells everybody who is close to a spot. */
  nearby(x: number, z: number, m: FromServer) { let text = ''; for (const g of this.people) if (Math.abs(g.body.x - x) < 160 && Math.abs(g.body.z - z) < 160) g.line.send((text ||= JSON.stringify(m))); }
  override hung(x: number, y: number, z: number) { this.shout(['fire', x, y, z, (this.sim.fires.get(pos(x, y, z)) ?? []).map((r) => r.key)]); }
  override exhibited(x: number, y: number, z: number) { this.shout(['shown', x, y, z, this.sim.shown.get(pos(x, y, z)) ?? []]); }
  /** What somebody remembers about a waystone is only their business. */
  override marked(k: number, who: readonly string[]) { const { stones } = this.sim, s = stones.all.get(k); for (const g of this.guests.values()) if (who.includes(nameless(g.name))) g.tell(['stone', unX(k), unY(k), unZ(k), s && stones.knows(g, k) ? s.name : null, stones.owns(g, k)]); }
  override clad(x: number, y: number, z: number, side: number, v: number) { if (this.world.cover(x, y, z, side, v)) this.shout(['laid', x, y, z, side, v]); }
  shout(m: FromServer, but: Guest | null = null) { const text = JSON.stringify(m); for (const g of this.guests.values()) if (g !== but) g.line.send(text); }

  // ------------------------------------------------------------ coming and going

  /**
   * Lets somebody in, or says why not. A computer whose battery died never says goodbye, so its place still looks taken when
   * the player comes back: the same browser gets it at once, any other as soon as the old line turns out to be dead.
   */
  async admit(name: string, line: Line, like: Likeness = {}): Promise<Guest | string> {
    const same = this.called(name);
    if (same && !(line.me && same.line.me === line.me) && (await same.line.probe())) return `Somebody called ${same.name} is already here`;
    const now = this.called(name); // somebody may have come in meanwhile
    if (now && now !== same) return `Somebody called ${now.name} is already here`;
    if (now) this.leave(now, 'You came in from somewhere else');
    return this.guests.size >= this.most ? 'The server is full' : this.enter(name, line, like); // nothing may come between the check and this
  }
  called(name: string): Guest | undefined { return [...this.guests.values()].find((g) => nameless(g.name) === nameless(name)); }
  enter(name: string, line: Line, like: Likeness = {}): Guest {
    const id = this.number(nameless(name));
    const you = this.belongings.get(nameless(name)) ?? null, g = new Guest(id, name, line, this.creative, you, this.spawn), { look, since } = this.dress(nameless(name), id, like);
    g.look = look;
    this.shout(['join', id, name, pack(look)]);
    this.guests.set(id, g);
    const a = id * 2.4, r = id === 1 ? 0 : 1.5 + (id % 4), [sx, sy, sz, yaw] = this.spawn, w: Welcome = {
      id, world: this.name, seed: this.world.seed, ...(this.world.terrain.flat ? { flat: true } : {}), ...(this.world.terrain.helix ? { helix: true } : {}), mode: this.mode, peaceful: this.peaceful, duel: this.duel, spawn: [sx + Math.round(Math.cos(a) * r), sy, sz + Math.round(Math.sin(a) * r), yaw],
      clock: this.clock, days: this.days, sky: [this.weather.closed, this.weather.black], you, people: [...this.guests.values()].map((q) => [q.id, q.name, pack(q.look)]), since, signs: [...this.sim.signs], stones: this.sim.stones.of(g).map(([k, s]) => [k, s.name, this.sim.stones.owns(g, k)]), fires: [...this.sim.fires].map(([k, l]) => [k, l.map((r) => r.key)]),
      without: [...this.world.terrain.without], laid: this.world.laidOut(), shown: [...this.sim.shown], voices: this.earshot.who,
      ...(this.events ? { helixEvent: this.events.view(name) } : {}),
      ...(line.owner ? { owner: true, barred: this.ruler?.barred() ?? [] } : {}),
    };
    g.tell(['welcome', w]);
    line.send(putEdits(this.world.edits));
    this.log(`${name} joined (${this.guests.size} of ${this.most})`);
    return g;
  }
  private number(name: string): number {
    const had = this.numbers.get(name);
    if (had && !this.guests.has(had)) return had;
    const kept = new Set(this.numbers.values()), spare = Array.from({ length: NUMBERS }, (_, i) => i + 1).filter((n) => !this.guests.has(n)), n = spare.find((k) => !kept.has(k)) ?? spare[0]!;
    this.numbers.set(name, n);
    return n;
  }
  /**
   * What somebody looks like in here: whatever they chose last, on whichever computer that was. Whoever never chose keeps the first look they
   * came with. If somebody here already wears a jumper of that colour, theirs gets another one that nobody wears yet, as long as there is any.
   */
  private dress(name: string, id: number, like: Likeness): { look: Look; since: number } {
    const kept = this.looks.get(name), since = whole(like.since, 1, EVER) ? like.since : 0;
    if (kept && kept.since >= since) return kept;
    const look = unpack(like.look, stranger(id - 1)), own = (id - 1) % COLOURS, worn = new Set([...this.guests.values()].map((g) => g.look.top)), made = { look, since };
    if (!since && worn.has(look.top)) look.top = worn.has(own) ? CLOTHS.findIndex((_, i) => i < COLOURS && !worn.has(i)) : own;
    if (look.top < 0) look.top = own;
    this.looks.set(name, made);
    return made;
  }
  leave(g: Guest, why = '') {
    if (this.guests.get(g.id) !== g) return;
    this.guests.delete(g.id);
    this.people = this.people.filter((p) => p !== g);
    this.earshot.leave(g);
    (this.rides as HouseRides).bring(g);
    this.store(g);
    this.rides.alight(g);
    for (const m of this.mobs.list) if (m.foe === g) { m.foe = null; m.anger = 0; }
    this.shout(['leave', g.id]);
    g.line.close(why);
    this.onLeave();
    this.log(`${g.name} left${why ? `: ${why}` : ''} (${this.guests.size} of ${this.most})`);
  }
  /** The place comes from the last report, which is newer than the belongings. */
  private store(g: Guest) {
    const s = g.belongings, b = g.body;
    if (!s) return;
    if (g.state && !g.dead && s.health > 0) { const r = this.rides.of(g), seat = g.state.sits ? seatAt(this.get, Math.floor(b.x), Math.floor(b.y + 0.01), Math.floor(b.z)) : null; [s.x, s.y, s.z] = seat ? upFrom(this.get, seat, g.state.yaw) : [b.x, r instanceof Ride ? r.m.y + 0.65 : r ? r.m.y + 0.05 : b.y, b.z]; s.yaw = g.state.yaw; s.pitch = g.state.pitch; s.flying = this.creative && g.state.flying; if (g.state.gliding) s.gliding = true; else delete s.gliding; }
    this.belongings.set(nameless(g.name), s);
  }

  /** Tells somebody what the thing is called that they have just dropped or thrown, or that nothing came of it. */
  private christen(g: Guest, no: unknown, what?: { id: number }) { if (whole(no, 1, 1e12)) g.lies(no, what ? [what.id] : [], this.tick); }
  /** Whose turn it is with something that somebody asks for: whoever else is even closer to it comes first, no matter whose word was here sooner. */
  private queue(g: Guest, at: { x: number; y: number; z: number }, near: (q: Guest) => boolean): Guest[] {
    const off = ({ body: b }: Guest) => Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z), far = off(g);
    return [...this.people.filter((q) => q !== g && q.lively && near(q) && off(q) < far).sort((p, q) => off(p) - off(q)), g];
  }

  // ------------------------------------------------------------ listening

  hear(g: Guest, data: string | Uint8Array) {
    g.heard = Date.now();
    if (++g.messages > 1500) { this.leave(g, 'Too much at once'); return; }
    if (typeof data !== 'string') { const e = new Eye(data); if (data.byteLength === PERSON + 1 && e.u8() === STATE) g.moved(getPerson(e)); return; }
    let m: unknown;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    this.handle(g, m as unknown as FromClient);
  }
  private handle(g: Guest, m: FromClient) {
    switch (m[0]) {
      case 'here': if (!g.here) { g.here = true; this.people = [...this.people, g]; } return;
      case 'look': {
        // chosen this very moment, so it counts, even if the clock of that computer is slow
        const before = this.looks.get(nameless(g.name))?.since ?? 0, look = unpack(m[1], g.look);
        g.look = look;
        this.looks.set(nameless(g.name), { look, since: Math.max(whole(m[2], 1, EVER) ? m[2] : 1, before + 1) });
        this.shout(['look', g.id, pack(look)], g);
        return;
      }
      case 'break': case 'set': case 'feed': case 'ender': case 'open': case 'spark': case 'hang': case 'unpack': case 'sign': case 'lay': case 'show': case 'wake': case 'name': case 'bell':
        if (m[0] === 'open' && BOXES[m[1]] === -1) { const r = this.carrier(g, m[2]); if (r?.slots && hold(r.kind) === m[1]) { g.view = { kind: m[1], x: r.id, y: -1, z: 0, seq: g.view?.seq ?? 0, shown: '' }; this.show(g); } return; }
        // in order, and only once that part of the world is there
        if (g.later.length || !this.act(g, m, false)) { if (g.later.length < 2000) g.later.push({ m, since: this.tick }); }
        return;
      case 'drop': {
        const [, s, at, push, wait, no, dice] = m;
        if (!Array.isArray(s) || !ITEMS.has(s[0]) || !whole(s[1], 1, item(s[0]).stack) || !whole(s[2], 0, 65535) || !triple(at) || (push !== null && !triple(push, 4)) || !whole(wait, 0, 100) || !g.near(...at, 16)) { this.christen(g, no); return; }
        this.christen(g, no, this.things.drop(...at, bundle(s[0], s[1], s[2], decent(s[3])), push ?? undefined, wait, whole(dice, 0, DICE) ? new Rng(dice) : this.rng));
        return;
      }
      case 'shoot': {
        const [, at, v, damage, keep, fire, push, spectral, no] = m, right = triple(at) && triple(v, 8) && num(damage, 10) && whole(fire, 0, 200) && num(push, 3) && g.near(...at, 16); // whoever falls may be a good way ahead of what is known of them here
        this.christen(g, no, right ? this.things.shoot({ ...arrow(spectral === true ? 'spectral_arrow' : 'arrow'), x: at[0], y: at[1], z: at[2], vx: v[0], vy: v[1], vz: v[2], by: g, damage: Math.abs(damage), keep: keep === true, push: Math.abs(push), ...(fire ? { fire } : {}) }) : undefined);
        return;
      }
      case 'lob': {
        const [, at, v, key, wear, lore, no] = m, right = triple(at) && triple(v, 8) && lobbed(key) && whole(wear, 0, 65535) && g.near(...at, 16) && (key !== 'gust' || g.gust(at, v, this.tick));
        this.christen(g, no, right ? this.things.shoot({ ...thrown(bundle(key, 1, wear, decent(lore)), !this.creative), x: at[0], y: at[1], z: at[2], vx: v[0], vy: v[1], vz: v[2], by: g }) : undefined);
        return;
      }
      case 'rocket': { const [, at, fire] = m; if (triple(at) && typeof fire === 'string' && !g.dead && g.near(...at) && this.things.shots.length < 800) this.things.loft(...at, filled(fire), g); return; }
      // by now somebody on wings may be a good way ahead of what is known of them here
      case 'salute': { const [, at, v, text] = m, fire = typeof text === 'string' ? filled(text) : ''; if (triple(at) && triple(v, 8) && bang(unpacked(fire)) && g.near(...at, 30)) this.salute(...at, fire, v, g, g); return; }
      case 'hatch': {
        const [, key, at, coat, young] = m, egg = typeof key === 'string' && key.startsWith('egg_');
        if (typeof key !== 'string' || !hatches(key) || !triple(at) || !whole(coat, 0, 64) || g.dead || !g.near(...at) || (egg && !this.creative) || this.mobs.list.length > 1200) return;
        this.hatch(key, at, coat, young === true);
        return;
      }
      case 'shed': { const [, at, n] = m; if (triple(at) && whole(n, 1, MOST_FREED) && g.near(...at, 16)) this.things.shed(...at, n); return; }
      case 'hit': {
        const [, who, id, amount, push, fire, spoils, slow] = m, b = g.body;
        if (!num(amount, 60) || amount <= 0 || !num(push, 3) || !whole(fire, 0, 400) || !whole(spoils, 0, 3) || !whole(slow, 0, CRIPPLED) || g.dead) return;
        if (who === 'mob') { const q = this.mob(id); if (q && g.near(q.body.x, q.body.y, q.body.z, q.spec.boss ? 14 : 10)) q.hurt(amount, g, [b.x, b.z], push, { fire, spoils, slow }); return; }
        if (who === 'shot') { const a = this.things.shots.find((q) => q.id === id); if (a && g.near(a.x, a.y, a.z)) this.things.bat(a, g, g.gaze); return; }
        if (who === 'ride') { const r = this.ride(g, id); if (r) this.rides.strike(r, amount, g); return; }
        const p = this.guests.get(id);
        if (this.duel && p && p !== g && g.near(p.body.x, p.body.y, p.body.z)) { this.feud(g, p); p.hurt(amount, g.name, { from: [b.x, b.z], push, ...(fire ? { fire } : {}) }); }
        return;
      }
      case 'offer': {
        const [, id, key, what] = m, q = this.mob(id), s = key ? { key, n: 1 } : null;
        if (key !== '' && !ITEMS.has(key)) return;
        if (what === 'sit' || (what === 'ask' && q?.heeds(g))) { if (q && !g.dead && g.near(q.body.x, q.body.y, q.body.z)) { if (what === 'sit') q.order(g); else q.listen(g); } return; } // whatever is in their hands
        // only what they meant: since they saw it, it may have been won over, sheared or fed
        const done = q && !g.dead && g.near(q.body.x, q.body.y, q.body.z) && q.accepts(s, g) === what && q.offer(s, g);
        if (!done && s && !this.creative && costs(what, key) === 'one') g.tell(['give', key, 1, 0, false]);
        return;
      }
      case 'trade': {
        const [, id, i, n] = m, q = this.mob(id), t = whole(i, 0, 15) && whole(n, 1, 64) ? q?.wit?.wares[i] : undefined;
        if (!q || !t) return;
        const price = priced(t, q.collar & 3), rest = n - (!g.dead && g.near(q.body.x, q.body.y, q.body.z) ? q.wit!.deal(i, g, n) : 0);
        if (!rest) return;
        // somebody was quicker, or they have had enough: what was paid goes back, and so does what it brought
        if (!this.creative) for (const s of price) g.tell(['give', s.key, s.n * rest, 0, false]);
        g.tell(['owe', t.get.key, t.get.n * rest, t.get.wear ?? 0, t.get.lore ?? '']);
        return;
      }
      case 'hitch': {
        const [, to, x, y, z, key, paid] = m, e: Mob | Ride | Post | undefined = to === 'mob' ? this.mob(x) : to === 'ride' ? this.ride(g, x) : spot(x, y, z) && isPost(this.get(x, y, z)) ? new Post(x, y, z) : undefined, at = e && this.tethers.place(e);
        const done = e && at && !g.dead && g.near(at.x, at.y, at.z) && (key === '' || ITEMS.has(key)) ? this.tethers.use(g, e, key || null) : null;
        if (paid === true && !this.creative && done !== 'lead' && done !== 'start') g.tell(['give', 'rope', 1, 0, false]); // somebody was quicker
        return;
      }
      case 'ride': { if (whole(m[1], STEED, STEED * 2)) { const q = this.mob(m[1] - STEED); if (q && !g.dead && g.near(q.body.x, q.body.y, q.body.z) && q.accepts(null, g) === 'mount') this.rides.mount(q.seat, g); return; } const r = this.ride(g, m[1]); if (r) this.rides.mount(r, g); return; }
      case 'alight': this.rides.alight(g); return;
      case 'stoke': { const r = this.ride(g, m[1]); if (r?.kind === 'kiln_cart' || r?.kind === 'keg_cart') this.rides.stoke(r, g.body); return; }
      case 'launch': {
        const [, key, x, y, z, yaw] = m, boat = typeof key === 'string' && key.endsWith('_boat');
        if (typeof key !== 'string' || !isRide(key) || !num(x) || !num(y, 300) || !num(z) || !num(yaw) || !g.near(x, y, z)) return;
        if (this.rides.launched > 600 || (!boat && !isRail(this.get(Math.floor(x), Math.floor(y), Math.floor(z))))) { if (!this.creative) g.tell(['give', key, 1, 0, false]); return; }
        this.rides.launch(key, x, y, z, yaw);
        return;
      }
      case 'take': {
        const [, id, n, done] = m, no = id < 0 ? g.marks.get(id) ?? 0 : id, d = this.things.lying(no), own = g.threw(no) || (!!d && g.threw(d.id)); // it may have become part of another pile by now, or another one part of theirs
        const there = d && d.taken < 0 && (d.wait <= 0 || own) && (reaches(d, g) || g.near(d.m.x, d.m.y, d.m.z, own ? 16 : 5)); // whatever they have thrown away although it was never theirs comes back from there
        if (!whole(n, 1, 1024)) return;
        const hand = (q: Guest, k: number, found: boolean) => {
          if (found || d!.s.lore) q.tell(['give', d!.s.key, k, d!.s.wear ?? 0, found, d!.s.lore ?? '']); // they have the rest already
          if (k === d!.s.n) { d!.taken = 0; d!.by = q; } else d!.s.n -= k;
        };
        if (done === true) { const k = there ? Math.min(n, d.s.n) : 0; if (k) hand(g, k, false); g.tell(['took', id, k, this.tick]); return; }
        if (there) for (const q of this.queue(g, d.m, (p) => reaches(d, p))) { const k = Math.min(q === g ? n : q.room(d.s), d.s.n); if (k > 0) hand(q, k, true); if (d.taken >= 0) return; }
        return;
      }
      case 'pluck': {
        const [, id, done] = m, i = this.things.shots.findIndex((q) => q.id === id), a = this.things.shots[i], there = a?.keep && (a.home ? a.by === g : a.stuck) && (within(a, g) || g.near(a.x, a.y, a.z, 5));
        if (there) {
          const s = picked(a), q = done === true || a.home ? g : this.queue(g, a, (p) => within(a, p)).find((p) => p === g || p.room(s) > 0)!;
          this.things.shots.splice(i, 1);
          if (done !== true || a.kind === 'harpoon') q.tell(['give', s.key, 1, s.wear ?? 0, done !== true, s.lore ?? '']);
        }
        if (done === true) g.tell(['took', id, there ? 1 : 0, this.tick]);
        return;
      }
      case 'shift': if (whole(m[1], 0, 1e12) && Array.isArray(m[2]) && m[2].length <= 64) this.shift(g, m[1], m[2]); return;
      case 'shut': g.view = null; return;
      case 'forget': if (spot(m[1], m[2], m[3])) this.sim.stones.forget(g, pos(m[1], m[2], m[3])); return;
      case 'warp': if (spot(m[1], m[2], m[3]) && g.here && !g.dead && this.tick - g.went >= 10) this.warp(g, pos(m[1], m[2], m[3])); return;
      case 'visit': { const to = this.guests.get(m[1]); if (to && to !== g && g.here && !g.dead && this.tick - g.went >= 10) this.visit(g, to); return; }
      case 'kick': { if (!g.line.owner || !this.ruler || !whole(m[1], 1, NUMBERS)) return; const to = this.guests.get(m[1]); if (to && to !== g) this.ruler.kick(g, to); return; }
      case 'ban': { if (!g.line.owner || !this.ruler || !whole(m[1], 1, NUMBERS)) return; const to = this.guests.get(m[1]); if (to && to !== g) this.ruler.ban(g, to); return; }
      case 'pardon': { if (!g.line.owner || !this.ruler || typeof m[1] !== 'string') return; const who = m[1].replace(/\p{C}/gu, ' ').trim().slice(0, 20); if (who) this.ruler.pardon(g, who); return; }
      case 'fx': case 'audio': { const [what, name, ...args] = m; if (!proper(what, name, args)) return; this.spread(what, name, args, g); if (what === 'audio' && name === 'play' && /^(note_|horn|piano_)/.test(String(args[0]))) this.hark(args[1] as number, args[2] as number, args[3] as number); return; }
      case 'say': { const text = typeof m[1] === 'string' ? m[1].replace(/\p{C}/gu, ' ').trim().slice(0, 200) : ''; if (this.asked(g, text)) return; if (text) { this.shout(['say', g.name, text]); this.log(`${g.name}: ${text}`); } return; }
      case 'helixEvent': {
        if (!this.events) return;
        const op = m[1], arg = typeof m[2] === 'string' ? m[2].slice(0, 40) : undefined;
        if (op !== 'start' && op !== 'stop' && op !== 'act' && op !== 'reset') return;
        const res = this.events.command(op, arg, g);
        if (!res.ok && res.reason) g.tell(['note', res.reason]);
        return;
      }
      case 'voice': g.tell(['voice', this.earshot.word(g)]); return;
      case 'died': { const cause = typeof m[1] === 'string' ? m[1].replace(/\p{C}/gu, ' ').slice(0, 60) : 'something'; this.shout(['say', null, `${g.name} fell. Undone by ${cause}`]); this.log(`${g.name} fell. Undone by ${cause}`); return; }
      case 'keep': { const s = tidy(m[1]); if (s) { g.belongings = s; this.store(g); } return; }
    }
  }
  /** `/weather rain`: only where everybody has everything anyway. */
  private asked(g: Guest, text: string): boolean {
    const how = wished(text);
    if (how === null) return false;
    if (!this.creative) g.tell(['say', null, 'The weather does as it pleases here. Only creative worlds let you choose']);
    else if (!how) g.tell(['say', null, `Say /weather ${SKIES.join(', /weather ')}`]);
    else { this.weather.set(how); this.shout(['say', null, `${g.name} asked for ${MADE[how]}`]); }
    return true;
  }
  /** A boat or cart within reach. */
  private ride(g: Guest, id: unknown): Ride | undefined { const r = this.rides.list.find((q) => q.id === id); return r && !g.dead && g.near(r.m.x, r.m.y, r.m.z) ? r : undefined; }
  /** The same, or an animal with crates on its back. */
  private carrier(g: Guest, id: unknown): Ride | Steed | undefined { const r = typeof id === 'number' ? this.rides.bearer(id) : undefined; return r && !g.dead && g.near(r.m.x, r.m.y, r.m.z) ? r : undefined; }
  private mob(id: unknown): Mob | undefined { return this.mobs.list.find((q) => q.id === id && !q.dead); }
  /** Brings somebody to somebody else, also when those are on such a way themselves. What they rode or led stays where it is. */
  private visit(g: Guest, to: Guest) {
    const s = to.state;
    if (!to.here || !s || s.dead) { g.tell(['say', null, s?.dead ? `${to.name} has just fallen. Try again in a moment` : `${to.name} is still on the way here`]); return; }
    const goal = this.tick - to.went < 60 ? to.goal : null, b = goal ?? to.body, flying = goal?.flying ?? (this.creative && s.flying), host = { x: b.x, y: b.y, z: b.z, yaw: goal?.yaw ?? s.yaw, flying };
    const at = s.climbing && !goal ? null : beside(this.get, host, this.people.filter((p) => p !== g && p !== to).map((p) => p.body)), [x, y, z] = at ?? [b.x, b.y, b.z], yaw = at ? Math.atan2(x - b.x, z - b.z) : host.yaw;
    this.rides.alight(g);
    const ropes = Math.hypot(x - g.body.x, y - g.body.y, z - g.body.z) > SNAP - 3 ? this.tethers.part(g) : 0;
    if (ropes && !this.creative) g.tell(['give', 'rope', ropes, 0, false]);
    g.went = this.tick;
    g.along = null;
    g.goal = { x, y, z, yaw, flying };
    g.tell(['whisk', x, y, z, yaw, flying, to.name]);
    to.tell(['say', null, `${g.name} came to you`]);
    this.log(`${g.name} went to ${to.name}`);
  }
  /**
   * Brings somebody to a waystone they remember, with the animals they lead, ride, or have with them. They have to stand at another one or hold up what
   * carries them there from anywhere. Their own computer takes the price, as it keeps everything else that belongs to them.
   */
  private warp(g: Guest, k: number) {
    const { stones } = this.sim, x = unX(k), y = unY(k), z = unZ(k);
    if (!stones.knows(g, k)) { g.tell(['stone', x, y, z, null, false]); return; }
    if (!this.creative && ![g.holding, g.aside].some((key) => key !== null && key in WARPS) && !stones.of(g).some(([q]) => q !== k && g.near(unX(q), unY(q), unZ(q), AT_STONE))) return;
    const company = stones.company(g), at = doorstep(k, this.world.known(x, y, z) ?? 0);
    this.rides.alight(g);
    const ropes = this.tethers.part(g, company);
    if (ropes && !this.creative) g.tell(['give', 'rope', ropes, 0, false]);
    g.went = this.tick;
    g.goal = { ...at, flying: false };
    g.along = { k, with: company };
    g.tell(['warp', x, y, z]);
    this.log(`${g.name} went to the waystone ${stones.all.get(k)!.name}`);
  }
  /** Somebody goes through a portal. Their own computer takes them there, and knows where their bed is. */
  override ferry(p: Person, to: readonly [number, number, number] | null, yaw: number, where: string, along: readonly Mob[]) {
    const g = p as Guest;
    this.rides.alight(g);
    const ropes = this.tethers.part(g, along);
    if (ropes && !this.creative) g.tell(['give', 'rope', ropes, 0, false]);
    g.went = this.tick;
    g.along = null;
    g.goal = to && { x: to[0], y: to[1], z: to[2], yaw, flying: false };
    g.tell(to ? ['whisk', ...to, yaw, false, where, true] : ['home']);
    this.log(`${g.name} went to ${where}`);
  }
  override get cradle(): readonly [number, number, number] { const [x, y, z] = this.spawn; return [x, y, z]; }
  /** Their animals follow in the very tick in which they are there themselves. */
  private follow() {
    for (const g of this.people) if (g.along) {
      if (!g.goal) { this.sim.stones.bring(g, g.along.with, g.along.k); g.along = null; } else if (this.tick - g.went > WAITS) g.along = null;
    }
  }
  /** Wolves take sides when people fight. */
  feud(a: Guest, b: Guest) { this.mobs.rally(a, b); this.mobs.rally(b, a); }
  /** Whoever has thrown it tells what became of doors and switches: on their screen that has happened already. */
  override rattle(x: number, y: number, z: number) { if (!this.ahead) super.rattle(x, y, z); }
  /** Fireworks need the permission of the house as well. */
  override allows(by: Person | null, who: Person) { if (!(by instanceof Guest) || by === who) return true; if (this.duel) this.feud(by, who as Guest); return this.duel; }

  /** Does something to a block for somebody. Returns false when that place is not loaded yet; `anyway` settles it regardless. */
  private act(g: Guest, m: FromClient, anyway: boolean): boolean {
    const own = m[0] === 'break' || m[0] === 'set', [x, y, z] = (own ? m.slice(2, 5) : m[0] === 'open' ? m.slice(2, 5) : m.slice(1, 4)) as [number, number, number];
    if (!spot(x, y, z)) return true;
    const loaded = this.world.loaded(x, z), wind = m[0] === 'set' && !g.near(x, y, z, 12) && blown(m[6]) === m[5] && g.blew(x, y, z, this.tick); // a gust of theirs reaches farther than their hands, and what it did nobody has to wait for
    if (!loaded && !anyway && !wind) return false;
    const full = own && this.full, near = !full && (wind || g.near(x, y, z, 12)), v = this.get(x, y, z);
    if (full) g.hear('This world has no room for further changes');
    if (m[0] === 'break' || m[0] === 'set') {
      if (!whole(m[1], 0, 1e12)) return true;
      g.ack = Math.max(g.ack, m[1]);
      g.fix.set(pos(x, y, z), [x, y, z]);
    }
    this.hush = true;
    this.doer = g;
    let done = false;
    if (m[0] === 'break') {
      // whoever broke it has rolled the same dice, provided they saw the same block
      const [, no, , , , was, how, dice] = m, ids: number[] = [], r = whole(dice, 0, DICE) && v === was ? new Rng(dice) : null;
      if ((done = near && loaded && (v & 255) === (was & 255))) this.breakBlock(x, y, z, { ...breaking(whole(how, 0, 6) && !this.creative ? how : 0), ...(r && { luck: { dice: r, lay: (X, Y, Z, s) => { ids.push(this.things.drop(X, Y, Z, s, undefined, 10, r).id); } } }) });
      if (dice !== undefined) g.lies(no, ids, this.tick);
    }
    else if (m[0] === 'set') {
      const to = m[5], before = m[6];
      if (near && voxelOk(to) && voxelOk(before) && (this.creative || B.caged(to) < 0)) {
        if (!loaded) { if ((done = !wind || ((this.world.known(x, y, z) ?? before) & 255) === (before & 255)) && this.world.apply(x, y, z, to)) this.sets.set(pos(x, y, z), [x, y, z]); }
        else if ((v & 255) === (before & 255)) { done = true; this.world.set(x, y, z, to); if (B.RUGS.has(v & 255) && covers(to) && this.world.cover(x, y, z, UNDER, v)) this.shout(['laid', x, y, z, UNDER, v], g); if ((to & 255) !== (v & 255)) this.sim.placed(x, y, z, to & 255, g); else if (B.faced(to) && !B.faced(v)) this.mobs.crown(x, y, z); }
      }
    }
    this.hush = false;
    this.doer = null;
    if (own && !done) g.mend.push([x, y, z]);
    if (m[0] === 'feed' && near && loaded) this.sim.nourish(x, y, z);
    if (m[0] === 'spark' && near && loaded) this.sim.machines.ignite(x, y, z);
    if (m[0] === 'hang' && near && loaded && typeof m[4] === 'string' && ITEMS.has(m[4]) && hangs(m[4]) && !this.sim.hang(x, y, z, m[4])) g.tell(['give', m[4], 1, 0, false]); // somebody was quicker
    if (m[0] === 'unpack' && near && loaded && typeof m[4] === 'string') this.sim.unpack(x, y, z, m[4]);
    if (m[0] === 'wake' && near && loaded) { const { stones } = this.sim, k = pos(x, y, z), knew = stones.knows(g, k); if (stones.wake(g, k) && knew) this.marked(k, [nameless(g.name)]); }
    if (m[0] === 'name' && near && typeof m[4] === 'string') this.sim.stones.rename(g, pos(x, y, z), m[4]);
    if (m[0] === 'sign' && near && loaded && (v & 255) === B.SIGN && typeof m[4] === 'string') { const text = wording(m[4]); this.sim.signs.set(pos(x, y, z), text); this.shout(['sign', x, y, z, text]); }
    if (m[0] === 'lay') {
      const [, , , , side, to, before, paid] = m;
      if (!whole(side, 0, UNDER) || !whole(to, 0, 65535) || !whole(before, 0, 65535)) return true;
      const now = this.world.laidAt(x, y, z, side), fits = !to || (side === UNDER ? voxelOk(to) && B.RUGS.has(to & 255) && covers(v) : !!COVERS[to] && coverable(v)), back = paid === true && !this.creative;
      if (near && loaded && fits && now === before) { this.world.cover(x, y, z, side, to); this.shout(['laid', x, y, z, side, to], g); return true; }
      g.tell(['laid', x, y, z, side, now]); // somebody was quicker
      const [spent, got] = [back && fits ? sheetKey(side, to) : null, back && (side !== UNDER || B.RUGS.has(before & 255)) ? sheetKey(side, before) : null];
      if (spent) g.tell(['give', spent, 1, 0, false]);
      if (got) g.tell(['owe', got, 1, 0]);
    }
    if (m[0] === 'show') {
      const [, , , , i, s] = m, put = Array.isArray(s) ? slotOf({ key: s[0], n: 1, wear: s[2], lore: s[3] }) : null, was = near && loaded && whole(i, 0, 15) && (put || !s) ? this.sim.exhibit(x, y, z, i, put) : undefined, back = was === undefined ? put : was;
      if (back && !this.creative) g.tell(['give', back.key, 1, back.wear ?? 0, false, back.lore ?? '']);
    }
    if (m[0] === 'bell' && near && loaded && B.stationOf(v) === 'bell') this.sim.posts.heard(x, y, z);
    if (m[0] === 'ender' && near && loaded && B.guiseOf(v)?.key === 'ender_chest') this.guard(x, y, z, g);
    if (m[0] === 'open' && near && loaded) {
      const kind = m[1];
      if ((v & 255) === BOXES[kind] && (kind !== 'fridge' || ((v >> 12) === 0 && !((v >> 8) & 8)))) { g.view = { kind, x, y, z, seq: g.view?.seq ?? 0, shown: '' }; this.show(g); this.guard(x, y, z, g); }
    }
    return true;
  }

  // ------------------------------------------------------------ crates and kilns

  private slots(g: Guest): Slot[] | null {
    const v = g.view;
    if (!v) return null;
    const slots = this.sim.box(v.kind, [v.x, v.y, v.z]);
    if (!slots) g.view = null;
    return slots;
  }
  private show(g: Guest, always = false) {
    const slots = this.slots(g), v = g.view;
    if (!slots || !v) return;
    const k = B.HEARTHS.has(BOXES[v.kind]) ? this.sim.kiln(v.x, v.y, v.z) : { burn: 0, burnMax: 0, cook: 0 }, seen = JSON.stringify([slots, Math.ceil(k.burn / 5), Math.ceil(k.cook / 5)]);
    if (seen === v.shown && !always) return;
    v.shown = seen;
    g.tell(['box', v.seq, slots, k.burn, k.burnMax, k.cook]);
  }
  /** Somebody moved things. What does not add up any more, because others were quicker, is settled with them. */
  private shift(g: Guest, seq: number, moves: readonly Shift[]) {
    const slots = this.slots(g), v = g.view, crate = !!v && !B.HEARTHS.has(BOXES[v.kind]), kiln = slots && v && B.KILNS.has(BOXES[v.kind]) ? this.sim.kiln(v.x, v.y, v.z) : null;
    const good = moves.filter((q) => Array.isArray(q) && whole(q[0], 0, (slots?.length ?? 27) - 1) && ITEMS.has(q[1]) && whole(q[2], 0, 65535) && whole(q[3], -64, 64) && q[3] !== 0);
    for (const [i, key, wear, n, text] of good) if (n < 0) {
      const s = slots?.[i], lore = decent(text) ?? '', k = s && s.key === key && (s.wear ?? 0) === wear && (s.lore ?? '') === lore ? Math.min(s.n, -n) : 0;
      if (k && slots) { s!.n -= k; if (!s!.n) slots[i] = null; }
      if (k && kiln?.xp && i === 2) { const xp = portion(kiln.xp); kiln.xp = 0; if (xp) g.learn(xp); }
      if (k < -n) g.tell(['owe', key, -n - k, wear, lore]);
    }
    for (const [i, key, wear, n, text] of good) if (n > 0) {
      const s = bundle(key, n, wear, decent(text));
      let left = slots ? stow(slots, s, [i]) : n;
      if (left && slots && crate) left = stow(slots, { ...s, n: left });
      if (left) g.tell(['give', key, left, wear, false, s.lore ?? '']);
    }
    if (g.view) { g.view.seq = seq; this.show(g, true); }
  }

  // ------------------------------------------------------------ twenty times a second

  /** Returns false when nobody is there and the world rests. */
  step(): boolean {
    this.world.pool.pump(8);
    for (const g of this.guests.values()) g.next();
    if (!this.people.length) { if (this.guests.size) { if (this.dozed++ % 5 === 0) this.wake(); this.flush(); } return false; }
    this.tick++;
    this.clock++;
    if (this.clock >= DAY) { this.clock -= DAY; this.days++; }
    this.skies.tick();
    this.darken();
    if (this.tick % 20 === 0) { for (const g of this.guests.values()) g.messages = 0; this.earshot.tick(); this.shout(['pings', [...this.guests.values()].flatMap((g) => [g.id, g.ping])]); }
    if (this.tick % 5 === 1) this.wake();
    this.follow();
    for (const g of this.people) while (g.later.length) { const l = g.later[0]!; if (!this.act(g, l.m, this.tick - l.since > 200)) break; g.later.shift(); }
    this.mobs.tick();
    this.things.tick();
    this.sim.tick();
    this.events?.tick();
    this.tethers.tick();
    this.rides.tick();
    this.flock.tick();
    this.night();
    for (const g of this.people) if (g.view) this.show(g);
    this.flush();
    this.birds();
    this.report();
    return true;
  }
  /** How far around everybody the land is kept awake: less far where memory is short and people are scattered. */
  private reach(): number {
    if (this.land === Infinity) return REACH;
    const around = (r: number) => { const all = new Set<number>(); for (const { body: b } of this.guests.values()) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) all.add(chunkKey((Math.floor(b.x) >> 5) + i, (Math.floor(b.z) >> 5) + j)); return all.size; };
    let r = REACH;
    while (r > 1 && around(r + 1) > this.land) r--; // the light at the rim depends on the land behind it
    return r;
  }
  /** Loads the surroundings of everybody, also of those who are still on the way in, and puts away what nobody is near to any more. */
  private wake() {
    const w = this.world, now = this.tick / 20, seen = new Set<number>(), R = this.reach(), all = [...this.guests.values()];
    w.crowd = all.map((p) => p.body);
    for (const p of all) {
      const cx = Math.floor(p.body.x) >> 5, cz = Math.floor(p.body.z) >> 5;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const k = chunkKey(cx + i, cz + j); if (!seen.has(k)) { seen.add(k); w.ensureMesh(cx + i, cz + j, now); } }
    }
    // a dragon has its summit beneath it, no matter from how far away somebody watches it
    for (const [x, z] of this.mobs.giants.homes()) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) w.ensureMesh((Math.floor(x) >> 5) + i, (Math.floor(z) >> 5) + j, now);
    if (this.tick % 100 === 1) w.evict(now, (R + 2) * 32, (c) => { this.mobs.leave(c); this.rides.leave(c); });
  }
  private night() {
    let asleep = 0, ready = 0, alive = 0;
    for (const g of this.people) { if (g.dead) continue; alive++; g.bed = g.state?.asleep ? g.bed + 1 : 0; if (g.bed) asleep++; if (g.bed >= 64) ready++; }
    const needed = Math.max(1, Math.ceil(alive / 2)), key = asleep ? `${asleep}/${needed}` : '';
    if (key !== this.asleep) { this.asleep = key; if (asleep) this.shout(['sleep', asleep, needed]); }
    if (ready < needed) return;
    if (this.clock > 200) this.days++;
    this.clock = 60;
    this.weather.pass();
    for (const g of this.people) { if (g.bed) this.rest(g); g.bed = 0; }
    this.shout(['morning', this.days]);
  }
  /** Sends out what changed about the blocks. */
  private flush() {
    const all: number[] = [];
    const add = (to: number[], [x, y, z]: [number, number, number]) => { const v = this.world.known(x, y, z); if (v !== undefined) to.push(x, y, z, v); };
    for (const s of this.sets.values()) add(all, s);
    for (const g of this.guests.values()) {
      if (!all.length && !g.fix.size && g.told === g.ack) continue;
      let list = all;
      if (g.fix.size) { list = [...all]; for (const [k, s] of g.fix) if (!this.sets.has(k)) add(list, s); g.fix.clear(); }
      g.told = g.ack;
      g.tell(['sets', g.ack, list]);
      for (const [x, y, z] of g.mend.splice(0)) for (let side = 0; side <= UNDER; side++) { const v = this.world.laidAt(x, y, z, side); if (v) g.tell(['laid', x, y, z, side, v]); }
    }
    this.sets.clear();
  }
  /** Tells everybody what the birds and insects around them are about to do, once for each thing they do. */
  private birds() {
    const { list } = this.flock, there = new Map(list.map((f) => [f.id, f]));
    for (const g of this.people) {
      if (g.line.backlog > 1e6) continue;
      const news: FlierState[] = [], gone: number[] = [], b = g.body, off = (f: { x: number; z: number }) => Math.max(Math.abs(f.x - b.x), Math.abs(f.z - b.z));
      for (const f of list) if (off(f) < f.wild.far + 10 && g.birds.get(f.id) !== f.news && news.length < 400) { g.birds.set(f.id, f.news); news.push(f); }
      for (const id of g.birds.keys()) { const f = there.get(id); if (!f || off(f) > f.wild.far + 30) { g.birds.delete(id); gone.push(id); } }
      if (!news.length && !gone.length) continue;
      putFlock(this.out, this.tick, news, gone);
      this.sent += this.out.at;
      g.line.send(this.out.done());
    }
  }
  /** Tells everybody where everything is, as far as it matters to them. */
  private report() {
    const p = this.pen, { drops, falling, shots, orbs } = this.things, owners = new Map([...this.guests.values()].map((g) => [nameless(g.name), g.id]));
    const end = (e: End): EndState => (e instanceof Post ? { kind: 'post', x: e.x, y: e.y, z: e.z } : e instanceof Ride ? { kind: 'ride', id: e.id } : e instanceof Guest ? { kind: 'person', id: e.id } : { kind: 'mob', id: (e as Mob).id });
    p.at = 0;
    const mark = <T>(l: readonly T[], far: number | ((q: T) => number), size: number, at: (q: T) => { x: number; z: number }, put: (q: T) => void) => l.map((q) => { const { x, z } = at(q), from = p.at; put(q); return { x, z, from, far: typeof far === 'number' ? far : far(q), size }; });
    const groups = [
      mark(this.people.filter((g) => g.state), 1e9, PERSON, (g) => g.body, (g) => putPerson(p, g.state!)),
      mark(this.mobs.list, (m) => (m.spec.boss ? 320 : 112), MOB, (m) => m.body, (m) => { const b = m.body; putMob(p, { glowing: !!m.has('glowing'), id: m.id, kind: m.kind, x: b.x, y: b.y, z: b.z, vy: b.vy, yaw: m.yaw, headYaw: m.headYaw, headPitch: m.headPitch, stride: m.stride, gait: m.gait, graze: m.graze, strike: m.strike, swell: m.swell, grow: m.grow, dye: m.dye, seed: m.seed, gone: m.gone, dead: m.dead, hurt: m.hurtTime > 0, sheared: m.sheared, keen: m.grow > 0 || (!m.love && !m.rest), aloft: !b.onGround, burning: m.burning, saddled: m.saddled, sits: m.sits || !!m.on, naps: m.naps, begs: m.begs, mad: m.mad, laden: m.laden, poor: m.poor, packed: !!m.packs, petted: m.fondled > 0, waits: m.waits, coat: m.coat, collar: m.collar, rider: m.rider instanceof Guest ? m.rider.id : 0, owner: m.owner === null ? 0 : owners.get(m.owner) ?? ABSENT, life: clamp(m.hp / m.full, 0, 1), gift: m.gift, aim: m.aim instanceof Guest ? m.aim.id : 0, held: m.held, act: m.act, high: m.on ? ASTRIDE : m.high }); }),
      mark(drops, 60, DROP, (d) => d.m, (d) => putDrop(p, { id: d.id, x: d.m.x, y: d.m.y, z: d.m.z, key: d.s.key, n: d.s.n, wear: d.s.wear ?? 0, age: d.age, seed: d.seed, ready: d.wait <= 0, lore: runic(d.s) ? 1 : d.s.lore ? 2 : 0, by: d.taken >= 0 && d.by instanceof Guest ? d.by.id : 0 })),
      mark(falling, 120, FALL, (f) => f.m, (f) => putFall(p, { id: f.id, x: f.m.x, y: f.m.y, z: f.m.z, v: f.v })),
      mark(shots, 120, SHOT, (a) => a, (a) => putShot(p, a.by instanceof Mob ? { ...a, wild: true } : a.home && a.by instanceof Guest ? { ...a, to: a.by.id } : a)),
      mark(this.rides.list, 128, RIDE, (r) => r.m, (r) => { const who = (i: number) => { const q = r.riders[i]; return q instanceof Guest ? q.id : 0; }; putRide(p, { id: r.id, kind: r.kind, x: r.m.x, y: r.m.y, z: r.m.z, yaw: r.yaw, pitch: r.pitch, shake: r.shake, lit: r.lit, riders: [who(0), who(1)], row: r.row }); }),
      mark(orbs, 48, ORB, (o) => o.m, (o) => putOrb(p, { id: o.id, x: o.m.x, y: o.m.y, z: o.m.z, n: o.n })),
      mark(this.tethers.list, 112, TETHER, (t) => this.tethers.place(t.a), (t) => putTether(p, { id: t.id, a: end(t.a), b: end(t.b) })),
    ];
    for (const g of this.people) {
      if (g.line.backlog > 1e6) continue; // too slow to keep up; the next report says it all again
      const o = this.out, b = g.body, mine = groups.map((l) => l.filter((r) => Math.abs(r.x - b.x) < r.far && Math.abs(r.z - b.z) < r.far));
      o.at = 0;
      putHead(o, this.tick, this.clock, this.days, [this.weather.closed, this.weather.black], mine.map((l) => l.length));
      for (const l of mine) for (const r of l) o.copy(p, r.from, r.size);
      this.sent += o.at;
      g.line.send(o.done());
    }
  }

  // ------------------------------------------------------------ keeping

  save(): RealmSave {
    for (const g of this.guests.values()) this.store(g);
    return { name: this.name, seed: this.world.seed, ...(this.world.terrain.flat ? { flat: true } : {}), ...(this.world.terrain.helix ? { helix: true } : {}), mode: this.mode, peaceful: this.peaceful, clock: this.clock, days: this.days, weather: this.weather.save(), spawn: this.spawn, laid: this.world.laidOut(), sim: this.sim.save(), mobs: this.mobs.save() as RealmSave['mobs'], drops: this.things.save(), rides: this.rides.save(), ropes: this.tethers.save(), people: [...this.belongings], numbers: [...this.numbers], looks: [...this.looks].map(([name, { look, since }]) => [name, pack(look), since]), slept: [...this.slept], ...(this.bans.size ? { barred: this.bans.save() } : {}) };
  }
  restore(s: RealmSave) {
    this.world.layOut(s.laid ?? []);
    this.clock = s.clock; this.days = s.days;
    this.weather.restore(s.weather);
    this.sim.restore(s.sim, s.mobs.chunks); this.mobs.restore(s.mobs); this.things.restore(s.drops); this.rides.restore(s.rides ?? []); this.tethers.restore(s.ropes ?? []);
    for (const [name, v] of s.people) { const t = tidy(v); if (t) this.belongings.set(name, t); }
    for (const [name, n] of s.numbers ?? []) if (whole(n, 1, NUMBERS)) this.numbers.set(name, n);
    for (const name of this.belongings.keys()) this.number(name); // from before numbers were kept
    for (const [name, day] of s.slept ?? []) if (typeof name === 'string' && whole(day, 0, 1e9)) this.slept.set(name, day);
    for (const [name, look, since] of s.looks ?? []) if (typeof name === 'string') this.looks.set(name, { look: unpack(look), since: whole(since, 0, EVER) ? since : 0 });
    this.bans.restore(s.barred);
  }
}
