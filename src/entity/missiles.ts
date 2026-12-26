/** Everything that is shot, thrown or spat. */
export const MISSILES = ['stone', 'arrow', 'flask', 'bolt', 'harpoon', 'ember', 'fireball', 'snowball', 'iceball', 'spit', 'gust', 'pearl', 'skull', 'orb', 'breath', 'rocket', 'eye'] as const;
export type Missile = (typeof MISSILES)[number];
/** How much faster it falls with every tick. */
export const FALLS: Record<Missile, number> = { stone: 0.05, arrow: 0.05, flask: 0.05, bolt: 0.05, harpoon: 0.05, ember: 0, fireball: 0, snowball: 0.03, iceball: 0.03, spit: 0.045, gust: 0, pearl: 0.03, skull: 0, orb: 0, breath: 0, rocket: 0, eye: 0 };
