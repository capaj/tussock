import * as THREE from 'three';

/** Whatever draws on the page. There is only ever one: a headset gets its pictures from the one it began with. */
export function painter(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  r.autoClear = false;
  r.setPixelRatio(1);
  r.setClearColor(0, 0);
  r.info.autoReset = false;
  return r;
}
