import { describe, expect, it } from 'vitest';
import type { ResolveInput } from '../../src/core/resolver.ts';
import { resolvePlan } from '../../src/core/resolver.ts';
import type { Balance, OptionType, Stats } from '../../src/core/types.ts';
import { balance as shipped } from '../../src/data.ts';
import { dice } from './helpers.ts';

// The spec's numbers, so tuning the shipped difficulty doesn't break these tests.
const balance: Balance = {
  ...shipped,
  options: {
    safe: { difficulty: 7, heatOnSuccess: 0 },
    risky: { difficulty: 8, heatOnSuccess: -1 },
    absurd: { difficulty: 9, heatOnSuccess: -2 },
  },
};
const stats = (brains: number): Stats => ({ brawn: 1, brains, sneak: 1, charm: 1 });
const plan = (type: OptionType, brains: number, extra: Partial<ResolveInput> = {}): ResolveInput => ({
  option: { id: 'A', type, text: '', stat: 'brains', tags: ['clever'], keywords: [] },
  backers: [{ id: 'player', stats: stats(brains) }],
  rollBonus: 0,
  hasReroll: false,
  heat: 3,
  ...extra,
});

describe('resolvePlan', () => {
  it.each([
    // type, die, result, heat after starting at 3 with a stat of 3
    ['safe', 4, 'success', 3],
    ['safe', 3, 'messy', 4],
    ['safe', 2, 'messy', 4],
    ['safe', 1, 'fail', 5],
    ['risky', 5, 'success', 2],
    ['risky', 3, 'messy', 4],
    ['risky', 2, 'fail', 5],
    ['absurd', 6, 'success', 1],
    ['absurd', 4, 'messy', 4],
    ['absurd', 3, 'fail', 5],
  ] as const)('%s with a %i is a %s and leaves heat at %i', (type, die, result, heatAfter) => {
    expect(resolvePlan(plan(type, 3), balance, dice(die))).toMatchObject({ result, heatAfter, total: die + 3 });
  });

  it('keeps heat between 0 and 5', () => {
    expect(resolvePlan(plan('absurd', 5, { heat: 1 }), balance, dice(6)).heatAfter).toBe(0);
    expect(resolvePlan(plan('safe', 1, { heat: 4 }), balance, dice(1)).heatAfter).toBe(5);
  });

  it('uses the best relevant stat among the backers', () => {
    const backers = [
      { id: 'player', stats: stats(2) },
      { id: 'professor', stats: stats(5) },
      { id: 'lawyer', stats: stats(4) },
    ];
    expect(resolvePlan(plan('safe', 0, { backers }), balance, dice(2))).toMatchObject({
      bestVoter: 'professor',
      statValue: 5,
      total: 7,
      result: 'success',
    });
  });

  it('adds power-up bonuses', () => {
    expect(resolvePlan(plan('safe', 3, { rollBonus: 2 }), balance, dice(2)).result).toBe('success');
  });

  it('rerolls once when the first roll is not a success', () => {
    expect(resolvePlan(plan('safe', 3, { hasReroll: true }), balance, dice(1, 6))).toMatchObject({
      dice: [1, 6],
      result: 'success',
    });
    expect(resolvePlan(plan('safe', 3, { hasReroll: true }), balance, dice(3, 1)).result).toBe('fail');
    expect(resolvePlan(plan('safe', 3, { hasReroll: true }), balance, dice(4)).dice).toEqual([4]);
  });
});
