import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng.ts';
import type { Run, RunState } from '../../src/core/run.ts';
import { createRun, currentStats, flakeChances, isFinalTask, replayRun } from '../../src/core/run.ts';
import type { Balance, Content, Effects } from '../../src/core/types.ts';
import { balance, content } from '../../src/data.ts';
import { openHuddle, playAnyRun, playTask, reply, say, startRun } from './helpers.ts';

const newRun = (seed = 1, rules: Balance = balance, stuff: Content = content) => createRun(seed, stuff, rules);

/** Rules where every plan always succeeds, or always fails outright. */
const withDifficulty = (difficulty: number): Balance => ({
  ...balance,
  options: {
    safe: { difficulty, heatOnSuccess: 0 },
    risky: { difficulty, heatOnSuccess: 0 },
    absurd: { difficulty, heatOnSuccess: 0 },
  },
});
const alwaysWin = withDifficulty(1);
const alwaysFail = withDifficulty(99);

/** Every card in the run does this. */
const everyCard = (effects: Effects, hidden?: Effects): Content => ({
  ...content,
  powerups: content.powerups.map((p) => ({
    ...p,
    effects,
    ...(p.kind === 'catch' || !hidden ? {} : { catch: { text: '', effects: hidden } }),
  })),
});

function takeCard(run: Run): void {
  run.dispatch({ type: 'continue' });
  run.dispatch({ type: 'pickPowerup', id: run.getState().powerupOffer[0]! });
}

describe('starting a run', () => {
  it('offers 3 unrecruited companions each round until there are 4', () => {
    const run = newRun();
    run.dispatch({ type: 'pickPlayer', id: 'bruiser' });
    for (let recruited = 0; recruited < 4; recruited++) {
      const { draftOffer, crew } = run.getState();
      expect(new Set(draftOffer).size).toBe(3);
      expect(draftOffer.filter((id) => crew.includes(id))).toEqual([]);
      run.dispatch({ type: 'recruit', id: draftOffer[2]! });
    }
    expect(run.getState()).toMatchObject({ phase: 'room', taskIndex: 0 });
    expect(new Set(run.getState().crew).size).toBe(4);
  });

  it('refuses a companion who is not on offer', () => {
    const run = newRun();
    run.dispatch({ type: 'pickPlayer', id: 'bruiser' });
    const missing = content.companions.find((c) => !run.getState().draftOffer.includes(c.id))!;
    expect(() => run.dispatch({ type: 'recruit', id: missing.id })).toThrow("isn't on offer");
  });

  it('draws 3 different tasks and ends with the gate', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { taskIds } = newRun(seed).getState();
      expect(new Set(taskIds).size).toBe(4);
      expect(taskIds.at(-1)).toBe('gate');
    }
  });
});

describe('the huddle', () => {
  it('allows 3 messages and never a fourth', () => {
    const run = newRun();
    startRun(run);
    openHuddle(run);
    for (const left of [2, 1, 0]) {
      say(run, 'Listen to me.');
      expect(run.getState().messagesLeft).toBe(left);
    }
    expect(() => run.dispatch({ type: 'sendMessage', text: 'One more thing' })).toThrow('No messages left');
    run.dispatch({ type: 'callVote', option: 'A' });
    expect(run.getState().phase).toBe('vote');
  });

  it('blocks talking and voting while the crew is replying', () => {
    const run = newRun();
    startRun(run);
    run.dispatch({ type: 'openHuddle' });
    expect(() => run.dispatch({ type: 'sendMessage', text: 'Hi' })).toThrow('still talking');
    expect(() => run.dispatch({ type: 'callVote', option: 'A' })).toThrow('still talking');
  });

  it('accepts 1 to 200 characters, counting an emoji as one', () => {
    const run = newRun();
    startRun(run);
    openHuddle(run);
    expect(() => run.dispatch({ type: 'sendMessage', text: '   ' })).toThrow('1 to 200');
    expect(() => run.dispatch({ type: 'sendMessage', text: 'x'.repeat(201) })).toThrow('1 to 200');
    say(run, '🥄'.repeat(200));
    expect(run.getState().messagesLeft).toBe(2);
  });

  it('ignores stance changes in the opening argument but applies later ones', () => {
    const run = newRun();
    startRun(run);
    const { crew, stances } = run.getState();
    const id = crew[0]!;
    const changed = { option: stances[id]!.option === 'A' ? ('B' as const) : ('A' as const), conviction: 3 as const };
    run.dispatch({ type: 'openHuddle' });
    run.dispatch({ type: 'receiveReply', reply: reply(run.getState(), { [id]: changed }) });
    expect(run.getState().stances).toEqual(stances);
    say(run, 'Come on.', { [id]: changed });
    expect(run.getState().stances[id]).toEqual(changed);
  });

  it('changes nothing when an action or reply is invalid', () => {
    const run = newRun();
    startRun(run);
    run.dispatch({ type: 'openHuddle' });
    const before = run.getState();
    const steps = run.getLog().length;
    expect(() => run.dispatch({ type: 'receiveReply', reply: { lines: [], stances: {} } })).toThrow('no valid stance');
    const outsider = content.companions.find((c) => !before.crew.includes(c.id))!.id;
    const line = { speaker: outsider, to: 'all', text: 'Hello', mood: 'happy' as const };
    expect(() =>
      run.dispatch({ type: 'receiveReply', reply: { ...reply(before), lines: [line] } }),
    ).toThrow('outside the crew');
    expect(() => run.dispatch({ type: 'pickPowerup', id: 'lucky_sock' })).toThrow("Can't pickPowerup during huddle");
    expect(run.getState()).toBe(before);
    expect(run.getLog()).toHaveLength(steps);
  });
});

describe('winning and losing', () => {
  it('escapes after 3 tasks, 3 power-ups and the gate', () => {
    const run = newRun(1, alwaysWin, everyCard({}));
    startRun(run);
    for (let i = 0; i < 3; i++) {
      playTask(run);
      takeCard(run);
      run.dispatch({ type: 'continue' });
    }
    expect(isFinalTask(run.getState())).toBe(true);
    playTask(run);
    run.dispatch({ type: 'continue' });
    expect(run.getState()).toMatchObject({ phase: 'end', ending: 'escaped' });
    expect(run.getState().powerupsTaken).toHaveLength(3);
  });

  it('is caught as soon as heat reaches 5', () => {
    const run = newRun(1, alwaysFail, everyCard({}));
    startRun(run);
    for (const heat of [2, 4]) {
      playTask(run);
      expect(run.getState().bonuses.heat).toBe(heat);
      takeCard(run);
      run.dispatch({ type: 'continue' });
    }
    playTask(run);
    run.dispatch({ type: 'continue' });
    expect(run.getState()).toMatchObject({ phase: 'end', ending: 'caught', taskIndex: 2 });
  });

  it('is caught by a fail at the gate, whatever the heat', () => {
    const run = newRun(1, alwaysFail, everyCard({ heat: -5 }));
    startRun(run);
    for (let i = 0; i < 3; i++) {
      playTask(run);
      takeCard(run);
      run.dispatch({ type: 'continue' });
    }
    expect(run.getState().bonuses.heat).toBe(0);
    playTask(run);
    expect(run.getState().bonuses.heat).toBe(2);
    run.dispatch({ type: 'continue' });
    expect(run.getState().ending).toBe('caught');
  });

  it('is caught when a catch adds the last point of heat', () => {
    const run = newRun(1, alwaysFail, everyCard({ heat: 3 }));
    startRun(run);
    playTask(run);
    takeCard(run);
    expect(run.getState().phase).toBe('powerupTaken');
    run.dispatch({ type: 'continue' });
    expect(run.getState()).toMatchObject({ phase: 'end', ending: 'caught' });
  });
});

describe('power-ups during a run', () => {
  it('limits next-task effects to one task, and keeps stat bonuses', () => {
    const run = newRun(
      1,
      alwaysWin,
      everyCard({ rollBonus: 2, flakePoints: 15, messageLimit: 2, playerVoteCounts: false, stats: { charm: 1 } }),
    );
    startRun(run, 'talker');
    playTask(run);
    takeCard(run);
    run.dispatch({ type: 'continue' });
    expect(run.getState().messagesLeft).toBe(2);
    expect(currentStats(run.getState(), 'player', content, balance).charm).toBe(5);
    openHuddle(run);
    const chances = flakeChances(run.getState(), content, balance);
    for (const c of content.companions.filter(({ id }) => run.getState().crew.includes(id))) {
      expect(chances[c.id]).toBe(balance.flake.base[c.reliability] + 15);
    }
    run.dispatch({ type: 'callVote', option: 'A' });
    expect(run.getState().ballot!.votes[0]).toMatchObject({ voter: 'player', counts: false });
    run.dispatch({ type: 'rollDice' });
    const { outcome, bonuses } = run.getState();
    expect(outcome!.rollBonus).toBe(2);
    expect(outcome!.bestVoter).not.toBe('player');
    expect(bonuses.next).toEqual({
      rollBonus: 0,
      flakePoints: 0,
      messageLimit: 3,
      showFlakeChances: false,
      playerVoteCounts: true,
    });
    expect(bonuses.stats.charm).toBe(1);
  });

  it('keeps Master Spoon until a roll goes wrong, then uses it up', () => {
    const lucky = newRun(1, alwaysWin, everyCard({ rerolls: 1 }));
    startRun(lucky);
    playTask(lucky);
    takeCard(lucky);
    lucky.dispatch({ type: 'continue' });
    playTask(lucky);
    expect(lucky.getState().bonuses.rerolls).toBe(1);

    const unlucky = newRun(1, alwaysFail, everyCard({ rerolls: 1 }));
    startRun(unlucky);
    playTask(unlucky);
    takeCard(unlucky);
    unlucky.dispatch({ type: 'continue' });
    playTask(unlucky);
    expect(unlucky.getState().outcome!.dice).toHaveLength(2);
    expect(unlucky.getState().bonuses.rerolls).toBe(0);
  });
});

describe('any run', () => {
  const seeds = Array.from({ length: 1000 }, (_, seed) => seed);

  function check(state: RunState): void {
    expect(state.bonuses.heat).toBeGreaterThanOrEqual(0);
    expect(state.bonuses.heat).toBeLessThanOrEqual(5);
    if (state.ballot) {
      const { votes, winner } = state.ballot;
      expect(votes).toHaveLength(5);
      const flakes = votes.filter((vote) => vote.flaked);
      expect(flakes.length).toBeLessThanOrEqual(2);
      for (const vote of votes) expect(vote.option === vote.promised).toBe(!vote.flaked);
      expect(votes.some((vote) => vote.counts && vote.option === winner)).toBe(true);
      if (state.outcome) {
        // Only people whose vote counted towards the plan can lend it their stats.
        const best = votes.find((vote) => vote.voter === state.outcome!.bestVoter);
        expect(best).toMatchObject({ counts: true, option: winner });
      }
    }
  }

  it('ends properly and never breaks a limit', () => {
    const endings = new Set<string | null>();
    let brokenPromises = 0;
    for (const seed of seeds) {
      const run = newRun(seed);
      run.subscribe(() => check(run.getState()));
      playAnyRun(run, createRng(seed + 0.5)('mock'));
      endings.add(run.getState().ending);
      brokenPromises += run.getState().brokenPromises.length;
    }
    expect(endings).toEqual(new Set(['escaped', 'caught']));
    expect(brokenPromises).toBeGreaterThan(0);
  });

  it('replays exactly from its seed and log', () => {
    for (const seed of seeds.slice(0, 200)) {
      const run = newRun(seed);
      playAnyRun(run, createRng(seed + 0.5)('mock'));
      const log = JSON.parse(JSON.stringify(run.getLog()));
      expect(replayRun(seed, log, content, balance).getState()).toEqual(run.getState());
    }
  });

  it('records excuses against the right broken promise', () => {
    for (const seed of seeds) {
      const run = newRun(seed);
      startRun(run);
      openHuddle(run);
      run.dispatch({ type: 'callVote', option: 'A' });
      const broken = run.getState().brokenPromises[0];
      if (!broken) continue;
      run.dispatch({ type: 'receiveExcuses', excuses: { [broken.companionId]: 'My hand slipped.' } });
      expect(run.getState().brokenPromises[0]!.excuse).toBe('My hand slipped.');
      return;
    }
    throw new Error('No seed produced a flake');
  });
});
