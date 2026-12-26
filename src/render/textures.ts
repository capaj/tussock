import * as THREE from 'three';
import { MATERIALS } from '../data/materials.ts';
import { PICTURES } from '../data/pictures.ts';
import { LATTICE } from '../core/lattice.ts';
import { G } from './globals.ts';

const base = () => new URL('textures/', document.baseURI).href;

async function bitmap(url: string, size?: number): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (size) Object.assign(o, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  return createImageBitmap(await res.blob(), o);
}

interface Stack { files: string[]; /** Colours, not numbers. */ colour: boolean; repeat: boolean; }
/** Loads pictures of one size into texture arrays, uploading each layer as soon as it is decoded. `from`: where they are. */
async function stacks(r: THREE.WebGLRenderer, size: number, lists: readonly Stack[], progress: (f: number) => void, from = base()): Promise<WebGLTexture[]> {
  const gl = r.getContext() as WebGL2RenderingContext, levels = Math.log2(size) + 1, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  r.resetState();
  const made = lists.map(({ files, colour, repeat }) => {
    const t = gl.createTexture()!, wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, colour ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, files.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, wrap);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, size >= 1024 ? 8 : 4);
    return t;
  });
  const jobs = lists.flatMap((l, i) => l.files.map((f, layer) => [f, made[i]!, layer] as const)), all = jobs.length;
  let done = 0;
  const run = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const b = await bitmap(from + j[0], size);
      r.resetState();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, j[1]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, j[2], size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      r.resetState(); // somebody may draw before the next one is there
      b.close();
      progress(++done / all);
    }
  };
  await Promise.all(Array.from({ length: 8 }, run));
  r.resetState();
  for (const t of made) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  r.resetState();
  return made;
}

/** Loads some materials: one array for the colours and one for the shapes of the surfaces. */
export const loadSurfaces = (r: THREE.WebGLRenderer, size: number, names: readonly string[], progress: (f: number) => void, from?: string) =>
  stacks(r, size, [{ files: names.map((n) => `${n}.a.avif`), colour: true, repeat: true }, { files: names.map((n) => `${n}.n.avif`), colour: false, repeat: true }], progress, from);

let current: WebGLTexture[] = [];
/** Loads the whole library of materials. */
export async function loadMaterials(r: THREE.WebGLRenderer, size: number, progress: (f: number) => void) {
  const made = await loadSurfaces(r, size, MATERIALS.map((m) => m.name), progress);
  G.uMatA.value = new THREE.ExternalTexture(made[0]!);
  G.uMatN.value = new THREE.ExternalTexture(made[1]!);
  for (const t of current) r.getContext().deleteTexture(t); // replaced by another resolution
  current = made;
}

/** Loads the pictures for the walls. */
export async function loadPictures(r: THREE.WebGLRenderer, size: number) {
  const [t] = await stacks(r, size, [{ files: PICTURES.map((_, i) => `pictures/${i}.avif`), colour: true, repeat: false }], () => {});
  G.uPics.value = new THREE.ExternalTexture(t!);
}

export async function loadShared() {
  const tex = async (name: string, filter: THREE.MagnificationTextureFilter, mips: boolean) => {
    const t = new THREE.Texture(await bitmap(base() + name));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = filter;
    t.minFilter = mips ? THREE.LinearMipmapLinearFilter : filter;
    t.generateMipmaps = mips;
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = mips ? 8 : 1;
    t.needsUpdate = true;
    return t;
  };
  const [blue, water] = await Promise.all([tex('bluenoise.png', THREE.NearestFilter, false), tex('water.png', THREE.LinearFilter, true)]);
  G.uBlue.value = blue;
  layNoise();
  return { water };
}
/** The lattice behind the smooth noise of the shaders. */
export function layNoise() {
  const noise = new THREE.DataTexture(LATTICE, 256, 256, THREE.RedFormat, THREE.UnsignedByteType);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  G.uNoise.value = noise;
}
