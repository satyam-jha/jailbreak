import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng';

const draw = (seed: number, count = 20) => {
  const dice = createRng(seed)('dice');
  return Array.from({ length: count }, () => dice.int(1, 6));
};

describe('createRng', () => {
  it('repeats exactly for the same seed', () => {
    expect(draw(42)).toEqual(draw(42));
  });

  it('differs between seeds', () => {
    expect(draw(42)).not.toEqual(draw(43));
  });

  it('keeps streams independent', () => {
    const rng = createRng(42);
    for (let i = 0; i < 50; i++) rng('mock').next();
    expect(Array.from({ length: 20 }, () => rng('dice').int(1, 6))).toEqual(draw(42));
  });

  it('rolls every die face about equally often', () => {
    const counts = new Map<number, number>();
    for (const roll of draw(7, 60_000)) counts.set(roll, (counts.get(roll) ?? 0) + 1);
    expect([...counts.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    for (const count of counts.values()) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it('respects chance limits', () => {
    const votes = createRng(1)('votes');
    for (let i = 0; i < 1000; i++) {
      expect(votes.chance(0)).toBe(false);
      expect(votes.chance(100)).toBe(true);
    }
  });

  it('shuffles a copy without losing items', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const shuffled = createRng(3)('draft').shuffle(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(shuffled).not.toEqual(items);
    expect([...shuffled].sort()).toEqual(items);
  });

  it('refuses to pick from nothing', () => {
    expect(() => createRng(1)('tasks').pick([])).toThrow();
  });
});
