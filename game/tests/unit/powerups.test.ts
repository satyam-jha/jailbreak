import { describe, expect, it } from 'vitest';
import type { Bonuses } from '../../src/core/powerups.ts';
import { applyEffects, boostedStats, noNextTask, offerPowerups } from '../../src/core/powerups.ts';
import { createRng } from '../../src/core/rng.ts';
import { getPowerup } from '../../src/core/run.ts';
import { balance, content } from '../../src/data.ts';

const start = (heat = 2): Bonuses => ({
  heat,
  stats: { brawn: 0, brains: 0, sneak: 0, charm: 0 },
  rerolls: 0,
  next: noNextTask(balance),
});

/** Takes a card the way a run does: its effect, then its catch. */
function take(id: string, from = start()): Bonuses {
  const powerup = getPowerup(content, id);
  const after = applyEffects(from, powerup.effects, balance);
  return powerup.catch ? applyEffects(after, powerup.catch.effects, balance) : after;
}

const tested = {
  lucky_sock: { next: { rollBonus: 1 } },
  extra_pudding: { heat: 1 },
  protein_soap: { stats: { brawn: 1, brains: 0, sneak: 0, charm: 0 } },
  stolen_crossword: { stats: { brawn: 0, brains: 1, sneak: 0, charm: 0 } },
  quiet_slippers: { stats: { brawn: 0, brains: 0, sneak: 1, charm: 0 } },
  fake_moustache: { stats: { brawn: 0, brains: 0, sneak: 0, charm: 1 } },
  friendship_bracelet: { next: { flakePoints: -10 } },
  master_spoon: { rerolls: 1 },
  golden_shoes: { heat: 3, stats: { brawn: 0, brains: 0, sneak: 0, charm: 2 } },
  energy_drink: { next: { rollBonus: 2, flakePoints: 15 } },
  guards_radio: { heat: 0, next: { messageLimit: 2 } },
  truth_serum: { next: { showFlakeChances: true, playerVoteCounts: false } },
};

describe('power-up effects', () => {
  it('covers every power-up', () => {
    expect(Object.keys(tested).sort()).toEqual(content.powerups.map((p) => p.id).sort());
  });

  it.each(Object.entries(tested))('%s does what its card says and nothing else', (id, changes) => {
    const before = start();
    expect(take(id)).toEqual({ ...before, ...changes, next: { ...before.next, ...('next' in changes ? changes.next : {}) } });
  });

  it('never drops heat below 0', () => {
    expect(take('extra_pudding', start(0)).heat).toBe(0);
  });

  it('caps stats at 6', () => {
    const bonus = take('golden_shoes', take('fake_moustache')).stats;
    expect(boostedStats({ brawn: 1, brains: 1, sneak: 1, charm: 5 }, bonus, balance).charm).toBe(6);
    expect(boostedStats({ brawn: 1, brains: 1, sneak: 1, charm: 2 }, bonus, balance).charm).toBe(5);
  });
});

describe('offerPowerups', () => {
  it('offers 4 normal cards and 1 catch, in random positions, skipping taken ones', () => {
    const stream = createRng(9)('powerups');
    const catchPositions = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const offer = offerPowerups(content.powerups, ['lucky_sock', 'truth_serum'], balance, stream);
      expect(new Set(offer).size).toBe(5);
      expect(offer).not.toContain('lucky_sock');
      expect(offer).not.toContain('truth_serum');
      const kinds = offer.map((id) => getPowerup(content, id).kind);
      expect(kinds.filter((kind) => kind === 'catch')).toHaveLength(1);
      catchPositions.add(kinds.indexOf('catch'));
    }
    expect(catchPositions.size).toBe(5);
  });
});
