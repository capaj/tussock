import { ITEMS } from '../game/src/game/items.ts';
import * as B from '../game/src/world/blocks.ts';
const all = ITEMS instanceof Map ? [...ITEMS.entries()] : Object.entries(ITEMS as any);
console.log('ITEMS ' + all.length);
console.log(all.map(([k, v]: any) => `${k}=${v.name ?? ''}`).join('; '));
console.log('\nBLOCKS');
console.log(Object.entries(B).filter(([k, v]) => /^[A-Z0-9_]+$/.test(k) && typeof v === 'number').map(([k, v]) => `${k}=${v}`).join(' '));
