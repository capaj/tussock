import { Sound } from './audio/audio.ts';
import { damp, lerp, seedFromText } from './core/math.ts';
import { pack } from './entity/look.ts';
import { Controls } from './game/controls.ts';
import { Door } from './game/door.ts';
import { Fitting } from './game/fitting.ts';
import { Game } from './game/game.ts';
import { Governor, judge } from './game/governor.ts';
import { between, homeOf, inHeadset, launch } from './game/launch.ts';
import type { Mode } from './game/player.ts';
import { applyEdits, createWorld, deleteWorld, listWorlds, loadWorld, saveWorld, type Saved, type WorldInfo } from './game/save.ts';
import { loadSettings, lookOf, storeSettings, wear } from './game/settings.ts';
import { vista } from './game/spawn.ts';
import { Engine, PRESETS, WORN } from './render/engine.ts';
import { G } from './render/globals.ts';
import { NEWS, book, built, move, over as across, start, tear, ticket, type Ticket } from './net/join.ts';
import { keyTo } from './net/keys.ts';
import { Link, type Refusal } from './net/link.ts';
import { iconSheet, photograph, photographLater } from './render/icons.ts';
import { Studio } from './render/studio.ts';
import { useCamera, useSheet } from './ui/dom.ts';
import { Loading, type Host } from './ui/menus.ts';
import { Ui } from './ui/ui.ts';
import { VoiceChat } from './voicechat/voicechat.ts';
import { isSky } from './game/weather.ts';
import * as B from './world/blocks.ts';
import { BIOME_NAMES, FLAT_Y, worldKind } from './world/gen/terrain.ts';
import { WorkerPool } from './world/pool.ts';
import { REALM_NAMES, local, realmOf } from './world/realms.ts';
import { World } from './world/world.ts';

/**
 * Starts the game. ?play=survival|creative&seed=7&time=0.5&x=&z= jumps straight into a throwaway
 * world without capturing the mouse, which is what the automated runs in /tools use. ?join=host:port&name=Fern goes to a server.
 */
const q = new URLSearchParams(location.search), auto = q.get('play') as Mode | null;
const canvas = document.getElementById('view') as HTMLCanvasElement, settings = loadSettings();
const ui = new Ui(document.getElementById('ui')!), loading = new Loading();
ui.root.append(loading.el);
const TITLE_SEED = 7, START = 'tussock.start', TRIES = 3;
/** Once the world is there, nobody waits longer than so many milliseconds for whatever has not come into sight yet. */
const PATIENCE = 5000;
/** On a server, or on the way to one: shows that it is gone. The page then waits for it and starts over. */
let strand: ((why: string, shown?: boolean) => void) | null = null;

async function boot() {
  loading.set(0.04, 'Lighting the lamp');
  // which world: one on a server, else one just chosen, else the last one played as a backdrop for the title
  const pass = auto ? null : ticket(q), returning = pass?.back ?? false;
  let link: Link | null = null, voice: VoiceChat | null = null, news = '', over = false;
  const leave = () => { over = true; tear(); voice?.stop(); link?.close(); location.replace(pass?.home ?? location.pathname); };
  if (pass) {
    strand = (why, shown = false) => {
      if (over) return;
      over = true;
      if (shown) tear();
      voice?.stop();
      link?.close();
      loading.clear();
      launch.room?.fail(why);
      ui.lost({ why, where: pass.host, shown, title: leave, again: (away, page) => (page ? start : move)({ ...pass, tries: away ? 0 : pass.tries! }) });
    };
    addEventListener('pagehide', () => { if (strand && !over) { pass.tries = 0; book(pass); } }); // a page that falls over does not get to do this
    pass.tries = (pass.tries ?? 0) + 1;
    if (pass.tries > TRIES) { tear(); news = 'The world did not come up on screen several times in a row. A lower picture quality in the settings may help'; }
    else try {
      book(pass);
      link = await Link.open(pass.host, pass.name, pass.password, { look: lookOf(settings), since: settings.since }, (t) => loading.set(0.04, t), keyTo(pass.host));
      link.onLost = (why) => { pass.tries = 0; strand!(why, link!.shown); }; // no fault of this page
      pass.back = true;
      book(pass);
    } catch (e) {
      const { kind, message } = e as Refusal;
      if (kind === 'version' && pass.tries < TRIES) { over = true; move(pass); return; }
      if (kind === 'away' && returning) { strand(message); return; }
      tear();
      const home = homeOf(pass);
      if (home) { over = true; sessionStorage.setItem(NEWS, message); location.replace(home); return; } // the page they came from can ask for what was missing
      news = message;
    }
    if (!link) strand = null;
  }
  const wanted = auto || link ? null : sessionStorage.getItem(START);
  sessionStorage.removeItem(START);
  let saved: Saved | null = null;
  if (!auto && !link) try { const id = wanted ?? (await listWorlds())[0]?.id; if (id) saved = await loadWorld(id); } catch (e) { console.warn('Saved worlds are not available:', e); }

  const phone = matchMedia('(pointer: coarse)').matches, engine = new Engine(canvas, PRESETS.high, launch.room?.renderer), verdict = judge(engine.gpuName, phone);
  const governor = new Governor(engine, settings, verdict.tier, () => storeSettings(settings));
  if (q.has('q')) { settings.quality = q.get('q') as typeof settings.quality; governor.tier = settings.quality === 'auto' ? verdict.tier : (settings.quality as typeof governor.tier); }
  // a page on a headset is only the way in, so it is drawn like the world behind it from the start, and nothing has to be built again in between
  const onHead = inHeadset() && isSecureContext && !!navigator.xr;
  governor.resting = onHead;
  engine.quality = { ...(onHead ? WORN : PRESETS[governor.tier]) };
  engine.timer.enabled = true;
  let door: Door | null = null;
  // nobody sees the page while they wait in the headset
  const fit = () => { if (launch.room) engine.resize(320, 180); else if (!door?.on) engine.resize(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio); };
  fit();
  addEventListener('resize', fit);
  loading.set(0.08, 'Unpacking stone, bark and turf');
  await engine.load((f) => loading.set(0.08 + 0.42 * f, 'Unpacking stone, bark and turf'));

  const seedText = q.get('seed'), seed = link?.welcome.seed ?? saved?.info.seed ?? (seedText ? seedFromText(seedText) : TITLE_SEED);
  const flat = link?.welcome.flat ?? saved?.info.flat ?? q.has('flat');
  const helix = link?.welcome.helix ?? saved?.info.helix ?? q.has('helix');
  const pool = new WorkerPool(Math.max(2, Math.min(phone ? 4 : 10, (navigator.hardwareConcurrency || 4) - 2))), world = new World(seed, pool, worldKind({ flat, helix }));
  if (saved) applyEdits(world, saved.edits);
  if (link) { for (const [k, m] of link.edits) world.edits.set(k, m); world.terrain.refuse(link.welcome.without); }
  loading.set(0.52, 'Raising the hills');
  await new Promise(requestAnimationFrame);
  engine.attach(world);
  const icons = iconSheet(engine.renderer, 96);
  if (!onHead) engine.rehearse(); // there it is done for the headset, see eyes.ts
  await useSheet(icons);
  const lens = (large = false) => (large ? 288 : 128);
  useCamera((keys, large) => photograph(engine.renderer, keys, lens(large)), (keys, large) => photographLater(engine.renderer, keys, lens(large)));

  const audio = new Sound(), game = new Game(world, engine, audio, ui, link);
  // Helix's Town events code is only loaded & instantiated when actually playing Helix's Town.
  if (helix) { const { HelixEvents } = await import('./game/helix_events.ts'); game.attachEvents(new HelixEvents(game)); }
  // the app of the store does not ask for the microphone
  voice = link && pass && !launch.app ? new VoiceChat(link, pass.host, audio, world, (text) => ui.say(text)) : null;
  const controls = new Controls(canvas, game, ui, settings, auto !== null || q.has('free'), voice);
  // whichever was chosen last counts, here or on another machine they play on
  if (link && link.welcome.since >= settings.since) { settings.look = pack(link.look); settings.since = link.welcome.since; storeSettings(settings); }
  game.dress(link ? link.look : lookOf(settings));
  if (link) game.join(link.welcome);
  else if (saved?.state) game.restore(saved.state);
  else game.begin(auto ?? saved?.info.mode ?? 'survival', saved?.info.peaceful ?? q.has('peaceful'));
  if (auto) {
    const n = (k: string) => (q.has(k) ? Number(q.get(k)) : null), b = game.player.body, x = n('x'), z = n('z'), y = n('y');
    if (x !== null || z !== null || y !== null) { b.put(x ?? b.x, y ?? 200, z ?? b.z); if (y !== null) game.settle(); }
    game.player.yaw = n('yaw') ?? game.player.yaw;
    game.player.pitch = n('pitch') ?? game.player.pitch;
    const sky = q.get('weather');
    if (isSky(sky)) game.weather.set(sky, true);
    if (q.has('time')) game.clock = (((n('time')! - 0.25 + 1) % 1) * 24000) | 0;
  }

  const useSettings = () => {
    game.fov = settings.fov;
    game.bobbing = settings.bobbing;
    audio.volume = { master: settings.master, effects: settings.effects, ambient: settings.ambient, music: settings.music, voices: settings.voices };
    audio.levels();
    ui.resize();
    governor.apply();
  };

  // ------------------------------------------------------------ saving

  let info: WorldInfo | null = saved?.info ?? null, saving = false, last = 0;
  const save = async (picture = false) => {
    if (!info || saving || auto || game.camera) return;
    saving = true;
    last = performance.now();
    if (picture) info.picture = snapshot(384, 216);
    info = { ...info, played: Date.now(), days: game.days, mode: game.player.mode, peaceful: game.peaceful };
    host.current = info;
    try { await saveWorld(info, game.save(), world); } catch (e) { console.error(e); ui.say('Saving failed. Is the disk full?'); }
    saving = false;
  };
  const snapshot = (w: number, h: number): string => {
    // the picture only exists right after drawing
    engine.render(0, performance.now() / 1000);
    const c = document.createElement('canvas'), k = Math.max(w / canvas.width, h / canvas.height);
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, (w - canvas.width * k) / 2, (h - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
    return c.toDataURL('image/webp', 0.82);
  };
  controls.onPicture = () => {
    if (door?.busy) return;
    engine.render(0, performance.now() / 1000);
    canvas.toBlob((blob) => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `tussock-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ui.say('Picture saved'); });
  };
  addEventListener('visibilitychange', () => { if (document.hidden) { if (!door?.busy) ui.pause(); void save(); } });
  addEventListener('pagehide', () => { voice?.stop(); if (link) link.close(); else void save(); });

  // ------------------------------------------------------------ menus

  const reopen = (id: string | null) => { if (id) sessionStorage.setItem(START, id); location.replace(launch.app ? between() : location.pathname); };
  let studio: Studio | null = null, stage: Fitting | null = null;
  const host: Host = {
    settings, current: info, away: link?.welcome.world ?? null, voice,
    get door() { return door; },
    cross: () => { const to = pass ? across({ host: pass.host, name: pass.name, password: pass.password }, true) : `https://${location.host}/`; over = true; tear(); voice?.stop(); link?.close(); void save(true).then(() => location.replace(to)); },
    get stage() { return stage; },
    get studio() { return (studio ??= new Studio(engine.renderer)); },
    get look() { return game.look; },
    dress: (look) => { wear(settings, look); game.dress(look); link?.dress(look, settings.since); },
    join: start, warning: verdict.warning,
    changed: () => { storeSettings(settings); useSettings(); },
    worlds: listWorlds,
    play: (id) => { audio.resume(); if (id === info?.id) enter(); else reopen(id); },
    create: (o) => { void createWorld(o).then((w) => reopen(w.id), () => ui.say('This browser does not let the game store worlds')); },
    remove: async (id) => { await deleteWorld(id); if (id === info?.id) { host.current = info = null; } },
    resume: () => { audio.resume(); ui.resume(); },
    parley: () => { audio.resume(); ui.resume(); ui.parley(); },
    people: () => { audio.resume(); ui.resume(); ui.list(true); },
    get helix() { return !!world.terrain.helix; },
    helixEvents: () => { audio.resume(); ui.resume(); ui.helixEvents(); },
    quit: () => { void Promise.resolve(launch.app ? null : door?.leave()).then(() => { if (link) { leave(); return; } game.paused = true; void save(true).then(() => reopen(null)); }); },
    tier: () => governor.tier,
  };
  ui.attach(game, controls, host);
  // phones take the graphics chip away from pages in the background and from pages that want too much
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    void door?.leave();
    const back = async () => {
      if (document.hidden) { addEventListener('visibilitychange', () => void back(), { once: true }); return; }
      const now = Date.now(), before = Number(sessionStorage.getItem('tussock.lost') ?? 0);
      sessionStorage.setItem('tussock.lost', String(now));
      if (now - before < 60000) {
        if (settings.auto === 'lowest') { ui.say('The browser keeps taking the graphics away. Close other tabs and load the page again'); return; }
        settings.auto = 'lowest'; settings.quality = 'auto';
        storeSettings(settings);
      }
      if (link) { over = true; voice?.stop(); link.close(); start(pass!); return; }
      await save();
      reopen(info?.id ?? null);
    };
    void back();
  });
  useSettings();
  for (const e of ['pointerdown', 'pointerup', 'click', 'keydown', 'controller']) addEventListener(e, () => { audio.resume(); voice?.wake(); });

  // ------------------------------------------------------------ coming and going

  /** Share of the ground around the camera that is ready to be seen. */
  const around = (): number => {
    const R = Math.min(3, Math.floor((engine.quality.near - 1) / 45.3)); // corners of the square still lie inside the detailed radius
    const cx = Math.floor(engine.cam.pos.x) >> 5, cz = Math.floor(engine.cam.pos.z) >> 5;
    let ok = 0, all = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { all++; if (engine.view.tileAt(cx + i, cz + j)) ok++; else if (world.loaded((cx + i) * 32, (cz + j) * 32)) ok += 0.4; }
    return ok / all;
  };
  /** Somebody who came in with a controller would never know why it is so quiet. */
  const listenUp = () => setTimeout(() => { if (controls.gamepad && audio.waits) ui.say(controls.touch ? 'Tap the screen once to hear something' : 'Click or press a key once to hear something'); }, 1500);
  let waiting: { loading: Loading; from: number; done: () => void; text?: string } | null = null;
  /** The world is on screen. On a headset nobody wants to look at it through a window, so the menu with the way in opens by itself. */
  const knock = () => { if (!door) return; if (door.here) ui.pause(); void door.look(); };
  const enter = () => {
    game.camera = null;
    game.model = stage = null;
    game.moment = null;
    game.view(0, performance.now() / 1000);
    engine.post.cut();
    const go = () => { game.paused = false; ui.start(); listenUp(); knock(); };
    if (around() < 1) { const l = new Loading(); l.set(0, 'Walking back'); ui.root.append(l.el); waiting = { loading: l, from: 0, done: go }; } else go();
  };
  const title = () => {
    const [x, y, z] = game.player.spawn, yaw = saved?.state ? saved.state.spawn[3] : vista(world.terrain).yaw;
    game.moment = 0.312;
    // with somebody in the picture it hardly sways, and looks at them rather than over their head
    const model = stage = new Fitting(game, (now, calm) => {
      const ground = Math.max(y, world.topSolid(Math.floor(x), Math.floor(z), false) + 1), k = lerp(1, 0.25, calm);
      return { x: x + Math.sin(now * 0.07) * 0.5 * k, y: ground + lerp(2.1, 1.75, calm) + Math.sin(now * 0.11) * 0.12 * k, z, yaw: yaw + Math.sin(now * 0.045) * 0.16 * k, pitch: 0.015 + Math.sin(now * 0.06) * 0.015 * k, fov: 62 };
    });
    game.model = model;
    game.camera = (now, dt) => model.shoot(engine.cam, now, dt);
    ui.title(news);
  };
  game.paused = true;
  game.view(0, 0);
  const voiceNews = (what: 'news' | 'again') => {
    const { touch, gamepad } = controls, how = door?.here || door?.on ? 'Before you play in VR, open it in the menu' : gamepad ? 'Open the menu' : touch ? 'Tap the microphone at the top' : what === 'news' ? 'Press V' : 'Press N';
    return what === 'news' ? `There is voice chat here. ${how} to talk to whoever is near` : `${how} to turn voice chat on again`;
  };
  /** The world of a server is on screen. */
  const arrived = (t: Ticket) => {
    if (returning || onHead) {
      if (returning && t.built && built() && t.built !== built()) ui.say('The game has been updated');
      // the page went in by itself, and nobody may be looking yet: nothing hurts before the first sign of life
      const p = game.player, signs = ['pointerdown', 'keydown', 'controller'], awake = () => { for (const s of signs) removeEventListener(s, awake, true); p.safe = 60; };
      p.safe = Infinity;
      for (const s of signs) addEventListener(s, awake, true);
    }
    t.built = built();
    book(t);
    void voice?.arrive(returning).then((what) => { if (what) setTimeout(() => ui.chat(null, voiceNews(what)), 2500); });
    // whatever makes a page fall over does so in the first moments
    setTimeout(() => { if (!over) { t.tries = 0; book(t); } }, 20000);
  };
  waiting = { loading, from: 0.55, done: () => { if (over) return; if (!auto && !wanted && !link) { stage?.greet(); return; } game.paused = false; link?.arrive(); ui.start(); listenUp(); if (link) arrived(pass!); knock(); } };

  // ------------------------------------------------------------ facts and surroundings

  const env = { x: 0, y: 0, z: 0, yaw: 0, biome: 2, open: 1, night: 0, water: 0, submerged: false, height: 0, speed: 0, glide: 0, rain: 0, snow: 0, storm: 0 };
  let scanned = 0, wet = 0, sky = 1;
  const listen = (dt: number, now: number) => {
    const c = engine.cam.pos, x = Math.floor(c.x), y = Math.floor(c.y), z = Math.floor(c.z);
    if (now - scanned > 0.4) {
      scanned = now;
      wet = 0;
      for (let dz = -10; dz <= 10; dz += 2) for (let dx = -10; dx <= 10; dx += 2) for (let dy = -4; dy <= 2; dy++) { const v = world.get(x + dx, y + dy, z + dz), id = v & 255; if (B.WET[id]) { wet += (!B.UNDERWATER[id] && v >> 8 ? 5 : 0.35) / (1 + Math.hypot(dx, dy, dz) * 0.4); break; } }
      sky = world.lightAt(x, y, z).sky / 15;
    }
    env.x = c.x; env.y = c.y; env.z = c.z; env.yaw = engine.cam.yaw;
    env.biome = world.biomeAt(x, z);
    env.open = damp(env.open, Math.min(1, sky * 1.25), 2, dt);
    env.night = G.uNight.value;
    env.water = Math.min(1, wet / 12);
    env.submerged = G.uSubmerged.value > 0.5;
    env.height = c.y - (world.terrain.flat ? FLAT_Y : 64);
    env.speed = Math.hypot(game.player.body.vx, game.player.body.vy, game.player.body.vz) * 20;
    env.glide = game.player.rush;
    const { here, heaven } = engine.downpour;
    env.rain = here.rain; env.snow = here.snow; env.storm = heaven.closed * heaven.black;
    audio.update(dt, env);
    voice?.update(game.player.dead);
  };
  ui.factsText = () => {
    const p = game.player.body, r = engine.renderer.info.render, x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z), l = world.lightAt(x, y, z), t = engine.timer, h = game.use.hit;
    return [
      `Tussock  ${governor.fps.toFixed(0)} fps  ${governor.tier}${settings.quality === 'auto' ? ' (auto)' : ''}  ${engine.deferred.w}x${engine.deferred.h} shown at ${engine.outW}x${engine.outH}`,
      engine.gpuName.replace(/^ANGLE \(|\)$/g, '').slice(0, 78),
      `graphics ${t.total.toFixed(1)} ms   ${[...t.ms].map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  ')}`,
      `${r.calls} draws  ${(r.triangles / 1e6).toFixed(2)} M triangles  ${engine.view.visible.length}/${engine.view.active.length} tiles  ${pool.pending} jobs`,
      `at ${local(p.x).toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}   ${realmOf(p.x) ? `${REALM_NAMES[realmOf(p.x)]}, ` : ''}${BIOME_NAMES[world.biomeAt(x, z)]}   seed ${world.seed}`,
      `light ${l.sky} sky ${l.block} block   day ${game.days + 1}, ${String(Math.floor(game.day * 24)).padStart(2, '0')}:${String(Math.floor((game.day * 1440) % 60)).padStart(2, '0')}   ${game.mobs.list.length} creatures   ${game.weather.wild ? 'thunderstorm' : game.weather.wet ? 'rain' : game.weather.closed > 0 ? 'clouds' : 'clear'}`,
      link ? `${link.welcome.world}: ${link.crowd} here   ping ${(link.pings.get(link.id) ?? -1) < 0 ? 'not known yet' : `${link.pings.get(link.id)} ms`}` : '',
      h ? `facing ${B.nameOf(h.v)} (${Math.floor(local(h.x))} ${h.y} ${h.z})` : '',
    ].filter(Boolean).join('\n');
  };

  // ------------------------------------------------------------ the loop

  let before = performance.now(), frames = 0;
  const loop = (at: number) => {
    requestAnimationFrame(loop);
    if (!door?.on) beat(at); // a headset keeps a time of its own
  };
  /** Everything that happens in a picture. */
  const beat = (at: number) => {
    controls.sense(performance.now());
    const ms = Math.max(0, at - before);
    // a paused picture barely changes; leave the machine some rest. But nobody can stand it if the world does not turn when they turn their head
    if (game.still && !game.camera && !waiting && ms < 60 && !game.wearer) return;
    before = at;
    const dt = Math.min(0.25, ms / 1000), now = at / 1000;
    pool.pump(waiting ? 24 : 6);
    if (!game.settled) game.land();
    controls.poll();
    const known = engine.rehearsed(!!waiting);
    game.frame(dt, now);
    ui.update(dt, governor.fps);
    listen(dt, now);
    if (waiting) {
      const k = around(), w = waiting;
      w.loading.set(w.from + (1 - w.from) * k * (0.8 + 0.2 * known), w.text ?? (k < 0.35 ? 'Raising the hills' : k < 0.75 ? 'Growing the grass' : 'Waking the animals'));
      if (k < 1 || !game.settled) settledAt = at;
      else if (++settledFrames > 12 && (known === 1 || at - settledAt > PATIENCE)) { waiting = null; settledFrames = 0; w.loading.finish(); w.done(); }
    } else if (game.bound !== null) { // on a visit
      if (around() >= 1) game.arrived();
      else { const l = new Loading(), text = `On the way to ${game.bound}`; l.el.classList.add('soft'); l.set(0, text); ui.root.append(l.el); waiting = { loading: l, from: 0, done: () => game.arrived(), text }; }
    } else if (!game.still || game.camera) governor.tick(ms, pool.pending > 24);
    if (++frames % 120 === 0) engine.view.collect();
    if (!game.paused && at - last > 10000) void save();
  };
  let settledFrames = 0, settledAt = 0;
  if (!auto || q.has('vr')) door = new Door({ engine, game, ui, controls, settings, governor, voice, pool, beat, fit, save: () => void save() });
  if (!auto && !wanted && !link) title();
  requestAnimationFrame(loop);
  Object.assign(window, { __t: { engine, world, pool, game, ui, controls, governor, audio, voice, save, settings, door, get ready() { return !waiting; } } });
}

boot().then(() => sessionStorage.removeItem('tussock.over'), (e: unknown) => {
  console.error(e);
  const m = e instanceof Error ? e.message : String(e);
  if (/webgl/i.test(m)) loading.fail('This game needs WebGL 2. Please try a current browser with hardware acceleration turned on.');
  else if (strand) strand('The world could not be loaded completely');
  // a file that did not arrive: whoever sent this page may be gone
  else if (!(e instanceof TypeError && /fetch|load/i.test(m) && window.startOver?.())) loading.fail(`Something went wrong: ${m}`);
});
