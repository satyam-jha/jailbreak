import type { Stream } from './rng.ts';
import type { Balance, Stat, Stats, TaskOption } from './types.ts';

export type Result = 'success' | 'messy' | 'fail';

export interface Outcome {
  /** Every die rolled, last one counting. Two entries mean a reroll was used. */
  dice: number[];
  stat: Stat;
  /** Who supplied the stat: a companion id or "player". */
  bestVoter: string;
  statValue: number;
  rollBonus: number;
  total: number;
  difficulty: number;
  result: Result;
  heatBefore: number;
  heatAfter: number;
}

export interface ResolveInput {
  option: TaskOption;
  /** Everyone whose counted vote went to the winning option, with final stats. */
  backers: { id: string; stats: Stats }[];
  rollBonus: number;
  hasReroll: boolean;
  heat: number;
}

export const clampHeat = (heat: number, balance: Balance) => Math.min(balance.heat.max, Math.max(0, heat));

export function judge(total: number, difficulty: number, balance: Balance): Result {
  if (total >= difficulty) return 'success';
  return difficulty - total <= balance.results.messyMaxMiss ? 'messy' : 'fail';
}

export function resolvePlan(input: ResolveInput, balance: Balance, stream: Stream): Outcome {
  const { option, backers, rollBonus, heat } = input;
  const { difficulty, heatOnSuccess } = balance.options[option.type];

  const [first, ...others] = backers;
  if (!first) throw new Error('The winning option has no backers');
  const best = others.reduce((a, b) => (b.stats[option.stat] > a.stats[option.stat] ? b : a), first);
  const statValue = best.stats[option.stat];

  const roll = () => {
    const die = stream.int(1, balance.dieSides);
    const total = die + statValue + rollBonus;
    return { die, total, result: judge(total, difficulty, balance) };
  };
  const rolls = [roll()];
  let last = rolls[0]!;
  if (last.result !== 'success' && input.hasReroll) {
    last = roll();
    rolls.push(last);
  }
  const { total, result } = last;

  const change = { success: heatOnSuccess, messy: balance.results.heatOnMessy, fail: balance.results.heatOnFail };
  return {
    dice: rolls.map(({ die }) => die),
    stat: option.stat,
    bestVoter: best.id,
    statValue,
    rollBonus,
    total,
    difficulty,
    result,
    heatBefore: heat,
    heatAfter: clampHeat(heat + change[result], balance),
  };
}
