import { spawner } from './blocks.ts';

/** Who may be in the cage of a spawner. Their numbers are in saved worlds, so whoever is new goes to the end. */
export const CAGED = [
  '', 'zombie', 'skeleton', 'spider', 'cave_spider', 'silverfish', 'kindler', 'magma_slime',
  'drumlin', 'shagbrow', 'lopkin', 'cindertail', 'cragling', 'wolf', 'pig', 'horse', 'puffcap', 'hen', 'bee', 'rimebones', 'mirebones', 'dustbones', 'sootbones', 'mummy', 'tidewalker', 'draugr', 'moonstruck',
  'glimmermite', 'nightkite', 'slime', 'brimstone', 'witch', 'lankin', 'dirge', 'lilt', 'brock', 'brock_guard', 'hollow_brock', 'razorback', 'grave_boar', 'ember_heron', 'limpet', 'gnarl', 'delver', 'dust_devil',
  'cat', 'ocelot', 'panda', 'polar_bear', 'goat', 'llama', 'pack_llama', 'donkey', 'mule', 'pegasus', 'bone_horse', 'grave_horse', 'camel', 'grave_camel', 'armadillo', 'mossback', 'parrot', 'bat', 'sporebrow', 'frog', 'turtle',
  'trout', 'char', 'reef_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'axolotl', 'nautilus', 'grave_nautilus', 'tadpole', 'anglerfish', 'great_angler', 'settler', 'pedlar', 'iron_golem', 'snowman', 'porter', 'pixie',
  'bandit', 'marauder', 'warlock', 'imp', 'war_ox', 'barrow_king', 'dragon', 'citizen',
] as const;
/** The spawner of a kind of creature, as a block. */
export const cageFor = (who: (typeof CAGED)[number]): number => spawner(CAGED.indexOf(who));
