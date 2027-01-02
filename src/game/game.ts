import { Vector3, Vector4 } from 'three';
import { clamp, damp, smoothstep } from '../core/math.ts';
import { Ride, Steed, perchOf, type RideSave } from '../entity/rides.ts';
import type { Post } from '../entity/tethers.ts';
import { Crystals } from '../entity/crystals.ts';
import { Gateglow } from '../entity/gateglow.ts';
import { Grimoire } from '../entity/grimoire.ts';
import { Inmates } from '../entity/inmates.ts';
import { Chimneys } from '../entity/chimneys.ts';
import { Parlour } from '../entity/parlour.ts';
import { Script } from '../entity/script.ts';
import { Settler } from '../entity/wits/folk.ts';
import { Aviary } from '../entity/aviary.ts';
import { Bells } from '../entity/bells.ts';
import { tint, type DropSave } from '../entity/things.ts';
import { Mobs, costs, filled, type Extra, type Mob } from '../entity/mobs.ts';
import { SPECIES } from '../entity/species.ts';
import { lightOn } from '../entity/body.ts';
import { Figure } from '../entity/figure.ts';
import { carry } from '../entity/grip.ts';
import type { Look } from '../entity/look.ts';
import type { Sound } from '../audio/audio.ts';
import { EchoFlock, EchoMobs, EchoRides, EchoTethers, EchoThings } from '../net/echo.ts';
import type { Link } from '../net/link.ts';
import type { Peer } from '../net/peers.ts';
import { DICE, breaking, howOf, type Welcome } from '../net/wire.ts';
import type { Ui } from '../ui/ui.ts';
import type { Engine, FrameInfo } from '../render/engine.ts';
import type { Effects } from '../render/effects.ts';
import type { PartLight } from '../render/fur.ts';
import { Airs } from '../render/airs.ts';
import { VIEW_PROJ } from '../render/boxes.ts';
import { LINE, type P3 } from '../render/cords.ts';
import { G, LAMPS } from '../render/globals.ts';
import { Hand, type HandState } from '../render/hand.ts';
import * as B from '../world/blocks.ts';
import { FLAT_Y, SEA } from '../world/gen/terrain.ts';
import { END, realmOf } from '../world/realms.ts';
import type { World } from '../world/world.ts';
import { Fitting } from './fitting.ts';
import type { HelixEventOp, HelixEvents } from './helix_events.ts';
import { PLACES, tinder } from './gates.ts';
import type { Stack } from './inventory.ts';
import { GLOW, ITEMS, hatches } from './items.ts';
import { HIP, type Cell } from './furnish.ts';
import { LYING, ease, fluidLevel, free, raycast, solids, type Mover } from './physics.ts';
import { drawRopes } from './ropes.ts';
import { runic } from './runes.ts';
import { Player, noInput, type Input, type Mode, type PlayerSave } from './player.ts';
import { unX, unY, unZ } from './places.ts';
import { FACING, hold, pos, wording, type BoxKind, type SimSave } from './sim.ts';
import { vista } from './spawn.ts';
import { DAY, Stage, type Breaking, type Person } from './stage.ts';
import { STROKE, Use } from './use.ts';
import { VIOLET } from './violet.ts';
import { WARPS, christened, fare } from './waystones.ts';
import type { Wearer } from './wearer.ts';
import { MADE, SKIES, wished, type WeatherSave } from './weather.ts';

/** How far in front of the eyes the tip of a fishing rod is, in metres. */
const REACH = 1.8;
const NOTHING = [null, null, null, null];
/** Ticks it takes to get dark before the player is whisked away, and how long it stays dark at the other end. */
const DUSK = 6, HUSH = 3;
/** How far a light in the hand of somebody with a headset stays away from a wall, in metres. */
const APART = 0.25;
/** How many flames there are on burning bodies at most, all together. */
const FLAMES = 260;

export interface Stats { mined: number; placed: number; hunted: number; crafted: number; deaths: number; walked: number }
export interface GameSave {
  clock: number;
  days: number;
  mode: Mode;
  peaceful: boolean;
  spawn: [number, number, number, number];
  player: PlayerSave;
  sim: Omit<SimSave, 'time'>;
  weather?: WeatherSave;
  mobs: ReturnType<Mobs['save']>;
  drops: DropSave[];
  rides?: RideSave[];
  ropes?: number[][];
  slept?: [string, number][];
  laid?: [number, number[]][];
  stats: Stats;
}

/**
 * The world on this screen: advances twenty times a second, draws as often as the screen allows. Without a link everything
 * happens here. With one, a server looks after the world, and only the player's own body and hands are reckoned here.
 */
export class Game extends Stage {
  readonly engine: Engine;
  /** What the player does is heard and seen by the others as well... */
  readonly audio: Sound;
  readonly fx: Effects;
  /** ...except for what goes through here. */
  readonly sound: Sound;
  readonly ui: Ui;
  readonly link: Link | null;
  readonly player: Player;
  readonly people: readonly Player[];
  readonly use: Use;
  stats: Stats = { mined: 0, placed: 0, hunted: 0, crafted: 0, deaths: 0, walked: 0 };
  input: Input = noInput();
  paused = false;
  /** Ticks spent in bed, 0 = awake. */
  asleep = 0;
  /** Settings that shape the picture. */
  fov = 74;
  bobbing = true;
  private acc = 0;
  private facing = 0;
  private readonly hand = new Hand();
  private readonly other = new Hand(true);
  private readonly handLight: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  /** What the right and the left hand do. */
  private readonly hands = [false, true].map((): HandState => ({ item: null, runed: false, swing: 0, pace: 0, walked: 0, eat: -1, draw: -1, spectral: false, guard: false, pet: -1, away: false, turnX: 0, turnY: 0, lift: 0, light: this.handLight }));
  private readonly figure: Figure;
  private readonly bodyLight: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  /** The player seen through their own eyes (0), from behind (1) or from the front (2). */
  angle = 0;
  /** How far the camera has drawn back, and 0..1 how far it has risen above somebody on wings. */
  private back = 0;
  private above = 0;
  /** Where the boat or cart pointed when the last picture was drawn. */
  private bearing: { of: Ride; yaw: number } | null = null;
  /** What is written on signs and lies over campfires. */
  private readonly script: Script;
  /** What goes on in houses by itself. */
  private readonly parlour: Parlour;
  /** The books above enchanting tables. */
  private readonly grimoire: Grimoire;
  /** What floats in waystones. */
  private readonly crystals: Crystals;
  private readonly gateglow: Gateglow;
  private readonly inmates: Inmates;
  /** Birds and insects, seen and heard. */
  private readonly aviary: Aviary;
  private readonly bells: Bells;
  private yawLast = 0;
  private pitchLast = 0;
  private kick = 1;
  private lean = 0;
  private hurtFade = 0;
  private fade = 1;
  private gloom = 0;
  private torch = 0;
  private quake = 0;
  /** How far the picture still is from where the player has just sat down or got up. */
  private readonly slip = new Vector3();
  private wasWet = false;
  /** Moves the camera instead of the player, e.g. behind the title. */
  camera: ((now: number, dt: number) => void) | null = null;
  /** Somebody stands for their picture, behind the title or in front of a mirror. */
  model: Fitting | null = null;
  /** Fixed time of day for the picture, regardless of the clock. */
  moment: number | null = null;
  /** Set while the player has a headset on: then their own head and hands have the say. */
  wearer: Wearer | null = null;

  constructor(world: World, engine: Engine, audio: Sound, ui: Ui, link: Link | null = null) {
    super(world);
    this.engine = engine;
    this.ui = ui;
    this.link = link;
    this.sound = audio;
    this.audio = link ? link.relay('audio', audio) : audio;
    this.fx = link ? link.relay('fx', engine.fx) : engine.fx;
    this.player = new Player(this);
    this.people = [this.player];
    this.use = new Use(this);
    this.script = new Script(this);
    this.parlour = new Parlour(this, engine.fx, audio);
    this.grimoire = new Grimoire(this, engine.fx, () => [this.player.body, ...(link ? [...link.peers.all.values()].map((q) => q.body) : [])]);
    this.crystals = new Crystals(world, engine.fx, (at) => this.sim.stones.knows(this.player, at));
    this.gateglow = new Gateglow(world, engine.fx, audio, () => { if (realmOf(this.player.body.x) !== END) return null; const d = this.mobs.list.find((m) => m.kind === 'dragon' && !m.lost && realmOf(m.body.x) === END); return d ? { x: d.body.x, y: d.body.y + d.body.h * 0.5, z: d.body.z } : null; });
    this.inmates = new Inmates(this, engine.fx, () => this.link?.peers.all.values() ?? []);
    this.bells = new Bells(this, engine.fx);
    new Chimneys(world, engine.fx);
    if (link) this.sim.posts.deaf = true;
    this.aviary = new Aviary(world, audio);
    this.figure = new Figure(link?.look);
    if (link) { this.mobs = new EchoMobs(this, link); this.things = new EchoThings(this, link); this.rides = new EchoRides(this, link); this.tethers = new EchoTethers(this); this.flock = new EchoFlock(this); }
    world.onBlock = (x, y, z, now, before) => { if (link) { link.changed(x, y, z, now, before); this.sim.posts.changed(x, y, z, now, before); } else this.sim.changed(x, y, z, now, before); engine.touchShadows(); };
    if (!link) world.onTorn = (x, y, z, side, v) => this.torn(x, y, z, side, v);
    world.onChunk = (c) => { this.rides.arrive(c); this.mobs.arrive(c); if (link) this.sim.posts.arrive(c); else this.sim.arrive(c); };
    engine.view.onDrop = (c) => { this.mobs.leave(c); this.rides.leave(c); };
    // fireworks are heard from far off, muffled and only after they have been seen
    engine.fx.loud = (name, x, y, z, vol, rate, after) => { const c = engine.cam.pos, far = Math.hypot(x - c.x, y - c.y, z - c.z); audio.play(far > 16 ? `${name}Far` : name, x, y, z, vol, rate, after + (far > 10 ? far / 40 : 0)); };
    // and thunder rolls in long after the light
    engine.downpour.thunder = (x, y, z, away, struck) => this.rolls(x, y, z, away, struck);
    const { wanderer } = this.figure;
    this.mobs.carrier = (who) => { const me = who === this.player, w = me ? wanderer : (who as Peer).figure.wanderer; return { at: w.shoulder, yaw: w.heading, hidden: me && !this.outside }; };
    engine.fur.collect = (f) => { this.mobs.draw(f, engine.fur, engine.wings, this.acc, engine.fx, audio); link?.peers.draw(engine.fur, world); this.inmates.draw(f, engine.fur, engine.wings); this.aviary.draw(f, this.flock, engine.fur, engine.wings, this.acc); this.aviary.buzz(f, this.mobs.list, engine.fx, this.acc); this.drawSelf(); };
    engine.boxes.collect.push((f) => { this.things.draw(f, engine.boxes, engine.fur, this.acc); this.mobs.carry(f, engine.boxes, this.acc); this.drawHand(f); this.rides.draw(f, engine.boxes, this.acc); this.script.draw(f, engine.boxes); this.parlour.draw(f, engine.boxes, this.acc, this.still); this.grimoire.draw(f, engine.boxes); this.bells.draw(f, engine.boxes); this.crystals.draw(f, engine.boxes); this.gateglow.draw(f, engine.boxes); link?.peers.carry(engine.boxes, engine.fur); if (this.embodied) carry(wanderer, engine.boxes, engine.fur, this.bodyLight, !this.outside); this.fx.outside.forEach((b, i) => { b.copy(wanderer.flames[i]!); if (this.outside || !this.embodied || !f.mirrors.length) b.w = 0; }); if (this.outside) { const { cast } = this.use; this.fx.brand.forEach((b, i) => b.copy(wanderer.flames[i]!)); if (cast.out) { const d = this.player.look(); cast.tip.copy(cast.left ? wanderer.left : wanderer.hand).add(new Vector3(d[0] * 0.55, 0.85, d[2] * 0.55)); cast.draw(engine.boxes, this.acc); } } });
    engine.cords.collect.push((f) => { drawRopes(this, f, engine.cords, this.acc, (who) => this.handOf(who)); const { cast } = this.use; if (cast.out && this.embodied) engine.cords.rope(-1, cast.tip, cast.end, cast.slack, LINE); });
    engine.onFrame = (f) => this.onFrame(f);
  }

  get creative() { return this.player.creative; }
  /** Nothing moves: a pause only halts a world nobody else is in. */
  get still() { return this.paused && (!this.link || this.link.lost !== null); }
  override hunted() { this.stats.hunted++; }

  /** Takes up the place a server has kept for the player. */
  join(w: Welcome) {
    const p = this.player, [x, y, z, yaw] = w.spawn;
    p.name = w.people.find(([id]) => id === w.id)?.[1] ?? '';
    p.mode = w.mode;
    this.peaceful = w.peaceful;
    this.follow(w.clock, w.days, w.sky);
    p.spawn = [x, y, z];
    this.facing = yaw;
    if (w.you) { p.restore(w.you); this.arriving = true; }
    if (!w.you || w.you.health <= 0) { const home = w.you?.home; if (home) p.body.put(home[0] + 0.5, home[1] + 0.6, home[2] + 0.5); else { p.body.put(x, y, z); p.yaw = yaw; p.pitch = 0.02; this.unsettled = true; } }
    this.link!.attach(this);
  }
  private arriving = false;
  /** Somebody may have built where the player left off, or something may be waiting there. */
  private arrive() {
    const p = this.player, b = p.body, { stones } = this.sim;
    if (this.gate >= 0) { // now one can tell where there is room in front of the waystone
      if (!stones.there(this.gate)) return;
      const at = stones.landing(this.gate, [...(this.link?.peers.all.values() ?? [])].map((q) => q.body));
      b.put(at.x, at.y, at.z);
      p.yaw = at.yaw;
      this.gate = -1;
    }
    if (this.homing) {
      this.homing = false;
      const bed = p.home ? this.beside(p.home) : null;
      if (bed) b.put(...bed);
      else if (p.home) { p.home = null; this.ui.say('Your bed is gone'); b.put(...p.spawn); return; } // and what is there may still have to come up
    }
    this.arriving = false;
    this.player.safe = 60;
    if (ease(this.get, b, 1.5)) return;
    for (let up = 1; up < 200; up++) if (free(this.get, b.x, Math.floor(b.y) + up, b.z, b.w, 1.8)) { b.put(b.x, Math.floor(b.y) + up, b.z); return; }
  }
  // ------------------------------------------------------------ going to see somebody

  /** On the way to somebody: it gets dark, the body is put down beside them, and it gets light once the land there is on screen. */
  private trip: { to: [number, number, number]; yaw: number; flying: boolean; who: string; /** The waystone they go to, and who comes along. */ gate: { k: number; along: readonly Mob[] } | null; /** It is a portal that takes them there. */ through: boolean; ticks: number } | null = null;
  /** The waystone in front of which the player will stand as soon as the land around it is there, -1 = none. */
  private gate = -1;
  get travelling() { return this.trip !== null; }
  /** Who is waiting, as soon as the player is over there. The land around may still be missing. */
  get bound(): string | null { return this.trip && this.trip.ticks >= DUSK + HUSH ? this.trip.who : null; }
  /** Asks to be brought to somebody. The server finds a place beside them. */
  visit(id: number) { if (!this.player.dead && !this.trip) this.link?.send(['visit', id]); }
  whisk(to: [number, number, number], yaw: number, flying: boolean, who: string, gate: NonNullable<Game['trip']>['gate'] = null, through = false) {
    const p = this.player;
    if (p.dead) return;
    this.asleep = 0;
    this.rides.alight(p);
    if (!through) this.flash();
    this.trip = { to, yaw, flying, who, gate, through, ticks: 0 };
  }
  override ferry(p: Person, to: readonly [number, number, number] | null, yaw: number, where: string, along: readonly Mob[]) {
    const n = this.tethers.part(p, along), left = n && !this.creative ? this.player.inv.add({ key: 'rope', n }) : 0;
    if (left) this.toss({ key: 'rope', n: left });
    if (to) this.whisk([...to], yaw, false, where, null, true); else this.homeward();
  }
  override get cradle() { return this.player.spawn; }
  /** The way out of the End leads to one's own bed, or to where one first came into the world. */
  homeward() {
    const { home, spawn } = this.player;
    if (this.player.dead) return;
    this.homing = true;
    this.whisk(home ? [home[0] + 0.5, home[1] + 0.6, home[2] + 0.5] : [...spawn], this.facing, false, PLACES[0], null, true);
  }
  private homing = false;
  private travel(t: NonNullable<Game['trip']>) {
    const p = this.player;
    p.safe = Math.max(p.safe, 2);
    if (++t.ticks !== DUSK) return;
    p.body.put(...t.to);
    p.yaw = t.yaw;
    p.pitch = 0;
    p.flying = t.flying && p.creative;
    p.gliding = false;
    this.arriving = true;
    this.gate = t.gate?.k ?? -1;
    if (t.gate && !this.link) {
      const { k, along } = t.gate, n = this.tethers.part(p, along), left = n && !p.creative ? p.inv.add({ key: 'rope', n }) : 0; // whatever else was on a rope stays behind
      if (left) this.toss({ key: 'rope', n: left });
      this.sim.stones.bring(p, along, k);
    }
    this.engine.post.cut();
  }
  /** The land around is there. */
  arrived() {
    if (!this.trip) return;
    const { through } = this.trip, b = this.player.body;
    this.trip = null;
    this.player.safe = Math.max(this.player.safe, 60);
    if (through) { this.fx.sparkle(b.x, b.y + 0.9, b.z, 20, VIOLET); this.sound.play('gateGo', b.x, b.y + 1, b.z, 0.3); } else this.flash();
  }

  // ------------------------------------------------------------ waystones

  /** The one the player has touched, until they know it, -1 = none. */
  private waking = -1;
  /** Which one they want to go to, what carries them there, and what that costs in points of experience. */
  private due: { k: number; by: string | null; cost: number } | null = null;
  /** The player touches a waystone. The first time they only get to know it, from then on it takes them to all others they know. */
  touchStone(x: number, y: number, z: number) {
    const { stones } = this.sim, p = this.player, k = pos(x, y, z);
    if (!stones.knows(p, k)) { this.waking = k; if (this.link) this.link.send(['wake', x, y, z]); else stones.wake(p, k); }
    else if (!p.sneaking) this.ui.stones(k);
    else if (stones.owns(p, k)) this.ui.christen(k);
    else this.ui.say('Only its owner can give it another name');
  }
  /** Something about a waystone has changed for the player. The one they have just touched lights up. */
  override marked(k: number) {
    const { stones } = this.sim, p = this.player, s = stones.all.get(k), x = unX(k) + 0.5, y = unY(k) + 1.5, z = unZ(k) + 0.5;
    if (k !== this.waking || !s || !stones.knows(p, k)) return;
    this.waking = -1;
    this.ui.say(stones.of(p).length > 1 ? `You will remember “${s.name}”. Use it again to travel` : `You will remember “${s.name}”. From any other waystone you can now come back here`);
    this.sound.play('level', x, y, z, 0.35);
    this.fx.sparkle(x, y, z, 26, [0.35, 1.25, 1.45]);
  }
  /** What a waystone is to be called. */
  christen(k: number, name: string) { if (!christened(name)) return; if (this.link) this.link.send(['name', unX(k), unY(k), unZ(k), name]); else this.sim.stones.rename(this.player, k, name); }
  /** Strikes one off the player's list. */
  forget(k: number) { if (this.link) this.link.send(['forget', unX(k), unY(k), unZ(k)]); else this.sim.stones.forget(this.player, k); }
  /** What it costs to go there, in points of experience: from another waystone, or with something that carries the player there. */
  price(k: number, by: string | null = null): number { return this.creative || (by && WARPS[by]?.free) ? 0 : fare(this.player.body, k); }
  /** The player wants to go to a waystone they know. */
  warp(k: number, by: string | null = null) {
    const p = this.player, cost = this.price(k, by);
    if (p.dead || this.trip || !this.sim.stones.knows(p, k)) return;
    if (p.points < cost) { this.ui.say(`That costs ${cost} points of experience, and you have ${p.points}`); return; }
    this.due = { k, by, cost };
    if (this.link) this.link.send(['warp', unX(k), unY(k), unZ(k)]); else this.granted(k);
  }
  /** Nothing keeps them from going: the player pays, and off they go with the animals that are with them. A server brings those itself. */
  granted(k: number) {
    const p = this.player, { inv } = p, { stones } = this.sim, due = this.due?.k === k ? this.due : null, by = due?.by;
    this.due = null;
    if (p.dead) return;
    if (due && !p.creative) {
      p.lose(due.cost);
      if (by) inv.using(inv.main?.key !== by, () => { if (inv.held?.key !== by) return; if (WARPS[by]!.free) inv.spend(); else this.use.wear(1); });
    }
    const to = stones.landing(k), along = this.link ? [] : stones.company(p); // before the player gets off one of them
    this.whisk([to.x, to.y, to.z], to.yaw, false, stones.all.get(k)?.name ?? 'the waystone', { k, along });
  }

  /** The next picture has nothing to do with the last one. */
  cut() { this.engine.post.cut(); }
  private flash() { const b = this.player.body; this.audio.play('whisk', b.x, b.y + 1, b.z, 0.6); this.fx.sparkle(b.x, b.y + 0.9, b.z, 26, [1.5, 1.15, 0.6]); }

  /** Attaches the lazily loaded Helix's Town event manager (only called on Helix's Town). */
  attachEvents(events: HelixEvents) {
    this.events = events;
    events.onAnnounce = (text) => { this.ui.chat(null, text); this.ui.say(text); };
  }

  /** Triggers or controls an interactive Helix's Town event (local or over the server link). */
  helixEvent(op: HelixEventOp, arg?: string) {
    if (!this.events) return;
    if (this.link) { this.link.helixEvent(op, arg); return; }
    const res = this.events.command(op, arg, this.player);
    if (!res.ok && res.reason) this.ui.say(res.reason);
  }

  /** `/weather rain` in a world that nobody else is in. */
  order(text: string) {
    const how = wished(text);
    if (how === null) this.ui.chat(null, 'Nobody is there to hear that');
    else if (!how) this.ui.chat(null, `Say /weather ${SKIES.join(', /weather ')}`);
    else { this.weather.set(how); this.ui.chat(null, `You asked for ${MADE[how]}`); }
  }
  /** The thunder that belongs to a bolt, or to a light behind the clouds. */
  private rolls(x: number, y: number, z: number, away: number, struck: boolean) {
    const { sound } = this, after = away / 340, dull = 1 - 0.65 * G.uCave.value, { pos: c } = this.engine.cam, k = Math.min(1, 60 / Math.max(1, away));
    if (struck && away < 110) { sound.play('thunder', x, y + 12, z, dull, undefined, after); this.shake(x, z); }
    if (struck) sound.play('thunderFar', c.x + (x - c.x) * k, c.y + 20, c.z + (z - c.z) * k, dull * clamp(1.05 - away / 520, 0.4, 0.95), undefined, after + 0.25);
    else sound.play('thunderFar', x, y, z, dull * clamp(0.62 - away / 5500, 0.12, 0.6), this.rng.range(0.78, 0.98), after);
  }

  /** What time it is according to the server, and what the sky looks like. */
  follow(clock: number, days: number, [closed, black]: Welcome['sky']) { this.clock = clock; this.days = days; this.weather.follow(closed, black); }

  /** Puts a new player on a spot worth waking up on. */
  begin(mode: Mode, peaceful: boolean) {
    const v = vista(this.world.terrain), p = this.player;
    p.mode = mode;
    this.peaceful = peaceful;
    p.spawn = [v.x + 0.5, v.y, v.z + 0.5];
    this.facing = v.yaw;
    p.body.put(...p.spawn);
    p.yaw = v.yaw;
    p.pitch = 0.02;
    this.unsettled = true;
  }
  /** The generated ground decides the exact height once it is there. */
  private unsettled = false;
  get settled() { return !this.unsettled; }

  /** The given position is meant exactly as it is. */
  settle() { this.unsettled = false; }
  land() {
    const p = this.player, b = p.body, x = Math.floor(b.x), z = Math.floor(b.z);
    if (!this.world.loaded(x, z)) return;
    if (this.world.terrain.helix) {
      const y = this.world.topSolid(x, z, false) + 1;
      const spot: [number, number, number] = [x + 0.5, y >= SEA ? y : b.y, z + 0.5];
      b.put(...spot);
      p.spawn = spot;
      this.unsettled = false;
      return;
    }
    let best: [number, number, number] | null = null, score = -Infinity;
    for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
      if (!this.world.loaded(x + dx, z + dz)) continue;
      const y = this.world.topSolid(x + dx, z + dz) + 1, under = this.get(x + dx, y - 1, z + dz) & 255;
      if (y < (this.world.terrain.flat ? FLAT_Y : SEA) || B.IS_LEAF[under] || B.TREE_TRUNKS.has(under) || !free(this.get, x + dx + 0.5, y, z + dz + 0.5, 0.6, 1.8)) continue;
      const s = -Math.hypot(dx, dz) * 0.4 + (under === B.TURF ? 4 : 0) + Math.min(3, (y - b.y) * 0.3);
      if (s > score) { score = s; best = [x + dx + 0.5, y, z + dz + 0.5]; }
    }
    if (!best) best = [b.x, this.world.topSolid(x, z) + 1, b.z];
    b.put(...best);
    p.spawn = best;
    this.unsettled = false;
  }

  // ------------------------------------------------------------ time

  /** `held`: the last picture took longer than two ticks. */
  private advance(held: boolean) {
    this.tick++;
    const p = this.player, { link } = this;
    if (!link) this.skies.tick();
    this.darken();
    link?.step(held);
    if (this.unsettled) return;
    if (this.trip) this.travel(this.trip);
    if (this.arriving && this.world.loaded(Math.floor(p.body.x), Math.floor(p.body.z))) this.arrive();
    if (link) { this.sim.posts.tick(); if (this.asleep) this.doze(); }
    else {
      if (this.asleep) this.dream(); else this.clock++;
      if (this.clock >= DAY) { this.clock -= DAY; this.days++; }
    }
    const w0 = p.walked;
    p.tick(this.asleep || p.dead || this.trip ? noInput() : this.input);
    this.input.leap = false;
    this.stats.walked += p.walked - w0;
    this.use.tick();
    if (!link) { this.mobs.tick(); this.things.tick(); this.sim.tick(); this.events?.tick(); this.tethers.tick(); }
    this.flock.tick();
    this.rides.tick();
    this.rides.hum((name, x, y, z, vol) => this.sound.play(name, x, y, z, vol));
    this.wetness();
    for (const s of this.things.shots) {
      const near = !s.stuck && Math.hypot(s.x - p.body.x, s.z - p.body.z) < 40;
      if (s.kind === 'rocket') this.engine.fx.wake(s.x, s.y, s.z, s.vx, s.vy, s.vz);
      if (near && s.fire) this.engine.fx.embers(s.x, s.y, s.z, 2); else if (near && (s.kind === 'arrow' || s.kind === 'bolt')) this.engine.fx.streak(s.px, s.py, s.pz, s.x, s.y, s.z, tint(s));
    }
    if (p.gliding) for (const _ of p.boosts) this.pulled(p.body, p.yaw);
    if (p.surging) this.engine.fx.whirl(p.body.x, p.body.y + 0.35, p.body.z, p.body.x - p.body.px, p.body.y - p.body.py, p.body.z - p.body.pz);
    if (link) for (const q of link.peers.all.values()) {
      if (q.now.boosting && q.at.away < 250) this.pulled(q.body, q.now.yaw);
      if (q.now.surging && q.at.away < 120) this.engine.fx.whirl(q.body.x, q.body.y + 0.35, q.body.z, q.body.x - q.body.px, q.body.y - q.body.py, q.body.z - q.body.pz);
    }
  }
  /** Sparks from the rocket in the hand of somebody on wings. */
  private pulled(b: Mover, yaw: number) { const a = yaw - 1.4, vx = b.x - b.px, vy = b.y - b.py, vz = b.z - b.pz; this.engine.fx.wake(b.x - Math.sin(a) * 0.5, b.y + 0.25, b.z - Math.cos(a) * 0.5, vx, vy, vz); }

  private wetness() {
    const b = this.player.body, wet = b.wet > 0.3;
    if (wet && !this.wasWet && b.vy < -0.15) { const k = clamp(-b.vy * 1.6, 0.3, 1.6); this.fx.splash(b.x, b.y + b.wet, b.z, k); this.audio.play('splash', b.x, b.y + 1, b.z, Math.min(1, k * 0.7)); }
    this.wasWet = wet;
  }

  /** Called once per frame. */
  frame(dt: number, now: number) {
    if (!this.still) {
      this.acc += Math.min(dt, 0.25) * 20;
      for (let n = 0; this.acc >= 1 && n < 5; n++) { this.acc -= 1; this.advance(dt > 0.11); this.link?.tell(); }
      if (this.acc >= 1) this.acc = 0;
    } else if (this.camera && !this.link) { // behind the title nothing happens, but birds sing in the morning
      const { clock } = this;
      if (this.moment !== null) this.clock = ((this.moment + 0.75) % 1) * DAY;
      this.darken();
      for (this.acc += Math.min(dt, 0.1) * 20; this.acc >= 1; this.acc--) { this.tick++; this.flock.tick(); }
      this.clock = clock;
    }
    this.parlour.rock(dt, now, [...(this.player.seat ? [this.player.seat.cell] : []), ...(this.link?.peers.chairs(this.get) ?? [])]);
    this.view(dt, now);
    if (this.link) { const { peers } = this.link, eye = this.engine.cam.pos; peers.update(dt, now, this.acc, eye, this.mobs.list, this.get, (c, t) => this.parlour.rocks(c, t), this.events ? (name) => this.events!.scaleOf(name) : undefined); peers.shine(now, eye, this.fx.brands); }
    this.blaze(now);
    this.parlour.shine(now, this.engine.cam.pos);
    this.engine.fx.shine(this.engine.cam.pos);
    const { heaven } = this.engine.downpour, shown = !this.camera, eye = this.engine.cam.pos; // behind the title the sun shines
    const eventFx = shown && this.events ? this.events.view(this.player.name).active?.fx : undefined;
    this.engine.downpour.setFreeze(!!eventFx?.snow);
    this.airs.update(dt, this.world, this.engine.sky, eye.x, eye.z, !shown);
    this.engine.sky.setTime(this.moment ?? this.day);
    heaven.closed = shown ? (eventFx?.snow ? Math.max(0.95, this.weather.closed) : this.weather.closed) : 0;
    heaven.black = shown ? (eventFx?.snow ? Math.max(0.35, this.weather.black) : this.weather.black) : 0;
    this.engine.render(this.still && !this.camera ? 0 : dt, now);
  }

  private readonly airs = new Airs();
  /** Flames on whoever and whatever burns. Those next to the eye come first, should there ever be too many. */
  private blaze(now: number) {
    const { blazes } = this.fx, a = this.acc, cam = this.engine.cam, eye = cam.pos, p = this.player, all: [far: number, m: Mover, seed: number][] = [];
    let n = 0;
    const { pyres } = this.fx, sheet = (x: number, y: number, z: number, w: number, h: number, seed: number, fore: number, gap: number, patch: number, fine = 1) => { if (pyres.length < FLAMES) pyres.push({ x, y, z, w, h, seed: ((seed % 1) + 1) % 1, fore, gap, patch, fine }); };
    pyres.length = 0;
    const on = (m: Mover, seed: number) => { const far = Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z); if (far < 110) all.push([far, m, seed]); };
    for (const m of this.mobs.list) if (m.burning && m.gone < 16) on(m.body, m.seed);
    if (this.link) for (const q of this.link.peers.all.values()) if (q.now.burning && !q.now.asleep) on(q.body, q.id * 0.37);
    for (const s of this.things.shots) if (s.fire && n < FLAMES) (blazes[n++] ??= new Vector4()).set(s.px + (s.x - s.px) * a, s.py + (s.y - s.py) * a, s.pz + (s.z - s.pz) * a, 0.13);
    if (p.burning > 0 && !p.dead && this.embodied) {
      if (this.outside) on(p.body, 0.4);
      else { // licking up from below into the view
        const F = p.look(), far = 0.75;
        sheet(eye.x + F[0] * far, eye.y + F[1] * far - 0.72 + 0.02 * Math.sin(now * 5), eye.z + F[2] * far, 1.2, 0.95, 0.4, 0, 0.45, 0, 1.9);
      }
    }
    all.sort((q, o) => q[0] - o[0]);
    // the closest ones light up what is around them, as many as there are lamps left
    let lamps = this.link ? G.uLamps.value : 0;
    if (p.burning > 0 && !p.dead && this.embodied && !this.outside) all.unshift([0, p.body, 0.4]);
    for (const [far, m, seed] of all) {
      if (lamps >= LAMPS || far > 60) break;
      const big = Math.sqrt(m.w * m.h), k = (0.36 + 0.50 * big) * (far ? 1 : 1.5) * (0.86 + 0.14 * Math.sin(now * 12.1 + seed * 40) * Math.sin(now * 7.3 + seed * 17));
      G.uLampAt.value[lamps]!.set(m.px + (m.x - m.px) * a - eye.x, m.py + (m.y - m.py) * a + m.h * 0.6 + 0.3 - eye.y, m.pz + (m.z - m.pz) * a - eye.z, 7 + 3 * big);
      G.uLampHue.value[lamps++]!.set(2.6, 1.0, 0.27).multiplyScalar(k);
    }
    G.uLamps.value = lamps;
    if (all[0]?.[1] === p.body && !this.outside) all.shift(); // seen from inside there is no sheet around it
    for (const [far, m, seed] of all) {
      const x = m.px + (m.x - m.px) * a, y = m.py + (m.y - m.py) * a - 0.04, z = m.pz + (m.z - m.pz) * a, dx = eye.x - x, dz = eye.z - z, d = Math.hypot(dx, dz) || 1, big = Math.sqrt(m.w * m.h), wide = m.w * 0.80 + 0.20, high = m.h * 1.30 + 0.60, air = m.onGround ? 0 : 0.7;
      // one behind it, one in front with a gap in the middle, or nobody could see who that is
      sheet(x, y, z, wide, high, seed * 7.3, -m.w * 0.38, 0, air);
      sheet(x, y, z, wide, high * 0.86, seed * 7.3 + 0.37, m.w * 0.55 + 0.06, 1, air);
      // and patches up the sides and on the back, a little towards the eye, or the coat would hide them
      const side = (4 * m.h) / (4 * m.h + m.w), k = far > 40 ? 0 : Math.round(1 + 2 * big);
      for (let i = 0; i < k; i++) {
        const u = (i + 0.7) / k, back = u > side ? (u - side) / (1 - side) : -1, t = seed * 40 + i * 2.4 + 0.3 * Math.sin(now * 2.3 + i * 1.7), r = m.w * (back < 0 ? 0.42 : 0.40 * Math.sqrt(back));
        sheet(x + Math.cos(t) * r + (dx / d) * m.w * 0.35, y + m.h * (back < 0 ? 0.72 * (u / side) : 0.80), z + Math.sin(t) * r + (dz / d) * m.w * 0.35, 0.15 + 0.13 * big, 0.55 + 0.42 * big, seed * 3.1 + i * 0.618, 0, 0, 1);
      }
    }
    blazes.length = Math.min(n, blazes.length);
    const { motes } = this.fx;
    n = 0;
    for (const { m, n: worth } of this.things.orbs) {
      const x = m.px + (m.x - m.px) * a, y = m.py + (m.y - m.py) * a, z = m.pz + (m.z - m.pz) * a;
      if (n < 60 && Math.hypot(x - eye.x, y - eye.y, z - eye.z) < 40) (motes[n++] ??= new Vector4()).set(x, y + 0.14, z, 0.2 + 0.06 * Math.log2(worth + 1));
    }
    motes.length = n;
  }

  // ------------------------------------------------------------ the picture

  view(dt: number, now: number) {
    const p = this.player, b = p.body, a = this.acc, cam = this.engine.cam, u = this.engine.post.final.u;
    G.uBare.value = this.model ? 0.75 : this.outside && !this.camera ? 0.45 : 0;
    if (this.camera) {
      G.uTorch.value.w = this.engine.lamp.w = 0;
      this.camera(now, dt); this.fx.select(null); u.uHurt!.value = 0; u.uDaze!.value.set(0, 0); G.uSubmerged.value = 0; G.uCave.value = 0; G.uOwl.value = 0;
      if (this.model?.spot) this.sit(this.model, dt, now);
      return;
    }
    // whoever sits in something turns with it
    const { ride: seat } = p, ride = seat instanceof Ride ? seat : null, perch = seat instanceof Steed ? perchOf(seat.mob, this.acc, now) : null, bearing = ride ? ride.yawPrev + (ride.yaw - ride.yawPrev) * a : 0;
    if (ride && this.bearing?.of === ride) p.yaw += bearing - this.bearing.yaw;
    this.bearing = ride ? { of: ride, yaw: bearing } : null;
    const { slip } = this, { seat: chair } = p;
    slip.multiplyScalar(Math.exp(-13 * dt));
    const x = b.px + (b.x - b.px) * a + slip.x, y = b.py + (b.y - b.py) * a + slip.y, z = b.pz + (b.z - b.pz) * a + slip.z, eye = p.eyePrev + (p.eye - p.eyePrev) * a;
    const pace = this.bobbing ? p.pacePrev + (p.pace - p.pacePrev) * a : 0, walked = p.walkedPrev + (p.walked - p.walkedPrev) * a, w = walked * 2.05;
    this.quake = damp(this.quake, 0, 5, dt);
    const shake = this.quake * Math.sin(now * 61) * 0.03;
    const side = Math.sin(w) * pace * 0.045, up = -Math.abs(Math.cos(w)) * pace * 0.055;
    const give = perch && this.bobbing ? 0.55 : 0; // a rider's eyes go up and down less than the back below them
    const s = this.use, { model, wearer } = this;
    cam.pos.set(x + Math.cos(p.yaw) * side + (perch?.x ?? 0) * give, y + eye + up + (perch?.y ?? 0) * give, z - Math.sin(p.yaw) * side + (perch?.z ?? 0) * give);
    cam.yaw = p.yaw;
    cam.pitch = clamp(p.pitch + Math.abs(Math.cos(w - 0.2)) * pace * 0.0045 + shake - (perch?.nod ?? 0) * give * 0.3, -1.5707, 1.5707);
    const hurt = p.hurtTime > 0 ? Math.sin(Math.pow((p.hurtTime - a) / 10, 4) * Math.PI) * 0.22 * p.hurtSide : 0;
    if (p.dead) { this.lean = damp(this.lean, 0.9, 3, dt); cam.pos.y = y + Math.max(0.35, eye - this.lean * 1.3); } else this.lean = 0;
    cam.roll = Math.sin(w) * pace * 0.0042 + hurt + this.lean * 0.7 + shake * 0.6;
    cam.shift = 0;
    const rocks = chair && this.parlour.rocks(chair.cell, now);
    if (rocks && this.bobbing) { cam.pos.applyMatrix4(rocks); cam.pitch = clamp(cam.pitch - 0.35 * this.parlour.leans(chair.cell, now) * Math.cos(p.yaw + Math.PI - (chair.turn ?? 0)), -1.5707, 1.5707); }
    if (this.asleep) { cam.pos.y = y + 0.72; cam.roll = 0; cam.pitch = 0.35; }
    if (wearer) wearer.look(dt, now, x, y, z, this.asleep ? 0.72 : eye); // nothing else may move the head of somebody who wears a headset
    const wet = b.wet > 0.7 && !b.onGround && !p.flying;
    if (model) { if (!wearer) model.spot = { x, y, z }; this.sit(model, dt, now); } else this.figure.update(dt, now, {
      x, y: chair ? chair.y - HIP + slip.y : y, z, dx: b.x - b.px, dz: b.z - b.pz, vy: b.vy, yaw: p.yaw, pitch: p.pitch, walked, pace: this.bobbing ? pace : p.pacePrev + (p.pace - p.pacePrev) * a, eye: chair ? 1.62 : eye,
      swimming: wet, sitting: !!seat || !!chair, rests: chair?.turn, rocks, astride: !!perch, perch, row: ride?.boat && ride.riders[0] === p ? Math.max(Math.abs(p.steer?.forward ?? 0), Math.abs(p.steer?.strafe ?? 0)) : 0, flying: p.flying, climbing: b.ladder && !b.onGround, grounded: b.onGround, item: p.inv.main?.key ?? null, aside: p.inv.off?.key ?? null, runed: runic(p.inv.main), runedLeft: runic(p.inv.off), swingsLeft: s.swingsLeft, usesLeft: s.left, dead: p.dead, gliding: p.gliding, boosting: p.boosts.length > 0, prone: !p.gliding && !p.surging && b.h === LYING, surging: p.surging > 0, fall: p.dead ? Math.min(1, this.lean / 0.85) * 1.5 : 0,
      swing: s.swing > 0 ? s.swingPrev + (s.swing - s.swingPrev) * a : 0, draw: s.guarding ? 1 : s.drawing ? Math.min(1, (s.drawing + a) / 20) : -1, eat: s.eating ? (s.eating + a) / 32 : s.calling ? 0 : -1, pets: s.petting > 0, scale: p.scale,
    }, this.embodied);
    if (!model && !wearer && this.outside) this.stepBack(dt, x, y + eye, z);
    // whoever flies fast sees a little more to the sides, which makes speed out of what passes by
    const kick = (p.gliding ? 1 + 0.08 * smoothstep(0.6, 1.7, Math.hypot(b.vx, b.vy, b.vz)) : p.sprinting ? 1.12 : 1) * (p.flying && p.sprinting ? 1.05 : p.flying ? 1.02 : 1) * (this.use.drawing ? 1 - 0.16 * this.use.pull : 1) * (p.headUnder ? 0.92 : 1);
    this.kick = damp(this.kick, kick, 11, dt);
    cam.fov = 2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) * this.kick) * (180 / Math.PI);
    if (wearer) model?.pose(cam.pos, now, dt); else model?.shoot(cam, now, dt);
    // under water, hurt, asleep
    const under = this.outside || wearer ? this.submerged(cam.pos.x, cam.pos.y, cam.pos.z) : p.headUnder;
    G.uSubmerged.value = under ? 1 : 0;
    if (under) { let t = Math.floor(cam.pos.y); while (t < cam.pos.y + 60 && B.WET[this.get(Math.floor(cam.pos.x), t + 1, Math.floor(cam.pos.z)) & 255]) t++; G.uWaterTop.value = Math.max(t + 0.88, cam.pos.y + 0.05); }
    this.hurtFade = damp(this.hurtFade, p.dead ? 0.8 : p.hurtTime > 0 ? 0.75 : p.health <= 5 && !p.creative ? 0.24 + 0.08 * Math.sin(now * 4.4) : 0, p.hurtTime > 0 ? 30 : 6, dt);
    u.uHurt!.value = this.hurtFade;
    this.fade = damp(this.fade, this.asleep ? 1 - smoothstep(10, 55, this.asleep) * (this.link ? 0.7 : 1) : this.unsettled || this.trip ? 0 : 1, 9, dt);
    if (this.airs.stand(dt, this.world, x, y, z, eye) && !this.trip) this.sound.play('gateIn', x, y + 1, z, 0.3);
    { const k = smoothstep(0, 1, this.airs.daze); u.uDaze!.value.set(k, this.bobbing ? k : 0); }
    const gloom = p.effects.get('gloom');
    this.gloom = damp(this.gloom, gloom ? (0.55 + 0.25 * Math.sin(now * 1.9)) * Math.min(1, gloom.left / 40) : 0, 3, dt);
    u.uFade!.value = this.fade * (1 - this.gloom);
    // a torch in either hand lights the way, further underground where eyes are used to the dark
    const main = GLOW[p.inv.main?.key ?? ''] ?? 0, off = GLOW[p.inv.off?.key ?? ''] ?? 0, glow = Math.max(main, off), aside = off > main, held = glow ? (aside ? p.inv.off : p.inv.main)!.key : '';
    this.torch = damp(this.torch, p.dead || model ? 0 : glow, 9, dt);
    const flick = 0.93 + 0.07 * Math.sin(now * 11.3) * Math.sin(now * 7.1), T = this.torch * flick * (1 + 0.9 * G.uCave.value);
    if (model) { /* brings a lamp of its own */ } else if (held === 'glowcrystal') G.uTorch.value.set(0.35 * T, 1.0 * T, 0.95 * T, T > 0.01 ? 11 : 0); else G.uTorch.value.set(2.5 * T, 1.25 * T, 0.46 * T, T > 0.01 ? 15 + 5 * G.uCave.value : 0);
    const { hand: right, left, flames } = this.figure.wanderer, hand = aside ? left : right, fire = flames[aside ? 1 : 0], turn = this.figure.turn ?? 0, reach = aside ? -0.3 : 0.3;
    const { lamp } = this.engine; // where others see it, and mirrors
    if (model) lamp.w = 0; else if (fire.w > 0) lamp.copy(fire); else lamp.set(hand.x + Math.sin(turn) * 0.35, hand.y + 0.12, hand.z + Math.cos(turn) * 0.35, 1);
    if (model) { /* likewise */ } else if (wearer) this.shine(wearer.fist(aside)); else if (this.outside) G.uTorchAt.value.set(lamp.x, lamp.y, lamp.z).sub(cam.pos); else G.uTorchAt.value.set(Math.cos(p.yaw) * reach, -0.12, -Math.sin(p.yaw) * reach);
    const l = this.world.lightAt(Math.floor(x), Math.floor(y + eye), Math.floor(z));
    this.engine.underground = l.sky < 2 && y < this.world.topSolid(Math.floor(x), Math.floor(z), false) - 2;
    G.uCave.value = damp(G.uCave.value, this.engine.underground ? 1 : 0, 2.5, dt);
    this.fx.night = this.aviary.night = G.uNight.value;
    const owl = p.effects.get('owl');
    G.uOwl.value = damp(G.uOwl.value, owl && (owl.left > 200 || owl.left % 20 < 12) ? 1 : 0, 6, dt); // it flickers before it ends
    // the hands
    const k = Math.max(dt, 0.004), swing = s.swing > 0 ? s.swingPrev + (s.swing - s.swingPrev) * a : 0;
    lightOn(this.world, x, y + eye, z, this.handLight);
    this.handLight.warm = Math.min(1, Math.max(this.handLight.warm, T * 0.3));
    this.hands.forEach((h, i) => {
      const it = i ? p.inv.off : p.inv.main, busy = s.left === (i === 1);
      const pets = busy && s.petting > 0; // with the bare hand
      h.item = pets ? null : it?.key ?? null;
      h.runed = !pets && runic(it);
      h.pet = pets ? ((s.petting + a) % STROKE) / STROKE : -1;
      h.swing = s.swingsLeft === (i === 1) ? swing : 0;
      h.pace = pace;
      h.walked = walked;
      h.eat = !busy ? -1 : s.eating ? (s.eating + a) / 32 : s.calling ? 0 : -1; // what carries somebody to a waystone is held up as well, but steady
      h.draw = busy && s.drawing ? Math.min(1, (s.drawing + a) / 20) : -1;
      h.spectral = h.draw >= 0 && s.spectral;
      h.guard = busy && s.guarding > 0;
      h.away = !busy && s.drawing > 0;
      h.turnX = (p.yaw - this.yawLast) / k;
      h.turnY = (p.pitch - this.pitchLast) / k;
      h.lift = b.onGround || p.flying || p.gliding ? 0 : b.vy;
    });
    this.yawLast = p.yaw;
    this.pitchLast = p.pitch;
    this.use.aim();
    if (model) this.fx.select(null); else this.use.show();
  }
  /** Nobody walks or works while they choose what to wear. */
  private sit(m: Fitting, dt: number, now: number) { this.figure.turn = m.body; this.figure.update(dt, now, m.stance(dt)); }
  /** The player's body is somewhere in the world, not asleep in a bed or behind the title. */
  private get embodied() { return !this.camera && !this.asleep && !this.unsettled; }
  /** Direction through a point of the picture, both -1..1. Seen from outside a finger cannot tell, so the player's gaze counts. */
  through(nx: number, ny: number): [number, number, number] | null {
    const { cam, outW, outH } = this.engine;
    if (this.outside) return null;
    const ty = Math.tan((cam.fov * Math.PI) / 360) * ny, tx = Math.tan((cam.fov * Math.PI) / 360) * (outW / outH) * nx, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    const x = -sy * cp + cy * tx + sy * sp * ty, y = sp + cp * ty, z = -cy * cp - sy * tx + cy * sp * ty, l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  }
  /** The other way round: where a place in the world is on the screen, -1..1 each. null = behind the camera. */
  onScreen(x: number, y: number, z: number): [number, number] | null {
    const { cam, outW, outH } = this.engine, dx = x - cam.pos.x, dy = y - cam.pos.y, dz = z - cam.pos.z, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch), t = Math.tan((cam.fov * Math.PI) / 360);
    const deep = -sy * cp * dx + sp * dy - cy * cp * dz;
    return deep < 0.1 ? null : [(cy * dx - sy * dz) / deep / t / (outW / outH), (sy * sp * dx + cp * dy + cy * sp * dz) / deep / t];
  }
  /** The camera looks at the player from outside. */
  get outside() { return ((this.angle > 0 && !this.wearer) || this.model !== null) && this.embodied; }
  /** Next of the three views. */
  turnView() { this.angle = (this.angle + 1) % 3; this.back = 0; this.engine.post.cut(); }

  /** Pulls the camera away from the head as far as the surroundings allow. */
  private stepBack(dt: number, x: number, y: number, z: number) {
    const p = this.player, cam = this.engine.cam, s = this.angle === 1 ? -1 : 1, [dx, dy, dz] = p.look();
    // whoever lies in the air is seen from a little above, or there would be nothing of them but their soles
    this.above = damp(this.above, p.gliding ? 1 : 0, 3, dt);
    const up = this.above * 1.7, far = 4 + this.above * 0.8, ux = Math.sin(p.yaw) * Math.sin(p.pitch) * up, uy = Math.cos(p.pitch) * up, uz = Math.cos(p.yaw) * Math.sin(p.pitch) * up;
    const at = (r: number): [number, number, number] => { const k = Math.min(1, r / 2.5); return [x + dx * s * r + ux * k, y + dy * s * r + uy * k, z + dz * s * r + uz * k]; };
    let reach = 0;
    while (reach < far) { const [X, Y, Z] = at(reach + 0.1); if (!free(this.get, X, Y - 0.15, Z, 0.3, 0.3)) break; reach += 0.1; }
    this.back = reach < this.back ? reach : damp(this.back, reach, 12, dt);
    cam.pos.set(...at(this.back));
    cam.yaw = p.yaw + (s > 0 ? Math.PI : 0);
    cam.pitch = -p.pitch * s;
    cam.roll = 0;
  }
  private submerged(x: number, y: number, z: number) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), v = this.get(X, Y, Z); return B.WET[v & 255] === 1 && y < Y + fluidLevel(this.get, X, Y, Z, v); }
  private drawSelf() {
    const p = this.player, spot = this.model?.spot, b = spot ?? p.body;
    if (!this.embodied && !(spot && this.camera)) return;
    lightOn(this.world, b.x, b.y + 1, b.z, this.bodyLight);
    if (spot) this.model!.fill(this.bodyLight);
    // armour would hide what somebody chooses to wear
    this.engine.fur.glowing = this.outside && !!p.has('glowing');
    this.figure.wanderer.draw(this.engine.fur, spot ? NOTHING : p.inv.armor.map((s) => s?.key ?? null), this.bodyLight, p.hurtTime > 0 || p.dead ? 0.85 : 0, !spot && !this.outside);
    this.engine.fur.glowing = false;
  }
  /** Where somebody holds what they lead: others, and the player from outside, in the hand that is seen, else just below the picture. */
  private handOf(who: Person): P3 {
    if (who !== this.player) return (who as Peer).figure.wanderer.hand;
    if (this.wearer) return this.wearer.fist(this.player.inv.main?.key !== 'rope' && this.player.inv.off?.key === 'rope');
    if (this.outside) return this.figure.wanderer.hand;
    const { pos: e, yaw, pitch } = this.engine.cam, F = 0.26, R = 0.36, D = 0.52, sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), f = F * cp + D * sp;
    return { x: e.x - sy * f + cy * R, y: e.y + F * sp - D * cp, z: e.z - cy * f - sy * R };
  }
  /** A torch in a real hand burns there. One can reach into a wall with it, but the light stays in front: otherwise the end of a tunnel would go dark for whoever digs there. */
  private shine(fist: { x: number; y: number; z: number }) {
    const { pos: e } = this.engine.cam, to = G.uTorchAt.value.copy(fist).sub(e), far = Math.max(to.length(), 1e-3), wall = raycast(solids(this.get), e.x, e.y, e.z, to.x / far, to.y / far, to.z / far, far + APART);
    if (wall) to.multiplyScalar(Math.max(0, wall.t - APART) / far);
  }
  private drawHand(f: FrameInfo) {
    const p = this.player, { cast } = this.use, both = [this.hand, this.other], { engine } = this;
    for (const b of this.fx.brand) b.w = 0;
    this.fx.held = this.wearer !== null;
    if (this.wearer) {
      this.wearer.draw(f, this.hands);
      if (cast.out) { cast.tip.copy(this.wearer.tip); cast.draw(engine.boxes, this.acc); }
      return;
    }
    if (this.camera || p.dead || this.asleep || this.unsettled || this.ui.bare || this.outside) return;
    both.forEach((hand, i) => { hand.cast = cast.out && cast.left === (i === 1); hand.update(f.dt, this.hands[i]!, engine.boxes, engine.fur, engine.outW / engine.outH); });
    if (cast.out) { // the line starts where the tip of the rod is seen, but as far away as a real one reaches
      const e = f.eye, F = G.uRayF.value, R = G.uRayR.value, U = G.uRayU.value, { tip } = cast.left ? this.other : this.hand, d = REACH, x = (tip.x / -tip.z) * d * VIEW_PROJ.value.x, y = (tip.y / -tip.z) * d * VIEW_PROJ.value.y;
      cast.tip.set(e.x + F.x * d + R.x * x + U.x * y, e.y + F.y * d + R.y * x + U.y * y, e.z + F.z * d + R.z * x + U.z * y);
      cast.draw(engine.boxes, this.acc);
    }
    const e = f.eye, F = G.uRayF.value, R = G.uRayR.value, U = G.uRayU.value;
    for (const [i, { flame: t }] of both.entries()) if (t.w > 0) { // brought right up to the lens, so it burns in front of the hand but keeps its place on screen
      const near = 0.11, k = near / -t.z, x = t.x * k * VIEW_PROJ.value.x, y = t.y * k * VIEW_PROJ.value.y;
      this.fx.brand[i]!.set(e.x + F.x * near + R.x * x + U.x * y, e.y + F.y * near + R.y * x + U.y * y, e.z + F.z * near + R.z * x + U.z * y, t.w * k * VIEW_PROJ.value.y * U.length());
    }
  }
  private onFrame(f: FrameInfo) {
    // bodies part the grass
    const push = G.uPush.value, b = this.player.body, near = [...this.mobs.list, ...(this.link?.peers.all.values() ?? [])].filter((m) => !m.dead && !('mind' in m && m.mind)).map(({ body: m }) => new Vector4(m.x, m.y, m.z, m.w * 0.75 + 0.12)).concat(this.aviary.feet).map((m) => ({ m, d: (m.x - b.x) ** 2 + (m.z - b.z) ** 2 })).sort((p, q) => p.d - q.d);
    const me = this.model?.spot ?? (this.camera || this.player.flying ? null : b);
    if (me) push[0]!.set(me.x - f.origin.x, me.y, me.z - f.origin.z, 0.75); else push[0]!.w = 0;
    const far = 0.055 / G.uPix.value; // about 40 metres: beyond that nobody can tell whether a blade is bent
    G.uPushes.value = 1;
    for (let i = 1; i < push.length; i++) {
      const m = near[i - 1]?.m;
      if (!m) { push[i]!.w = 0; continue; }
      push[i]!.set(m.x - f.origin.x, m.y, m.z - f.origin.z, m.w);
      if ((m.x - f.eye.x) ** 2 + (m.z - f.eye.z) ** 2 < far * far) G.uPushes.value = i + 1;
    }
  }

  // ------------------------------------------------------------ things that happen

  override breakBlock(x: number, y: number, z: number, o: Breaking) {
    if (!this.link) { super.breakBlock(x, y, z, o); return; }
    const v = this.get(x, y, z), id = v & 255;
    if (!v || !Number.isFinite(B.BLOCKS[id]!.hardness)) return;
    this.world.apply(x, y, z, this.remains(x, y, z, id, o.drops && !o.skill?.gentle));
    this.crumble(x, y, z, v, o.quiet);
    this.engine.touchShadows();
    // what comes out of it is there at once. A crystal goes off instead, the egg leaps away, and where everybody has everything nothing comes out
    if (!o.drops || this.creative || id === B.END_CRYSTAL || id === B.DRAGON_EGG) { this.link.broke(x, y, z, v, o); return; }
    const dice = this.rng.int(0, DICE - 1);
    (this.things as EchoThings).reap(this.link.broke(x, y, z, v, o, dice), dice, (luck) => this.dropBlock(x, y, z, v, breaking(howOf(o)).skill, luck));
  }
  /** Somebody whose doings are reckoned here, or elsewhere, takes a blow from the player. */
  strike(who: Mob | Peer, amount: number, push: number, more: Extra = {}): boolean {
    const b = this.player.body;
    if (!this.link) return 'kind' in who && who.hurt(amount, this.player, [b.x, b.z], push, more);
    if ('kind' in who && (who.dead || who.hurtTime > 4)) return false;
    this.link.hit(who, amount, push, more);
    return true;
  }
  /** Holds something out to a creature. */
  offer(m: Mob, s: Stack | null): boolean {
    const p = this.player, { link } = this, what = m.accepts(s, p), key = s?.key ?? '', cost = what && costs(what, key), got = what === 'fill' ? filled(m, key) : null;
    if (what === 'open') { this.openBox('packs', [m.seat.id, -1, 0]); return true; }
    if (what === 'ask') {
      if (m.aim === p) { this.ui.say(`${m.spec.name} will not talk to you for a while`); return true; }
      if (link) link.offer(m, key, what); else m.offer(s, p);
      if (m.wit instanceof Settler && m.wit.jobless) { this.ui.say('They have not learned a trade yet. They will once there is a free lectern, loom, compost bin, barrel, stonecutter or another such block close by'); return true; }
      return this.ui.open('trade', [m.id, -1, 0]);
    }
    if (!what || !link) { const done = !!what && m.offer(s, p); if (done && got) this.use.exchange(got); return done; }
    if (what === 'mount') return this.rides.mount(m.seat, p);
    link.offer(m, key, what);
    if (cost && !p.creative) p.pay(cost);
    if (got) this.use.exchange(got);
    return true;
  }
  /** Does something with a rope, if there is one in play. */
  hitch(e: Mob | Ride | Post): boolean {
    const p = this.player, what = this.tethers.would(p, e, p.holding);
    if (!what) return false;
    if (this.link) this.link.hitch(e, what, p.holding); else this.tethers.use(p, e, p.holding);
    if ((what === 'lead' || what === 'start') && !p.creative) p.pay('one');
    return true;
  }
  /** Lets a creature out of an egg or a bucket. */
  override hatch(key: string, at: readonly [number, number, number], coat = 0, young = false): boolean {
    if (!this.link) return super.hatch(key, at, coat, young);
    if (this.link.welcome.peaceful && SPECIES[hatches(key)!].hostile) return false;
    this.link.send(['hatch', key, [...at], coat, young]);
    return true;
  }
  /** Bone meal. */
  nourish(x: number, y: number, z: number): boolean {
    if (!this.link) return this.sim.nourish(x, y, z);
    if (!this.sim.hungry(x, y, z)) return false;
    this.link.send(['feed', x, y, z]);
    return true;
  }
  /** Sets fire to something with a firesteel. Returns false when nothing here burns. */
  spark(x: number, y: number, z: number): boolean {
    const v = this.get(x, y, z), id = v & 255;
    if (!this.link) return this.sim.machines.ignite(x, y, z);
    if (id !== B.BLAST_KEG && id !== B.DRAGON_EGG && !(id === B.CAMPFIRE && (v >> 8) & 4) && !(B.BEDS.has(id) && realmOf(x)) && !tinder(this.get, x, y, z)) return false;
    this.link.send(['spark', x, y, z]);
    return true;
  }
  /** Hangs food over a campfire. */
  hang(x: number, y: number, z: number, key: string): boolean {
    if (!this.link) return this.sim.hang(x, y, z, key);
    if ((this.get(x, y, z) >> 8) & 4 || (this.sim.fires.get(pos(x, y, z))?.length ?? 0) > 3) return false;
    this.link.send(['hang', x, y, z, key]);
    return true;
  }
  /** Puts paper, paint or tiles on a side of a block, or a rug under furniture, and takes them off again with 0. `paid`: with what the player has with them. */
  lay([x, y, z]: Cell, side: number, v: number, paid: boolean) {
    const before = this.world.laidAt(x, y, z, side);
    if (!this.world.cover(x, y, z, side, v)) return;
    this.link?.send(['lay', x, y, z, side, v, before, paid && !this.player.creative]);
    this.engine.touchShadows();
  }
  /** Puts one of something on show, on a plate, a shelf or the wall, or takes it off again with null. */
  exhibit(x: number, y: number, z: number, i: number, s: Stack | null): boolean {
    const p = this.player;
    if (this.link) this.link.send(['show', x, y, z, i, s && [s.key, 1, s.wear ?? 0, s.lore ?? '']]);
    else {
      const was = this.sim.exhibit(x, y, z, i, s);
      if (was === undefined) return false;
      if (was && !p.creative && p.inv.wouldLeave(was)) this.toss(was); else if (was && !p.creative) p.inv.add(was);
    }
    if (s && !p.creative) p.inv.spend();
    return true;
  }
  /** Does somebody else sit there? */
  taken([x, y, z]: Cell): boolean { for (const q of this.link?.peers.all.values() ?? []) if (q.now.sits && !q.dead && Math.floor(q.body.x) === x && Math.floor(q.body.z) === z && Math.abs(q.body.y - y) < 0.5) return true; return this.mobs.list.some((m) => m.sits && m.high > 0 && !m.dead && Math.floor(m.body.x) === x && Math.floor(m.body.z) === z && Math.abs(m.body.y - y) < 0.5); }
  /** The player is somewhere else from one moment to the next, but only by a step: the picture follows them there. */
  glide(x: number, y: number, z: number) { this.slip.set(x, y, z); }
  /** Writes on a sign. */
  write(x: number, y: number, z: number, text: string) {
    if ((this.get(x, y, z) & 255) !== B.SIGN) return;
    this.sim.signs.set(pos(x, y, z), wording(text));
    this.link?.send(['sign', x, y, z, wording(text)]);
  }
  /** What belongs to the player. Whoever sits in a boat with a crate, or on an animal that carries some, looks into that. */
  satchel() { const p = this.player, r = p.ride; if (r?.slots && (r instanceof Steed || r.boat)) this.openBox(hold(r.kind), [r.id, -1, 0]); else this.ui.open(p.creative ? 'catalog' : 'bag'); }
  /** Looks into a crate, a kiln or a cart; a server has to tell what is in there. */
  openBox(kind: BoxKind, at: [number, number, number]) {
    const { link } = this;
    if (!link) { if (this.ui.open(kind, at) && at[1] >= 0) this.guard(...at, this.player); } else link.open(kind, at, () => { if (!this.ui.open(kind, at)) link.shut(); });
  }
  /** Other people whom the player's blows and arrows can hurt. */
  *rivals(): Iterable<Peer> { if (this.link?.welcome.duel) for (const p of this.link.peers.all.values()) if (!p.dead && !p.now.asleep) yield p; }
  known(key: string) { return ITEMS.has(key); }

  /** Throws something out in front. */
  toss(s: Stack) {
    const p = this.player, w = this.wearer, d = w?.way ?? p.look(), at = w?.from ?? { x: p.body.x, y: p.eyeY - 0.25, z: p.body.z };
    this.things.drop(at.x + d[0] * 0.3, at.y, at.z + d[2] * 0.3, s, [d[0] * 0.3 + p.body.vx, d[1] * 0.3 + 0.1, d[2] * 0.3 + p.body.vz], 40);
  }
  /** Q: drops one item or, with `all`, the whole stack. */
  letGo(all: boolean) {
    const inv = this.player.inv, s = inv.held;
    if (!s || this.player.dead) return;
    this.toss({ ...s, n: all ? s.n : 1 });
    inv.spend(all ? s.n : 1);
    this.use.wave();
  }

  /** Changes what the player looks like, from the outside and what they see of themselves. */
  dress(look: Look) { this.figure.wanderer.look = look; this.hand.wear(look); this.other.wear(look); }
  get look(): Look { return this.figure.wanderer.look; }
  /** The player steps in front of a mirror to change something about themselves. */
  fit(at: [number, number, number]) {
    if (this.player.ride) { this.ui.say('Get down first'); return; }
    const model = Fitting.mirror(this, at[0] + 0.5, at[2] + 0.5, this.wearer !== null);
    if (!this.ui.fit(model, at)) return;
    this.model = model;
    this.engine.post.cut();
  }

  /** F: each hand takes what the other one had. */
  swapHands() {
    const p = this.player, { inv } = p;
    if (p.dead || (!inv.main && !inv.off)) return;
    inv.swap();
    this.sound.ui('equip', 0.4);
  }

  picked(key: string, n: number) {
    const b = this.player.body;
    this.sound.play('pop', b.x, b.y + 0.8, b.z, 0.35);
    this.ui.gained(key, n);
  }

  override explode(x: number, y: number, z: number, power: number, cause: string) { super.explode(x, y, z, power, cause); this.shake(x, z); }
  override burst(...how: Parameters<Stage['burst']>) { super.burst(...how); this.shake(how[0], how[2]); }
  /** Whom the stars of a rocket hurt that has pulled somebody along is for the server to say, and it shows them to everybody. */
  override salute(...how: Parameters<Stage['salute']>) {
    if (!this.link) { super.salute(...how); return; }
    const [x, y, z, fire, v] = how;
    this.link.send(['salute', [x, y, z], [...v], fire]);
  }
  /** A blast makes the view tremble. */
  shake(x: number, z: number) { const b = this.player.body; this.quake = Math.max(this.quake, clamp(1.6 - Math.hypot(b.x - x, b.z - z) / 18, 0, 1.4)); }

  // ------------------------------------------------------------ sleep, death, return

  lieDown(x: number, y: number, z: number, s: number) {
    const p = this.player, [fx, fz] = FACING[s & 3]!, foot: [number, number] = s & 4 ? [x - fx, z - fz] : [x, z];
    if (realmOf(x)) { this.spark(x, y, z); return; } // it does not put up with that
    p.home = [foot[0], y, foot[1]];
    if (!this.isNight && !this.weather.wild) { this.ui.say('You will wake up here. Sleep comes after sunset, or in a thunderstorm'); return; }
    if (this.mobs.list.some((m) => (m.spec.hostile || m.prowls || (m.mad && m.foe === p)) && !m.dead && Math.hypot(m.body.x - x, m.body.z - z) < 8 && Math.abs(m.body.y - y) < 5)) { this.ui.say('Something is prowling too close to sleep'); return; }
    this.asleep = 1;
    p.gliding = false;
    p.body.put(x + 0.5, y + 0.57, z + 0.5);
    p.yaw = Math.atan2(fx, fz);
  }
  private dream() {
    const p = this.player;
    this.asleep++;
    if (p.hurtTime > 8) { this.asleep = 0; return; }
    if (this.asleep < 64) { this.clock++; return; }
    if (this.clock > 200) this.days++;
    this.clock = 60;
    this.weather.pass();
    this.rest(p);
    this.wake();
  }
  /** In company, sleep lasts until enough others lie down too, or until the player gets up. */
  private doze() {
    this.asleep++;
    if (this.player.hurtTime > 8) { this.asleep = 0; return; }
    if (this.asleep > 10 && this.input.jump) { this.asleep = 0; this.player.body.put(...(this.beside(this.player.home!) ?? this.player.spawn)); this.engine.post.cut(); }
  }
  /** A new morning. */
  wake() {
    const p = this.player, b = p.body;
    if (this.asleep || !this.link) b.put(...(this.beside(p.home!) ?? p.spawn));
    this.asleep = 0;
    this.engine.post.cut();
    this.sound.play('dawn', b.x, b.y + 2, b.z, 0.6);
    this.ui.say(`Day ${this.days + 1}`);
  }
  /** Standing room next to a bed, if the bed is still there. */
  private beside([x, y, z]: [number, number, number]): [number, number, number] | null {
    if (this.world.loaded(x, z) && !B.BEDS.has(this.get(x, y, z) & 255)) return null;
    for (let r = 1; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (const dy of [0, 1, -1]) if (B.SOLID[this.get(x + dx, y + dy - 1, z + dz) & 255] && !B.BEDS.has(this.get(x + dx, y + dy, z + dz) & 255) && free(this.get, x + dx + 0.5, y + dy, z + dz + 0.5, 0.6, 1.8)) return [x + dx + 0.5, y + dy, z + dz + 0.5];
    return this.world.loaded(x, z) ? null : [x + 0.5, y + 0.6, z + 0.5];
  }

  died(cause: string) {
    const p = this.player, b = p.body;
    this.asleep = 0;
    this.stats.deaths++;
    for (const s of p.inv.spill()) this.things.drop(b.x, b.y + 0.9, b.z, s, [this.rng.range(-0.14, 0.14), this.rng.range(0.15, 0.35), this.rng.range(-0.14, 0.14)], 40);
    this.things.shed(b.x, b.y + 0.9, b.z, Math.min(100, p.level * 7));
    p.level = p.bar = 0;
    this.ui.died(cause);
    if (this.link) { this.link.send(['died', cause]); this.link.keep(true); }
  }
  respawn() {
    const p = this.player, home = p.home ? this.beside(p.home) : null;
    if (p.home && !home) { p.home = null; this.ui.say('Your bed is gone'); }
    p.revive();
    p.body.put(...(home ?? p.spawn));
    if (!home) { p.yaw = this.facing; p.pitch = 0; this.unsettled = true; }
    this.engine.post.cut();
    for (const m of this.mobs.list) { m.foe = null; m.anger = 0; }
  }

  // ------------------------------------------------------------ saving

  save(): GameSave {
    const p = this.player;
    return { clock: this.clock, days: this.days, mode: p.mode, peaceful: this.peaceful, spawn: [...p.spawn, this.facing], player: p.save(this.ui.holding()), sim: this.sim.save(), weather: this.weather.save(), mobs: this.mobs.save(), drops: this.things.save(), rides: this.rides.save(), ropes: this.tethers.save(), laid: this.world.laidOut(), slept: [...this.slept], stats: this.stats };
  }
  restore(s: GameSave) {
    const p = this.player;
    this.clock = s.clock; this.days = s.days; this.peaceful = s.peaceful; this.stats = { ...this.stats, ...s.stats };
    p.mode = s.mode;
    p.spawn = [s.spawn[0], s.spawn[1], s.spawn[2]];
    this.facing = s.spawn[3];
    p.restore(s.player);
    this.world.layOut(s.laid ?? []);
    this.weather.restore(s.weather);
    this.sim.restore(s.sim, s.mobs.chunks);
    this.mobs.restore(s.mobs);
    this.things.restore(s.drops);
    this.rides.restore(s.rides ?? []);
    this.tethers.restore(s.ropes ?? []);
    for (const [name, day] of s.slept ?? []) this.slept.set(name, day);
  }
  nearestFoe(): Mob | null { let best: Mob | null = null, d = 24; for (const m of this.mobs.list) if (m.foe === this.player && !m.dead) { const k = Math.hypot(m.body.x - this.player.body.x, m.body.z - this.player.body.z); if (k < d) { d = k; best = m; } } return best; }
}
