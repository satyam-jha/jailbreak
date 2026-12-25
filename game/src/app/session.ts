import type { ArgueRequest, Brain } from '../ai/brain.ts';
import type { Action, Run, RunState } from '../core/run.ts';
import { createRun, currentTask, getCompanion, getPowerup, isFinalTask } from '../core/run.ts';
import type { Balance, Content, Line, OptionId, Reply } from '../core/types.ts';

export const MARKER = 'marker';

/** Everything on screen. `run` is the truth; the rest is how far its telling has got. */
export interface View {
  /** Null on the title screen. */
  run: RunState | null;
  /** The line in a speech bubble right now, during a huddle. */
  speaking: Line | null;
  /** How many lines of the newest round have been said. */
  shownLines: number;
  /** The crew is working out what to say. */
  thinking: boolean;
  /** The options shown above heads. These change as people speak, not before. */
  badges: Record<string, OptionId>;
  /** A one-liner outside the huddle. */
  chatter: { id: string; text: string } | null;
  /** What E would act on: a companion id, the marker, or nothing. */
  nearby: string | null;
  /** The option the player will vote for. */
  choice: OptionId | null;
  shownVotes: number;
}

export interface Feel {
  thinkMs: number;
  gatherMs: number;
  line: { baseMs: number; perCharacterMs: number };
  chatterMs: number;
  vote: { playerMs: number; keptMs: number; beforeFlakeMs: number; afterFlakeMs: number };
}

export interface SessionOptions {
  content: Content;
  balance: Balance;
  feel: Feel;
  makeBrain: (seed: number) => Brain;
  idleLine: (companionId: string) => string;
  playSound: (id: string) => void;
  /** Null stops the music. */
  playMusic: (id: string | null) => void;
  /** Called after every action, so the run can be saved for bug reports. */
  onAction?: (run: Run) => void;
}

const title: View = {
  run: null,
  speaking: null,
  shownLines: 0,
  thinking: false,
  badges: {},
  chatter: null,
  nearby: null,
  choice: null,
  shownVotes: 0,
};

/**
 * Drives one player's game: passes choices to the rules, asks the brain for words,
 * and paces lines and votes. Screens and the room only read `view` and call methods.
 */
export class Session {
  view: View = title;

  readonly #options: SessionOptions;
  readonly #listeners = new Set<() => void>();
  #run: Run | null = null;
  #brain: Brain | null = null;
  #opening: Promise<Reply> | null = null;
  #excusesReady = false;
  #flakeWaiting = false;
  /** Goes up with each new run, so late replies for an old run are dropped. */
  #runNumber = 0;
  #pace: ReturnType<typeof setTimeout> | undefined;
  #chatterEnd: ReturnType<typeof setTimeout> | undefined;

  constructor(options: SessionOptions) {
    this.#options = options;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  getView = (): View => this.view;

  // --- Choices ---------------------------------------------------------------

  start(seed: number): void {
    this.#stopTimers();
    this.#runNumber += 1;
    this.#run = createRun(seed, this.#options.content, this.#options.balance);
    this.#brain = this.#options.makeBrain(seed);
    this.#options.playSound('sfx_click');
    this.#options.playMusic('music_sneak_loop');
    this.#show({ ...title, run: this.#run.getState() });
  }

  toTitle(): void {
    this.#stopTimers();
    this.#runNumber += 1;
    this.#run = null;
    this.#options.playMusic(null);
    this.#show(title);
  }

  pickPlayer(id: string): void {
    this.#options.playSound('sfx_pick');
    this.#act({ type: 'pickPlayer', id });
  }

  recruit(id: string): void {
    this.#options.playSound('sfx_pick');
    this.#act({ type: 'recruit', id });
  }

  setNearby(nearby: string | null): void {
    if (nearby !== this.view.nearby) this.#show({ nearby });
  }

  /** The E key: talk to whoever is closest, or start the huddle at the marker. */
  interact(): void {
    const { run, nearby } = this.view;
    if (run?.phase !== 'room' || !nearby) return;
    if (nearby === MARKER) {
      void this.#openHuddle();
      return;
    }
    clearTimeout(this.#chatterEnd);
    this.#show({ chatter: { id: nearby, text: this.#options.idleLine(nearby) } });
    this.#chatterEnd = setTimeout(() => this.#show({ chatter: null }), this.#options.feel.chatterMs);
  }

  /** True while the crew has the floor, so the player can't send or vote. */
  get busy(): boolean {
    return this.view.thinking || this.view.speaking !== null;
  }

  async sendMessage(text: string): Promise<void> {
    if (this.busy || this.view.run?.phase !== 'huddle') return;
    const request = this.#request(text.trim());
    this.#act({ type: 'sendMessage', text });
    await this.#hearReply(this.#brain!.argue(request), this.#options.feel.thinkMs);
  }

  choose(choice: OptionId): void {
    if (this.view.run?.phase !== 'huddle') return;
    this.#options.playSound('sfx_click');
    this.#show({ choice });
  }

  callVote(): void {
    const { choice, run } = this.view;
    if (this.busy || !choice || run?.phase !== 'huddle') return;
    this.#options.playSound('sfx_click');
    this.#excusesReady = false;
    this.#flakeWaiting = false;
    this.#show({ shownVotes: 0 });
    const state = this.#act({ type: 'callVote', option: choice });
    void this.#fetchExcuses(state);
    this.#showNextVote();
  }

  rollDice(): void {
    const { run } = this.view;
    if (run?.phase !== 'vote' || !this.allVotesShown) return;
    const { outcome } = this.#act({ type: 'rollDice' });
    this.#options.playSound(outcome!.result === 'success' ? 'sfx_success' : 'sfx_fail');
    if (outcome!.heatAfter > outcome!.heatBefore) this.#options.playSound('sfx_alarm');
  }

  pickPowerup(id: string): void {
    this.#act({ type: 'pickPowerup', id });
    this.#options.playSound(getPowerup(this.#options.content, id).catch ? 'sfx_catch' : 'sfx_powerup');
  }

  /** Leaves the result or the power-up reveal. */
  next(): void {
    const phase = this.view.run?.phase;
    if (phase !== 'result' && phase !== 'powerupTaken') return;
    this.#options.playSound('sfx_click');
    this.#act({ type: 'continue' });
  }

  get allVotesShown(): boolean {
    const votes = this.view.run?.ballot?.votes.length ?? 0;
    return votes > 0 && this.view.shownVotes >= votes && !this.#flakeWaiting;
  }

  /** Any key or click: skip to the next line or vote. */
  skip(): void {
    if (this.view.speaking) this.#sayNextLine();
    else if (this.view.run?.phase === 'vote' && !this.allVotesShown && !this.#flakeWaiting) this.#showNextVote();
  }

  // --- The huddle ------------------------------------------------------------

  #request(message: string | null): ArgueRequest {
    const { content } = this.#options;
    const state = this.#run!.getState();
    return {
      task: currentTask(state, content),
      crew: state.crew.map((id) => getCompanion(content, id)),
      stances: state.stances,
      history: state.rounds,
      message,
    };
  }

  async #openHuddle(): Promise<void> {
    clearTimeout(this.#chatterEnd);
    const { stances } = this.#act({ type: 'openHuddle' });
    this.#show({
      chatter: null,
      nearby: null,
      choice: null,
      badges: Object.fromEntries(Object.entries(stances).map(([id, { option }]) => [id, option])),
    });
    await this.#hearReply(this.#opening!, this.#options.feel.gatherMs);
  }

  /** Waits for a reply, for at least `minimumMs` so it feels like people thinking. */
  async #hearReply(reply: Promise<Reply>, minimumMs: number): Promise<void> {
    const runNumber = this.#runNumber;
    this.#show({ thinking: true, speaking: null, shownLines: 0 });
    const [result] = await Promise.all([reply, new Promise((resolve) => setTimeout(resolve, minimumMs))]);
    if (runNumber !== this.#runNumber) return;
    this.#show({ thinking: false });
    this.#act({ type: 'receiveReply', reply: result });
    this.#sayNextLine();
  }

  #sayNextLine(): void {
    clearTimeout(this.#pace);
    const { rounds, stances } = this.view.run!;
    const line = rounds.at(-1)?.lines[this.view.shownLines];
    if (!line) {
      const badges = Object.fromEntries(Object.entries(stances).map(([id, { option }]) => [id, option]));
      this.#show({ speaking: null, badges });
      return;
    }
    const spoken = stances[line.speaker]?.option;
    this.#show({
      speaking: line,
      shownLines: this.view.shownLines + 1,
      badges: spoken ? { ...this.view.badges, [line.speaker]: spoken } : this.view.badges,
    });
    const { baseMs, perCharacterMs } = this.#options.feel.line;
    this.#pace = setTimeout(() => this.#sayNextLine(), baseMs + perCharacterMs * line.text.length);
  }

  // --- The vote --------------------------------------------------------------

  async #fetchExcuses(state: RunState): Promise<void> {
    const runNumber = this.#runNumber;
    const { content } = this.#options;
    const flakes = state.ballot!.votes
      .filter((vote) => vote.flaked)
      .map((vote) => ({ companion: getCompanion(content, vote.voter), promised: vote.promised, voted: vote.option }));
    if (flakes.length > 0) {
      const excuses = await this.#brain!.excuses(currentTask(state, content), flakes);
      if (runNumber !== this.#runNumber) return;
      this.#act({ type: 'receiveExcuses', excuses });
    }
    this.#excusesReady = true;
    if (this.#flakeWaiting) {
      this.#flakeWaiting = false;
      this.#showNextVote();
    }
  }

  /** One vote at a time, with a longer wait before each broken promise. */
  #showNextVote(): void {
    clearTimeout(this.#pace);
    const { votes } = this.view.run!.ballot!;
    const vote = votes[this.view.shownVotes];
    if (!vote) return;
    if (vote.flaked && !this.#excusesReady) {
      this.#flakeWaiting = true;
      return;
    }
    this.#options.playSound(vote.flaked ? 'sfx_catch' : 'sfx_click');
    this.#show({ shownVotes: this.view.shownVotes + 1 });

    const next = votes[this.view.shownVotes];
    if (!next) return;
    const { playerMs, keptMs, beforeFlakeMs, afterFlakeMs } = this.#options.feel.vote;
    let wait = vote.voter === 'player' ? playerMs : vote.flaked ? afterFlakeMs : keptMs;
    if (next.flaked) wait = Math.max(wait, beforeFlakeMs);
    this.#pace = setTimeout(() => this.#showNextVote(), wait);
  }

  // --- Plumbing --------------------------------------------------------------

  #act(action: Action): RunState {
    const before = this.#run!.getState().phase;
    const run = this.#run!.dispatch(action);
    this.#options.onAction?.(this.#run!);
    if (run.phase === 'room' && before !== 'room') this.#enterRoom(run);
    else this.#show({ run });
    return run;
  }

  #enterRoom(run: RunState): void {
    this.#options.playSound('sfx_cell_door');
    if (isFinalTask(run)) this.#options.playMusic('music_chase_loop');
    // Ask for the opening argument now, so it's ready by the time the player reaches the marker.
    this.#opening = this.#brain!.argue(this.#request(null));
    this.#show({ ...title, run });
  }

  #stopTimers(): void {
    clearTimeout(this.#pace);
    clearTimeout(this.#chatterEnd);
  }

  #show(changes: Partial<View>): void {
    this.view = { ...this.view, ...changes };
    for (const listener of this.#listeners) listener();
  }
}
