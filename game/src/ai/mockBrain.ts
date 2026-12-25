import type { Stream } from '../core/rng.ts';
import { getOption, hatesOption } from '../core/stances.ts';
import type { Balance, Companion, Line, Mood, Stance, Tag, Task } from '../core/types.ts';
import type { ArgueRequest, Brain, Flake } from './brain.ts';
import { namedOption } from './namedOption.ts';
import { sway } from './sway.ts';

/** One companion's canned lines, from content/mock. {target} becomes a name. */
export interface MockLines {
  idle: string[];
  argue: Record<Tag, string[]>;
  rival: string[];
  insult: string[];
  switch: string[];
  stay: string[];
  excuse: string[];
}

const PLAYER = 'player';

/** Plays the crew from canned lines, with no internet. Also covers for failed live calls. */
export class MockBrain implements Brain {
  readonly #lines: Record<string, MockLines>;
  readonly #balance: Balance;
  readonly #stream: Stream;
  readonly #used = new Set<string>();

  constructor(lines: Record<string, MockLines>, balance: Balance, stream: Stream) {
    this.#lines = lines;
    this.#balance = balance;
    this.#stream = stream;
  }

  async argue({ task, crew, stances, message }: ArgueRequest) {
    if (message === null) return { lines: this.#opening(task, crew, stances), stances };

    const named = namedOption(message, task);
    const after = named ? sway(crew, stances, task, named, this.#balance, this.#stream) : stances;
    return { lines: this.#reaction(task, crew, stances, after, message), stances: after };
  }

  async excuses(_task: Task, flakes: Flake[]) {
    return Object.fromEntries(
      flakes.map(({ companion }) => [companion.id, this.#pick(this.#linesFor(companion).excuse)]),
    );
  }

  /** 3 or 4 lines: someone makes a case, two people fight, and maybe another case. */
  #opening(task: Task, crew: Companion[], stances: Record<string, Stance>): Line[] {
    const quarrel = this.#quarrel(task, crew, stances);
    const others = this.#stream.shuffle(crew.filter(({ id }) => !quarrel.some((line) => line.speaker === id)));
    const cases = others.map((companion) => this.#argue(companion, task, stances));
    return [...cases.slice(0, 1), ...quarrel, ...(this.#stream.chance(60) ? cases.slice(1, 2) : [])];
  }

  /** 4 to 6 lines. Everyone who changed their mind speaks, so the player sees why. */
  #reaction(
    task: Task,
    crew: Companion[],
    before: Record<string, Stance>,
    after: Record<string, Stance>,
    message: string,
  ): Line[] {
    const changed = crew.filter(({ id }) => before[id]!.option !== after[id]!.option);
    const unmoved = this.#stream.shuffle(crew.filter((companion) => !changed.includes(companion)));
    const text = message.toLowerCase();
    const addressed = (companion: Companion) => text.includes(companion.short.toLowerCase());
    unmoved.sort((a, b) => Number(addressed(b)) - Number(addressed(a)));

    const speakers = [...changed, ...unmoved.slice(0, Math.min(2, 4 - changed.length))];
    speakers.sort((a, b) => Number(addressed(b)) - Number(addressed(a)));
    const named = namedOption(message, task);
    const replies = speakers.map((companion): Line => {
      const lines = this.#linesFor(companion);
      if (changed.includes(companion)) return this.#line(companion, PLAYER, lines.switch, 'happy');
      if (after[companion.id]!.option === named) return this.#argue(companion, task, after);
      return this.#line(companion, PLAYER, lines.stay, 'suspicious');
    });
    const half = Math.ceil(replies.length / 2);
    const first = replies.slice(0, half);
    const quarrel = this.#quarrel(task, crew, after);
    const last = replies.slice(half);
    // Both insults stand alone, so either can go first. Avoid one person speaking twice running.
    if (first.at(-1)?.speaker === quarrel[0]?.speaker) quarrel.reverse();
    if (quarrel.at(-1)?.speaker === last[0]?.speaker) last.reverse();
    return [...first, ...quarrel, ...last];
  }

  /** An insult and a comeback. Real rivals go first; otherwise people attack plans they hate. */
  #quarrel(task: Task, crew: Companion[], stances: Record<string, Stance>): Line[] {
    const order = this.#stream.shuffle(crew);
    const inCrew = (id: string) => crew.find((companion) => companion.id === id);
    const optionOf = (companion: Companion) => getOption(task, stances[companion.id]!.option);

    let attacker = order.find((companion) => inCrew(companion.rival));
    let target = attacker && inCrew(attacker.rival);
    if (!attacker || !target) {
      const findTarget = (from: Companion, dislikes: (other: Companion) => boolean) =>
        order.find((other) => other !== from && dislikes(other));
      attacker = order.find((from) => findTarget(from, (other) => hatesOption(from, optionOf(other)))) ?? order[0]!;
      const from = attacker;
      target =
        findTarget(from, (other) => hatesOption(from, optionOf(other))) ??
        findTarget(from, (other) => optionOf(other) !== optionOf(from)) ??
        findTarget(from, () => true)!;
    }
    return [this.#attack(attacker, target), this.#attack(target, attacker)];
  }

  #attack(from: Companion, to: Companion): Line {
    const { rival, insult } = this.#linesFor(from);
    return this.#line(from, to.id, from.rival === to.id ? rival : insult, 'angry', to.short);
  }

  #argue(companion: Companion, task: Task, stances: Record<string, Stance>): Line {
    const { tags } = getOption(task, stances[companion.id]!.option);
    const tag = tags.find((candidate) => companion.likes.includes(candidate)) ?? tags[0]!;
    return this.#line(companion, 'all', this.#linesFor(companion).argue[tag], 'smug');
  }

  #line(speaker: Companion, to: string, pool: string[], mood: Mood, target = ''): Line {
    return {
      speaker: speaker.id,
      to,
      text: this.#pick(pool).replaceAll('{target}', target),
      mood: speaker.id === 'sleeper' && mood !== 'angry' ? 'sleepy' : mood,
    };
  }

  #linesFor(companion: Companion): MockLines {
    const lines = this.#lines[companion.id];
    if (!lines) throw new Error(`No canned lines for ${companion.id}`);
    return lines;
  }

  /** Avoids repeating a line until the rest of its group has been used. */
  #pick(pool: string[]): string {
    let fresh = pool.filter((line) => !this.#used.has(line));
    if (fresh.length === 0) {
      for (const line of pool) this.#used.delete(line);
      fresh = pool;
    }
    const line = this.#stream.pick(fresh);
    this.#used.add(line);
    return line;
  }
}
