import { describe, expect, it } from 'vitest';
import type { OptionId, Reliability } from '../../src/core/types.ts';
import type { CastVote, VoteInput } from '../../src/core/vote.ts';
import { castVotes, countVotes, flakeChance, PLAYER } from '../../src/core/vote.ts';
import { balance } from '../../src/data.ts';
import { scripted } from './helpers.ts';

const voter = (id: string, option: OptionId, reliability: Reliability = 'solid') => ({
  id,
  reliability,
  stance: { option, conviction: 2 as const },
});

const input = (voters: VoteInput['voters'], extra: Partial<VoteInput> = {}): VoteInput => ({
  voters,
  playerOption: 'A',
  playerVoteCounts: true,
  playerSpoke: true,
  flakePoints: 0,
  ...extra,
});

const votes = (playerOption: OptionId | null, ...options: OptionId[]): CastVote[] => [
  { voter: PLAYER, option: playerOption ?? 'A', promised: 'A', flaked: false, counts: playerOption !== null },
  ...options.map((option, i) => ({ voter: `c${i}`, option, promised: option, flaked: false, counts: true })),
];

describe('flakeChance', () => {
  it.each([
    ['solid', 2, 10],
    ['shaky', 2, 25],
    ['chaos', 2, 40],
    ['shaky', 1, 35],
    ['shaky', 3, 15],
  ] as const)('%s with conviction %i is %i%%', (reliability, conviction, expected) => {
    expect(flakeChance(reliability, conviction, true, 0, balance)).toBe(expected);
  });

  it('ignores conviction when the player never spoke', () => {
    expect(flakeChance('shaky', 1, false, 0, balance)).toBe(25);
    expect(flakeChance('shaky', 3, false, 0, balance)).toBe(25);
  });

  it('stays between 5% and 60%, power-ups included', () => {
    expect(flakeChance('solid', 3, true, 0, balance)).toBe(5);
    expect(flakeChance('solid', 3, true, -10, balance)).toBe(5);
    expect(flakeChance('chaos', 1, true, 15, balance)).toBe(60);
  });
});

describe('castVotes', () => {
  it('keeps every promise when nobody rolls a flake', () => {
    const ballot = castVotes(
      input([voter('a', 'A'), voter('b', 'B'), voter('c', 'B'), voter('d', 'B')]),
      balance,
      scripted(0.99, 0.99, 0.99, 0.99),
    );
    expect(ballot.votes.some((vote) => vote.flaked)).toBe(false);
    expect(ballot).toMatchObject({ winner: 'B', tied: false });
  });

  it('sends a flake to one of the other two options', () => {
    for (const [luck, expected] of [[0.1, 'A'], [0.9, 'C']] as const) {
      const ballot = castVotes(
        input([voter('a', 'A'), voter('b', 'B'), voter('c', 'A'), voter('d', 'A')]),
        balance,
        scripted(0.99, 0, 0.99, 0.99, luck),
      );
      expect(ballot.votes.at(-1)).toEqual({ voter: 'b', option: expected, promised: 'B', flaked: true, counts: true });
    }
  });

  it('allows at most 2 flakes and keeps the highest chances', () => {
    const ballot = castVotes(
      input([voter('solid', 'A'), voter('chaos', 'A', 'chaos'), voter('solid2', 'A'), voter('shaky', 'A', 'shaky')]),
      balance,
      // Four flakes rolled, three shuffle draws, two new votes.
      scripted(0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5),
    );
    expect(ballot.votes.filter((vote) => vote.flaked).map((vote) => vote.voter).sort()).toEqual(['chaos', 'shaky']);
  });

  it('reveals the player first and flakes last', () => {
    const ballot = castVotes(
      input([voter('flaky', 'A'), voter('b', 'A'), voter('c', 'A'), voter('d', 'A')]),
      balance,
      scripted(0, 0.99, 0.99, 0.99, 0.5),
    );
    expect(ballot.votes.map((vote) => vote.voter)).toEqual([PLAYER, 'b', 'c', 'd', 'flaky']);
  });
});

describe('countVotes', () => {
  it('gives a tie to the player when their option is in it', () => {
    expect(countVotes(votes('B', 'A', 'A', 'B', 'C'), scripted())).toEqual({ winner: 'B', tied: true });
  });

  it('picks at random when the player is not in the tie', () => {
    expect(countVotes(votes('C', 'A', 'A', 'B', 'B'), scripted(0.1))).toEqual({ winner: 'A', tied: true });
    expect(countVotes(votes('C', 'A', 'A', 'B', 'B'), scripted(0.9))).toEqual({ winner: 'B', tied: true });
  });

  it('ignores the player and breaks ties at random when their vote does not count', () => {
    expect(countVotes(votes(null, 'A', 'A', 'B', 'B'), scripted(0.9))).toEqual({ winner: 'B', tied: true });
    expect(countVotes(votes(null, 'A', 'B', 'B', 'C'), scripted())).toEqual({ winner: 'B', tied: false });
  });
});
