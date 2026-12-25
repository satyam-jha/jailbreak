import type { Stream } from './rng.ts';
import type { Balance, Conviction, OptionId, Reliability, Stance } from './types.ts';
import { OPTION_IDS } from './types.ts';

export const PLAYER = 'player';

export interface Voter {
  id: string;
  reliability: Reliability;
  stance: Stance;
}

export interface VoteInput {
  voters: Voter[];
  playerOption: OptionId;
  /** False after Truth Serum's catch. */
  playerVoteCounts: boolean;
  /** If the player never spoke, every conviction counts as 2. */
  playerSpoke: boolean;
  /** Points added to every flake chance by power-ups. */
  flakePoints: number;
}

export interface CastVote {
  /** A companion id or "player". */
  voter: string;
  option: OptionId;
  promised: OptionId;
  flaked: boolean;
  counts: boolean;
}

export interface Ballot {
  /** In reveal order: the player, then kept promises, then flakes. */
  votes: CastVote[];
  winner: OptionId;
  tied: boolean;
}

const NEUTRAL: Conviction = 2;

export function flakeChance(
  reliability: Reliability,
  conviction: Conviction,
  playerSpoke: boolean,
  flakePoints: number,
  balance: Balance,
): number {
  const { base, conviction: points, min, max } = balance.flake;
  const chance = base[reliability] + points[playerSpoke ? conviction : NEUTRAL] + flakePoints;
  return Math.min(max, Math.max(min, chance));
}

export function castVotes(input: VoteInput, balance: Balance, stream: Stream): Ballot {
  const rolled = input.voters
    .map(({ id, reliability, stance }) => ({
      id,
      chance: flakeChance(reliability, stance.conviction, input.playerSpoke, input.flakePoints, balance),
    }))
    .filter(({ chance }) => stream.chance(chance));

  // Shuffling first makes equal chances a fair draw, because sorting keeps their order.
  const kept = rolled.length > balance.flake.maxPerVote ? stream.shuffle(rolled) : rolled;
  const flakes = new Set(
    kept
      .sort((a, b) => b.chance - a.chance)
      .slice(0, balance.flake.maxPerVote)
      .map(({ id }) => id),
  );

  const companionVotes = input.voters.map(({ id, stance }): CastVote => {
    const flaked = flakes.has(id);
    const option = flaked ? stream.pick(OPTION_IDS.filter((other) => other !== stance.option)) : stance.option;
    return { voter: id, option, promised: stance.option, flaked, counts: true };
  });
  const playerVote: CastVote = {
    voter: PLAYER,
    option: input.playerOption,
    promised: input.playerOption,
    flaked: false,
    counts: input.playerVoteCounts,
  };

  const votes = [
    playerVote,
    ...companionVotes.filter((vote) => !vote.flaked),
    ...companionVotes.filter((vote) => vote.flaked),
  ];
  return { votes, ...countVotes(votes, stream) };
}

export function countVotes(votes: CastVote[], stream: Stream): { winner: OptionId; tied: boolean } {
  const counted = votes.filter((vote) => vote.counts);
  const totals = OPTION_IDS.map((id) => ({ id, total: counted.filter((vote) => vote.option === id).length }));
  const most = Math.max(...totals.map(({ total }) => total));
  const leaders = totals.filter(({ total }) => total === most).map(({ id }) => id);

  const playerOption = counted.find((vote) => vote.voter === PLAYER)?.option;
  const winner = playerOption && leaders.includes(playerOption) ? playerOption : undefined;
  if (leaders.length === 1) return { winner: leaders[0] as OptionId, tied: false };
  return { winner: winner ?? stream.pick(leaders), tied: true };
}
