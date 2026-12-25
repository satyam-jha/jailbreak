/**
 * Plays thousands of offline runs to show how hard the game is.
 *
 *   npm run simulate              the shipped difficulty
 *   npm run simulate -- 7 8 9     try other safe / risky / absurd difficulties
 *
 * The crew reacts with the offline rules in src/ai/sway.ts, so live AI will differ.
 */
import { sway } from '../src/ai/sway.ts';
import { judge } from '../src/core/resolver.ts';
import type { Stream } from '../src/core/rng.ts';
import { createRng } from '../src/core/rng.ts';
import type { Run, RunState } from '../src/core/run.ts';
import { createRun, currentStats, currentTask, getCompanion, isFinalTask } from '../src/core/run.ts';
import type { Balance, OptionId, TaskOption } from '../src/core/types.ts';
import { balance as shipped, content } from '../src/data.ts';

const RUNS = 5000;

interface Strategy {
  name: string;
  choosesWell: boolean;
  talks: boolean;
}
const strategies: Strategy[] = [
  { name: 'Random choices, silent', choosesWell: false, talks: false },
  { name: 'Random choices, talks', choosesWell: false, talks: true },
  { name: 'Good choices, silent', choosesWell: true, talks: false },
  { name: 'Good choices, talks', choosesWell: true, talks: true },
];

function rulesFromArguments(): Balance {
  const values = process.argv.slice(2).map(Number);
  if (values.length === 0) return shipped;
  const [safe, risky, absurd] = values;
  if (values.length !== 3 || !safe || !risky || !absurd) throw new Error('Give three numbers: safe risky absurd');
  const { options } = shipped;
  return {
    ...shipped,
    options: {
      safe: { ...options.safe, difficulty: safe },
      risky: { ...options.risky, difficulty: risky },
      absurd: { ...options.absurd, difficulty: absurd },
    },
  };
}

/** Average heat gained if this option wins with its best person behind it. */
function expectedHeat(state: RunState, option: TaskOption, balance: Balance): number {
  const people = ['player', ...state.crew];
  const best = Math.max(...people.map((id) => currentStats(state, id, content, balance)[option.stat]));
  const { difficulty, heatOnSuccess } = balance.options[option.type];
  const { heat, next } = state.bonuses;
  // A fail at the gate loses the run, so treat it as the most heat possible.
  const failHeat = isFinalTask(state) ? balance.heat.max : balance.results.heatOnFail;
  let sum = 0;
  for (let die = 1; die <= balance.dieSides; die++) {
    const result = judge(die + best + next.rollBonus, difficulty, balance);
    if (result === 'success') sum += Math.max(-heat, heatOnSuccess);
    else sum += result === 'messy' ? balance.results.heatOnMessy : failHeat;
  }
  return sum / balance.dieSides;
}

function bestOption(state: RunState, balance: Balance): OptionId {
  const ranked = currentTask(state, content)
    .options.map((option) => ({ id: option.id, heat: expectedHeat(state, option, balance) }))
    .sort((a, b) => a.heat - b.heat);
  return ranked[0]!.id;
}

function playHuddle(run: Run, strategy: Strategy, balance: Balance, player: Stream, crewLuck: Stream): void {
  run.dispatch({ type: 'openHuddle' });
  run.dispatch({ type: 'receiveReply', reply: { lines: [], stances: run.getState().stances } });
  const option = strategy.choosesWell ? bestOption(run.getState(), balance) : player.pick(['A', 'B', 'C'] as const);
  while (strategy.talks && run.getState().messagesLeft > 0) {
    run.dispatch({ type: 'sendMessage', text: `Option ${option}!` });
    const state = run.getState();
    const crew = state.crew.map((id) => getCompanion(content, id));
    const stances = sway(crew, state.stances, currentTask(state, content), option, balance, crewLuck);
    run.dispatch({ type: 'receiveReply', reply: { lines: [], stances } });
  }
  run.dispatch({ type: 'callVote', option });
  run.dispatch({ type: 'rollDice' });
}

function simulate(strategy: Strategy, balance: Balance) {
  const total = { wins: 0, huddles: 0, ownPlan: 0, flakes: 0, success: 0, messy: 0, fail: 0 };
  for (let seed = 0; seed < RUNS; seed++) {
    const run = createRun(seed, content, balance);
    const player = createRng(seed + 0.5)('draft');
    const crewLuck = createRng(seed)('mock');
    run.dispatch({ type: 'pickPlayer', id: player.pick(content.players).id });
    while (run.getState().phase === 'draft') {
      run.dispatch({ type: 'recruit', id: player.pick(run.getState().draftOffer) });
    }
    while (run.getState().phase !== 'end') {
      playHuddle(run, strategy, balance, player, crewLuck);
      const { ballot, outcome } = run.getState();
      total.huddles += 1;
      total.ownPlan += ballot!.winner === ballot!.votes[0]!.option ? 1 : 0;
      total.flakes += ballot!.votes.filter((vote) => vote.flaked).length;
      total[outcome!.result] += 1;
      run.dispatch({ type: 'continue' });
      if (run.getState().phase === 'powerup') {
        run.dispatch({ type: 'pickPowerup', id: player.pick(run.getState().powerupOffer) });
        run.dispatch({ type: 'continue' });
      }
    }
    if (run.getState().ending === 'escaped') total.wins += 1;
  }
  const share = (count: number, of: number) => `${Math.round((count / of) * 100)}%`;
  return {
    Wins: share(total.wins, RUNS),
    'Own plan wins vote': share(total.ownPlan, total.huddles),
    'Flakes per vote': (total.flakes / total.huddles).toFixed(2),
    Success: share(total.success, total.huddles),
    Messy: share(total.messy, total.huddles),
    Fail: share(total.fail, total.huddles),
  };
}

const rules = rulesFromArguments();
const { safe, risky, absurd } = rules.options;
console.log(`Difficulty ${safe.difficulty} / ${risky.difficulty} / ${absurd.difficulty}, ${RUNS} runs each`);
console.table(Object.fromEntries(strategies.map((strategy) => [strategy.name, simulate(strategy, rules)])));
