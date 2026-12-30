import { Biome, habitat } from './biomes.ts';
import type { Ruin } from './ruins.ts';
import { newColumn, type Terrain } from './terrain.ts';
import { VILLAGES } from './villages.ts';

const FIRST = ['Hazel', 'Amber', 'Willow', 'Thorn', 'Stone', 'Mill', 'Raven', 'Fern', 'Oak', 'Ash', 'Elder', 'Moss', 'Barley', 'Honey', 'Fox', 'Heron', 'Lark', 'Rowan', 'Wool', 'Candle', 'Kettle', 'Copper', 'Bramble', 'Clover', 'Otter', 'Plum', 'Quill', 'Rush', 'Swallow', 'Tallow', 'Apple', 'Badger'];
const COLD = ['Frost', 'Winter', 'Pine', 'Snow', 'Wolf', 'Fir', 'Sled', 'Owl', 'Ember', 'Birch', 'Hail', 'North', 'Sleet', 'Bear', 'Juniper', 'Marten', 'Rime', 'Hearth', 'Grey', 'Lynx'], DRY = ['Sun', 'Dust', 'Palm', 'Camel', 'Ochre', 'Salt', 'Mirage', 'Clay', 'Scarab', 'Saffron', 'Dune', 'Lizard', 'Sand', 'Cinnamon', 'Fig', 'Date', 'Topaz', 'Vulture', 'Agate', 'Jasper'];
const LAST = ['wick', 'stead', 'ham', 'by', 'dale', 'field', 'cross', 'well', 'bury', 'gate', 'thorpe', 'ton', 'market', 'rest', 'green', 'holt', 'worth', 'ley', 'den', 'croft', 'stow', 'haven', 'watch', 'garth'];
const c = newColumn();

/**
 * What people call the village they live in. It follows from the seed of the world and from the square the village lies in, so everybody knows
 * it before anybody has been there. From square to square the names take turns: the next one that is called the same is more than twenty squares away.
 */
export function called(t: Terrain, { x, z }: Pick<Ruin, 'x' | 'z'>): string {
  const home = habitat(t.sample(x, z, c).biome), first = home === Biome.Taiga || home === Biome.Snowfield ? COLD : home === Biome.Dunes || home === Biome.Canyon ? DRY : FIRST;
  const all = first.length * LAST.length, n = ((((Math.floor(x / VILLAGES) + Math.floor(z / VILLAGES) * 23) * 331 + (t.seed % all)) % all) + all) % all, a = first[n % first.length]!, b = LAST[Math.floor(n / first.length)]!;
  return a + b.slice(a.endsWith(b.slice(0, 2)) ? 2 : a.endsWith(b[0]!) ? 1 : 0); // Duston and Hearthorpe
}
