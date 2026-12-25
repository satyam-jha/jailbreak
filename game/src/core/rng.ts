/**
 * Seeded randomness for one run.
 *
 * Each purpose has its own stream, so drawing extra numbers in one (say, mock
 * dialogue after a failed AI call) never changes another (say, the dice).
 */
export type StreamName = 'draft' | 'tasks' | 'stances' | 'votes' | 'dice' | 'powerups' | 'mock';

export interface Stream {
  /** A number from 0 up to, but not including, 1. */
  next(): number;
  /** A whole number from min to max, including both. */
  int(min: number, max: number): number;
  /** True this percentage of the time. */
  chance(percent: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** A shuffled copy. */
  shuffle<T>(items: readonly T[]): T[];
}

export type RunRng = (name: StreamName) => Stream;

export function createRng(seed: number): RunRng {
  const streams = new Map<StreamName, Stream>();
  return (name) => {
    let stream = streams.get(name);
    if (!stream) {
      stream = createStream(hash(`${seed}:${name}`));
      streams.set(name, stream);
    }
    return stream;
  };
}

function createStream(state: number): Stream {
  // Mulberry32: small, fast, and identical in every browser.
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    chance: (percent) => next() * 100 < percent,
    pick: <T>(items: readonly T[]) => {
      if (items.length === 0) throw new Error('Cannot pick from an empty list');
      return items[int(0, items.length - 1)] as T;
    },
    shuffle: <T>(items: readonly T[]) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
  };
}

/** FNV-1a with a final mix, so nearby seeds give unrelated streams. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
