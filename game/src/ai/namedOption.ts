import type { OptionId, Task } from '../core/types.ts';

/** Works out which option a typed message argues for, or null if it names none. */
export function namedOption(message: string, task: Task): OptionId | null {
  const explicit = [...message.matchAll(/\b(?:option|plan)\s+([abc])\b/gi)].at(-1)?.[1];
  if (explicit) return explicit.toUpperCase() as OptionId;

  const words: string[] = message.toLowerCase().match(/[a-z]+/g) ?? [];
  const scores = task.options.map((option) => ({
    id: option.id,
    count: words.filter((word) => option.keywords.includes(word)).length,
    last: Math.max(...option.keywords.map((keyword) => words.lastIndexOf(keyword))),
  }));
  // Most mentions wins. If that's equal, people usually end on the plan they want.
  const [best] = scores.sort((a, b) => b.count - a.count || b.last - a.last);
  if (best && best.count > 0) return best.id;

  // A lone capital B or C. "A" is skipped because it's also a word.
  return (message.match(/\b[BC]\b/)?.[0] as OptionId | undefined) ?? null;
}
