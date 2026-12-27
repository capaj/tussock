// Builds what the public servers hand out: the page with all of them, and the game below it in play/. node tools/site.mjs
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { build } from 'vite';
import { SQUARE } from '../src/net/join.ts';

const out = '.cache/site', picture = 'docs/together.jpg';
/** Who answers for the game and its public servers, and where to write to them. */
const MAKER = 'capaj', CONTACT = 'capajj@gmail.com';
/** The app in the store of Meta, see tools/headset. It only opens this site without the bars of a browser if the site knows it. */
const APP = { package_name: 'com.capaj.tussock', sha256_cert_fingerprints: ['77:EF:84:4C:3A:86:1A:27:BD:46:5D:2F:42:52:1A:D5:A9:FC:4A:81:70:46:DA:45:9E:8A:AC:D9:33:A7:72:4D'] };
// onnxruntime-web keeps a fallback URL to its 26 MiB .asyncify.wasm even though our worker loads pure WASM lazily from CDN; Cloudflare caps static assets at 25 MiB.
const noOrtWasm = {
  name: 'no-ort-wasm',
  generateBundle(_, bundle) {
    for (const k of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(k)) delete bundle[k];
  },
};
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all([
  build({ logLevel: 'warn', build: { outDir: `${out}/play` } }),
  build({ configFile: false, root: 'src/site', logLevel: 'warn', publicDir: false, plugins: [noOrtWasm], worker: { format: 'es', plugins: () => [noOrtWasm] }, build: { outDir: `../../${out}`, emptyOutDir: false, assetsDir: 'page', target: 'es2023', modulePreload: { polyfill: false }, rolldownOptions: { input: ['src/site/index.html', 'src/site/privacy.html'] } } }),
  cp('public/icon.svg', `${out}/icon.svg`), cp('public/icon-180.png', `${out}/icon-180.png`),
  sharp(picture).webp({ quality: 80 }).toFile(`${out}/together.webp`),
  sharp(picture).extract({ left: 160, top: 130, width: 1280, height: 672 }).resize(1200, 630).jpeg({ quality: 82, mozjpeg: true }).toFile(`${out}/card.jpg`), // what others show of a link
]);
const page = `${out}/index.html`;
await writeFile(page, (await readFile(page, 'utf8')).replaceAll('%SITE%', SQUARE));
const paper = `${out}/privacy.html`;
await writeFile(paper, (await readFile(paper, 'utf8')).replaceAll('%MAKER%', MAKER).replaceAll('%CONTACT%', CONTACT));
await mkdir(`${out}/.well-known`, { recursive: true });
await writeFile(`${out}/.well-known/assetlinks.json`, JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', ...APP } }]));
// Everything with a mark of its content in its name stays the same for good. Pictures of the game change rarely, and an old one harms nobody.
await writeFile(`${out}/_headers`, `/page/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
/play/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
/play/textures/*
  ! Cache-Control
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
`);
