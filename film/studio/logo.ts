/** The stones and the blades of the game's logo as numbers (same dice as src/ui/logo.ts): bun studio/logo.ts > model/logo.json */
import { readFileSync } from 'node:fs';
import { Rng } from '../game/src/core/math.ts';
const src = readFileSync('game/src/ui/logo.ts', 'utf8');
const FONT = new Function(`return ${src.slice(src.indexOf('= {') + 2, src.indexOf('};') + 1)}`)() as Record<string, string[]>;
const r = new Rng(31), U = 10, stones: object[] = [];
let x = 0;
for (const c of 'TUSSOCK') {
  const g = FONT[c]!;
  g.forEach((row, j) => [...row].forEach((on, i) => {
    if (on !== '1') return;
    const px = x + i * U, py = j * U, l = 84 + r.range(-7, 6) - j * 1.6, stone = { x: px / U, y: -j, hsl: [42 + r.range(-4, 4), 26 + r.range(-6, 6), l], top: j === 0, blades: [] as object[] };
    stones.push(stone);
    if (j && g[j - 1]![i] === '1') return;
    for (let k = 0, n = r.int(5, 8); k < n; k++) {
      const bx = px + r.range(0.3, U - 0.3), h = r.range(3, 8.5) * (j ? 0.62 : 1), lean = r.range(-3.4, 4.2), w = r.range(0.5, 0.95), hsl = [r.range(72, 96), r.range(38, 56), r.range(30, 50)];
      r.next();
      stone.blades.push({ x: (bx - px) / U, h: h / U, lean: lean / U, w: w / U, hsl });
    }
  }));
  x += (g[0]!.length + 1) * U;
}
console.log(JSON.stringify({ wide: x / U - 1, stones }));
process.exit(0);
