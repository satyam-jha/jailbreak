import type { Stream } from './rng.ts';
import type { Balance, Companion, OptionId, Task, TaskOption } from './types.ts';

export function getOption(task: Task, id: OptionId): TaskOption {
  const option = task.options.find((candidate) => candidate.id === id);
  if (!option) throw new Error(`Task ${task.id} has no option ${id}`);
  return option;
}

export const likesOption = (companion: Companion, option: TaskOption) =>
  option.tags.some((tag) => companion.likes.includes(tag));

export const hatesOption = (companion: Companion, option: TaskOption) =>
  option.tags.some((tag) => companion.hates.includes(tag));

/** The option a companion backs before anyone speaks: their taste plus a little luck. */
export function openingChoice(companion: Companion, task: Task, balance: Balance, stream: Stream): OptionId {
  const { like, hate, noise } = balance.openingStance;
  let best: { id: OptionId; score: number } | undefined;
  for (const option of task.options) {
    let score = stream.next() * noise;
    for (const tag of option.tags) {
      if (companion.likes.includes(tag)) score += like;
      if (companion.hates.includes(tag)) score += hate;
    }
    if (!best || score > best.score) best = { id: option.id, score };
  }
  if (!best) throw new Error(`Task ${task.id} has no options`);
  return best.id;
}
