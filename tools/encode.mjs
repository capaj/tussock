// Encodes the PNGs written by build_textures.py into the AVIF files the game loads.
// Incremental: only files whose PNG is newer than the AVIF are encoded again.
import { availableParallelism } from 'node:os';
const jobs = Math.max(2, Math.floor(availableParallelism() / 2));
process.env.UV_THREADPOOL_SIZE = String(jobs);
const { default: sharp } = await import('sharp');
import { readdir, mkdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

sharp.concurrency(1);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, '.cache', 'png');
const out = join(root, 'public', 'textures');
await mkdir(out, { recursive: true });
const files = (await readdir(src)).filter((f) => f.endsWith('.png'));
const mtime = (p) => stat(p).then((s) => s.mtimeMs, () => 0);
let done = 0, bytes = 0;
const work = [...files];
await Promise.all(Array.from({ length: jobs }, async () => {
  for (let f = work.pop(); f; f = work.pop()) {
    const from = join(src, f), to = join(out, f.replace(/\.png$/, '.avif'));
    if ((await mtime(to)) < (await mtime(from))) {
      const normal = f.endsWith('.n.png');
      await sharp(from).avif({ quality: normal ? 62 : 64, chromaSubsampling: normal ? '4:4:4' : '4:2:0', effort: 3 }).toFile(to);
      done++;
    }
    const { size } = await stat(to);
    bytes += size;
  }
}));
console.log(`encoded ${done} of ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB total`);
