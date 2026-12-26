/** Lists the sounds of the game, or tells which of some names there are. */
import { SOUNDS } from '../game/src/audio/voices.ts';
const names = Object.keys(SOUNDS), ask = process.argv.slice(2);
console.log(ask.length ? ask.filter((n) => !names.includes(n)).join(' ') || 'all there' : names.join(' '));
process.exit(0);
