import * as THREE from 'three';
import { MATERIALS } from '../data/materials.ts';
import { BRASS, DYES, POLISHED, POOL, SILVER } from '../world/blocks.ts';

const u = <T>(value: T) => ({ value });

const palette = Array.from({ length: 22 }, () => new THREE.Vector3(1, 1, 1));
palette[1]!.set(0.95, 0.50, 0.30); // copper
palette[2]!.set(0.78, 0.79, 0.82); // iron
palette[3]!.set(0.21, 0.41, 0.135); // cactus ribs
palette[4]!.set(0.085, 0.20, 0.06); // and the grooves between them
palette[5]!.set(0.62, 0.40, 0.20); // lamp glass without light
palette[6]!.set(0.27, 0.28, 0.31); // blackened iron
palette[7]!.set(2.15, 0.6, 0.025); // honey
palette[8]!.set(1.05, 0.46, 0.05); // resin
palette[9]!.set(1.25, 0.30, 0.16); // red paint on wood
palette[SILVER]!.set(0.62, 0.67, 0.65); // the glass of mirrors
palette[POLISHED]!.set(0.82, 0.40, 0.21); // and the edge around it
palette[BRASS]!.set(2.30, 1.50, 0.52); // bells
palette[POOL]!.set(0.10, 0.27, 0.33); // water in a cauldron
DYES.forEach((d, i) => palette[10 + i]!.set(d[2] / 0.72, d[3] / 0.72, d[4] / 0.72));

const layerInfo = MATERIALS.map((m) => new THREE.Vector4(1 / m.tile, m.perBlock, m.parallax / m.tile, m.metal));

/** Uniforms shared by reference with every material; writing a value here updates the whole renderer. */
/** Most lights others can carry into the picture at once. */
export const LAMPS = 6;

export const G = {
  uTime: u(0),
  uFrame: u(0),
  uCam: u(new THREE.Vector3()),
  uOrigin: u(new THREE.Vector3()),
  uCamCell: u(new THREE.Vector3()),
  uCamBase: u(new THREE.Vector3()),
  uViewProj: u(new THREE.Matrix4()),
  uInvViewProj: u(new THREE.Matrix4()),
  uPrevViewProj: u(new THREE.Matrix4()),
  uClearViewProj: u(new THREE.Matrix4()),
  /** Camera ray basis: forward, right * tan(fov/2), up * tan(fov/2), all in render space. */
  uRayF: u(new THREE.Vector3(0, 0, -1)),
  uRayR: u(new THREE.Vector3(1, 0, 0)),
  uRayU: u(new THREE.Vector3(0, 1, 0)),
  uJitter: u(new THREE.Vector2()),
  /** near, far, 1/near, 1/far */
  uNF: u(new THREE.Vector4(0.08, 3000, 12.5, 1 / 3000)),
  uRes: u(new THREE.Vector2(1, 1)),
  uWind: u(new THREE.Vector4(0.8, 0.6, 1, 0)),
  uLightDir: u(new THREE.Vector3(0.4, 0.7, 0.3)),
  uLightColor: u(new THREE.Vector3(10, 9, 8)),
  uSunDir: u(new THREE.Vector3(0.4, 0.7, 0.3)),
  uMoonDir: u(new THREE.Vector3(-0.4, -0.7, -0.3)),
  uNight: u(0),
  uAmbient: u<THREE.Texture | null>(null),
  uBlue: u<THREE.Texture | null>(null),
  /** 256 x 256 random values behind the smooth noise of all shaders. */
  uNoise: u<THREE.Texture | null>(null),
  /** How far the simulation moved the strands of every coat of fur, see coats.ts. */
  uCoats: u<THREE.Texture | null>(null),
  uMatA: u<THREE.Texture | null>(null),
  uMatN: u<THREE.Texture | null>(null),
  uLayer: u(layerInfo),
  uPalette: u(palette),
  uSkyLut: u<THREE.Texture | null>(null),
  /** Entities that push grass aside: xyz render space, w radius. */
  uPush: u(Array.from({ length: 12 }, () => new THREE.Vector4(0, -999, 0, 0))),
  /** Light carried by the player: rgb and reach. */
  uTorch: u(new THREE.Vector4(0, 0, 0, 0)),
  /** Where it is carried, relative to the camera. */
  uTorchAt: u(new THREE.Vector3()),
  /** Lights carried by others: how many, where relative to the camera and how far they reach, and their colour. */
  uLamps: u(0),
  uLampAt: u(Array.from({ length: LAMPS }, () => new THREE.Vector4())),
  uLampHue: u(Array.from({ length: LAMPS }, () => new THREE.Vector3())),
  uSubmerged: u(0),
  /** Eyes that see in the dark, 0..1. */
  uOwl: u(0),
  /** How close to the camera nothing grows, in metres: 0 for somebody's own eyes, more for a camera that looks at them. */
  uBare: u(0),
  /** Height of the water surface above a diving camera. */
  uWaterTop: u(64),
  /** 0 under the open sky, 1 deep inside a cave: haze and god rays belong outdoors. */
  uCave: u(0),
  /** 1 while the picture in a mirror is drawn: the player is in it from outside, and what they hold in front of the camera is not. */
  uGlass: u(0),
  /** Width of an output pixel one metre away. */
  uPix: u(0.001),
  /** Distance where grass blades and leaves end; the block textures take over there. */
  uDetailEnd: u(new THREE.Vector2(130, 120)),
};
