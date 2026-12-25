import type { Round } from '../core/run.ts';
import type { Companion, OptionId, Reply, Stance, Task } from '../core/types.ts';

export interface ArgueRequest {
  task: Task;
  crew: Companion[];
  /** What everyone backs before this round. */
  stances: Record<string, Stance>;
  /** Earlier rounds of this huddle. */
  history: Round[];
  /** Null for the opening argument. */
  message: string | null;
}

export interface Flake {
  companion: Companion;
  promised: OptionId;
  voted: OptionId;
}

/** Whoever writes the crew's words. The rest of the game can't tell which one is in use. */
export interface Brain {
  argue(request: ArgueRequest): Promise<Reply>;
  /** One excuse per flake, by companion id. */
  excuses(task: Task, flakes: Flake[]): Promise<Record<string, string>>;
}
