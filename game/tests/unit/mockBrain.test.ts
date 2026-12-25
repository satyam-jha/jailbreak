import { describe, expect, it } from 'vitest';
import type { ArgueRequest } from '../../src/ai/brain.ts';
import { MockBrain } from '../../src/ai/mockBrain.ts';
import { namedOption } from '../../src/ai/namedOption.ts';
import { createRng } from '../../src/core/rng.ts';
import type { Companion, OptionId, Stance } from '../../src/core/types.ts';
import { TAGS } from '../../src/core/types.ts';
import { balance, content, mockLines } from '../../src/data.ts';

const canteen = content.tasks.find((task) => task.id === 'canteen')!;

describe('canned lines', () => {
  it.each(content.companions)('$name has enough lines, all short enough', ({ id }) => {
    const { argue, excuse, ...rest } = mockLines[id]!;
    expect(Object.keys(argue).sort()).toEqual([...TAGS].sort());
    const spoken = [...Object.values(argue), ...Object.values(rest)].flat();
    expect(spoken.length + excuse.length).toBeGreaterThanOrEqual(25);
    for (const line of spoken) expect(line.replaceAll('{target}', 'Professor').length).toBeLessThanOrEqual(140);
    for (const line of excuse) expect(line.length).toBeLessThanOrEqual(120);
    for (const line of [...rest.rival, ...rest.insult]) expect(line).toContain('{target}');
    expect(new Set([...spoken, ...excuse]).size).toBe(spoken.length + excuse.length);
  });
});

describe('namedOption', () => {
  it.each([
    ["Nobody checks the lunch queue. Let's just blend in.", 'A'],
    ['FOOD FIGHT!!!', 'B'],
    ['We pose as the health inspector', 'C'],
    ['option b please', 'B'],
    ['Plan A, everyone', 'A'],
    ['I like C', 'C'],
    ['Forget the fight, join the queue', 'A'],
    ['I am a genius, trust me', null],
    ['hello', null],
  ])('reads "%s" as %s', (message, expected) => {
    expect(namedOption(message, canteen)).toBe(expected);
  });

  it('understands the wording of every option', () => {
    for (const task of [...content.tasks, content.finalTask]) {
      for (const option of task.options) expect(namedOption(option.text, task)).toBe(option.id);
    }
  });
});

describe('MockBrain', () => {
  const crews: Companion[][] = [];
  const all = content.companions;
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++)
      for (let c = b + 1; c < 8; c++)
        for (let d = c + 1; d < 8; d++) crews.push([all[a]!, all[b]!, all[c]!, all[d]!]);

  it('follows the reply rules for every possible crew', async () => {
    expect(crews).toHaveLength(70);
    const options: OptionId[] = ['A', 'B', 'C'];
    let switches = 0;
    for (const [i, crew] of crews.entries()) {
      const stream = createRng(i)('stances');
      const brain = new MockBrain(mockLines, balance, createRng(i)('mock'));
      let stances = Object.fromEntries(
        crew.map(({ id }): [string, Stance] => [id, { option: stream.pick(options), conviction: 2 }]),
      );
      const ids = crew.map(({ id }) => id);
      for (const message of [null, 'Join the queue', 'Hello there', 'Granny, food fight!']) {
        const request: ArgueRequest = { task: canteen, crew, stances, history: [], message };
        const reply = await brain.argue(request);
        expect(reply.lines.length).toBeGreaterThanOrEqual(3);
        expect(reply.lines.length).toBeLessThanOrEqual(message === null ? 4 : 6);
        expect(Object.keys(reply.stances).sort()).toEqual([...ids].sort());
        for (const line of reply.lines) {
          expect(ids).toContain(line.speaker);
          expect(line.to).not.toBe(line.speaker);
          expect(line.text).not.toContain('{');
        }
        expect(reply.lines.some((line) => ids.includes(line.to))).toBe(true);

        const rivals = crew.filter((companion) => ids.includes(companion.rival));
        if (rivals.length > 0) {
          expect(reply.lines.some((l) => rivals.some((r) => r.id === l.speaker && r.rival === l.to))).toBe(true);
        }
        for (const id of ids) {
          if (reply.stances[id]!.option === stances[id]!.option) continue;
          switches += 1;
          expect(message).not.toBeNull();
          expect(reply.lines.some((l) => l.speaker === id && mockLines[id]!.switch.includes(l.text))).toBe(true);
        }
        stances = reply.stances;
      }
    }
    expect(switches).toBeGreaterThan(50);
  });

  it('lets the companion the player names answer first', async () => {
    const crew = ['professor', 'granny', 'muscle', 'lawyer'].map((id) => all.find((c) => c.id === id)!);
    const stances = Object.fromEntries(crew.map(({ id }) => [id, { option: 'A', conviction: 2 } as Stance]));
    for (let seed = 0; seed < 30; seed++) {
      const brain = new MockBrain(mockLines, balance, createRng(seed)('mock'));
      const reply = await brain.argue({ task: canteen, crew, stances, history: [], message: 'Tank, what do you say?' });
      expect(reply.lines[0]!.speaker).toBe('muscle');
    }
  });
});
