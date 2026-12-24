import * as THREE from 'three';
import { MATERIALS } from '../data/materials.ts';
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

let current: WebGLTexture[] = [];
/** Loads the material library into two texture arrays, uploading each layer as soon as it is decoded. */
export async function loadMaterials(r: THREE.WebGLRenderer, size: number, progress: (f: number) => void) {
  const gl = r.getContext() as WebGL2RenderingContext;
  const n = MATERIALS.length, levels = Math.log2(size) + 1;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const make = (format: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, size, size, n);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, size >= 1024 ? 8 : 4);
    return t;
  };
  r.resetState();
  const color = make(gl.SRGB8_ALPHA8), normal = make(gl.RGBA8);
  let done = 0;
  const jobs = MATERIALS.flatMap((m, i) => [[`${m.name}.a.avif`, color, i], [`${m.name}.n.avif`, normal, i]] as [string, WebGLTexture, number][]);
  const run = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const b = await bitmap(base() + j[0], size);
      r.resetState();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, j[1]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, j[2], size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      b.close();
      progress(++done / (n * 2));
    }
  };
  await Promise.all(Array.from({ length: 8 }, run));
  r.resetState();
  for (const t of [color, normal]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  r.resetState();
  G.uMatA.value = new THREE.ExternalTexture(color);
  G.uMatN.value = new THREE.ExternalTexture(normal);
  for (const t of current) gl.deleteTexture(t); // replaced by another resolution
  current = [color, normal];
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
  // the lattice behind the smooth noise of the shaders
  const noise = new THREE.DataTexture(LATTICE, 256, 256, THREE.RedFormat, THREE.UnsignedByteType);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  G.uNoise.value = noise;
  return { water };
}
