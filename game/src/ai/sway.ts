import type { Stream } from '../core/rng.ts';
import { getOption, hatesOption, likesOption } from '../core/stances.ts';
import type { Balance, Companion, Conviction, OptionId, Stance, Task } from '../core/types.ts';

/** How the offline crew reacts when the player argues for an option. */
export function sway(
  crew: Companion[],
  before: Record<string, Stance>,
  task: Task,
  named: OptionId,
  balance: Balance,
  stream: Stream,
): Record<string, Stance> {
  const { switchChance, likePoints, hatePoints } = balance.mock;
  const target = getOption(task, named);
  return Object.fromEntries(
    crew.map((companion): [string, Stance] => {
      const current = before[companion.id];
      if (!current) throw new Error(`No stance for ${companion.id}`);
      let chance = switchChance;
      if (likesOption(companion, target)) chance += likePoints;
      if (hatesOption(companion, target)) chance += hatePoints;
      // Always roll, so one companion's opinion never shifts another's luck.
      const switches = stream.chance(chance);
      const option = switches ? named : current.option;
      return [companion.id, { option, conviction: convictionFor(companion, task, option) }];
    }),
  );
}

/** Companions stand firm behind options they like and waver on ones they hate. */
export function convictionFor(companion: Companion, task: Task, optionId: OptionId): Conviction {
  const option = getOption(task, optionId);
  const likes = likesOption(companion, option);
  const hates = hatesOption(companion, option);
  if (likes === hates) return 2;
  return likes ? 3 : 1;
}
