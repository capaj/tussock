// Pictures of a model from several sides: node view.mjs <model.glb> <out.png> [view,view...]
import { createReadStream, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), GAME = join(HERE, '../game'), { chromium } = createRequire(join(GAME, 'package.json'))('playwright-core');
const [model, out, only] = process.argv.slice(2), types = { '.js': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' };
const page0 = `<!doctype html><body style="margin:0;background:#555"><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const W = 960, H = 640, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; document.body.append(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x3a4048); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture; s.environmentIntensity = 0.55;
const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(3, 6, 5); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.002; Object.assign(l.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); s.add(l);
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, side: THREE.DoubleSide, ...o });
const mats = [[/^(shell|plate|ring)/, M(0xe9e6e1)], [/^(cloth|band|topband)/, M(0xe4e0d8, { roughness: 0.95 })], [/^(body|barrels)/, M(0x17181a, { roughness: 0.5 })], [/^cushion/, M(0x101113, { roughness: 0.95 })], [/^(glass|side|eye\\d)/, M(0x050506, { roughness: 0.08 })], [/^eyering/, M(0x2a2c30, { roughness: 0.3 })], [/^lens/, M(0x111418, { roughness: 0.03, clearcoat: 1 })], [/^word/, M(0xffffff, { emissive: 0xffe8c8, emissiveIntensity: 0.9 })], [/^hole/, M(0x080808)]];
const g = await new GLTFLoader().loadAsync('/model.glb'); g.scene.traverse((o) => { if (o.isMesh) { o.material = (mats.find(([k]) => k.test(o.name)) ?? [0, M(0xff00ff)])[1]; o.castShadow = o.receiveShadow = true; } }); s.add(g.scene);
const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), M(0x30343a, { roughness: 0.4 })); f.position.y = -0.5; f.receiveShadow = true; s.add(f);
window.look = ([x, y, z, tx, ty, tz, fov]) => { const c = new THREE.PerspectiveCamera(fov, W / H, 0.01, 200); c.position.set(x, y, z); c.lookAt(tx, ty, tz); r.render(s, c); return r.domElement.toDataURL('image/png'); }; window.up = true;
</script>`;
const server = createServer((q, a) => { const u = new URL(q.url, 'http://x').pathname, f = u === '/' ? null : u === '/model.glb' ? resolve(model) : u.startsWith('/three/') ? join(GAME, 'node_modules', u) : null; if (u === '/') { a.setHeader('content-type', 'text/html'); a.end(page0); return; } if (!f || !existsSync(f)) { a.statusCode = 404; a.end(); return; } a.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(a); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const VIEWS = { front: [0, 0.15, 5.2, 0, 0.15, 0, 32], half: [3.4, 1.6, 4.4, 0, 0.1, -0.6, 32], side: [6, 0.3, -0.8, 0, 0.25, -0.8, 32], top: [0.01, 6, 0.4, 0, 0, -1, 32], over: [1.9, 3.2, 2.4, 0, 0.1, -0.7, 34], back: [-1.6, 1.0, -4.6, 0, 0.1, -0.7, 34], lenses: [0.3, 0.75, -2.6, 0, 0, -0.6, 40], pills: [0.9, 0.2, 1.9, 0.1, -0.1, 0, 34] };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.up, null, { timeout: 30000 });
const names = only ? only.split(',') : Object.keys(VIEWS), shots = [];
for (const n of names) shots.push(await page.evaluate((v) => window.look(v), n.includes(':') ? n.split(':').map(Number) : VIEWS[n]));
const sheet = await page.evaluate(async (all) => { const w = 960, h = 640, cols = all.length > 1 ? 2 : 1, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(all.length / cols); const x = c.getContext('2d'); for (const [i, u] of all.entries()) { const im = new Image(); im.src = u; await im.decode(); x.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h); } return c.toDataURL('image/jpeg', 0.92); }, shots);
writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64')); await browser.close(); server.close(); console.log(out);
