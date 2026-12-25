import type { Bonuses } from './powerups.ts';
import { applyEffects, boostedStats, noNextTask, offerPowerups } from './powerups.ts';
import type { Outcome } from './resolver.ts';
import { resolvePlan } from './resolver.ts';
import type { RunRng } from './rng.ts';
import { createRng } from './rng.ts';
import { getOption, openingChoice } from './stances.ts';
import type { Balance, Companion, Content, Line, OptionId, Player, Powerup, Reply, Stance, Stats, Task } from './types.ts';
import { OPTION_IDS } from './types.ts';
import type { Ballot } from './vote.ts';
import { castVotes, flakeChance, PLAYER } from './vote.ts';

export type Phase =
  | 'pickPlayer'
  | 'draft'
  | 'room' //         walking around before the huddle
  | 'huddle' //       arguing
  | 'vote' //         votes are cast and being revealed
  | 'result' //       the dice have been rolled
  | 'powerup' //      choosing a card
  | 'powerupTaken' // the card, and any catch, is shown
  | 'end';

/** Everything the player can do, plus what the brain sends back. */
export type Action =
  | { type: 'pickPlayer'; id: string }
  | { type: 'recruit'; id: string }
  | { type: 'openHuddle' }
  | { type: 'sendMessage'; text: string }
  | { type: 'receiveReply'; reply: Reply }
  | { type: 'callVote'; option: OptionId }
  | { type: 'receiveExcuses'; excuses: Record<string, string> }
  | { type: 'rollDice' }
  | { type: 'pickPowerup'; id: string }
  | { type: 'continue' };

export interface Round {
  /** Null for the opening argument. */
  player: string | null;
  lines: Line[];
}

export interface BrokenPromise {
  companionId: string;
  taskId: string;
  promised: OptionId;
  voted: OptionId;
  excuse: string | null;
}

export interface RunState {
  seed: number;
  phase: Phase;
  playerId: string | null;
  crew: string[];
  draftOffer: string[];
  /** The drawn tasks, then the final escape. */
  taskIds: string[];
  taskIndex: number;
  bonuses: Bonuses;
  stances: Record<string, Stance>;
  rounds: Round[];
  /** True while a brain is writing the next round. */
  awaitingReply: boolean;
  messagesLeft: number;
  ballot: Ballot | null;
  outcome: Outcome | null;
  powerupOffer: string[];
  powerupsTaken: string[];
  brokenPromises: BrokenPromise[];
  ending: 'escaped' | 'caught' | null;
}

export interface Run {
  getState(): RunState;
  /** Applies one action, or throws and changes nothing if it isn't allowed. */
  dispatch(action: Action): RunState;
  subscribe(listener: () => void): () => void;
  /** Every action so far. With the seed, this replays the run exactly. */
  getLog(): readonly Action[];
}

export function createRun(seed: number, content: Content, balance: Balance): Run {
  const rng = createRng(seed);
  const listeners = new Set<() => void>();
  const log: Action[] = [];
  let state = initialState(seed, content, balance, rng);

  return {
    getState: () => state,
    getLog: () => log,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(action) {
      const next = structuredClone(state);
      step(next, action, content, balance, rng);
      state = next;
      log.push(structuredClone(action));
      for (const listener of listeners) listener();
      return state;
    },
  };
}

export function replayRun(seed: number, log: readonly Action[], content: Content, balance: Balance): Run {
  const run = createRun(seed, content, balance);
  for (const action of log) run.dispatch(action);
  return run;
}

// --- Reading a run -----------------------------------------------------------

export function getCompanion(content: Content, id: string): Companion {
  return find(content.companions, id, 'companion');
}

export function getPowerup(content: Content, id: string): Powerup {
  return find(content.powerups, id, 'power-up');
}

export function currentTask(state: RunState, content: Content): Task {
  return find([...content.tasks, content.finalTask], state.taskIds[state.taskIndex] ?? '', 'task');
}

export const isFinalTask = (state: RunState) => state.taskIndex === state.taskIds.length - 1;

/** Stats with power-ups and the cap applied. Takes a companion id or "player". */
export function currentStats(state: RunState, id: string, content: Content, balance: Balance): Stats {
  const person: Player =
    id === PLAYER ? find(content.players, state.playerId ?? '', 'player') : getCompanion(content, id);
  return boostedStats(person.stats, state.bonuses.stats, balance);
}

const playerSpoke = (state: RunState) => state.rounds.some((round) => round.player !== null);

/** Only show these to the player when `bonuses.next.showFlakeChances` is true. */
export function flakeChances(state: RunState, content: Content, balance: Balance): Record<string, number> {
  return Object.fromEntries(
    Object.entries(state.stances).map(([id, stance]) => [
      id,
      flakeChance(
        getCompanion(content, id).reliability,
        stance.conviction,
        playerSpoke(state),
        state.bonuses.next.flakePoints,
        balance,
      ),
    ]),
  );
}

// --- Changing a run ----------------------------------------------------------

function initialState(seed: number, content: Content, balance: Balance, rng: RunRng): RunState {
  const drawn = rng('tasks').shuffle(content.tasks).slice(0, balance.tasksPerRun);
  if (drawn.length < balance.tasksPerRun) throw new Error('Not enough tasks for a run');
  return {
    seed,
    phase: 'pickPlayer',
    playerId: null,
    crew: [],
    draftOffer: [],
    taskIds: [...drawn, content.finalTask].map((task) => task.id),
    taskIndex: 0,
    bonuses: {
      heat: balance.heat.start,
      stats: { brawn: 0, brains: 0, sneak: 0, charm: 0 },
      rerolls: 0,
      next: noNextTask(balance),
    },
    stances: {},
    rounds: [],
    awaitingReply: false,
    messagesLeft: 0,
    ballot: null,
    outcome: null,
    powerupOffer: [],
    powerupsTaken: [],
    brokenPromises: [],
    ending: null,
  };
}

/** Changes `state` in place. Each case checks the action before using any randomness. */
function step(state: RunState, action: Action, content: Content, balance: Balance, rng: RunRng): void {
  switch (action.type) {
    case 'pickPlayer':
      expectPhase(state, action, 'pickPlayer');
      find(content.players, action.id, 'player');
      state.playerId = action.id;
      state.phase = 'draft';
      offerRecruits(state, content, balance, rng);
      return;

    case 'recruit':
      expectPhase(state, action, 'draft');
      expectOffered(state.draftOffer, action.id);
      state.crew.push(action.id);
      if (state.crew.length < balance.crewSize) {
        offerRecruits(state, content, balance, rng);
      } else {
        state.draftOffer = [];
        enterRoom(state, content, balance, rng);
      }
      return;

    case 'openHuddle':
      expectPhase(state, action, 'room');
      state.phase = 'huddle';
      state.awaitingReply = true;
      return;

    case 'sendMessage': {
      expectPhase(state, action, 'huddle');
      expectNotWaiting(state);
      if (state.messagesLeft <= 0) throw new Error('No messages left in this huddle');
      const text = action.text.trim();
      // Counts characters the way the server does, so an emoji is one, not two.
      const length = [...text].length;
      if (length < 1 || length > balance.messages.maxLength) {
        throw new Error(`Messages must be 1 to ${balance.messages.maxLength} characters`);
      }
      state.rounds.push({ player: text, lines: [] });
      state.messagesLeft -= 1;
      state.awaitingReply = true;
      return;
    }

    case 'receiveReply':
      expectPhase(state, action, 'huddle');
      if (!state.awaitingReply) throw new Error('No reply was expected');
      receiveReply(state, action.reply);
      return;

    case 'callVote':
      expectPhase(state, action, 'huddle');
      expectNotWaiting(state);
      if (!OPTION_IDS.includes(action.option)) throw new Error(`Unknown option ${action.option}`);
      callVote(state, action.option, content, balance, rng);
      return;

    case 'receiveExcuses':
      expectPhase(state, action, 'vote');
      for (const promise of state.brokenPromises) {
        if (promise.taskId === state.taskIds[state.taskIndex]) {
          promise.excuse = action.excuses[promise.companionId] ?? promise.excuse;
        }
      }
      return;

    case 'rollDice':
      expectPhase(state, action, 'vote');
      rollDice(state, content, balance, rng);
      return;

    case 'pickPowerup': {
      expectPhase(state, action, 'powerup');
      expectOffered(state.powerupOffer, action.id);
      const powerup = getPowerup(content, action.id);
      state.bonuses = applyEffects(state.bonuses, powerup.effects, balance);
      if (powerup.catch) state.bonuses = applyEffects(state.bonuses, powerup.catch.effects, balance);
      state.powerupsTaken.push(powerup.id);
      state.powerupOffer = [];
      state.phase = 'powerupTaken';
      return;
    }

    case 'continue':
      if (state.phase === 'result') {
        afterResult(state, content, balance, rng);
      } else {
        expectPhase(state, action, 'powerupTaken');
        // Golden Shoes can add the last point of heat.
        if (state.bonuses.heat >= balance.heat.max) return end(state, 'caught');
        state.taskIndex += 1;
        enterRoom(state, content, balance, rng);
      }
      return;
  }
}

function offerRecruits(state: RunState, content: Content, balance: Balance, rng: RunRng): void {
  const free = content.companions.map((companion) => companion.id).filter((id) => !state.crew.includes(id));
  state.draftOffer = rng('draft').shuffle(free).slice(0, balance.draftOffer);
}

/** Opening choices are made on entry, so the first argument can be written while the player walks. */
function enterRoom(state: RunState, content: Content, balance: Balance, rng: RunRng): void {
  state.phase = 'room';
  const task = currentTask(state, content);
  state.stances = Object.fromEntries(
    state.crew.map((id): [string, Stance] => [
      id,
      { option: openingChoice(getCompanion(content, id), task, balance, rng('stances')), conviction: 2 },
    ]),
  );
  state.rounds = [];
  state.awaitingReply = false;
  state.messagesLeft = state.bonuses.next.messageLimit;
  state.ballot = null;
  state.outcome = null;
}

function receiveReply(state: RunState, reply: Reply): void {
  for (const id of state.crew) {
    const stance = reply.stances[id];
    if (!stance || !OPTION_IDS.includes(stance.option) || ![1, 2, 3].includes(stance.conviction)) {
      throw new Error(`The reply has no valid stance for ${id}`);
    }
  }
  if (reply.lines.some((line) => !state.crew.includes(line.speaker))) {
    throw new Error('The reply has a line from someone outside the crew');
  }

  const round = state.rounds.at(-1);
  if (round) {
    round.lines = reply.lines;
    for (const id of state.crew) state.stances[id] = reply.stances[id] as Stance;
  } else {
    // The opening argument can't change the choices the game made.
    state.rounds.push({ player: null, lines: reply.lines });
  }
  state.awaitingReply = false;
}

function callVote(state: RunState, option: OptionId, content: Content, balance: Balance, rng: RunRng): void {
  const { next } = state.bonuses;
  const ballot = castVotes(
    {
      voters: state.crew.map((id) => ({
        id,
        reliability: getCompanion(content, id).reliability,
        stance: state.stances[id] as Stance,
      })),
      playerOption: option,
      playerVoteCounts: next.playerVoteCounts,
      playerSpoke: playerSpoke(state),
      flakePoints: next.flakePoints,
    },
    balance,
    rng('votes'),
  );
  state.ballot = ballot;
  for (const vote of ballot.votes) {
    if (!vote.flaked) continue;
    state.brokenPromises.push({
      companionId: vote.voter,
      taskId: currentTask(state, content).id,
      promised: vote.promised,
      voted: vote.option,
      excuse: null,
    });
  }
  state.phase = 'vote';
}

function rollDice(state: RunState, content: Content, balance: Balance, rng: RunRng): void {
  const { votes, winner } = state.ballot as Ballot;
  const outcome = resolvePlan(
    {
      option: getOption(currentTask(state, content), winner),
      backers: votes
        .filter((vote) => vote.counts && vote.option === winner)
        .map(({ voter }) => ({ id: voter, stats: currentStats(state, voter, content, balance) })),
      rollBonus: state.bonuses.next.rollBonus,
      hasReroll: state.bonuses.rerolls > 0,
      heat: state.bonuses.heat,
    },
    balance,
    rng('dice'),
  );
  state.outcome = outcome;
  state.bonuses.heat = outcome.heatAfter;
  if (outcome.dice.length > 1) state.bonuses.rerolls -= 1;
  state.bonuses.next = noNextTask(balance);
  state.phase = 'result';
}

function afterResult(state: RunState, content: Content, balance: Balance, rng: RunRng): void {
  if (state.bonuses.heat >= balance.heat.max) return end(state, 'caught');
  if (isFinalTask(state)) return end(state, state.outcome?.result === 'fail' ? 'caught' : 'escaped');
  state.powerupOffer = offerPowerups(content.powerups, state.powerupsTaken, balance, rng('powerups'));
  state.phase = 'powerup';
}

function end(state: RunState, ending: 'escaped' | 'caught'): void {
  state.ending = ending;
  state.phase = 'end';
}

function find<T extends { id: string }>(items: T[], id: string, kind: string): T {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Unknown ${kind} "${id}"`);
  return item;
}

function expectPhase(state: RunState, action: Action, phase: Phase): void {
  if (state.phase !== phase) throw new Error(`Can't ${action.type} during ${state.phase}`);
}

function expectOffered(offer: string[], id: string): void {
  if (!offer.includes(id)) throw new Error(`"${id}" isn't on offer`);
}

function expectNotWaiting(state: RunState): void {
  if (state.awaitingReply) throw new Error('The crew is still talking');
}
