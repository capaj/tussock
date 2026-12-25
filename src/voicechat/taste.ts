/** What the player has made of voice chat, kept in this browser. */
export interface Taste {
  /** They had it on the last time. */
  on: boolean;
  /** They have heard that there is such a thing. */
  told: boolean;
  /** Whether a key has to be held to be heard, or speaking is enough. Null = they have not chosen. */
  push: boolean | null;
  /** From which level on it is speech, in dB. */
  level: number;
  /** Without a key: whether they were to be heard. */
  open: boolean;
  /** Keys to hold, by their places on the keyboard, or buttons of the mouse, see `keyOf`. */
  talk: string;
  whisper: string;
  /** Which microphone, '' = whichever the system suggests. */
  mic: string;
  /** How loud somebody is, 1 = as they are, and whether they are not heard at all. By server and name. */
  people: Record<string, Ways>;
}
export interface Ways { volume: number; mute: boolean }

const KEY = 'tussock.voice', AS_IS: Ways = { volume: 1, mute: false };
/** So many people are remembered. Whoever was changed longest ago goes first. */
const MOST = 200;
export const PLAIN: Taste = { on: false, told: false, push: null, level: -50, open: false, talk: 'KeyC', whisper: 'KeyX', mic: '', people: {} };

export function loadTaste(): Taste {
  try { const t = { ...PLAIN, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Taste>) }; return { ...t, people: { ...t.people } }; } catch { return { ...PLAIN, people: {} }; }
}
export function storeTaste(t: Taste) { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* then it lasts for this visit */ } }

/** How the player wants to hear somebody. */
export const waysOf = (t: Taste, who: string): Readonly<Ways> => t.people[who] ?? AS_IS;
export function setWays(t: Taste, who: string, change: Partial<Ways>) {
  const w = { ...waysOf(t, who), ...change };
  delete t.people[who];
  if (w.volume !== 1 || w.mute) t.people[who] = w;
  for (const old of Object.keys(t.people).slice(0, -MOST)) delete t.people[old];
}

// ------------------------------------------------------------ keys

/** Keys that already do something in the game. */
const TAKEN = /^(Key[WASDRFEIQTVMNUO]|Digit[1-9]|Space|Shift(Left|Right)|Control(Left|Right)|Meta.*|Tab|Escape|Enter|Arrow.*|F\d+)$/;
export const free = (code: string) => code !== '' && !TAKEN.test(code);
/** Only the buttons of a mouse at the side of the thumb are free. */
export const keyOf = (e: KeyboardEvent | MouseEvent) => ('code' in e ? e.code : e.button > 2 ? `Mouse${e.button + 1}` : '');
const NAMES: Record<string, string> = { AltLeft: 'Left Alt', AltRight: 'Right Alt', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<' };
/** What it says on a key. */
export const nameOf = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Mouse/, 'Mouse ').replace(/^Numpad/, 'Num ');
