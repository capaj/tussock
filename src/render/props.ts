import { itemModel, type ItemBox, type ItemModel } from './models.ts';
import { STABLE } from './props/beasts.ts';
import { CRAFT } from './props/craft.ts';
import { FIELD } from './props/field.ts';
import { HOME } from './props/home.ts';
import { PLAY } from './props/play.ts';
import { REST } from './props/rest.ts';
import { SOCIAL } from './props/social.ts';
import { TABLE } from './props/table.ts';
import { POND } from './props/water.ts';
import { WOODS } from './props/woods.ts';

/** Everything people are seen with that is no item: baskets, brooms, nets and whatever else their work and their leisure ask for. */
export const PROPS: Record<string, ItemBox[]> = { ...WOODS, ...POND, ...FIELD, ...STABLE, ...CRAFT, ...TABLE, ...HOME, ...REST, ...SOCIAL, ...PLAY };
const models = new Map<string, ItemModel>();
/** What a thing looks like, whether it is an item or not. */
export function modelOf(key: string): ItemModel {
  let m = models.get(key);
  if (!m) models.set(key, (m = PROPS[key] ? { boxes: PROPS[key]!, pose: 'tool' } : itemModel(key)));
  return m;
}
