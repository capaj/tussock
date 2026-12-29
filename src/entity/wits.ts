import type { Stage } from '../game/stage.ts';
import type { Mob } from './mobs.ts';
import type { MobKey } from './species.ts';
import type { Wit } from './wit.ts';
import { BANDIT_WITS } from './wits/bandits.ts';
import { Citizen } from './wits/citizen.ts';
import { DEEP_WITS } from './wits/deep.ts';
import { Pedlar, Settler } from './wits/folk.ts';
import { GIANT_WITS } from './wits/giants.ts';
import { GOLEM_WITS } from './wits/golems.ts';
import { LAND_WITS } from './wits/land.ts';
import { NIGHT_WITS } from './wits/night.ts';
import { Pegasus } from './wits/pegasus.ts';
import { WATER_WITS } from './wits/water.ts';
import { Witch } from './wits/witch.ts';

/** Who thinks in which way. Those that are not in here lead the life of any animal. */
export const WITS: Partial<Record<MobKey, new (m: Mob, g: Stage) => Wit>> = { ...NIGHT_WITS, ...DEEP_WITS, ...LAND_WITS, ...WATER_WITS, ...GOLEM_WITS, ...BANDIT_WITS, ...GIANT_WITS, settler: Settler, pedlar: Pedlar, citizen: Citizen, pegasus: Pegasus, witch: Witch };
