import { describe, expect, it } from 'vitest';
import { STATS, TAGS } from '../../src/core/types.ts';
import { balance, content } from '../../src/data.ts';

const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe('content', () => {
  it('ships the amounts in the spec', () => {
    expect(content.players).toHaveLength(3);
    expect(content.companions).toHaveLength(8);
    expect(content.tasks).toHaveLength(6);
    expect(content.powerups.filter((p) => p.kind === 'normal')).toHaveLength(8);
    expect(content.powerups.filter((p) => p.kind === 'catch')).toHaveLength(4);
  });

  it('has no repeated ids', () => {
    for (const list of [
      ids([...content.players, ...content.companions]),
      ids([...content.tasks, content.finalTask]),
      ids(content.powerups),
    ]) {
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it.each([...content.players, ...content.companions])('$name has stats from 1 to 5', ({ stats }) => {
    expect(Object.keys(stats).sort()).toEqual([...STATS].sort());
    for (const value of Object.values(stats)) {
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(5);
    }
  });

  it.each(content.companions)('$name has valid tastes, reliability and rival', (companion) => {
    expect(Object.keys(balance.flake.base)).toContain(companion.reliability);
    for (const tag of [...companion.likes, ...companion.hates]) expect(TAGS).toContain(tag);
    expect(companion.likes.filter((tag) => companion.hates.includes(tag))).toEqual([]);
    expect(ids(content.companions)).toContain(companion.rival);
    expect(companion.rival).not.toBe(companion.id);
  });

  it.each([...content.tasks, content.finalTask])('$name offers one safe, one risky and one absurd option', (task) => {
    expect(task.options.map(({ id, type }) => [id, type])).toEqual([
      ['A', 'safe'],
      ['B', 'risky'],
      ['C', 'absurd'],
    ]);
    for (const option of task.options) {
      expect(STATS).toContain(option.stat);
      expect(option.tags.length).toBeGreaterThanOrEqual(1);
      expect(option.tags.length).toBeLessThanOrEqual(2);
      for (const tag of option.tags) expect(TAGS).toContain(tag);
    }
  });

  it('gives a hidden catch to catch cards only', () => {
    for (const powerup of content.powerups) expect(Boolean(powerup.catch)).toBe(powerup.kind === 'catch');
  });
});
