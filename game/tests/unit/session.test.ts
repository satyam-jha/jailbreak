import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import feel from '../../config/feel.json' with { type: 'json' };
import type { Brain } from '../../src/ai/brain.ts';
import { MockBrain } from '../../src/ai/mockBrain.ts';
import { MARKER, Session } from '../../src/app/session.ts';
import { createRng } from '../../src/core/rng.ts';
import { balance, content, mockLines } from '../../src/data.ts';

const mock = (seed: number) => new MockBrain(mockLines, balance, createRng(seed)('mock'));

function newSession(makeBrain: (seed: number) => Brain = mock) {
  return new Session({
    content,
    balance,
    feel,
    makeBrain,
    idleLine: () => 'Hello.',
    playSound: () => {},
    playMusic: () => {},
  });
}

const run = (session: Session) => session.view.run!;

function reachRoom(session: Session, seed = 1): void {
  session.start(seed);
  session.pickPlayer('planner');
  while (run(session).phase === 'draft') session.recruit(run(session).draftOffer[0]!);
}

async function openHuddle(session: Session): Promise<void> {
  session.setNearby(MARKER);
  session.interact();
  await vi.advanceTimersByTimeAsync(feel.gatherMs);
}

async function untilQuiet(session: Session): Promise<void> {
  await vi.advanceTimersByTimeAsync(60_000);
  expect(session.busy).toBe(false);
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('Session', () => {
  it('says lines one at a time, then lets the player talk', async () => {
    const session = newSession();
    reachRoom(session);
    await openHuddle(session);
    expect(session.view.shownLines).toBe(1);
    expect(session.busy).toBe(true);
    void session.sendMessage('Too early');
    session.choose('A');
    session.callVote();
    expect(run(session)).toMatchObject({ phase: 'huddle', messagesLeft: 3 });
    session.skip();
    expect(session.view.shownLines).toBe(2);
    await untilQuiet(session);
    expect(session.view.shownLines).toBe(run(session).rounds[0]!.lines.length);
  });

  it('only changes a badge when that companion speaks', async () => {
    for (let seed = 0; seed < 20; seed++) {
      const session = newSession();
      reachRoom(session, seed);
      await openHuddle(session);
      await untilQuiet(session);
      const before = session.view.badges;
      void session.sendMessage('Plan A');
      await vi.advanceTimersByTimeAsync(feel.thinkMs);
      while (session.view.speaking) {
        const spoken = run(session).rounds.at(-1)!.lines.slice(0, session.view.shownLines).map((line) => line.speaker);
        for (const [id, option] of Object.entries(session.view.badges)) {
          if (!spoken.includes(id)) expect(option).toBe(before[id]);
        }
        session.skip();
      }
      for (const [id, stance] of Object.entries(run(session).stances)) expect(session.view.badges[id]).toBe(stance.option);
    }
  });

  it('never sends a fourth message', async () => {
    const session = newSession();
    reachRoom(session);
    await openHuddle(session);
    await untilQuiet(session);
    for (let i = 0; i < 3; i++) {
      void session.sendMessage('Listen!');
      await untilQuiet(session);
    }
    await expect(session.sendMessage('Again!')).rejects.toThrow('No messages left');
    expect(run(session).rounds).toHaveLength(4);
  });

  it('waits for a slow excuse before showing the flake', async () => {
    for (let seed = 0; ; seed++) {
      let giveExcuses = () => {};
      const slow = (s: number): Brain => {
        const brain = mock(s);
        return {
          argue: (request) => brain.argue(request),
          excuses: (task, flakes) =>
            new Promise((resolve) => (giveExcuses = () => void brain.excuses(task, flakes).then(resolve))),
        };
      };
      const session = newSession(slow);
      reachRoom(session, seed);
      await openHuddle(session);
      await untilQuiet(session);
      session.choose('A');
      session.callVote();
      await vi.advanceTimersByTimeAsync(60_000);
      const flakes = run(session).ballot!.votes.filter((vote) => vote.flaked).length;
      if (flakes === 0) continue;
      expect(session.view.shownVotes).toBe(5 - flakes);
      session.rollDice();
      expect(run(session).phase).toBe('vote');
      giveExcuses();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(session.allVotesShown).toBe(true);
      expect(run(session).brokenPromises.every((promise) => promise.excuse)).toBe(true);
      return;
    }
  });

  it('drops a late reply after a restart', async () => {
    const session = newSession();
    reachRoom(session);
    session.setNearby(MARKER);
    session.interact();
    session.start(99);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run(session)).toMatchObject({ seed: 99, phase: 'pickPlayer' });
  });

  it('plays whole runs to both endings', async () => {
    const endings = new Set<string | null>();
    for (let seed = 0; seed < 25; seed++) {
      const session = newSession();
      reachRoom(session, seed);
      while (run(session).phase !== 'end') {
        await openHuddle(session);
        while (session.busy) session.skip();
        void session.sendMessage('Plan B, people!');
        await vi.advanceTimersByTimeAsync(feel.thinkMs);
        while (session.busy) session.skip();
        session.choose('B');
        session.callVote();
        await vi.advanceTimersByTimeAsync(0);
        while (!session.allVotesShown) session.skip();
        session.rollDice();
        session.next();
        if (run(session).phase !== 'powerup') continue;
        session.pickPowerup(run(session).powerupOffer[0]!);
        session.next();
      }
      endings.add(run(session).ending);
    }
    expect(endings).toEqual(new Set(['escaped', 'caught']));
  });
});
