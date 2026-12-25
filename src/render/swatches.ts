import * as THREE from 'three';
import { MATERIALS, mat } from '../data/materials.ts';
import { G } from './globals.ts';
import { loadSurfaces } from './textures.ts';

/** Everything that people wear is made of these. */
export const CLOTH = ['leather', 'weave', 'knit', 'metal', 'wool', 'thatch', 'leaves_oak'] as const;

const srgb = (c: number) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.min(1, c) ** (1 / 2.4) - 0.055));
/** One pixel for each material. */
const plain = (px: number[][], colour: boolean) => { const t = new THREE.DataArrayTexture(Uint8Array.from(px.flat()), 1, 1, px.length); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

/** The materials of clothes in small textures of their own, for a page that has no use for all the others. Until their pictures have arrived, each is of one colour. */
export class Swatches {
  /** The layer of each material of the library, see FurRenderer. */
  readonly layers: readonly number[] = MATERIALS.map((m) => Math.max(0, (CLOTH as readonly string[]).indexOf(m.name)));
  readonly u = {
    uMatA: { value: plain(CLOTH.map((n) => [...MATERIALS[mat(n)]!.mean.map(srgb), 255]), true) as THREE.Texture },
    uMatN: { value: plain(CLOTH.map((n) => [128, 128, Math.round(255 * MATERIALS[mat(n)]!.rough), 255]), false) as THREE.Texture },
    uLayer: { value: MATERIALS.map((_, i) => (CLOTH[i] ? G.uLayer.value[mat(CLOTH[i])]! : new THREE.Vector4())) },
  };
  private real: Promise<void> | null = null;
  /** Fetches the pictures, which lie below `from`. */
  load(r: THREE.WebGLRenderer, size: number, from: string): Promise<void> {
    return (this.real ??= loadSurfaces(r, size, CLOTH, () => {}, from).then(([a, n]) => {
      for (const [u, t] of [[this.u.uMatA, a], [this.u.uMatN, n]] as const) { u.value.dispose(); u.value = new THREE.ExternalTexture(t!); }
    }, (e) => { this.real = null; throw e; }));
  }
}
