import type { components } from '../api/types.ts';
import type { Companion, Reply, Task } from '../core/types.ts';
import { OPTION_IDS } from '../core/types.ts';
import type { ArgueRequest, Brain, Flake } from './brain.ts';

type Schemas = components['schemas'];
type CompanionId = Schemas['Line']['speaker'];

export interface LiveOptions {
  serverUrl: string;
  timeoutMs: number;
  /** One id per run, so the server's logs can add up what a run costs. */
  sessionId: string;
  /** Takes over for any round the server can't answer. */
  fallback: Brain;
}

const MOODS: readonly string[] = ['happy', 'angry', 'suspicious', 'scared', 'smug', 'sleepy'];

/** Asks the server, where Claude writes the crew's words. Any problem means canned lines instead. */
export class LiveBrain implements Brain {
  readonly #options: LiveOptions;

  constructor(options: LiveOptions) {
    this.#options = options;
  }

  async argue(request: ArgueRequest): Promise<Reply> {
    const { task, crew, stances, history, message } = request;
    const body: Schemas['HuddleRequest'] = {
      session_id: this.#options.sessionId,
      task_id: task.id,
      round: history.length,
      stances: Object.fromEntries(crew.map(({ id }) => [id, stances[id]!.option])),
      history: history.map(({ player, lines }, round) => ({
        round,
        player,
        lines: lines.map(({ speaker, text }) => ({ speaker: speaker as CompanionId, text })),
      })),
      message,
    };
    try {
      return toReply(await this.#post('/v1/huddle', body), crew);
    } catch (error) {
      warn(error);
      return this.#options.fallback.argue(request);
    }
  }

  async excuses(task: Task, flakes: Flake[]): Promise<Record<string, string>> {
    const body: Schemas['ExcusesRequest'] = {
      session_id: this.#options.sessionId,
      task_id: task.id,
      flakes: flakes.map(({ companion, promised, voted }) => ({
        companion: companion.id as CompanionId,
        promised,
        voted,
      })),
    };
    try {
      return toExcuses(await this.#post('/v1/excuses', body), flakes);
    } catch (error) {
      warn(error);
      return this.#options.fallback.excuses(task, flakes);
    }
  }

  async #post(path: string, body: unknown): Promise<unknown> {
    const { serverUrl, timeoutMs } = this.#options;
    const response = await fetch(serverUrl + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
}

/** Checks everything the rules and screens rely on, in case the server and game don't match. */
function toReply(data: unknown, crew: Companion[]): Reply {
  const { lines, stances } = data as Schemas['HuddleReply'];
  const inCrew = (id: string) => crew.some((companion) => companion.id === id);
  if (!Array.isArray(lines) || lines.length === 0) throw new Error('The reply has no lines');
  for (const line of lines) {
    const target = inCrew(line.to) || line.to === 'player' || line.to === 'all';
    const text = typeof line.text === 'string' && line.text !== '';
    if (!inCrew(line.speaker) || !target || !text || !MOODS.includes(line.mood)) {
      throw new Error('The reply has a bad line');
    }
  }
  return {
    lines: lines.map(({ speaker, to, text, mood }) => ({ speaker, to, text, mood })),
    stances: Object.fromEntries(
      crew.map(({ id }) => {
        const stance = stances[id];
        if (!stance || !OPTION_IDS.includes(stance.says_option) || ![1, 2, 3].includes(stance.conviction)) {
          throw new Error(`The reply has no valid stance for ${id}`);
        }
        return [id, { option: stance.says_option, conviction: stance.conviction }];
      }),
    ),
  };
}

function toExcuses(data: unknown, flakes: Flake[]): Record<string, string> {
  const { excuses } = data as Schemas['ExcusesReply'];
  return Object.fromEntries(
    flakes.map(({ companion: { id } }) => {
      const excuse = excuses[id];
      if (typeof excuse !== 'string' || excuse === '') throw new Error(`No excuse for ${id}`);
      return [id, excuse];
    }),
  );
}

function warn(error: unknown): void {
  console.warn('No live reply, so this round uses canned lines:', String(error));
}
