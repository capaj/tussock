/** A few things that change what somebody looks like, or how they hold themselves. They are listed apart, so that people can be drawn without everything else there is in the game. */

/** Worn instead of a coat. They keep off nothing, but they carry. */
export const WINGS = 'elytra';
/** The one weapon that flies, and what is written on it is all its own. */
export const HARPOON = 'harpoon';
/** What gives light while somebody carries it, and how much, 0..1. */
export const GLOW: Readonly<Record<string, number>> = { torch: 1, lantern: 1, magma_bucket: 1, glowcrystal: 0.6, dragon_heart: 1, ember_rod: 0.5 };
