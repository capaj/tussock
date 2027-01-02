import * as THREE from 'three';
import { BODIES, LOOKS, collar, drawBody, entityLight, handOver, plumage, plump, swayOf, strung, type Body, type BodyKey, type Motion, type Strung } from './entity/body.ts';
import { calm, critter, CRITTERS, drawCritter, type CritterKey } from './entity/birds.ts';
import { ACTS, FAR, type Act } from './entity/acts.ts';
import { Worn, tie } from './entity/collar.ts';
import { SPECIES } from './entity/species.ts';
import { still, Wanderer } from './entity/wanderer.ts';
import type { PartLight } from './render/fur.ts';
import type { HandState } from './render/hand.ts';
import { Hand } from './render/hand.ts';
import { Engine, PRESETS } from './render/engine.ts';
import { G } from './render/globals.ts';
import { pickBoxes } from './game/physics.ts';
import { iconSheet } from './render/icons.ts';
import { WorkerPool } from './world/pool.ts';
import { World } from './world/world.ts';
import { NETHER, realmOf } from './world/realms.ts';
import { Airs } from './render/airs.ts';
import { HEMP, LINE } from './render/cords.ts';

/**
 * Inspection view for the tools in /tools: puts the camera anywhere without starting a game.
 * Parameters: q seed x y|h z yaw pitch time lineup dist gap turn hold swing draw eat crack icons rain storm
 * and for what has wings: open beat flap flaps legs; for what carries somebody: rider
 * and for people: with (an item in their hands) act since (seconds) goes (since runs) into perch (the height of the seat, in metres), see entity/acts.ts,
 * far (how far away it is, in metres) level (how high the water there is) and for the way from one thing to the next: was left past
 */
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const engine = new Engine(canvas, PRESETS[(q.get('q') as keyof typeof PRESETS) ?? 'high']);
const fit = () => engine.resize(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio);
fit();
addEventListener('resize', fit);
const t0 = performance.now();
await engine.load(() => {});
const pool = new WorkerPool(Math.max(2, Math.min(12, navigator.hardwareConcurrency - 4)));
const world = new World(Number(q.get('seed') ?? 7), pool);
engine.attach(world);
const actNamed = (k: string): Act => ACTS.find((a) => a === k) ?? 'none';
const num = (k: string, d: number) => Number(q.get(k) ?? d);
engine.cam.pos.set(num('x', 0), num('y', 120), num('z', 0));
let above = q.has('y') ? -1 : num('h', 1.62);
engine.cam.yaw = num('yaw', 0);
engine.cam.pitch = num('pitch', 0);
engine.cam.fov = num('fov', 72);
engine.sky.setTime(num('time', 0.4));
if (q.has('rain')) engine.downpour.heaven = { closed: num('rain', 1), black: num('storm', 0) };
const shown: object[] = [], carried: object[][] = [], strings: Strung[][] = [], worn: Worn[] = [], riders: Wanderer[] = [], seat = new THREE.Vector3();
if (q.has('lineup')) {
  const each = (now: number, f: (k: BodyKey, body: Body, m: Motion, root: THREE.Matrix4, light: PartLight, i: number) => void) => {
    const keys = (q.get('lineup') || Object.keys(BODIES).join()).split(',') as BodyKey[], dist = num('dist', 4), gap = num('gap', 1.6), c = engine.cam, L = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
    const wide = keys.map((k) => SPECIES[k].w + gap - 1), whole = wide.reduce((a, w) => a + w, 0);
    keys.forEach((k, i) => {
      const num = (key: string, d: number) => { const all = q.get(key)?.split(','); return all ? Number(all[i % all.length]) : d; }, is = (key: string) => num(key, 0) > 0, key = (k: string) => { const all = q.get(k)?.split(','); return all?.[i % all.length] ?? ''; }; // a list gives each creature its own value
      const s = wide.slice(0, i).reduce((a, w) => a + w, wide[i]! / 2) - whole / 2, x = c.pos.x - Math.sin(c.yaw) * dist + Math.cos(c.yaw) * s, z = c.pos.z - Math.cos(c.yaw) * dist - Math.sin(c.yaw) * s, y = world.topSolid(Math.floor(x), Math.floor(z), false) + 1, full = plump(k, num('swell', 0));
      const m: Motion = { stride: num('stride', 0) + (q.has('walk') ? now * 1.5 : 0), gait: num('gait', 0), veer: num('veer', 0), side: num('side', 0), aloft: num('aloft', 0), rise: num('rise', 0), bliss: num('bliss', 0), time: (q.has('now') ? num('now', 0) : now) + (q.has('act') ? 30 + i * 10 : 0), headYaw: num('look', 0.2), headPitch: num('nod', 0.05), graze: num('graze', 0), strike: num('strike', 0), air: num('air', 0), swell: q.has('far') ? num('far', 0) / FAR : num('swell', 0), level: num('level', 0), tilt: num('tilt', 0), ...(SPECIES[k].winged ? { wings: { open: num('open', 0), beat: num('beat', 0) + (q.has('flaps') ? now * num('flaps', 1.4) : 0), flap: num('flap', 0), hold: num('legs', 0) } } : {}), ire: num('ire', 0), sit: num('sit', 0), seat: num('perch', 0), act: actNamed(key('act')), into: num('into', 1), since: num('since', 0) + (q.has('goes') ? now : 0), ...(q.has('was') ? { deeds: [[key('was'), num('left', 1), num('past', 0)], [key('act'), num('into', 1), num('since', 0) + (q.has('goes') ? now : 0)]].map(([a, into, since]) => ({ it: actNamed(a as string), into: into as number, since: since as number, thing: key('with') || null, sits: num('sit', 0) > 0.5, far: num('far', 0), level: num('level', 0) })) } : {}), thing: key('with') || null, held: is('held') || !!key('with'), packed: is('packed'), sheared: is('sheared'), dye: num('dye', -1), seed: 0.3 + i * 0.1, saddled: is('saddled'), tame: is('tame'), gleam: is('gleam'), collar: num('collar', 0), mad: is('mad'), beg: num('beg', 0), fade: num('fade', 0), mood: num('mood', 1), shut: is('shut') };
      f(k, LOOKS[k]?.[num('coat', i) % LOOKS[k]!.length] ?? BODIES[k], m, new THREE.Matrix4().makeRotationY(c.yaw + num('turn', 0.6)).setPosition(x, y + num('off', 0) + (1 - full) * SPECIES[k].h * 0.5, z).scale(new THREE.Vector3().setScalar((SPECIES[k].scale ?? 1) * full)), entityLight(world.lightAt(Math.floor(x), y, Math.floor(z)), L), i);
    });
  };
  engine.fur.collect = (f) => each(f.now, (k, body, m, root, light, i) => { const dye = (): [number, number, number] => (q.has('dyed') ? [0.05, 0.33, 0.36] : [0.62, 0.17, 0.07]); drawBody(engine.fur, body, m, root, light, 1, 0, 1, dye, (shown[i] ??= {}), SPECIES[k].h); plumage(engine.wings, engine.fur, body, m, light, 0, shown[i]!, SPECIES[k].h); collar(engine.fur, body, m, (worn[i] ??= new Worn()), light, SPECIES[k].scale ?? 1, dye, shown[i]!, SPECIES[k].h, f.now); });
  if (q.has('rider')) engine.boxes.collect.push((f) => each(f.now, (k, body, m, root, light, i) => {
    const [y, z] = SPECIES[k].back ?? [1, 0], s = swayOf(body, m, y, z), heading = engine.cam.yaw + num('turn', 0.6), sin = Math.sin(heading), cos = Math.cos(heading), who = (riders[i] ??= new Wanderer());
    seat.set(0, y - 0.75, z).applyMatrix4(root);
    who.pose(seat.x, seat.y, seat.z, heading, 0, { ...still(), sit: 1, astride: 1, time: m.time, headPitch: m.tilt * 0.6 }, { ...s, x: s.x * cos + s.z * sin, z: s.z * cos - s.x * sin, heading, trot: 0, run: 0, stride: m.stride, nod: 0 });
    who.draw(engine.fur, [null, null, null, null], light, 0, false);
  }));
  engine.cords.collect.push((f) => worn.forEach((w, i) => tie(engine.cords, f, w, i)));
  engine.boxes.collect.push((f) => each(f.now, (_k, body, m, root, light, i) => { handOver(engine.boxes, body, m, root, light, (carried[i] ??= [])); strung(body, root, (strings[i] ??= [])); }));
  engine.cords.collect.push(() => strings.forEach((l, i) => l.forEach((s, j) => engine.cords.rope(-(i * 4 + j + 2), s.a, s.b, s.a.distanceTo(s.b) * s.loose, s.thick ? HEMP : LINE))));
}
if (q.has('small')) {
  const keys = (q.get('small') || Object.keys(CRITTERS).join()).split(',') as CritterKey[], dist = num('dist', 1.2), gap = num('gap', 0.5);
  engine.fur.collect = (f) => {
    const c = engine.cam, L = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, rows = num('rows', 1), per = Math.ceil(keys.length / rows);
    keys.forEach((k, i) => {
      const col = i % per, row = Math.floor(i / per), s = (col - (per - 1) / 2) * gap, d = dist + row * num('deep', 0.8), x = c.pos.x - Math.sin(c.yaw) * d + Math.cos(c.yaw) * s, z = c.pos.z - Math.cos(c.yaw) * d - Math.sin(c.yaw) * s, y = q.has('air') ? c.pos.y + num('up', -0.1) : world.topSolid(Math.floor(x), Math.floor(z), false) + 1 + num('up', 0), k2 = critter(k);
      const m = { ...calm(), time: f.now, seed: 0.2 + i * 0.13, open: num('open', 0), beat: num('beat', 0) + (q.has('flap') ? f.now * num('flap', 2) : 0), lift: num('lift', 0), fly: num('fly', 0), flare: num('flare', 0), headYaw: num('look', 0.25), headPitch: num('nod', 0), peck: num('peck', 0), gape: num('gape', 0), stride: q.has('walk') ? f.now * 0.4 : 0, gait: q.has('walk') ? 1 : 0, swim: q.has('swim') };
      drawCritter(engine.fur, engine.wings, k2, m, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(num('tip', 0), c.yaw + num('turn', 0.7), num('roll', 0), 'YXZ')).setPosition(x, y, z), entityLight(world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z)), L), 1, d, 0, (shown[i] ??= {}));
    });
  };
}
if (q.has('hold')) {
  const hand = new Hand(), other = new Hand(true), light = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, st: HandState = { away: false, item: q.get('hold') || null, runed: q.has('runed'), swing: num('swing', 0), pace: num('pace', 0), walked: num('walked', 0), eat: num('eat', -1), draw: num('draw', -1), guard: q.has('guard'), pet: num('pet', -1), turnX: 0, turnY: 0, lift: 0, light };
  engine.boxes.collect.push((f) => { const p = engine.cam.pos; entityLight(world.lightAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)), light); hand.update(f.dt, st, engine.boxes, engine.fur, engine.outW / engine.outH); other.update(f.dt, { ...st, item: q.get('aside') }, engine.boxes, engine.fur, engine.outW / engine.outH); });
}
if (q.has('crack')) {
  const [x, y, z, k] = q.get('crack')!.split(',').map(Number) as [number, number, number, number];
  engine.fx.crack(x, y, z, k);
  setInterval(() => engine.fx.select({ x, y, z, boxes: pickBoxes((a, b, c) => world.get(a, b, c), x, y, z, world.get(x, y, z)) }), 300);
}
if (q.has('icons')) {
  const c = iconSheet(engine.renderer, 96).canvas;
  Object.assign(c.style, { position: 'fixed', inset: '0', background: '#2b2a26', zIndex: '9' });
  document.body.append(c);
}
const airs = new Airs();
let last = performance.now(), frames = 0;
const loop = (now: number) => {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  pool.pump(8);
  if (above >= 0) { const p = engine.cam.pos, g = world.topSolid(Math.floor(p.x), Math.floor(p.z), false); if (g > 0) { p.y = g + 1 + above; above = -1; } }
  airs.update(dt, world, engine.sky, engine.cam.pos.x, engine.cam.pos.z, false);
  engine.sky.setTime(num('time', 0.4));
  G.uCave.value = realmOf(engine.cam.pos.x) === NETHER ? 1 : num('cave', 0);
  engine.underground = num('cave', 0) > 0;
  engine.render(dt, now / 1000);
  if (++frames % 120 === 0) engine.view.collect();
};
requestAnimationFrame(loop);
Object.assign(window, { __t: { engine, world, pool, q, started: performance.now() - t0, ready: true } });
