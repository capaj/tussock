import { damp } from '../core/math.ts';
import { NETHER_PORTAL } from '../world/blocks.ts';
import { Biome } from '../world/gen/terrain.ts';
import { NETHER, realmOf } from '../world/realms.ts';
import type { World } from '../world/world.ts';
import type { Atmosphere } from './atmosphere.ts';

/** The haze in a part of the Nether: its colour as light, how much of it there is in a metre, and the light that is everywhere in it. */
interface Haze { color: readonly [number, number, number]; thick: number; deep: readonly [number, number, number] }
/** Red over the wastes and in the crimson woods, violet in the warped ones, a cold blue in the valleys of souls, and the grey of ashes in the deltas. */
const HAZE: Record<number, Haze> = {
  [Biome.Wastes]: { color: [0.046, 0.0062, 0.0040], thick: 0.0150, deep: [0.172, 0.100, 0.080] },
  [Biome.Crimson]: { color: [0.052, 0.0030, 0.0034], thick: 0.0170, deep: [0.150, 0.080, 0.072] },
  [Biome.Warped]: { color: [0.0180, 0.0052, 0.0240], thick: 0.0170, deep: [0.092, 0.098, 0.122] },
  [Biome.Souls]: { color: [0.0100, 0.0440, 0.0430], thick: 0.0190, deep: [0.082, 0.112, 0.118] },
  [Biome.Deltas]: { color: [0.0620, 0.0520, 0.0660], thick: 0.0230, deep: [0.168, 0.152, 0.162] },
};
/** For how long one has to stand in a nether portal until everything swims, and how long it takes to pass, in seconds. */
const DAZED = 4, CLEARS = 1;
/** Seconds that whoever has just arrived has to be out of the portal before it may take hold again: as long as it takes until it lets them back. */
const CLEAR_OF = 0.5;

/** What the air is like where the camera is, and what a portal does to the eyes of whoever stands in one. */
export class Airs {
  private readonly now = { color: [0, 0, 0] as [number, number, number], thick: 0, deep: [0, 0, 0] as [number, number, number] };
  private was = -1;
  /** 0..1, how far a portal has already taken hold. */
  daze = 0;
  /** Whoever has just come through one is left alone by it until they have stepped out. */
  private spent = false;
  /** For how many seconds they have been out of it by now. */
  private out = 0;
  /** It had already taken hold of them a moment ago. */
  private held = false;

  /** `home`: behind the title there is always the world with a sun. */
  update(dt: number, world: World, sky: Atmosphere, x: number, z: number, home: boolean) {
    const realm = home ? 0 : realmOf(x), leap = realm !== this.was;
    if (leap) { this.spent = true; this.out = 0; }
    this.was = realm;
    if (realm === NETHER) {
      const to = HAZE[world.biomeAt(Math.floor(x), Math.floor(z))] ?? HAZE[Biome.Wastes]!, { now } = this, go = (a: number, b: number) => (leap ? b : damp(a, b, 1.1, dt));
      for (let i = 0; i < 3; i++) { now.color[i] = go(now.color[i]!, to.color[i]!); now.deep[i] = go(now.deep[i]!, to.deep[i]!); }
      now.thick = go(now.thick, to.thick);
    }
    sky.enter(realm, this.now);
  }

  /** Somebody stands there with their feet, and their eyes this far above them. Returns whether a portal has just begun to draw them in. */
  stand(dt: number, world: World, x: number, y: number, z: number, eye: number): boolean {
    const at = (h: number) => (world.get(Math.floor(x), Math.floor(y + h), Math.floor(z)) & 255) === NETHER_PORTAL, there = at(0.1) || at(eye), inside = there && !this.spent, begins = inside && !this.held && this.daze <= 0.02;
    this.held = inside;
    // land that is still on its way has no portal in it either, and a server may send a new one a little later than that
    this.out = there || !world.loaded(Math.floor(x), Math.floor(z)) ? 0 : this.out + dt;
    if (this.out > CLEAR_OF) this.spent = false;
    this.daze = inside ? Math.min(1, this.daze + dt / DAZED) : Math.max(0, this.daze - dt / CLEARS);
    return begins;
  }
}
