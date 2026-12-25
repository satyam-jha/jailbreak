import { clampHeat } from './resolver.ts';
import type { Stream } from './rng.ts';
import type { Balance, Effects, Powerup, Stats } from './types.ts';
import { STATS } from './types.ts';

/** Effects that last for one task and are then cleared. */
export interface NextTask {
  rollBonus: number;
  flakePoints: number;
  messageLimit: number;
  showFlakeChances: boolean;
  playerVoteCounts: boolean;
}

export interface Bonuses {
  heat: number;
  stats: Stats;
  rerolls: number;
  next: NextTask;
}

export const noNextTask = (balance: Balance): NextTask => ({
  rollBonus: 0,
  flakePoints: 0,
  messageLimit: balance.messages.perHuddle,
  showFlakeChances: false,
  playerVoteCounts: true,
});

/** 4 normal cards and 1 with a catch, in random order, leaving out any already taken. */
export function offerPowerups(all: Powerup[], taken: string[], balance: Balance, stream: Stream): string[] {
  const draw = (kind: Powerup['kind'], count: number) => {
    const pool = all.filter((powerup) => powerup.kind === kind && !taken.includes(powerup.id));
    if (pool.length < count) throw new Error(`Not enough ${kind} power-ups left to offer ${count}`);
    return stream.shuffle(pool).slice(0, count);
  };
  const cards = [...draw('normal', balance.powerupOffer.normal), ...draw('catch', balance.powerupOffer.catch)];
  return stream.shuffle(cards).map((powerup) => powerup.id);
}

export function applyEffects(before: Bonuses, effects: Effects, balance: Balance): Bonuses {
  const stats = { ...before.stats };
  for (const stat of STATS) stats[stat] += effects.stats?.[stat] ?? 0;
  const { next } = before;
  return {
    heat: clampHeat(before.heat + (effects.heat ?? 0), balance),
    stats,
    rerolls: before.rerolls + (effects.rerolls ?? 0),
    next: {
      rollBonus: next.rollBonus + (effects.rollBonus ?? 0),
      flakePoints: next.flakePoints + (effects.flakePoints ?? 0),
      messageLimit: Math.min(next.messageLimit, effects.messageLimit ?? next.messageLimit),
      showFlakeChances: next.showFlakeChances || (effects.showFlakeChances ?? false),
      playerVoteCounts: next.playerVoteCounts && (effects.playerVoteCounts ?? true),
    },
  };
}

export function boostedStats(base: Stats, bonus: Stats, balance: Balance): Stats {
  const stats = { ...base };
  for (const stat of STATS) stats[stat] = Math.min(balance.statCap, base[stat] + bonus[stat]);
  return stats;
}
