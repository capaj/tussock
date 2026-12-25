import '../ui/looks.css';
import './wardrobe.css';
import * as THREE from 'three';
import type { Look } from '../entity/look.ts';
import { Studio } from '../render/studio.ts';
import { Swatches } from '../render/swatches.ts';
import { layNoise } from '../render/textures.ts';
import { h } from '../ui/h.ts';
import { Looks, likeness } from '../ui/looks.ts';
import { Podium } from './podium.ts';

// Whatever draws people on this page: small pictures of them, and the wardrobe in which they choose what to look like, which is the one from
// the game. It comes with a renderer, so it is only loaded when somebody is to be seen. See you.ts.

/** Where the game keeps the pictures of its materials. Whoever goes in needs them anyway. */
const PICTURES = new URL('/play/textures/', location.href).href;
/** Edge of such a picture in pixels. */
const FINE = 512;
/** What is behind them. */
const STAGE = new URL('./stage.avif', import.meta.url).href;

interface Atelier { canvas: HTMLCanvasElement; stage: HTMLImageElement; renderer: THREE.WebGLRenderer; swatches: Swatches; studio: Studio; podium: Podium }
let place: Atelier | null = null, open: HTMLDialogElement | null = null;
/** Throws where the browser cannot draw in three dimensions. */
function atelier(): Atelier {
  if (place) return place;
  const canvas = h('canvas'), stage = h('img'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: false });
  renderer.autoClear = false;
  renderer.setPixelRatio(1);
  renderer.setClearColor(0, 0);
  layNoise();
  const swatches = new Swatches(), studio = new Studio(renderer, swatches);
  // phones take the graphics chip away from pages in the background: the next picture starts afresh
  canvas.addEventListener('webglcontextlost', () => { place = null; open?.close(); });
  return (place = { canvas, stage, renderer, swatches, studio, podium: new Podium(studio, canvas, stage) });
}

/** A small picture of somebody, without anything behind them. */
export async function sketch(look: Look): Promise<HTMLCanvasElement> {
  const d = await likeness({ studio: atelier().studio, look }), c = h('canvas');
  c.width = d.width; c.height = d.height;
  c.getContext('2d')!.putImageData(d, 0, 0);
  return c;
}

/** Opens the wardrobe over the whole page. `done` is told what they look like when they leave it. */
export function wardrobe(look: Look, done: (look: Look) => void) {
  const { canvas, stage, renderer, swatches, studio, podium } = atelier(), d = h('dialog', 'wardrobe', h('div', 'backdrop', stage), h('div', 'podium', canvas));
  let now = look;
  if (!stage.src) { stage.alt = ''; stage.src = STAGE; void stage.decode().then(() => stage.classList.add('there'), () => {}); }
  podium.wear(look);
  const looks = new Looks({ look, dress: (l) => { now = l; }, studio }, podium, () => d.close());
  d.setAttribute('aria-label', 'Your look');
  d.append(looks.el);
  d.addEventListener('close', () => { open = null; looks.close(); d.remove(); done(now); });
  document.body.append(d);
  d.showModal();
  open = d;
  podium.begin(true);
  void swatches.load(renderer, FINE, PICTURES).then(() => looks.again(), () => {}); // in plain colours if they do not come
}
