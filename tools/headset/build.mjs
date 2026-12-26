// Packs the game as an app for the store of Meta: node tools/headset/build.mjs. The app only opens the site, so it has to be built again only when something in here changes.
// Needs Java 17, the Android SDK (both named in ~/.bubblewrap/config.json) and the key in ~/.config/tussock-store. Without that very key nobody can update the app ever again.
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SITE = 'https://tussock.capaj.workers.dev/play/', root = join(import.meta.dirname, '../..'), out = join(root, '.cache/headset'), keys = join(homedir(), '.config/tussock-store');
const password = (await readFile(join(keys, 'password.txt'), 'utf8')).trim();
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const run = (what, ...args) => new Promise((ok, no) => {
  spawn(what, args, { cwd: out, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, BUBBLEWRAP_KEYSTORE_PASSWORD: password, BUBBLEWRAP_KEY_PASSWORD: password } }).on('exit', (c) => (c ? no(new Error(`${what} did not work`)) : ok()));
});
const bubblewrap = (...args) => run('npx', '--yes', '@meta-quest/bubblewrap-cli@1.24.1', ...args);

// the pictures come from here, so that it does not matter what is online
const server = createServer((q, a) => { readFile(join(root, 'public', new URL(q.url, 'http://x').pathname)).then((d) => { a.setHeader('content-type', q.url.endsWith('.png') ? 'image/png' : 'application/manifest+json'); a.end(d); }, () => { a.statusCode = 404; a.end(); }); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const here = `http://127.0.0.1:${server.address().port}/`;
await writeFile(join(out, 'twa-manifest.json'), (await readFile(join(import.meta.dirname, 'twa-manifest.json'), 'utf8')).replace(/"(\w+Url)": "https:\/\/[^"]*\/play\/([\w.-]+)"/g, (_, k, f) => `"${k}": "${here}${f}"`).replace('./tussock.keystore', join(keys, 'tussock.keystore')));
await bubblewrap('update', '--skipVersionUpgrade');
server.close();

/** What the store wants and the tool does not do by itself. */
async function mend(file, pairs) {
  let s = await readFile(join(out, file), 'utf8');
  for (const [a, b] of pairs) { if (!(a instanceof RegExp ? a.test(s) : s.includes(a))) throw new Error(`${file} is different from before: ${a}`); s = s.replace(a, b); }
  await writeFile(join(out, file), s);
}
await mend('app/build.gradle', [[/compileSdkVersion \d+/, 'compileSdkVersion 34'], [/targetSdkVersion \d+/, 'targetSdkVersion 34'], [here, SITE]]);
await mend('app/src/main/AndroidManifest.xml', [
  // it is played with controllers
  [/\s*<uses-permission android:name="com\.oculus\.permission\.HAND_TRACKING" \/>/, ''],
  [/\s*<uses-feature\s+android:name="oculus\.software\.handtracking"\s+android:required="false" \/>/, ''],
  [/(android:name="android\.hardware\.vr\.headtracking"\s+android:required=)"false"/, '$1"true"'],
  // one begins in a world of its own, not in the room around
  [/<meta-data\s+android:name="com\.oculus\.ossplash\.background"\s+android:value="passthrough-contextual"\/>/, '<meta-data android:name="com.oculus.supportedDevices" android:value="quest3|quest3s" />'],
  ['android:allowBackup="true"', 'android:allowBackup="false"'],
  ['<manifest ', '<manifest android:installLocation="auto" '],
]);
await bubblewrap('build');
// the store reads the second kind of signature, and the tool leaves that out because the headsets themselves no longer need it
const sdk = JSON.parse(await readFile(join(homedir(), '.bubblewrap/config.json'), 'utf8')).androidSdkPath, tools = join(sdk, 'build-tools', (await readdir(join(sdk, 'build-tools'))).filter((v) => /^[\d.]+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)), apk = join(root, '.cache/tussock.apk');
await run(join(tools, 'apksigner'), 'sign', '--ks', join(keys, 'tussock.keystore'), '--ks-key-alias', 'tussock', '--ks-pass', 'env:BUBBLEWRAP_KEYSTORE_PASSWORD', '--key-pass', 'env:BUBBLEWRAP_KEY_PASSWORD', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--min-sdk-version', '24', '--out', apk, join(out, 'app-release-unsigned-aligned.apk'));
await run(join(tools, 'apksigner'), 'verify', '--min-sdk-version', '24', apk);
console.log('\n  .cache/tussock.apk is ready');
