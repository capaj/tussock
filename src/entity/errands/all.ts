import type { Errand, Occasion } from '../errands.ts';
import { BEASTS } from './beasts.ts';
import { CRAFT } from './craft.ts';
import { FIELD } from './field.ts';
import { HOME } from './home.ts';
import { PLAY } from './play.ts';
import { REST } from './rest.ts';
import { SOCIAL } from './social.ts';
import { TABLE } from './table.ts';
import { WATER } from './water.ts';
import { WOODS } from './woods.ts';

/** Everything the people of a village think of doing besides their work. */
export const ALL: readonly Errand[] = [...WOODS, ...WATER, ...FIELD, ...BEASTS, ...CRAFT, ...TABLE, ...HOME, ...REST, ...SOCIAL, ...PLAY];
const when = (on: Occasion) => ALL.filter((e) => e.on === on);
export const ERRANDS: Record<Occasion, readonly Errand[]> = { day: when('day'), bell: when('bell'), dusk: when('dusk'), child: when('child') };
