import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Fitting } from '../src/game/fitting.ts';
import type { Game } from '../src/game/game.ts';
import { free } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';

const Y = 11, FEET = 0.5;
type At = (x: number, y: number, z: number) => number;
/** Meadow as far as one can see, with whatever `more` puts there. The person stands at 0, a mirror two and a half steps to the north of them. */
const land = (more: At = () => -1): At => (x, y, z) => { if (x === 0 && z === -3 && (y === Y || y === Y + 1)) return B.MIRROR | (y - Y) * 8 << 8; const v = more(x, y, z); return v >= 0 ? v : y < Y ? B.TURF : 0; };
/** Where the camera comes to rest, how it looks, and how much of the width is left to it. */
const taken = (get: At, w = 1600, h = 900, from = 0.34) => {
  const cam = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, fov: 60, shift: 0 }, engine = { outW: w, outH: h, cam, post: { cut() {} } };
  const f = Fitting.mirror({ get, engine, player: { body: { x: FEET, y: Y, z: FEET } }, world: { lightAt: () => ({ sky: 15, block: 0, warm: 0, cool: 0 }) } } as unknown as Game, 0.5, -2.5);
  f.clear(from, 1);
  for (let i = 0; i < 90; i++) f.shoot(cam, i / 30, 1 / 30);
  const dx = cam.pos.x - FEET, dz = cam.pos.z - FEET;
  return { cam, away: Math.hypot(dx, dz), up: cam.pos.y - Y, cell: [Math.floor(cam.pos.x), Math.floor(cam.pos.y), Math.floor(cam.pos.z)] as const, side: Math.atan2(dx, dz) };
};
/** From the camera one can see somebody down to their boots, and nothing sits on the lens. */
const good = (get: At, t: ReturnType<typeof taken>) => {
  expect(get(...t.cell) & 255).toBe(0);
  expect(free(get, t.cam.pos.x, t.cam.pos.y - 0.18, t.cam.pos.z, 0.3, 0.36)).toBe(true);
  for (let k = 0.06; k < 1; k += 0.02) for (const y of [0.15, 1.7]) { const x = FEET + (t.cam.pos.x - FEET) * k, z = FEET + (t.cam.pos.z - FEET) * k, h = Y + y + (t.up - y) * k; expect(B.SOLID[get(Math.floor(x), Math.floor(h), Math.floor(z)) & 255], `${k.toFixed(2)} of the way, ${y} m up`).toBeFalsy(); }
};

describe('somebody in front of a mirror', () => {
  it('is seen from a few steps away in open country, on any screen', () => {
    for (const [w, h, from] of [[1600, 900, 0.34], [844, 390, 0.61], [667, 375, 0.61], [3440, 1440, 0.2]] as const) {
      const get = land(), t = taken(get, w, h, from);
      good(get, t);
      expect(t.away).toBeGreaterThan(3);
      expect(t.cam.fov).toBeLessThan(50);
    }
  });
  it('is never looked at over a step in the land: grass on it would be right in front of the lens', () => {
    // one step up, at every distance, on one side or all around
    for (let d = 2; d <= 6; d++) for (const round of [false, true]) {
      const get = land((x, y, z) => ((round ? Math.max(Math.abs(x), Math.abs(z)) >= d : z <= -d) && y === Y ? B.TURF : -1)), t = taken(get, 844, 390, 0.61);
      good(get, t);
      expect(B.SOLID[get(t.cell[0], Y, t.cell[2]) & 255], `step at ${d}`).toBeFalsy();
    }
  });
  it('and not out of the reeds', () => {
    const get = land((x, y, z) => (Math.hypot(x, z) > 2.5 && Math.hypot(x, z) < 6 && (x * 7 + z * 3) % 2 === 0 && (y === Y || y === Y + 1) ? B.REED : -1)), t = taken(get);
    expect(get(...t.cell) & 255).toBe(0);
  });
  it('in a small room full of furniture rather over a crate than right into the face', () => {
    // five by five, crates along all walls but the one with the mirror; and a passage between two rows of crates
    const room = land((x, y, z) => (y < Y ? B.TURF : Math.max(Math.abs(x), Math.abs(z)) >= 3 ? B.BRICK : y === Y && Math.max(Math.abs(x), Math.abs(z)) === 2 && z !== -2 ? B.CRATE : 0));
    const passage = land((x, y, z) => (y < Y ? B.TURF : Math.abs(x) >= 2 || Math.abs(z) >= 3 ? B.BRICK : y === Y && z !== 0 ? B.CRATE : 0));
    for (const get of [room, passage]) {
      const t = taken(get);
      expect(t.away).toBeGreaterThan(1.7);
      expect(get(...t.cell) & 255).toBe(0);
      expect(free(get, t.cam.pos.x, t.cam.pos.y - 0.18, t.cam.pos.z, 0.3, 0.36)).toBe(true);
    }
  });
  it('fits into the picture from head to boots', () => {
    for (const get of [land(), land((x, y, z) => (Math.max(Math.abs(x), Math.abs(z)) >= 2 && y === Y ? B.STONE : -1)), land((x, y) => (Math.abs(x) >= 1 && y >= Y ? B.STONE : -1))]) {
      const { cam, away, up } = taken(get), half = (cam.fov * Math.PI) / 360, at = (y: number, d: number) => Math.atan((y - up) / d) - cam.pitch;
      expect(at(0.02, away - 0.25)).toBeGreaterThan(-half);
      expect(at(1.95, away - 0.25)).toBeLessThan(half);
    }
  });
});
