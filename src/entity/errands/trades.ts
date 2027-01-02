import type { JOBS } from '../../game/trades.ts';
import type { Doer, Steps } from '../errands.ts';
import type { Spot } from '../wit.ts';
import { masonry, smithing, weaving } from './craft.ts';
import { farming } from './field.ts';
import { butchery, fletching, healing, writing } from './table.ts';
import { fishery } from './water.ts';

/**
 * What they do for a living, for a while: they stand beside the block `on` by then, have the tool of their trade in their hands, and `v` is what the
 * block is. Whoever calls this does so again and again until the work is done.
 */
export type Trade = (d: Doer, on: Spot, v: number) => Steps;
export const TRADES: Record<(typeof JOBS)[number], Trade> = {
  farmer: farming, fisher: fishery, smith: smithing, scribe: writing, weaver: weaving, mason: masonry, healer: healing, hunter: fletching, butcher: butchery,
};
