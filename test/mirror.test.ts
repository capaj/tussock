import { describe, expect, it } from 'vitest';
import { ITEMS, RECIPES, craft, item } from '../src/game/items.ts';
import { pickBoxes } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';
import { meshChunk } from '../src/world/mesher.ts';
import { CS } from '../src/world/gen/generate.ts';
import { PAD, PW } from '../src/world/light.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, one = (key: string, n = 1) => ({ key, n });
const mirrors = (w: Workshop) => [...w.cells].filter(([, v]) => (v & 255) === B.MIRROR).map(([k, v]) => [...k.split(',').map(Number), v >> 8]);
/** On the ground, or already picked up by whoever stands two steps away. */
const back = (w: Play) => lying(w) + w.has('mirror');
const lying = (w: Workshop) => w.things.drops.filter((d) => d.s.key === 'mirror').reduce((n, d) => n + d.s.n, 0);
/** Somebody has just put one up in front of them, two steps to the north. */
const hung = (mode: 'survival' | 'creative' = 'survival') => { const w = new Play(); w.player.mode = mode; w.hands(one('mirror'), null); w.face(0, 10, -2); w.act(1, { use: true }); w.act(3); return w; };

describe('a mirror', () => {
  it('is made of glass, planks of any wood and copper', () => {
    const G = 'glass', C = 'copper_ingot';
    for (const wood of [...ITEMS.keys()].filter((k) => k.endsWith('_planks'))) expect(craft([wood, G, wood, wood, G, wood, wood, C, wood], 3), wood).toMatchObject({ out: 'mirror', count: 1 });
    expect(craft(['oak_planks', G, 'birch_planks', 'oak_planks', G, 'oak_planks', 'oak_planks', C, 'oak_planks'], 3)?.out).toBe('mirror');
    expect(craft(['oak_planks', G, 'oak_planks', 'oak_planks', G, 'oak_planks', 'oak_planks', 'iron_ingot', 'oak_planks'], 3)?.out).not.toBe('mirror');
    expect(RECIPES.filter((r) => r.out === 'mirror').length).toBe(1);
    expect(item('mirror').voxel).toBe(B.MIRROR);
  });
  it('is two blocks tall and looks at whoever puts it up, from every side', () => {
    for (const [x, z, facing] of [[0, -2, 0], [-2, 0, 1], [0, 2, 2], [2, 0, 3]] as const) {
      const w = new Play();
      w.hands(one('mirror', 2), null);
      w.face(x, 10, z);
      w.act(1, { use: true });
      expect(mirrors(w)).toEqual([[x, Y, z, facing], [x, Y + 1, z, facing | 8]]);
      expect(w.player.inv.main).toEqual(one('mirror'));
      // the glass is on that side: whoever comes from there meets the frame, whoever comes from behind has room to spare
      const [b] = pickBoxes(w.get, x, Y, z, w.get(x, Y, z)), c = [(b![0]! + b![3]!) / 2 - 0.5, (b![2]! + b![5]!) / 2 - 0.5];
      expect(Math.sign(c[0]!) || 0).toBe(Math.sign(x)); expect(Math.sign(c[1]!) || 0).toBe(Math.sign(z));
    }
  });
  it('needs ground to stand on and room for its upper half', () => {
    const w = new Play();
    w.hands(one('mirror'), null);
    w.put(0, Y + 1, -2, B.STONE);
    w.face(0, 10, -2);
    w.act(1, { use: true });
    expect([mirrors(w), w.player.inv.main]).toEqual([[], one('mirror')]);
    w.world.set(0, Y + 1, -2, 0);
    w.put(0, Y + 1, -3, B.STONE); // against the side of a block that hangs in the air above solid ground
    w.face(0, Y + 1, -3);
    w.act(6); w.act(1, { use: true });
    expect(mirrors(w)).toEqual([]);
  });
  it('comes down as one piece, whichever half is broken', () => {
    for (const half of [0, 1]) {
      const w = hung();
      expect(mirrors(w).length).toBe(2);
      w.hands(one('iron_axe'), null);
      w.face(0, Y + half, -2);
      for (let i = 0; i < 80 && mirrors(w).length; i++) w.act(1, { dig: true });
      w.live(4);
      expect([mirrors(w), back(w)], half ? 'the upper half' : 'the lower half').toEqual([[], 1]);
    }
  });
  it('gives nothing back in creative mode, and leaves nothing behind either', () => {
    const w = hung('creative');
    w.creative = true;
    w.face(0, Y + 1, -2);
    w.act(1, { dig: true });
    w.live(4);
    expect([mirrors(w), lying(w)]).toEqual([[], 0]);
  });
  it('falls once when the ground below it goes, or when something blows up beside it', () => {
    const w = hung();
    w.world.set(0, 10, -2, 0);
    w.live(6);
    expect([mirrors(w), lying(w)]).toEqual([[], 1]);
    for (let i = 0; i < 12; i++) {
      const v = hung();
      v.explode(0.5, Y + 0.5, -3.5, 3, 'a test');
      v.live(4);
      expect(mirrors(v)).toEqual([]);
      expect(lying(v)).toBeLessThanOrEqual(1);
    }
  });
  it('shows whoever clicks on it, either half, whatever they hold', () => {
    const w = hung();
    for (const [half, right, left] of [[0, 'stone', null], [1, 'iron_pick', 'torch'], [1, null, null]] as const) {
      w.opened.length = 0;
      w.hands(right && one(right, 1), left && one(left, 1));
      w.face(0, Y + half, -2);
      w.act(1, { use: true }); w.act(6);
      expect(w.opened).toEqual([`mirror 0,${Y + half},-2`]);
    }
    expect([mirrors(w).length, w.stats.placed]).toEqual([2, 1]); // nothing was built against it
    // from behind as well
    w.player.body.put(0.5, Y, -4.5); w.opened.length = 0;
    w.face(0, Y, -2); w.act(1, { use: true });
    expect(w.opened).toEqual([`mirror 0,${Y},-2`]);
  });
  it('is drawn as two halves with one reflection between them', () => {
    const H = 32, blocks = new Uint16Array(PW * PW * H), set = (x: number, y: number, z: number, v: number) => { blocks[((z + PAD) * PW + x + PAD) * H + y] = v; };
    for (const [x, f] of [[4, 0], [9, 3]] as const) { set(x, 9, 5, B.STONE); set(x, 10, 5, B.voxel(B.MIRROR, f)); set(x, 11, 5, B.voxel(B.MIRROR, f | 8)); }
    const { emitters, solid } = meshChunk({ blocks, H, cx: 0, cz: 0, climate: new Uint8Array(CS * CS), seed: 1 });
    expect([...emitters]).toEqual([4, 10, 5, 128, 9, 10, 5, 131]);
    expect(solid.quads).toBeGreaterThan(20);
  });
});
