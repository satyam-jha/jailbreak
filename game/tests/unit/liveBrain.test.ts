import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArgueRequest, Brain } from '../../src/ai/brain.ts';
import { LiveBrain } from '../../src/ai/liveBrain.ts';
import type { Reply, Stance } from '../../src/core/types.ts';
import { content } from '../../src/data.ts';

const crew = ['professor', 'chef', 'granny', 'conspiracy'].map((id) => content.companions.find((c) => c.id === id)!);
const task = content.tasks.find(({ id }) => id === 'canteen')!;
const stances: Record<string, Stance> = {
  professor: { option: 'A', conviction: 3 },
  chef: { option: 'C', conviction: 2 },
  granny: { option: 'B', conviction: 1 },
  conspiracy: { option: 'C', conviction: 2 },
};
const request: ArgueRequest = {
  task,
  crew,
  stances,
  history: [{ player: null, lines: [{ speaker: 'granny', to: 'all', text: 'Food fight, dears.', mood: 'happy' }] }],
  message: 'Blend in.',
};
const flakes = [{ companion: crew[2]!, promised: 'A' as const, voted: 'B' as const }];

const goodReply = () => ({
  lines: [{ speaker: 'granny', to: 'chef', text: 'Fine, the queue.', mood: 'happy' }],
  stances: {
    professor: { says_option: 'A', conviction: 3 },
    chef: { says_option: 'C', conviction: 2 },
    granny: { says_option: 'A', conviction: 1 },
    conspiracy: { says_option: 'C', conviction: 3 },
  },
});

const canned: Reply = { lines: [{ speaker: 'chef', to: 'all', text: 'Canned.', mood: 'angry' }], stances };
const fallback: Brain = { argue: async () => canned, excuses: async () => ({ granny: 'Canned excuse.' }) };

function brainWith(answer: (url: string, init: RequestInit) => Promise<Response>, timeoutMs = 1000) {
  const fetch = vi.fn(answer);
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  return { fetch, brain: new LiveBrain({ serverUrl: 'http://server', timeoutMs, sessionId: 'run-1', fallback }) };
}
const json = (data: unknown, status = 200) => async () => Response.json(data, { status });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('LiveBrain', () => {
  it('sends the huddle in the shape of the spec, and nothing about odds', async () => {
    const { brain, fetch } = brainWith(json(goodReply()));
    await brain.argue(request);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://server/v1/huddle');
    expect(JSON.parse(init.body as string)).toEqual({
      session_id: 'run-1',
      task_id: 'canteen',
      round: 1,
      stances: { professor: 'A', chef: 'C', granny: 'B', conspiracy: 'C' },
      history: [{ round: 0, player: null, lines: [{ speaker: 'granny', text: 'Food fight, dears.' }] }],
      message: 'Blend in.',
    });
  });

  it('returns what Claude wrote', async () => {
    const { brain } = brainWith(json(goodReply()));
    const reply = await brain.argue(request);
    expect(reply.lines).toEqual(goodReply().lines);
    expect(reply.stances.granny).toEqual({ option: 'A', conviction: 1 });
  });

  it('returns live excuses', async () => {
    const { brain, fetch } = brainWith(json({ excuses: { granny: 'My hand slipped, dear.' } }));
    expect(await brain.excuses(task, flakes)).toEqual({ granny: 'My hand slipped, dear.' });
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      session_id: 'run-1',
      task_id: 'canteen',
      flakes: [{ companion: 'granny', promised: 'A', voted: 'B' }],
    });
  });

  const never = (_: string, { signal }: RequestInit) =>
    new Promise<Response>((_resolve, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)));
  const changed = (change: (reply: ReturnType<typeof goodReply>) => void) => {
    const reply = goodReply();
    change(reply);
    return json(reply);
  };

  it.each<[string, (url: string, init: RequestInit) => Promise<Response>]>([
    ['the server is off', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server never answers', never],
    ['Claude gave nothing usable', json({ detail: 'No usable reply' }, 502)],
    ['the reply is not JSON', async () => new Response('<html>')],
    ['the reply is null', json(null)],
    ['the reply is empty', json({})],
    ['there are no lines', changed((reply) => reply.lines.pop())],
    ['a stranger speaks', changed((reply) => (reply.lines[0]!.speaker = 'muscle'))],
    ['the mood is unknown', changed((reply) => (reply.lines[0]!.mood = 'peckish'))],
    ['a stance is missing', changed((reply) => delete (reply.stances as Partial<typeof reply.stances>).chef)],
    ['a stance is impossible', changed((reply) => (reply.stances.chef.says_option = 'D'))],
  ])('uses canned lines when %s', async (_name, answer) => {
    const { brain } = brainWith(answer, 50);
    expect(await brain.argue(request)).toBe(canned);
    expect(await brain.excuses(task, flakes)).toEqual({ granny: 'Canned excuse.' });
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});
