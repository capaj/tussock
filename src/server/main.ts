import { randomBytes } from 'node:crypto';
import { availableParallelism, hostname } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { seedFromText } from '../core/math.ts';
import { DIALECT, MOST_PEOPLE, PORT, type Call, type Found } from '../net/wire.ts';
import { WorkerPool } from '../world/pool.ts';
import { hire } from './hire.ts';
import { Ears, addresses } from './lan.ts';
import { Realm } from './realm.ts';
import { kept } from './seal.ts';
import { Store, readWorld } from './store.ts';
import { Door, ageOf, siteOf, type Site } from './web.ts';

const HELP = `Tussock server

  --name <text>       how the server introduces itself and what a new world is called
  --world <file>      where the world is kept (worlds/<name>.tussock)
  --port <number>     ${PORT} unless told otherwise
  --mode <mode>       survival or creative
  --seed <text>       for a new world
  --flat              flat world (superflat grass plain)
  --peaceful          nights without danger
  --no-pvp            players cannot hurt each other
  --password <text>   ask for it at the door
  --max <number>      how many may play, up to ${MOST_PEOPLE}
  --no-voice          no voice chat, see the README for where it works
  --hidden            do not appear in the list of servers nearby
  --help

While it runs: list, say <text>, kick <name>, ban <name>, pardon <name>, bans, save, stop`;

const wrong = (text: string): never => { console.error(`${text}\nTry --help.`); process.exit(1); };
const time = () => new Date().toTimeString().slice(0, 8);
const log = (text: string) => console.log(`${time()}  ${text}`);

/** `built` and `worker` say where the game and the worker are when everything is packed into one program. */
export async function serve(args: string[], built?: Site, worker?: string) {
  const o = (() => { try { return parseArgs({ args, allowNegative: true, options: { name: { type: 'string' }, world: { type: 'string' }, port: { type: 'string' }, mode: { type: 'string' }, seed: { type: 'string' }, flat: { type: 'boolean' }, helix: { type: 'boolean' }, peaceful: { type: 'boolean' }, pvp: { type: 'boolean' }, password: { type: 'string' }, max: { type: 'string' }, hidden: { type: 'boolean' }, voice: { type: 'boolean' }, help: { type: 'boolean' } } }).values; } catch (e) { return wrong((e as Error).message); } })();
  if (o.help) { console.log(HELP); return; }
  const port = Number(o.port ?? PORT), max = Number(o.max ?? MOST_PEOPLE), name = (o.name ?? `${hostname().split('.')[0]}'s valley`).trim().slice(0, 40);
  if (!Number.isInteger(port) || port < 1 || port > 65535) wrong('The port has to be a number up to 65535.');
  if (!Number.isInteger(max) || max < 1 || max > MOST_PEOPLE) wrong(`Between 1 and ${MOST_PEOPLE} people can play.`);
  if (o.mode !== undefined && o.mode !== 'survival' && o.mode !== 'creative') wrong('The mode is survival or creative.');
  if (!name) wrong('The name must not be empty.');
  const site = built ?? (await siteOf(resolve(import.meta.dirname, '../../dist')).catch(() => wrong('The game has not been built yet. Use "npm run server", or "npm run build" first.')));
  if (!site.has('/index.html')) wrong('The built game is incomplete. Run "npm run build".');

  const path = resolve(o.world ?? join('worlds', `${name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'world'}.tussock`));
  const old = await readWorld(path, log).catch((e: Error) => wrong(e.message));
  if (old && o.seed !== undefined && seedFromText(o.seed) !== old.save.seed) wrong(`${path} already holds a world with another seed. Choose another --name or --world.`);
  const pool = new WorkerPool(Math.max(1, Math.min(4, availableParallelism() - 2)), () => hire(worker));
  const realm = new Realm(pool, {
    name: o.name ? name : (old?.save.name ?? name), seed: old?.save.seed ?? (o.seed ? seedFromText(o.seed) : randomBytes(4).readUInt32LE()),
    flat: o.flat ?? old?.save.flat ?? false, helix: o.helix ?? old?.save.helix ?? false, mode: (o.mode as 'survival' | undefined) ?? old?.save.mode ?? 'survival', peaceful: o.peaceful ?? old?.save.peaceful ?? false, duel: o.pvp ?? true, most: max, voice: o.voice ?? true,
  }, old?.save.spawn);
  if (old) { for (const [k, m] of old.edits) realm.world.edits.set(k, m); realm.restore(old.save); }
  realm.log = log;
  const store = new Store(path);

  const id = randomBytes(9).toString('base64url'), call = (): Call => ({ id, name: realm.name, port, players: realm.guests.size, max, mode: realm.mode, locked: !!o.password, dialect: DIALECT });
  const ears = new Ears(o.hidden ? null : call, (e) => log(`Servers cannot find each other here (${e}). Joining by address still works`));
  const here = (host: string): Found => ({ ...call(), host });
  const door = new Door(realm, site, o.password ?? '', (host) => ({ servers: [here(host), ...ears.list().filter((f) => f.id !== id)] }), await ageOf(site), await kept(join(dirname(path), 'https.pem'), ['localhost', hostname(), '127.0.0.1', ...addresses().map((a) => a.address)], log));
  await door.listen(port).catch((e: NodeJS.ErrnoException) => wrong(e.code === 'EADDRINUSE' ? `Port ${port} is taken. Is a server already running? Otherwise choose another with --port.` : e.message));

  const at = addresses().map((a) => `http://${a.address}:${port}`);
  console.log(`\n  ${realm.name}\n  ${realm.mode}${realm.world.terrain.helix ? ", Helix's Town" : realm.world.terrain.flat ? ', flat' : ''}${realm.peaceful ? ', peaceful' : ''}${realm.duel ? '' : ', players cannot hurt each other'}, day ${realm.days + 1}, up to ${max} players${o.password ? ', with password' : ''}\n\n  You:     http://localhost:${port}\n${at.length ? `  Others:  ${at.join('\n           ')}\n\n  With https:// instead they are good for VR headsets and voice chat. Browsers do not know this server and warn once: choose Advanced, and go on.\n` : ''}\n  The world is kept in ${path}\n  Type "help" for commands, "stop" or Ctrl+C to end.\n`);

  // ------------------------------------------------------------ running

  let due = performance.now(), changed = false, slow = 0;
  const beat = setInterval(() => {
    const now = performance.now();
    if (now - due > 1000) { if (now - slow > 30000) { slow = now; log('The computer cannot keep up; time runs slower for a moment'); } due = now; }
    while (now >= due) { due += 50; try { if (realm.step()) changed = true; } catch (e) { console.error(e); } }
  }, 10);
  const save = async () => { changed = false; await store.save(realm); };
  const keep = setInterval(() => { if (changed) save().catch((e: Error) => { changed = true; log(`Saving failed: ${e.message}`); }); }, 30000);
  // whoever leaves finds everything as it was, even if this computer goes down a moment later
  let soon: NodeJS.Timeout | null = null;
  const saveSoon = () => { changed = true; soon ??= setTimeout(() => { soon = null; if (!ending) save().catch((e: Error) => { changed = true; log(`Saving failed: ${e.message}`); }); }, 1000); };
  realm.onLeave = saveSoon;
  door.onBan = saveSoon;
  let ending = false;
  const stop = async (code = 0) => {
    if (ending) return;
    ending = true;
    clearInterval(beat); clearInterval(keep);
    // everybody's computer hands over the belongings when the line closes; what it sent last is what counts
    try { await store.save(realm); log('Saved. Good night'); } catch (e) { log(`Saving failed: ${(e as Error).message}`); code = 1; }
    const n = realm.guests.size;
    if (n) log(`${n === 1 ? 'One player is' : `${n} players are`} still here. Their pages wait and go back in by themselves as soon as the server runs again`);
    door.close(); ears.stop(); pool.dispose();
    setTimeout(() => process.exit(code), 300);
  };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => void stop());
  process.on('uncaughtException', (e) => { console.error(e); void stop(1); });

  const commands: Record<string, (rest: string) => void> = {
    help: () => console.log('list, say <text>, kick <name>, ban <name>, pardon <name>, bans, save, stop'),
    list: () => console.log(realm.guests.size ? [...realm.guests.values()].map((g) => `${g.name} at ${[g.body.x, g.body.y, g.body.z].map(Math.round).join(' ')}${g.ping < 0 ? '' : `, ${g.ping} ms away`}${g.here ? '' : ', still arriving'}`).join('\n') : 'Nobody is here'),
    say: (t) => { if (t) { realm.shout(['say', null, t.slice(0, 200)]); log(`Told everybody: ${t}`); } },
    kick: (n) => { if (!n) console.log('kick <name>'); else console.log(door.kick(n).text); },
    ban: (n) => { if (!n) console.log('ban <name>'); else { const r = door.ban(n); console.log(r.ok ? `${r.text}. "pardon ${r.name}" undoes that` : r.text); } },
    pardon: (n) => { if (!n) console.log('pardon <name>'); else console.log(door.pardon(n).text); },
    unban: (n) => commands.pardon!(n),
    bans: () => { const all = realm.bans.list(); console.log(all.length ? all.join(', ') : 'Nobody is banned'); },
    save: () => void save().then(() => log(`Saved to ${path}`), (e: Error) => log(`Saving failed: ${e.message}`)),
    stop: () => void stop(),
  };
  createInterface({ input: process.stdin }).on('line', (l) => { const [, c = '', rest = ''] = /^\s*(\S+)\s*(.*?)\s*$/.exec(l) ?? []; if (!c) return; const f = Object.hasOwn(commands, c) ? commands[c] : undefined; if (f) f(rest); else console.log(`There is no command "${c}". Type "help"`); });
  return { realm, stop };
}
