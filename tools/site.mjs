// Builds what the public servers hand out: the page with all of them, and the game below it in play/. node tools/site.mjs
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { build } from 'vite';
import { SQUARE } from '../src/net/join.ts';

const out = '.cache/site', picture = 'docs/together.jpg';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all([
  build({ logLevel: 'warn', build: { outDir: `${out}/play` } }),
  build({ configFile: false, root: 'src/site', logLevel: 'warn', publicDir: false, build: { outDir: `../../${out}`, emptyOutDir: false, assetsDir: 'page', target: 'es2023', modulePreload: { polyfill: false } } }),
  cp('public/icon.svg', `${out}/icon.svg`), cp('public/icon-180.png', `${out}/icon-180.png`),
  sharp(picture).webp({ quality: 80 }).toFile(`${out}/together.webp`),
  sharp(picture).extract({ left: 160, top: 130, width: 1280, height: 672 }).resize(1200, 630).jpeg({ quality: 82, mozjpeg: true }).toFile(`${out}/card.jpg`), // what others show of a link
]);
const page = `${out}/index.html`;
await writeFile(page, (await readFile(page, 'utf8')).replaceAll('%SITE%', SQUARE));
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
