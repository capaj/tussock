import { TAU, clamp } from '../core/math.ts';
import { Mob, type Deed, type MobKey } from '../entity/mobs.ts';
import { Ride, Steed, isRide } from '../entity/rides.ts';
import { Post } from '../entity/tethers.ts';
import type { Limb } from '../entity/wit.ts';
import type { Peer } from '../net/peers.ts';
import * as B from '../world/blocks.ts';
import { CAGED } from '../world/caged.ts';
import { PIECE } from '../world/furniture.ts';
import { WORLD_H } from '../world/gen/terrain.ts';
import { realmOf } from '../world/realms.ts';
import type { Game } from './game.ts';
import type { Slot, Stack } from './inventory.ts';
import { Circuits } from './circuits.ts';
import { ammunition, arrow, LOBS, lobbed, thrown } from '../entity/things.ts';
import { packed, rocketOf } from './fireworks.ts';
import { SKULL, WINGS, digRate, digging, hangs, hatches, item, rots, sturdy, type ItemDef } from './items.ts';
import { FACES, free, pickBoxes, rayBox, raycast, solidBoxes, solids, type Box, type Hit } from './physics.ts';
import { Cast } from './cast.ts';
import { otherHalf } from './furnish.ts';
import { Housework } from './housework.ts';
import { FACING, SIDE_OF, heading, pos } from './places.ts';
import { crippled, edge, read, rune, sweeps, swept } from './runes.ts';
import { isRail, layRail } from './rails.ts';
import { hold } from './sim.ts';
import { VIOLET } from './violet.ts';
import { HERE, WARM, WARPS, away } from './waystones.ts';
import type { Names } from './wearer.ts';

const TILLABLE = new Set([B.TURF, B.DIRT, B.PATH, B.LITTER, B.SNOWTURF]);
const TRODDEN = new Set([B.TURF, B.DIRT, B.LITTER, B.SNOWTURF]);
/** Slab id -> the full block two of them make. */
const PILLAR = B.ALIASES.get('purpur_pillar')!;
const WHOLE = new Map(B.SLABS.map((id) => { const k = B.BLOCKS[id]!.key.replace('_slab', ''); return [id, (B.BY_KEY.get(`${k}_planks`) ?? B.BY_KEY.get(k))!.id]; }));
/** Blocks that answer to a touch; holding the button down does not build against them. */
const TOUCHY = new Set([B.WORKBENCH, ...B.KILNS, B.CRATE, B.BARREL, B.BED, B.DISPENSER, B.DROPPER, B.HOPPER, B.CHIME, ...[...B.DOORS, ...B.HATCHES, ...B.GATES].filter((id) => !B.LOCKED.has(id)), B.SIGN, B.RUNE_TABLE, B.ANVIL, B.WHETSTONE, B.STILL, B.CAKE, B.POT, B.COMPOSTER, B.MIRROR, B.WAYSTONE]);
/** The side a direction points to most: +x -x +y -y +z -z. */
const side = ([x, y, z]: readonly [number, number, number]) => (Math.abs(y) > Math.abs(x) && Math.abs(y) > Math.abs(z) ? (y > 0 ? 2 : 3) : SIDE_OF[heading(x, z)]!);
/** What a creature eats out of a hand. Keeping the button down gives one after the other. */
const FEEDS = new Set<Deed | null>(['tame', 'soothe', 'heal', 'feed']);
const EAT = 32, DRAW = 20, SWING = 6;
/** Ticks for one stroke along the back of a dog or a cat, and from where its beginning the hand is on it. A click is worth two. */
export const STROKE = 15;
const TOUCH = 4;
/** Ticks after a blow in which another one that lands on an animal of one's own was not meant for it. */
const FRAY = 30;
/** How far away an animal of one's own still hears what it is told, and how close it has to be to be stroked; ticks to come over for that. */
const CALL = 6, HAND = 3.6, COME = 100;
/** How fast things leave the hand, and how many ticks go by until the next one. */
const THROWS: Record<string, readonly [speed: number, wait: number]> = { flicker_pearl: [1.5, 20], gust: [1.5, 10], snowball: [1.5, 4], harpoon: [2.5, 12] };
/** Ticks until somebody has the breath to blow a horn again. */
const BREATH = 140;
/** A wide blow, and a harpoon that drags somebody along, spare whoever belongs to somebody or carries them, and those that are on everybody's side. */
const FRIENDS = new Set<MobKey>(['settler', 'pedlar', 'citizen', 'iron_golem', 'snowman', 'porter', 'pixie']);
const spared = (q: Mob | Peer) => q instanceof Mob && (q.owner !== null || !!q.rider || FRIENDS.has(q.kind));
/** How far a wide blow reaches from whoever strikes it, how far it goes to the sides of the one it is meant for, and above and below them. */
const SWEEP = 3, ASIDE = 1, ABOVE = 0.25;
/** What it does to run into somebody behind a harpoon. */
const RAM = 8;

export type Impact = Hit | Mob | Peer | Ride;

/** Begins there and goes that way. */
interface Line { readonly x: number; readonly y: number; readonly z: number; readonly d: readonly [number, number, number] }

/** What the player's hands do: digging, building, fighting, eating, shooting. */
export class Use {
  hit: Hit | null = null;
  /** Creature, fellow player, boat or cart under the crosshair. */
  mob: Mob | Peer | Ride | null = null;
  /** It is out of reach for a blow, but not for a hand that holds something out. */
  private far = false;
  /** What a creature was fed for with this press of the button. Then nobody eats the rest by accident, and one that was won over is not courted right away. */
  private fed: Deed | null = null;
  // the two mouse buttons
  digHeld = false;
  digPressed = false;
  useHeld = false;
  usePressed = false;
  /** On a touch screen nothing is under a crosshair but only under a finger: its place, both -1..1, while it means something. */
  touch = false;
  /** In the hands of the player is a controller. */
  gamepad = false;
  finger: [number, number] | null = null;
  tapped = false;
  /** Somebody tapped a block that only digging would change. */
  missed = false;
  /** Progress on the block being dug, 0..1. */
  share = 0;
  private spot: [number, number, number] = [0, -1, 0];
  private wait = 0;
  private again = 0;
  /** Ticks until the arm can throw again, and until there is breath for the horn. */
  private heave = 0;
  private blown = 0;
  /** The button went down for a throw. Only then does it go on for as long as it stays down: whoever opens a door, feeds an animal, builds or eats does not throw anything after that. */
  private hurls = false;
  /** Ticks spent eating or drawing the bow, 0 = neither. */
  eating = 0;
  drawing = 0;
  /** It is the left hand that eats, draws the bow or holds up the shield, and the left arm that swings. */
  left = false;
  swingsLeft = false;
  swing = 0;
  swingPrev = 0;
  /** Ticks since the last blow; tools need time to recover. */
  rest = 100;
  /** Holding up a shield. */
  guarding = 0;
  /** Ticks for which something is held up that carries the player to a waystone, 0 = nothing is; and whether they still feel the last blow. */
  calling = 0;
  private sore = 0;
  /** Ticks spent stroking a dog or a cat, 0 = not at it; which one, until when at least, and whether it went on until this button was let go. */
  petting = 0;
  private friend: Mob | null = null;
  private enough = 0;
  private stroked = false;
  private advised = false;
  /** An animal of the player's own that a finger has touched. It waits to be told what that was about. */
  asked: Mob | null = null;
  /** One that is out of reach, but close enough to hear its human. */
  called: Mob | null = null;
  /** Ticks it still has to come over to the hand that is held out. */
  private coming = 0;
  /** Ticks until it is asked for its attention again. */
  private calls = 0;
  /** An enemy behind it, and for how many ticks somebody has not been struck for certain. */
  private past: Mob | null = null;
  private fray = 0;
  /** The button that gave an order is still down: it does not dig as well. */
  private told = false;
  /** The actual contact from an XR frame, kept until the next game tick. */
  private impact: { target: Impact; held: Slot } | null = null;
  /** A block stays cracked between strokes, even when the player draws the pick back. */
  private chipped: Hit | null = null;
  private between = 0;
  readonly cast: Cast;
  /** Furniture, paint and paper. */
  readonly house: Housework;
  private inHand: string | null = null;
  private inLeft: string | null = null;
  private readonly game: Game;

  constructor(game: Game) { this.game = game; this.cast = new Cast(game); this.house = new Housework(game, this); }

  /** What to press for a jump, what to sneak and get off, and what to strike, in the words of whatever the player holds. */
  get names(): Names { return this.game.wearer?.names ?? (this.gamepad ? { jump: 'the A button', sneak: 'the B button', strike: 'The right trigger' } : this.touch ? { jump: 'the upper arrow', sneak: 'the lower arrow', strike: 'A tap' } : { jump: 'Space', sneak: 'Shift', strike: 'A left click' }); }

  get busy() { return this.eating > 0 || this.drawing > 0 || this.guarding > 0 || this.calling > 0; }
  /** Whatever they were doing with the button held down comes to nothing. */
  private drop() { this.eating = this.drawing = this.guarding = this.calling = 0; }
  /** 0..1 readiness of the held weapon. */
  get ready() { const t = this.game.player.inv.main, rate = (t && item(t.key).tool?.rate) || 4; return clamp((this.rest + 0.5) / (20 / rate), 0, 1); }
  get pull() { const f = Math.min(1, this.drawing / DRAW); return (f * f + f * 2) / 3; }

  /** Direction of the hand: through the finger, or where the player looks. */
  private way(): [number, number, number] { return (this.finger && this.game.through(...this.finger)) ?? this.game.player.look(); }
  /** Where the line begins along which the player reaches out, and which way it goes: at the eyes, or at the hand of whoever wears a headset. */
  private get line(): Line { const { wearer: w, player: p } = this.game; return w ? { x: w.from.x, y: w.from.y, z: w.from.z, d: w.way } : { x: p.body.x, y: p.eyeY, z: p.body.z, d: this.way() }; }
  /** A hand does not reach through a wall. When there is one between it and the head, it is that which it touches. */
  private barred({ x, y, z }: Line): Hit | null { const g = this.game, h = g.wearer?.head; if (!h) return null; const dx = x - h.x, dy = y - h.y, dz = z - h.z, l = Math.hypot(dx, dy, dz); return l < 0.01 ? null : raycast(solids(g.get), h.x, h.y, h.z, dx / l, dy / l, dz / l, l); }
  /** Finds what the crosshair or the finger rests on. */
  aim() {
    if (!this.game.wearer && this.touch && !this.finger) { this.hit = this.mob = this.called = null; return; }
    const g = this.game, p = g.player, { line } = this, { x, y, z, d } = line, reach = p.creative ? 5 : 4.5, arm = p.creative ? 5 : 3, bar = this.barred(line), hit = bar ?? raycast(g.get, x, y, z, d[0], d[1], d[2], reach);
    // grass gives way to a hand that holds something out, and to a blow against whoever attacks from behind it
    const first = bar ? 0 : hit ? hit.t : Infinity, wall = hit && !B.SOLID[hit.v & 255] ? raycast(solids(g.get), x, y, z, d[0], d[1], d[2], reach)?.t ?? Infinity : first;
    // boats and carts are within reach a little further away than anything one fights
    let best = Math.min(first, p.creative ? 5 : 4), mob: Mob | Peer | Ride | null = null, behind = Math.min(arm, wall), heard = CALL, others = Infinity;
    this.past = this.called = null;
    for (const r of g.rides.list) {
      if (r === p.ride) continue;
      const { m } = r, k = m.w / 2, t = rayBox(x, y, z, d[0], d[1], d[2], m.x - k, m.y, m.z - k, m.x + k, m.y + m.h, m.z + k);
      if (t < best) { best = t; mob = r; }
    }
    if (!mob) best = Math.min(wall, reach);
    for (const m of [...g.mobs.list, ...g.rivals()]) {
      if (m.dead || (p.ride instanceof Steed && p.ride.mob === m) || (m instanceof Mob && m.borne === p)) continue;
      const box = (q: Limb) => { const r = q.w / 2 + 0.1; return rayBox(x, y, z, d[0], d[1], d[2], q.x - r, q.y, q.z - r, q.x + r, q.y + q.h + 0.1, q.z + r); }, t = Math.min(box(m.body), ...(m instanceof Mob && m.wit ? m.wit.limbs.map(box) : []));
      const own = m instanceof Mob && m.heeds(p), foe = m instanceof Mob && !own && (m.spec.hostile || m.mad);
      if (foe && t < behind) { behind = t; this.past = m; }
      if (!own) others = Math.min(others, foe && t < CALL ? 0 : t); else if (t < heard) { heard = t; this.called = m; }
      if (t < best && ((t < arm && (t < first || foe || own)) || this.treats(m))) { best = t; mob = m; }
    }
    // nobody gives orders through a wall, or while there is an enemy to be struck
    if (this.called && (mob || others < heard || raycast(solids(g.get), x, y, z, d[0], d[1], d[2], heard))) this.called = null;
    this.mob = mob;
    this.far = !(mob instanceof Ride) && best > arm;
    this.hit = mob ? null : hit;
  }

  /** What a creature would let the player do with the thing in the hand at work. */
  private gift(m: Mob | Peer | Ride | null): Deed | null {
    const p = this.game.player, { held } = p.inv, what = held && m instanceof Mob ? m.accepts(held, p) : null;
    return what === 'mount' || what === 'sit' || what === 'pet' ? null : what;
  }
  /** The same for whichever hand it cares about, the right one first. */
  private treats(m: Mob | Peer | Ride | null): Deed | null { return this.gift(m) ?? this.aside(() => this.gift(m)); }
  /** Would whoever is in view eat out of the player's hand now? */
  get feeds() { return FEEDS.has(this.treats(this.mob)); }
  /** Is there a dog or a cat in view that would let itself be stroked, or a parrot that would hop off? */
  get tame() { const m = this.mob, p = this.game.player, what = m instanceof Mob && !this.far ? m.accepts(p.inv.held, p) : null; return what === 'pet' || what === 'sit'; }
  /** Begins to stroke a creature that likes it. A hand that holds something leaves that to the other one, which puts away what it has for as long. */
  private pet(m: Mob): boolean {
    const g = this.game, p = g.player;
    if (this.far || m.accepts(p.inv.held, p) !== 'pet') return false;
    this.stroked = true;
    this.fondle(m, 2);
    if (!this.advised && m.heeds(p)) { this.advised = true; g.ui.say(this.touch ? 'Tap it to make it stay or come along' : `${this.names.strike} makes it stay or come along`); }
    return true;
  }
  /** Strokes a dog or a cat, that many times at least. */
  fondle(m: Mob, times: number) {
    const p = this.game.player, reached = m.near(p.body) < HAND;
    if (!reached && m.sits) { this.game.ui.say('Go closer to pet it'); return; }
    this.coming = reached ? 0 : COME;
    if (this.petting && this.friend === m) { this.enough = this.petting + STROKE * times; return; }
    this.friend = m; this.petting = 1; this.enough = STROKE * times; this.left = !!p.inv.main;
  }
  /** Tells an animal of one's own to stay where it is, or to come along again. */
  order(m: Mob) {
    const g = this.game;
    this.petting = 0; this.friend = null;
    if (g.link) g.link.offer(m, '', 'sit'); else m.order(g.player);
    this.wave();
  }
  /** Left button or finger on an animal of one's own: nobody strikes that. In a fight the blow goes past it. */
  private own(m: Mob) {
    this.told = true;
    if (this.past) this.strike(this.past);
    else if (this.fray) this.wave();
    else if (this.touch) { this.asked = m; this.calls = 0; }
    else this.order(m);
  }
  /** Goes on with that while the button is down, and to the end of a stroke after that. */
  private stroke() {
    const g = this.game, p = g.player, m = this.friend!, b = m.body;
    if (this.digHeld || this.digPressed || !g.mobs.list.includes(m) || m.accepts(null, p) !== 'pet' || Math.hypot(b.x - p.body.x, b.y - p.body.y, b.z - p.body.z) > (this.coming ? CALL + 1 : 4.5) || (this.petting > this.enough && this.petting % STROKE === 1 && !this.useHeld)) { this.petting = 0; this.friend = null; return; }
    // from further away it comes to the hand first
    if (this.coming) { if (m.near(p.body) < 2) this.coming = 0; else { if (--this.coming % 10 === 0) g.offer(m, null); if (this.coming) return; } }
    if (this.petting % STROKE === TOUCH) g.offer(m, null);
    this.petting++;
  }
  /** Does something with the left hand, unless that is empty. */
  private aside<T>(act: () => T): T | null { const { inv } = this.game.player; return inv.off && inv.using(true, act); }
  /** Nobody strikes a wolf with a bone, a horse with an apple or a cat with a fish. Whichever button it was, they get it. Returns false when it is a blow after all. */
  private treat(m: Mob | Peer | Ride): boolean {
    const { held } = this.game.player.inv;
    if (!(m instanceof Mob) || !held || !m.fancies(held.key) || !(this.touch || m.kind === 'wolf' || m.spec.proud || m.spec.bait)) return false;
    if (FEEDS.has(this.gift(m))) this.game.offer(m, held);
    this.wave();
    return true;
  }

  tick() {
    const g = this.game, p = g.player, key = p.inv.main?.key ?? null, other = p.inv.off?.key ?? null, busy = <T>(act: () => T) => p.inv.using(this.left, act);
    this.swingPrev = this.swing;
    if (this.swing > 0) { this.swing += 1 / SWING; if (this.swing > 1) this.swing = this.swingPrev = 0; }
    this.rest++;
    if (this.wait) this.wait--;
    if (this.again) this.again--;
    if (this.heave) this.heave--;
    if (this.fray) this.fray--;
    if (this.asked && --this.calls < 0) { this.calls = 10; if (g.link) g.link.offer(this.asked, '', 'ask'); else this.asked.listen(p); }
    if (this.blown) this.blown--;
    if (this.left ? other !== this.inLeft : key !== this.inHand) this.drop();
    if (p.hurtTime > this.sore) this.calling = 0;
    this.sore = p.hurtTime;
    if (key !== this.inHand) { this.inHand = key; this.rest = 0; if (this.chipped) this.stop(); }
    this.inLeft = other;
    const idle = p.dead || g.travelling;
    this.cast.tick((key === 'rod' || other === 'rod') && !idle);
    if (p.surging && !idle) this.ram();
    if (idle) { this.digPressed = this.usePressed = this.tapped = false; this.finger = null; this.stop(); this.drop(); this.petting = 0; this.asked = this.impact = null; return; }
    this.aim();
    if (this.petting) this.stroke();
    if (this.tapped) this.tap();
    // left button
    if (this.digPressed) {
      this.asked = null;
      if (this.swat()) { this.wave(); this.rest = 0; }
      else if (this.called) this.own(this.called);
      else if (this.mob instanceof Mob && this.mob.heeds(p)) this.own(this.mob);
      else if (this.mob) { if (!this.treat(this.mob)) { if (this.far) this.wave(); else this.strike(this.mob); } }
      else if (!this.hit) { this.wave(); this.rest = 0; }
      else if ((this.hit.v & 255) === B.CHIME) g.sim.machines.ring(this.hit.x, this.hit.y, this.hit.z, (this.hit.v >> 8) & 31);
    }
    if (!this.digHeld) this.told = false;
    const contact = this.impact, chip = this.chipped;
    this.impact = null;
    if (chip && (--this.between <= 0 || this.busy || g.get(chip.x, chip.y, chip.z) !== chip.v)) this.stop();
    if (contact && contact.held === p.inv.main) {
      const t = contact.target;
      if ('fz' in t) {
        if (!this.busy && g.get(t.x, t.y, t.z) === t.v) {
          if ((t.v & 255) === B.CHIME) g.sim.machines.ring(t.x, t.y, t.z, (t.v >> 8) & 31);
          this.dig(t, true);
        }
      } else {
        this.stop();
        if (t instanceof Ride ? g.rides.list.includes(t) : this.foes().includes(t)) this.strike(t, true);
      }
    } else if (this.digHeld && !this.busy && !this.told) this.dig(this.hit);
    else if (!this.chipped) this.stop();
    // right button
    if (this.usePressed || !this.useHeld) this.hurls = false;
    if (this.useHeld || this.usePressed) {
      if (this.eating) busy(() => this.chew());
      else if (this.calling) busy(() => this.call());
      else if (this.guarding) this.guarding++;
      else if (this.drawing) { this.drawing++; if (this.drawing === 2) g.audio.play('draw', p.body.x, p.eyeY, p.body.z, 0.6); }
      else if (this.usePressed || !(this.again || this.stroked)) { this.stroked = false; this.interact(this.usePressed); }
    } else {
      if (this.drawing) busy(() => this.loose());
      this.drop();
      this.fed = null;
      this.stroked = false;
    }
    this.digPressed = this.usePressed = false;
  }

  /** One touch does what makes sense: feeds or strikes a creature, uses or builds on a block. */
  private tap() {
    const g = this.game, p = g.player, { held } = p.inv, { asked, called } = this, meant = this.mob ?? called;
    this.tapped = false;
    this.asked = null;
    if (asked && (!meant || meant === asked)) { this.finger = null; return; } // never mind
    if (this.mob instanceof Ride) { const r = this.mob; if (g.hitch(r)) this.wave(); else if (!this.board(r, held) && !this.aside(() => g.hitch(r) || this.board(r, g.player.inv.off))) this.strike(r); }
    else if (this.mob) {
      const m = this.mob, armed = !!held && sturdy(item(held.key).tool);
      if (m !== this.friend) this.petting = 0;
      if (m instanceof Mob && g.hitch(m)) this.wave();
      else if (m instanceof Mob && m.heeds(p) && this.leaves(m, held, armed)) this.own(m);
      else if (m instanceof Mob && this.pet(m)) { /* the hand is on its way */ }
      else if (m instanceof Mob && !(armed && this.idle(m, held)) && g.offer(m, held)) this.wave();
      else if (this.aside(() => m instanceof Mob && (g.hitch(m) || (this.gift(m) !== null && g.offer(m, g.player.inv.off))))) this.wave(true);
      else if (!this.treat(m)) { if (this.far) this.wave(); else this.strike(m); }
    }
    else if (called) this.own(called);
    else {
      const busy = this.interact(true);
      if (this.calling) g.ui.say('Keep your finger on the screen until it is ready');
      this.drop(); // those need a finger that rests
      if (!busy && this.hit) { this.wave(); this.missed = true; }
    }
    this.finger = null;
  }
  /** Is there nothing it would let the player do with that, apart from what one may ask of it anyway? */
  private leaves(m: Mob, s: Stack | null, armed: boolean) { const what = this.far ? 'feed' : m.accepts(s, this.game.player); return what === null || what === 'pet' || what === 'sit' || (armed && what === 'mount'); }
  /** Would it only let itself be ridden? A finger with a weapon means something else. */
  private idle(m: Mob, s: Stack | null) { return m.accepts(s, this.game.player) === 'mount'; }
  wave(left = this.game.player.inv.lefty) { this.swing = this.swingPrev = 0.001; this.swingsLeft = left; this.game.wearer?.feel(left, 0.3, 22); }

  // ------------------------------------------------------------ fighting

  /** The main trigger can still give orders in swing mode. Never redirect it to an enemy behind the pet. */
  tellPet() {
    const m = this.called ?? this.mob;
    if (m instanceof Mob && m.heeds(this.game.player)) this.order(m);
  }
  /** One collision, one action. A new aim on the following tick cannot change what was hit. */
  lash(target: Impact) { this.impact ??= { target, held: this.game.player.inv.main }; }
  restArm() { this.impact = null; if (this.chipped) this.stop(); }
  /** Sends a ball of fire or a gust that is about to arrive back to where it came from. */
  private swat(): boolean {
    const g = this.game, p = g.player, { x, y, z, d } = this.line, r = 0.75;
    const a = g.things.shots.find((q) => g.things.strikes(q, p) && rayBox(x, y, z, d[0], d[1], d[2], q.x - r, q.y - r, q.z - r, q.x + r, q.y + r, q.z + r) < 5);
    return !!a && g.things.bat(a, p, d);
  }

  private strike(m: Mob | Peer | Ride, contact = false) {
    const g = this.game, p = g.player, b = p.body, s = this.ready, tool = p.inv.held ? item(p.inv.held.key).tool : undefined;
    if (m instanceof Ride) { this.wave(); this.rest = 0; g.rides.strike(m, Math.max(1, (sturdy(tool) ? tool!.damage : 1) * (0.2 + s * s * 0.8)), p); return; }
    const fierce = s > 0.9 && b.vy < -0.08 && !b.onGround && !b.ladder && b.wet < 0.1 && !p.sprinting && !p.flying, rush = p.sprinting && s > 0.9;
    this.wave();
    this.rest = 0;
    this.fray = FRAY;
    const by = p.inv.held, force = Math.max(0.5, (sturdy(tool) ? tool!.damage : 1) + 3 * p.has('might') - 4 * p.has('weak')) * (0.2 + s * s * 0.8);
    const wide = !contact && s > 0.9 && !fierce && !rush && b.onGround && !p.flying && !p.ride && sweeps(by);
    if (!this.blow(m, force * (fierce ? 1.5 : 1), (rush ? 0.8 : 0.4) + 0.4 * rune(by, 'shove'), s)) return;
    g.wearer?.feel(p.inv.lefty, 0.7, 70);
    p.tire(0.1);
    g.audio.play(fierce || rush ? 'smack' : 'hit', m.body.x, m.body.y + m.body.h * 0.6, m.body.z, 0.5 + 0.5 * s);
    if (fierce) g.fx.sparkle(m.body.x, m.body.y + m.body.h * 0.7, m.body.z, 10, [1.4, 0.9, 0.4]);
    if (s > 0.9 && edge(by, m instanceof Mob ? m.spec : null)) g.fx.sparkle(m.body.x, m.body.y + m.body.h * 0.6, m.body.z, 6, [0.5, 0.25, 1.9]);
    if (wide) this.sweep(m, force, s);
    if (rush) { b.vx *= 0.6; b.vz *= 0.6; p.sprinting = false; }
    if (tool && sturdy(tool) && !p.creative) this.wear(tool.kind === 'blade' ? 1 : 2);
  }
  /** Whoever is struck feels what is in the hand and everything that is written on it. `s`: how far the arm had recovered from the last blow. */
  private blow(m: Mob | Peer, force: number, push: number, s: number): boolean {
    const g = this.game, by = g.player.inv.held, spec = m instanceof Mob ? m.spec : null;
    return g.strike(m, force + edge(by, spec) * s, push, { fire: 80 * rune(by, 'scorch'), spoils: rune(by, 'spoils'), slow: crippled(by, spec, g.rng) });
  }
  /** Everybody the player may strike. */
  foes(): (Mob | Peer)[] { return [...this.game.mobs.list, ...this.game.rivals()].filter((q) => !q.dead && !spared(q)); }
  /** A blade that had all the time it needed cuts a wide arc on firm ground, and those close to the enemy get their share. */
  private sweep(m: Mob | Peer, force: number, s: number) {
    const g = this.game, p = g.player, b = p.body, t = m.body, hurt = swept(p.inv.held, force) * s;
    for (const q of this.foes()) {
      const c = q.body, r = (t.w + c.w) / 2 + ASIDE;
      if (q === m || Math.abs(c.x - t.x) > r || Math.abs(c.z - t.z) > r || c.y > t.y + t.h + ABOVE || c.y + c.h < t.y - ABOVE || Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) > SWEEP) continue;
      this.blow(q, hurt, 0.4, s);
    }
    g.fx.sweep(b.x - Math.sin(p.yaw), b.y + b.h * 0.5, b.z - Math.cos(p.yaw), p.yaw % TAU);
    g.audio.play('sweep', b.x, p.eyeY - 0.4, b.z, 0.8);
  }
  /** Whoever is in the way of somebody behind a harpoon is run through, and that is the end of the ride. */
  private ram() {
    const g = this.game, p = g.player, b = p.body, r = b.w / 2;
    const m = this.foes().find(({ body: c }) => { const w = c.w / 2 + r; return c.x > Math.min(b.px, b.x) - w && c.x < Math.max(b.px, b.x) + w && c.z > Math.min(b.pz, b.z) - w && c.z < Math.max(b.pz, b.z) + w && c.y < Math.max(b.py, b.y) + b.h && c.y + c.h > Math.min(b.py, b.y); });
    if (!m) return;
    p.surging = 0;
    b.vx *= -0.2; b.vy *= -0.2; b.vz *= -0.2;
    if (!this.blow(m, RAM, 0.4, 1)) return;
    g.audio.play('smack', m.body.x, m.body.y + m.body.h * 0.6, m.body.z, 1);
    this.wear(1);
  }
  wear(n: number) {
    const g = this.game, p = g.player, held = p.inv.held;
    if (!held || !n || p.creative) return;
    if (p.inv.wear(n)) { g.audio.play('snap', p.body.x, p.eyeY, p.body.z, 1); g.ui.say(`Your ${item(held.key).name.toLowerCase()} broke`); }
  }

  /** Does the raised shield face whatever comes from there? */
  shielded([x, z]: [number, number]): boolean { const p = this.game.player, b = p.body, d = p.look(); return this.guarding > 3 && (x - b.x) * d[0] + (z - b.z) * d[2] > 0; }
  /** The shield took a blow. */
  parry(amount: number) { const { inv } = this.game.player; inv.using(this.left, () => { this.wear(Math.max(1, Math.floor(amount))); if (inv.held?.key !== 'shield') this.guarding = 0; }); }

  // ------------------------------------------------------------ digging

  private stop() { this.chipped = null; if (this.share > 0) { this.share = 0; this.game.fx.crack(0, 0, 0, 0); } }

  private dig(h: Hit | null, contact = false) {
    const g = this.game, p = g.player;
    if (!h) { this.stop(); return; }
    if (h.x !== this.spot[0] || h.y !== this.spot[1] || h.z !== this.spot[2]) { this.stop(); this.spot = [h.x, h.y, h.z]; }
    if (this.wait) return;
    const b = B.dugAs(h.v), held = p.inv.held, tool = held ? item(held.key).tool : undefined;
    if (contact || !this.swing) this.wave();
    if (p.creative) {
      if (tool?.kind === 'blade') return;
      g.breakBlock(h.x, h.y, h.z, { drops: false });
      this.wait = 5;
      return;
    }
    const wetHead = p.headUnder && !rune(p.inv.armor[0], 'diver'), aloft = !p.body.onGround && !p.body.ladder;
    // One physical impact does the work of one animated tool stroke. Resting against the block adds nothing.
    this.share += (contact ? SWING : 1) * digRate(b, tool, wetHead || aloft, rune(held, 'deft')) * (wetHead && aloft ? 0.2 : 1) * 0.3 ** p.has('tired');
    if (this.share < 1) {
      if (contact) { this.chipped = h; this.between = 40; }
      g.fx.crack(h.x, h.y, h.z, this.share);
      if (contact || g.tick % 4 === 0) {
        const f = FACES[h.face]!;
        g.audio.dig(b.sound, h.x + 0.5, h.y + 0.5, h.z + 0.5);
        g.fx.peck(h.x + h.fx, h.y + h.fy, h.z + h.fz, f[0], f[1], f[2], h.v, 3);
      }
      return;
    }
    const { harvest } = digging(b, tool), quick = b.hardness === 0;
    this.stop();
    if (!quick) this.wait = 5;
    // shears keep leaves and grass whole
    if (tool?.kind === 'shears' && (b.leaves || b.id === B.TALLGRASS || b.id === B.FERN || b.id === B.COBWEB)) { g.breakBlock(h.x, h.y, h.z, { drops: false }); g.things.drop(h.x + 0.5, h.y + 0.4, h.z + 0.5, { key: b.key, n: 1 }); this.wear(1); } else {
      g.breakBlock(h.x, h.y, h.z, { drops: harvest, skill: { gentle: rune(held, 'gentle') > 0, bounty: rune(held, 'bounty') } });
      if (!quick) this.wear(!sturdy(tool) ? 0 : tool!.kind === 'blade' ? 2 : 1);
    }
    g.wearer?.feel(p.inv.lefty, 0.6, 45);
    g.stats.mined++;
    p.tire(0.005);
  }

  // ------------------------------------------------------------ the other hand

  /** The right hand goes first. Where that has nothing to do, the left one tries: a torch in it is set down while the right one holds a pick. */
  private interact(fresh: boolean): boolean {
    const { inv } = this.game.player, main = inv.main;
    this.again = 4;
    if (fresh && this.mob !== this.friend) this.petting = 0;
    if (!this.petting) this.left = false;
    if (this.attempt(fresh)) return true;
    // whoever builds with the right hand does not want the left one to step in where a block does not fit
    if (this.eating || (this.hit && main && (item(main.key).voxel ?? item(main.key).cover) !== undefined)) return false;
    const done = this.aside(() => this.attempt(fresh)) ?? false;
    if (!this.petting) this.left = this.busy;
    return done;
  }
  /** What the hand at work does with what is in it. */
  private attempt(fresh: boolean): boolean {
    const g = this.game, p = g.player, held = p.inv.held, def = held ? item(held.key) : null, h = this.hit;
    if ((this.mob instanceof Ride || this.mob instanceof Mob) && fresh && g.hitch(this.mob)) { this.wave(); return true; }
    if (this.mob instanceof Ride && fresh && this.board(this.mob, held)) return true;
    if (this.mob instanceof Mob) {
      if (fresh && !p.inv.lefty && this.pet(this.mob)) return true;
      const what = this.gift(this.mob), feeds = FEEDS.has(what) && (what !== 'feed' || fresh || this.fed === 'feed');
      if ((fresh || feeds) && g.offer(this.mob, held)) { if (feeds) { this.fed = what; this.again = 8; } this.wave(); return true; }
    }
    if (this.mob instanceof Mob && fresh && held?.key === `egg_${this.mob.kind}`) { const m = this.mob.body; if (g.hatch(held.key, [m.x, m.y, m.z], this.mob.coat + 1, true)) { if (!p.creative) p.inv.spend(); this.wave(); } return true; }
    // these mean the thing itself, whatever else it can do
    if (h && fresh && held?.key === 'paintbrush' && this.house.paint(h)) { this.wave(); return true; }
    if (h && fresh && def?.tool?.kind === 'shears' && this.house.strip(h)) { this.wave(); this.wear(1); return true; }
    // whoever sneaks up to a waystone wants to give it another name, unless they build against it
    if (h && (!(p.sneaking && (p.inv.main || p.inv.off)) || ((h.v & 255) === B.WAYSTONE && def?.voxel === undefined && def?.cover === undefined)) && this.operate(h, fresh)) { this.wave(); return true; }
    if (!held || !def) return false;
    if (held.key === 'bucket' && this.scoop()) { this.wave(); return true; }
    if (held.key === 'vial' && this.dip()) { this.wave(); return true; }
    if (held.key === 'rocket') { if (p.gliding ? fresh || !p.boosts.length : fresh && h) { this.light(held, h); this.wave(); return true; } return false; }
    if (held.key === 'ender_eye' && h && (h.v & 255) === B.END_FRAME) { if (fresh && !((h.v >> 8) & 4)) this.stare(h); return true; }
    if (lobbed(held.key)) { this.hurls ||= fresh; if (this.hurls && (fresh || !LOBS[held.key]?.keep)) this.lob(held); return true; }
    if (hatches(held.key)) { if (fresh && ((h && this.cage(h, held)) || this.release(held))) this.wave(); return true; }
    if (held.key === 'goat_horn') { if (fresh) this.toot(); return true; }
    if (held.key === 'rod') { if (fresh) { const l = this.line, caught = this.cast.pull(l, l.d); this.wave(); if (caught) this.wear(caught); } return true; }
    if (held.key === 'shield') { this.guarding = 1; return true; }
    if (held.key in WARPS) { if (!fresh) return true; if (g.sim.stones.of(p).length) this.calling = 1; else g.ui.say('You do not remember any waystone yet. Use one first'); return true; }
    if (isRide(held.key) && this.launch(held.key)) { this.wave(); return true; }
    if (h && this.apply(h, held, def, fresh)) { this.wave(); return true; }
    if (!fresh && !def.food && !def.tool) return false;
    if (def.food && this.fed) return false;
    if (def.food && (def.always || p.food < 20 || p.creative)) { this.eating = 1; return false; }
    if (held.key === 'bow') { if (p.creative || this.quiver()) this.drawing = 1; else if (fresh) g.ui.say('You need arrows'); return true; }
    if (def.armor && fresh) { const at = def.armor.slot, worn = p.inv.armor[at] ?? null; p.inv.armor[at] = held; p.inv.held = worn; g.audio.play('equip', p.body.x, p.eyeY, p.body.z, 0.7); this.wave(); if (held.key === WINGS) g.ui.say(`Jump, and press ${this.names.jump} once more in the air to fly`); return true; }
    return false;
  }
  /** Lights a rocket: somebody on wings is pulled along by it, and on the ground it goes up from the block it stands on. */
  private light(s: Stack, h: Hit | null) {
    const g = this.game, p = g.player, fire = packed(rocketOf(s));
    if (p.gliding) p.ignite(fire); else if (h) { const f = FACES[h.face]!; g.things.loft(h.x + h.fx + f[0] * 0.15, h.y + h.fy + f[1] * 0.15, h.z + h.fz + f[2] * 0.15, fire, p); }
    if (!p.creative) p.inv.spend();
  }

  /** Blocks that do something when touched. */
  private operate(h: Hit, fresh: boolean): boolean {
    const g = this.game, id = h.v & 255, s = h.v >> 8, { x, y, z } = h;
    if (PIECE[id]) return this.house.touch(h, fresh);
    const chosen = Circuits.flip(h.v);
    if (B.FENCES.has(id)) { const post = new Post(x, y, z); return fresh ? g.hitch(post) : g.player.holding === 'rope' || g.tethers.of(post) !== null; }
    const modernTouch = (id === B.MODERN && (s >> 2) >= 10 && (s >> 2) <= 19) || (id === B.MODERN_TALL && ((s >> 4) === 0 || (s >> 4) >= 6));
    if (!fresh) return chosen !== null || TOUCHY.has(id) || modernTouch;
    if (chosen !== null) {
      if (chosen !== h.v) g.swing(x, y, z, chosen);
      return true;
    }
    if (B.LOCKED.has(id)) return false;
    if (B.hinged(id)) {
      // a gate swings away from whoever opens it
      const look = g.player.look(), to = heading(look[0], look[2]), f = B.GATES.has(id) && !(s & 4) && ((to - s) & 3) === 2 ? s ^ 2 : s;
      g.swing(x, y, z, B.voxel(id, f ^ 4));
      return true;
    }
    switch (id) {
      case B.WORKBENCH: {
        const station = B.keyOf(h.v);
        if (station === 'lodestone') { g.player.markStone(x, y, z); return true; }
        if (station === 'ender_chest') {
          if (B.OPAQUE[g.get(x, y + 1, z) & 255]) { g.ui.say('Something blocks the lid'); return true; }
          if (g.ui.open('ender', [x, y, z])) {
            g.audio.play('crateOpen', x + 0.5, y + 0.5, z + 0.5, 0.7);
            if (g.link) g.link.send(['ender', x, y, z]); else g.guard(x, y, z, g.player);
          }
          return true;
        }
        if (station === 'bell') { this.wave(); g.sim.posts.ring(x, y, z); g.link?.send(['bell', x, y, z]); return true; }
        if (station !== 'workbench' && station !== 'smithing_table') return false; // only of use to those who know how
        g.ui.open(station === 'smithing_table' ? 'smith' : 'bench', [x, y, z]); return true;
      }
      case B.KILN: g.openBox('kiln', [x, y, z]); return true;
      case B.FORGE: g.openBox('forge', [x, y, z]); return true;
      case B.SMOKER: g.openBox('smoker', [x, y, z]); return true;
      case B.STILL: g.openBox('still', [x, y, z]); return true;
      case B.RUNE_TABLE: g.ui.open('runes', [x, y, z]); return true;
      case B.ANVIL: g.ui.open('anvil', [x, y, z]); return true;
      case B.WHETSTONE: g.ui.open('whetstone', [x, y, z]); return true;
      case B.MIRROR: g.fit([x, y, z]); return true;
      case B.BARREL: g.audio.play('crateOpen', x + 0.5, y + 0.5, z + 0.5, 0.7); g.openBox('barrel', [x, y, z]); return true;
      case B.COMPOSTER: { const p = g.player, q = p.inv.held; if (s === 8) return g.sim.reap(x, y, z); if (!q || !rots(q.key)) return false; if (g.sim.compost(x, y, z, q.key) && !p.creative) p.inv.spend(); return true; }
      case B.POT: {
        const p = g.player, q = p.inv.held, was = B.POTTED[s], now = q ? (B.POTTED as readonly string[]).indexOf(q.key) : -1;
        if (!was && now < 1) return false;
        g.world.set(x, y, z, B.voxel(id, was ? 0 : now));
        g.audio.dig('grass', x + 0.5, y + 0.5, z + 0.5);
        if (!was) { if (!p.creative) p.inv.spend(); } else if (!p.creative || !p.inv.slots.some((r) => r?.key === was)) { if (p.inv.add({ key: was, n: 1 })) g.toss({ key: was, n: 1 }); }
        return true;
      }
      case B.CAKE: {
        const p = g.player;
        if (p.food >= 20 && !p.creative) return false;
        p.eat(2, 0.4);
        g.world.set(x, y, z, s >= 6 ? B.AIR : B.voxel(id, s + 1));
        g.audio.play('eat', x + 0.5, y + 0.4, z + 0.5, 0.6);
        g.fx.crumbs(x + 0.5, y + 0.4, z + 0.5, 'cake');
        return true;
      }
      case B.CRATE: if (B.OPAQUE[g.get(x, y + 1, z) & 255]) { g.ui.say('Something blocks the lid'); return true; } g.audio.play('crateOpen', x + 0.5, y + 0.5, z + 0.5, 0.7); g.openBox('crate', [x, y, z]); return true;
      case B.MODERN: {
        const kind = s >> 2;
        if (kind < 10 || kind > 19) return false;
        if (!fresh) return true;
        if (kind === 10) {
          const onBench = g.player.seat && g.player.seat.cell[0] === x && g.player.seat.cell[1] === y && g.player.seat.cell[2] === z;
          if (!onBench) g.player.sit([x, y, z]);
          this.liftWeight(x, y, z, 'Bench Press', '225 lb bar');
        } else if (kind === 11) this.liftWeight(x, y, z, 'Dumbbell Curls', '50 lb bells');
        else if (kind === 12) this.liftWeight(x, y, z, 'Heavy Deadlift', '315 lb bar');
        else if (kind === 13) this.liftWeight(x, y, z, 'Kettlebell Swings', '32 kg bell');
        else this.playToy(x, y, z, kind);
        return true;
      }
      case B.MODERN_TALL: {
        const kind = s >> 4;
        if (kind === 0) { g.audio.play('cupboard', x + 0.5, y + 0.5, z + 0.5, 0.7); g.openBox('fridge', [x, s & 8 ? y - 1 : y, z]); return true; }
        if (kind === 6) { if (fresh) this.liftWeight(x, s & 8 ? y - 1 : y, z, 'Power Squat', '405 lb rack'); return true; }
        if (kind === 7 || kind === 8) { if (fresh) this.playToy(x, s & 8 ? y - 1 : y, z, kind === 7 ? 20 : 21); return true; }
        return false;
      }
      case B.DISPENSER: g.openBox('dispenser', [x, y, z]); return true;
      case B.DROPPER: g.openBox('dropper', [x, y, z]); return true;
      case B.HOPPER: g.openBox('hopper', [x, y, z]); return true;
      case B.CHIME: { const n = ((s & 31) + 1) % 25; g.world.set(x, y, z, B.voxel(id, (s & 32) | n)); g.sim.machines.ring(x, y, z, n); return true; }
      case B.DUST: { // only a heap on its own can be made to point nowhere
        const lone = B.dustArms(s | 16, (dx, dy, dz) => g.get(x + dx, y + dy, z + dz)).every((a) => !a);
        if (!lone) return false;
        g.world.set(x, y, z, B.voxel(id, s ^ 16));
        return true;
      }
      case B.SIGN: g.ui.write([x, y, z]); return true;
      case B.WAYSTONE: g.touchStone(x, s & 8 ? y - 1 : y, z); return true;
      case B.CAMPFIRE: { const q = g.player.inv.held; if (!q || !hangs(q.key)) return false; if (q.key === SKULL && (g.link?.welcome.peaceful ?? g.peaceful)) { g.ui.say('It is far too peaceful here for that'); return true; } if (!g.hang(x, y, z, q.key)) return false; if (!g.player.creative) g.player.inv.spend(); g.audio.play('hiss', x + 0.5, y + 0.5, z + 0.5, 0.3); return true; }
      case B.BED: g.lieDown(x, y, z, s); return true;
      case B.DRAGON_EGG: return fresh && g.spark(x, y, z);
      case B.BEE_NEST: case B.HIVE: { // honeycomb with shears, honey with a vial
        const q = g.player.inv.held?.key;
        if (B.honeyIn(h.v) < B.BRIM || (q !== 'shears' && q !== 'vial')) return false;
        if (q === 'shears') { g.sim.hives.comb(x, y, z, h.v); this.wear(1); } else { this.exchange('honey'); g.audio.play('scoop', x + 0.5, y + 0.5, z + 0.5, 0.5); }
        g.world.set(x, y, z, B.withHoney(h.v, 0));
        return true;
      }
      case B.GOURD: { // shears cut a face into a pumpkin, on the side they were put to
        if (s || g.player.holding !== 'shears') return false;
        const f = FACES[h.face]!, look = g.player.look(), to = h.face === 2 || h.face === 3 ? (heading(look[0], look[2]) + 2) & 3 : heading(f[0], f[2]);
        g.world.set(x, y, z, B.headed(to));
        g.things.drop(x + 0.5 + f[0] * 0.6, y + 0.5 + f[1] * 0.6, z + 0.5 + f[2] * 0.6, { key: 'pumpkin_seeds', n: 4 });
        g.audio.play('shear', x + 0.5, y + 0.5, z + 0.5, 0.7); g.fx.dust(x + 0.5 + f[0] * 0.5, y + 0.5, z + 0.5 + f[2] * 0.5, h.v, 10); this.wear(1);
        g.mobs.crown(x, y, z); // it may be the head of something already
        return true;
      }
      case B.BERRYBUSH: if (s < 3) return false; g.world.set(x, y, z, B.voxel(id, 1)); g.things.drop(x + 0.5, y + 0.5, z + 0.5, { key: 'berries', n: g.rng.int(2, 3) }); g.audio.dig('leaf', x + 0.5, y + 0.5, z + 0.5); return true;
    }
    return false;
  }

  /** Pumps a heavy gym rep on a bench press, barbell, dumbbell rack, kettlebell set, or squat rack. */
  private gymReps = 0;
  private gymAt = '';
  private liftWeight(x: number, y: number, z: number, exercise: string, load: string) {
    const g = this.game, p = g.player, spot = `${x},${y},${z}`;
    this.gymReps = this.gymAt === spot ? this.gymReps + 1 : 1;
    this.gymAt = spot;
    this.wave();
    p.tire(0.25);
    g.audio.dig('metal', x + 0.5, y + 0.8, z + 0.5);
    g.fx.sparkle(x + 0.5, y + 1.0, z + 0.5, 8, [0.4, 1.3, 1.5]);
    if (this.gymReps % 5 === 0) {
      g.audio.play('anvil', x + 0.5, y + 0.9, z + 0.5, 0.35);
      p.effects.set('might', { level: 1, left: 900 });
      g.ui.say(`${exercise} (${load}) — Rep ${this.gymReps}! Feeling pumped (+Strength!)`);
    } else {
      g.ui.say(`${exercise} (${load}) — Rep ${this.gymReps}!`);
    }
  }

  /** Plays with a toy block or arcade claw machine with cheerful sounds, sparkles & fun feedback. */
  private playToy(x: number, y: number, z: number, kind: number) {
    const g = this.game;
    this.wave();
    const notes: Record<number, readonly [string, [number, number, number]]> = {
      14: ['Squeak! Soft plush teddy bear hug!', [1.5, 0.7, 0.9]],
      15: ['Beep-boop! Retro toy robot activated!', [0.3, 1.4, 1.6]],
      16: ['Vroom-vroom! RC Turbo Race Car zooms off!', [1.6, 0.4, 0.3]],
      17: ['Choo-choo! All aboard the wooden toy train!', [1.5, 1.3, 0.4]],
      18: ['Click-clack! Stacked another colorful toy brick!', [0.5, 1.5, 0.6]],
      19: ['3... 2... 1... Space toy rocket blast-off!', [1.6, 1.1, 0.3]],
      21: ['So many toys on these shelves — teddy bears, robots, cars & games!', [1.4, 0.9, 1.5]],
    };
    if (kind === 20) {
      const prizes = [
        'Claw Machine: JACKPOT! You grabbed a Golden Teddy Bear!',
        'Claw Machine: Awesome! You won a Mini Retro Robot!',
        'Claw Machine: Sweet! You caught a Space Rocket plush!',
        'Claw Machine: So close! The plushie slipped right at the chute — try again!',
      ];
      const pick = prizes[g.rng.int(0, prizes.length - 1)]!;
      g.audio.play('xp', x + 0.5, y + 1.2, z + 0.5, 0.65);
      g.fx.sparkle(x + 0.5, y + 1.3, z + 0.5, 12, [1.6, 0.5, 1.4]);
      g.ui.say(pick);
      return;
    }
    const [msg, tint] = notes[kind] ?? ['Playtime!', [1.4, 1.2, 0.6]];
    g.audio.play(kind === 19 ? 'hiss' : 'xp', x + 0.5, y + 0.8, z + 0.5, 0.55);
    g.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 8, tint);
    g.ui.say(msg);
  }

  /** Puts an eye of ender into the frame of an end portal. Nobody gets it out again. */
  private stare(h: Hit) {
    const g = this.game, p = g.player;
    g.world.set(h.x, h.y, h.z, h.v | (4 << 8));
    g.audio.play('eyeSet', h.x + 0.5, h.y + 0.9, h.z + 0.5, 0.8);
    g.fx.sparkle(h.x + 0.5, h.y + 1, h.z + 0.5, 12, [0.4, 1.5, 0.9]);
    if (!p.creative) p.inv.spend();
    this.wave();
  }
  /** Tools and materials used on a block, then plain building. */
  private apply(h: Hit, held: Stack, def: ItemDef, fresh: boolean): boolean {
    const g = this.game, p = g.player, id = h.v & 255, { x, y, z } = h, above = g.get(x, y + 1, z);
    if (def.tool?.kind === 'steel') { if (!g.spark(x, y, z)) return false; g.audio.play('strikeSteel', x + 0.5, y + 0.5, z + 0.5, 0.7); g.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 8, [1.8, 1.0, 0.3]); this.wear(1); return true; }
    if (held.key === 'fire_charge') { if (!g.spark(x, y, z)) return false; g.audio.play('ember', x + 0.5, y + 0.5, z + 0.5, 0.9); g.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 12, [1.8, 0.8, 0.2]); if (!p.creative) p.inv.spend(); return true; }
    if (def.tool?.kind === 'shovel' && id === B.CAMPFIRE && !((h.v >> 8) & 4)) { g.world.set(x, y, z, h.v | (4 << 8)); g.audio.play('hiss', x + 0.5, y + 0.5, z + 0.5, 0.6); g.fx.smoke(x + 0.5, y + 0.6, z + 0.5, 8); this.wear(1); return true; }
    if (def.tool?.kind === 'hoe' && h.face !== 3 && TILLABLE.has(id) && !B.SOLID[above & 255]) {
      if (above) g.breakBlock(x, y + 1, z, { drops: true, quiet: true });
      g.world.set(x, y, z, B.TILLED); g.audio.dig('dirt', x + 0.5, y + 1, z + 0.5); g.fx.dust(x + 0.5, y + 1, z + 0.5, B.DIRT, 10); this.wear(1);
      return true;
    }
    if (def.tool?.kind === 'shovel' && h.face !== 3 && TRODDEN.has(id) && !above) { g.world.set(x, y, z, B.PATH); g.audio.dig('dirt', x + 0.5, y + 1, z + 0.5); g.fx.dust(x + 0.5, y + 1, z + 0.5, B.DIRT, 6); this.wear(1); return true; }
    if (held.key === 'bone_meal') { if (!g.nourish(x, y, z)) return false; if (!p.creative) p.inv.spend(); return true; }
    if (held.key === 'water_bucket' || held.key === 'magma_bucket') return this.empty(h, held.key === 'water_bucket' ? B.WATER : B.MAGMA);
    if (def.cover) return this.house.cover(h, def.cover, fresh);
    if (def.voxel === undefined) return false;
    return this.place(h, def.voxel);
  }

  /** Gets on, looks into, or stokes what is under the crosshair. */
  private board(r: Ride, held: Stack | null): boolean {
    const g = this.game, p = g.player;
    if (r.boat && r.slots && p.sneaking) { g.openBox('crate_boat', [r.id, -1, 0]); return true; }
    if (p.sneaking) return false;
    if (r.slots && !r.boat) { g.openBox(hold(r.kind), [r.id, -1, 0]); return true; }
    if (r.kind === 'keg_cart') { if (held?.key !== 'firesteel') return false; g.rides.stoke(r, p.body); g.audio.play('strikeSteel', r.m.x, r.m.y + 0.5, r.m.z, 0.7); this.wear(1); return true; }
    if (r.kind === 'kiln_cart') { if (!held || (held.key !== 'coal' && held.key !== 'charcoal')) return false; g.rides.stoke(r, p.body); if (!p.creative) p.inv.spend(); g.audio.play('fuse', r.m.x, r.m.y + 0.5, r.m.z, 0.4); return true; }
    return !p.ride && g.rides.mount(r, p);
  }
  /** Puts a boat on the water or a cart on a rail. */
  private launch(key: string): boolean {
    const g = this.game, p = g.player, l = this.line, { d } = l, boat = key.endsWith('_boat'), h = raycast(g.get, l.x, l.y, l.z, d[0], d[1], d[2], p.creative ? 5 : 4.5, boat);
    if (!h) return false;
    const x = h.x + h.fx, y = h.y + h.fy, z = h.z + h.fz;
    if (!boat) { if (!isRail(h.v)) return false; g.rides.launch(key, h.x + 0.5, h.y + 0.2, h.z + 0.5, p.yaw); g.audio.place('metal', h.x + 0.5, h.y + 0.5, h.z + 0.5); }
    else {
      const wet = B.WET[h.v & 255] === 1, at = wet ? h.y + 0.75 : y + 0.02;
      if (!wet && h.face !== 2) return false;
      if (!free(g.get, x, at + 0.05, z, 1.2, 0.5)) { g.ui.say('There is not enough room for a boat'); return true; }
      g.rides.launch(key, x, at, z, p.yaw);
      g.audio.place('wood', x, y, z);
      if (wet) g.fx.splash(x, h.y + 0.9, z, 0.6);
    }
    if (!p.creative) p.inv.spend();
    return true;
  }

  private scoop(): boolean {
    const g = this.game, { x, y, z, d } = this.line, h = raycast(g.get, x, y, z, d[0], d[1], d[2], 4.5, true);
    if (!h || B.KIND[h.v & 255] !== 4 || h.v >> 8 !== 0) return false;
    const key = (h.v & 255) === B.WATER ? 'water_bucket' : 'magma_bucket';
    g.world.set(h.x, h.y, h.z, B.AIR);
    g.audio.play('scoop', h.x + 0.5, h.y + 1, h.z + 0.5, 0.8);
    g.fx.splash(h.x + 0.5, h.y + 0.9, h.z + 0.5, 0.4);
    this.exchange(key);
    return true;
  }
  /** Fills a vial where there is water. */
  private dip(): boolean {
    const g = this.game, { x, y, z, d } = this.line, h = raycast(g.get, x, y, z, d[0], d[1], d[2], 4.5, true);
    if (!h || !B.WET[h.v & 255]) return false;
    g.audio.play('scoop', h.x + 0.5, h.y + 1, h.z + 0.5, 0.45);
    g.fx.splash(h.x + h.fx, h.y + 0.9, h.z + h.fz, 0.2);
    this.exchange('water_vial');
    return true;
  }
  /** How far the player has just moved, or whatever carries them: what they throw or shoot has that speed as well, exactly as in the original, and whoever falls does not overtake it. */
  private get motion(): [number, number, number] { const p = this.game.player, m = this.game.rides.of(p)?.m ?? p.body; return [m.x - m.px, m.onGround ? 0 : m.y - m.py, m.z - m.pz]; }
  /** Throws a flask, a pearl or whatever else is made for it. */
  private lob(s: Stack) {
    if (this.heave) return;
    const g = this.game, p = g.player, from = this.line, { d } = from, r = g.rng, [v, wait] = THROWS[s.key] ?? [0.78, 4], up = v < 1 ? 0.2 : 0, j = 0.008, { uses } = item(s.key).tool ?? {}, worn = (s.wear ?? 0) + (r.next() * (rune(s, 'last') + 1) < 1 ? 1 : 0), surge = rune(s, 'surge'), [ox, oy, oz] = this.motion;
    this.heave = wait;
    if (s.key === 'ender_eye' && realmOf(p.body.x)) { g.ui.say('It lies in your hand and does not stir. Only in the Overworld does it know where to go'); return; }
    if (uses && !p.creative && (s.wear ?? 0) + 1 >= uses) { g.ui.say(`Your ${item(s.key).name.toLowerCase()} is too worn to be thrown`); return; }
    if (surge) { this.surge(surge, d); return; }
    this.wave();
    g.things.shoot({ ...thrown(uses ? { ...s, wear: worn } : s, !p.creative), x: from.x + d[0] * 0.3, y: from.y - (g.wearer ? 0 : 0.1), z: from.z + d[2] * 0.3, vx: d[0] * v + ox + r.range(-j, j), vy: d[1] * v + up + oy + r.range(-j, j), vz: d[2] * v + oz + r.range(-j, j), by: p });
    g.audio.play('throw', p.body.x, p.eyeY, p.body.z, LOBS[s.key]?.keep ? 0.9 : 0.6);
    if (!p.creative) p.inv.spend();
  }
  /** Riptide: the harpoon stays in the hand, and takes whoever holds it along. */
  private surge(level: number, d: Line['d']) {
    const g = this.game, p = g.player, b = p.body;
    if (p.ride || (b.wet <= 0 && !g.skies.soaks(b))) { g.ui.say('With Riptide on it, it pulls you along, but only while you are in water or out in the rain'); return; }
    this.wave();
    p.surge(level, d);
    g.audio.play('surge', b.x, b.y + 0.5, b.z, 1);
    g.fx.splash(b.x, b.y + Math.min(1.2, b.wet), b.z, 1);
    this.wear(1);
  }
  /** An egg used on a spawner: from now on such creatures come out of it. */
  private cage(h: Hit, s: Stack): boolean {
    const g = this.game, who = s.key.startsWith('egg_') && B.caged(h.v) >= 0 ? (CAGED as readonly string[]).indexOf(s.key.slice(4)) : -1;
    if (who < 1) return false;
    g.world.set(h.x, h.y, h.z, B.spawner(who));
    g.audio.play('ember', h.x + 0.5, h.y + 0.5, h.z + 0.5, 0.6);
    if (!g.player.creative) g.player.inv.spend();
    return true;
  }
  /** Lets whoever is in an egg or a bucket out, on the ground or into the water. */
  private release(s: Stack): boolean {
    const g = this.game, p = g.player, l = this.line, { d } = l, h = raycast(g.get, l.x, l.y, l.z, d[0], d[1], d[2], p.creative ? 5 : 4.5, true), egg = s.key.startsWith('egg_'), dry = s.key === 'dry_lilt';
    if (!h) return false;
    const f = FACES[h.face]!, into = !B.SOLID[h.v & 255], x = into ? h.x : h.x + f[0], y = into ? h.y : h.y + f[1], z = into ? h.z : h.z + f[2], wear = s.wear ?? 0;
    if (!egg && !B.WET[h.v & 255] && (dry || !this.empty(h, B.WATER))) return false;
    if (!g.hatch(s.key, [x + 0.5, y + 0.02, z + 0.5], egg ? 0 : wear)) { g.ui.say('It is far too peaceful here for that one'); return true; }
    if (!p.creative) { if (egg || dry) p.inv.spend(); else p.inv.held = { key: 'bucket', n: 1 }; }
    if (!egg) g.audio.play('pour', x + 0.5, y + 0.5, z + 0.5, 0.8);
    return true;
  }
  /** Blows the horn. Whoever looks up blows higher. */
  private toot() {
    const g = this.game, p = g.player, b = p.body;
    if (this.blown) return;
    this.blown = BREATH;
    g.audio.play(p.pitch > 0.5 ? 'hornHigh' : p.pitch < -0.5 ? 'hornLow' : 'horn', b.x, p.eyeY, b.z, 1);
    g.hark(b.x, p.eyeY, b.z);
  }
  /** Turns one of the held things into another. */
  exchange(to: string | Stack) {
    const g = this.game, p = g.player, s = typeof to === 'string' ? { key: to, n: 1 } : to;
    if (p.creative) { if (typeof to !== 'string' && !p.inv.slots.some((q) => q?.key === s.key)) p.inv.add(s); return; }
    p.inv.spend();
    if (!p.inv.held) p.inv.held = s; else if (p.inv.add(s)) g.toss(s);
  }
  private empty(h: Hit, fluid: number): boolean {
    const g = this.game, p = g.player, f = FACES[h.face]!, into = B.BLOCKS[h.v & 255]!.replaceable, x = into ? h.x : h.x + f[0], y = into ? h.y : h.y + f[1], z = into ? h.z : h.z + f[2], at = g.get(x, y, z);
    if (B.SOLID[at & 255] || y >= WORLD_H) return false;
    if (at && B.KIND[at & 255] !== 4) g.breakBlock(x, y, z, { drops: true, quiet: true });
    g.world.set(x, y, z, fluid);
    g.audio.play('pour', x + 0.5, y + 0.5, z + 0.5, 0.8);
    if (!p.creative) p.inv.held = { key: 'bucket', n: 1 };
    return true;
  }

  // ------------------------------------------------------------ building

  private place(h: Hit, voxel: number): boolean {
    const g = this.game, p = g.player, id = voxel & 255, b = B.BLOCKS[id]!, look = g.wearer?.way ?? p.look(), away = heading(look[0], look[2]), toward = (away + 2) & 3;
    if (PIECE[id]) return this.house.place(h, voxel);
    if (id === B.CARPET && this.house.spread(h, voxel)) return true;
    let { x, y, z, face } = h;
    const whole = WHOLE.get(id), half = h.v >> 8;
    // two halves of the same make a whole; what they are made of is in the other bits
    const same = (v: number) => (v & 255) === id && v >> 9 === voxel >> 9, all = whole === undefined ? 0 : whole === B.BRICK ? B.uncut(voxel) : whole;
    if (whole !== undefined && same(h.v) && (((half & 1) === 0 && face === 2) || ((half & 1) === 1 && face === 3))) return this.commit(x, y, z, all, id);
    if (B.BLOCKS[h.v & 255]!.replaceable && (h.v & 255) !== id) face = 2; else { const f = FACES[face]!; x += f[0]; y += f[1]; z += f[2]; }
    if (y < 1 || y >= WORLD_H) { if (y >= WORLD_H) g.ui.say('The sky is the limit here'); return false; }
    const there = g.get(x, y, z);
    if (whole !== undefined && same(there)) return this.commit(x, y, z, all, id);
    if (!g.sim.passable(there) || !g.world.loaded(x, z)) return false;
    if (B.UNDERWATER[id] && !B.WET[there & 255]) return false;
    const upper = face === 3 || (face !== 2 && h.fy > 0.5);
    let v = voxel;
    if (B.TREE_TRUNKS.has(id)) v = B.voxel(id, face < 2 ? 1 : face > 3 ? 2 : 0);
    else if (whole !== undefined) v = B.voxel(id, (upper ? 1 : 0) | (voxel >> 8));
    else if (B.STAIRS.includes(id)) v = B.voxel(id, toward | (upper ? 4 : 0) | (voxel >> 8));
    else if (id === B.CRATE || id === B.WORKBENCH) v = B.voxel(id, toward | (voxel >> 8));
    else if (id === B.BARS && voxel >> 8 && B.caged(voxel) < 0) v = B.voxel(id, face < 2 ? 2 : face > 3 ? 3 : 1);
    else if (B.KILNS.has(id) || id === B.WHETSTONE || B.HOMES.has(id)) v = B.voxel(id, toward);
    else if (id === B.ANVIL) v = B.voxel(id, ((away + 1) & 3) | (voxel >> 8));
    else if (id === B.BARREL) v = B.voxel(id, side(look) ^ 1);
    else if (id === B.TORCH) { const f = FACES[face]!, side = B.voxel(id, 1 + heading(f[0], f[2])); v = face < 2 || face > 3 ? (g.sim.supported(x, y, z, side) ? side : id) : face === 2 ? id : -1; }
    else if (id === B.GLOWCRYSTAL && voxel >> 8) { const f = FACES[face]!; v = B.voxel(id, voxel >> 8 < 8 ? 1 + face : face === 2 ? 8 | toward : face === 3 ? -1 : 12 | heading(f[0], f[2])); }
    else if (voxel === PILLAR) v = B.voxel(id, face < 2 ? 4 : face > 3 ? 5 : 3);
    else if (id === B.THRUM_TORCH) { const f = FACES[face]!, side = B.voxel(id, 1 + heading(f[0], f[2])); v = face < 2 || face > 3 ? (g.sim.supported(x, y, z, side) ? side : id) : face === 2 ? id : -1; }
    else if (id === B.LEVER || id === B.STONE_BUTTON || id === B.WOOD_BUTTON) v = B.voxel(id, face | ((face === 2 || face === 3) && (away & 1) ? 16 : 0));
    else if (id === B.REPEATER || id === B.COMPARATOR) v = B.voxel(id, away);
    else if (id === B.PISTON || id === B.STICKY_PISTON || id === B.DISPENSER || id === B.DROPPER) v = B.voxel(id, side(look) ^ 1);
    else if (id === B.WATCHER) v = B.voxel(id, side(look));
    else if (id === B.HOPPER) v = B.voxel(id, face === 3 ? 3 : face ^ 1);
    else if (B.HATCHES.has(id)) { const f = FACES[face]!; v = B.voxel(id, (face === 2 || face === 3 ? toward : heading(f[0], f[2])) | (upper ? 8 : 0)); }
    else if (B.GATES.has(id)) v = B.voxel(id, away);
    else if (id === B.CAMPFIRE) v = B.voxel(id, toward);
    else if (id === B.SIGN) { if (face === 3) return false; const f = FACES[face]!; v = B.voxel(id, face === 2 ? Math.round((Math.atan2(-look[0], -look[2]) / (Math.PI * 2)) * 16) & 15 : 16 | heading(f[0], f[2])); }
    else if (B.RAIL_KINDS.has(id)) {
      if (isRail(there)) return false;
      v = B.voxel(id, away & 1);
      if (!g.sim.supported(x, y, z, v) || !this.commit(x, y, z, v, id)) return false;
      layRail(g.get, (a, b, c, w) => g.world.set(a, b, c, w), x, y, z, false);
      return true;
    }
    else if (id === B.LADDER) { if (face === 2 || face === 3) return false; const f = FACES[face]!; v = B.voxel(id, heading(f[0], f[2])); }
    else if (id === B.LANTERN) v = B.voxel(id, (face === 3 ? 1 : 0) | (voxel >> 8));
    else if (id === B.END_FRAME) v = B.voxel(id, toward);
    else if (id === B.REED) { const low = (g.get(x, y - 1, z) & 255) === B.REED; if (!low && !this.bank(x, y - 1, z)) return false; v = B.voxel(id, low ? 1 : 3); }
    else if (id === B.KELP) { const low = (g.get(x, y - 1, z) & 255) === B.KELP; v = B.voxel(id, low ? 1 : 3); }
    else if (voxel === B.crop('cocoa')) { if (face === 2 || face === 3) return false; const f = FACES[face]!; v = B.crop('cocoa', 0, heading(f[0], f[2])); }
    else if (id === B.WHEAT && face !== 2) return false;
    else if (B.faced(voxel)) v = B.voxel(id, ((voxel >> 8) & ~3) | toward);
    else if (B.DOORS.has(id)) return this.placeTall(x, y, z, away, id);
    else if (id === B.MIRROR) return this.placeTall(x, y, z, toward, id);
    else if (id === B.WAYSTONE) { if (!this.placeTall(x, y, z, toward, id)) return false; g.ui.christen(pos(x, y, z)); return true; }
    else if (id === B.MODERN) { const kind = (voxel >> 8) & ~3, f = FACES[face]!; v = B.voxel(id, kind | (kind === 4 && (face < 2 || face > 3) ? heading(f[0], f[2]) : toward)); }
    else if (id === B.MODERN_TALL) return this.placeTall(x, y, z, ((voxel >> 8) & ~11) | toward, id);
    else if (id === B.BED) return this.placeBed(x, y, z, away);
    if (v < 0) return false;
    if ((b.kind === 'plant' || b.kind === 'model') && !g.sim.supported(x, y, z, v)) return false;
    if (!this.commit(x, y, z, v, id)) return false;
    if (id === B.SIGN) g.ui.write([x, y, z]);
    return true;
  }
  /** Reeds want their feet beside water. */
  private bank(x: number, y: number, z: number): boolean {
    const g = this.game, id = g.get(x, y, z) & 255;
    return (id === B.TURF || id === B.DIRT || id === B.SAND || id === B.CLAY || id === B.GRAVEL || id === B.LITTER) && FACING.some(([dx, dz]) => B.WET[g.get(x + dx, y, z + dz) & 255] === 1);
  }
  /** Does somebody stand where this would come to be? */
  blocked(x: number, y: number, z: number, v: number): boolean {
    const g = this.game;
    if (!B.SOLID[v & 255]) return false;
    const boxes = solidBoxes(g.get, x, y, z, v), hits = (m: { x: number; y: number; z: number; w: number; h: number }) => { const r = m.w / 2 - 0.001; return boxes.some((b) => m.x + r > x + b[0] && m.x - r < x + b[3] && m.y + m.h > y + b[1] + 0.001 && m.y < y + b[4] - 0.001 && m.z + r > z + b[2] && m.z - r < z + b[5]); };
    return hits(g.player.body) || g.mobs.list.some((m) => !m.dead && hits(m.body)) || [...(g.link?.peers.all.values() ?? [])].some((p) => !p.dead && hits(p.body));
  }
  private commit(x: number, y: number, z: number, v: number, id: number): boolean {
    const g = this.game;
    if (this.blocked(x, y, z, v)) return false;
    g.world.set(x, y, z, v);
    if (id === B.REED && (g.get(x, y - 1, z) & 255) === B.REED) g.world.set(x, y - 1, z, B.voxel(B.REED, (g.get(x, y - 1, z) >> 8) & 2));
    if (id === B.KELP && (g.get(x, y - 1, z) & 255) === B.KELP) g.world.set(x, y - 1, z, B.voxel(B.KELP, (g.get(x, y - 1, z) >> 8) & 2));
    this.done(x, y, z, id);
    return true;
  }
  /** Something has been put down: that is heard and counted, and one less is left of it. */
  done(x: number, y: number, z: number, id: number) {
    const g = this.game, p = g.player;
    g.sim.placed(x, y, z, id, g.link ? undefined : p);
    const full = id === B.CRATE ? read(p.inv.held).pack : '';
    if (full) { if (g.link) g.link.send(['unpack', x, y, z, full]); else g.sim.unpack(x, y, z, full); }
    g.audio.place(B.BLOCKS[id]!.sound, x + 0.5, y + 0.5, z + 0.5);
    if (B.OPAQUE[id]) g.fx.dust(x + 0.5, y + 0.05, z + 0.5, B.voxel(id), 4);
    g.stats.placed++;
    if (!p.creative) p.inv.spend();
  }
  private placeTall(x: number, y: number, z: number, state: number, id: number): boolean {
    const g = this.game, lower = B.voxel(id, state), upper = B.voxel(id, state | 8);
    if (!B.SOLID[g.get(x, y - 1, z) & 255] || y + 1 >= WORLD_H || !g.sim.passable(g.get(x, y + 1, z)) || this.blocked(x, y, z, lower) || this.blocked(x, y + 1, z, upper)) return false;
    g.world.set(x, y, z, lower);
    g.world.set(x, y + 1, z, upper);
    this.done(x, y, z, id);
    return true;
  }
  private placeBed(x: number, y: number, z: number, facing: number): boolean {
    const g = this.game, [fx, fz] = FACING[facing]!, foot = B.voxel(B.BED, facing), head = B.voxel(B.BED, facing | 4), hx = x + fx, hz = z + fz;
    if (!B.SOLID[g.get(x, y - 1, z) & 255] || !B.SOLID[g.get(hx, y - 1, hz) & 255] || !g.sim.passable(g.get(hx, y, hz)) || this.blocked(x, y, z, foot) || this.blocked(hx, y, hz, head)) return false;
    g.world.set(x, y, z, foot);
    g.world.set(hx, y, hz, head);
    this.done(x, y, z, B.BED);
    return true;
  }

  // ------------------------------------------------------------ eating and shooting

  private chew() {
    const g = this.game, p = g.player, held = p.inv.held, def = held ? item(held.key) : undefined, food = def?.food;
    if (!held || !def || !food) { this.eating = 0; return; }
    if (this.eating++ % 5 === 3 && def.drink) { if (this.eating % 10 === 4) g.audio.play('drink', p.body.x, p.eyeY, p.body.z, 0.6); }
    else if (this.eating % 5 === 4) { const d = p.look(); g.audio.play('eat', p.body.x, p.eyeY, p.body.z, 0.6); g.fx.crumbs(p.body.x + d[0] * 0.5, p.eyeY - 0.18 + d[1] * 0.5, p.body.z + d[2] * 0.5, held.key); }
    if (this.eating < EAT) return;
    this.eating = 0;
    this.again = 8;
    p.eat(food.hunger, food.saturation);
    if (held.key !== 'poisonous_potato' || g.rng.chance(0.6)) for (const d of def.dose ?? []) p.dose(d);
    if (held.key === 'milk_bucket') p.cure();
    if (held.key === 'honey') p.effects.delete('venom');
    if (held.key === 'chorus_fruit') this.astray();
    if (!def.drink) g.audio.play('burp', p.body.x, p.eyeY, p.body.z, 0.4);
    if (p.creative) return;
    p.inv.spend();
    if (food.leaves) { const s = { key: food.leaves, n: 1 }; if (!p.inv.held) p.inv.held = s; else if (p.inv.add(s)) g.toss(s); }
  }

  /** Whoever eats chorus fruit is all at once somewhere else, up to eight blocks away. */
  private astray() {
    const g = this.game, b = g.player.body, r = g.rng, m = { x: b.x, y: b.y, z: b.z };
    for (let i = 0; i < 16; i++) {
      const x = Math.floor(b.x + r.range(-8, 8)) + 0.5, z = Math.floor(b.z + r.range(-8, 8)) + 0.5;
      let y = Math.floor(b.y) + r.int(-8, 8);
      if (!g.world.loaded(Math.floor(x), Math.floor(z))) continue;
      for (let k = 0; k < 16 && y > 1 && !B.SOLID[g.get(Math.floor(x), y - 1, Math.floor(z)) & 255]; k++) y--;
      const under = g.get(Math.floor(x), y - 1, Math.floor(z)) & 255, at = g.get(Math.floor(x), y, Math.floor(z)) & 255;
      if (!B.SOLID[under] || B.KIND[at] === 4 || !free(g.get, x, y, z, 0.6, 1.8)) continue;
      g.player.whisk(x, y, z);
      for (const q of [m, b]) { g.fx.sparkle(q.x, q.y + 0.9, q.z, 16, VIOLET); g.audio.play('vanish', q.x, q.y + 1, q.z, 0.5); }
      return;
    }
  }

  /** Warms up what carries the player to a waystone. Then they choose where to, or go to the closest one at once. */
  private call() {
    const g = this.game, p = g.player, b = p.body, key = p.inv.held?.key ?? '', way = WARPS[key], d = p.look();
    if (!way) { this.calling = 0; return; }
    if (this.calling % 8 === 1) g.audio.play('blink', b.x, p.eyeY, b.z, 0.12 + (0.2 * this.calling) / WARM);
    if (this.calling % 3 === 1) g.fx.sparkle(b.x + d[0] * 0.6, p.eyeY - 0.15 + d[1] * 0.6, b.z + d[2] * 0.6, 2, [0.35, 1.25, 1.45]);
    if (++this.calling <= WARM) return;
    this.calling = 0;
    if (!way.near) { g.ui.stones(null, key); return; }
    const near = g.sim.stones.nearest(p);
    if (near !== null) { if (away(b, near) > HERE) g.warp(near, key); else g.ui.say('You are at your closest waystone already'); }
  }

  /** Where the next arrow comes from: out of the hand that does not hold the bow, or the first ones in the satchel. */
  private quiver(lefty = this.game.player.inv.lefty): { list: Slot[]; i: number } | null {
    const { inv } = this.game.player, l = lefty ? inv.main : inv.off, i = inv.slots.findIndex(ammunition);
    return ammunition(l) ? (lefty ? { list: inv.slots, i: inv.selected } : { list: inv.left, i: 0 }) : i < 0 ? null : { list: inv.slots, i };
  }
  get spectral() {
    const from = this.quiver(this.left);
    return from?.list[from.i]?.key === 'spectral_arrow';
  }
  private loose() {
    const g = this.game, p = g.player, f = this.pull;
    if (this.drawing < 3 || f < 0.1) return;
    const bow = p.inv.held, force = rune(bow, 'force'), from = this.quiver(), s = from?.list[from.i];
    if (!p.creative && !s) return;
    const keep = !p.creative && (s?.key === 'spectral_arrow' || !rune(bow, 'endless'));
    if (keep && from && s && --s.n <= 0) from.list[from.i] = null;
    const w = g.wearer, d = w?.way ?? p.look(), at = w?.from ?? { x: p.body.x, y: p.eyeY - 0.1, z: p.body.z }, v = 3 * f, r = g.rng, j = 0.0075 * 1.5, [ox, oy, oz] = this.motion;
    g.things.shoot({ ...arrow(s?.key), x: at.x + d[0] * 0.2, y: at.y, z: at.z + d[2] * 0.2, vx: d[0] * v + r.range(-j, j) + ox, vy: d[1] * v + r.range(-j, j) + oy, vz: d[2] * v + r.range(-j, j) + oz, by: p, damage: (f >= 1 ? 2 + r.next() : 2) + (force ? 0.5 + 0.5 * force : 0), keep, push: 0.4 + 0.6 * rune(bow, 'buffet'), ...(rune(bow, 'flame') ? { fire: 100 } : {}) });
    g.audio.play('bow', p.body.x, p.eyeY, p.body.z, 0.4 + 0.6 * f);
    this.wear(1);
  }

  /** Middle button: take the block in view into the hand, or one that was in view a moment ago. */
  pick(h = this.hit) {
    const g = this.game, p = g.player;
    if (!h) return;
    const id = h.v & 255, s = h.v >> 8, named = B.BLOCKS[id]!.drops(s)[0]?.[0];
    const key = this.house.itemOf(h) ?? (id === B.WOOL ? `wool_${B.DYES[s & 7]![0]}` : id === B.FLOWER || id === B.SAPLING || id === B.CORAL ? named : id === B.WHEAT ? B.SOWN[B.cropOf(h.v)!] : id === B.BERRYBUSH ? 'berries' : id === B.TILLED ? 'dirt' : id === B.CARPET ? named : id === B.PISTON_HEAD ? (s & 8 ? 'sticky_piston' : 'piston') : B.guiseOf(h.v)?.key ?? (id === B.LANTERN && s & 2 ? 'soul_lantern' : id === B.CHORUS_PLANT && s & 1 ? 'chorus_flower' : B.PASSAGES.has(id) ? null : B.BLOCKS[id]!.key));
    if (!key) return;
    const inv = p.inv, at = inv.slots.findIndex((q) => q?.key === key);
    if (at >= 0 && at < 9) inv.selected = at;
    else if (at >= 0) { const t = inv.held; inv.held = inv.slots[at]!; inv.slots[at] = t; }
    else if (p.creative && g.known(key)) { const spare = inv.slots.slice(0, 9).findIndex((q) => !q); if (inv.held && spare >= 0) inv.selected = spare; inv.held = { key, n: 1 }; }
  }

  /** Outline and cracks follow the view every frame. */
  show() {
    const g = this.game, h = this.hit;
    if (!h || g.player.dead || g.ui.bare) { g.fx.select(null); return; }
    // both halves of a door or a mirror are one thing
    const tall = B.TALL.has(h.v & 255), y = tall && h.v >> 8 & 8 ? h.y - 1 : h.y, boxes = pickBoxes(g.get, h.x, y, h.z, tall ? g.get(h.x, y, h.z) : h.v);
    const twin = PIECE[h.v & 255] ? otherHalf(h.v) : null;
    if (twin) { // and so is all of a bed or a tub
      const [dx, dy, dz] = twin.at, o = g.get(h.x + dx, h.y + dy, h.z + dz), own = pickBoxes(g.get, h.x, h.y, h.z, h.v), more = (o & 255) === (twin.v & 255) ? pickBoxes(g.get, h.x + dx, h.y + dy, h.z + dz, o) : [];
      g.fx.select({ x: h.x, y: h.y, z: h.z, boxes: [...own, ...more.map(([x0, y0, z0, x1, y1, z1]): Box => [x0 + dx, y0 + dy, z0 + dz, x1 + dx, y1 + dy, z1 + dz])].slice(0, 8) });
      return;
    }
    g.fx.select({ x: h.x, y, z: h.z, boxes: tall ? boxes.map(([x0, y0, z0, x1, y1, z1]): Box => [x0, y0, z0, x1, y1 + 1, z1]) : boxes });
  }
}
