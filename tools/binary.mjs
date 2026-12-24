// Packs the server and the built game into one program that needs nothing else installed. Uses Bun to do so.
// npm run binary                                      for this kind of computer
// npm run binary -- --target=bun-windows-x64          for another one
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..'), dist = join(root, 'dist'), work = join(root, '.cache', 'binary'), more = process.argv.slice(2), windows = more.some((a) => a.includes('windows')) || (process.platform === 'win32' && !more.length);
const bun = [join(homedir(), '.bun', 'bin', process.platform === 'win32' ? 'bun.exe' : 'bun')].find(existsSync) ?? 'bun', out = join(root, 'release', windows ? 'tussock-server.exe' : 'tussock-server');
if (!existsSync(join(dist, 'index.html'))) { console.error('Build the game first: npm run build'); process.exit(1); }
if (spawnSync(bun, ['--version']).status !== 0) { console.error('This needs Bun, see https://bun.sh. Without it "npm run server" does the same.'); process.exit(1); }
mkdirSync(work, { recursive: true });
mkdirSync(join(root, 'release'), { recursive: true });
const slash = (p) => p.split(sep).join('/'), files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
writeFileSync(join(work, 'entry.ts'), `// @ts-nocheck: written by tools/binary.mjs
import { serve } from '../../src/server/main.ts';
${files.map((f, i) => `import f${i} from ${JSON.stringify(slash(relative(work, f)))} with { type: 'file' };`).join('\n')}
await serve(process.argv.slice(2), new Map([${files.map((f, i) => `[${JSON.stringify(`/${slash(relative(dist, f))}`)}, f${i}]`).join(', ')}]), './src/server/worker.ts');
`);
const r = spawnSync(bun, ['build', '--compile', '--minify', ...more, join(work, 'entry.ts'), join(root, 'src', 'server', 'worker.ts'), '--root', root, '--outfile', out], { cwd: root, stdio: 'inherit' });
if (r.status === 0) console.log(`\n${out} (${(statSync(out).size / 1e6).toFixed(0)} MB)`);
process.exit(r.status ?? 1);
