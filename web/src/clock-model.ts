// A teaching model of two equally old copies of one ancestral stretch.
// Assume neutral changes, no recombination, and a fresh position at each event.
import { random } from './changing.ts';

export const positions = 1_000_000;
export const interval = 100; // mean generations between changes on ONE branch
export const duration = 1000;
export interface Difference {
  generation: number;
  copy: 0 | 1;
  position: number;
  before: string;
  after: string;
}

/** Sample exponential waiting times for independent changes on the two branches combined.
 * Rounding up an event time assigns it to its generation. One history can be scrubbed both ways. */
export function historyOfCopies(seed: number): Difference[] {
  const rand = random(seed);
  const occupied = new Set<number>(), events: Difference[] = [];
  let elapsed = 0;
  // Warm up the generator so adjacent seeds don't all give the same first generation.
  rand(); rand();
  for (;;) {
    elapsed += -Math.log1p(-rand()) * interval / 2;
    if (elapsed > duration) break;
    let position: number;
    do { position = 1 + Math.floor(rand() * positions); } while (occupied.has(position));
    occupied.add(position);
    const index = Math.floor(rand() * 4);
    events.push({ generation: Math.ceil(elapsed), copy: rand() < 0.5 ? 0 : 1, position,
      before: 'ACGT'.charAt(index), after: 'ACGT'.charAt((index + 1 + Math.floor(rand() * 3)) % 4) });
  }
  return events;
}

/** Both copies have had time to change. No differences gives no useful point date here. */
export function estimate(count: number, assumedInterval: number): number | null {
  return count === 0 ? null : count * assumedInterval / 2;
}
