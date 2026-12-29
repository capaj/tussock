import { seedFromText } from '../core/math.ts';
import { plugged } from '../game/controller.ts';
import { KEYS, PRESSES, TOUCHES, hands } from '../game/controls.ts';
import type { Door } from '../game/door.ts';
import { RAISED, launch } from '../game/launch.ts';
import type { Fitting } from '../game/fitting.ts';
import type { Mode } from '../game/player.ts';
import type { WorldInfo } from '../game/save.ts';
import type { Settings } from '../game/settings.ts';
import { ago, bounds, button, choice, h, headset, hide, pick, someLand } from './h.ts';
import { actionChoices } from './vr-actions.ts';
import { logo } from './logo.ts';
import { nearby, togetherSheet } from './company.ts';
import { Looks, type Wardrobe } from './looks.ts';
import { canFill, fill } from './touch.ts';
import { doorOf, isPublic, type Ticket } from '../net/join.ts';
import type { Found } from '../net/wire.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';

/** What the menus can ask the program to do. */
export interface Host extends Wardrobe {
  settings: Settings;
  /** Where the player stands behind the title. */
  readonly stage: Fitting | null;
  changed(): void;
  worlds(): Promise<WorldInfo[]>;
  play(id: string): void;
  create(o: { name: string; seed: number; mode: Mode; peaceful: boolean; flat?: boolean; helix?: boolean }): void;
  remove(id: string): Promise<void>;
  resume(): void;
  quit(): void;
  /** Goes to a server. */
  join(t: Ticket): void;
  /** Name of the server the player is on. */
  away: string | null;
  /** Talking to others, null while the player is on their own. */
  readonly voice: VoiceChat | null;
  /** Closes the menu and opens what there is to choose about that. */
  parley(): void;
  /** Closes the menu and shows who is on this server. */
  people(): void;
  /** True only when the active world is Helix's Town. */
  readonly helix: boolean;
  /** Closes the menu and opens the Helix's Town events panel. */
  helixEvents(): void;
  /** The way into the world with a headset on. */
  readonly door: Door | null;
  /** Over to the same page with https, and to where they are now. */
  cross(): void;
  /** The world shown behind the title, if it is one of the player's. */
  current: WorldInfo | null;
  /** Set when the browser draws with something slow. */
  warning: string | null;
  tier(): string;
}

const describe = (w: WorldInfo) => `${w.mode === 'creative' ? 'Creative' : w.peaceful ? 'Peaceful survival' : 'Survival'}${w.helix ? ", Helix's Town" : w.flat ? ', flat' : ''}, day ${w.days + 1}, played ${ago(w.played)}`;
/** Any text works as a seed; plain numbers are taken literally. */
const seedOf = (text: string) => (text.trim() ? seedFromText(text) : (Math.random() * 4294967296) >>> 0);

const fingers = () => document.documentElement.classList.contains('touch'), sticks = () => document.documentElement.classList.contains('gamepad');
const row = (label: string, ...kids: Node[]) => h('label', 'row', h('span', '', label), ...kids);
function slider(label: string, min: number, max: number, step: number, value: number, show: (v: number) => string, act: (v: number) => void): HTMLElement {
  const i = h('input'), o = h('output', '', show(value));
  i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(value);
  i.addEventListener('input', () => { o.textContent = show(Number(i.value)); act(Number(i.value)); });
  return row(label, i, o);
}

export function settingsSheet(host: Host, back: () => void): HTMLElement {
  const s = host.settings, set = <K extends keyof Settings>(k: K, v: Settings[K]) => { s[k] = v; host.changed(); }, pct = (v: number) => `${Math.round(v * 100)}%`;
  const note = h('p', 'note', ''), tell = () => { note.textContent = s.quality === 'auto' ? `Automatic picks what keeps the game fluid. Right now: ${host.tier()}` : 'Resolution still adapts a little to keep the game fluid'; };
  tell();
  const worn = headset(), flat = !worn, two = (label: string, k: 'smooth' | 'points' | 'lefty' | 'blinkers' | 'hop', yes: string, no: string) => h('div', 'row', h('span', '', label), choice([['on', yes], ['off', no]], s[k] ? 'on' : 'off', (v) => set(k, v === 'on')));
  /** What only matters to somebody who stands in the middle of it. */
  const inside = () => [
    h('h3', '', 'Mining and fighting in VR'), actionChoices(s, (mode) => set('vrAction', mode)), h('div', 'gap'),
    two('Turn with the stick', 'smooth', 'Smoothly', 'In steps'), slider('Turning speed', 0.2, 3, 0.05, s.stick, pct, (v) => set('stick', v)), two('Walk where', 'points', 'Your hand points', 'You look'), two('Climb blocks', 'hop', 'By itself', 'With a jump'),
    two('Main hand', 'lefty', 'Left', 'Right'), two('Dark edges while you move', 'blinkers', 'On', 'Off'),
    slider(worn ? 'Interface size' : 'Interface size in VR', 0.7, 1.5, 0.05, s.large, pct, (v) => set('large', v)),
  ];
  const sheet = h('div', 'panel sheet', h('h2', '', 'Settings'),
    ...(worn || host.door?.here ? inside() : []),
    flat && h('div', 'row', h('span', '', 'Picture'), choice([['auto', 'Auto'], ['lowest', 'Lowest'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], s.quality, (v) => { set('quality', v); setTimeout(tell, 60); })), flat && note,
    flat && slider('Field of view', 55, 105, 1, s.fov, (v) => `${v}°`, (v) => set('fov', v)),
    flat && slider(fingers() ? 'Turning speed' : 'Mouse speed', 0.2, 3, 0.05, s.sensitivity, pct, (v) => set('sensitivity', v)),
    flat && (sticks() || plugged().some(Boolean)) && slider('Stick speed', 0.2, 3, 0.05, s.stick, pct, (v) => set('stick', v)),
    flat && slider('Interface size', 0.7, 1.5, 0.05, s.scale, pct, (v) => set('scale', v)),
    slider('Volume', 0, 1, 0.02, s.master, pct, (v) => set('master', v)),
    slider('Effects', 0, 1, 0.02, s.effects, pct, (v) => set('effects', v)),
    slider('Nature', 0, 1, 0.02, s.ambient, pct, (v) => set('ambient', v)),
    slider('Music', 0, 1, 0.02, s.music, pct, (v) => set('music', v)),
    host.voice && !host.voice.no && slider('Voices', 0, 2, 0.05, s.voices, pct, (v) => set('voices', v)),
    flat && h('div', 'row', h('span', '', 'View sway'), choice([['on', 'On'], ['off', 'Off']], s.bobbing ? 'on' : 'off', (v) => set('bobbing', v === 'on'))),
    fingers() && h('div', 'row', h('span', '', 'Climb blocks'), choice([['on', 'By itself'], ['off', 'With a jump']], s.hop ? 'on' : 'off', (v) => set('hop', v === 'on'))),
    flat && h('div', 'row', h('span', '', 'Up and down'), choice([['off', 'Normal'], ['on', 'Inverted']], s.invert ? 'on' : 'off', (v) => set('invert', v === 'on'))),
    flat && h('div', 'row', h('span', '', 'Frame rate'), choice([['off', 'Hidden'], ['on', 'Shown']], s.fps ? 'on' : 'off', (v) => set('fps', v === 'on'))),
    h('div', 'acts', button('Done', 'btn main', back)));
  return sheet;
}
/** `worn`: also for somebody who is about to put on a headset. */
export function helpSheet(host: Host, back: () => void, worn = headset()): HTMLElement {
  const k = h('div', 'keys');
  for (const [a, b] of worn ? hands(host.settings.lefty, host.settings.vrAction) : sticks() ? PRESSES : fingers() ? TOUCHES : KEYS) k.append(h('kbd', '', a), h('span', '', b));
  return h('div', 'panel sheet help', h('h2', '', 'Controls'), worn && !headset() && h('p', 'note', 'Begin a world or join one, then choose “Play in VR”. In there this is what your hands do:'), k, h('p', 'note', 'Punch a tree for logs, turn them into planks, build a workbench. Stone needs a pick. Be under a roof with a light before it gets dark.'), h('div', 'acts', button('Done', 'btn main', back)));
}
export function newWorldSheet(host: Host, back: () => void): HTMLElement {
  const name = h('input', 'text'), seed = h('input', 'text');
  let mode: Mode = 'survival', peaceful = false, kind: 'normal' | 'flat' | 'helix' = 'normal';
  const defaultName = someLand();
  name.value = defaultName;
  name.maxLength = 40;
  seed.placeholder = 'Leave empty for a surprise';
  const about = h('p', 'note', ''), night = h('div', 'row', h('span', '', 'Nights'), choice([['wild', 'Dangerous'], ['calm', 'Peaceful']], 'wild', (v) => { peaceful = v === 'calm'; }));
  const worldType = h('div', 'row', h('span', '', 'World'), choice([['normal', 'Normal'], ['flat', 'Flat'], ['helix', "Helix's Town"]], 'normal', (v) => {
    const prev = kind;
    kind = v;
    if (v === 'helix' && (name.value.trim() === defaultName || !name.value.trim())) name.value = "Helix's Town";
    else if (prev === 'helix' && name.value.trim() === "Helix's Town") name.value = defaultName;
    tell();
  }));
  const tell = () => {
    about.textContent = kind === 'helix'
      ? "Helix's colourful town: blue villa with secret aquarium bunker, pool, IKEA, Mario, Hello Kitty pizza, castle, treehouse and pirate ship."
      : mode === 'survival' ? 'Gather, craft, eat, and get through the night.' : 'Fly, build with everything, and take no harm.';
    night.style.visibility = mode === 'survival' ? '' : 'hidden';
  };
  tell();
  const go = () => host.create({ name: name.value.trim() || 'Nameless', seed: seedOf(seed.value), mode, peaceful, ...(kind === 'flat' ? { flat: true } : {}), ...(kind === 'helix' ? { helix: true } : {}) });
  for (const i of [name, seed]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div', 'panel sheet', h('h2', '', 'New world'), row('Name', name), h('div', 'gap'), h('div', 'row', h('span', '', 'Play'), choice([['survival', 'Survival'], ['creative', 'Creative']], mode, (v) => { mode = v; tell(); })), night, worldType, row('Seed', seed), about, h('div', 'acts', button('Back', 'btn', back), button('Create', 'btn main', go)));
}
export function worldsSheet(host: Host, back: () => void, fresh: () => void): HTMLElement {
  const list = h('div', 'worlds', h('p', 'note', 'Looking for your worlds'));
  const show = async () => {
    const all = await host.worlds().catch(() => null);
    if (!all) { list.replaceChildren(h('p', 'note', 'This browser does not let the game store worlds. Private windows often do that.')); return; }
    if (!all.length) { list.replaceChildren(h('p', 'note', 'No worlds yet.')); return; }
    list.replaceChildren(...all.map((w) => {
      const pic = h('div', 'pic'), what = button('', 'what', () => host.play(w.id));
      if (w.picture) pic.style.backgroundImage = `url(${w.picture})`;
      what.append(h('b', '', w.name), h('small', '', describe(w)));
      let sure = false;
      const bin = button('Delete', 'bin', () => { if (!sure) { sure = true; bin.textContent = 'Really delete?'; setTimeout(() => { sure = false; bin.textContent = 'Delete'; }, 3000); return; } void host.remove(w.id).then(show); });
      return h('div', 'world', pic, what, bin);
    }));
  };
  void show();
  return h('div', 'panel sheet', h('h2', '', 'Your worlds'), list, h('div', 'acts', button('Back', 'btn', back), button('New world', 'btn main', fresh)));
}

/** A menu that swaps its sheet in and out while keeping the same backdrop. */
export function titleMenu(host: Host, news = ''): HTMLElement {
  const { stage } = host, root = h('div', 'menu scrim'), list = h('div', 'list'), column = h('div', 'column', logo(), h('p', 'tag', 'Wild country, block by block'), list);
  /** What Esc does. */
  let back: (() => void) | null = null;
  const home = () => { back = null; root.replaceChildren(column, figure, foot); root.className = 'menu scrim'; list.replaceChildren(...items()); };
  const show = (sheet: HTMLElement) => { back = home; root.className = 'menu dark'; root.replaceChildren(sheet); };
  /** The player steps forward and changes. `after` is what follows. */
  const change = (after: () => void = home) => {
    if (!stage) return;
    const done = () => { looks.close(); after(); }, looks = new Looks(host, stage, done);
    stage.begin(true);
    back = done; root.className = 'menu'; root.replaceChildren(looks.el);
  };
  const together = (to?: Found) => show(togetherSheet(host, home, to, (sheet, after) => change(() => { show(sheet); after(); })));
  root.addEventListener('back', () => back?.());
  // whoever stands there can be clicked as well
  const figure = button('', 'figure', () => change());
  figure.append(h('span', '', 'Your look'));
  figure.hidden = true;
  const follow = () => {
    if (!root.isConnected) return;
    requestAnimationFrame(follow);
    if (!stage || !column.isConnected) return;
    stage.clear(column.getBoundingClientRect().right / bounds().w, 1);
    const f = headset() ? null : stage.frame; // whoever wears one points at the panel in front of them
    hide(figure, !f);
    if (f) (['left', 'top', 'width', 'height'] as const).forEach((k, i) => { figure.style[k] = `${(f[i]! * 100).toFixed(2)}%`; });
  };
  requestAnimationFrame(follow);
  const worlds = () => show(worldsSheet(host, home, fresh)), fresh = () => show(newWorldSheet(host, home));
  const items = () => {
    const c = host.current, out: HTMLElement[] = [];
    if (host.warning) out.push(h('div', 'warnbox', host.warning));
    if (news) out.push(h('div', 'warnbox', news));
    if (host.door?.no) out.push(...detour(host.door, host));
    if (c) { const b = button(`Continue in ${c.name}`, 'btn main', () => host.play(c.id)); b.append(h('small', '', describe(c))); out.push(b, button('Your worlds', 'btn', worlds)); }
    out.push(button('New world', c ? 'btn' : 'btn main', fresh), button('Play together', 'btn', () => together()), button('Your look', 'btn', () => change()), button('Settings', 'btn', () => show(settingsSheet(host, home))), button('Controls', 'btn', () => show(helpSheet(host, home, headset() || !!host.door?.here))), nearby(host, together));
    return out;
  };
  const foot = h('div', 'foot', 'Surface scans by Poly Haven (CC0)');
  home();
  return root;
}
export function vrActionMenu(host: Host): HTMLElement {
  const { settings, door } = host;
  return h('div', 'menu dark vr-choice', h('div', 'panel sheet',
    h('h2', '', 'How do you want to mine and fight?'),
    actionChoices(settings, (mode) => { settings.vrAction = mode; host.changed(); host.resume(); }),
    h('div', 'vr-foot', h('span', '', 'Point and pull a trigger to choose. You can switch in Settings.'), door && !launch.app && button('Leave VR', 'btn', () => void door.leave()))));
}

/** The way into the world with a headset on, or out of it again. */
function gateway(door: Door): HTMLButtonElement {
  const b = button('', 'btn', () => void (door.state === 'on' ? door.leave() : door.enter()));
  const tell = () => { const { state, share } = door; b.classList.toggle('main', door.here && state !== 'on'); b.hidden = state === 'shut' || (state === 'on' && launch.app); b.disabled = state === 'warm'; b.textContent = state === 'on' ? 'Leave VR' : state === 'warm' ? `Getting ready for VR, ${Math.round(share * 100)} %` : 'Play in VR'; if (state === 'open' && door.last) b.append(h('small', '', door.last)); };
  door.onChange = tell;
  tell();
  void door.look();
  return b;
}
/** On a headset, but at an address from which browsers show no VR: says so, and leads to the one that is good for it. */
function detour(door: Door, host: Host): HTMLElement[] {
  const b = button('Open the page for VR', 'btn main', () => host.cross()), note = h('p', 'note'), tell = () => { b.hidden = !door.aside; note.textContent = `${door.no}.`; };
  door.onChange = tell;
  tell();
  return [b, note];
}
export function pauseMenu(host: Host): HTMLElement {
  /** One page back. */
  let back: () => void;
  const root = h('div', 'menu dark'), full = () => (document.fullscreenElement ? 'Leave full screen' : 'Full screen');
  const show = (sheet: HTMLElement) => { back = home; root.replaceChildren(sheet); };
  root.addEventListener('back', () => back());
  const home = () => {
    back = () => host.resume();
    const screen = button(full(), 'btn', () => {
      const turn = () => void toggleFull().then(() => { screen.textContent = full(); });
      // browsers do not take the word of a controller for it
      if (!sticks() || document.fullscreenElement || navigator.userActivation?.isActive) turn(); else { screen.textContent = fingers() ? 'Now tap the screen' : 'Now click with the mouse'; addEventListener('pointerup', turn, { once: true }); }
    });
    // whoever reads this in the browser of a headset has come for that
    const { door } = host, vr = door && !door.no && gateway(door), first = !!door?.here && !headset(), [aside, why] = door?.no ? detour(door, host) : [], main = (first && vr) || door?.aside;
    root.replaceChildren(h('div', 'panel sheet', h('h2', '', host.away ?? host.current?.name ?? 'Paused'), h('div', 'list', aside, first && vr, button('Back to the world', main ? 'btn' : 'btn main', () => host.resume()), !first && vr, host.helix && button("Helix's Town Events", 'btn', () => host.helixEvents()), host.away && button('Who is here', 'btn', () => host.people()), host.voice && !host.voice.no && button('Voice chat', 'btn', () => host.parley()), button('Settings', 'btn', () => show(settingsSheet(host, home))), button('Controls', 'btn', () => show(helpSheet(host, home, first || headset()))), canFill() && !headset() && screen, button(host.away ? 'Leave' : 'Save and quit', 'btn', () => host.quit())),
      host.away && h('p', 'note', 'The world goes on meanwhile. Stand somewhere safe.'), why, host.voice?.no && !door?.aside && h('p', 'note', `${host.voice.no}.`)));
  };
  home();
  return root;
}
async function toggleFull() {
  if (document.fullscreenElement) { await fill(false); return; }
  await fill(true);
  // full screen allows keeping Ctrl+W and friends to ourselves, and Esc: it closes windows, held down it still leaves full screen
  await (navigator as { keyboard?: { lock(k: string[]): Promise<void> } }).keyboard?.lock(['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyN', 'KeyT']).catch(() => {});
}
export function deathMenu(cause: string, days: number, back: () => void, quit: () => void, away = false): HTMLElement {
  const again = button('Get up again', 'btn main', back), out = button(away ? 'Leave' : 'Save and quit', 'btn', quit), root = h('div', 'menu dead', h('div', '', h('h1', '', 'You fell'), h('p', '', `Undone by ${cause} on day ${days + 1}. Your things lie where you fell.`), h('div', 'list', again, out)));
  again.disabled = out.disabled = true;
  setTimeout(() => { again.disabled = out.disabled = false; }, headset() ? 1500 : 700); // no accidental click in the heat of the moment, and in a headset it opens right where the hand has just been fighting
  return root;
}

/** What there is to know about a line that is gone. */
export interface Gone {
  why: string;
  /** The server they were on. */
  where: string;
  /** The server itself ended it, so the player decides whether to go back. */
  shown: boolean;
  /** `away`: nobody answered for a while. `page`: whoever sent this page is there as well, so it can be loaded again. */
  again(away: boolean, page: boolean): void;
  title(): void;
}
/** The line is gone. The page may have come from the server too, so nothing is loaded before somebody answers again. Then it goes back in by itself. */
export function lostMenu({ why, where, shown, again, title }: Gone): HTMLElement {
  let gone = false, away = false, page = true, alone = 0, busy = false, timer = 0, knocks = 0;
  const go = () => { if (!gone) { gone = true; again(away, page); } }, back = button('Go back in', 'btn main', go), home = button('To the title', 'btn', title), state = h('p', 'note', 'Waiting for an answer');
  const root = h('div', 'menu dark lost', h('div', 'panel sheet', h('h2', '', 'You are on your own'), h('p', '', why), state, h('div', 'acts', home, back)));
  back.disabled = home.disabled = true;
  const answers = (url: string, o: RequestInit) => fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(3000), ...o }).then((r) => r.ok || r.type === 'opaque', () => false);
  const knock = async () => {
    if (busy || gone) return;
    busy = true;
    clearTimeout(timer);
    let server = false;
    [page, server] = await Promise.all([answers(location.href, { method: 'HEAD' }), answers(doorOf(where), { mode: 'no-cors' })]);
    busy = false;
    if (!root.isConnected) return;
    away ||= !server;
    // the page may have come from somebody who does not return. The server has one of its own
    alone = server && !page ? alone + 1 : 0;
    const open = server && (page || alone > 2);
    home.disabled = !page;
    back.disabled = !open;
    state.textContent = !server ? 'Your things are safe on the server. Leave this page open: it goes back in by itself as soon as the server runs again.' : shown ? 'The server is there.' : 'Going back in';
    if (open && !shown) go(); else timer = window.setTimeout(() => void knock(), isPublic(where) && ++knocks > 40 ? 15000 : 1500); // out there it costs something, and nobody may be looking any more
  };
  timer = window.setTimeout(() => void knock(), 300);
  // the clocks of pages that nobody looks at run slowly
  const look = () => { if (!document.hidden && root.isConnected) void knock(); };
  document.addEventListener('visibilitychange', look);
  addEventListener('online', look);
  return root;
}

const TIPS = [
  'Drumlins grow their wool back once they have grazed.', 'A torch keeps night creatures from appearing nearby.', 'Carry a torch in your left hand: it lights the way while the right one digs, and you can put it up without changing tools.', 'Tilled soil dries out unless water is within four blocks.',
  'Craglings throw what they are made of. Keep something solid between you and them.', 'Diamonds glow faintly in the dark. Most of them lie below a height of 20, and only an iron pick gets them out.', 'Below ground the number beside the compass is your height. It turns blue where most of the diamonds are.', 'Iron lies nearly everywhere below ground. Dig a long tunnel rather than a deep hole, and you see more of it.', 'Two springs side by side make a third between them.',
  'Sneak at the edge of a cliff and you will not step off.', 'Puffcaps are only curious. One that notices you comes along for a moment, and then goes its own way.', 'Bone meal turns bare turf into a meadow.', 'Old homesteads still have a crate worth opening.', 'A lectern, a loom or a compost bin next to somebody without a trade gives them one.', 'Ring the bell of a village: everybody runs home, and robbers show up through every wall.',
  'Point at anything in your satchel and press R: that shows how it is made. U shows what it is good for.', 'The list beside the satchel knows every recipe, and it understands the names things have in other games.', 'Hold the right mouse button and draw over the slots: each of them gets one of what you hold.', 'Turn the wheel over a slot, and what is in it goes across one by one.',
  'An old waystone wakes when you touch it. From the second one on, you can travel between them.', 'Whatever you lead on a rope comes along when you travel by waystone. So does the horse under you.', 'A return scroll takes three sheets of paper, two bars of copper and some ink, and brings you back to the closest waystone.',
  'The little house on the compass above the slots is where you wake up.', 'In company every dot on the compass is somebody else, in the colour they wear. The list of players takes you to them.', 'When you play together you can talk to whoever is near: press V, or tap the little microphone. The closer you come, the louder you are.', 'Walls swallow a good part of a voice, and a whisper gets no farther than 24 blocks.', 'A mirror shows you what is coming up from behind. Use it, and you can change how you look.',
  'Fifteen bookshelves around an enchanting table, two blocks away and with nothing in between, make its offers as strong as they get.', 'An enchanting table takes lapis lazuli and levels. Smite is for zombies and skeletons, Bane of Arthropods for spiders, Sharpness for everybody.', 'With Loyalty a harpoon comes back by itself. With Riptide it takes you along, as long as you stand in water.', 'An alembic tells what each ingredient turns a brew into.', 'A grindstone takes enchantments off again and gives back some of their experience.', 'Milk ends every effect, good or bad.', 'A flask bursts where it lands. Healing helps a friend as well.', 'An anvil mends a tool with what it is made of, and gives it a name.',
  'Give a wolf bones until hearts rise: then it is your ally for good.', 'An animal of your own stays where it is after a left click, and comes along after another one. On a phone, tap it.', 'Tell a dog or a cat to stay near a sofa, a bed or a rug, and it makes itself comfortable there.', 'Dogs and cats like to be stroked: right click on one, and hold the button for more. A strange cat lets you if you sneak up on it.', 'Wolves hunt at night and leave people alone by day. One that smells a bone in your hand forgets about hunting.', 'A few apples win a wild horse over. Climbing onto it until it stops throwing you off works too.', 'A saddle turns a horse or a pig around: it goes where you look.', 'Tie a rope to a fence and your animals are still there in the morning.', 'A boat on a rope follows a horse along the shore.',
  'Once in a great while a pegasus comes down to graze in a meadow, and after three days it is gone. Only a sky apple wins it over.', 'Under a saddle a pegasus flies where you look. Point it at the ground and it lands.',
  'Nothing that lives here ever breaks or takes a block. What you have built stays as it is.', 'An open door lets everybody in: your wolf, and whoever is after you. Close it at night.', 'Skeletons and zombies burn in the sun. Sometimes it is enough to close the door and wait.', 'Spiders climb walls, but in broad daylight they leave you alone.', 'Whoever goes three nights without sleep gets visitors from above.', 'Never look a lankin in the face.',
  'Brocks leave those alone who wear something made of gold. For gold ingots they swap things. Never open a chest while they watch.', 'Magma is solid ground for an ember heron, and with a saddle it takes you along.', 'What a dirge throws at you can be struck back.', 'A delver sees nothing and hears everything. Sneak.',
  'Fish win a cat over, and seeds a parrot.', 'Settlers buy what you have too much of and sell for pennies. Those you have helped ask for less.', 'Four blocks of iron in the shape of a T with a lantern on top begin to move, and so do two blocks of snow with a flower pot. A pumpkin with a face does for both.', 'Shears cut a face into a pumpkin. A torch below it at the workbench makes a jack o\'lantern.', 'Pumpkins and melons need free ground beside their stem. Leave the stem alone, and it bears again.', 'Give a pixie something and it brings you more of the same.', 'On a camel, hold the jump key and let go: it crosses a dozen blocks in a single bound.',
  'Dragons circle the highest summits of the High Fells. They warn whoever comes up there, but only once.', 'A beaten dragon leaves elytra to everybody who fought it. Wear them instead of a coat, jump, and press jump again in the air.', 'Where the End has cities, a ship hovers beside some of them. In its hold hangs a pair of elytra.', 'With elytra, look down to gain speed and up to climb. A rocket in the hand pulls you along, as often as you light one.', 'Fly with rockets that hold no star. One with a star bursts right beside you.', 'Five gunpowder and four sand make TNT. Light it with a firesteel, and count to four from far away.', 'Nothing breaks when TNT goes off under water.', 'Throw a wind charge at your feet, and it carries you six blocks up, or nine if you jump just then. Dust devils leave them behind.',
  'Three soot skulls over a campfire wake somebody who would have liked to go on sleeping.',
  'In a thunderstorm you can go to bed at any hour, and the sky is clear when you wake up.', 'Lightning goes for whoever stands out in the open. Any roof will do, even a tree.', 'Fish bite sooner in the rain, and fields need no water.', 'A lankin cannot stand rain. Neither can a snowman.',
];
export class Loading {
  readonly el: HTMLElement;
  private readonly bar = h('b');
  private readonly step = h('p');
  constructor() { this.el = h('div', 'load', logo(), h('div', 'line', this.bar), this.step, h('p', 'hint', pick(TIPS))); }
  set(share: number, text: string) { launch.room?.tell(share * RAISED, text); this.bar.style.width = `${Math.round(share * 100)}%`; this.step.textContent = text; }
  finish() { this.el.classList.add('out'); setTimeout(() => this.el.remove(), 800); }
  /** Leaves only the backdrop. */
  clear() { this.el.replaceChildren(); }
  fail(text: string) { launch.room?.fail(text); this.step.textContent = text; }
}
