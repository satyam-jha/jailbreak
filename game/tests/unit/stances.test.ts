import { describe, expect, it } from 'vitest';
import { convictionFor, sway } from '../../src/ai/sway.ts';
import { createRng } from '../../src/core/rng.ts';
import { getCompanion } from '../../src/core/run.ts';
import { openingChoice } from '../../src/core/stances.ts';
import type { Stance } from '../../src/core/types.ts';
import { balance, content } from '../../src/data.ts';
import { scripted } from './helpers.ts';

const task = (id: string) => content.tasks.find((t) => t.id === id)!;
const who = (id: string) => getCompanion(content, id);

describe('openingChoice', () => {
  it('follows a clear favourite whatever the luck', () => {
    const stream = createRng(5)('stances');
    for (let i = 0; i < 200; i++) {
      // Chef likes both tags of posing as the inspector.
      expect(openingChoice(who('chef'), task('canteen'), balance, stream)).toBe('C');
      expect(openingChoice(who('muscle'), task('canteen'), balance, stream)).toBe('B');
    }
  });

  it('uses luck between options they like equally', () => {
    // Laundry: Tony likes A (sneaky) and C (absurd), and hates B (social).
    expect(openingChoice(who('conspiracy'), task('laundry'), balance, scripted(0.9, 0.9, 0.1))).toBe('A');
    expect(openingChoice(who('conspiracy'), task('laundry'), balance, scripted(0.1, 0.9, 0.9))).toBe('C');
  });
});

describe('sway', () => {
  const swayOne = (id: string, taskId: string, named: 'A' | 'B' | 'C', from: 'A' | 'B' | 'C', roll: number) =>
    sway([who(id)], { [id]: { option: from, conviction: 2 } as Stance }, task(taskId), named, balance, scripted(roll))[
      id
    ]!.option;

  it('switches 35% of the time on a neutral option', () => {
    // The professor neither likes nor hates the canteen queue (sneaky).
    expect(swayOne('professor', 'canteen', 'A', 'B', 0.349)).toBe('A');
    expect(swayOne('professor', 'canteen', 'A', 'B', 0.351)).toBe('B');
  });

  it('switches 60% of the time on a liked option', () => {
    expect(swayOne('professor', 'cell', 'A', 'B', 0.599)).toBe('A');
    expect(swayOne('professor', 'cell', 'A', 'B', 0.601)).toBe('B');
  });

  it('switches 10% of the time on a hated option', () => {
    expect(swayOne('professor', 'cell', 'C', 'B', 0.099)).toBe('C');
    expect(swayOne('professor', 'cell', 'C', 'B', 0.101)).toBe('B');
  });

  it('sets conviction by taste', () => {
    expect(convictionFor(who('professor'), task('cell'), 'A')).toBe(3);
    expect(convictionFor(who('professor'), task('cell'), 'B')).toBe(2);
    expect(convictionFor(who('professor'), task('cell'), 'C')).toBe(1);
  });
});
