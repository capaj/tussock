import type { MobKey } from '../entity/species.ts';
import * as B from '../world/blocks.ts';
import { HELIX_Y } from '../world/gen/helix/palette.ts';
import { pos, unX, unY, unZ } from './places.ts';
import type { Person, Stage } from './stage.ts';

/** All event identifiers available on Helix's Town. */
export type HelixEventId = 'tsunami' | 'meteor_shower' | 'tornado' | 'snowstorm' | 'shrink_grow' | 'bunker_lockdown' | 'zombie_apocalypse' | 'bank_heist' | 'hide_and_seek' | 'lucky_blocks' | 'rising_lava';

/** Static catalog entry describing a Helix's Town activity. */
export interface HelixEventDef {
  readonly id: HelixEventId;
  readonly name: string;
  readonly tagline: string;
  readonly accent: string;
  /** Duration in ticks (20 ticks = 1 second). */
  readonly duration: number;
  /** SVG path(s) inside a 0 0 24 24 viewBox. */
  readonly icon: string;
}

/** Quick in-event action button shown on the HUD / Events panel while an event is running. */
export interface HelixEventAction {
  readonly key: string;
  readonly label: string;
  readonly active?: boolean;
}

/** Optional client visual/audio hints attached to an active Helix event. */
export interface HelixEventFx {
  snow?: boolean;
  redSky?: boolean;
  blind?: boolean;
}

/** Serializable snapshot of the Helix Events state, shared across local UI and multiplayer clients. */
export interface HelixEventView {
  active: {
    id: HelixEventId;
    name: string;
    phase: string;
    banner: string;
    detail: string;
    ticksLeft: number;
    totalTicks: number;
    startedBy: string;
    accent: string;
    actions?: HelixEventAction[];
    fx?: HelixEventFx;
    /** Optional per-player body scale overrides keyed by lower-case player name. */
    scales?: Record<string, number>;
  } | null;
  dirtyBlocks: number;
}

export interface HelixEventResult {
  ok: boolean;
  reason?: string;
}

export type HelixEventOp = 'start' | 'stop' | 'act' | 'reset';

export const HELIX_EVENTS: readonly HelixEventDef[] = [
  {
    id: 'tsunami',
    name: 'Giant Tsunami',
    tagline: 'A towering wall of ocean water surges north from Pirate Bay across Helix’s Town.',
    accent: '#2e9ed6',
    duration: 840,
    icon: '<path d="M2 15.5c2.2-2.8 4.4-2.8 6.6 0s4.4 2.8 6.6 0 4.4-2.8 6.8 0v3.5H2z"/><path d="M2 10.5c2.6-3.6 5.6-4.4 8.2-1.8 1.4 1.4 2.8 1.8 4.5.9-1.2-3.4-4.8-5.6-8.9-4.7-1.6.4-2.9 1.2-3.8 2.4z"/>',
  },
  {
    id: 'meteor_shower',
    name: 'Falling Meteorites',
    tagline: 'Flaming meteors streak out of the sky and blast glowing craters across town.',
    accent: '#e85d2c',
    duration: 720,
    icon: '<path d="M19.8 3.2L11.5 11.5l1 1 8.3-8.3zM15 3.5l-5.5 5.5 1 1 5.5-5.5zM20.5 9l-5.5 5.5 1 1 5.5-5.5z"/><circle cx="7.5" cy="16.5" r="4.5"/>',
  },
  {
    id: 'tornado',
    name: 'Tornado Sweep',
    tagline: 'A roaring funnel cloud twists down Main Street, ripping debris and tossing outdoor players skyward.',
    accent: '#7f9ba8',
    duration: 780,
    icon: '<path d="M3 5h18v2.4H3zm2.2 4.2h13.6v2.3H5.2zm2.5 4.2h8.6v2.2H7.7zm2.3 4.2h4v2.1h-4z"/>',
  },
  {
    id: 'snowstorm',
    name: 'Extreme Snowstorm',
    tagline: 'A whiteout blizzard blankets town in snow and freezes anyone caught outdoors without warmth.',
    accent: '#8ed8f8',
    duration: 800,
    icon: '<path d="M11 2h2v20h-2zM2 11h20v2H2zM4.6 6l1.4-1.4 13.4 13.4-1.4 1.4zM18 4.6l1.4 1.4L6 19.4 4.6 18z"/>',
  },
  {
    id: 'shrink_grow',
    name: 'Shrink & Grow Ray',
    tagline: 'Shrink down tiny (0.4×) to sneak through 1-block gaps or grow into a 1.9× Giant towering over town!',
    accent: '#c068f0',
    duration: 1200,
    icon: '<path d="M4 10V4h6v2H7.4l4.1 4.1-1.4 1.4L6 7.4V10zm16 4v6h-6v-2h2.6l-4.1-4.1 1.4-1.4 4.1 4.1V14z"/>',
  },
  {
    id: 'bunker_lockdown',
    name: '24H Underwater Bunker',
    tagline: 'Lock everyone inside Helix’s Secret Coral Aquarium Bunker for a fast 24-hour survival challenge!',
    accent: '#28c4b8',
    duration: 960,
    icon: '<path d="M7 10V7a5 5 0 0110 0v3h2a1 1 0 011 1v9a1 1 0 01-1 1H5a1 1 0 01-1-1v-9a1 1 0 011-1zm2 0h6V7a3 3 0 00-6 0zm3 4a1.6 1.6 0 00-.8 3v1.5h1.6V17a1.6 1.6 0 00-.8-3z"/>',
  },
  {
    id: 'zombie_apocalypse',
    name: 'Zombie Apocalypse',
    tagline: 'Midnight falls over town as 3 escalating waves of zombies and undead march down Center Avenue!',
    accent: '#63a845',
    duration: 1000,
    icon: '<path d="M12 2a8 8 0 00-8 8c0 3.1 1.7 5.7 4 7v3h8v-3c2.3-1.3 4-3.9 4-7a8 8 0 00-8-8zm-3.2 9.5a1.7 1.7 0 110-3.4 1.7 1.7 0 010 3.4zm6.4 0a1.7 1.7 0 110-3.4 1.7 1.7 0 010 3.4zM9.5 16h5v1.5h-5z"/>',
  },
  {
    id: 'bank_heist',
    name: 'Bank Heist & Jailbreak',
    tagline: 'Cops vs. Robbers! Raid the Gold Bank vault, escape to the Pirate Ship, or lock robbers in Police jail cells!',
    accent: '#e3b334',
    duration: 1600,
    icon: '<path d="M12 2L3 6.5v2h18v-2zm-7 8v7h3v-7zm5.5 0v7h3v-7zm5.5 0v7h3v-7zM2 19v2h20v-2z"/>',
  },
  {
    id: 'hide_and_seek',
    name: 'Town Hide & Seek',
    tagline: '30 seconds to hide across 25+ Helix Town landmarks (even Tiny!) before the Seeker hunts with hot/cold radar!',
    accent: '#49b87a',
    duration: 2000,
    icon: '<path d="M12 5C6.5 5 2.4 8.5 1 12c1.4 3.5 5.5 7 11 7s9.6-3.5 11-7c-1.4-3.5-5.5-7-11-7zm0 11a4 4 0 110-8 4 4 0 010 8zm0-6a2 2 0 100 4 2 2 0 000-4z"/>',
  },
  {
    id: 'lucky_blocks',
    name: 'Lucky Block Chaos',
    tagline: '24 golden Lucky Blocks line Helix’s avenues — smash them for jackpots, pegasus mounts, buffs, or wild traps!',
    accent: '#f0c428',
    duration: 1500,
    icon: '<path d="M4 4h16v16H4zm7 10.5v2h2v-2zm1-8.5a3.2 3.2 0 00-3.2 3.1h2a1.2 1.2 0 112.4 0c0 1.2-1.8 1.2-2.2 2.9h2c.3-.9 2.2-1.3 2.2-3A3.2 3.2 0 0012 6z"/>',
  },
  {
    id: 'rising_lava',
    name: 'Floor Is Lava',
    tagline: 'Molten lava steadily rises across Helix’s Town — climb the Villa roof, Rainbow Tower, Treehouse, or Skyscraper!',
    accent: '#ff5a1f',
    duration: 1100,
    icon: '<path d="M12.6 2.2c.6 3.5 5.4 6.2 5.4 11.1a6 6 0 01-12 0c0-2.7 1.3-4.6 2.6-6.1.2 1.7 1.1 2.7 2 3.1-.7-2.7.2-5.6 2-8.1zM4 20h16v2H4z"/>',
  },
];

const BY_ID = new Map<HelixEventId, HelixEventDef>(HELIX_EVENTS.map((e) => [e.id, e]));

interface FluidBox {
  x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; fluid: number;
}

interface ActiveRun {
  readonly def: HelixEventDef;
  readonly startedBy: string;
  elapsed: number;
  phase: string;
  banner: string;
  detail: string;
  fx?: HelixEventFx;
  actions?: HelixEventAction[];
  scales?: Record<string, number>;
  /** Arbitrary event-specific runtime scratch state. */
  data: Record<string, unknown>;
}

interface EventHandler {
  start(mgr: HelixEvents, run: ActiveRun, by: Person | null): void;
  tick(mgr: HelixEvents, run: ActiveRun): void;
  end(mgr: HelixEvents, run: ActiveRun, aborted: boolean): void;
  act?(mgr: HelixEvents, run: ActiveRun, action: string, by: Person | null): HelixEventResult;
  onBreak?(mgr: HelixEvents, run: ActiveRun, x: number, y: number, z: number, v: number, by: Person | null): void;
  /** Optional per-player customization for multiplayer HUD text / roles. */
  customize?(mgr: HelixEvents, run: ActiveRun, playerName: string): { detail?: string; fx?: HelixEventFx; actions?: HelixEventAction[] } | null;
}

const TSUNAMI_X0 = -88, TSUNAMI_X1 = 82;
const TSUNAMI_START_Z = 34, TSUNAMI_END_Z = -86;
const TSUNAMI_CREST = 9; // blocks above HELIX_Y
const TSUNAMI_FLOOD = 4; // settled flood depth above HELIX_Y

/** Natural above-ground water column on Helix's patio mini water-slide (preserved during tsunami drain). */
const isPatioSlideWater = (x: number, y: number, z: number) => x === -10 && z === -1 && y >= HELIX_Y + 1 && y <= HELIX_Y + 4;

const replaceableByFluid = (v: number): boolean => {
  const id = v & 255;
  return id === B.AIR || id === B.SNOW_LAYER || id === B.FLOWER || id === B.TALLGRASS || id === B.FERN;
};

const tsunamiHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'warning';
    run.banner = 'TSUNAMI WARNING!';
    run.detail = 'Giant wave building in Pirate Bay — climb to high ground!';
    run.data.frontZ = TSUNAMI_START_Z + 1;
    run.data.drainZ = TSUNAMI_END_Z - 1;
    run.data.minZReached = TSUNAMI_START_Z + 1;
    mgr.stage.weather.set('thunder', false);
    mgr.playAll('hornLow', 0.9);
    mgr.announce(`TSUNAMI WARNING! Triggered by ${run.startedBy} — get to high ground!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;

    if (t < 140) {
      // Warning phase (7 seconds)
      if (t === 45 || t === 95) mgr.playAll('hornLow', 0.85);
      if (t % 12 === 0) {
        for (let x = -40; x <= 40; x += 16) stage.fx.splash(x, HELIX_Y + 0.5, TSUNAMI_START_Z, 1.4);
      }
      const sec = Math.ceil((140 - t) / 20);
      run.detail = `Wave hits Pirate Bay shore in ${sec}s — climb Villa roof, Rainbow Tower or Skyscraper!`;
      return;
    }

    if (t < 380) {
      // Surging wave rolling North from Z=+34 to Z=-86
      run.phase = 'surging';
      run.banner = 'GIANT TSUNAMI!';
      const targetZ = Math.max(TSUNAMI_END_Z, TSUNAMI_START_Z - Math.floor((t - 140) / 2));
      let frontZ = run.data.frontZ as number;
      if (t === 140) {
        mgr.playAll('thunder', 0.9);
        mgr.announce('The Giant Tsunami has hit Helix’s Town!');
      }
      while (frontZ > targetZ) {
        frontZ--;
        run.data.frontZ = frontZ;
        if (frontZ < (run.data.minZReached as number)) run.data.minZReached = frontZ;
        // Raise towering crest at frontZ
        for (let x = TSUNAMI_X0; x <= TSUNAMI_X1; x++) {
          if (!stage.world.loaded(x, frontZ)) continue;
          const crestTop = HELIX_Y + TSUNAMI_CREST - (Math.abs((x * 7 + frontZ * 3) % 5) === 0 ? 0 : 1);
          for (let y = HELIX_Y; y <= crestTop; y++) {
            if (replaceableByFluid(stage.get(x, y, frontZ))) mgr.edit(x, y, frontZ, B.WATER);
          }
        }
        // Trim crest behind the wave down to settled flood height so a true wall of water rolls forward
        const tailZ = frontZ + 10;
        if (tailZ <= TSUNAMI_START_Z) {
          for (let x = TSUNAMI_X0; x <= TSUNAMI_X1; x++) {
            if (!stage.world.loaded(x, tailZ)) continue;
            for (let y = HELIX_Y + TSUNAMI_FLOOD + 1; y <= HELIX_Y + TSUNAMI_CREST; y++) {
              mgr.restoreBlock(x, y, tailZ);
            }
          }
        }
        // Foam spray & roar along the advancing wall
        if ((frontZ & 3) === 0) {
          for (const p of stage.people) {
            if (Math.abs(p.body.z - frontZ) < 48) {
              stage.fx.splash(p.body.x, HELIX_Y + TSUNAMI_CREST + 0.5, frontZ, 1.8);
              stage.audio.play('splash', p.body.x, HELIX_Y + 6, frontZ, 0.8);
            }
          }
        }
      }
      // Sweep players & mobs caught in the rolling wall northward!
      if (t % 2 === 0) {
        for (const p of stage.people) {
          if (p.dead || p.flying) continue;
          const b = p.body;
          if (b.x >= TSUNAMI_X0 - 4 && b.x <= TSUNAMI_X1 + 4 && b.z >= frontZ - 2 && b.z <= frontZ + 12 && b.y < HELIX_Y + TSUNAMI_CREST + 1) {
            const inWater = (stage.get(Math.floor(b.x), Math.floor(b.y + 0.5), Math.floor(b.z)) & 255) === B.WATER;
            if (inWater || b.z <= frontZ + 3) {
              p.shove(0, b.y < HELIX_Y + TSUNAMI_FLOOD ? 0.08 : 0.02, -0.26);
            }
          }
        }
        for (const m of stage.mobs.list) {
          if (m.dead) continue;
          const b = m.body;
          if (b.x >= TSUNAMI_X0 && b.x <= TSUNAMI_X1 && b.z >= frontZ - 2 && b.z <= frontZ + 10 && b.y < HELIX_Y + TSUNAMI_CREST) {
            b.vz -= 0.18;
            if (b.y < HELIX_Y + TSUNAMI_FLOOD) b.vy += 0.06;
          }
        }
      }
      run.detail = `Towering wave sweeping across Helix’s Town — climb above Y=${HELIX_Y + TSUNAMI_CREST + 1}!`;
      return;
    }

    if (t < 540) {
      // Peak flood settles to flood depth
      if (run.phase !== 'flooded') {
        run.phase = 'flooded';
        run.banner = 'TOWN FLOODED!';
        run.detail = 'Hold onto the rooftops — floodwaters will recede soon!';
        const minZ = run.data.minZReached as number;
        for (let z = minZ; z <= Math.min(TSUNAMI_START_Z, minZ + 12); z++) {
          for (let x = TSUNAMI_X0; x <= TSUNAMI_X1; x++) {
            if (!stage.world.loaded(x, z)) continue;
            for (let y = HELIX_Y + TSUNAMI_FLOOD + 1; y <= HELIX_Y + TSUNAMI_CREST; y++) mgr.restoreBlock(x, y, z);
          }
        }
      }
      return;
    }

    // Receding phase: drain smoothly north -> south
    if (run.phase !== 'receding') {
      run.phase = 'receding';
      run.banner = 'TSUNAMI RECEDING';
      run.detail = 'Floodwaters draining back into Pirate Bay...';
      run.data.drainZ = (run.data.minZReached as number) - 2;
      stage.weather.set('clear', false);
    }
    const progress = (t - 540) / (run.def.duration - 540);
    const targetDrain = Math.floor(TSUNAMI_END_Z - 2 + progress * (TSUNAMI_START_Z - TSUNAMI_END_Z + 6));
    let drainZ = run.data.drainZ as number;
    while (drainZ < targetDrain && drainZ <= TSUNAMI_START_Z + 4) {
      drainZ++;
      run.data.drainZ = drainZ;
      for (let x = TSUNAMI_X0 - 4; x <= TSUNAMI_X1 + 4; x++) {
        if (!stage.world.loaded(x, drainZ)) continue;
        for (let y = HELIX_Y + TSUNAMI_CREST + 1; y >= HELIX_Y; y--) {
          mgr.restoreBlock(x, y, drainZ);
          if (!isPatioSlideWater(x, y, drainZ) && (stage.get(x, y, drainZ) & 255) === B.WATER) {
            stage.world.set(x, y, drainZ, B.AIR);
          }
        }
      }
    }
  },

  end(mgr, run, aborted) {
    mgr.addFluidCleanup({
      x0: TSUNAMI_X0 - 8, x1: TSUNAMI_X1 + 8,
      y0: HELIX_Y, y1: HELIX_Y + TSUNAMI_CREST + 2,
      z0: TSUNAMI_END_Z - 8, z1: TSUNAMI_START_Z + 8,
      fluid: B.WATER,
    });
    mgr.restoreAll();
    mgr.stage.weather.set('clear', false);
    mgr.announce(aborted ? 'Tsunami stopped — Helix’s Town has been restored!' : 'The tsunami has receded — Helix’s Town is dry again!');
  },
};

interface Meteor {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  targetY: number;
}

const meteorShowerHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'warning';
    run.banner = 'METEOR SHOWER INCOMING!';
    run.detail = 'Take cover inside Helix’s Villa or the Secret Underwater Bunker!';
    run.fx = { redSky: true };
    run.data.meteors = [] as Meteor[];
    run.data.impacts = 0;
    mgr.stage.weather.set('thunder', false);
    mgr.playAll('hornLow', 0.85);
    mgr.announce(`METEOR SHOWER! Triggered by ${run.startedBy} — get under a solid roof!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    const meteors = run.data.meteors as Meteor[];

    if (t < 100) {
      if (t === 50) mgr.playAll('hornLow', 0.8);
      run.detail = `First meteorites strike in ${Math.ceil((100 - t) / 20)}s — seek shelter indoors!`;
      return;
    }

    if (t < 660) {
      if (run.phase !== 'active') {
        run.phase = 'active';
        run.banner = 'METEORITES FALLING!';
      }
      // Launch a new flaming meteorite every 24 ticks
      if ((t - 100) % 24 === 0) {
        const r = stage.rng;
        let tx = r.int(-72, 68), tz = r.int(-78, 22);
        const living = stage.people.filter((p) => !p.dead);
        if (living.length && r.chance(0.55)) {
          const p = living[r.int(0, living.length - 1)]!;
          tx = Math.max(-76, Math.min(72, Math.floor(p.body.x) + r.int(-20, 20)));
          tz = Math.max(-82, Math.min(26, Math.floor(p.body.z) + r.int(-20, 20)));
        }
        if (stage.world.loaded(tx, tz)) {
          const groundY = Math.max(HELIX_Y - 1, stage.world.topSolid(tx, tz, false));
          const steps = 16;
          const sx = tx + r.range(-12, 12), sz = tz + r.range(-12, 12), sy = groundY + 42;
          meteors.push({ x: sx, y: sy, z: sz, vx: (tx + 0.5 - sx) / steps, vy: (groundY + 0.5 - sy) / steps, vz: (tz + 0.5 - sz) / steps, targetY: groundY });
          stage.audio.play('fireball', tx + 0.5, groundY + 12, tz + 0.5, 0.9);
        }
      }
      run.detail = `Meteorites striking town (${run.data.impacts as number} impacts) — stay sheltered!`;
    } else if (run.phase !== 'ending') {
      run.phase = 'ending';
      run.banner = 'METEOR SHOWER CLEARING';
      run.detail = 'Skies clearing — repairing meteor craters soon...';
      stage.weather.set('clear', false);
    }

    // Advance active meteors & detonate on impact
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i]!;
      m.x += m.vx; m.y += m.vy; m.z += m.vz;
      stage.fx.burst(m.x, m.y, m.z, [1.0, 0.42, 0.08]);
      stage.fx.smoke(m.x, m.y + 0.4, m.z, 3, 1.3);
      if (m.y <= m.targetY + 0.6) {
        meteors.splice(i, 1);
        const cx = Math.floor(m.x), cy = Math.floor(m.targetY), cz = Math.floor(m.z);
        run.data.impacts = (run.data.impacts as number) + 1;
        // Blast shockwave (hurts outdoor players/mobs, blocked by roofs/walls!)
        stage.burst(cx + 0.5, cy + 1.0, cz + 0.5, 3.2, 'a falling meteorite', null);
        stage.fx.sparkle(cx + 0.5, cy + 1.2, cz + 0.5, 18, [1.5, 0.55, 0.12]);
        // Carve journaled glowing magma crater (restored cleanly on event end!)
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = -1; dy <= 2; dy++) {
          const d = Math.hypot(dx, dy * 1.1, dz);
          if (d > 2.3) continue;
          const bx = cx + dx, by = cy + dy, bz = cz + dz;
          if (by < HELIX_Y - 2) continue;
          const cur = stage.get(bx, by, bz) & 255;
          if (!Number.isFinite(B.BLOCKS[cur]?.hardness)) continue;
          if (d <= 1.2 && dy <= 0) mgr.edit(bx, by, bz, dy === -1 ? B.MAGMA : B.AIR);
          else if (dy === -1 && d <= 2.1) mgr.edit(bx, by, bz, B.SLATE);
          else if (dy >= 0) mgr.edit(bx, by, bz, B.AIR);
        }
        // Leave glowing meteor core rock at center
        if (cy >= HELIX_Y - 1) mgr.edit(cx, cy - 1, cz, B.MAGMA);
      }
    }
  },

  end(mgr, _run, aborted) {
    mgr.restoreAll();
    mgr.stage.weather.set('clear', false);
    mgr.announce(aborted ? 'Meteor shower stopped — craters repaired!' : 'The meteor shower ended — Helix’s Town has been repaired!');
  },
};

/** Returns true if a solid roof block sits overhead within 20 blocks (indoor/bunker shelter). */
function hasRoofOverhead(stage: Stage, x: number, y: number, z: number): boolean {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y) + 2;
  if (!stage.world.loaded(bx, bz)) return false;
  for (let h = 0; h <= 20 && by + h < 254; h++) {
    const id = stage.get(bx, by + h, bz) & 255;
    if (B.SOLID[id] || B.BLOCKS[id]?.kind === 'glass') return true;
  }
  return false;
}

const TORNADO_PATH: readonly [number, number][] = [
  [-15, 16],
  [-15, -4],
  [-17, -21],
  [-56, -18],
  [-32, -54],
  [22, -62],
];

const tornadoHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'warning';
    run.banner = 'TORNADO WARNING!';
    run.detail = 'Funnel cloud forming over Helix’s Town — get indoors or underground!';
    run.data.x = TORNADO_PATH[0]![0];
    run.data.z = TORNADO_PATH[0]![1];
    run.data.uprooted = 0;
    mgr.stage.weather.set('thunder', false);
    mgr.playAll('hornLow', 0.9);
    mgr.announce(`TORNADO WARNING! Triggered by ${run.startedBy} — stay away from the funnel!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;

    if (t < 80) {
      if (t === 40) mgr.playAll('hornLow', 0.8);
      run.detail = `Funnel touches down in ${Math.ceil((80 - t) / 20)}s — take cover under a solid roof!`;
      return;
    }

    if (t >= 740) {
      if (run.phase !== 'ending') {
        run.phase = 'ending';
        run.banner = 'TORNADO DISSIPATING';
        run.detail = 'Winds calming down — town rebuilding shortly...';
        stage.weather.set('clear', false);
      }
      return;
    }

    if (run.phase !== 'active') {
      run.phase = 'active';
      run.banner = 'TORNADO SWEEPING TOWN!';
      mgr.announce('The tornado has touched down along Center Avenue!');
    }

    // Interpolate funnel position along Helix's Town scenic route
    const progress = (t - 80) / (740 - 80);
    const segs = TORNADO_PATH.length - 1;
    const scaled = progress * segs;
    const idx = Math.min(segs - 1, Math.floor(scaled));
    const f = scaled - idx;
    const [x0, z0] = TORNADO_PATH[idx]!, [x1, z1] = TORNADO_PATH[idx + 1]!;
    const tx = x0 + (x1 - x0) * f + Math.sin(t * 0.11) * 2.2;
    const tz = z0 + (z1 - z0) * f + Math.cos(t * 0.09) * 2.2;
    run.data.x = tx;
    run.data.z = tz;
    run.detail = `Funnel at (${Math.round(tx)}, ${Math.round(tz)}) — stay indoors or get swept into the sky!`;

    // Render towering helical funnel cloud particles (smoke + debris dust)
    if (t % 2 === 0) {
      for (let dy = 1; dy <= 24; dy += 3) {
        const ang = t * 0.55 + dy * 0.45;
        const rad = 1.2 + dy * 0.22;
        const px = tx + Math.cos(ang) * rad;
        const pz = tz + Math.sin(ang) * rad;
        stage.fx.smoke(px, HELIX_Y + dy, pz, 2, 1.3 + dy * 0.04);
        if (dy <= 10) stage.fx.dust(px, HELIX_Y + dy, pz, B.DIRT, 2);
      }
    }
    if (t % 14 === 0) stage.audio.play('gust', tx, HELIX_Y + 6, tz, 0.95);

    // Rip up loose exposed outdoor surface blocks along the funnel path (journaled for restoration)
    if (t % 5 === 0) {
      const r = stage.rng;
      for (let tries = 0; tries < 3; tries++) {
        const bx = Math.floor(tx + r.range(-4.5, 4.5));
        const bz = Math.floor(tz + r.range(-4.5, 4.5));
        if (!stage.world.loaded(bx, bz)) continue;
        const by = stage.world.topSolid(bx, bz, false);
        if (by < HELIX_Y) continue;
        const v = stage.get(bx, by, bz), id = v & 255;
        if (!id || !Number.isFinite(B.BLOCKS[id]?.hardness) || id === B.WATER || id === B.MAGMA) continue;
        if (mgr.edit(bx, by, bz, B.AIR)) {
          run.data.uprooted = (run.data.uprooted as number) + 1;
          stage.fx.shatter(bx, by, bz, v);
        }
      }
    }

    // Swirl and lift unsheltered players & mobs caught near the vortex
    if (t % 2 === 0) {
      for (const p of stage.people) {
        if (p.dead || p.flying) continue;
        const b = p.body, dx = b.x - tx, dz = b.z - tz, d = Math.hypot(dx, dz);
        if (d > 14 || hasRoofOverhead(stage, b.x, b.y, b.z)) continue;
        const k = 1 - d / 14;
        const inv = 1 / Math.max(0.6, d);
        // Tangential swirl + gentle inward suction + strong upward updraft near core
        const vx = (-dz * inv * 0.24 - dx * inv * 0.14) * k;
        const vz = (dx * inv * 0.24 - dz * inv * 0.14) * k;
        const vy = (d < 6 ? 0.22 : 0.08) * k;
        p.shove(vx, vy, vz);
      }
      for (const m of stage.mobs.list) {
        if (m.dead) continue;
        const b = m.body, dx = b.x - tx, dz = b.z - tz, d = Math.hypot(dx, dz);
        if (d > 12 || hasRoofOverhead(stage, b.x, b.y, b.z)) continue;
        const k = 1 - d / 12, inv = 1 / Math.max(0.6, d);
        b.vx += (-dz * inv * 0.22 - dx * inv * 0.12) * k;
        b.vz += (dx * inv * 0.22 - dz * inv * 0.12) * k;
        b.vy += 0.16 * k;
      }
    }
  },

  end(mgr, _run, aborted) {
    mgr.restoreAll();
    mgr.stage.weather.set('clear', false);
    mgr.announce(aborted ? 'Tornado stopped — Helix’s Town has been restored!' : 'The tornado dissipated — Helix’s Town is back in one piece!');
  },
};

/** Returns true if a warm heat/light block (campfire, torch, lantern, kiln, magma, lamp) is nearby. */
function nearHeatSource(stage: Stage, x: number, y: number, z: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (!stage.world.loaded(cx + dx, cz + dz)) continue;
    for (let dy = -2; dy <= 3; dy++) {
      const id = stage.get(cx + dx, cy + dy, cz + dz) & 255;
      if (id === B.CAMPFIRE || id === B.TORCH || id === B.LANTERN || id === B.KILN || id === B.FORGE || id === B.SMOKER || id === B.MAGMA || id === B.GLOWSTONE || id === B.LAMP) return true;
    }
  }
  return false;
}

const snowstormHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'warning';
    run.banner = 'EXTREME SNOWSTORM!';
    run.detail = 'Blizzard hitting Helix’s Town — get indoors or stay beside a fire/lantern!';
    run.fx = { snow: true };
    run.data.snowPlaced = 0;
    run.data.freezes = 0;
    mgr.stage.weather.set('rain', true);
    mgr.playAll('gust', 0.9);
    mgr.announce(`EXTREME SNOWSTORM! Triggered by ${run.startedBy} — get warm indoors before you freeze!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;

    if (t < 60) {
      run.detail = `Deep freeze begins in ${Math.ceil((60 - t) / 20)}s — head inside Helix’s Villa or light a fire!`;
    } else if (t < 740) {
      if (run.phase !== 'active') {
        run.phase = 'active';
        run.banner = 'EXTREME FREEZE!';
      }
      run.detail = 'Whiteout blizzard — shelter under a roof or warm up near a campfire/lantern!';
    } else if (run.phase !== 'ending') {
      run.phase = 'ending';
      run.banner = 'BLIZZARD THAWING';
      run.detail = 'Storm easing — snow melting across Helix’s Town...';
      stage.weather.set('clear', false);
    }

    // Blanket exposed town streets, lawns & rooftops with snow layers every tick
    if (t < 700) {
      const r = stage.rng;
      for (let i = 0; i < 24; i++) {
        const bx = r.int(-84, 78), bz = r.int(-86, 26);
        if (!stage.world.loaded(bx, bz)) continue;
        const top = stage.world.topSolid(bx, bz, false);
        if (top < HELIX_Y - 1 || top > 140) continue;
        const under = stage.get(bx, top, bz) & 255;
        if (!B.SOLID[under] || under === B.ICE || under === B.WATER || under === B.MAGMA) continue;
        const above = stage.get(bx, top + 1, bz);
        if (above === B.AIR) {
          if (mgr.edit(bx, top + 1, bz, B.SNOW_LAYER)) run.data.snowPlaced = (run.data.snowPlaced as number) + 1;
        } else if ((above & 255) === B.SNOW_LAYER && (above >> 8) < 2) {
          mgr.edit(bx, top + 1, bz, B.voxel(B.SNOW_LAYER, (above >> 8) + 1));
        }
      }
    }

    // Periodic howling wind & frostbite damage to unsheltered outdoor players without a heat source
    if (t >= 60 && t < 740 && t % 50 === 0) {
      for (const p of stage.people) {
        if (p.dead || p.creative) continue;
        const b = p.body;
        if (hasRoofOverhead(stage, b.x, b.y, b.z) || nearHeatSource(stage, b.x, b.y, b.z)) continue;
        p.dose({ effect: 'slow', level: 1, ticks: 65 }, 1, 'Blizzard');
        if (p.hurt(1.5, 'the extreme snowstorm', { through: true })) {
          run.data.freezes = (run.data.freezes as number) + 1;
          p.hear('You are freezing! Get under a roof or beside a campfire/lantern!');
        }
        stage.fx.dust(b.x, b.y + 1.2, b.z, B.SNOW, 6);
      }
      if (t % 100 === 0) mgr.playAll('gust', 0.7);
    }
  },

  end(mgr, _run, aborted) {
    mgr.restoreAll();
    mgr.stage.weather.set('clear', false);
    mgr.announce(aborted ? 'Snowstorm stopped — Helix’s Town thawed!' : 'The blizzard passed — Helix’s Town is warm again!');
  },
};

const SCALE_MODES = { tiny: 0.4, normal: 1, giant: 1.9 } as const;

const shrinkGrowHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'active';
    run.banner = 'SHRINK & GROW RAY ACTIVE!';
    run.detail = 'Press H to switch between Tiny (0.4×), Normal (1×), and Giant (1.9×)!';
    const scales: Record<string, number> = {};
    for (const p of mgr.stage.people) {
      scales[p.name.toLowerCase()] = SCALE_MODES.tiny;
      mgr.stage.fx.sparkle(p.body.x, p.body.y + 0.9, p.body.z, 24, [1.2, 0.55, 1.5]);
    }
    run.scales = scales;
    mgr.playAll('level', 0.75);
    mgr.announce(`SHRINK & GROW RAY! Triggered by ${run.startedBy} — everyone shrunk tiny! Open Events (H) to toggle Tiny / Normal / Giant!`);
  },

  tick(mgr, run) {
    const scales = (run.scales ??= {});
    // Any newly arriving player defaults to Tiny during the ray event
    for (const p of mgr.stage.people) {
      const k = p.name.toLowerCase();
      if (scales[k] === undefined) {
        scales[k] = SCALE_MODES.tiny;
        mgr.stage.fx.sparkle(p.body.x, p.body.y + 0.9, p.body.z, 18, [1.2, 0.55, 1.5]);
      }
    }
  },

  act(mgr, run, action, by) {
    if (!(action in SCALE_MODES)) return { ok: false, reason: 'Unknown size mode' };
    const next = SCALE_MODES[action as keyof typeof SCALE_MODES];
    const scales = (run.scales ??= {});
    const targets = by ? [by] : [...mgr.stage.people];
    for (const p of targets) {
      scales[p.name.toLowerCase()] = next;
      mgr.stage.fx.sparkle(p.body.x, p.body.y + 0.8, p.body.z, 22, next < 1 ? [0.45, 1.25, 1.5] : next > 1 ? [1.5, 0.55, 1.25] : [1.2, 1.2, 1.2]);
      mgr.stage.audio.play('level', p.body.x, p.body.y + 1, p.body.z, 0.65, next < 1 ? 1.45 : next > 1 ? 0.68 : 1);
    }
    const label = action === 'tiny' ? 'Tiny (0.4×)' : action === 'giant' ? 'Giant (1.9×)' : 'Normal (1×)';
    if (by) by.hear(`Shrink & Grow Ray: switched to ${label}!`);
    return { ok: true };
  },

  customize(_mgr, run, playerName) {
    const s = run.scales?.[playerName.toLowerCase()] ?? SCALE_MODES.tiny;
    const mode = s < 0.8 ? 'tiny' : s > 1.2 ? 'giant' : 'normal';
    const label = mode === 'tiny' ? 'Tiny (0.4×)' : mode === 'giant' ? 'Giant (1.9×)' : 'Normal (1×)';
    return {
      detail: `Your size: ${label} — press H to switch Tiny / Normal / Giant!`,
      actions: [
        { key: 'tiny', label: 'Tiny (0.4×)', active: mode === 'tiny' },
        { key: 'normal', label: 'Normal (1×)', active: mode === 'normal' },
        { key: 'giant', label: 'Giant (1.9×)', active: mode === 'giant' },
      ],
    };
  },

  end(mgr, run, aborted) {
    run.scales = undefined;
    for (const p of mgr.stage.people) {
      mgr.stage.fx.sparkle(p.body.x, p.body.y + 0.9, p.body.z, 18, [1.1, 1.1, 1.3]);
    }
    mgr.playAll('level', 0.6);
    mgr.announce(aborted ? 'Shrink & Grow Ray turned off — everyone is back to normal size!' : 'Shrink & Grow Ray wore off — everyone is back to normal size!');
  },
};

const BUNKER_SPOT: readonly [number, number, number] = [0.5, 55.2, 8.0];
const AQUARIUM_SPOTS: readonly [number, number, number][] = [
  [-7.5, 57, 8],
  [7.5, 57, 8],
  [0.5, 57, 3.5],
  [-6.5, 58, 4.5],
  [6.5, 58, 4.5],
];

const bunkerLockdownHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'locked';
    run.banner = '24H UNDERWATER BUNKER — HOUR 1/24';
    run.detail = 'Sealed inside Helix’s Coral Aquarium Bunker! Survive all 24 hours!';
    run.actions = [{ key: 'enter', label: 'Teleport into Bunker' }];
    run.data.milestones = 0;

    // Seal ladder hatch on Helix's Villa floor and foyer doorway to the glass aquarium room
    mgr.edit(0, HELIX_Y - 1, 13, B.OBSIDIAN);
    mgr.edit(0, 55, 11, B.IRON_BLOCK);
    mgr.edit(0, 56, 11, B.IRON_BLOCK);

    // Teleport all living players inside the dry glass aquarium chamber
    mgr.stage.people.forEach((p, idx) => {
      if (p.dead) return;
      const offX = ((idx % 3) - 1) * 1.4;
      const offZ = (Math.floor(idx / 3) % 2) * 1.2;
      p.whisk(BUNKER_SPOT[0] + offX, BUNKER_SPOT[1], BUNKER_SPOT[2] + offZ);
    });

    // Populate surrounding underwater reef tank with glowing aquarium life
    const species = ['reef_fish', 'axolotl', 'glow_squid'] as const;
    AQUARIUM_SPOTS.forEach(([ax, ay, az], i) => {
      if (!mgr.stage.world.loaded(Math.floor(ax), Math.floor(az))) return;
      const m = mgr.stage.mobs.add(species[i % species.length]!, ax, ay, az);
      mgr.eventMobs.add(m.id);
    });

    mgr.playAll('hornLow', 0.8);
    mgr.announce(`24-HOUR UNDERWATER BUNKER! Started by ${run.startedBy} — the hatch is sealed until Hour 24!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    const hour = Math.min(24, Math.floor((t / run.def.duration) * 24) + 1);
    run.banner = `24H UNDERWATER BUNKER — HOUR ${hour}/24`;

    // Ambient aquarium bubbles outside the glass
    if (t % 14 === 0) {
      for (const [ax, ay, az] of AQUARIUM_SPOTS) stage.fx.bubbles(ax, ay, az, 4);
    }

    if (t === 160) {
      run.data.milestones = 1;
      run.detail = 'Hour 4 — Emergency snack crate dropped inside the bunker!';
      for (const [key, n] of [['apple', 3], ['bread', 3], ['roast_beef', 2]] as const) {
        stage.things.drop(0.5 + stage.rng.range(-1.5, 1.5), 56.5, 8 + stage.rng.range(-1.2, 1.2), { key, n });
      }
      stage.fx.sparkle(0.5, 56.2, 8, 22, [0.4, 1.4, 1.3]);
      mgr.playAll('level', 0.7);
      mgr.announce('HOUR 4: Supply drop arrived in the Underwater Bunker!');
    } else if (t === 320) {
      run.data.milestones = 2;
      run.detail = 'Hour 8 — Rare axolotls and glow squids swarm outside the glass!';
      for (const [ax, ay, az] of [[-7.5, 58, 6.5], [7.5, 58, 6.5]] as const) {
        if (!stage.world.loaded(Math.floor(ax), Math.floor(az))) continue;
        const m = stage.mobs.add('axolotl', ax, ay, az);
        mgr.eventMobs.add(m.id);
      }
      mgr.playAll('splash', 0.65);
      mgr.announce('HOUR 8: Rare aquarium visitors appeared outside the glass walls!');
    } else if (t === 480) {
      run.data.milestones = 3;
      run.detail = 'Hour 12 — MIDNIGHT POWER OUTAGE! Lights flickering!';
      for (const p of stage.people) if (!p.dead) p.dose({ effect: 'gloom', level: 1, ticks: 70 }, 1, 'Power Outage');
      mgr.playAll('thunderFar', 0.85);
      mgr.announce('HOUR 12: Midnight power outage in the bunker!');
    } else if (t === 640) {
      run.data.milestones = 4;
      run.detail = 'Hour 16 — Hull alarm! Water spraying through the seals!';
      stage.fx.splash(0.5, 57.5, 7.5, 1.6);
      stage.things.drop(0.5, 56.5, 8, { key: 'aurora_apple', n: 1 });
      mgr.playAll('splash', 0.9);
      mgr.announce('HOUR 16: Hull leak scare — golden snack dropped for morale!');
    } else if (t === 800) {
      run.data.milestones = 5;
      run.detail = 'Hour 20 — Final stretch! Unlock sequence engaged!';
      stage.fx.sparkle(0.5, 56.5, 8, 28, [1.5, 1.25, 0.45]);
      mgr.playAll('level', 0.8);
      mgr.announce('HOUR 20: Only 4 hours left until the Underwater Bunker unlocks!');
    }
  },

  act(_mgr, _run, action, by) {
    if (action !== 'enter' || !by) return { ok: false, reason: 'Unknown bunker action' };
    by.whisk(BUNKER_SPOT[0], BUNKER_SPOT[1], BUNKER_SPOT[2]);
    return { ok: true };
  },

  end(mgr, _run, aborted) {
    mgr.restoreAll();
    mgr.playAll('level', 0.9);
    mgr.announce(aborted ? 'Bunker lockdown ended early — doors unlocked!' : '24 HOURS COMPLETE! Helix’s Underwater Bunker is unlocked!');
  },
};

const ZOMBIE_ROAD_SPOTS: readonly [number, number][] = [
  [-16, -21], [-16, -8], [-16, 12], [-4, -21], [16, -21], [-36, -21], [-50, 14], [18, 8], [-16, -42], [10, -48],
];

function spawnEventMob(mgr: HelixEvents, kind: MobKey, x: number, z: number, target?: Person | null) {
  const { stage } = mgr;
  const bx = Math.floor(x), bz = Math.floor(z);
  if (!stage.world.loaded(bx, bz)) return null;
  const y = Math.max(HELIX_Y, stage.world.topSolid(bx, bz, false) + 1);
  const m = stage.mobs.add(kind, bx + 0.5, y, bz + 0.5);
  m.stray = false;
  if (target && !target.dead) { m.foe = target; m.anger = 600; }
  mgr.eventMobs.add(m.id);
  stage.fx.poof(bx + 0.5, y + 1, bz + 0.5, 0, 0.1, 0);
  return m;
}

const zombieApocalypseHandler: EventHandler = {
  start(mgr, run) {
    const { stage } = mgr;
    run.data.prevClock = stage.clock;
    run.data.prevPeaceful = stage.peaceful;
    run.data.wave = 0;
    run.data.spawned = 0;
    stage.clock = 18000; // midnight
    stage.peaceful = false;
    stage.weather.set('clear', false);
    run.phase = 'night';
    run.banner = 'ZOMBIE APOCALYPSE — NIGHTFALL!';
    run.detail = 'Midnight has fallen — barricade Helix’s Villa or fight off 3 waves until sunrise!';
    mgr.playAll('hornLow', 0.9);
    mgr.announce(`ZOMBIE APOCALYPSE! Triggered by ${run.startedBy} — survive 3 undead waves until dawn!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    if (t < 940) stage.clock = 18000;
    else stage.clock = Math.floor(18000 + ((t - 940) / 60) * 6600) % 24000;

    const waves: readonly [tick: number, wave: number, count: number, kinds: readonly MobKey[]][] = [
      [40, 1, 8, ['zombie', 'moonstruck', 'zombie']],
      [340, 2, 10, ['zombie', 'draugr', 'skeleton', 'spider']],
      [660, 3, 12, ['zombie', 'draugr', 'skeleton', 'mummy', 'witch']],
    ];

    for (const [wt, wn, count, kinds] of waves) {
      if (t !== wt) continue;
      run.data.wave = wn;
      const living = stage.people.filter((p) => !p.dead);
      const liveEventMobs = stage.mobs.list.filter((m) => !m.dead && mgr.eventMobs.has(m.id)).length;
      const toSpawn = Math.max(0, Math.min(count, 28 - liveEventMobs));
      for (let i = 0; i < toSpawn; i++) {
        const target = living.length ? living[i % living.length]! : null;
        let sx: number, sz: number;
        if (target && stage.rng.chance(0.65)) {
          const ang = (i / Math.max(1, toSpawn)) * Math.PI * 2 + stage.rng.range(-0.3, 0.3);
          const dist = stage.rng.range(14, 24);
          sx = Math.max(-80, Math.min(75, target.body.x + Math.cos(ang) * dist));
          sz = Math.max(-85, Math.min(26, target.body.z + Math.sin(ang) * dist));
        } else {
          const spot = ZOMBIE_ROAD_SPOTS[(i + wn * 3) % ZOMBIE_ROAD_SPOTS.length]!;
          sx = spot[0] + stage.rng.range(-2, 2);
          sz = spot[1] + stage.rng.range(-2, 2);
        }
        if (spawnEventMob(mgr, kinds[i % kinds.length]!, sx, sz, target)) {
          run.data.spawned = (run.data.spawned as number) + 1;
        }
      }
      mgr.playAll('hornLow', 0.85);
      mgr.announce(`ZOMBIE APOCALYPSE — WAVE ${wn}/3! The undead are swarming Helix’s Town!`);
    }

    const alive = stage.mobs.list.filter((m) => !m.dead && mgr.eventMobs.has(m.id)).length;
    const wave = run.data.wave as number;
    if (t >= 940) {
      run.phase = 'dawn';
      run.banner = 'SUNRISE BREAKING!';
      run.detail = 'Dawn is breaking over Helix’s Town — the horde is retreating!';
    } else if (wave > 0) {
      run.phase = `wave_${wave}`;
      run.banner = `ZOMBIE APOCALYPSE — WAVE ${wave}/3`;
      run.detail = `${alive} undead roaming the streets — hold out until sunrise!`;
    }
  },

  end(mgr, run, aborted) {
    const { stage } = mgr;
    stage.peaceful = Boolean(run.data.prevPeaceful);
    stage.clock = aborted ? (run.data.prevClock as number) : 600;
    mgr.despawnEventMobs();
    if (stage.peaceful) {
      for (let i = stage.mobs.list.length - 1; i >= 0; i--) {
        if (stage.mobs.list[i]!.spec.hostile) stage.mobs.list.splice(i, 1);
      }
    }
    mgr.playAll('level', 0.85);
    mgr.announce(aborted ? 'Zombie Apocalypse stopped — the streets are clear!' : 'SUNRISE! You survived the Zombie Apocalypse in Helix’s Town!');
  },
};

const BANK_LOBBY: readonly [number, number, number] = [60.5, HELIX_Y + 0.2, 3.5];
const BANK_VAULT: readonly [number, number, number] = [73.5, HELIX_Y + 0.2, 3.5];
const POLICE_PLAZA: readonly [number, number, number] = [34.5, HELIX_Y + 0.2, -64.5];
const JAIL_CELLS: readonly [number, number, number][] = [
  [25.5, HELIX_Y + 0.2, -82.5],
  [30.5, HELIX_Y + 0.2, -82.5],
  [35.5, HELIX_Y + 0.2, -82.5],
];
const PIRATE_ESCAPE: readonly [number, number, number] = [2.5, 67.5, 56.5];

const bankHeistHandler: EventHandler = {
  start(mgr, run, by) {
    const { stage } = mgr;
    const robbers = new Set<string>();
    const cops = new Set<string>();
    const jailed = new Set<string>();
    run.data.robbers = robbers;
    run.data.cops = cops;
    run.data.jailed = jailed;
    run.data.carrier = null as string | null;
    run.data.winner = null as 'robbers' | 'cops' | null;
    run.data.finishAt = 0;

    // Assign teams: triggering player is a Robber; additional players alternate Cops & Robbers
    const people = [...stage.people];
    if (by) {
      const idx = people.indexOf(by);
      if (idx > 0) { people.splice(idx, 1); people.unshift(by); }
    }
    people.forEach((p, i) => {
      const k = p.name.toLowerCase();
      if (i % 2 === 0 || people.length === 1) {
        robbers.add(k);
        if (!p.dead) p.whisk(BANK_LOBBY[0] - (i % 3), BANK_LOBBY[1], BANK_LOBBY[2] + (i % 2));
      } else {
        cops.add(k);
        if (!p.dead) {
          p.whisk(POLICE_PLAZA[0] + (i % 3), POLICE_PLAZA[1], POLICE_PLAZA[2]);
          p.dose({ effect: 'swift', level: 1, ticks: 800 }, 1, 'Police Duty');
        }
      }
    });

    // Unlock the Bank iron doors & vault doorway so the heist flows immediately
    for (const [dx, dz] of [[58, 3], [58, 4], [70, 3]] as const) {
      mgr.edit(dx, HELIX_Y, dz, B.AIR);
      mgr.edit(dx, HELIX_Y + 1, dz, B.AIR);
    }

    // In solo mode, spawn Bank Security Guards to chase the robber!
    if (people.length <= 1) {
      run.data.prevPeaceful = stage.peaceful;
      stage.peaceful = false;
      const guards: readonly [number, number][] = [[63, 2], [68, 6], [52, 8], [46, 16]];
      for (const [gx, gz] of guards) {
        spawnEventMob(mgr, 'marauder', gx, gz, people[0] ?? null);
      }
    }

    run.phase = 'heist';
    run.banner = 'BANK HEIST ALARM!';
    run.detail = 'Robbers: raid the Gold Bank vault (73, 3) & escape to the Pirate Ship! Cops: tag robbers to jail them!';
    mgr.playAll('hornHigh', 0.9);
    mgr.announce(`BANK HEIST! Triggered by ${run.startedBy} — Raid the Gold Bank ($) vault and escape to the Pirate Ship!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    const robbers = run.data.robbers as Set<string>;
    const cops = run.data.cops as Set<string>;
    const jailed = run.data.jailed as Set<string>;

    // Wait briefly after victory announcement before ending
    if (run.data.winner) {
      if (t >= (run.data.finishAt as number)) run.elapsed = run.def.duration;
      return;
    }

    // Add any newcomer into the smaller team
    for (const p of stage.people) {
      const k = p.name.toLowerCase();
      if (!robbers.has(k) && !cops.has(k)) {
        if (cops.size < robbers.size) cops.add(k); else robbers.add(k);
      }
    }

    // Beacon particles at Bank Vault (before loot taken) or Pirate Ship (after loot taken)
    if (t % 8 === 0) {
      if (!run.data.carrier) {
        stage.fx.sparkle(BANK_VAULT[0], BANK_VAULT[1] + 1.2, BANK_VAULT[2], 10, [1.5, 1.25, 0.25]);
        stage.fx.sparkle(60, HELIX_Y + 18, 3.5, 8, [1.5, 1.2, 0.2]);
      } else {
        stage.fx.sparkle(PIRATE_ESCAPE[0], PIRATE_ESCAPE[1] + 2, PIRATE_ESCAPE[2], 14, [0.35, 1.45, 1.4]);
        stage.fx.sparkle(PIRATE_ESCAPE[0], PIRATE_ESCAPE[1] + 14, PIRATE_ESCAPE[2], 10, [1.5, 1.25, 0.3]);
      }
    }

    // Check robber vault grab, pirate ship getaway, and jailbreak rescues
    for (const p of stage.people) {
      if (p.dead) continue;
      const k = p.name.toLowerCase();
      if (!robbers.has(k)) continue;

      if (jailed.has(k)) continue;

      // 1. Grab gold vault loot
      if (!run.data.carrier && Math.hypot(p.body.x - BANK_VAULT[0], p.body.z - BANK_VAULT[2]) < 4.5 && Math.abs(p.body.y - HELIX_Y) < 4) {
        run.data.carrier = k;
        run.phase = 'getaway';
        run.banner = 'VAULT ROBBED — GETAWAY!';
        run.detail = `${p.name || 'Robber'} stole the gold! Race to the Pirate Ship (2, 56) in Pirate Bay!`;
        p.dose({ effect: 'glowing', level: 1, ticks: 800 }, 1, 'Bank Alarm');
        stage.things.drop(BANK_VAULT[0], BANK_VAULT[1] + 0.8, BANK_VAULT[2], { key: 'gold_ingot', n: 8 });
        stage.fx.sparkle(p.body.x, p.body.y + 1.2, p.body.z, 26, [1.5, 1.25, 0.25]);
        mgr.playAll('hornHigh', 0.95);
        mgr.announce(`${p.name || 'Robber'} cracked the Bank Vault! Escape to the Pirate Ship!`);
      }

      // 2. Reach Pirate Ship getaway with the loot!
      if (run.data.carrier === k && Math.hypot(p.body.x - PIRATE_ESCAPE[0], p.body.z - PIRATE_ESCAPE[2]) < 13) {
        run.data.winner = 'robbers';
        run.data.finishAt = t + 80;
        run.phase = 'robbers_win';
        run.banner = 'ROBBERS ESCAPED!';
        run.detail = `${p.name || 'Robber'} made it onto the Pirate Ship with the Bank gold!`;
        stage.fx.sparkle(p.body.x, p.body.y + 1.5, p.body.z, 36, [1.5, 1.3, 0.3]);
        mgr.playAll('level', 1.0);
        mgr.announce(`ROBBERS WIN! ${p.name || 'Robber'} escaped to the Pirate Ship with the gold!`);
        return;
      }

      // 3. Free jailed teammates if a free robber reaches the Police Station jail hallway!
      if (jailed.size > 0 && Math.hypot(p.body.x - 28, p.body.z + 75) < 7) {
        jailed.clear();
        for (const cx of [25, 30, 35]) {
          mgr.restoreBlock(cx, HELIX_Y, -78);
          mgr.restoreBlock(cx, HELIX_Y + 1, -78);
        }
        mgr.playAll('blast', 0.65);
        mgr.announce(`JAILBREAK! ${p.name || 'A robber'} broke the cells open at the Police Station!`);
      }
    }

    // Cops tag & arrest nearby robbers into Police Station iron-bar jail cells!
    if (cops.size > 0 && t % 4 === 0) {
      for (const cop of stage.people) {
        if (cop.dead || !cops.has(cop.name.toLowerCase())) continue;
        for (const rob of stage.people) {
          const rk = rob.name.toLowerCase();
          if (rob.dead || !robbers.has(rk) || jailed.has(rk)) continue;
          if (Math.hypot(cop.body.x - rob.body.x, cop.body.y - rob.body.y, cop.body.z - rob.body.z) <= 2.6) {
            jailed.add(rk);
            const cellIdx = (jailed.size - 1) % JAIL_CELLS.length;
            const cell = JAIL_CELLS[cellIdx]!;
            const doorX = 25 + cellIdx * 5;
            mgr.edit(doorX, HELIX_Y, -78, B.IRON_BLOCK);
            mgr.edit(doorX, HELIX_Y + 1, -78, B.IRON_BLOCK);
            rob.whisk(cell[0], cell[1], cell[2]);
            if (run.data.carrier === rk) {
              run.data.carrier = null;
              run.phase = 'heist';
              run.banner = 'GOLD RECOVERED — HEIST ON!';
            }
            mgr.playAll('hornLow', 0.8);
            mgr.announce(`${cop.name || 'Police'} arrested ${rob.name || 'a robber'} and locked them in the Police Station!`);
          }
        }
      }
      // Check if every active robber is behind bars
      const activeRobbers = stage.people.filter((p) => !p.dead && robbers.has(p.name.toLowerCase()));
      if (activeRobbers.length > 0 && activeRobbers.every((p) => jailed.has(p.name.toLowerCase()))) {
        run.data.winner = 'cops';
        run.data.finishAt = t + 80;
        run.phase = 'cops_win';
        run.banner = 'COPS WIN!';
        run.detail = 'Every robber is locked behind bars at Helix’s Police Station!';
        mgr.playAll('level', 1.0);
        mgr.announce('COPS WIN! All robbers are behind bars!');
      }
    }
  },

  act(mgr, run, action, by) {
    if (!by) return { ok: false, reason: 'No player' };
    const k = by.name.toLowerCase();
    const robbers = run.data.robbers as Set<string>;
    const cops = run.data.cops as Set<string>;
    const jailed = run.data.jailed as Set<string>;
    if (action === 'bank') {
      if (jailed.has(k)) return { ok: false, reason: 'You are locked in jail!' };
      by.whisk(BANK_LOBBY[0], BANK_LOBBY[1], BANK_LOBBY[2]);
      return { ok: true };
    }
    if (action === 'police') {
      if (jailed.has(k)) return { ok: false, reason: 'You are locked in jail!' };
      by.whisk(POLICE_PLAZA[0], POLICE_PLAZA[1], POLICE_PLAZA[2]);
      return { ok: true };
    }
    if (action === 'swap') {
      jailed.delete(k);
      if (robbers.has(k)) {
        robbers.delete(k); cops.add(k);
        if (run.data.carrier === k) run.data.carrier = null;
        by.whisk(POLICE_PLAZA[0], POLICE_PLAZA[1], POLICE_PLAZA[2]);
      } else {
        cops.delete(k); robbers.add(k);
        by.whisk(BANK_LOBBY[0], BANK_LOBBY[1], BANK_LOBBY[2]);
      }
      return { ok: true };
    }
    return { ok: false, reason: 'Unknown heist action' };
  },

  customize(_mgr, run, playerName) {
    const k = playerName.toLowerCase();
    const robbers = run.data.robbers as Set<string>;
    const cops = run.data.cops as Set<string>;
    const jailed = run.data.jailed as Set<string>;
    const isCop = cops.has(k), isJailed = jailed.has(k), hasLoot = run.data.carrier === k;
    const roleHint = isJailed
      ? 'LOCKED IN JAIL! Wait for a teammate to break into the Police Station!'
      : isCop
        ? 'COP: Stop the robbers from reaching the Pirate Ship (2, 56) — tag them to arrest!'
        : hasLoot
          ? 'YOU HAVE THE GOLD! Run south to the Pirate Ship (2, 56) to win!'
          : 'ROBBER: Enter the Gold Bank vault (73, 3), grab the gold & run to the Pirate Ship!';
    return {
      detail: run.data.winner ? run.detail : roleHint,
      actions: [
        { key: 'bank', label: 'Warp to Bank' },
        { key: 'police', label: 'Warp to Police' },
        ...(robbers.size + cops.size > 1 ? [{ key: 'swap', label: isCop ? 'Switch to Robber' : 'Switch to Cop' }] : []),
      ],
    };
  },

  end(mgr, run, aborted) {
    if (run.data.prevPeaceful !== undefined) mgr.stage.peaceful = Boolean(run.data.prevPeaceful);
    mgr.restoreAll();
    mgr.despawnEventMobs();
    if (aborted) mgr.announce('Bank Heist ended — doors and jail cells reset!');
    else if (!run.data.winner) mgr.announce('Time’s up! The Police secured Helix’s Gold Bank!');
  },
};

const SEEKER_BOX: readonly [number, number, number] = [-17.5, HELIX_Y + 0.2, -21.5];
const HIDE_TICKS = 600; // 30 seconds head start

const heatLabel = (d: number) =>
  d < 8 ? 'BURNING HOT (< 8m)!' : d < 20 ? 'WARM (< 20m)' : d < 42 ? 'COOL (< 42m)' : 'FREEZING (> 42m)';

const hideAndSeekHandler: EventHandler = {
  start(mgr, run, by) {
    const { stage } = mgr;
    const people = [...stage.people];
    const solo = people.length <= 1;
    const seeker = solo ? null : (by ?? people[0] ?? null);
    const seekerKey = seeker ? seeker.name.toLowerCase() : null;
    const hiders = new Set<string>();
    const found = new Set<string>();
    run.data.solo = solo;
    run.data.seeker = seekerKey;
    run.data.hiders = hiders;
    run.data.found = found;
    run.data.winner = null as 'seeker' | 'hiders' | null;
    run.data.finishAt = 0;
    run.scales = {};

    // Build temporary cyan-glass countdown booth at Spawn Crossroads for the Seeker
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (let dy = 0; dy <= 3; dy++) {
        const wall = Math.abs(dx) === 1 || Math.abs(dz) === 1 || dy === 3;
        if (wall) mgr.edit(-17 + dx, HELIX_Y + dy, -21 + dz, B.GLASS);
      }
    }

    for (const p of people) {
      const k = p.name.toLowerCase();
      if (k === seekerKey) {
        if (!p.dead) {
          p.whisk(SEEKER_BOX[0], SEEKER_BOX[1], SEEKER_BOX[2]);
          p.dose({ effect: 'gloom', level: 1, ticks: HIDE_TICKS }, 1, 'Hide & Seek');
          p.dose({ effect: 'slow', level: 3, ticks: HIDE_TICKS }, 1, 'Hide & Seek');
        }
      } else {
        hiders.add(k);
        if (!p.dead) p.dose({ effect: 'swift', level: 1, ticks: HIDE_TICKS }, 1, 'Hide & Seek');
      }
    }

    run.phase = 'hide';
    run.banner = 'HIDE & SEEK — HIDE NOW!';
    run.detail = solo
      ? '30s head start! Hide anywhere in Helix’s Town before the Seeker Hunters spawn!'
      : `30s head start! Hide across Helix’s Town while ${seeker?.name || 'the Seeker'} counts down!`;
    mgr.playAll('hornHigh', 0.85);
    mgr.announce(`HIDE & SEEK! Started by ${run.startedBy} — 30 seconds to hide across Helix’s Town!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    const solo = Boolean(run.data.solo);
    const seekerKey = run.data.seeker as string | null;
    const hiders = run.data.hiders as Set<string>;
    const found = run.data.found as Set<string>;

    if (run.data.winner) {
      if (t >= (run.data.finishAt as number)) run.elapsed = run.def.duration;
      return;
    }

    if (t < HIDE_TICKS) {
      const sec = Math.ceil((HIDE_TICKS - t) / 20);
      run.banner = `HIDE & SEEK — HIDE! (${sec}s)`;
      if (t === HIDE_TICKS - 60 || t === HIDE_TICKS - 40 || t === HIDE_TICKS - 20) mgr.playAll('click', 0.8);
      // Keep human seeker inside booth during countdown
      if (seekerKey && t % 10 === 0) {
        const s = stage.people.find((p) => p.name.toLowerCase() === seekerKey);
        if (s && !s.dead && Math.hypot(s.body.x - SEEKER_BOX[0], s.body.z - SEEKER_BOX[2]) > 3) {
          s.whisk(SEEKER_BOX[0], SEEKER_BOX[1], SEEKER_BOX[2]);
        }
      }
      return;
    }

    // Release Seeker when countdown ends!
    if (run.phase === 'hide') {
      run.phase = 'seek';
      run.banner = 'READY OR NOT — HERE THEY COME!';
      mgr.restoreAll(); // remove glass booth cleanly
      if (solo) {
        run.data.prevPeaceful = stage.peaceful;
        stage.peaceful = false;
        const hider = stage.people[0] ?? null;
        spawnEventMob(mgr, 'marauder', -17, -21, hider);
        spawnEventMob(mgr, 'bandit', -15, -18, hider);
      } else if (seekerKey) {
        const s = stage.people.find((p) => p.name.toLowerCase() === seekerKey);
        if (s && !s.dead) s.dose({ effect: 'swift', level: 1, ticks: run.def.duration - t }, 1, 'Seeker');
      }
      mgr.playAll('hornLow', 0.95);
      mgr.announce('READY OR NOT, HERE COMES THE SEEKER!');
    }

    // Hunt phase: proximity heartbeat + catch detection
    const unfound = stage.people.filter((p) => !p.dead && hiders.has(p.name.toLowerCase()) && !found.has(p.name.toLowerCase()));
    if (!unfound.length) {
      run.data.winner = 'seeker';
      run.data.finishAt = t + 80;
      run.phase = 'seeker_win';
      run.banner = 'SEEKER WINS!';
      run.detail = 'Every hider in Helix’s Town has been found!';
      mgr.playAll('level', 1.0);
      mgr.announce('SEEKER WINS! All hiders have been found!');
      return;
    }

    run.banner = `HIDE & SEEK — ${unfound.length} HIDING`;

    // Check catches
    if (solo) {
      const hunters = stage.mobs.list.filter((m) => !m.dead && mgr.eventMobs.has(m.id));
      for (const hider of unfound) {
        for (const m of hunters) {
          if (Math.hypot(m.body.x - hider.body.x, m.body.y - hider.body.y, m.body.z - hider.body.z) <= 2.6) {
            found.add(hider.name.toLowerCase());
            stage.fx.sparkle(hider.body.x, hider.body.y + 1, hider.body.z, 24, [1.5, 0.5, 0.4]);
            mgr.playAll('hornLow', 0.9);
            mgr.announce(`${hider.name || 'You'} were caught by the Seeker Hunter!`);
            break;
          }
        }
      }
    } else if (seekerKey) {
      const seeker = stage.people.find((p) => !p.dead && p.name.toLowerCase() === seekerKey);
      if (seeker && t % 4 === 0) {
        let closest = Infinity;
        for (const hider of unfound) {
          const d = Math.hypot(seeker.body.x - hider.body.x, seeker.body.y - hider.body.y, seeker.body.z - hider.body.z);
          if (d < closest) closest = d;
          if (d <= 2.6) {
            const hk = hider.name.toLowerCase();
            found.add(hk);
            if (run.scales) delete run.scales[hk];
            stage.fx.sparkle(hider.body.x, hider.body.y + 1, hider.body.z, 28, [0.4, 1.5, 0.8]);
            mgr.playAll('level', 0.85);
            mgr.announce(`${seeker.name || 'Seeker'} found ${hider.name || 'a hider'}!`);
          }
        }
        // Subtle heartbeat audio when seeker gets warm/hot
        if (closest < 20 && t % (closest < 8 ? 12 : 24) === 0) {
          stage.audio.play('beat', seeker.body.x, seeker.body.y + 1, seeker.body.z, 0.55);
        }
      }
    }
  },

  act(mgr, run, action, by) {
    if (!by) return { ok: false, reason: 'No player' };
    const k = by.name.toLowerCase();
    const hiders = run.data.hiders as Set<string>;
    const found = run.data.found as Set<string>;
    if (action === 'tiny') {
      if (!hiders.has(k) || found.has(k)) return { ok: false, reason: 'Only active hiders can shrink tiny!' };
      const scales = (run.scales ??= {});
      const nowTiny = (scales[k] ?? 1) < 0.8;
      scales[k] = nowTiny ? 1 : 0.45;
      mgr.stage.fx.sparkle(by.body.x, by.body.y + 0.7, by.body.z, 18, [0.4, 1.4, 1.0]);
      by.hear(nowTiny ? 'Back to normal size!' : 'Tiny Hide Mode (0.45×) — fit into 1-block nooks!');
      return { ok: true };
    }
    if (action === 'taunt') {
      if (!hiders.has(k) || found.has(k)) return { ok: false, reason: 'Only active hiders can taunt!' };
      mgr.stage.audio.play('hornHigh', by.body.x, by.body.y + 1, by.body.z, 0.9);
      mgr.stage.fx.sparkle(by.body.x, by.body.y + 1.4, by.body.z, 16, [1.5, 1.3, 0.35]);
      mgr.announce(`${by.name || 'A hider'} sounded a playful taunt somewhere in town!`);
      return { ok: true };
    }
    return { ok: false, reason: 'Unknown Hide & Seek action' };
  },

  customize(mgr, run, playerName) {
    const k = playerName.toLowerCase();
    const seekerKey = run.data.seeker as string | null;
    const hiders = run.data.hiders as Set<string>;
    const found = run.data.found as Set<string>;
    const isSeeker = k === seekerKey;
    const isHider = hiders.has(k) && !found.has(k);
    const tiny = (run.scales?.[k] ?? 1) < 0.8;

    let detail = run.detail;
    if (!run.data.winner) {
      if (run.phase === 'hide') {
        detail = isSeeker
          ? 'YOU ARE THE SEEKER — wait for the countdown while everyone hides!'
          : 'HIDER: Run and hide in any Helix Town building (press H to toggle Tiny Hide)!';
      } else if (isSeeker) {
        const me = mgr.stage.people.find((p) => p.name.toLowerCase() === k);
        let best = Infinity;
        if (me) {
          for (const p of mgr.stage.people) {
            if (p.dead || !hiders.has(p.name.toLowerCase()) || found.has(p.name.toLowerCase())) continue;
            best = Math.min(best, Math.hypot(me.body.x - p.body.x, me.body.y - p.body.y, me.body.z - p.body.z));
          }
        }
        detail = Number.isFinite(best) ? `SEEKER RADAR: ${heatLabel(best)}` : 'SEEKER: Hunt down the hiders!';
      } else if (isHider) {
        const me = mgr.stage.people.find((p) => p.name.toLowerCase() === k);
        const hunter = seekerKey
          ? mgr.stage.people.find((p) => p.name.toLowerCase() === seekerKey)?.body
          : mgr.stage.mobs.list.find((m) => !m.dead && mgr.eventMobs.has(m.id))?.body;
        const d = me && hunter ? Math.hypot(me.body.x - hunter.x, me.body.y - hunter.y, me.body.z - hunter.z) : Infinity;
        detail = `HIDER: Stay hidden! Seeker proximity: ${Number.isFinite(d) ? heatLabel(d) : 'Searching...'}`;
      } else {
        detail = 'You were found! Spectate the remaining hiders!';
      }
    }

    return {
      detail,
      actions: isHider
        ? [
            { key: 'tiny', label: tiny ? 'Normal Size (1×)' : 'Tiny Hide (0.45×)', active: tiny },
            { key: 'taunt', label: 'Play Taunt Horn' },
          ]
        : [],
    };
  },

  end(mgr, run, aborted) {
    run.scales = undefined;
    if (run.data.prevPeaceful !== undefined) mgr.stage.peaceful = Boolean(run.data.prevPeaceful);
    mgr.restoreAll();
    mgr.despawnEventMobs();
    if (aborted) mgr.announce('Hide & Seek ended!');
    else if (!run.data.winner) {
      mgr.playAll('level', 1.0);
      mgr.announce('TIME UP! THE HIDERS WIN Hide & Seek in Helix’s Town!');
    }
  },
};

const LUCKY_SPOTS: readonly [number, number][] = [
  // Center Avenue (north-south)
  [-16, -54], [-16, -48], [-16, -42], [-16, -36], [-16, -30], [-16, -24],
  [-16, -15], [-16, -9], [-16, -3], [-16, 3], [-16, 9], [-16, 15],
  // East-West Main Street
  [-52, -21], [-44, -21], [-36, -21], [-28, -21], [-8, -21], [0, -21],
  [8, -21], [16, -21], [24, -21], [32, -21], [40, -21], [48, -21],
];

interface PrimedTrap { x: number; y: number; z: number; fuse: number }

const luckyBlocksHandler: EventHandler = {
  start(mgr, run) {
    const { stage } = mgr;
    const blocks = new Set<number>();
    const traps: PrimedTrap[] = [];
    run.data.blocks = blocks;
    run.data.traps = traps;
    run.data.opened = 0;
    run.data.lastOutcome = 'Smash the glowing golden blocks along Center Avenue & Main Street!';
    run.actions = [{ key: 'road', label: 'Warp to Lucky Road' }];

    for (const [lx, lz] of LUCKY_SPOTS) {
      if (!stage.world.loaded(lx, lz)) continue;
      const ly = Math.max(HELIX_Y, stage.world.topSolid(lx, lz, false) + 1);
      if (mgr.edit(lx, ly, lz, B.COMB_BLOCK)) {
        blocks.add(pos(lx, ly, lz));
        stage.fx.sparkle(lx + 0.5, ly + 0.8, lz + 0.5, 8, [1.5, 1.3, 0.25]);
      }
    }

    run.phase = 'active';
    run.banner = `LUCKY BLOCK CHAOS — ${blocks.size} LEFT`;
    run.detail = run.data.lastOutcome as string;
    mgr.playAll('level', 0.85);
    mgr.announce(`LUCKY BLOCK CHAOS! ${blocks.size} golden Lucky Blocks spawned along Helix’s avenues — smash them!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;
    const blocks = run.data.blocks as Set<number>;
    const traps = run.data.traps as PrimedTrap[];

    // Detonate any primed Lucky Block blast traps cleanly (shockwave without wrecking roads)
    for (let i = traps.length - 1; i >= 0; i--) {
      const tr = traps[i]!;
      tr.fuse--;
      if (tr.fuse % 4 === 0) stage.fx.smoke(tr.x, tr.y + 0.6, tr.z, 2, 1.1);
      if (tr.fuse <= 0) {
        traps.splice(i, 1);
        stage.burst(tr.x, tr.y + 0.5, tr.z, 3.0, 'a Lucky Block trap', null);
      }
    }

    // Golden shimmer over remaining Lucky Blocks so players spot them easily
    if (t % 12 === 0 && blocks.size > 0) {
      let shown = 0;
      for (const k of blocks) {
        if ((shown++ + Math.floor(t / 12)) % 3 !== 0) continue;
        stage.fx.sparkle(unX(k) + 0.5, unY(k) + 1.1, unZ(k) + 0.5, 4, [1.5, 1.3, 0.25]);
      }
    }

    run.banner = `LUCKY BLOCK CHAOS — ${blocks.size} LEFT`;
    if (blocks.size === 0 && traps.length === 0) {
      run.elapsed = run.def.duration;
    }
  },

  onBreak(mgr, run, x, y, z, _v, by) {
    const blocks = run.data.blocks as Set<number>;
    const k = pos(x, y, z);
    if (!blocks.has(k)) return;
    blocks.delete(k);
    run.data.opened = (run.data.opened as number) + 1;

    const { stage } = mgr;
    const who = by?.name || 'Someone';
    const roll = stage.rng.int(0, 7);
    let msg = '';

    switch (roll) {
      case 0: // Treasure Jackpot
        stage.things.drop(x + 0.5, y + 0.5, z + 0.5, { key: 'aurorite', n: 3 });
        stage.things.drop(x + 0.5, y + 0.5, z + 0.5, { key: 'gold_ingot', n: 6 });
        stage.things.drop(x + 0.5, y + 0.5, z + 0.5, { key: 'aurora_apple', n: 1 });
        stage.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 28, [0.4, 1.5, 1.4]);
        stage.audio.play('level', x + 0.5, y + 0.5, z + 0.5, 0.9);
        msg = `${who} hit the DIAMOND & GOLD JACKPOT!`;
        break;
      case 1: // Winged Pegasus surprise!
        spawnEventMob(mgr, 'pegasus', x + 0.5, z + 0.5, null);
        stage.things.drop(x + 0.5, y + 0.7, z + 0.5, { key: 'sky_apple', n: 2 });
        stage.things.drop(x + 0.5, y + 0.7, z + 0.5, { key: 'saddle', n: 1 });
        stage.fx.sparkle(x + 0.5, y + 1.2, z + 0.5, 24, [1.5, 1.4, 0.9]);
        stage.audio.play('level', x + 0.5, y + 0.5, z + 0.5, 0.8);
        msg = `${who} unleashed a WINGED PEGASUS from a Lucky Block!`;
        break;
      case 2: // Super Hero Buffs!
        if (by && !by.dead) {
          by.dose({ effect: 'swift', level: 2, ticks: 400 }, 1, 'Lucky Block');
          by.dose({ effect: 'leap', level: 2, ticks: 400 }, 1, 'Lucky Block');
          by.dose({ effect: 'renew', level: 1, ticks: 300 }, 1, 'Lucky Block');
        }
        stage.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 24, [0.45, 1.5, 0.65]);
        stage.audio.play('level', x + 0.5, y + 0.5, z + 0.5, 0.8);
        msg = `${who} got SUPER SPEED & SUPER JUMP powers!`;
        break;
      case 3: // Firework Party & Feast!
        stage.fx.sparkle(x + 0.5, y + 2.4, z + 0.5, 36, [1.5, 0.45, 0.95]);
        stage.things.drop(x + 0.5, y + 0.6, z + 0.5, { key: 'bread', n: 4 });
        stage.things.drop(x + 0.5, y + 0.6, z + 0.5, { key: 'roast_beef', n: 3 });
        stage.audio.play('starBurst', x + 0.5, y + 2, z + 0.5, 0.95);
        msg = `${who} triggered a FIREWORK FEAST!`;
        break;
      case 4: // Primed Blast Trap!
        (run.data.traps as PrimedTrap[]).push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, fuse: 32 });
        stage.audio.play('fuse', x + 0.5, y + 0.5, z + 0.5, 0.95);
        msg = `WATCH OUT! ${who} hit a LUCKY BLAST TRAP — RUN!`;
        break;
      case 5: // Zombie Ambush!
        for (let i = 0; i < 3; i++) {
          spawnEventMob(mgr, i === 2 ? 'skeleton' : 'zombie', x + (i - 1) * 1.6, z + 1.2, by);
        }
        stage.audio.play('hornLow', x + 0.5, y + 0.5, z + 0.5, 0.8);
        msg = `AMBUSH! ${who} woke up 3 undead from a Lucky Block!`;
        break;
      case 6: // Sky-High Launch Prank!
        if (by && !by.dead && !by.flying) {
          by.shove(0, 1.35, 0);
          by.dose({ effect: 'drift', level: 1, ticks: 200 }, 1, 'Lucky Block');
        }
        stage.fx.poof(x + 0.5, y + 0.6, z + 0.5, 0, 0.4, 0);
        stage.audio.play('gust', x + 0.5, y + 0.5, z + 0.5, 0.95);
        msg = `WHOOSH! ${who} got LAUNCHED INTO THE SKY!`;
        break;
      default: // Cute Pet Pack!
        spawnEventMob(mgr, stage.rng.chance(0.5) ? 'panda' : 'cat', x + 0.5, z + 0.5, null);
        stage.things.drop(x + 0.5, y + 0.5, z + 0.5, { key: 'apple', n: 4 });
        stage.fx.sparkle(x + 0.5, y + 0.9, z + 0.5, 20, [1.5, 0.75, 0.9]);
        stage.audio.play('level', x + 0.5, y + 0.5, z + 0.5, 0.75);
        msg = `${who} unlocked a CUTE LUCKY PET!`;
        break;
    }

    run.data.lastOutcome = msg;
    run.detail = msg;
    mgr.announce(msg);
    mgr.notify();
  },

  act(_mgr, _run, action, by) {
    if (action !== 'road' || !by) return { ok: false, reason: 'Unknown Lucky Block action' };
    by.whisk(-16.5, HELIX_Y + 0.2, -21.5);
    return { ok: true };
  },

  end(mgr, run, aborted) {
    mgr.restoreAll();
    mgr.despawnEventMobs();
    const opened = run.data.opened as number;
    mgr.announce(aborted ? `Lucky Block Chaos stopped (${opened} blocks smashed)!` : `Lucky Block Chaos finished — ${opened} Lucky Blocks smashed!`);
  },
};

const LAVA_X0 = -82, LAVA_X1 = 78;
const LAVA_Z0 = -84, LAVA_Z1 = 26;
const LAVA_WARN = 240; // 12 seconds warning
const LAVA_MAX_H = 9;  // rises from HELIX_Y up to HELIX_Y + 9

const touchesWater = (stage: Stage, x: number, y: number, z: number): boolean =>
  (stage.get(x, y - 1, z) & 255) === B.WATER ||
  (stage.get(x + 1, y, z) & 255) === B.WATER ||
  (stage.get(x - 1, y, z) & 255) === B.WATER ||
  (stage.get(x, y, z + 1) & 255) === B.WATER ||
  (stage.get(x, y, z - 1) & 255) === B.WATER;

const risingLavaHandler: EventHandler = {
  start(mgr, run) {
    run.phase = 'warning';
    run.banner = 'FLOOR IS LAVA — CLIMB!';
    run.detail = 'Lava rises in 12s — climb Helix’s rooftop ladder, Rainbow Tower, Treehouse, or Skyscraper!';
    run.data.lavaY = HELIX_Y - 1;
    run.data.sweepZ = LAVA_Z1 + 1;
    run.data.drainY = HELIX_Y + LAVA_MAX_H;
    mgr.playAll('hornLow', 0.9);
    mgr.announce(`FLOOR IS LAVA! Triggered by ${run.startedBy} — 12 seconds to get to high ground!`);
  },

  tick(mgr, run) {
    const t = run.elapsed;
    const { stage } = mgr;

    if (t < LAVA_WARN) {
      if (t === 80 || t === 160 || t === 220) mgr.playAll('hornLow', 0.85);
      const sec = Math.ceil((LAVA_WARN - t) / 20);
      run.banner = `FLOOR IS LAVA — CLIMB! (${sec}s)`;
      run.detail = `Get off the ground in ${sec}s! Climb Villa roof, Rainbow Tower, Treehouse, or Skyscraper!`;
      return;
    }

    if (t < 840) {
      // Rising phase: 1 new layer every 60 ticks (3s), swept across Z at 10 rows/tick
      const step = Math.min(LAVA_MAX_H, Math.floor((t - LAVA_WARN) / 60));
      const targetY = HELIX_Y + step;
      if (targetY > (run.data.lavaY as number)) {
        run.data.lavaY = targetY;
        run.data.sweepZ = LAVA_Z0;
        run.phase = 'rising';
        mgr.playAll('fireball', 0.75);
        if (step === 0) mgr.announce('THE FLOOR IS LAVA! Molten magma is flooding the streets!');
      }

      const curY = run.data.lavaY as number;
      let sweepZ = run.data.sweepZ as number;
      if (sweepZ <= LAVA_Z1) {
        const endZ = Math.min(LAVA_Z1, sweepZ + 9);
        for (let z = sweepZ; z <= endZ; z++) {
          for (let x = LAVA_X0; x <= LAVA_X1; x++) {
            if (!stage.world.loaded(x, z)) continue;
            const cur = stage.get(x, curY, z);
            if (!replaceableByFluid(cur)) continue;
            if (touchesWater(stage, x, curY, z)) continue;
            mgr.edit(x, curY, z, B.MAGMA);
          }
        }
        run.data.sweepZ = endZ + 1;
      }

      // Dramatic embers rising above the lava surface near players
      if (t % 10 === 0) {
        for (const p of stage.people) {
          stage.fx.burst(p.body.x + stage.rng.range(-8, 8), curY + 1.2, p.body.z + stage.rng.range(-8, 8), [1.0, 0.45, 0.08]);
        }
      }

      const living = stage.people.filter((p) => !p.dead);
      const safe = living.filter((p) => p.body.y > curY + 0.6).length;
      run.banner = `FLOOR IS LAVA — LEVEL Y=${curY}`;
      run.detail = `Safe above lava: ${safe}/${living.length} — keep climbing before lava reaches Y=${HELIX_Y + LAVA_MAX_H}!`;
      return;
    }

    // Draining phase: remove lava top-down cleanly
    if (run.phase !== 'draining') {
      run.phase = 'draining';
      run.banner = 'LAVA DRAINING!';
      run.detail = 'The magma is receding back underground...';
      run.data.drainY = run.data.lavaY as number;
    }
    const drainY = run.data.drainY as number;
    if (drainY >= HELIX_Y && (t - 840) % 20 === 0) {
      for (let z = LAVA_Z0 - 2; z <= LAVA_Z1 + 2; z++) {
        for (let x = LAVA_X0 - 2; x <= LAVA_X1 + 2; x++) {
          if (!stage.world.loaded(x, z)) continue;
          mgr.restoreBlock(x, drainY, z);
          if ((stage.get(x, drainY, z) & 255) === B.MAGMA) stage.world.set(x, drainY, z, B.AIR);
        }
      }
      run.data.drainY = drainY - 1;
    }
  },

  end(mgr, _run, aborted) {
    mgr.addFluidCleanup({
      x0: LAVA_X0 - 6, x1: LAVA_X1 + 6,
      y0: HELIX_Y, y1: HELIX_Y + LAVA_MAX_H + 2,
      z0: LAVA_Z0 - 6, z1: LAVA_Z1 + 6,
      fluid: B.MAGMA,
    });
    mgr.restoreAll();
    mgr.playAll('level', 0.85);
    mgr.announce(aborted ? 'Rising Lava stopped — Helix’s Town has cooled down!' : 'The lava drained away — Helix’s Town is safe again!');
  },
};

const HANDLERS: Record<HelixEventId, EventHandler> = {
  tsunami: tsunamiHandler,
  meteor_shower: meteorShowerHandler,
  tornado: tornadoHandler,
  snowstorm: snowstormHandler,
  shrink_grow: shrinkGrowHandler,
  bunker_lockdown: bunkerLockdownHandler,
  zombie_apocalypse: zombieApocalypseHandler,
  bank_heist: bankHeistHandler,
  hide_and_seek: hideAndSeekHandler,
  lucky_blocks: luckyBlocksHandler,
  rising_lava: risingLavaHandler,
};

export const isHelixEventId = (v: unknown): v is HelixEventId => typeof v === 'string' && BY_ID.has(v as HelixEventId);

/**
 * Coordinates interactive Helix's Town events (Tsunami, etc.) in both singleplayer (`Game`)
 * and multiplayer (`Realm`). Strictly disabled on non-Helix worlds and enforces a strict
 * single-active-event lock so only one event can run at a time.
 */
export class HelixEvents {
  readonly stage: Stage;
  active: ActiveRun | null = null;
  /** Latest view mirrored from a multiplayer server (only set on clients with a `Link`). */
  remote: HelixEventView | null = null;
  /** Original voxels recorded before event edits so the town restores cleanly. */
  readonly saved = new Map<number, number>();
  /** Mob IDs spawned by the active event, despawned automatically on end. */
  readonly eventMobs = new Set<number>();
  private readonly fluidCleanups: FluidBox[] = [];
  /** Short post-event mop-up passes to catch any late-scheduled fluid ticks in Sim. */
  private readonly mopups: { box: FluidBox; left: number }[] = [];
  /** Hook called whenever the public event view changes (used by `Realm` to broadcast updates). */
  onChange: (() => void) | null = null;
  /** Hook called for town-wide event announcements (chat + toast). */
  onAnnounce: ((text: string) => void) | null = null;
  private lastBroadcastTick = -100;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  /** Events exist exclusively on Helix's Town. */
  get enabled(): boolean {
    return !!this.stage.world?.terrain?.helix;
  }

  /** Effective body scale for a player (1 unless modified by an active Helix event like Shrink & Grow). */
  scaleOf(playerName: string): number {
    if (!this.enabled) return 1;
    const scales = this.remote ? this.remote.active?.scales : this.active?.scales;
    if (!scales) return 1;
    return scales[playerName.toLowerCase()] ?? 1;
  }

  /** Updates the client mirror from a server `helixEvent` message. */
  follow(view: HelixEventView) {
    this.remote = view;
  }

  /** Produces a compact, serializable view for UI rendering or network sync. */
  view(forPlayer?: string): HelixEventView {
    if (this.remote) return this.remote;
    const run = this.active;
    if (!run) return { active: null, dirtyBlocks: this.saved.size };
    const handler = HANDLERS[run.def.id];
    const custom = forPlayer !== undefined && handler.customize ? handler.customize(this, run, forPlayer) : null;
    return {
      active: {
        id: run.def.id,
        name: run.def.name,
        phase: run.phase,
        banner: run.banner,
        detail: custom?.detail ?? run.detail,
        ticksLeft: Math.max(0, run.def.duration - run.elapsed),
        totalTicks: run.def.duration,
        startedBy: run.startedBy,
        accent: run.def.accent,
        ...(custom?.actions || run.actions ? { actions: custom?.actions ?? run.actions } : {}),
        ...(custom?.fx || run.fx ? { fx: { ...run.fx, ...custom?.fx } } : {}),
        ...(run.scales ? { scales: { ...run.scales } } : {}),
      },
      dirtyBlocks: this.saved.size,
    };
  }

  /** Dispatches a UI / network command (`start`, `stop`, `act`, `reset`). */
  command(op: HelixEventOp, arg: string | undefined, by: Person | null): HelixEventResult {
    if (!this.enabled) return { ok: false, reason: 'Events are only available in Helix’s Town' };
    switch (op) {
      case 'start': return isHelixEventId(arg) ? this.start(arg, by) : { ok: false, reason: 'Unknown Helix event' };
      case 'stop': return this.stop(by);
      case 'act': return this.act(arg ?? '', by);
      case 'reset': return this.resetTown(by);
    }
  }

  /** Starts an event if Helix's Town is active and NO other event is currently running. */
  start(id: HelixEventId, by: Person | null = null): HelixEventResult {
    if (!this.enabled) return { ok: false, reason: 'Events are only available in Helix’s Town' };
    if (this.active) return { ok: false, reason: `${this.active.def.name} is already in progress` };
    const def = BY_ID.get(id);
    if (!def) return { ok: false, reason: 'Unknown Helix event' };
    const startedBy = by?.name?.trim() || 'Someone';
    const run: ActiveRun = {
      def,
      startedBy,
      elapsed: 0,
      phase: 'starting',
      banner: def.name.toUpperCase(),
      detail: def.tagline,
      data: {},
    };
    this.active = run;
    HANDLERS[id].start(this, run, by);
    this.notify();
    return { ok: true };
  }

  /** Stops the currently running event early and cleanly restores town modifications. */
  stop(by: Person | null = null): HelixEventResult {
    if (!this.enabled) return { ok: false, reason: 'Events are only available in Helix’s Town' };
    if (!this.active) return { ok: false, reason: 'No event is currently running' };
    const run = this.active;
    this.active = null;
    HANDLERS[run.def.id].end(this, run, true);
    this.despawnEventMobs();
    if (by?.name) this.stage.audio.play('click', by.body.x, by.body.y + 1, by.body.z, 0.5);
    this.notify();
    return { ok: true };
  }

  /** Runs an in-event action (e.g., switching scale during Shrink & Grow). */
  act(action: string, by: Person | null = null): HelixEventResult {
    if (!this.enabled) return { ok: false, reason: 'Events are only available in Helix’s Town' };
    if (!this.active) return { ok: false, reason: 'No event is currently running' };
    const fn = HANDLERS[this.active.def.id].act;
    if (!fn) return { ok: false, reason: 'No action available for this event' };
    const res = fn(this, this.active, action, by);
    if (res.ok) this.notify();
    return res;
  }

  /** Restores any remaining event-modified blocks when idle. */
  resetTown(by: Person | null = null): HelixEventResult {
    if (!this.enabled) return { ok: false, reason: 'Only available in Helix’s Town' };
    if (this.active) return { ok: false, reason: `Stop ${this.active.def.name} before restoring the town` };
    if (!this.saved.size && !this.fluidCleanups.length) return { ok: false, reason: 'Helix’s Town is already clean' };
    this.restoreAll();
    this.despawnEventMobs();
    this.announce(`${by?.name || 'Someone'} restored Helix’s Town!`);
    this.notify();
    return { ok: true };
  }

  /** Advances the active event once per simulation tick (20 Hz). */
  tick() {
    if (!this.enabled) return;
    if (this.mopups.length && !this.active) {
      for (let i = this.mopups.length - 1; i >= 0; i--) {
        const m = this.mopups[i]!;
        if (m.left % 5 === 0) this.sweepFluidBox(m.box);
        if (--m.left <= 0) this.mopups.splice(i, 1);
      }
    }
    if (!this.active) return;
    const run = this.active;
    const prevPhase = run.phase, prevBanner = run.banner, prevDetail = run.detail;
    HANDLERS[run.def.id].tick(this, run);
    run.elapsed++;
    if (run.elapsed >= run.def.duration) {
      this.active = null;
      HANDLERS[run.def.id].end(this, run, false);
      this.despawnEventMobs();
      this.notify();
      return;
    }
    if (run.phase !== prevPhase || run.banner !== prevBanner || run.detail !== prevDetail || this.stage.tick - this.lastBroadcastTick >= 10) {
      this.notify();
    }
  }

  /** Hook called by `Stage.breakBlock` so interactive events (e.g. Lucky Blocks) can react. */
  onBreak(x: number, y: number, z: number, v: number, by: Person | null) {
    if (!this.enabled || !this.active) return;
    HANDLERS[this.active.def.id].onBreak?.(this, this.active, x, y, z, v, by);
  }

  // ------------------------------------------------------------ shared helpers for event handlers

  /** Modifies a loaded block while journaling its pre-event value for clean restoration. */
  edit(x: number, y: number, z: number, voxel: number): boolean {
    if (y < 1 || y >= 255 || !this.stage.world.loaded(x, z)) return false;
    const prev = this.stage.get(x, y, z);
    if (prev === voxel) return false;
    const k = pos(x, y, z);
    if (!this.saved.has(k)) this.saved.set(k, prev);
    this.stage.world.set(x, y, z, voxel);
    return true;
  }

  /** Restores a single journaled block if it was modified by an event. */
  restoreBlock(x: number, y: number, z: number): boolean {
    const k = pos(x, y, z);
    const prev = this.saved.get(k);
    if (prev === undefined) return false;
    this.saved.delete(k);
    if (this.stage.world.loaded(x, z)) this.stage.world.set(x, y, z, prev);
    return true;
  }

  addFluidCleanup(box: FluidBox) {
    this.fluidCleanups.push(box);
  }

  private sweepFluidBox(box: FluidBox) {
    for (let z = box.z0; z <= box.z1; z++) {
      for (let x = box.x0; x <= box.x1; x++) {
        if (!this.stage.world.loaded(x, z)) continue;
        for (let y = box.y1; y >= box.y0; y--) {
          if (box.fluid === B.WATER && isPatioSlideWater(x, y, z)) continue;
          if ((this.stage.get(x, y, z) & 255) === box.fluid) {
            this.stage.world.set(x, y, z, B.AIR);
          }
        }
      }
    }
  }

  /** Restores every journaled block and drains all source + flowing flood fluid top-down. */
  restoreAll() {
    for (const [k, prev] of this.saved) {
      const x = unX(k), y = unY(k), z = unZ(k);
      if (this.stage.world.loaded(x, z)) this.stage.world.set(x, y, z, prev);
    }
    this.saved.clear();
    for (const box of this.fluidCleanups.splice(0)) {
      this.sweepFluidBox(box);
      this.mopups.push({ box, left: 25 });
    }
  }

  /** Removes mobs spawned by an event cleanly so none linger after the event ends. */
  despawnEventMobs() {
    if (!this.eventMobs.size) return;
    const list = this.stage.mobs.list;
    for (let i = list.length - 1; i >= 0; i--) {
      if (this.eventMobs.has(list[i]!.id)) list.splice(i, 1);
    }
    this.eventMobs.clear();
  }

  /** Plays a sound near every player in the world. */
  playAll(name: string, vol = 0.8) {
    for (const p of this.stage.people) {
      this.stage.audio.play(name, p.body.x, p.body.y + 2, p.body.z, vol);
    }
  }

  announce(text: string) {
    this.onAnnounce?.(text);
  }

  notify() {
    this.lastBroadcastTick = this.stage.tick;
    this.onChange?.();
  }
}
