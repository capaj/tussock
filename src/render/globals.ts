import * as THREE from 'three';
import { MATERIALS } from '../data/materials.ts';
import { PALETTE } from '../data/palette.ts';

const u = <T>(value: T) => ({ value });

/** The colours of the palette, two of them in four numbers: there are few places for uniforms, above all in a headset. `tone` in terrain.ts takes them apart again. */
const half = THREE.DataUtils.toHalfFloat, palette = Uint32Array.from({ length: Math.ceil(PALETTE.length / 2) * 4 }, (_, i) => { const p = PALETTE[i >> 1] ?? [1, 1, 1, 0], k = (i & 1) * 2; return (half(p[k]!) | (half(p[k + 1]!) << 16)) >>> 0; });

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
  /** Which world this is: 0 the one with a sun, 1 the Nether, 2 the End. See world/realms.ts. */
  uRealm: u(0),
  /** Light that is everywhere, also where none comes from. Next to nothing at home, but nobody has to grope about in the Nether. */
  uDeep: u(new THREE.Vector3(0.0035, 0.004, 0.006)),
  /** The colour of the light that does not come from fire: that of crystals, but violet around a portal. */
  uCool: u(new THREE.Vector3(0.22, 0.80, 1.0)),
  uAmbient: u<THREE.Texture | null>(null),
  uBlue: u<THREE.Texture | null>(null),
  /** 256 x 256 random values behind the smooth noise of all shaders. */
  uNoise: u<THREE.Texture | null>(null),
  /** How far the simulation moved the strands of every coat of fur, see coats.ts. */
  uCoats: u<THREE.Texture | null>(null),
  uMatA: u<THREE.Texture | null>(null),
  uMatN: u<THREE.Texture | null>(null),
  /** What hangs in frames, see pictures.ts. */
  uPics: u<THREE.Texture | null>(null),
  uLayer: u(layerInfo),
  uPalette: u(palette),
  uSkyLut: u<THREE.Texture | null>(null),
  /** Entities that push grass aside: xyz render space, w radius. */
  uPush: u(Array.from({ length: 12 }, () => new THREE.Vector4(0, -999, 0, 0))),
  /** How many of them are close enough to see it. */
  uPushes: u(12),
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
  /** How far the sky has closed, how much comes down, how black it is, all 0..1, and how rough the wind makes the water. */
  uWeather: u(new THREE.Vector4()),
  /** How wet and how white with new snow the land is, 0..1, whether drops make rings on it, and within how many metres of the camera the roofs are known. */
  uGround: u(new THREE.Vector4(0, 0, 0, 92)),
  /** Lightning: from where, and how bright it is at this moment. */
  uFlash: u(new THREE.Vector4(0, 1, 0, 0)),
  /**
   * Two maps in one texture. Red and green, 256 x 256 blocks around the camera: the height of the highest block that keeps rain off, and how much of that block is filled.
   * Blue and alpha, 4 x 4 km around the camera: from which height on it snows, and 0 where nothing ever comes down.
   */
  uLand: u<THREE.Texture | null>(null),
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
