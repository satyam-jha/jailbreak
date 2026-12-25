import type { Stream } from '../../src/core/rng.ts';
import { streamFrom } from '../../src/core/rng.ts';
import type { Action, Run, RunState } from '../../src/core/run.ts';
import type { OptionId, Reply, Stance } from '../../src/core/types.ts';

/** A stream that returns these numbers in order, then fails if more are asked for. */
export function scripted(...numbers: number[]): Stream {
  return streamFrom(() => {
    const value = numbers.shift();
    if (value === undefined) throw new Error('The scripted stream ran out');
    return value;
  });
}

/** Makes a six-sided die land on these faces. */
export const dice = (...faces: number[]) => scripted(...faces.map((face) => (face - 0.5) / 6));

/** A reply that keeps every stance, apart from the ones given. */
export function reply(state: RunState, changes: Record<string, Stance> = {}): Reply {
  return { lines: [], stances: { ...state.stances, ...changes } };
}

export function startRun(run: Run, playerId = 'planner'): void {
  run.dispatch({ type: 'pickPlayer', id: playerId });
  while (run.getState().phase === 'draft') {
    run.dispatch({ type: 'recruit', id: run.getState().draftOffer[0]! });
  }
}

export function openHuddle(run: Run): void {
  run.dispatch({ type: 'openHuddle' });
  run.dispatch({ type: 'receiveReply', reply: reply(run.getState()) });
}

export function say(run: Run, text: string, changes?: Record<string, Stance>): void {
  run.dispatch({ type: 'sendMessage', text });
  run.dispatch({ type: 'receiveReply', reply: reply(run.getState(), changes) });
}

export function playTask(run: Run, option: OptionId = 'A'): void {
  openHuddle(run);
  run.dispatch({ type: 'callVote', option });
  run.dispatch({ type: 'rollDice' });
}

/** Plays one run on tests' own luck, choosing among legal actions with `choose`. */
export function playAnyRun(run: Run, choose: Stream): void {
  const options: OptionId[] = ['A', 'B', 'C'];
  for (let i = 0; run.getState().phase !== 'end'; i++) {
    if (i > 200) throw new Error('The run never ended');
    run.dispatch(anyAction(run.getState(), choose, options));
  }
}

function anyAction(state: RunState, choose: Stream, options: OptionId[]): Action {
  switch (state.phase) {
    case 'pickPlayer':
      return { type: 'pickPlayer', id: choose.pick(['planner', 'bruiser', 'talker']) };
    case 'draft':
      return { type: 'recruit', id: choose.pick(state.draftOffer) };
    case 'room':
      return { type: 'openHuddle' };
    case 'huddle': {
      if (state.awaitingReply) {
        const stances = Object.fromEntries(
          state.crew.map((id): [string, Stance] => [
            id,
            { option: choose.pick(options), conviction: choose.pick([1, 2, 3] as const) },
          ]),
        );
        return { type: 'receiveReply', reply: { lines: [], stances } };
      }
      if (state.messagesLeft > 0 && choose.chance(60)) return { type: 'sendMessage', text: 'Trust me.' };
      return { type: 'callVote', option: choose.pick(options) };
    }
    case 'vote':
      return { type: 'rollDice' };
    case 'powerup':
      return { type: 'pickPowerup', id: choose.pick(state.powerupOffer) };
    default:
      return { type: 'continue' };
  }
}
