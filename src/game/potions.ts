/** What a drink can do to somebody. */
export const EFFECTS = ['swift', 'leap', 'might', 'mend', 'renew', 'fireproof', 'gills', 'owl', 'drift', 'venom', 'harm', 'slow', 'weak', 'stout', 'blight', 'hunger', 'lift', 'gloom', 'tired', 'flow', 'tough', 'glowing'] as const;
export type EffectKey = (typeof EFFECTS)[number];
export type Grade = '' | 'long' | 'strong';
export interface Dose { effect: EffectKey; level: number; /** How long it lasts; 0 = at once. */ ticks: number }
interface EffectDef {
  name: string;
  /** Nobody wants this one for themselves. */
  bad?: boolean;
  /** Colour of the drink; linear. */
  color: readonly [number, number, number];
  what: (level: number) => string;
  /** Seconds of the plain, the long and the strong kind; 0 = at once, absent = there is none. */
  lasts?: { plain: number; long?: number; strong?: number };
  also: string;
}
export const EFFECT: Record<EffectKey, EffectDef> = {
  swift: { name: 'Swiftness', color: [0.16, 0.55, 0.85], what: (l) => `Runs ${20 * l} % faster`, lasts: { plain: 180, long: 480, strong: 90 }, also: 'speed' },
  leap: { name: 'Leaping', color: [0.25, 0.72, 0.16], what: (l) => `Jumps ${l === 1 ? 'half a block' : 'a block'} higher`, lasts: { plain: 180, long: 480, strong: 90 }, also: 'jump boost' },
  might: { name: 'Might', color: [0.62, 0.08, 0.07], what: (l) => `Blows do ${3 * l} more damage`, lasts: { plain: 180, long: 480, strong: 90 }, also: 'strength' },
  mend: { name: 'Healing', color: [0.9, 0.12, 0.16], what: (l) => `Heals ${2 * l} hearts at once`, lasts: { plain: 0, strong: 0 }, also: 'instant health' },
  renew: { name: 'Renewal', color: [0.85, 0.25, 0.55], what: (l) => `Heals half a heart every ${l === 1 ? '2.5' : '1.2'} seconds`, lasts: { plain: 45, long: 90, strong: 22 }, also: 'regeneration' },
  fireproof: { name: 'Fireproofing', color: [0.95, 0.42, 0.05], what: () => 'Neither fire nor magma does any harm', lasts: { plain: 180, long: 480 }, also: 'fire resistance' },
  gills: { name: 'Gills', color: [0.05, 0.3, 0.75], what: () => 'Breathes under water', lasts: { plain: 180, long: 480 }, also: 'water breathing' },
  owl: { name: 'Owl Sight', color: [0.08, 0.06, 0.5], what: () => 'Sees in the dark', lasts: { plain: 180, long: 480 }, also: 'night vision' },
  drift: { name: 'Drifting', color: [0.75, 0.68, 0.52], what: () => 'Falls slowly and lands softly', lasts: { plain: 90, long: 240 }, also: 'slow falling' },
  venom: { name: 'Venom', bad: true, color: [0.16, 0.42, 0.05], what: () => 'Eats away at health, but never kills', lasts: { plain: 45, long: 90, strong: 22 }, also: 'poison' },
  harm: { name: 'Harm', bad: true, color: [0.2, 0.02, 0.03], what: (l) => `Takes ${3 * l} hearts at once`, lasts: { plain: 0, strong: 0 }, also: 'instant damage' },
  slow: { name: 'Slowness', bad: true, color: [0.26, 0.32, 0.42], what: () => 'Walks a good deal slower', lasts: { plain: 90, long: 240 }, also: 'slowness' },
  weak: { name: 'Weakness', bad: true, color: [0.3, 0.27, 0.28], what: () => 'Blows do 4 less damage', lasts: { plain: 90, long: 240 }, also: 'weakness' },
  stout: { name: 'Stout Heart', color: [0.95, 0.7, 0.12], what: (l) => `${2 * l} extra hearts`, also: 'absorption' },
  blight: { name: 'Blight', bad: true, color: [0.045, 0.035, 0.04], what: (l) => `Eats away at health every ${l === 1 ? '2' : '1'} seconds, and can kill`, also: 'wither' },
  hunger: { name: 'Hunger', bad: true, color: [0.24, 0.26, 0.08], what: () => 'Makes one hungry much sooner', also: 'hunger' },
  lift: { name: 'Lift', bad: true, color: [0.72, 0.85, 0.95], what: () => 'Carries one up into the air', also: 'levitation' },
  gloom: { name: 'Gloom', bad: true, color: [0.02, 0.03, 0.05], what: () => 'Darkens the world around one', also: 'darkness' },
  tired: { name: 'Leaden Arms', bad: true, color: [0.30, 0.26, 0.12], what: () => 'Digs much slower', also: 'mining fatigue' },
  flow: { name: 'Flow', color: [0.30, 0.70, 0.85], what: () => 'Swims much faster', also: "dolphin's grace" },
  glowing: { name: 'Glowing', bad: true, color: [1, 0.88, 0.43], what: () => 'Your outline shows through walls', also: 'spectral arrow' },
  tough: { name: 'Resistance', color: [0.42, 0.44, 0.50], what: (l) => `Softens every blow by ${20 * l} %`, also: 'resistance' },
};
/** How strong it is, behind its name. */
export const strength = (level: number): string => ['', '', ' II', ' III', ' IV'][level] ?? ' V';
/** What stands for an effect in pictures. */
export const badge = (e: EffectKey): string => ({ stout: 'aurora_apple', blight: 'soot_skull', hunger: 'rotten_meat', lift: 'limpet_shell', gloom: 'ink', tired: 'stone_pick', flow: 'nautilus_shell', tough: 'shield', glowing: 'spectral_arrow' } as Partial<Record<EffectKey, string>>)[e] ?? `potion_${e}`;
export const isEffect = (k: unknown): k is EffectKey => typeof k === 'string' && k in EFFECT;

export type Vessel = 'potion' | 'flask';
export interface Brew { key: string; vessel: Vessel; effect: EffectKey; grade: Grade; dose: Dose }
/** Every drink there is, by the key of its item. */
export const BREWS = new Map<string, Brew>();
for (const vessel of ['potion', 'flask'] as const) for (const effect of EFFECTS) {
  const { lasts } = EFFECT[effect];
  if (lasts) for (const grade of ['', 'long', 'strong'] as const) {
    const s = lasts[grade || 'plain'];
    if (s !== undefined) { const key = `${vessel}_${effect}${grade ? `_${grade}` : ''}`; BREWS.set(key, { key, vessel, effect, grade, dose: { effect, level: grade === 'strong' ? 2 : 1, ticks: s * 20 } }); }
  }
}
export const brewName = (b: Brew) => `${b.vessel === 'potion' ? 'Potion' : 'Flask'} of ${b.grade === 'long' ? 'Long ' : ''}${EFFECT[b.effect].name}${b.grade === 'strong' ? ' II' : ''}`;

/** What turns water into that base. */
export const PLAIN: readonly string[] = ['nether_wart', 'mushroom'];
/** What stirred into a plain base gives which effect. */
export const ESSENCE: Record<string, EffectKey> = { blaze_powder: 'might', berries: 'swift', resin: 'leap', bone: 'might', apple: 'mend', aurorite: 'renew', cactus: 'fireproof', raw_trout: 'gills', raw_char: 'gills', flower_2: 'owl', golden_carrot: 'owl', glistering_melon: 'mend', flower_5: 'drift', spore_dust: 'venom', spider_eye: 'venom', magma_cream: 'fireproof', ember_rod: 'might', tear: 'renew', kite_membrane: 'drift', pufferfish: 'gills' };
/** What bitter paste turns things into. */
const SOUR: Partial<Record<EffectKey, EffectKey>> = { swift: 'slow', leap: 'slow', mend: 'harm', venom: 'harm', might: 'weak', renew: 'venom' };

/** What becomes of a vial when something is brewed into it, or null when nothing does. */
export function brewed(vial: string, by: string): string | null {
  if (vial === 'water_vial') return PLAIN.includes(by) ? 'potion_base' : by === 'bitter_paste' ? 'potion_weak' : null;
  if (vial === 'potion_base') return ESSENCE[by] ? `potion_${ESSENCE[by]}` : null;
  const b = BREWS.get(vial);
  if (!b) return null;
  const to = (v: Vessel, e: EffectKey, g: Grade) => { const k = `${v}_${e}${g ? `_${g}` : ''}`; return BREWS.has(k) ? k : null; };
  if (by === 'spore_dust') return b.vessel === 'potion' ? to('flask', b.effect, b.grade) : null;
  if (by === 'thrum_dust') return b.grade ? null : to(b.vessel, b.effect, 'long');
  if (by === 'crystal_shard' || by === 'glowstone_dust') return b.grade ? null : to(b.vessel, b.effect, 'strong');
  const turned = by === 'bitter_paste' ? SOUR[b.effect] : undefined;
  return turned ? to(b.vessel, turned, b.grade) ?? to(b.vessel, turned, '') : null;
}
export const VIALS = (key: string) => key === 'water_vial' || key === 'potion_base' || BREWS.has(key);
export const STIRS = new Set([...Object.keys(ESSENCE), ...PLAIN, 'bitter_paste', 'thrum_dust', 'crystal_shard', 'glowstone_dust']);
/** Ticks one brew takes, and how many brews a piece of coal lasts. */
export const BREW_TICKS = 400, PER_COAL = 12;
export const lasting = (ticks: number) => `${Math.floor(ticks / 1200)}:${String(Math.floor(ticks / 20) % 60).padStart(2, '0')}`;
