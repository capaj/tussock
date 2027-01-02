import * as THREE from 'three';
import { TAU, angleDelta, clamp, type Rng } from '../core/math.ts';
import { clean, type Slot, type Stack } from '../game/inventory.ts';
import { Mover, clear, fluidLevel, free, travel, unearth } from '../game/physics.ts';
import type { Fx, Harm, Noises, Person, Stage, Steer } from '../game/stage.ts';
import { ITEMS, SCOOPED, holds, smelted } from '../game/items.ts';
import { SWARM } from '../game/hives.ts';
import { Bee } from './bee.ts';
import { keepOff } from './berth.ts';
import { ASTRIDE, EDGE, FAR, type Act } from './acts.ts';
import { CLIPS, type Beat, type Scene } from './bodies/clips.ts';
import { SORTS, dressed } from './bodies/folk.ts';
import { during, frame, strideOf } from './bodies/people.ts';
import { EFFECT, type Dose, type EffectKey } from '../game/potions.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import type { Wings } from '../render/wings.ts';
import * as B from '../world/blocks.ts';
import { Biome, habitat } from '../world/gen/biomes.ts';
import { realmOf } from '../world/realms.ts';
import { chunkKey, type Chunk } from '../world/world.ts';
import { Doors } from './doors.ts';
import { Haunts } from './haunts.ts';
import { BLACK_WOLF, BODIES, HORSE_COATS, LOOKS, collar, drawBody, lightOn, handOver, knotOf, plumage, plump, strung, type Body, type BodyKey, type Motion, type Strung } from './body.ts';
import { Worn } from './collar.ts';
import { Deeds, Grips, latest } from './fade.ts';
import { bare } from './flesh.ts';
import { Comers, FAUNA, HERDS, HOMELY, LATER, LATEST, NEWEST } from './comers.ts';
import { adapt, beats, cadence, PACE, print, rhythm } from './gait.ts';
import { Giants, type Tale } from './giants.ts';
import { Nap } from './nook.ts';
import { clearDoorway, findPath, standable, straighten } from './path.ts';
import { Pinions, type Spread } from './pinions.ts';
import { Steed } from './rides.ts';
import { Raids } from './raids.ts';
import { SPECIES, type MobKey, type Species } from './species.ts';
import type { Tied } from './tethers.ts';
import type { Wit } from './wit.ts';
import { WITS } from './wits.ts';
import { tradeOf } from './wits/folk.ts';
import { raise } from './wits/golems.ts';
import { COCK, PLUMES, drawYard } from './yard.ts';

export { SPECIES, type MobKey, type Species };

/** Whom cobwebs do not hold. */
const NIMBLE = new Set<MobKey>(['spider', 'cave_spider', 'limpet', 'imp', 'pixie', 'dragon']);
/** Ticks between two eggs. */
const EGG: [number, number] = [6000, 12000];
/** Ticks for which a horse stands on its hind legs. */
const REAR = 26;
/** What a horse and others as proud take from a hand: how much it heals, and how much it makes them trust people. */
const TREATS: Record<string, [number, number]> = { wheat: [2, 8], apple: [4, 15], carrot: [4, 15], golden_carrot: [5, 25], aurora_apple: [12, 45] };
/** What one of them is born with: how fast and how high it is, or how strong. */
const gifted = (kind: MobKey, r: Rng): [number, number] => {
  const { loads, undead } = SPECIES[kind], two = () => Math.round((r.next() + r.next()) * 127);
  return loads === 'strong' ? [r.chance(0.05) ? r.int(4, 5) : r.int(1, 3), two()] : kind === 'donkey' ? [17, two()] : undead ? [60, two()] : [two(), two()];
};
/** How much the armour of a wolf bears, and how much of that a plate brings back. */
const MAIL = 64, MEND = 8;
/** Ticks a wild wolf leaves people alone after a bone that did not win it over yet. */
const TRUCE = 300;
/** What wild wolves hunt when there is nobody around. */
const PREY = new Set<string>(['drumlin', 'lopkin']), BONY = new Set<string>(['skeleton', 'rimebones', 'mirebones', 'dustbones', 'sootbones']);
const SOFT = new Set([B.TURF, B.DIRT, B.LITTER, B.MOSS]);
/** Few enough as it is; no enchantment brings out more of these. */
const RARE = new Set(['copper_ingot', 'gold_ingot', 'nautilus_shell', 'harpoon', 'soot_skull', 'glowcrystal']);
/** Plants that give the collar of a wolf another colour, and the colour it starts with. */
const RUSSET = 2;
const TINTS: Record<string, string> = { flower_0: 'russet', beetroot: 'russet', flower_1: 'indigo', flower_2: 'white', flower_3: 'ochre', flower_4: 'rose', flower_5: 'rose', flower_6: 'indigo', fern: 'moss', coal: 'charcoal', charcoal: 'charcoal' };
const tint = (key: string) => { const k = TINTS[key]; return k ? B.DYES.findIndex((d) => d[0] === k) : -1; };

export interface MobSave {
  kind: MobKey; x: number; y: number; z: number; yaw: number; hp: number; dye: number; sheared: boolean; grow: number; rest: number; seed: number;
  look?: number; owner?: string; sits?: boolean; saddled?: boolean; temper?: number; gift?: [number, number]; collar?: number; tied?: Tied; stray?: boolean;
  /** Hens: ticks until the next egg. Bees: where they live, whether they carry pollen, and how long they live without a sting. */
  egg?: number; home?: number; laden?: boolean; poor?: boolean; stung?: number;
  /** What only its kind knows, and what it carries. */
  wit?: Record<string, number>; held?: string; load?: Slot;
  /** What is in the crates on its back, and how much its armour still bears. */
  packs?: Slot[]; mail?: number;
  /** For how many more ticks a pet lies in its basket. */
  nap?: number;
}
/** What it lets somebody do. */
export type Deed = 'shear' | 'feed' | 'heal' | 'tame' | 'soothe' | 'sit' | 'dye' | 'saddle' | 'strip' | 'mount' | 'give' | 'ask' | 'fill' | 'load' | 'open' | 'pet';
/** What that takes: one of the held things, or a little of the tool. */
export const costs = (d: Deed, key: string): 'one' | 'wear' | null => (d === 'sit' || d === 'mount' || d === 'ask' || d === 'fill' || d === 'open' || d === 'pet' ? null : d === 'shear' || (d === 'strip' && key) ? 'wear' : d === 'strip' ? null : 'one');

/** Added to the colour of whoever sits in a bucket when it is not grown up. */
export const YOUNG = 32;
/** What a bucket or a bowl holds after somebody has used it on a creature, or null when that does nothing. */
export function filled(m: Mob, key: string): Stack | null {
  if (key === 'water_bucket') { const k = Object.keys(SCOOPED).find((q) => SCOOPED[q] === m.kind); return k ? { key: k, n: 1, wear: m.coat + 1 + (m.grow ? YOUNG : 0) } : null; }
  return key === 'bucket' && m.spec.milk && !m.grow ? { key: 'milk_bucket', n: 1 } : key === 'bowl' && m.spec.stew && !m.grow ? { key: 'stew', n: 1 } : null;
}

const GROW_UP = 24000;
/** Ticks for which a creature enjoys one stroke of a hand; the next one comes sooner than that. */
const PETTED = 24;
/** And for which it waits for what its human is about to say. They keep calling it while they make up their mind. */
const HEARS = 30;
/** Those that stay where their human tells them to. The first come along with them otherwise, the others go where they like. */
const COMPANIONS = new Set<MobKey>(['wolf', 'cat', 'parrot', 'nautilus', 'grave_nautilus']), LOYAL = new Set<MobKey>([...COMPANIONS, 'horse', 'donkey', 'mule', 'pegasus', 'llama', 'pack_llama']);
/** From this level on slowness leaves hardly anything of its speed. */
const CRIPPLES = 4;
/** Those that are not alive do not grow up either. */
export const AGELESS = 0xffff;
/** What a blow does besides hurting: sets alight, how much more it makes a creature leave behind, and for how many ticks it can hardly move. */
export interface Extra { fire?: number; spoils?: number; slow?: number; kind?: Harm }

/** One creature. */
export class Mob {
  private static count = 0;
  /** Tells it from all others on this computer; on a player's screen it is the number the server gave it. */
  id = ++Mob.count;
  readonly kind: MobKey;
  readonly spec: Species;
  readonly body: Mover;
  readonly seed: number;
  yaw = 0; yawPrev = 0;
  headYaw = 0; headPitch = 0;
  private headYawPrev = 0; private headPitchPrev = 0;
  hp: number;
  hurtTime = 0;
  dead = false;
  /** Ticks since death. */
  gone = 0;
  dye = 0;
  sheared = false;
  /** Ticks until a young one is grown, 0 = adult. */
  grow = 0;
  love = 0;
  /** Ticks before it can breed again. */
  rest = 0;
  // state of mind
  fear = 0;
  anger = 0;
  foe: Mob | Person | null = null;
  private path: number[] = [];
  private step = 0;
  pause = 0;
  private stuck = 0;
  private lookX = 0; private lookY = 0; private lookZ = 0; look = 0;
  cooldown = 0;
  strike = 0; strikePrev = 0;
  private strikeLen = 12;
  graze = 0; grazePrev = 0;
  private grazing = 0;
  swell = 0; swellPrev = 0;
  stride = 0; stridePrev = 0;
  gait = 0; gaitPrev = 0;
  // what else the legs of a horse have to do with: see Motion
  veer = 0; veerPrev = 0;
  side = 0; sidePrev = 0;
  aloft = 0; aloftPrev = 0;
  rise = 0;
  falls = rhythm(0, 0) as readonly number[]; fallsPrev = this.falls;
  /** Where it pointed when its legs were last moved. */
  trod = 0;
  /** How far its stride was in the last picture, how its legs were timed, and whether it was in the air there. */
  drawn = NaN;
  timed = this.falls;
  flew = false;
  /** Seconds until it says something again. */
  private voice: number;
  burning = false;
  /** Ticks until it stops burning by itself. */
  fire = 0;
  /** Who hurt it last, and until when that counts. */
  private blame: { by: Person; until: number; spoils: number } | null = null;
  /** A remote mob receives its outline with the rest of its appearance. */
  outlined = false;
  private readonly brews = new Map<EffectKey, { level: number; left: number }>();
  private readonly game: Stage;
  // what only wolves, pigs and horses know
  /** Which of its colours it has. */
  coat = 0;
  /** Lower-case name of whoever it belongs to, null = wild. */
  owner: string | null = null;
  /** Stays where it is. */
  sits = false;
  /** Its human told it to, and it either does so or is on its way to a place where it likes to. Known to everybody. */
  waits = false;
  /** Has lain down and closed its eyes, and what makes a pet do that. */
  naps = false;
  nap: Nap | null = null;
  /** 0..1: how far it has lain down, on every screen for itself. */
  private doze = 0;
  saddled = false;
  /** What it carries in crates, null = it has none on its back. */
  packs: Slot[] | null = null;
  /** How much the armour of a wolf still bears. */
  mail = 0;
  /** 0..100: how much a horse trusts people. */
  temper = 0;
  /** How fast and how high a horse is, 0..255. The first is 1..5 for those that are only strong. */
  gift: [number, number] = [128, 128];
  /** Dye index. */
  collar = RUSSET;
  rider: Person | null = null;
  readonly seat: Steed = new Steed(this);
  /** Asks for what somebody holds. */
  begs = false;
  private beg = 0; private begPrev = 0;
  /** Ticks until a coat is dry, and until it has been shaken out. */
  private soaked = 0;
  private shaking = 0;
  /** Stands out in the rain. */
  drenched = false;
  /** Ticks until a wild wolf is hungry again, or a puffcap curious. */
  private sated = 0;
  /** A wolf or a puffcap that came with the night, and leaves with the day unless somebody wins it over or ties it up. */
  stray = false;
  /** Ticks for which a bone has bought peace from a wild wolf. */
  private truce = 0;
  /** After somebody only because it is night, not because they struck it. */
  private prowling = false;
  // puffcaps
  /** Whom it finds interesting, for how many more ticks, and how often it still jumps for joy. */
  private idol: Person | null = null;
  private wonder = 0;
  private hops = 0;
  /** Ticks for which it walks off after that. */
  private off = 0;
  /** How much of its speed a ridden animal has picked up. */
  urge = 0;
  /** How far below its place it is still drawn after a step up, so that riders are not jolted. */
  sag = 0; sagPrev = 0;
  // hens and bees
  /** Ticks until a hen lays its next egg. */
  egg = 0;
  /** A bee with pollen on its legs. */
  laden = false;
  /** One of those people who have next to nothing. */
  poor = false;
  /** Which of the looks of its kind it has. */
  get guise() { return this.kind === 'settler' && this.poor ? this.coat + SORTS : this.kind === 'citizen' && this.poor && (this.coat & 15) === 6 ? 16 : this.coat; }
  readonly mind: Bee | null = null;
  /** Went into a hive: no longer here, but not dead. */
  lost = false;
  /** Everything the newcomers think and do. */
  readonly wit: Wit | null = null;
  /** Whom it has its eye on in a way that others can see, and what it holds. */
  aim: Person | null = null;
  held: string | null = null;
  /** Goes straight this way for a tick instead of along its path. */
  lean: [number, number] | null = null;
  /** People: what they are doing, and how many metres above their feet they sit when they do, see acts.ts. */
  act: Act = 'none';
  high = 0;
  /** What is to be seen of that on this screen, what is to be seen of what they have in their hands, and how high they sit or sat. */
  private readonly doings = new Deeds();
  private readonly grips = new Grips();
  private sunk = 0;
  /** How far they had got with it when it was last seen or heard. */
  cued = 0;
  /** Whoever carries it on the shoulder. */
  borne: Person | null = null;
  /** The creature it sits on, and the one that sits on it. */
  on: Mob | null = null;
  bears: Mob | null = null;
  /** 0..1: how angry it looks, how much it sits; radians its nose points down on its way through air or water. On every screen for itself. */
  private ire = 0; private irePrev = 0;
  private seated = 0; private seatedPrev = 0;
  /** People: 0..1 how long they have been standing around. */
  private idle = 0; private idlePrev = 0;
  /** Ticks for which it goes on enjoying a hand on its head, whose that is, and until when it has purred; 0..1: how much that shows, on every screen for itself. */
  fondled = 0;
  /** For so many ticks it keeps still because somebody from the village has a hand on it. */
  tended = 0;
  private friend: Person | null = null;
  private hum = 0;
  /** Ticks for which it stands still and waits for what its human is about to say. */
  private ears = 0;
  private bliss = 0;
  tilt = 0; tiltPrev = 0;
  /** What its wings are doing, if it is a horse that has some. On every screen for itself. */
  readonly wings: Pinions | null;
  /** Where a rope around its neck was drawn last. */
  readonly knot = new THREE.Vector3();
  /** Its collar in the last picture, and what stands for each of the things it has in its hands or around it. */
  readonly worn = new Worn();
  readonly things: object[] = [];
  /** Lines and strings that belong to what it does, and when they were in the picture last. */
  readonly strings: Strung[] = [];
  strung = -1;
  /** Is there something of what it does to be seen? */
  get busy() { return this.doings.some; }
  knotted = -1;

  constructor(game: Stage, kind: MobKey, x: number, y: number, z: number, young = false, seed = game.rng.next()) {
    this.game = game;
    this.kind = kind;
    this.spec = SPECIES[kind];
    this.wings = this.spec.winged ? new Pinions() : null;
    this.grow = young ? GROW_UP : 0;
    const k = young ? this.spec.small ?? 0.55 : 1;
    this.body = new Mover(this.spec.w * k, this.spec.h * k);
    this.body.supple = this.spec.w < 2.1;
    this.body.nimble = NIMBLE.has(kind);
    this.body.put(x, y, z);
    this.hp = this.spec.hp;
    if (young && this.spec.undead) this.grow = AGELESS;
    this.seed = seed;
    this.yaw = this.yawPrev = this.trod = game.rng.range(-Math.PI, Math.PI);
    this.voice = game.rng.range(60, 400);
    if (this.spec.proud || this.spec.equine) { this.gift = gifted(kind, game.rng); this.temper = game.rng.int(0, 25); this.hp = this.full; }
    if (kind === 'hen') this.egg = game.rng.int(...EGG);
    if (kind === 'bee') this.mind = new Bee(this, game); else { const W = WITS[kind]; if (W) this.wit = new W(this, game); }
  }
  /** The block at a place, for whoever draws it. */
  view(x: number, y: number, z: number) { return this.game.get(x, y, z); }
  /** Who it sounds like. Chicks peep in their own way instead of like small hens. */
  get tongue(): string { return this.kind === 'hen' ? (this.grow ? 'chick' : this.coat === COCK ? 'cock' : 'hen') : this.kind; }
  say(what: 'idle' | 'alert' | 'hurt' | 'death' | 'howl' | 'bite' | 'purr') { const b = this.body; this.game.audio.voice(this.tongue, what, b.x, b.y + b.h, b.z, this.kind === 'hen' ? 1 : 1 / this.size); }
  /** Health when nothing ails it. */
  get full() { const k = this.spec.sizes?.[this.coat]; return k !== undefined ? Math.max(1, Math.round(this.spec.hp * k * k)) : this.kind === 'wolf' && this.owner !== null ? 40 : this.spec.proud ? 15 + Math.round(this.kind === 'horse' || this.kind === 'mule' ? (this.gift[0] + this.gift[1]) / 34 : this.gift[1] / 17) : this.spec.hp; }
  /** Does it do what its rider wants? */
  get guided() { return this.saddled && !!this.spec.mount && (this.spec.mount === 'any' || this.owner !== null); }
  /** Stands stock-still in the middle of whatever it was doing. */
  get frozen() { return this.kind === 'gnarl' && this.laden; }
  /** The world as its feet know it. */
  private get ways() { return this.wit?.ground ?? this.game.get; }
  /** Whoever it belongs to, if they are around. */
  get master(): Person | null { return this.owner === null ? null : this.game.people.find((p) => this.belongs(p)) ?? null; }
  belongs(who: Person) { return this.owner !== null && who.name.toLowerCase() === this.owner; }
  /** Wild wolves hunt at night, people included. By day they mind their own business. */
  get prowls() { const g = this.game; return this.kind === 'wolf' && this.owner === null && !this.grow && g.isNight && !g.peaceful; }
  /** Shows its teeth to somebody. A wolf that is only after its dinner does not. */
  get mad() { return this.wit ? this.anger > 0 : this.anger > 0 && !this.spec.hostile && !(this.owner === null && this.foe instanceof Mob && this.kind === 'wolf' && PREY.has(this.foe.kind)); }
  /** Something it may want out of a hand, even if not at this moment. */
  fancies(key: string) { return this.spec.likes.includes(key) || (this.kind === 'wolf' && key === 'bone') || !!this.treat(key) || (this.owner === null && !!this.spec.bait?.[0].includes(key)); }
  /** What makes it come up to somebody. Wild ones that only a certain bait wins over do not cross a meadow for anything else. */
  private craves(key: string) { return this.owner === null && this.spec.bait ? this.spec.bait[0].includes(key) : this.fancies(key); }
  /** What it takes to trust somebody a little more, and to feel better. */
  private treat(key: string): [number, number] | null { return this.spec.proud && (this.spec.equine || key === 'wheat') ? TREATS[key] ?? null : null; }
  /** Slots in the crates it could carry. */
  get room(): number { const { loads } = this.spec; return loads === 'strong' ? 3 * clamp(this.gift[0], 1, 5) : loads ?? 0; }
  /** How large it is drawn, and how long its steps are. */
  get big() { return this.size * (this.spec.scale ?? 1); }
  /** Somebody who walks upright and does what people do. */
  get person() { return STEPS.has(this.kind); }
  get size() { const k = this.spec.small ?? 0.55; return (this.grow > 0 ? k + (1 - k) * Math.pow(Math.max(0, 1 - this.grow / GROW_UP), 2) : 1) * (this.spec.sizes?.[this.coat] ?? 1); }
  /** Takes up as much room as suits its age and its coat. */
  fit() { const k = (this.grow ? this.spec.small ?? 0.55 : 1) * (this.spec.sizes?.[this.coat] ?? 1); this.body.w = this.spec.w * k; this.body.h = this.spec.h * k; }
  near(o: { x: number; y: number; z: number }) { const b = this.body; return Math.hypot(o.x - b.x, (o.y - b.y) * 0.8, o.z - b.z); }

  // ------------------------------------------------------------ getting around

  /** Where there was no way to, how often in a row it has looked for one, and when it does so again. */
  private vain: { x: number; y: number; z: number; n: number; at: number } | null = null;
  /** The way it is on is so long that only the longer search finds it. */
  private roundabout = false;
  go(x: number, y: number, z: number, limit = 500) {
    if (this.on) return; // that is up to whatever carries it
    const { vain } = this, now = this.game.tick, lately = !!vain && now < vain.at + 60 && now >= vain.at - 30, tries = lately ? vain.n : 0;
    if (lately && now < vain.at && Math.hypot(vain.x - x, vain.y - y, vain.z - z) < 1.5) return; // a search that leads nowhere is the longest there is
    const far = tries % 4 === 2 || (this.roundabout && this.walking); // the door may be on the other side of the house: now and then it looks farther
    if (far) limit *= 3;
    const b = this.body, tall = Math.ceil(b.h), wide = b.w > 1.1 ? 1 : 0, sx = Math.floor(b.x), sy = Math.floor(b.y + 0.4), sz = Math.floor(b.z);
    this.step = 0;
    const d = Math.hypot(x - b.x, z - b.z), k = d > 24 ? 24 / d : 1; // far goals are approached in stages
    const tx = Math.floor(b.x + (x - b.x) * k), ty = Math.floor(y), tz = Math.floor(b.z + (z - b.z) * k), broad = b.w >= 1.4, wedged = wide > 0 && !free(this.ways, b.x, b.y + 0.02, b.z, b.w - 0.02, b.h - 0.04), way = (high: number) => findPath(this.ways, sx, sy, sz, tx, ty, tz, wide, high, limit, wedged);
    const rest = (p: number[]) => { const [ex, ey, ez] = p.length ? p.slice(-3) as [number, number, number] : [sx, sy, sz]; return Math.hypot(ex - tx, (ey - ty) * 1.2, ez - tz); };
    this.path = way(tall + (broad ? 1 : 0)); // the big ones often stand with one foot on a step, and need room for that
    let left = rest(this.path);
    if (broad && left >= 1.1) { const low = way(tall), k = rest(low); if (k < left - 0.4) { this.path = low; left = k; } } // but not in every doorway
    this.roundabout = far && left < 1.1;
    this.vain = left < 1.1 ? null : { x, y, z, n: tries + 1, at: now + Math.min(tries + 1, 4) * 5 + (this.id % 5) };
    clearDoorway(this.ways, this.path, tx, ty, tz, tall);
    if (this.spec.equine || this.kind === 'puffcap') this.path = straighten(this.game.get, this.path, b.x - 0.5, sy, b.z - 0.5, wide, tall, wide ? 0 : b.w / 2 + 0.1);
    this.stuck = 0;
  }
  get walking() { return this.step < this.path.length; }
  /** The next few cells on its way. */
  next(n: number): [number, number, number][] { return Array.from({ length: Math.min(n, Math.max(0, this.path.length - this.step) / 3) }, (_, i) => this.path.slice(this.step + i * 3, this.step + i * 3 + 3) as [number, number, number]); }
  /** Sets out for there. Returns whether there is a way at all, and one that is not too long. */
  finds(x: number, y: number, z: number): boolean { this.vain = null; this.go(x, y, z, 300); return !this.vain && this.path.length < 16 * 3; }
  /** What is left of its path, x, y, z from the first place on that is not `close` yet: for those that get there in their own way. */
  ahead(close: number): number[] {
    const b = this.body;
    while (this.walking && Math.hypot(this.path[this.step]! + 0.5 - b.x, this.path[this.step + 2]! + 0.5 - b.z) < close) this.step += 3;
    return this.path.slice(this.step);
  }
  /** Time for a horse on the run to choose where to go next, before it slows down for its goal. */
  private get arriving() { return !this.walking || (!!this.spec.equine && this.step > 0 && this.step + 21 >= this.path.length && this.step * 2 >= this.path.length); }
  halt() { this.path = []; this.step = 0; }
  wander(reach: number, away?: { x: number; z: number }) {
    const g = this.game, r = g.rng, b = this.body;
    let bx = 0, by = 0, bz = 0, best = -Infinity;
    for (let i = 0; i < 8; i++) {
      const x = Math.floor(b.x + r.range(-reach, reach)), z = Math.floor(b.z + r.range(-reach, reach));
      for (let y = Math.floor(b.y) + 4; y > Math.floor(b.y) - 6; y--) {
        const e = standable(this.ways, x, y, z, 0, Math.ceil(b.h));
        if (e < 0 || !B.SOLID[this.ways(x, y - 1, z) & 255] || B.ajar(this.ways(x, y, z))) continue; // nobody stops in a doorway
        const under = g.get(x, y - 1, z) & 255, score = (away ? Math.hypot(x - away.x, z - away.z) * 2 : 0) + (under === B.TURF ? 3 : 0) - e + r.next() * 4;
        if (score > best) { best = score; bx = x; by = y; bz = z; }
        break;
      }
    }
    if (best > -Infinity) this.go(bx, by, bz, 260);
  }

  face(x: number, z: number, rate: number) { this.yaw += clamp(angleDelta(this.yaw, Math.atan2(x - this.body.x, z - this.body.z)), -rate, rate); }
  watch(x: number, y: number, z: number, ticks = 10) { this.lookX = x; this.lookY = y; this.lookZ = z; this.look = ticks; }

  // ------------------------------------------------------------ every tick

  tick() {
    const g = this.game, b = this.body, s = this.spec;
    this.settle();
    if (this.dead) { this.gone++; this.gait *= 0.8; this.wings?.move(false, 0, 0, false, 0); this.veer = s.dying ? this.veer * 0.9 : 0; this.side = 0; b.px = b.x; b.py = b.y; b.pz = b.z; if (s.dying) this.wit?.passing(this.gone); else if (this.gone < 6) travel(g.get, b, { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 }); return; }
    if (this.hurtTime) this.hurtTime--;
    if (this.fear) this.fear--;
    if (this.anger && --this.anger === 0) { this.foe = null; this.prowling = false; }
    if (this.love) { this.love--; if (this.love % 12 === 0) g.fx.fond(b.x, b.y + b.h, b.z); }
    if (this.rest) this.rest--;
    if (this.cooldown) this.cooldown--;
    if (this.grow && !s.undead && --this.grow === 0) this.fit();
    if (this.strike > 0) { const was = this.strike; this.strike = Math.min(1, this.strike + 1 / this.strikeLen); this.land(was); if (this.strike >= 1) this.strike = this.strikePrev = 0; }

    if (this.rider && (this.rider.dead || !g.people.includes(this.rider))) this.rider = null;
    const x0 = b.x, z0 = b.z;
    this.wit?.pulse();
    if (this.lost || this.dead) return;
    if (this.on) this.carried(this.on); else if (this.mind) this.mind.tick(); else if (this.rider && this.guided) g.rides.guide(this); else if (!this.wit || (!this.wit.nimble && g.tethers.of(this)) || !this.wit.move()) this.roam();
    if (this.lost) return;
    if (b.jolt > (s.equine ? 6 : 3.5 + (s.sure ?? 0)) && !s.light && !s.flies) {
      const harm = Math.ceil(s.equine ? b.jolt * 0.5 - 3 : b.jolt - 3 - (s.sure ?? 0));
      this.rider?.hurt(harm, 'a long fall', { through: true, kind: 'fall' });
      this.hurt(harm, null, null, 0);
    }
    b.rests(b.onGround || b.wet > 0);
    if (this.tread(x0, z0)) g.audio.step(B.BLOCKS[g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) & 255]!.sound, b.x, b.y, b.z, 0.12);
    // where the head points
    let hy = 0, hp = 0;
    if (this.look > 0) { this.look--; const dx = this.lookX - b.x, dz = this.lookZ - b.z; hy = clamp(angleDelta(this.yaw, Math.atan2(dx, dz)), -1.1, 1.1); hp = clamp(-Math.atan2(this.lookY - (b.y + b.h * 0.85), Math.hypot(dx, dz)), -0.6, 0.7); if (!this.walking && !this.rider && !this.sits && !s.boss && Math.abs(hy) > 0.9) this.face(this.lookX, this.lookZ, 0.12); }
    this.waits = this.told;
    if (!this.frozen) { this.headYaw += (hy - this.headYaw) * 0.25; this.headPitch += (hp - this.headPitch) * 0.25; }
    if (this.kind === 'wolf') this.groom();
    this.ask();
    if (this.kind === 'hen') this.cluck();
    if (--this.voice <= 0) { this.voice = g.rng.range(160, 620) * (s.hostile ? 0.8 : 1); if (this.prowls && !this.foe && g.rng.chance(0.12)) this.howl(); else if (!this.mind && !s.quiet && !this.wit?.hushed) this.say('idle'); }
    this.elements();
  }
  /** Moves the picture of the last tick on, before something new happens. */
  settle() {
    this.sagPrev = this.sag; this.sag = Math.abs(this.sag) < 0.01 ? 0 : this.sag * 0.62;
    this.yawPrev = this.yaw; this.strikePrev = this.strike; this.grazePrev = this.graze; this.swellPrev = this.swell; this.stridePrev = this.stride; this.gaitPrev = this.gait;
    this.veerPrev = this.veer; this.sidePrev = this.side; this.aloftPrev = this.aloft; this.fallsPrev = this.falls; this.tiltPrev = this.tilt;
    this.headYawPrev = this.headYaw; this.headPitchPrev = this.headPitch;
    this.wings?.settle();
    this.meant();
  }
  /** How it feels and how it sat a tick ago. */
  private meant() { this.begPrev = this.beg; this.irePrev = this.ire; this.seatedPrev = this.seated; this.idlePrev = this.idle; }
  /** On the back of another creature it goes where that goes, and only its hands and eyes are its own. */
  private carried(on: Mob) {
    const b = this.body, o = on.body;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (on.dead || on.lost) { this.on = on.bears = null; b.vy = 0.2; return; }
    b.x = o.x; b.z = o.z; b.y = o.y + on.perch; b.vx = o.vx; b.vz = o.vz; b.vy = 0; b.fallen = b.landed = b.wet = b.hot = 0; b.onGround = true;
    const turn = this.foe ? 0.3 : 1;
    this.wit?.live();
    this.lean = null;
    this.halt();
    this.yaw += angleDelta(this.yaw, on.yaw) * turn;
    this.trod = this.yaw;
  }
  /** Sits down on another creature. */
  climb(on: Mob) { this.on = on; on.bears = this; const o = on.body; this.body.put(o.x, o.y + on.perch, o.z); }
  /** Some float and are flat on top: how high somebody stands who stands on their back, 0 for all others. */
  get deck() { return this.kind === 'lilt' && !this.grow && !this.dead ? this.spec.back![0] : 0; }
  /** Has this body its feet on that back, or does it come down on it just now? */
  bearing(b: Mover): boolean { const o = this.body, r = o.w / 2 + 0.2, k = this.deck; return k > 0 && b.vy <= 0 && Math.abs(b.x - o.x) < r && Math.abs(b.z - o.z) < r && b.y <= o.y + k + 0.02 && b.py > o.y + k - 0.5; }
  /** How high another creature sits on it. */
  get perch() { const { back } = this.spec; return back && !this.grow ? back[0] : this.body.h * 0.82; }
  /** The water is too deep for it to stand in. Low animals float early, tall ones wade until it reaches their chest. */
  private get swims() { const { wet, h } = this.body; return wet > (h > 1.4 ? h * 0.62 : 0.35); }
  /** Has lost the ground under its feet in water, and keeps its legs moving. */
  private get paddles() { const b = this.body; return !b.onGround && b.wet > 0.2; }
  /** One tick on the computer of whoever rides it, while a server looks after everything else about it. */
  ridden(s: Steer | null) { const b = this.body, { x, z } = b; this.settle(); this.drive(s); b.rests(b.onGround || b.wet > 0); this.tread(x, z); }
  /** Legs move with the ground covered since x0, z0. Returns true when a foot comes down heavily enough to be heard. */
  tread(x0: number, z0: number): boolean {
    const b = this.body, dx = b.x - x0, dz = b.z - z0, moved = Math.max(Math.hypot(dx, dz), this.paddles ? 0.05 : 0);
    if (this.spec.equine) { this.pace(this.carry(dx, dz)); return false; } // hooves are heard when they come down in the picture
    this.lift(moved);
    this.veer += (clamp(angleDelta(this.yawPrev, this.yaw) * 20, -9, 9) - this.veer) * 0.3;
    if (this.on || this.borne) { this.gait *= 0.8; return false; }
    if (this.frozen) return false;
    this.stride += (moved / this.big) * (this.person ? TAU / strideOf(this.gait) : 1);
    this.gait += (Math.min(1, (moved * 20) / Math.max(this.spec.run * 0.85, 0.1)) - this.gait) * 0.3;
    return moved > 0.02 && b.onGround && Math.floor(this.stride * 0.8) !== Math.floor(this.stridePrev * 0.8) && b.w > 0.7; // those who count in steps are heard in the picture
  }
  /** In the air or under water its nose points where it goes. */
  lift(flat: number) {
    const b = this.body, up = !b.onGround && (b.wet <= 0.2 || !!this.spec.swims);
    this.aloft += ((up ? 1 : 0) - this.aloft) * 0.35;
    if (up) this.rise = b.y - b.py;
    if (this.spec.boss) { const slow = 1 - Math.min(1, flat / 0.35); this.tilt += (clamp(-Math.atan2(b.y - b.py, Math.max(flat, 0.3)), -0.9, 1.1) * (1 - slow) - 0.35 * slow - this.tilt) * 0.12; } // a dragon that goes slowly hangs beneath its wings
    else if (this.spec.flies || this.spec.swims) this.tilt += (clamp(-Math.atan2(b.y - b.py, Math.max(flat, 0.04)), -1.2, 1.2) * (flat > 0.012 || Math.abs(b.y - b.py) > 0.05 ? 1 : 0) - this.tilt) * 0.2;
  }
  /**
   * What the legs of a horse make of dx and dz, the way it came in the world since the last time: how far they carried it, turning
   * and stepping aside included, as if it were grown up. Negative when it went backwards; then everything about its legs runs backwards.
   */
  carry(dx: number, dz: number): number {
    const b = this.body, k = this.big, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), ahead = (dx * sin + dz * cos) / k, aside = (dx * cos - dz * sin) / k, turned = angleDelta(this.trod, this.yaw), way = ahead < -0.3 * Math.hypot(ahead, aside) ? -1 : 1, up = !b.onGround && b.wet <= 0.2;
    this.trod = this.yaw;
    this.veer += (clamp(turned * 20, -9, 9) * way - this.veer) * 0.3;
    this.side += (clamp(aside * 20, -8, 8) * way - this.side) * 0.3;
    this.aloft += ((up ? 1 : 0) - this.aloft) * 0.4;
    if (up) this.rise = b.y - b.py;
    if (this.wings) {
      const flat = Math.hypot(ahead, aside), climbs = (b.y - b.py) / k;
      this.wings.move(up, flat, climbs, !!this.rider, this.strike > 0 ? clamp(Math.min(this.strike / 0.3, (1 - this.strike) / 0.38), 0, 1) : 0);
      this.tilt += ((up ? clamp(-Math.atan2(climbs, Math.max(flat, 0.12)), -0.85, 0.85) * 0.72 * clamp(flat / 0.25, 0.3, 1) : 0) - this.tilt) * 0.13;
    }
    return Math.hypot(ahead, aside, turned * 0.46) * way;
  }
  /** Its legs go round as fast as suits the speed. Counted by the way it really came, so that no hoof slides while it speeds up or slows down. */
  private pace(way: number) {
    const v = Math.max(Math.abs(way) * 20, this.paddles ? 1.3 : 0);
    this.gait += (Math.min(1, v / PACE) - this.gait) * 0.3;
    const u = Math.max(this.gait * PACE, v * 0.6);
    if (v > 0.04) this.stride += ((way < 0 ? -v : v) / 20) * (cadence(u) / u);
    this.falls = adapt(this.falls, this.stridePrev, this.stride, this.gait * PACE, this.seed);
  }
  /** Eggs, wings and the crowing in the morning. */
  private cluck() {
    const g = this.game, b = this.body, r = g.rng;
    this.swell += ((b.onGround || b.wet > 0.1 ? (this.fear && this.gait > 0.4 ? 0.45 : 0) : 1) - this.swell) * 0.35;
    if (this.grow) return;
    if (this.coat !== COCK) {
      if (--this.egg > 0) return;
      this.egg = r.int(...EGG);
      g.things.drop(b.x, b.y + 0.15, b.z, { key: 'egg', n: 1 }, [0, 0.1, 0]);
      g.audio.play('lay', b.x, b.y + 0.2, b.z, 0.6);
      return;
    }
    const dawn = g.clock > 22900 || g.clock < 1600;
    if (!this.strike && !this.fear && b.onGround && r.chance(dawn ? 1 / 260 : g.dim < 4 ? 1 / 4200 : 0)) { this.halt(); this.grazing = 0; this.begin(44); this.say('alert'); }
  }
  /** Sitting, begging, and shaking the water out of its coat. */
  private groom() {
    const g = this.game, b = this.body;
    this.graze += ((this.sits ? 1 : 0) - this.graze) * 0.24;
    if (b.wet > 0.25 || this.drenched) { this.soaked = 40; this.shaking = 0; } else if (this.soaked && b.onGround && !--this.soaked) this.shaking = 26;
    if (this.shaking) { this.shaking--; if (this.shaking % 4 === 0) g.fx.splash(b.x + g.rng.range(-0.3, 0.3), b.y + 0.5, b.z + g.rng.range(-0.3, 0.3), 0.16); if (this.shaking === 22) g.audio.play('shake', b.x, b.y + 0.5, b.z, 0.5); }
    this.swell = Math.min(1, this.shaking / 8, (26 - this.shaking) / 5);
  }
  /** The head tilts, for a bone or out of curiosity, on every screen for itself. */
  ask() { this.meant(); this.beg += ((this.begs ? 1 : 0) - this.beg) * 0.2; this.bliss += ((this.fondled > 0 ? 1 : 0) - this.bliss) * 0.22; this.doze += ((this.naps && this.sits ? 1 : 0) - this.doze) * 0.09; if (this.wit) { this.ire += ((this.mad ? 1 : 0) - this.ire) * 0.16; const sits = this.sits || this.on ? 1 : 0; if (this.person) { this.seated = clamp(sits, this.seated - 0.1, this.seated + 0.1); this.idle = clamp(this.gait < 0.06 ? 1 : 0, this.idle - 0.12, this.idle + 0.08); } else this.seated += (sits - this.seated) * 0.25; this.turn(); } }
  /** Goes over from one thing to the next. */
  private turn() {
    const { doings, act } = this, far = this.swell * FAR, fresh = doings.turn(act, this.held, !!(this.sits || this.on), far);
    if (this.sits) this.sunk = this.high;
    this.grips.turn(this.held);
    if (fresh) this.cued = 0;
    if (WATERY.has(act) && (fresh || (this.game.tick + this.id) % 20 === 0)) { const at = this.surface(act === 'draw' ? 2 : act === 'rinse' ? 0.8 : Math.max(0.8, far)); if (at !== null) doings.level = at; }
  }
  /** How high the water is so many metres ahead, seen from the feet. */
  private surface(ahead: number): number | null {
    const { get } = this.game, { x, y, z } = this.body, X = Math.floor(x + Math.sin(this.yaw) * ahead), Z = Math.floor(z + Math.cos(this.yaw) * ahead);
    for (let Y = Math.floor(y + 0.6); Y > y - 7; Y--) { const v = get(X, Y, Z); if (B.WET[v & 255]) return Y + fluidLevel(get, X, Y, Z, v) - y; }
    return null;
  }

  /** Goes wherever it wants to. */
  private roam() {
    const g = this.game, b = this.body;
    let speed = 0;
    if (this.fondled && !this.gentle) this.fondled = 0;
    if (g.world.loaded(Math.floor(b.x), Math.floor(b.z))) speed = this.tended && this.calm ? this.abide() : this.fondled ? this.nestle() : this.ears && this.ears-- && b.onGround && !this.foe && !this.fear && !this.rider ? this.hark() : this.nap?.sent && this.nap.drawn && !this.foe && !this.fear && !this.rider ? this.nap.approach() : this.wit && !this.rider ? this.wit.live() : this.bears ? this.haul(this.bears) : this.spec.hostile ? this.hunt() : this.rider ? this.balk(this.rider) : this.live();
    if (this.spec.equine && this.strike > 0) speed = 0; // on its hind legs it goes nowhere
    this.follow(speed);
  }
  /** Dogs and cats that have taken to people let everybody stroke them, unless they have something else on their mind. A strange cat does if somebody gets close enough. */
  get gentle() { return (this.kind === 'wolf' ? this.owner !== null : this.kind === 'cat' || (this.kind === 'ocelot' && this.laden)) && !this.dead && !this.foe && !this.anger && !this.fear && !this.rider; }
  /** Does it stay or come along when this person tells it to? */
  heeds(who: Person) { return LOYAL.has(this.kind) && this.belongs(who) && !this.dead && !this.rider; }
  /** Does it come along with its human, or does it go its own ways? */
  get follows() { return COMPANIONS.has(this.kind) && !this.saddled; }
  get told() { return this.owner !== null && (!!this.nap?.sent || (this.sits && !this.nap?.left)); }
  /** What lets a dog or a cat lie down. */
  private get rests(): Nap { return (this.nap ??= new Nap(this, this.game, this.kind === 'cat')); }
  /** Its human wants something from it: for a moment it stands still and looks at them. */
  listen(who: Person) { if (this.heeds(who)) { this.friend = who; this.ears = HEARS; } }
  /** Its human tells it to stay, or not to any longer. Dogs and cats make themselves comfortable if there is something soft close by. */
  order(who: Person): boolean {
    if (!this.heeds(who)) return false;
    const g = this.game, b = this.body, waits = this.told, name = this.spec.name.toLowerCase();
    let goes = false;
    if (this.wit?.given('sit', null, who)) return true;
    this.appease();
    this.fondled = this.ears = 0;
    if (this.kind === 'wolf' || this.kind === 'cat') { if (waits) this.rests.end(); else goes = this.rests.stay(); }
    this.sits = !waits && !goes;
    this.waits = this.told;
    g.audio.voice(this.tongue, 'idle', b.x, b.y + b.h, b.z, 1.15 / this.size);
    who.hear(waits ? `The ${name} ${this.follows ? 'comes along' : 'goes where it likes'}` : `The ${name} stays here${goes ? (this.nap?.cosy ? ' and makes itself comfortable' : ', just a step aside') : ''}`);
    return true;
  }
  /** What a hand means to it that holds nothing it wants. */
  word(_who: Person): Deed | null { return this.gentle ? 'pet' : null; }
  /** Has nothing on its mind that matters more than somebody who looks after it. */
  get calm() { return !this.dead && !this.foe && !this.anger && !this.fear && !this.rider && !this.on && !this.love; }
  /** Lets somebody do whatever they have come for. */
  private abide(): number { this.tended--; if (this.fondled) this.fondled--; this.halt(); return 0; }
  /** Comes up to the hand that strokes it and holds still. */
  private nestle(): number {
    const { friend: who, body: b } = this, d = who ? this.near(who.body) : 99;
    this.fondled--;
    if (!who || who.dead || d > 6) { this.fondled = 0; return 0; }
    this.watch(who.body.x, who.eyeY, who.body.z);
    if (d > 1.5 && !this.sits && Math.abs(who.body.y - b.y) < 1.2 && !this.game.tethers.of(this)) { if (!this.walking || (this.game.tick + this.id) % 10 === 0) this.go(who.body.x, who.body.y, who.body.z, 60); return this.spec.walk; }
    this.halt();
    if (!this.sits) this.face(who.body.x, who.body.z, 0.15);
    return 0;
  }
  /** Waits for what its human has to say. */
  private hark(): number {
    const who = this.friend;
    this.halt();
    if (!who || who.dead) { this.ears = 0; return 0; }
    this.watch(who.body.x, who.eyeY, who.body.z);
    if (!this.sits) this.face(who.body.x, who.body.z, 0.15);
    return 0;
  }
  /** Goes after whoever its rider is after, whether it understands that or not. */
  private haul({ foe }: Mob): number {
    if (!foe || foe.dead) return this.live();
    const b = this.body, f = foe.body, dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz) || 1, level = Math.abs(f.y - b.y) < 2.5;
    if (d < (b.w + f.w) / 2 + 0.2 && level) { this.halt(); this.face(f.x, f.z, 0.3); return 0; }
    if (!this.walking || (this.game.tick + this.id) % 10 === 0) this.go(f.x, f.y, f.z, 400);
    if (!this.walking && level) { this.lean = [dx / d, dz / d]; this.face(f.x, f.z, 0.3); } // a path ends one step before its goal
    return this.spec.run;
  }
  /** Could it stand there, or just below or above? */
  private footing(x: number, z: number): boolean { const b = this.body, Y = Math.floor(b.y + 0.3), tall = Math.ceil(b.h); for (let y = Y + 1; y > Y - 3; y--) if (standable(this.ways, Math.floor(x), y, Math.floor(z), 0, tall) >= 0) return true; return false; }
  /** One tick of walking along its path, at so many metres a second. */
  follow(speed: number) {
    const g = this.game, b = this.body, s = this.spec;
    let wx = 0, wz = 0, hop = b.hot > 0.1;
    if (this.lean && speed > 0) {
      const x = b.x + this.lean[0] * (b.w * 0.5 + 0.5), z = b.z + this.lean[1] * (b.w * 0.5 + 0.5);
      if (this.footing(x, z) || (this.wit?.clambers && B.SOLID[g.get(Math.floor(x), Math.floor(b.y + 0.3), Math.floor(z)) & 255])) { [wx, wz] = this.lean; hop ||= b.hitSide; }
    }
    const led = !this.lean;
    this.lean = null;
    while (led && this.walking && speed > 0) {
      const tx = this.path[this.step]! + 0.5, ty = this.path[this.step + 1]!, tz = this.path[this.step + 2]! + 0.5, dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (d < 0.35 + b.w * 0.2 && Math.abs(ty - b.y) < 1.3) { this.step += 3; this.stuck = 0; if (s.equine || this.kind === 'puffcap') continue; } // these do not falter at every corner
      else {
        wx = dx / d; wz = dz / d;
        if (s.equine) { // it cannot spin on the spot, and slows down until it has come about
          this.face(tx, tz, speed > 4 ? 0.26 : 0.15);
          speed *= clamp(1.35 - Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz))), 0.25, 1);
        } else this.face(tx, tz, 0.35);
        if (ty > b.y + 0.55 && d < 1.1 + b.w * 0.5) hop = true;
        if (++this.stuck > 50) this.halt();
      }
      break;
    }
    if (s.equine && b.onGround && !hop && b.wet <= 0.25) { // changes its pace little by little, and is slow by the time it arrives
      const now = Math.hypot(b.x - b.px, b.z - b.pz) * 20;
      speed = clamp(Math.min(speed, 1.2 + (this.path.length - this.step) * 0.3), now - 0.8, now + 0.7);
    }
    if (this.kind === 'lopkin' && b.onGround && (wx || wz)) { b.vy = 0.24 + 0.04 * Math.min(1, speed / 3); }
    hop ||= b.hitSide && (wx !== 0 || wz !== 0) && B.PITS.has(g.get(Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)) & 255); // somebody has put it into a bin
    const broad = b.w > 1.1 && !s.equine && b.hot <= 0.1 && b.wet <= 0.25 ? (this.wit?.step ?? 0) : 0, y0 = b.y, stood = b.onGround; // the big ones do not hop, they step up
    if (hop && b.onGround && !broad) b.vy = Math.max(b.vy, 0.42);
    speed *= this.haste;
    travel(this.ways, b, { wx, wz, speed: (0.1 * speed) / 4.317, air: 0.02 * Math.min(1.2, speed / 4.317), jump: (hop && !broad) || (this.swims && !s.sinks), sneak: false, step: broad || 0.6, drift: this.has('drift') > 0 || this.kind === 'hen' });
    if ((broad || this.person) && stood && b.onGround && Math.abs(b.y - y0) > 0.2) this.sag -= b.y - y0;
    if (this.kind === 'hen' && b.vy < -0.15) b.vy = -0.15 - 0.02 * Math.sin(g.tick * 0.9); // beats its wings for all they are worth
    if (this.wings && b.fallen > 1.2 && b.vy < -0.2) b.vy += (-0.2 - b.vy) * 0.3; // glides down
  }

  // ------------------------------------------------------------ under a saddle

  /** Metres per second at full speed with somebody on its back. */
  get top() { return this.spec.equine ? 7 + (6 * this.gift[0]) / 255 : (this.spec.top ?? 4.4) * (this.wit?.pep ?? 1); }
  /** Metres a tick on its wings, with somebody on its back. */
  get soaring() { return ((11 + (5 * this.gift[0]) / 255) / 20) * this.haste; }
  /** One tick of doing what the rider wants. */
  drive(s: Steer | null) {
    const g = this.game, b = this.body, f = s ? (s.forward > 0 ? Math.min(1, s.forward) : s.forward * 0.35) : 0, side = s ? s.strafe * 0.4 : 0, wish = Math.min(1, Math.hypot(f, side));
    this.halt();
    if (!this.wit || this.spec.equine) this.graze = this.grazing = 0;
    if (this.wit?.drive(s)) return;
    if (s) this.yaw += clamp(angleDelta(this.yaw, s.yaw + Math.PI), -0.3, 0.3);
    // it takes a few steps to reach a gallop
    this.urge = wish < 0.01 ? this.urge * 0.7 : this.urge + (wish - this.urge) * (wish > this.urge ? 0.1 : 0.3);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), l = wish || 1, deep = b.wet > 0.4, v = this.top * this.urge * this.haste * (deep ? 0.6 : 1);
    if (s?.leap && b.onGround && !deep && !this.wit?.bound(s.leap)) {
      const k = s.leap >= 0.9 ? 1 : 0.4 + (0.4 * s.leap) / 0.9;
      b.vy = Math.max(b.vy, (this.spec.equine ? 0.52 + (this.kind === 'donkey' ? 0 : (0.4 * this.gift[1]) / 255) : 0.46) * k + 0.1 * this.has('leap'));
      if (f > 0) { b.vx += sin * 0.12 * k; b.vz += cos * 0.12 * k; }
      g.audio.step(B.BLOCKS[g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) & 255]!.sound, b.x, b.y, b.z, 0.5);
    }
    const y0 = b.y, stood = b.onGround;
    travel(this.ways, b, { wx: wish ? (sin * f - cos * side) / l : 0, wz: wish ? (cos * f + sin * side) / l : 0, speed: (0.1 * v) / 4.317, air: (v / 20) * 0.09, jump: this.swims || b.hot > 0.1, sneak: false, step: this.wit?.step ?? 1.1, drift: this.has('drift') > 0 });
    if (stood && b.onGround && Math.abs(b.y - y0) > 0.2) this.sag -= b.y - y0;
  }
  /** A proud one that knows no rider yet tries to get rid of them, until it gives in. */
  private balk(who: Person): number {
    const g = this.game, r = g.rng, b = this.body, rears = !!this.spec.equine;
    if (this.owner !== null && !this.spec.mount) return this.wit ? this.wit.live() : this.live(); // takes people along, but where to is its own affair
    this.fear = 0; this.foe = null; this.grazing = 0; this.graze = 0;
    if (this.owner !== null) { this.halt(); return 0; } // waits for a saddle
    if (!this.strike && r.chance(0.035)) { if (rears) this.begin(REAR); g.audio.voice(this.kind, 'alert', b.x, b.y + b.h, b.z, 1); }
    if (r.chance(1 / 45)) {
      if (r.range(0, 100) < this.temper) { this.befriend(who); return 0; }
      this.temper = Math.min(100, this.temper + 7);
      this.rider = null;
      if (!this.strike && rears) this.begin(REAR);
      who.shove(r.range(-0.25, 0.25), 0.3, r.range(-0.25, 0.25));
      g.audio.voice(this.kind, 'alert', b.x, b.y + b.h, b.z, 1);
      g.fx.smoke(b.x, b.y + b.h, b.z, 6);
      return 0;
    }
    if (this.arriving) this.wander(9);
    return this.spec.run * 0.7;
  }
  /** From now on it belongs to somebody. */
  befriend(who: Person) {
    const g = this.game, b = this.body;
    this.owner = who.name.toLowerCase();
    this.hp = this.full;
    this.appease();
    this.fear = this.truce = 0;
    this.stray = false;
    for (let i = 0; i < 4; i++) g.fx.fond(b.x, b.y + b.h, b.z);
    if (this.wit?.won(who)) return;
    if (this.kind !== 'wolf') { const { mount, loads, name } = this.spec; this.say('idle'); who.hear(`The ${name.toLowerCase()} trusts you now${mount ? '. Under a saddle it goes where you look' : ''}${loads ? `${mount ? ', and it carries a crate as well' : '. It carries a crate on its back'}` : ''}`); return; }
    // it sits down to wait for a word, unless there is somebody to be driven off first
    const threat = g.mobs.list.find((m) => m !== this && !m.dead && m.foe === who && m.anger > 0 && this.near(m.body) < 16);
    if (threat) { this.foe = threat; this.anger = 300; } else this.sits = true;
    who.hear('The wolf is your ally now. A left click or a tap tells it to stay or to come along');
  }
  /** Forgets whom it was after. */
  appease() { this.foe = null; this.anger = 0; this.prowling = false; this.halt(); }
  /** Raises its head and lets everybody know where it is. */
  private howl() { const b = this.body; this.say('howl'); if (!this.walking) this.watch(b.x + Math.sin(this.yaw) * 2, b.y + 4, b.z + Math.cos(this.yaw) * 2, 40); }

  private elements() {
    const g = this.game, b = this.body, s = this.spec;
    if (b.hot > 0.05 && g.tick % 10 === 0 && !s.fireproof) this.hurt(4, null, null, 0, { kind: 'fire' });
    if (b.hot > 0.05) this.ignite(160);
    if ((g.tick + this.id) % 10 === 0) this.drenched = g.skies.soaks(b);
    if (b.wet > 0.2 || this.drenched) this.fire = 0;
    if (s.burns && (g.tick + this.id) % 10 === 0 && !this.wit?.shaded && this.sunlit) this.scorch();
    this.burning = this.fire > 0;
    if (this.fire > 0 && --this.fire % 20 === 0) this.ail(1);
    this.brew();
    if (s.swims || s.sinks) return;
    if (b.wet <= b.h || g.tick % 40 || this.kind === 'cragling') return;
    const x = Math.floor(b.x), y = Math.floor(b.y + b.h - 0.1), z = Math.floor(b.z), over = g.get(x, y + 1, z) & 255;
    if (B.WET[g.get(x, y, z) & 255] && (B.WET[over] || B.SOLID[over])) this.hurt(1, null, null, 0); // with air right above the water it keeps its nose out of it, however small it is
  }

  /** The sun shines on it: above it there is nothing but air and glass, and there is no water around it and no rain. */
  get sunlit(): boolean { const g = this.game, b = this.body; return g.sunny && !realmOf(b.x) && b.wet < 0.2 && !this.drenched && g.world.lightAt(Math.floor(b.x), Math.floor(b.y + b.h), Math.floor(b.z)).sky >= 15; }
  /** The sun sets fire to it, and feeds that fire for as long as it stands there. */
  private scorch() {
    const g = this.game, b = this.body;
    if (this.fire) { if (this.fire <= 100) this.fire += 60; return; }
    if (this.has('fireproof') || g.rng.chance(0.5)) return; // not all of them in the same moment
    this.fire = 160;
    g.audio.play('ember', b.x, b.y + b.h * 0.6, b.z, 0.35);
    g.fx.smoke(b.x, b.y + b.h, b.z, 3);
  }

  // ------------------------------------------------------------ peaceful creatures

  live(): number {
    const g = this.game, r = g.rng, b = this.body, s = this.spec, p = g.nearest(b), pb = p.body, seen = !p.dead && this.near(pb) < 24, wolf = this.kind === 'wolf';
    if (this.nap?.left && (this.foe || this.fear)) this.nap.end();
    if (wolf && this.owner === null) this.stalk();
    if (wolf && !this.foe) this.scent();
    if (this.foe && this.anger) { // a shagbrow does not forget at once
      const foe = this.foe, f = foe.body;
      if (foe.dead || (!(foe instanceof Mob) && foe.creative)) { this.appease(); return 0; }
      if (wolf) return this.chase(foe);
      this.watch(f.x, f.y + 1, f.z);
      if (!this.walking || (g.tick + ((this.seed * 20) | 0)) % 15 === 0) this.go(f.x, f.y, f.z);
      if (this.near(f) < b.w / 2 + f.w / 2 + 0.7 && !this.cooldown) { this.begin(10); this.cooldown = 24; }
      return s.run;
    }
    if (this.fear) { if (this.arriving) this.wander(12, { x: this.scareX, z: this.scareZ }); return s.run; }
    const master = wolf ? this.master : null;
    if (wolf) {
      if (this.sated) this.sated--;
      const treat = g.people.find((q) => !q.dead && (this.owner === null ? this.tempted(q) : q === master && this.near(q.body) < 8 && holds(q, (key) => s.likes.includes(key))));
      this.begs = !!treat;
      if (treat) this.watch(treat.body.x, treat.eyeY, treat.body.z);
      const { nap } = this;
      if (nap && (nap.sent ? !nap.lies() : nap.left && (treat || !nap.lies() || (master && this.near(master.body) > 9.5)))) nap.end();
      if (this.sits && b.wet < 0.3) { this.halt(); if (this.look <= 0 && !this.naps && r.chance(0.02)) { const to = master && this.near(master.body) < 12 ? master : null; if (to) this.watch(to.body.x, to.eyeY, to.body.z, r.int(40, 100)); } return 0; }
      if (treat && !this.love) {
        const to = treat.body, d = this.near(to);
        if (d < (this.owner === null ? 2.4 : 5)) { this.halt(); return 0; }
        if (this.owner === null) { if (!this.walking || (g.tick + ((this.seed * 20) | 0)) % 20 === 0) this.go(to.x, to.y, to.z, 260); return s.walk * 1.5; } // it comes for the bone
      }
    }
    const rope = g.tethers.of(this);
    if (rope) { // led by a rope, or tied up: keeps close to the other end
      const to = g.tethers.place(rope.a === this ? rope.b : rope.a), d = this.near(to);
      if (d > 3.6 || (this.walking && d > 2.6 && this.heeling)) { this.heeling = true; if (!this.walking || (g.tick + ((this.seed * 20) | 0)) % 12 === 0) this.go(to.x, to.y - 0.8, to.z, 260); return d > 6 ? s.run : Math.max(s.walk * 2, 3); }
      if (this.heeling) { this.heeling = false; this.halt(); }
    }
    if (this.sits && this.owner !== null && !wolf) { // a horse waits where it was told to, and has a bite of grass meanwhile
      if (this.grazing > 0) return this.munch();
      this.halt();
      if (s.grazes && r.chance(0.0022) && this.pasture()) this.grazing = 46;
      if (this.look <= 0 && r.chance(0.02)) { if (seen && this.near(pb) < 8) this.watch(pb.x, p.eyeY, pb.z, r.int(30, 80)); else this.watch(b.x + r.range(-5, 5), b.y + r.range(0, 1.4), b.z + r.range(-5, 5), r.int(20, 60)); }
      return 0;
    }
    if (this.kind === 'puffcap') { const v = this.marvel(!rope); if (v >= 0) return v; }
    const shy = this.kind === 'lopkin' || this.kind === 'cindertail', lure = wolf || rope ? undefined : g.people.find((q) => !q.dead && holds(q, (key) => this.craves(key)) && this.near(q.body) < 10);
    if (shy && seen && !lure && !this.love && !p.sneaking && !p.creative && this.near(pb) < 5.5 && this.grow === 0) { this.scareX = pb.x; this.scareZ = pb.z; this.fear = 45; this.halt(); return s.run; }
    if (this.grazing > 0) return this.munch();
    if (this.love) {
      const mate = g.mobs.list.find((m) => m !== this && this.suits(m) && m.love > 0 && !m.dead && !m.rider && this.near(m.body) < 9);
      if (mate) {
        this.watch(mate.body.x, mate.body.y + mate.body.h, mate.body.z);
        if (this.near(mate.body) < b.w + 0.9) { if (this.love < 560) this.breed(mate); this.halt(); return 0; }
        if (!this.walking || g.tick % 20 === 0) this.go(mate.body.x, mate.body.y, mate.body.z, 260);
        return s.walk * 1.6;
      }
    }
    if (lure) {
      const to = lure.body;
      this.watch(to.x, lure.eyeY, to.z);
      if (this.near(to) < 2.3) { this.halt(); return 0; }
      if (!this.walking || (g.tick + ((this.seed * 20) | 0)) % 20 === 0) this.go(to.x, to.y, to.z, 260);
      return s.walk * 1.7;
    }
    if (wolf && this.owner !== null && !rope && !this.love) { // it has a basket of its own, as long as its human stays around
      const nap = this.rests;
      if (master && this.near(master.body) > 9) nap.end(); else { const v = nap.seek(master?.asleep); if (v >= 0) return v; }
    }
    if (master && !master.dead && !rope) { // a tame wolf stays with its human
      const to = master.body, d = this.near(to);
      if (d > 13 && this.rejoin(master)) return 0;
      const enters = d <= 5.5 && this.enters(master);
      if (enters || d > 5.5 || (this.walking && this.heeling && d > 2.6)) {
        this.heeling = true;
        if (!enters && (!this.walking || (g.tick + ((this.seed * 20) | 0)) % 10 === 0)) this.go(to.x, to.y, to.z, 400);
        return d > 8 ? s.run * 1.2 : s.run * 0.7;
      }
      if (this.heeling) { this.heeling = false; this.halt(); }
    }
    if (wolf && this.prowls && !this.cooldown && !this.sated && r.chance(0.002)) { // wild ones go hunting together
      const prey = g.mobs.list.find((m) => PREY.has(m.kind) && !m.dead && this.near(m.body) < 14);
      if (prey) { for (const m of g.mobs.list) if (m.kind === 'wolf' && m.owner === null && !m.grow && !m.dead && !m.foe && this.near(m.body) < 12) { m.foe = prey; m.anger = 240; m.sated = 6000; } prey.scare(b.x, b.z, 100); }
    }
    if (this.kind === 'cindertail' && !this.grow && !this.cooldown) { // foxes will be foxes
      const prey = r.chance(0.02) ? g.mobs.list.find((m) => (m.kind === 'lopkin' || m.kind === 'hen') && !m.dead && this.near(m.body) < 12) : undefined;
      if (prey) { this.foe = prey; this.anger = 160; prey.scare(b.x, b.z, 80); }
    }
    if (this.strike > 0) { this.halt(); return 0; } // a cock stands still to crow
    const leaves = this.off > 0 || (this.stray && !g.isNight && !rope && (wolf || b.y > 60 || !!g.world.terrain?.flat)); // in a cave it is always night
    if (this.walking) return this.grow || leaves ? s.walk * 1.5 : s.walk;
    if (this.grow && r.chance(0.03)) { const mum = g.mobs.list.find((m) => m.kind === this.kind && !m.grow && !m.dead && this.near(m.body) < 12); if (mum && this.near(mum.body) > 3) { this.go(mum.body.x, mum.body.y, mum.body.z, 200); return s.walk * 1.5; } }
    if (this.pause > 0) this.pause--;
    else if (leaves) { this.wander(14, pb); this.pause = r.int(4, 30); } // back to the woods, or just somewhere else
    else if (r.chance(0.012)) { this.wander(rope || ((this.saddled || this.packs) && this.kind !== 'pig') ? 3 : 9); this.pause = r.int(20, 120); }
    else if (this.spec.grazes && r.chance(this.sheared ? 0.006 : 0.0022) && this.pasture()) this.grazing = 46;
    else if (this.kind === 'pig' && r.chance(0.003) && SOFT.has(g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) & 255)) this.grazing = 60; // rooting about
    else if (this.kind === 'hen' && b.onGround && r.chance(0.011)) this.grazing = r.int(36, 90); // scratches for seeds
    if (this.look <= 0 && r.chance(0.02)) { if (seen && this.near(pb) < 8) this.watch(pb.x, p.eyeY, pb.z, r.int(30, 80)); else this.watch(b.x + r.range(-5, 5), b.y + r.range(-0.4, 1.4), b.z + r.range(-5, 5), r.int(20, 60)); }
    return 0;
  }
  /**
   * Puffcaps mean no harm, they are only curious. One that notices somebody trots along behind them, and has a look at them from several
   * sides when they stand still. After ten seconds it has seen enough and goes somewhere else. Returns its speed, -1 with nobody on its mind.
   */
  private marvel(free: boolean): number {
    const g = this.game, r = g.rng, b = this.body, s = this.spec, beat = (g.tick + ((this.seed * 20) | 0)) % 10 === 0;
    if (this.sated) this.sated--;
    if (this.off) this.off--;
    if (!free) this.idol = null;
    else if (!this.idol && !this.sated && beat) {
      let best = Infinity;
      for (const q of g.people) { const d = this.near(q.body); if (d < best && !q.dead && d < (q.sneaking ? 7 : 15) && (d < 3 || clear(g.get, b.x, b.y + b.h * 0.85, b.z, q.body.x, q.eyeY, q.body.z))) { best = d; this.idol = q; } }
      if (this.idol) { this.wonder = r.int(190, 220); this.hops = 2; this.halt(); this.say('alert'); }
    }
    const who = this.idol, to = who?.body, d = to ? this.near(to) : 0;
    this.begs = !!who && d < 7;
    if (!who || !to) return -1;
    this.wonder -= d < 6 ? 1 : 0.5; // the way there does not count in full
    if (this.wonder <= 0 || d > 24 || who.dead || !g.people.includes(who)) { this.tire(); this.say('idle'); return -1; }
    this.watch(to.x, who.eyeY, to.z);
    if (d > 3.4 || (this.heeling && d > 2.7)) { // the farther behind, the faster, up to a sprint
      this.heeling = true;
      if (beat || (!this.walking && g.tick % 3 === 0)) this.go(to.x, to.y, to.z, 400);
      return clamp(1.2 + (d - 2.7) * 1.7, s.walk, 5.6);
    }
    if (this.heeling) { this.heeling = false; this.halt(); this.pause = r.int(20, 40); }
    if (this.hops && b.onGround && g.tick % 9 === 0) { this.hops--; b.vy = 0.2; }
    if (this.walking) return s.walk * 1.5;
    this.face(to.x, to.z, 0.25);
    if (this.pause > 0) { this.pause--; return 0; }
    // what do they look like from over there?
    for (let i = 0; i < 6 && !this.walking; i++) {
      const a = Math.atan2(b.x - to.x, b.z - to.z) + (r.chance(0.5) ? 1 : -1) * r.range(0.6, 1.3), x = Math.floor(to.x + Math.sin(a) * 2.8), z = Math.floor(to.z + Math.cos(a) * 2.8), Y = Math.floor(to.y + 0.1);
      if (Math.hypot(x + 0.5 - to.x, z + 0.5 - to.z) < 2.4) continue; // not too close
      for (const y of [Y, Y + 1, Y - 1]) if (standable(g.get, x, y, z, 0, Math.ceil(b.h)) === 0) { this.go(x, y, z, 160); break; }
    }
    this.pause = r.int(20, 50);
    if (r.chance(0.3)) this.hops = 1;
    return s.walk * 1.5;
  }
  /** It has seen enough of people for some minutes, and walks off. */
  private tire() { const r = this.game.rng; this.idol = null; this.begs = this.heeling = false; this.hops = this.pause = 0; this.off = r.int(220, 320); this.sated = this.off + r.int(1200, 2400); this.halt(); }
  /** Does it smell a bone in one of their hands? */
  private tempted(who: Person) { return this.near(who.body) < 8 && holds(who, (key) => key === 'bone'); }
  /** At night wild wolves take people for prey, though not while those hold out a bone. The first to notice somebody calls the pack. */
  private stalk() {
    const g = this.game, b = this.body, keen = this.prowls && !this.truce && !g.tethers.of(this);
    if (this.truce) this.truce--;
    if (this.prowling && (!keen || (this.foe && !(this.foe instanceof Mob) && this.tempted(this.foe)))) this.appease();
    if (!keen || (this.foe && !this.prowling) || (g.tick + ((this.seed * 20) | 0)) % 10) return;
    let prey: Person | null = null, best = Infinity;
    for (const q of g.people) {
      const d = this.near(q.body), k = q === this.foe ? d * 0.5 : d; // only somebody much closer draws it away
      if (k < best && !q.dead && !q.creative && !this.tempted(q) && d < (q === this.foe ? 32 : q.sneaking ? 9 : 18) && (d < 3 || clear(g.get, b.x, b.y + b.h * 0.85, b.z, q.body.x, q.eyeY, q.body.z))) { best = k; prey = q; }
    }
    if (!prey) return;
    if (!this.foe) { this.say('howl'); for (const m of g.mobs.list) if (m !== this && m.prowls && !m.truce && !m.foe && !m.dead && this.near(m.body) < 18 && !g.tethers.of(m)) m.rouse(prey); }
    this.rouse(prey);
  }
  private rouse(who: Person) { this.foe = who; this.anger = 200; this.prowling = true; }
  /** No wolf can resist a heap of bones that walks about, whether somebody has told it to or not. */
  private scent() {
    const g = this.game, b = this.body;
    if (this.sits || this.grow || this.fear || (g.tick + this.id) % 10 || g.tethers.of(this)) return;
    const prey = g.mobs.list.find((m) => BONY.has(m.kind) && !m.dead && !m.lost && this.near(m.body) < 14 && clear(g.get, b.x, b.y + b.h * 0.85, b.z, m.body.x, m.body.y + m.body.h * 0.8, m.body.z));
    if (prey) { this.foe = prey; this.anger = 200; }
  }
  /** A wolf goes for somebody: runs, leaps the last metres and bites. */
  private chase(foe: Mob | Person): number {
    const g = this.game, b = this.body, f = foe.body, reach = (b.w + f.w) / 2, flat = Math.hypot(f.x - b.x, f.z - b.z), level = Math.abs(f.y - b.y) < 1.6;
    this.begs = false;
    this.watch(f.x, f.y + f.h * 0.8, f.z);
    if (flat < reach + 0.75 && level) { if (!this.cooldown && !this.strike) { this.begin(10); this.cooldown = 24 + g.rng.int(0, 10); } }
    else if (level && flat > 2.4 && flat < 4.6 && b.onGround && g.rng.chance(0.05)) { const k = 0.34; b.vx = ((f.x - b.x) / flat) * k; b.vz = ((f.z - b.z) / flat) * k; b.vy = 0.34; }
    if (flat < reach + 0.4 && level) { this.halt(); this.face(f.x, f.z, 0.4); return 0; }
    if (!this.walking || (g.tick + ((this.seed * 30) | 0)) % (flat < 8 ? 8 : 20) === 0) this.go(f.x, f.y, f.z, flat < 14 ? 500 : 800);
    return this.spec.run;
  }
  private pasture(): boolean { const b = this.body, x = Math.floor(b.x + Math.sin(this.yaw) * b.w * 0.7), z = Math.floor(b.z + Math.cos(this.yaw) * b.w * 0.7), y = Math.floor(b.y + 0.1); return (this.game.get(x, y, z) & 255) === B.TALLGRASS || (this.game.get(x, y - 1, z) & 255) === B.TURF; }
  private munch(): number {
    const g = this.game, b = this.body;
    this.halt();
    this.grazing--;
    this.graze += ((this.grazing > 6 ? 1 : 0) - this.graze) * 0.22;
    if (this.kind === 'hen') { if (this.grazing <= 0) this.graze = 0; else if (this.grazing % 14 === 0 && this.grazing > 8 && !this.grow) g.fx.dust(b.x + Math.sin(this.yaw) * 0.3, b.y, b.z + Math.cos(this.yaw) * 0.3, g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.DIRT, 1); return 0; }
    if (this.grazing % 9 === 0 && this.grazing > 8) { const x = b.x + Math.sin(this.yaw) * b.w * 0.8, z = b.z + Math.cos(this.yaw) * b.w * 0.8; g.audio.step('grass', x, b.y, z, 0.25); g.fx.dust(x, b.y, z, B.TURF, 3); }
    if (this.grazing === 10) {
      const x = Math.floor(b.x + Math.sin(this.yaw) * b.w * 0.7), z = Math.floor(b.z + Math.cos(this.yaw) * b.w * 0.7), y = Math.floor(b.y + 0.1);
      if (!MOWS.has(this.kind)) { /* the others leave the grass where it is */ } else if ((g.get(x, y, z) & 255) === B.TALLGRASS) g.world.set(x, y, z, B.AIR); else if (this.kind === 'drumlin' && (g.get(x, y - 1, z) & 255) === B.TURF) g.world.set(x, y - 1, z, B.DIRT);
      if (this.kind === 'drumlin') this.sheared = false;
      if (this.grow) this.grow = Math.max(1, this.grow - 1200);
    }
    if (this.grazing <= 0) this.graze = 0;
    return 0;
  }
  /** Could the two of them have young? Horses and donkeys have mules. */
  private suits(m: Mob) { return m.kind === this.kind || (this.kind === 'horse' && m.kind === 'donkey') || (this.kind === 'donkey' && m.kind === 'horse'); }
  breed(mate: Mob) {
    const g = this.game, b = this.body;
    if (this.wit?.brood(mate)) { this.love = mate.love = 0; this.rest = mate.rest = 6000; g.fx.fond(b.x, b.y + b.h, b.z); g.things.shed(b.x, b.y + 0.4, b.z, g.rng.int(1, 7)); return; }
    const kid = new Mob(g, mate.kind === this.kind ? this.kind : 'mule', (b.x + mate.body.x) / 2, Math.max(b.y, mate.body.y), (b.z + mate.body.z) / 2, true);
    const r = g.rng, one = r.chance(0.5) ? this : mate;
    if (this.kind === 'drumlin') kid.dye = one.dye;
    if (kid.kind === this.kind) { kid.coat = one.coat; kid.poor = one.poor; }
    if (this.owner !== null) { kid.owner = this.owner; kid.collar = this.collar; }
    if (this.spec.proud) { const mean = (i: 0 | 1) => clamp(Math.round((this.gift[i] + mate.gift[i]) / 2 + r.range(-40, 48)), 0, 255); kid.gift = [this.spec.loads === 'strong' ? clamp(r.int(1, Math.max(this.gift[0], mate.gift[0])) + (r.chance(0.05) ? 1 : 0), 1, 5) : kid.kind === 'donkey' ? 17 : mean(0), mean(1)]; }
    kid.hp = kid.full;
    if (kid.mind && this.mind) kid.mind.home = this.mind.home ?? mate.mind!.home;
    g.mobs.list.push(kid);
    this.love = mate.love = 0;
    this.rest = mate.rest = 6000;
    g.fx.fond(kid.body.x, kid.body.y + 0.5, kid.body.z);
    if (this.kind === 'hen') kid.say('idle'); else if (!this.mind) g.audio.voice(this.kind, 'idle', b.x, b.y, b.z, 1.7);
    g.things.shed(kid.body.x, kid.body.y + 0.4, kid.body.z, g.rng.int(1, 7));
  }

  private scareX = 0;
  private scareZ = 0;
  get scared() { return { x: this.scareX, z: this.scareZ }; }
  scare(x: number, z: number, ticks: number) { if (this.kind === 'puffcap') this.tire(); this.scareX = x; this.scareZ = z; this.fear = Math.max(this.fear, ticks); this.halt(); }

  /** Appears next to its human when it cannot keep up. */
  rejoin(who: Person): boolean {
    const g = this.game, to = who.body, r = g.rng;
    if (!to.onGround || who.flying) return false;
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(to.x) + r.int(-3, 3), z = Math.floor(to.z) + r.int(-3, 3);
      if (Math.hypot(x + 0.5 - to.x, z + 0.5 - to.z) < 1.6) continue;
      for (let y = Math.floor(to.y) + 1; y >= Math.floor(to.y) - 1; y--) {
        if (standable(g.get, x, y, z, 0, 1) < 0 || !B.SOLID[g.get(x, y - 1, z) & 255]) continue;
        this.body.put(x + 0.5, y, z + 0.5);
        this.halt();
        return true;
      }
    }
    return false;
  }
  private heeling = false;
  /** Is somebody in another room: behind a wall, or on the other side of a doorway? Leaves do not count. */
  apart(who: Person): boolean {
    const { get } = this.game, b = this.body, f = who.body;
    return !clear((x, y, z) => { const v = get(x, y, z); return B.ajar(v) ? B.STONE : B.IS_LEAF[v & 255] ? 0 : v; }, b.x, b.y + b.h * 0.85, b.z, f.x, who.eyeY, f.z);
  }
  private inward = false;
  /** Its human is close by, but in another room. It goes in to them, or out; where there is no way, it waits until there is one. Returns whether it is under way. */
  enters(who: Person): boolean {
    const { game: g, body: b } = this, f = who.body, sill = (d: number) => B.ajar(g.get(Math.floor(b.x + d), Math.floor(b.y + 0.1), Math.floor(b.z))) || B.ajar(g.get(Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z + d)));
    if (this.near(f) < 1.5 || (!this.apart(who) && !(this.inward && (sill(0.8) || sill(-0.8))))) return (this.inward = false); // not on the doorstep
    if ((g.tick + this.id) % 10 === 0 || (this.inward && !this.walking)) {
      this.go(f.x, f.y, f.z, 400);
      if (this.vain) this.halt();
      this.inward = this.walking;
    }
    return this.inward;
  }

  /** What it would let somebody do who holds this. */
  accepts(s: Stack | null, who: Person): Deed | null {
    if (this.dead) return null;
    const own = this.wit?.accepts(s?.key ?? '', who);
    if (own !== undefined) return own;
    if (s && filled(this, s.key)) return 'fill';
    const key = s?.key ?? '', eats = this.spec.likes.includes(key), keen = this.grow > 0 || (!this.spec.barren && !this.love && !this.rest), hurt = this.hp < this.full - 0.01;
    if (key === 'shears') { if (this.kind === 'drumlin' && !this.sheared && !this.grow) return 'shear'; if ((this.saddled || this.packs) && !this.rider && !this.bears) return 'strip'; }
    if (this.kind === 'wolf') {
      if (this.owner === null) return key === 'bone' ? 'tame' : null;
      if (eats && (hurt || keen)) return hurt ? 'heal' : 'feed';
      if (!this.belongs(who)) return this.word(who);
      if (key === 'wolf_coat' && !this.saddled && !this.grow) return 'saddle';
      if (key === 'plate' && this.saddled) return 'give';
      const t = tint(key);
      return t >= 0 && t !== this.collar ? 'dye' : this.word(who);
    }
    const { mount, proud } = this.spec;
    if (mount || proud) {
      if (this.treat(key)) { if (hurt) return 'heal'; if (this.owner === null && !this.grow) return 'soothe'; if (this.grow) return 'feed'; }
      if (!this.grow && !this.rider && !this.bears) {
        if (mount && key === (this.spec.tack ?? 'saddle') && !this.saddled && (mount === 'any' || this.owner !== null)) return 'saddle';
        if (key === 'crate' && this.room && !this.packs && this.owner !== null) return 'load';
        if (who.sneaking && this.packs) return 'open';
        if (!s && who.sneaking && this.saddled) return 'strip';
        if (!(eats && keen) && !who.sneaking && (proud || this.saddled) && !this.game.rides.of(who)) return 'mount';
      }
    }
    return eats && keen ? 'feed' : null;
  }
  /** Right click, with or without something in hand. Returns true when it was accepted. */
  offer(s: Stack | null, who: Person): boolean {
    const g = this.game, b = this.body, what = this.accepts(s, who), key = s?.key ?? '', love = () => g.fx.fond(b.x, b.y + b.h, b.z), eat = () => g.audio.play('eat', b.x, b.y + b.h, b.z, 0.5);
    // the more a horse trusts people, the sooner it stays with whoever feeds it
    const treat = this.treat(key), trust = () => { this.temper = Math.min(100, this.temper + treat![1]); if (g.rng.range(0, 100) < this.temper) this.befriend(who); else { love(); who.hear(`The ${this.spec.name.toLowerCase()} trusts you a little more`); } };
    if (!what || what === 'open') return false;
    if (what === 'mount') return g.rides.mount(this.seat, who);
    const cost = costs(what, key);
    if (what !== 'shear' && cost && !who.creative) who.pay(cost);
    if (this.wit?.given(what, s, who)) return true;
    switch (what) {
      case 'tame':
        eat();
        if (g.rng.chance(1 / 3)) { this.befriend(who); return true; }
        this.appease();
        this.truce = TRUCE;
        g.fx.smoke(b.x, b.y + b.h, b.z, 6);
        who.hear('The wolf takes the bone, but it is still wary. Try another one');
        return true;
      case 'soothe': eat(); trust(); return true;
      case 'heal': this.hp = Math.min(this.full, this.hp + (treat ? treat[0] : key.startsWith('roast_') ? 8 : 4)); eat(); if (treat && this.owner === null && !this.grow) trust(); else love(); return true;
      case 'sit': return this.order(who);
      case 'pet':
        if (!this.fondled) this.halt(); // wherever it was going can wait
        this.friend = who;
        this.fondled = PETTED;
        g.fx.fond(b.x, b.y + b.h, b.z);
        if (g.tick >= this.hum) { this.hum = g.tick + (this.kind === 'wolf' ? 44 : 28); this.say('purr'); }
        return true;
      case 'dye': this.collar = tint(key); g.audio.dig('cloth', b.x, b.y + b.h, b.z); return true;
      case 'fill': g.audio.play('scoop', b.x, b.y + b.h * 0.5, b.z, 0.6); if (key === 'water_bucket') { this.lost = true; g.fx.splash(b.x, b.y + b.h, b.z, 0.3); } return true;
      case 'give': if (key === 'plate') { if (this.mail >= MAIL) return false; this.mail = Math.min(MAIL, this.mail + MEND); g.audio.play('equip', b.x, b.y + b.h, b.z, 0.6); return true; } break;
      case 'load': this.packs = Array<Slot>(this.room).fill(null); this.stray = false; g.audio.place('wood', b.x, b.y + b.h, b.z); return true;
      case 'saddle': this.saddled = true; this.mail = MAIL; this.stray = false; if (this.wit) this.wit.stays = true; g.audio.play('equip', b.x, b.y + b.h, b.z, 0.9); return true;
      case 'strip': if (this.saddled) { this.saddled = false; g.things.drop(b.x, b.y + b.h, b.z, { key: this.spec.tack ?? 'saddle', n: 1 }); } else this.unload(); g.audio.play(key ? 'shear' : 'equip', b.x, b.y + b.h, b.z, 0.8); return true;
    }
    this.sits = false; this.nap?.end();
    if (what === 'shear') {
      this.sheared = true;
      const k = g.rng.int(1, 3);
      for (let i = 0; i < k; i++) g.things.drop(b.x, b.y + 0.9, b.z, { key: `wool_${B.DYES[this.dye]![0]}`, n: 1 });
      g.audio.play('shear', b.x, b.y + 1, b.z, 0.8);
      g.fx.poof(b.x, b.y + 0.4, b.z, 0.4, 0.6, 0.85);
      who.pay('wear');
      return true;
    }
    if (this.grow) this.grow = Math.max(1, this.grow - GROW_UP / 10); else this.love = 600;
    love();
    eat();
    return true;
  }

  // ------------------------------------------------------------ craglings

  /** The person it is after, or else the one it might notice next. Somebody much closer draws it away. */
  private quarry(): Person {
    const close = this.game.nearest(this.body), foe = this.foe;
    return foe && !(foe instanceof Mob) && !foe.dead && !foe.creative && this.near(foe.body) < 40 && this.near(close.body) > this.near(foe.body) * 0.5 ? foe : close;
  }
  private hunt(): number {
    const g = this.game, r = g.rng, b = this.body, s = this.spec, p = this.quarry(), pb = p.body, d = this.near(pb), beat = (g.tick + ((this.seed * 20) | 0)) % 10 === 0;
    const sees = beat && !p.dead && !p.creative && d < (p.sneaking ? 9 : this.foe ? 32 : 18) && (d < 3 || clear(g.get, b.x, b.y + b.h * 0.85, b.z, pb.x, p.eyeY, pb.z));
    const dusky = g.dim > 3 || (!g.world.terrain?.flat && b.y < 58);
    if (sees && (dusky || this.anger)) {
      if (!this.foe) this.say('alert');
      this.foe = p;
      this.anger = Math.max(this.anger, 200);
    }
    if (this.foe && !dusky && this.anger <= 200 && r.chance(0.01)) this.appease(); // by day it lets go of them a few seconds later, unless it has just been struck
    if (this.foe && !(this.foe instanceof Mob) && (this.foe.dead || this.foe.creative)) { this.foe = null; this.anger = 0; }
    if (!this.foe || this.foe instanceof Mob) {
      if (this.walking) return s.walk;
      if (r.chance(0.012)) this.wander(10);
      if (this.look <= 0 && r.chance(0.02)) this.watch(b.x + r.range(-6, 6), b.y + r.range(0, 1.5), b.z + r.range(-6, 6), r.int(20, 60));
      return 0;
    }
    this.watch(pb.x, p.eyeY - 0.2, pb.z);
    const visible = this.anger > 188;
    if (visible && d < 15 && !this.cooldown && !this.strike) { this.begin(26); this.cooldown = r.int(48, 74); }
    if (this.strike > 0) { this.halt(); this.face(pb.x, pb.z, 0.3); return 0; }
    if (d < 4.5) { if (!this.walking) this.wander(8, { x: pb.x, z: pb.z }); return s.run; }
    if (visible && d < 11) { this.halt(); this.face(pb.x, pb.z, 0.2); return 0; }
    if (!this.walking || (g.tick + ((this.seed * 30) | 0)) % (d < 8 ? 8 : 20) === 0) this.go(pb.x, pb.y, pb.z, d < 14 ? 500 : 800);
    return s.run;
  }
  begin(ticks: number) { this.strike = 0.001; this.strikeLen = ticks; }
  /** The moment in the attack animation when it connects. */
  private land(was: number) {
    const g = this.game, b = this.body, at = this.kind === 'cragling' ? 0.62 : 0.4;
    if (this.wit) { if (was < this.wit.at && this.strike >= this.wit.at) this.wit.land(); return; }
    if (!(was < at && this.strike >= at) || !this.foe) return;
    const foe = this.foe, f = foe.body;
    if (this.kind === 'cragling') {
      const x = b.x + Math.sin(this.yaw) * 0.5, y = b.y + b.h + 0.35, z = b.z + Math.cos(this.yaw) * 0.5, dx = f.x + f.vx * 6 - x, dz = f.z + f.vz * 6 - z, d = Math.hypot(dx, dz), v = 1.05, time = Math.max(1, d / v), r = g.rng;
      g.things.shoot({ kind: 'stone', x, y, z, vx: dx / time + r.range(-0.035, 0.035), vy: (f.y + f.h * 0.6 - y) / time + 0.026 * time + r.range(-0.02, 0.02), vz: dz / time + r.range(-0.035, 0.035), by: this, damage: 4, keep: false });
      g.audio.play('throw', b.x, b.y + 2, b.z, 0.8);
      return;
    }
    if (Math.hypot(f.x - b.x, f.z - b.z) > b.w / 2 + f.w / 2 + 1 || Math.abs(f.y - b.y) > 1.9) return;
    const from: [number, number] = [b.x, b.z];
    g.audio.voice(this.kind, 'bite', b.x, b.y + b.h * 0.7, b.z, 1);
    const force = (n: number) => Math.max(0.5, n + 3 * this.has('might') - 4 * this.has('weak'));
    if (foe instanceof Mob) foe.hurt(force(this.kind === 'cindertail' ? 2 : 4), this, from, 0.3); else { foe.hurt(force(this.kind === 'shagbrow' ? 5 : 3), `a ${this.spec.name.toLowerCase()}`, { from, push: this.kind === 'shagbrow' ? 0.75 : 0.4 }); g.mobs.rally(foe, this); }
  }

  // ------------------------------------------------------------ harm

  has(e: EffectKey): number { return this.brews.get(e)?.level ?? 0; }
  /** How fast it is with all that in its blood, 1 = as always. */
  get haste(): number { const slow = this.has('slow'); return (1 + 0.2 * this.has('swift')) * (slow >= CRIPPLES ? 0.4 : slow ? 0.6 : 1); }
  /** Who struck it a moment ago. */
  get bane(): Person | null { return this.blame && this.blame.until > this.game.tick ? this.blame.by : null; }
  /** Stone does not burn. */
  ignite(ticks: number) { if (this.kind !== 'cragling' && !this.spec.fireproof && this.body.wet < 0.2 && !this.drenched && !this.has('fireproof')) this.fire = Math.max(this.fire, ticks); }
  /** Fire and venom gnaw at it, without staggering it. */
  private ail(amount: number) {
    if (this.dead) return;
    this.hp -= amount;
    this.hurtTime = Math.max(this.hurtTime, 4);
    if (this.hp <= 0) this.die(null); else this.say('hurt');
  }
  /** A brew takes hold, the full dose or a share of it. */
  dose({ effect: e, level, ticks }: Dose, share: number, by: Mob | Person | null) {
    if (this.dead) return;
    if (this.spec.undead && (e === 'venom' || e === 'renew' || e === 'blight')) return;
    const turned = this.spec.undead;
    if (turned ? e === 'harm' : e === 'mend') { this.hp = Math.min(this.full, this.hp + 4 * level * share); return; }
    if (turned ? e === 'mend' : e === 'harm') { this.hurtTime = 0; this.hurt(6 * level * share, by, by ? [by.body.x, by.body.z] : null, 0, { kind: 'magic' }); return; }
    if (this.wit?.hardy) return;
    if (EFFECT[e].bad && by && !(by instanceof Mob)) this.blame = { by, until: this.game.tick + ticks + 100, spoils: 0 };
    const left = Math.round(ticks * share);
    if (left >= 20) this.brews.set(e, { level, left });
    if (e === 'fireproof') this.fire = 0;
  }
  private brew() {
    const g = this.game, b = this.body;
    for (const [e, s] of this.brews) {
      if (e === 'renew' && s.left % (50 >> (s.level - 1)) === 0) this.hp = Math.min(this.full, this.hp + 1);
      if (e === 'venom' && s.left % (25 >> (s.level - 1)) === 0 && this.hp > 1) this.ail(Math.min(1, this.hp - 1));
      if (e === 'blight' && s.left % (40 >> (s.level - 1)) === 0) this.ail(1);
      if (e === 'lift') { b.vy += (0.045 * s.level - b.vy) * 0.2; b.fallen = 0; }
      if (s.left % 24 === 0) { const c = EFFECT[e].color; g.fx.sparkle(b.x, b.y + b.h * 0.6, b.z, 1, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]); }
      if (--s.left <= 0) this.brews.delete(e);
    }
  }

  hurt(amount: number, by: Mob | Person | null, from: [number, number] | null, push: number, { fire = 0, spoils = 0, slow = 0, kind }: Extra = {}): boolean {
    if (this.dead || (this.hurtTime > 4 && by)) return false;
    const g = this.game, b = this.body;
    if (this.wit) { const left = this.wit.ward(amount, by, kind); if (left <= 0 && amount > 0) return false; amount = left; }
    if (by && !(by instanceof Mob)) this.blame = { by, until: g.tick + 100 + fire, spoils };
    if (fire && (this.spec.burns || !(by instanceof Mob))) this.ignite(fire); // many zombies and skeletons are on fire in the morning, and nobody else is to burn because of that
    if (this.kind === 'wolf' && this.saddled && (by || kind === 'arrow' || kind === 'blast')) amount = this.mailed(amount);
    if (slow && !this.wit?.hardy) this.brews.set('slow', { level: CRIPPLES, left: slow });
    this.hp -= amount;
    this.hurtTime = 10;
    if (from) { const dx = b.x - from[0], dz = b.z - from[1], d = Math.hypot(dx, dz) || 1, give = this.spec.gives ?? 1, k = push * give; b.vx = b.vx * 0.5 + (dx / d) * k; b.vz = b.vz * 0.5 + (dz / d) * k; if (push > 0 && give > 0) b.vy = Math.min(0.4, b.vy * 0.5 + 0.34 * Math.min(1, give * 2)); }
    this.love = 0;
    if (!this.spec.boss) this.sits = false;
    this.nap?.end();
    if (by && !(by instanceof Mob)) g.mobs.rally(by, this);
    if (this.hp <= 0) { this.die(by); return true; }
    if (this.kind === 'hen') g.fx.feathers(b.x, b.y + b.h * 0.6, b.z, this.grow ? 1 : 3, PLUMES[this.coat & 3]!);
    if (this.wings) g.fx.feathers(b.x, b.y + b.h * 0.7, b.z, 3, 'hen');
    this.say('hurt');
    if (by && !this.wit?.struck(by)) {
      if (this.spec.hostile) { this.foe = by; this.anger = 300; }
      else if (this.mind) g.mobs.enrage(b.x, b.y, b.z, by, SWARM);
      else if (this.kind === 'wolf') {
        if (!(by instanceof Mob) && this.belongs(by)) return true; // forgives its human
        const turn = (m: Mob) => { m.foe = by; m.anger = 400; m.sits = m.naps = m.prowling = false; m.truce = 0; };
        if (!this.grow) turn(this);
        for (const m of g.mobs.list) if (m.kind === 'wolf' && m !== this && m !== by && m.owner === this.owner && !m.told && !m.grow && !m.dead && this.near(m.body) < 16) turn(m);
      }
      else if (this.kind === 'shagbrow' && !this.grow) { this.foe = by; this.anger = 220; for (const m of g.mobs.list) if (m.kind === 'shagbrow' && m !== this && !m.grow && this.near(m.body) < 10) { m.foe = by; m.anger = 160; } }
      else { this.scare(from?.[0] ?? b.x, from?.[1] ?? b.z, 100); for (const m of g.mobs.list) if (m.kind === this.kind && m !== this && this.near(m.body) < 8) m.scare(from?.[0] ?? b.x, from?.[1] ?? b.z, 60); }
    }
    return true;
  }
  private die(by: Mob | Person | null) {
    const g = this.game, b = this.body, r = g.rng, last = !by && this.blame && this.blame.until > g.tick ? this.blame.by : null, person = by && !(by instanceof Mob) ? by : last, spoils = person ? this.blame?.spoils ?? 0 : 0;
    this.dead = true;
    this.rider = null;
    this.halt();
    if (this.saddled) g.things.drop(b.x, b.y + 0.6, b.z, { key: this.spec.tack ?? 'saddle', n: 1 });
    this.unload();
    if (this.kind === 'hen' && !this.grow) g.fx.feathers(b.x, b.y + b.h * 0.6, b.z, 6, PLUMES[this.coat & 3]!);
    this.say('death');
    if ((!this.grow || this.spec.undead) && (person || !this.burning)) for (const [key, k] of this.spec.drops(this, r)) {
      const roast = this.fire > 0 && key.startsWith('raw_') && key !== 'raw_iron' && key !== 'raw_copper' ? smelted(key) : null, rare = key.startsWith('wool_') || (!k && (key.startsWith('raw_') || RARE.has(key))), n = k + (spoils && !rare ? r.int(0, spoils) : 0);
      if (n > 0) g.things.drop(b.x, b.y + 0.5, b.z, { key: roast ?? key, n });
    }
    if (person && (!this.grow || this.spec.undead)) g.things.shed(b.x, b.y + 0.4, b.z, this.spec.xp ?? (this.spec.hostile ? (this.grow ? 12 : 5) : r.int(1, 3)));
    if (this.held) { if (!this.wit?.props) g.things.drop(b.x, b.y + b.h * 0.6, b.z, { key: this.held, n: 1 }); this.held = null; }
    if (this.wit?.freight) { g.things.drop(b.x, b.y + b.h * 0.6, b.z, this.wit.freight); this.wit.freight = null; }
    if (this.on) { this.on.bears = null; this.on = null; }
    this.wit?.fell(by ?? last);
    if (person) g.hunted(person);
  }

  /** The crates fall off its back, with everything in them. */
  private unload() {
    const g = this.game, b = this.body;
    if (!this.packs) return;
    for (const s of [{ key: 'crate', n: 1 }, ...this.packs]) if (s) g.things.drop(b.x, b.y + b.h * 0.8, b.z, s);
    this.packs = null;
  }
  /** What the armour of a wolf lets through. It falls to pieces when it has had enough. */
  private mailed(harm: number): number {
    const g = this.game, b = this.body, left = Math.max(0, harm - this.mail);
    this.mail -= harm;
    g.audio.play('clank', b.x, b.y + 0.6, b.z, 0.5);
    if (this.mail > 0) return 0;
    this.mail = 0; this.saddled = false;
    g.audio.play('snap', b.x, b.y + 0.6, b.z, 1);
    this.master?.hear('The armour of your wolf fell to pieces');
    return left;
  }

  motion(alpha: number, now: number): Motion {
    const mix = (a: number, c: number) => a + (c - a) * alpha, b = this.body, { sunk } = this, deeds = this.doings.at(this.dead ? 1 : alpha), top = deeds?.[deeds.length - 1], act = top?.it ?? 'none', into = latest(deeds);
    return { stride: mix(this.stridePrev, this.stride), gait: mix(this.gaitPrev, this.gait), falls: this.spec.equine ? this.falls.map((f, i) => mix(this.fallsPrev[i]!, f)) : undefined, veer: mix(this.veerPrev, this.veer), side: mix(this.sidePrev, this.side), aloft: mix(this.aloftPrev, this.aloft), rise: this.rise, tilt: mix(this.tiltPrev, this.tilt), ...(this.wings ? { wings: this.wings.at(alpha) } : {}), time: now + this.seed * 100, headYaw: mix(this.headYawPrev, this.headYaw), headPitch: mix(this.headPitchPrev, this.headPitch), graze: mix(this.grazePrev, this.graze), strike: this.strike > 0 || this.strikePrev > 0 ? mix(this.strikePrev, this.strike) : 0, air: b.onGround || b.wet > 0.2 ? 0 : b.vy, swell: top ? top.far / FAR : mix(this.swellPrev, this.swell), sheared: this.sheared, dye: this.kind !== 'drumlin' ? this.dye - 1 : this.dye > 0 ? this.dye : -1, packed: !!this.packs, seed: this.seed, saddled: this.saddled, tame: this.owner !== null, collar: this.collar, mad: (this.kind === 'wolf' || this.spec.equine || !!this.wit) && this.mad, ire: mix(this.irePrev, this.ire), sit: mix(this.seatedPrev, this.seated), idle: mix(this.idlePrev, this.idle), seat: this.on ? ASTRIDE : sunk >= EDGE ? sunk : sunk / this.big, held: !!this.held, thing: this.held, act, into, since: top?.since ?? 0, level: top?.level ?? 0, deeds, grips: this.grips.at(this.dead ? 1 : alpha), gleam: this.prowls, beg: mix(this.begPrev, this.beg), bliss: this.bliss, mood: clamp(this.hp / this.full, 0, 1), nap: this.doze, fade: this.dead && this.spec.dying ? Math.min(1, (this.gone - 1 + alpha) / this.spec.dying) : 0, shut: this.dead || this.doze > 0.7 || this.bliss > 0.55 || (DOZES.has(this.kind) && (this.graze > 0.6 || (this.seated > 0.6 && !sunk && !top) || (into > 0.5 && SHUT.has(act)))) || (this.kind === 'dragon' && this.graze * this.seated > 0.6) };
  }
  save(): MobSave {
    const b = this.body, tied = this.game.tethers.tied(this);
    return { kind: this.kind, x: b.x, y: b.y, z: b.z, yaw: this.yaw, hp: this.hp, dye: this.dye, sheared: this.sheared, grow: this.grow, rest: this.rest, seed: this.seed,
      ...(this.kind in LOOKS || this.kind === 'hen' || this.spec.coats ? { look: this.coat } : {}), ...(this.egg ? { egg: this.egg } : {}), ...(this.laden ? { laden: true } : {}), ...(this.poor ? { poor: true } : {}), ...(this.mind && this.mind.home !== null ? { home: this.mind.home } : {}), ...(this.mind?.stung ? { stung: this.mind.stung } : {}), ...(this.owner !== null ? { owner: this.owner } : {}), ...(this.stray ? { stray: true } : {}), ...(this.sits || this.nap?.sent ? { sits: true } : {}), ...(this.saddled ? { saddled: true } : {}), ...(this.spec.proud || this.spec.equine ? { temper: this.temper, gift: this.gift } : {}), ...(this.packs ? { packs: this.packs } : {}), ...(this.mail ? { mail: this.mail } : {}), ...(this.nap?.lasts ? { nap: this.nap.lasts } : {}), ...(this.collar !== RUSSET ? { collar: this.collar } : {}), ...(tied ? { tied } : {}), ...(this.held ? { held: this.held } : {}), ...(this.wit ? this.thoughts() : {}) };
  }
  private thoughts(): Pick<MobSave, 'wit' | 'load'> { const w = this.wit!, own = w.save(); return { ...(own || w.stays ? { wit: { ...own, ...(w.stays ? { stays: 1 } : {}) } } : {}), ...(w.freight ? { load: w.freight } : {}) }; }
  /** Takes up its life where it was put away. */
  resume(s: MobSave) {
    this.yaw = this.yawPrev = this.trod = s.yaw; this.dye = s.dye; this.sheared = s.sheared; this.grow = s.grow; this.rest = s.rest;
    this.coat = s.look ?? this.coat; this.owner = typeof s.owner === 'string' ? s.owner : null; this.stray = !!s.stray; this.sits = !!s.sits; this.saddled = !!s.saddled; this.temper = s.temper ?? this.temper; this.collar = s.collar ?? RUSSET;
    if (s.gift) this.gift = [clamp(s.gift[0], 0, 255), clamp(s.gift[1], 0, 255)];
    if (Array.isArray(s.packs) && this.room) this.packs = Array.from({ length: this.room }, (_, i) => clean([s.packs![i] ?? null])[0]!);
    if (this.kind === 'wolf' && this.saddled) this.mail = clamp(s.mail ?? MAIL, 1, MAIL);
    if (this.sits && this.kind === 'wolf') this.graze = this.grazePrev = 1;
    if (this.sits && s.nap) this.rests.rest(Math.min(s.nap, 3000));
    this.egg = s.egg ?? this.egg; this.laden = !!s.laden; this.poor = !!s.poor;
    if (this.mind) { this.mind.home = s.home ?? null; this.mind.stung = s.stung ?? 0; }
    this.hp = s.hp;
    if (typeof s.held === 'string' && ITEMS.has(s.held)) this.held = s.held;
    if (s.load && this.wit) this.wit.freight = clean([s.load])[0]!;
    this.fit();
    if (s.wit && this.wit) { this.wit.resume(s.wit); if (s.wit.stays) this.wit.stays = true; }
  }
}

/** Those that lie down or sit down on the ground only to sleep, unless they have something to do there, and what else they close their eyes for. */
const DOZES = new Set<string>(['settler', 'pedlar', 'citizen']), SHUT = new Set<Act>(['doze', 'swoon', 'pray', 'count']);
/** What has to do with the water in front of them. */
const WATERY = new Set<Act>(['cast', 'fish', 'reel', 'skim', 'rinse', 'draw']);
/** People: their stride is counted in radians, a round of it for two steps. */
const STEPS = new Set<string>(['settler', 'pedlar', 'citizen', 'moonstruck']);
/** Those that bite off what grows there; and the ground on which most herds are at home. */
const MOWS = new Set<string>(['drumlin', 'shagbrow']), PASTURE = new Set<number>([B.TURF, B.LITTER, B.SNOWTURF, B.REDSAND, B.MOSS]);
/** What somebody looks like. Settlers wear what goes with their trade, whatever their face is. */
function figureOf(m: Mob): Body {
  if (m.kind === 'settler' && m.dye) return dressed(m.coat, tradeOf(m), m.poor);
  const kind = m.kind as BodyKey, looks = LOOKS[kind];
  return looks?.[m.guise % looks.length] ?? BODIES[kind];
}
const WAS: Beat = { m: null!, t: 0, since: 0, u: 0, n: 0, seed: 0, sit: 0, busy: 0, far: 0, level: 0 }, IS: Beat = { ...WAS };
const root = new THREE.Matrix4(), rot = new THREE.Matrix4(), place = new THREE.Matrix4(), vast = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
const dyeColor = (i: number): [number, number, number] | null => { const d = B.DYES[i]; return d ? [d[2], d[3], d[4]] : null; };

/** All creatures around the player: spawning, housekeeping and drawing. */
export class Mobs {
  list: Mob[] = [];
  /** Creatures of chunks that are not loaded right now. */
  private readonly asleep = new Map<number, MobSave[]>();
  private readonly settled = new Set<number>();
  /** Chunks that were settled before there were wolves, pigs and horses. */
  private readonly early = new Set<number>();
  /** And those from before there were hens. */
  private readonly late = new Set<number>();
  /** And those from before there were all the others. */
  private readonly recent = new Set<number>();
  protected readonly game: Stage;
  readonly comers: Comers;
  readonly doors: Doors;
  readonly haunts: Haunts;
  readonly raids: Raids;
  readonly giants: Giants;
  /** Where the shoulder of somebody is in the picture, which way they stand, and whether only mirrors and shadows show it. */
  carrier: ((who: Person) => { at: THREE.Vector3; yaw: number; hidden: boolean }) | null = null;
  constructor(game: Stage) { this.game = game; this.comers = new Comers(game, this); this.doors = new Doors(game); this.haunts = new Haunts(game); this.raids = new Raids(game, this); this.giants = new Giants(game, this); }

  add(kind: MobKey, x: number, y: number, z: number, young = false, coat = this.colour(kind, x, z), seed?: number): Mob { const m = new Mob(this.game, kind, x, y, z, young, seed); if (kind === 'drumlin') { const r = this.game.rng.next(); m.dye = r < 0.8 ? 0 : r < 0.88 ? 7 : r < 0.95 ? 1 : 2; } m.coat = coat; if (m.spec.sizes) { m.fit(); m.hp = m.full; } this.list.push(m); return m; }
  /** Wolves are pale where there is snow, and many of those that come at night are black. */
  colour(kind: MobKey, x: number, z: number, late = false): number {
    const r = this.game.rng, { coats } = SPECIES[kind], biome = kind === 'wolf' || coats ? habitat(this.game.world.biomeAt(Math.floor(x), Math.floor(z))) : 0;
    if (coats) return coats(r, biome);
    return kind === 'wolf' ? (r.chance(late ? 0.5 : 0.06) ? BLACK_WOLF : biome === Biome.Snowfield || biome === Biome.Alpine ? (r.chance(0.8) ? 2 : 0) : biome === Biome.Taiga ? (r.chance(0.8) ? 0 : 2) : r.chance(0.6) ? 1 : 0) : kind === 'pig' ? (r.chance(0.55) ? 0 : r.int(1, 2)) : kind === 'horse' ? r.int(0, HORSE_COATS - 1) : kind === 'hen' ? (r.chance(0.18) ? COCK : r.int(0, 2)) : 0;
  }

  tick() {
    const g = this.game, people = g.people, afoot = people.filter((p) => !p.flying && !g.rides.of(p));
    // far away the world stands still, except for whoever burns or has to in the sun, and whoever is on its way out of here: people see further than that
    const near = (m: Mob, far: number) => people.some((p) => Math.abs(m.body.x - p.body.x) < far && Math.abs(m.body.z - p.body.z) < far);
    const awake = this.list.filter((m) => near(m, m.spec.boss ? 300 : 96) || ((m.burning || (m.spec.burns && m.sunlit) || m.wit?.afield) && near(m, 128)));
    for (const m of awake) m.tick();
    // keep bodies from standing inside each other. Most of them are far apart, which shows without looking at them one by one
    const all = awake.length, X = new Float64Array(all), Z = new Float64Array(all), W = new Float64Array(all);
    awake.forEach(({ body: b, dead, spec }, i) => { X[i] = b.x; Z[i] = b.z; W[i] = dead || spec.flies ? NaN : b.w; }); // nothing is close to those
    for (let i = 0; i < all; i++) {
      const a = awake[i]!, ax = X[i]!, az = Z[i]!, aw = W[i]!;
      if (aw !== aw) continue;
      const push = (b: Mover, k: number) => { const dx = a.body.x - b.x, dz = a.body.z - b.z, r = (a.body.w + b.w) * 0.46, d = Math.hypot(dx, dz); if (d > 0.01 && d < r && Math.abs(a.body.y - b.y) < 1.4) { const f = ((r - d) / r) * 0.06, i = a.frozen ? 0 : f; a.body.vx += (dx / d) * i; a.body.vz += (dz / d) * i; b.vx -= (dx / d) * f * k; b.vz -= (dz / d) * f * k; } };
      for (let j = i + 1; j < all; j++) { const r = (aw + W[j]!) * 0.47; if (Math.abs(ax - X[j]!) < r && Math.abs(az - Z[j]!) < r) { const b = awake[j]!; push(b.body, b.frozen ? 0 : 1); } }
      for (const p of afoot) push(p.body, 0.35);
    }
    keepOff(awake);
    this.list = this.list.filter((m) => {
      if (m.dead) { const last = m.spec.dying ?? 20; if (m.gone === last - 2) g.fx.poof(m.body.x, m.body.y, m.body.z, m.body.w * 0.5, m.body.h * 0.6, 0.7); return m.gone < last; }
      if (m.body.y < -20 || m.lost || (g.peaceful && m.spec.hostile && !m.spec.boss && !m.wit?.stays)) return false;
      if (m.wit?.stays || (!m.spec.hostile && !((m.stray || m.spec.passing) && !g.tethers.of(m) && m.owner === null && !m.rider))) return true;
      if (m.spec.boss) return !this.giants.away(m);
      if (m.on || m.bears || m.wit?.afield) return g.distance(m.body.x, m.body.z) < 128; // a rider and what it rides stay together
      const d = g.distance3(m.body.x, m.body.y, m.body.z);
      if (m.kind === 'wolf' && !g.isNight) return d < 48 || !g.rng.chance(1 / 100); // trots off with the first light, and vanishes only far away
      if (m.burning) return d < 128; // comes to its end where everybody can see it
      return !(d > 128 || (d > 40 && g.rng.chance(1 / 500)));
    });
    this.doors.tick();
    this.raids.tick();
    this.giants.tick();
    this.comers.movers();
    for (const at of this.heads.splice(0)) raise(g, ...at);
    people.forEach((p, i) => { if ((g.tick + i) % 4 === 0) this.comers.tick(p); });
  }

  /** Tame wolves take sides: with their human, against whomever they strike and whoever strikes them. */
  rally(who: Person, foe: Mob | Person) {
    const g = this.game, name = who.name.toLowerCase();
    if (foe === who || (foe instanceof Mob && (foe.dead || foe.owner === name || foe.rider))) return;
    for (const m of this.list) if (m.kind === 'wolf' && m.owner === name && !m.told && !m.grow && !m.dead && Math.hypot(m.body.x - who.body.x, m.body.z - who.body.z) < 24 && !(g.tethers.of(m))) { m.foe = foe; m.anger = 300; }
  }

  /** Every bee around turns on somebody. They lose interest after half a minute. */
  enrage(x: number, y: number, z: number, foe: Mob | Person, reach: number) {
    const g = this.game;
    if (g.peaceful || (!(foe instanceof Mob) && foe.creative)) return;
    for (const m of this.list) if (m.mind && !m.dead && !m.mind.stung && !m.grow && m !== foe && Math.hypot(m.body.x - x, m.body.y - y, m.body.z - z) < reach) { m.foe = foe; m.anger = g.rng.int(400, 780); }
  }

  /** Somebody opens a chest or breaks what is made of gold: the brocks think that all of it is theirs. Those who only might have noticed must have `seen` it. */
  envy(p: Person, seen: boolean) {
    const g = this.game;
    if (g.peaceful || p.creative || p.dead) return;
    for (const m of this.list) if (m.kind === 'brock' && !m.dead && !m.grow && !m.held && m.foe !== p && m.near(p.body) < 16 && (!seen || m.wit!.sees(p))) { m.foe = p; m.anger = 600; m.say('alert'); }
  }

  /** Places where somebody has just put a head on top of something, to be looked at as soon as it is the creatures' turn. */
  private readonly heads: [number, number, number][] = [];
  crown(x: number, y: number, z: number) { this.heads.push([x, y, z]); }

  /** One turns into another where it stands, for as long as it lives. */
  become(m: Mob, kind: MobKey): Mob {
    const b = m.body, same = kind === 'settler' || m.kind === 'settler', k = this.add(kind, b.x, b.y, b.z, m.grow > 0, same ? m.coat : undefined, same ? m.seed : undefined);
    k.yaw = k.yawPrev = m.yaw; k.foe = m.foe; k.anger = m.anger; k.grow = m.grow; k.hp = Math.max(1, (m.hp / m.full) * k.full);
    k.poor = same && m.poor;
    if (same) k.dye = m.dye;
    if (same) { const own = m.wit?.save(); if (own) k.wit?.resume(own); } // remembers who it was
    if (m.wit?.stays && k.wit) k.wit.stays = true;
    k.body.vx = b.vx; k.body.vy = b.vy; k.body.vz = b.vz;
    m.lost = true;
    return k;
  }

  /** A chunk came into being: wake its creatures, or settle it for the first time. */
  arrive(c: Chunk) {
    const g = this.game, k = chunkKey(c.cx, c.cz), back = this.asleep.get(k);
    if (back) { this.asleep.delete(k); for (const s of back) { const m = this.wake(s); if (m && !m.spec.swims && m.kind !== 'settler') unearth(g.get, m.body); } }
    this.comers.lodge(c);
    const again = this.early.delete(k), anew = this.late.delete(k), fresh = this.recent.delete(k), only = again ? LATER : anew ? NEWEST : fresh ? LATEST : null;
    if (this.settled.has(k) && !only) return;
    this.settled.add(k);
    const r = g.rng;
    this.comers.settle(c, !only);
    if (!r.chance(0.26)) return;
    const x = c.cx * 32 + r.int(6, 25), z = c.cz * 32 + r.int(6, 25), who = FAUNA[habitat(g.world.biomeAt(x, z))];
    if (!who) return;
    const kind = this.comers.pick(who);
    if (only && !only.has(kind)) return;
    const herd = r.int(...(HERDS[kind] ?? [2, 5])), coat = this.colour(kind, x, z);
    for (let i = 0; i < herd; i++) {
      const px = x + r.int(-4, 4), pz = z + r.int(-4, 4), y = g.world.topSolid(px, pz, false) + 1, under = g.get(px, y - 1, pz) & 255;
      if (y > 1 && (PASTURE.has(under) || HOMELY[kind]?.has(under)) && free(g.get, px + 0.5, y, pz + 0.5, SPECIES[kind].w, SPECIES[kind].h)) { const m = this.add(kind, px + 0.5, y, pz + 0.5, SPECIES[kind].likes.length > 0 && r.chance(0.12)); if (r.chance(0.6)) m.coat = coat; }
    }
  }
  /** Lets somebody live at a place that may not be there yet: then they wait for it to come into being. */
  lodge(kind: MobKey, x: number, y: number, z: number, young: boolean, coat: number, poor = false): Mob {
    const m = this.add(kind, x, y, z, young, coat), X = Math.floor(x), Z = Math.floor(z);
    m.poor = poor;
    if (this.game.world.loaded(X, Z)) return m;
    this.list.pop();
    const k = chunkKey(X >> 5, Z >> 5), l = this.asleep.get(k);
    if (l) l.push(m.save()); else this.asleep.set(k, [m.save()]);
    return m;
  }
  /** All of a kind whose land has been put away for now. */
  *dreams(kind: MobKey): Iterable<MobSave> { for (const l of this.asleep.values()) for (const s of l) if (s.kind === kind) yield s; }
  /** Is it still there when somebody comes back? */
  private kept(m: Mob) { return !!m.wit?.stays || (!m.spec.hostile && !((m.stray || m.spec.passing) && !this.game.tethers.of(m) && m.owner === null)); }
  /** A chunk is being put away together with whoever is in it. */
  leave(c: Chunk) {
    const k = chunkKey(c.cx, c.cz), stay: Mob[] = [];
    for (const m of this.list) {
      if (Math.floor(m.body.x) >> 5 !== c.cx || Math.floor(m.body.z) >> 5 !== c.cz) { stay.push(m); continue; }
      if (m.spec.boss && (m.dead || !m.wit?.stays)) { stay.push(m); continue; } // these come and go in their own way
      if (m.rider) { stay.push(m); continue; }
      if (!m.dead && this.kept(m)) { const l = this.asleep.get(k); if (l) l.push(m.save()); else this.asleep.set(k, [m.save()]); }
      this.haunts.drop(m);
    }
    this.list = stay;
  }
  /** The nearest of the giants somebody there has to do with: it is after them, or it has been hurt. */
  rival({ x, y, z }: { x: number; y: number; z: number }): Mob | null {
    let best = 192, who: Mob | null = null;
    for (const m of this.list) if (m.spec.boss && (m.mad || m.dead || m.hp < m.full - 0.5)) { const d = Math.hypot(m.body.x - x, m.body.y - y, m.body.z - z); if (d < best) { best = d; who = m; } }
    return who;
  }
  /** They leave this place all at once, for another one. */
  remove(l: readonly Mob[]) { const gone = new Set(l); for (const m of gone) this.haunts.drop(m); this.list = this.list.filter((m) => !gone.has(m)); }
  /** Somebody comes to a place that may not be there yet. */
  lay(s: MobSave) {
    const X = Math.floor(s.x), Z = Math.floor(s.z), k = chunkKey(X >> 5, Z >> 5), l = this.asleep.get(k);
    if (this.game.world.loaded(X, Z)) this.wake(s); else if (l) l.push(s); else this.asleep.set(k, [s]);
  }
  /** Puts somebody back into the world. */
  wake(s: MobSave): Mob | null {
    if (!SPECIES[s.kind]) return null;
    const m = new Mob(this.game, s.kind, s.x, s.y, s.z, s.grow > 0, typeof s.seed === 'number' ? s.seed : undefined);
    m.resume(s);
    this.list.push(m);
    if (s.tied) this.game.tethers.again(m, s.tied);
    return m;
  }

  /** Puts into their hands whatever they hold: a thing like any other. And around them whatever else they work with. */
  carry(f: FrameInfo, boxes: BoxRenderer, alpha: number) {
    for (const m of this.list) {
      const body = (m.held || m.busy) && !m.dead ? figureOf(m) : undefined, b = m.body, x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha, z = b.pz + (b.z - b.pz) * alpha;
      if (!body || Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > 48) continue;
      root.makeRotationY(m.yawPrev + angleDelta(m.yawPrev, m.yaw) * alpha).setPosition(x, y + m.sagPrev + (m.sag - m.sagPrev) * alpha, z).scale(vast.setScalar(m.big));
      handOver(boxes, body, m.motion(alpha, f.now), root, lightOn(this.game.world, x, y + b.h * 0.6, z, light), m.things);
      if (strung(body, root, m.strings)) m.strung = f.now;
    }
  }
  /** `fx` and `audio` show and play what everybody's computer works out for itself from the picture. In a game of several it is not passed on, or everybody would get it once from each of the others. */
  draw(f: FrameInfo, fur: FurRenderer, wings: Wings, alpha: number, fx: Fx = this.game.fx, audio: Noises = this.game.audio) {
    for (const m of this.list) {
      if (m.gone >= (m.spec.dying ?? 20) - 2) continue;
      const b = m.body, on = m.borne && this.carrier ? this.carrier(m.borne) : null, x = on ? on.at.x : b.px + (b.x - b.px) * alpha, y = on ? on.at.y : b.py + (b.y - b.py) * alpha, z = on ? on.at.z : b.pz + (b.z - b.pz) * alpha, d = Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z);
      if (d > (m.spec.boss ? 320 : m.spec.swims && m.spec.passing ? 60 : 110)) { m.knotted = -1; continue; }
      const k = m.big, yaw = on ? on.yaw : m.yawPrev + angleDelta(m.yawPrev, m.yaw) * alpha, { world } = this.game, h = y + b.h * 0.6, there = !!(m.aim && m.spec.swims) || fur.matters(x, h, z, m.spec.boss || m.wings ? 14 : Math.max(b.w, b.h) * 1.4 + 0.6); // the light of a lantern reaches further than whoever carries it
      if (m.kind === 'hen' || m.kind === 'bee') {
        if (!there || d > (m.kind === 'hen' ? 90 : 48)) { m.knotted = -1; continue; }
        fur.glowing = m.outlined || !!m.has('glowing');
        drawYard(m, f, fur, wings, x, y, z, yaw, d, alpha, lightOn(world, x, h, z, light));
        fur.glowing = false;
        continue;
      }
      const body = figureOf(m), motion = m.motion(alpha, f.now), full = plump(m.kind, motion.swell);
      root.makeRotationY(yaw).setPosition(x, y + m.sagPrev + (m.sag - m.sagPrev) * alpha + (1 - full) * b.h * 0.5, z);
      if (m.dead && !m.spec.dying) root.multiply(rot.makeRotationZ(Math.min(1, (m.gone + alpha) / 12) * 1.5));
      if (k * full !== 1) root.scale(vast.setScalar(k * full));
      if (m.spec.equine) this.clop(m, motion, x, y, z, yaw, d, fx, audio);
      if (m.wings) this.whoosh(m, m.wings, motion.wings!, x, y, z, d, audio);
      if (m.person) this.footfall(m, motion, x, y, z, d, audio);
      const works = !!motion.act && motion.act !== 'none' && !m.dead;
      if (!there) { m.knotted = -1; if (works) this.cue(m, body, motion, root, d, fx, audio, true); continue; } // but its steps, its wings and its work are heard
      const hurt = m.spec.boss ? (m.dead ? 0.16 + 0.16 * Math.sin(f.now * 11) : m.hurtTime > 0 ? 0.4 : 0) : m.hurtTime > 0 || m.dead ? 0.85 : 0;
      fur.glowing = m.outlined || !!m.has('glowing');
      drawBody(fur, body, motion, root, lightOn(world, x, h, z, light), k * full, hurt, 1, dyeColor, m, b.h, !!on?.hidden);
      plumage(wings, fur, body, motion, light, hurt, m, b.h);
      if (!on?.hidden) collar(fur, body, motion, m.worn, light, k * full, dyeColor, m, b.h, f.now);
      fur.glowing = false;
      knotOf(m.kind, body, m.knot);
      m.knotted = f.now;
      if (works) this.cue(m, body, motion, root, d, fx, audio);
      if (m.aim && m.spec.swims && !m.dead) this.beam(m, m.aim, fur, alpha, f.now);
    }
  }
  /** What comes out of the lantern of an anglerfish: a thread of light to whoever it stares at, and sparks that wind around it faster and faster. */
  private beam(m: Mob, who: Person, fur: FurRenderer, alpha: number, now: number) {
    const b = who.body, k = m.swellPrev + (m.swell - m.swellPrev) * alpha, from = m.knot, to = vast.set(b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha + b.h * 0.55, b.pz + (b.z - b.pz) * alpha), far = from.distanceTo(to), old = m.kind === 'great_angler', n = Math.min(26, Math.ceil(far * 2.2));
    if (far < 0.5 || far > 40) return;
    rot.lookAt(to, from, UP);
    const hot: [number, number, number] = old ? [0.9, 0.25 + 0.3 * k, 1] : [0.15 + 0.85 * k, 0.9, 1 - 0.45 * k], cold: [number, number, number] = old ? [0.35, 0.2, 1] : [0.1, 0.45, 1], thin = 0.012 + 0.016 * k;
    const put = (x: number, y: number, at: number, half: [number, number, number], c: [number, number, number], bright: number, seed: number) => { root.copy(rot).setPosition(from).multiply(place.makeTranslation(x, y, far * at)); fur.add(root, bare(half, c, { glow: bright, round: half[0] * 0.9 }), light, seed, 0, 1, 1, false, true); };
    put(0, 0, 0.5, [thin, thin, far / 2], hot, 3 + 7 * k, 0.5);
    for (let i = 0; i < n; i++) { const at = (i / n + now * 0.55) % 1, a = at * far * 2.6 - now * (5 + 9 * k) + (i % 2) * Math.PI, r = (0.05 + 0.06 * k) * Math.sin(Math.min(1, at * 6) * Math.PI / 2); put(Math.cos(a) * r, Math.sin(a) * r, at, [0.013, 0.013, 0.05 + 0.05 * k], i % 2 ? hot : cold, 3 + 5 * k, i / n); }
  }

  /** Feet are heard at the moment they come down in the picture, if somebody is close enough. */
  private footfall(m: Mob, mo: Motion, x: number, y: number, z: number, d: number, audio: Noises) {
    const from = m.drawn, g = this.game;
    m.drawn = mo.stride;
    if (d > 14 || m.dead || mo.sit > 0.5 || mo.aloft > 0.5 || mo.gait < 0.1 || !(mo.stride > from) || mo.stride - from > 2 || Math.floor(from / Math.PI) === Math.floor(mo.stride / Math.PI)) return;
    const under = g.get(Math.floor(x), Math.floor(y - 0.2), Math.floor(z));
    if (under & 255) audio.step(B.BLOCKS[under & 255]!.sound, x, y, z, 0.05 + 0.10 * mo.gait);
  }
  /** What people do is heard, and throws chips about, at the moment it happens in the picture. */
  private cue(m: Mob, body: Body, all: Motion, feet: THREE.Matrix4, d: number, fx: Fx, audio: Noises, unseen = false) {
    const last = all.deeds?.at(-1), mo = last ? during(all, last) : all, clip = CLIPS[mo.act!], from = m.cued, to = (m.cued = mo.since!);
    if (!clip?.cues || d > 40 || (clip.round && mo.into! < 0.5) || !(to > from) || to - from > 0.5) return;
    const a = frame(WAS, mo, clip, 0, from, mo.time - (to - from)), b = frame(IS, mo, clip, 0, to), { get } = this.game, sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    for (const [at, play] of clip.cues) {
      const when = typeof at === 'number' ? at : at(b);
      if (clip.round ? !(a.n + a.u < b.n + when && b.u >= when) : !(a.since < when && b.since >= when)) continue;
      if (unseen) { body.pose(mo, () => {}); unseen = false; } // nobody has worked out yet where the hands are
      const place = (side: number, up: number, ahead: number): [number, number, number] => { vast.set(side, up, ahead).applyMatrix4(feet); return [vast.x, vast.y, vast.z]; };
      const scene: Scene = { fx, audio, held: mo.thing ?? null, n: b.n, seed: m.seed, far: b.far, level: b.level, ahead: [sin, cos], at: place, hand: (i) => { const s = body.shape!, f = s.fists[i]!, c = s.chest; return place(s.at[0]! + c[0]! * f[0]! + c[3]! * f[1]! + c[6]! * f[2]!, s.at[1]! + c[1]! * f[0]! + c[4]! * f[1]! + c[7]! * f[2]!, s.at[2]! + c[2]! * f[0]! + c[5]! * f[1]! + c[8]! * f[2]!); }, voxel: (side, up, ahead) => get(...(place(side, up, ahead).map(Math.floor) as [number, number, number])) };
      play(scene);
    }
  }
  /** Large wings are heard on their way down. */
  private whoosh(m: Mob, w: Pinions, { open, beat, flap }: Spread, x: number, y: number, z: number, d: number, audio: Noises) {
    const from = w.heard - 0.3, to = beat - 0.3, loud = open * flap;
    w.heard = beat;
    if (d < 64 && !m.dead && to - from < 0.5 && Math.floor(to) !== Math.floor(from) && loud > 0.12) audio.play('beat', x, y + m.body.h, z, 0.16 + 0.5 * loud);
  }
  /** Hooves are heard at the moment they come down in the picture, and throw up some of what they tread on. */
  private clop(m: Mob, mo: Motion, x: number, y: number, z: number, yaw: number, d: number, fx: Fx, audio: Noises) {
    const g = this.game, from = m.drawn, was = m.timed, falls = mo.falls!, v = mo.gait * PACE, k = m.big, up = mo.aloft > 0.5, landed = m.flew && !up;
    m.drawn = mo.stride; m.timed = falls; m.flew = up;
    if (d > 48 || m.dead || up || !(Math.abs(mo.stride - from) < 0.5)) return;
    for (const i of landed ? [0, 3] : v > 0.35 ? beats(from, mo.stride, falls, v, was) : []) {
      const [side, fore] = print(i, v), px = x + (side * Math.cos(yaw) + fore * Math.sin(yaw)) * k, pz = z + (fore * Math.cos(yaw) - side * Math.sin(yaw)) * k, X = Math.floor(px), Z = Math.floor(pz);
      const cell = Math.floor(y + 0.1), wet = g.get(X, cell, Z);
      if (B.WET[wet & 255]) { // the leg parts the surface, unless all of it is under water
        const top = cell + fluidLevel(g.get, X, cell, Z, wet);
        if (top < cell + 1) { fx.splash(px, top, pz, 0.12 + 0.3 * mo.gait); audio.play('swim', px, top, pz, 0.12 + 0.25 * mo.gait); }
        continue;
      }
      const under = g.get(X, Math.floor(y - 0.2), Z);
      if (!(under & 255)) continue;
      audio.hoof(B.BLOCKS[under & 255]!.sound, px, y, pz, (landed ? 0.42 : 0.11 + 0.3 * Math.sqrt(mo.gait)) * k);
      if (d < 36 && (landed || v > 4.4)) fx.dust(px, y, pz, under, landed ? 4 : v > 8 ? 3 : 2);
    }
  }

  save(): { chunks: number[]; early?: number[]; late?: number[]; recent?: number[]; doors?: number[][]; grudges?: [string, number][]; giants?: Tale[]; homes?: number[]; lodged?: string[]; mobs: MobSave[]; asleep: [number, MobSave[]][] } { return { chunks: [...this.settled], doors: this.doors.save(), grudges: this.raids.save(), giants: this.giants.save(), homes: [...this.comers.homes], lodged: [...this.comers.lodgers], early: [...this.early], late: [...this.late], recent: [...this.recent], mobs: this.list.filter((m) => !m.dead && !m.lost && (this.kept(m) || (m.stray && !m.spec.hostile))).map((m) => m.save()), asleep: [...this.asleep] }; }
  restore(s: ReturnType<Mobs['save']>) {
    for (const k of s.chunks) this.settled.add(k);
    for (const k of s.early ?? s.chunks) this.early.add(k); // whoever was there before the newcomers has not met them yet
    for (const k of s.late ?? s.chunks) this.late.add(k);
    for (const k of s.recent ?? s.chunks) this.recent.add(k);
    this.doors.restore(s.doors);
    this.raids.restore(s.grudges);
    this.giants.restore(s.giants);
    for (const k of s.homes ?? []) this.comers.homes.add(k);
    for (const k of s.lodged ?? []) this.comers.lodgers.add(k);
    for (const [k, l] of s.asleep) this.asleep.set(k, l);
    for (const m of s.mobs) { const k = chunkKey(Math.floor(m.x) >> 5, Math.floor(m.z) >> 5), l = this.asleep.get(k); if (l) l.push(m); else this.asleep.set(k, [m]); }
  }
}
