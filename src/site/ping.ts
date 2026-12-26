import type { Entry } from '../cloud/api.ts';

// How long the line to the servers is, there and back. Those that run in the same place are equally far away, so one of them answers for all.

/** How often one is asked: the first time it may have to wake up a little, and only the quickest answer counts. */
const TIMES = 4;
/** How long what was found out is good for, and when to try again where nobody answered, in ms. */
const GOOD = 5 * 60000, AGAIN = 30000;

type Spot = Pick<Entry, 'id' | 'place'>;
interface Line { ms: number; until: number; asking: Promise<void> | null }
/** By place, or by server where nobody knows yet where it runs. */
const lines = new Map<string, Line>(), keyOf = (e: Spot) => e.place || e.id;

async function time(id: string): Promise<number> {
  let best = Infinity;
  try {
    for (let i = 0; i < TIMES; i++) {
      const from = performance.now(), r = await fetch(`/api/servers/${id}/ping`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!r.ok) break;
      best = Math.min(best, performance.now() - from);
    }
  } catch { /* what there is so far has to do */ }
  return best;
}
/** Finds out about all that nobody has asked for a while. Returns whether anything was new. */
export async function measure(spots: readonly Spot[]): Promise<boolean> {
  const all = new Set<Promise<void>>();
  for (const e of spots) {
    const key = keyOf(e), line = lines.get(key) ?? { ms: Infinity, until: 0, asking: null };
    lines.set(key, line);
    if (Date.now() >= line.until) line.asking ??= time(e.id).then((ms) => { line.ms = ms; line.until = Date.now() + (ms < Infinity ? GOOD : AGAIN); line.asking = null; });
    if (line.asking) all.add(line.asking);
  }
  await Promise.all(all);
  return all.size > 0;
}
/** In ms, or null if nobody knows. */
export const pingOf = (e: Spot): number | null => { const ms = [e.place, e.id].map((k) => lines.get(k)?.ms ?? Infinity).find((v) => v < Infinity) ?? Infinity; return ms < Infinity ? Math.max(1, Math.round(ms)) : null; };
/** The places among them that have answered, the nearest first. */
export const nearest = (spots: readonly Spot[]): string[] => spots.filter((e) => e.place && pingOf(e) !== null).sort((a, b) => pingOf(a)! - pingOf(b)! || (a.place < b.place ? -1 : 1)).map((e) => e.place);
