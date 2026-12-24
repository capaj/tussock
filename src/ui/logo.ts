import { Rng } from '../core/math.ts';
import { svg } from './dom.ts';

const FONT: Record<string, string[]> = {
  T: ['11111', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '01110', '00001', '00001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '01110'],
  C: ['01111', '10000', '10000', '10000', '10000', '01111'],
  K: ['10001', '10010', '11100', '10010', '10001', '10001'],
};

/** The name laid in small stones, with grass growing out of every ledge. */
export function logo(): SVGSVGElement {
  const r = new Rng(31), U = 10, stones: string[] = [], blades: string[] = [];
  let x = 0;
  for (const c of 'TUSSOCK') {
    const g = FONT[c]!;
    g.forEach((row, j) => [...row].forEach((on, i) => {
      if (on !== '1') return;
      const px = x + i * U, py = j * U, l = 84 + r.range(-7, 6) - j * 1.6;
      stones.push(`<rect x="${px}" y="${py}" width="${U + 0.35}" height="${U + 0.35}" rx="0.7" fill="hsl(${42 + r.range(-4, 4)} ${26 + r.range(-6, 6)}% ${l}%)"/>`);
      if (j && g[j - 1]![i] === '1') return;
      for (let k = 0, n = r.int(5, 8); k < n; k++) {
        const bx = px + r.range(0.3, U - 0.3), h = r.range(3, 8.5) * (j ? 0.62 : 1), lean = r.range(-3.4, 4.2), w = r.range(0.5, 0.95);
        blades.push(`<path d="M${(bx - w).toFixed(1)} ${py + 0.6}Q${(bx + lean * 0.25).toFixed(1)} ${(py - h * 0.6).toFixed(1)} ${(bx + lean).toFixed(1)} ${(py - h).toFixed(1)}Q${(bx + lean * 0.4 + w).toFixed(1)} ${(py - h * 0.5).toFixed(1)} ${(bx + w).toFixed(1)} ${py + 0.6}z" fill="hsl(${r.range(72, 96).toFixed(0)} ${r.range(38, 56).toFixed(0)}% ${r.range(30, 50).toFixed(0)}%)" style="animation-delay:${(-r.next() * 4).toFixed(2)}s"/>`);
      }
    }));
    x += (g[0]!.length + 1) * U;
  }
  return svg(`-4 -11 ${x + 2} 74`, `<g class="stones">${stones.join('')}</g><g class="blades">${blades.join('')}</g>`, 'logo');
}
