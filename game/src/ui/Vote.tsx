import type { CSSProperties } from 'react';
import type { RunState } from '../core/run.ts';
import { currentTask } from '../core/run.ts';
import { getOption } from '../core/stances.ts';
import { OPTION_IDS } from '../core/types.ts';
import type { CastVote } from '../core/vote.ts';
import { content } from '../data.ts';
import { heatText } from './Options.tsx';
import { Art, characterFor, nameFor, OptionBadge, Panel, STAT_NAMES, useRun, useSession, useView } from './shared.tsx';

/** Votes come out one at a time. This is the main joke, so everything else stays still. */
export function Ballots() {
  const session = useSession();
  const { run, shownVotes } = useView();
  const { votes, winner, tied } = run!.ballot!;
  const done = session.allVotesShown;
  const shown = votes.slice(0, shownVotes);
  const latest = shown.at(-1);
  const nextIsFlake = votes[shownVotes]?.flaked ?? false;
  const task = currentTask(run!, content);

  return (
    <div className="over-room" onClick={() => session.skip()}>
      <Panel title={done ? 'The votes are in' : 'Counting the votes'} className="ballots">
        <ol>
          {votes.map((vote, i) => (
            <li key={vote.voter}>
              {i < shownVotes ? (
                <Ballot vote={vote} run={run!} />
              ) : (
                <div className={`sealed ${i === shownVotes && nextIsFlake ? 'nervous' : ''}`}>Sealed</div>
              )}
            </li>
          ))}
        </ol>
        <div className="aside" aria-live="polite">
          {done ? (
            <p>
              <OptionBadge id={winner} /> <b>{getOption(task, winner).text}</b>
              {tied && ' wins the tie.'}
              {!tied && ' wins.'}
            </p>
          ) : latest?.flaked ? (
            <Excuse vote={latest} run={run!} />
          ) : nextIsFlake ? (
            <p>Somebody is avoiding eye contact.</p>
          ) : null}
          {done && latest?.flaked && <Excuse vote={latest} run={run!} />}
        </div>
        <footer>
          <ul className="tally">
            {OPTION_IDS.map((id) => (
              <li key={id}>
                <OptionBadge id={id} /> {shown.filter((vote) => vote.counts && vote.option === id).length}
              </li>
            ))}
          </ul>
          <button type="button" className="primary" disabled={!done} onClick={() => session.rollDice()}>
            Roll the die
          </button>
        </footer>
      </Panel>
    </div>
  );
}

function Ballot({ vote, run }: { vote: CastVote; run: RunState }) {
  return (
    <div className={`ballot ${vote.flaked ? 'flaked' : ''}`}>
      <Art id={`char.${characterFor(vote.voter, run).id}.portrait`} label={nameFor(vote.voter, run)} />
      <b>{nameFor(vote.voter, run)}</b>
      <OptionBadge id={vote.option} />
      {vote.flaked && <small>Promised {vote.promised}</small>}
      {!vote.flaked && vote.voter !== 'player' && <small>As promised</small>}
      {!vote.counts && <small>Doesn’t count</small>}
      {vote.flaked && <span className="stamp">Flaked</span>}
    </div>
  );
}

function Excuse({ vote, run }: { vote: CastVote; run: RunState }) {
  const taskId = run.taskIds[run.taskIndex];
  const promise = run.brokenPromises.find((p) => p.companionId === vote.voter && p.taskId === taskId);
  if (!promise?.excuse) return null;
  return (
    <blockquote>
      “{promise.excuse}” <cite>{nameFor(vote.voter, run)}</cite>
    </blockquote>
  );
}

const RESULTS = {
  success: { stamp: 'It worked', text: 'Nobody can explain how, least of all you.' },
  messy: { stamp: 'Messy', text: 'You got through. So did the noise.' },
  fail: { stamp: 'Disaster', text: 'The guards will be telling this one for years.' },
};

const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

const Die = ({ value, dropped = false }: { value: number; dropped?: boolean }) => (
  <span className={`die ${dropped ? 'dropped' : ''}`} role="img" aria-label={`Die showing ${value}`}>
    {PIPS[value]!.map((cell) => (
      <i key={cell} style={{ gridArea: `${Math.ceil(cell / 3)} / ${((cell - 1) % 3) + 1}` } as CSSProperties} />
    ))}
  </span>
);

export function Result() {
  const session = useSession();
  const run = useRun();
  const outcome = run.outcome!;
  const { stamp, text } = RESULTS[outcome.result];
  const plan = getOption(currentTask(run, content), run.ballot!.winner);
  const lastRoll = outcome.dice.length - 1;
  return (
    <div className="over-room">
      <Panel title={plan.text} className={`result ${outcome.result}`}>
        <div className="sum">
          <div>
            <span className="dice">
              {outcome.dice.map((value, i) => (
                <Die key={i} value={value} dropped={i < lastRoll} />
              ))}
            </span>
            <small>{outcome.dice.length > 1 ? 'Master Spoon reroll' : 'Die'}</small>
          </div>
          <b>+</b>
          <div>
            <strong>{outcome.statValue}</strong>
            <small>
              {STAT_NAMES[outcome.stat]} ({nameFor(outcome.bestVoter, run)})
            </small>
          </div>
          {outcome.rollBonus > 0 && (
            <>
              <b>+</b>
              <div>
                <strong>{outcome.rollBonus}</strong>
                <small>Power-up</small>
              </div>
            </>
          )}
          <b>=</b>
          <div>
            <strong>{outcome.total}</strong>
            <small>Needed {outcome.difficulty}</small>
          </div>
        </div>
        <p className="stamp verdict">{stamp}</p>
        <p>{text}</p>
        <p>
          <b>{heatText(outcome.heatAfter - outcome.heatBefore)}</b>
        </p>
        <button type="button" className="primary" autoFocus onClick={() => session.next()}>
          Carry on
        </button>
      </Panel>
    </div>
  );
}
