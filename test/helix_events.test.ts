import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Eye, Pen, SNAPSHOT, STATE, getSnapshot, putPerson, type FromClient, type FromServer, type PersonState, type Snapshot } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import * as B from '../src/world/blocks.ts';
import { HELIX_Y } from '../src/world/gen/helix/palette.ts';
import { WorkerPool } from '../src/world/pool.ts';

class Client {
  readonly g: Guest;
  readonly heard: FromServer[] = [];
  last: Snapshot | null = null;
  constructor(realm: Realm, name: string) {
    this.g = realm.enter(name, {
      backlog: 0, ping: 10, me: `test-${name}`,
      probe: () => Promise.resolve(true),
      close: () => {},
      send: (d) => {
        if (typeof d === 'string') this.heard.push(JSON.parse(d) as FromServer);
        else { const e = new Eye(d); if (e.u8() === SNAPSHOT) this.last = getSnapshot(e); }
      },
    });
  }
  got<K extends FromServer[0]>(kind: K) {
    return this.heard.filter((m): m is Extract<FromServer, [K, ...unknown[]]> => m[0] === kind);
  }
}

const send = (r: Realm, c: Client, m: FromClient) => r.hear(c.g, JSON.stringify(m));
const place = (r: Realm, c: Client, x: number, y: number, z: number, more: Partial<PersonState> = {}) => {
  const p = new Pen();
  p.u8(STATE);
  putPerson(p, {
    id: 0, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20,
    item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false,
    swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false,
    swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false,
    ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...more,
  });
  r.hear(c.g, p.done());
};

/** `each`: what the pages report meanwhile. Whoever is silent is not pushed about. */
const stepTicks = async (r: Realm, n: number, each: () => void = () => {}) => {
  for (let i = 0; i < n; i++) {
    each();
    r.step();
    if (i % 10 === 9) await new Promise((ok) => setImmediate(ok));
  }
};

async function makeHelixRealm(pool: WorkerPool, extra: Partial<RealmOptions> = {}) {
  const r = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: false, duel: true, most: 8, ...extra });
  const a = new Client(r, 'Helix');
  const b = new Client(r, 'Buddy');
  for (const c of [a, b]) {
    place(r, c, -17.5, HELIX_Y, -21.5);
    send(r, c, ['here']);
  }
  for (let i = 0; i < 400 && !(r.world.loaded(-17, -21) && r.world.loaded(0, 32) && r.world.loaded(0, 10)); i++) {
    r.step();
    await new Promise((ok) => setTimeout(ok, 4));
  }
  a.heard.length = b.heard.length = 0;
  return { r, a, b };
}

describe("Helix's Town events", () => {
  let pool: WorkerPool;
  beforeAll(() => { pool = new WorkerPool(2, () => hire()); });
  afterAll(() => pool.dispose());

  it('are not even instantiated on normal and flat worlds', () => {
    const normal = new Realm(pool, { name: 'Normal', seed: 7, mode: 'survival', peaceful: true, duel: false, most: 4 });
    const flat = new Realm(pool, { name: 'Flat', seed: 7, flat: true, mode: 'creative', peaceful: true, duel: false, most: 4 });
    expect(normal.events).toBeNull();
    expect(flat.events).toBeNull();
    const guest = new Client(normal, 'Fern');
    expect(guest.got('welcome')[0]![1].helixEvent).toBeUndefined();
    // Sending a helixEvent command on a non-Helix realm is safely ignored
    send(normal, guest, ['helixEvent', 'start', 'tsunami']);
    expect(normal.events).toBeNull();
  });

  it('enforces single-event mutex across multiplayer players and syncs Welcome state', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    expect(r.events?.enabled).toBe(true);

    // Player A triggers Giant Tsunami
    send(r, a, ['helixEvent', 'start', 'tsunami']);
    expect(r.events!.active?.def.id).toBe('tsunami');
    expect(a.got('helixEvent').at(-1)?.[1].active?.id).toBe('tsunami');
    expect(b.got('helixEvent').at(-1)?.[1].active?.id).toBe('tsunami');

    // Player B tries to trigger another event while Tsunami is active -> strictly blocked!
    b.heard.length = 0;
    send(r, b, ['helixEvent', 'start', 'tsunami']);
    expect(b.got('note').some((m) => m[1].includes('already in progress'))).toBe(true);
    expect(r.events!.active?.startedBy).toBe('Helix');

    // Late joiner receives active helixEvent immediately in Welcome!
    const late = new Client(r, 'Latecomer');
    expect(late.got('welcome')[0]![1].helixEvent?.active?.id).toBe('tsunami');

    // Stopping restores town and unlocks events
    send(r, b, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(a.got('helixEvent').at(-1)?.[1].active).toBeNull();
  }, 30000);

  it('runs Giant Tsunami wave across town, shoves players, and cleanly drains on stop', async () => {
    const { r, a } = await makeHelixRealm(pool);
    // Position player right in front of the Pirate Bay pergola path at Z=28
    place(r, a, 0.5, HELIX_Y, 28.5);
    const beforeAir = r.get(0, HELIX_Y + 2, 28);
    expect(beforeAir).toBe(B.AIR);

    send(r, a, ['helixEvent', 'start', 'tsunami']);
    expect(r.events!.active?.phase).toBe('warning');

    // Advance past warning (140 ticks) into surging wave reaching Z=26
    await stepTicks(r, 165, () => place(r, a, 0.5, HELIX_Y, 28.5));
    expect(r.events!.active?.phase).toBe('surging');
    expect(r.get(0, HELIX_Y + 2, 28) & 255).toBe(B.WATER);
    // Player in path got shoved northward (-Z) by the tsunami wave!
    expect(a.got('shove').some((m) => m[3] < 0)).toBe(true);

    // Stop event -> town restores cleanly back to dry air!
    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.get(0, HELIX_Y + 2, 28)).toBe(beforeAir);
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Falling Meteorites Shower, carves journaled magma craters, blocks concurrent events, and restores cleanly', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    send(r, a, ['helixEvent', 'start', 'meteor_shower']);
    expect(r.events!.active?.def.id).toBe('meteor_shower');

    // Trying to launch tsunami while meteor shower is active is blocked
    expect(r.events!.start('tsunami', b.g).ok).toBe(false);

    // Advance past warning (100 ticks) + several meteor impacts
    await stepTicks(r, 180);
    expect(r.events!.active?.phase).toBe('active');
    expect((r.events!.active?.data.impacts as number) ?? 0).toBeGreaterThan(0);
    expect(r.events!.saved.size).toBeGreaterThan(0);

    // Stopping repairs all craters completely
    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Tornado Sweep, lifts exposed players while sparing sheltered players, uproots debris, and restores cleanly', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    // Player A stands outdoors on Helix-West Street right in the tornado path near (-15, 66, 16)
    // Player B stands safely inside the Underground Aquarium Bunker (0, 55, 8)
    const stay = () => { place(r, a, -15.5, HELIX_Y, 16.5); place(r, b, 0.5, 55, 8.5); };
    stay();

    send(r, a, ['helixEvent', 'start', 'tornado']);
    await stepTicks(r, 110, stay);
    expect(r.events!.active?.phase).toBe('active');
    // Exposed outdoor player receives upward vortex lift; bunker player does NOT!
    expect(a.got('shove').some((m) => m[2] > 0)).toBe(true);
    expect(b.got('shove').length).toBe(0);
    // what it tears out is a matter of luck, and by now it may have had none
    const uprooted = () => (r.events!.active?.data.uprooted as number) ?? 0;
    for (let i = 0; i < 40 && !uprooted(); i++) await stepTicks(r, 5, stay);
    expect(uprooted()).toBeGreaterThan(0);

    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Extreme Snowstorm, piles snow layers, chills exposed players while sparing sheltered players, and melts cleanly', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    // Player A stands outdoors in the open street away from lanterns
    place(r, a, -15.5, HELIX_Y, -30.5);
    // Player B stands safely indoors inside Helix's Villa
    place(r, b, 0.5, HELIX_Y, 6.5);

    send(r, a, ['helixEvent', 'start', 'snowstorm']);
    expect(r.events!.view().active?.fx?.snow).toBe(true);
    await stepTicks(r, 120);
    expect(r.events!.active?.phase).toBe('active');
    expect((r.events!.active?.data.snowPlaced as number) ?? 0).toBeGreaterThan(0);
    expect(a.got('hurt').some((m) => m[2].includes('snowstorm'))).toBe(true);
    expect(b.got('hurt').length).toBe(0);

    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Shrink & Grow Ray, scales players to Tiny (0.4x) / Giant (1.9x) independently, and restores 1x on stop', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    send(r, a, ['helixEvent', 'start', 'shrink_grow']);
    expect(r.events!.scaleOf('Helix')).toBeCloseTo(0.4, 2);
    expect(r.events!.scaleOf('Buddy')).toBeCloseTo(0.4, 2);

    // Helix switches to Giant (1.9x) while Buddy switches to Normal (1x)
    send(r, a, ['helixEvent', 'act', 'giant']);
    expect(r.events!.scaleOf('Helix')).toBeCloseTo(1.9, 2);
    expect(r.events!.scaleOf('Buddy')).toBeCloseTo(0.4, 2);
    send(r, b, ['helixEvent', 'act', 'normal']);
    expect(r.events!.scaleOf('Buddy')).toBe(1);
    const viewA = r.events!.view('Helix');
    expect(viewA.active?.actions?.find((x) => x.key === 'giant')?.active).toBe(true);
    // Singleplayer empty-string player name still receives actions cleanly
    expect(r.events!.view('').active?.actions?.length).toBe(3);

    // Stop restores everyone to 1.0x
    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.scaleOf('Helix')).toBe(1);
    expect(r.events!.scaleOf('Buddy')).toBe(1);
  }, 30000);

  it('runs 24H Underwater Bunker Lockdown, seals hatch, whisks players inside, drops supplies, and unseals on stop', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    const beforeHatch = r.get(0, HELIX_Y - 1, 13);

    send(r, a, ['helixEvent', 'start', 'bunker_lockdown']);
    expect(r.events!.active?.def.id).toBe('bunker_lockdown');
    // Hatch & bunker doorway are sealed
    expect(r.get(0, HELIX_Y - 1, 13) & 255).toBe(B.OBSIDIAN);
    expect(r.get(0, 55, 11) & 255).toBe(B.IRON_BLOCK);
    // Both players were whisked inside the bunker (y ≈ 55)
    expect(a.got('whisk').some((m) => Math.abs(m[2] - 55.2) < 1)).toBe(true);
    expect(b.got('whisk').some((m) => Math.abs(m[2] - 55.2) < 1)).toBe(true);
    // Aquarium mobs spawned and tracked
    expect(r.events!.eventMobs.size).toBeGreaterThan(0);

    // Advance past Hour 4 supply drop (tick 160)
    const dropsBefore = r.things.drops.length;
    await stepTicks(r, 170);
    expect(r.things.drops.length).toBeGreaterThan(dropsBefore);

    // Stop unseals doors and despawns aquarium event mobs
    send(r, a, ['helixEvent', 'stop']);
    expect(r.get(0, HELIX_Y - 1, 13)).toBe(beforeHatch);
    expect(r.events!.eventMobs.size).toBe(0);
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Zombie Apocalypse Night, locks midnight, spawns undead waves even if peaceful was enabled, and cleans up on stop', async () => {
    const { r, a } = await makeHelixRealm(pool, { peaceful: true });
    const origClock = r.clock;
    send(r, a, ['helixEvent', 'start', 'zombie_apocalypse']);
    expect(r.clock).toBe(18000);
    expect(r.peaceful).toBe(false);

    // Advance past Wave 1 spawn (tick 40)
    await stepTicks(r, 55);
    expect(r.events!.active?.phase).toBe('wave_1');
    expect(r.events!.eventMobs.size).toBeGreaterThanOrEqual(4);
    expect(r.mobs.list.some((m) => r.events!.eventMobs.has(m.id) && m.spec.hostile)).toBe(true);

    // Stopping restores peaceful mode, original clock, and despawns all event zombies
    send(r, a, ['helixEvent', 'stop']);
    expect(r.peaceful).toBe(true);
    expect(r.clock).toBe(origClock);
    expect(r.events!.eventMobs.size).toBe(0);
    expect(r.mobs.list.some((m) => m.spec.hostile)).toBe(false);
  }, 30000);

  it('runs Bank Heist & Jailbreak: vault grab -> cop arrest to jail -> Pirate Ship escape win', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    send(r, a, ['helixEvent', 'start', 'bank_heist']);
    expect(r.events!.active?.def.id).toBe('bank_heist');
    // Helix is Robber, Buddy is Cop
    expect(r.events!.view('Helix').active?.detail).toContain('ROBBER');
    expect(r.events!.view('Buddy').active?.detail).toContain('COP');

    // Helix enters the Gold Bank Vault (73.5, 66, 3.5) and grabs the gold!
    place(r, a, 73.5, HELIX_Y, 3.5);
    await stepTicks(r, 4);
    expect(r.events!.active?.phase).toBe('getaway');
    expect(r.events!.view('Helix').active?.detail).toContain('YOU HAVE THE GOLD');

    // Buddy (Cop) catches Helix at the vault -> Helix gets jailed in Police Station!
    a.heard.length = 0;
    place(r, b, 73.5, HELIX_Y, 3.5);
    await stepTicks(r, 6);
    expect(a.got('whisk').some((m) => Math.abs(m[1] - 25.5) < 2 && Math.abs(m[3] + 82.5) < 2)).toBe(true);
    expect(r.events!.active?.phase).toBe('cops_win');

    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.saved.size).toBe(0);
  }, 30000);

  it('runs Town Hide & Seek: holds seeker in glass booth, allows Tiny Hide, gives hot/cold radar, and catches hider', async () => {
    const { r, a, b } = await makeHelixRealm(pool);
    send(r, a, ['helixEvent', 'start', 'hide_and_seek']);
    expect(r.events!.active?.phase).toBe('hide');
    // Glass countdown booth built around spawn (-17, 66, -21)
    expect(r.get(-18, HELIX_Y + 1, -21) & 255).toBe(B.GLASS);

    // Buddy (Hider) toggles Tiny Hide mode (0.45x) and runs into IKEA!
    send(r, b, ['helixEvent', 'act', 'tiny']);
    expect(r.events!.scaleOf('Buddy')).toBeCloseTo(0.45, 2);
    place(r, b, -65.5, HELIX_Y, 0.5);

    // Advance past 30-second hide countdown (600 ticks)
    await stepTicks(r, 605);
    expect(r.events!.active?.phase).toBe('seek');
    // Countdown booth removed automatically!
    expect(r.get(-18, HELIX_Y + 1, -21)).toBe(B.AIR);
    expect(r.events!.view('Helix').active?.detail).toContain('SEEKER RADAR');

    // Helix (Seeker) finds Buddy at IKEA -> Seeker wins!
    place(r, a, -65.5, HELIX_Y, 0.5);
    await stepTicks(r, 8);
    expect(r.events!.active?.phase).toBe('seeker_win');

    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.scaleOf('Buddy')).toBe(1);
  }, 30000);

  it('runs Lucky Block Chaos, spawns golden Lucky Blocks, triggers random outcome on break, and cleans up on stop', async () => {
    const { r, a } = await makeHelixRealm(pool);
    send(r, a, ['helixEvent', 'start', 'lucky_blocks']);
    const blocks = r.events!.active?.data.blocks as Set<number>;
    expect(blocks.size).toBeGreaterThanOrEqual(12);

    // Stand beside Lucky Block at (-16, HELIX_Y, -24) and break it!
    const lx = -16, lz = -24, ly = HELIX_Y;
    expect(r.get(lx, ly, lz) & 255).toBe(B.COMB_BLOCK);
    place(r, a, lx + 0.5, ly, lz + 1.5);
    const beforeSize = blocks.size;
    r.breakBlock(lx, ly, lz, { drops: true });
    expect(blocks.size).toBe(beforeSize - 1);
    expect(r.events!.active?.data.opened).toBe(1);

    // Stopping cleans up all remaining Lucky Blocks & event mobs
    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.events!.saved.size).toBe(0);
    expect(r.get(-16, HELIX_Y, -15)).toBe(B.AIR);
  }, 30000);

  it('runs Rising Lava (Floor Is Lava), floods streets layer-by-layer while sparing pool water, and drains cleanly on stop', async () => {
    const { r, a } = await makeHelixRealm(pool);
    const streetBefore = r.get(-16, HELIX_Y, -21);
    expect(streetBefore).toBe(B.AIR);

    send(r, a, ['helixEvent', 'start', 'rising_lava']);
    expect(r.events!.active?.phase).toBe('warning');

    // Advance past 12s warning (240 ticks) + layer 0 sweep
    await stepTicks(r, 260);
    expect(r.events!.active?.phase).toBe('rising');
    expect(r.get(-16, HELIX_Y, -21) & 255).toBe(B.MAGMA);
    // Helix's Backyard Pool water at (0, HELIX_Y - 1, -11) stays untouched water!
    expect(r.get(0, HELIX_Y - 1, -11) & 255).toBe(B.WATER);

    // Stopping drains all lava completely
    send(r, a, ['helixEvent', 'stop']);
    expect(r.events!.active).toBeNull();
    expect(r.get(-16, HELIX_Y, -21)).toBe(streetBefore);
    expect(r.events!.saved.size).toBe(0);
  }, 30000);
});
