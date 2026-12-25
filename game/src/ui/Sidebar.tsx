import type { SubmitEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { RunState } from '../core/run.ts';
import { currentTask, flakeChances, getCompanion, getPowerup, isFinalTask } from '../core/run.ts';
import { balance, content } from '../data.ts';
import { Art, nameFor, OptionBadge, ReliabilityTag, useRun, useSession, useView } from './shared.tsx';

export function Sidebar() {
  const run = useRun();
  const task = currentTask(run, content);
  return (
    <aside className="sidebar">
      <HeatMeter heat={run.bonuses.heat} />
      <header>
        <p>{isFinalTask(run) ? 'The final escape' : `Task ${run.taskIndex + 1} of ${run.taskIds.length - 1}`}</p>
        <h1>{task.name}</h1>
        <p>{task.problem}</p>
      </header>
      <Crew run={run} />
      {run.phase === 'room' ? <RoomHelp /> : <ChatLog />}
      {run.phase === 'huddle' && <MessageBox />}
    </aside>
  );
}

function HeatMeter({ heat }: { heat: number }) {
  const { max } = balance.heat;
  return (
    <div className={`heat ${heat >= max - 1 ? 'danger' : ''}`} role="meter" aria-label="Heat" aria-valuenow={heat} aria-valuemin={0} aria-valuemax={max}>
      <b>Heat</b>
      <span>
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={i < heat ? 'on' : ''} />
        ))}
      </span>
      <b>
        {heat}/{max}
      </b>
    </div>
  );
}

function Crew({ run }: { run: RunState }) {
  const { badges } = useView();
  const showChances = run.phase === 'huddle' && run.bonuses.next.showFlakeChances;
  const chances = showChances ? flakeChances(run, content, balance) : {};
  return (
    <>
      <ul className="crew">
        {run.crew.map((id) => {
          const companion = getCompanion(content, id);
          return (
            <li key={id}>
              <Art id={`char.${id}.portrait`} label={companion.short} />
              <span>
                <b>{companion.short}</b>
                <ReliabilityTag value={companion.reliability} />
                {showChances && <em>{chances[id]}% flake</em>}
              </span>
              {run.phase === 'huddle' && badges[id] && <OptionBadge id={badges[id]} />}
            </li>
          );
        })}
      </ul>
      {run.powerupsTaken.length > 0 && (
        <ul className="taken" aria-label="Power-ups taken">
          {run.powerupsTaken.map((id) => {
            const powerup = getPowerup(content, id);
            const text = [powerup.name, powerup.text, powerup.catch?.text].filter(Boolean).join('. ');
            return (
              <li key={id} title={text} aria-label={text}>
                <Art id={`powerup.${id}`} label={powerup.name} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const RoomHelp = () => (
  <div className="help">
    <p>
      <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys to walk.
    </p>
    <p>
      <kbd>E</kbd> to talk to your crew, or to start the huddle at the yellow marker.
    </p>
  </div>
);

function ChatLog() {
  const { run, shownLines } = useView();
  const end = useRef<HTMLDivElement>(null);
  const count = run!.rounds.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [count, shownLines]);
  return (
    <div className="log" role="log" tabIndex={0} aria-label="What everyone said">
      {run!.rounds.map((round, i) => (
        <div key={i}>
          {round.player !== null && (
            <p className="said-by-player">
              <b>You</b> {round.player}
            </p>
          )}
          {round.lines.slice(0, i === count - 1 ? shownLines : undefined).map((line, n) => (
            <p key={n}>
              <b>{nameFor(line.speaker, run!)}</b> {line.text}
            </p>
          ))}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

function MessageBox() {
  const session = useSession();
  const { run, speaking, thinking } = useView();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const left = run!.messagesLeft;
  const quiet = !speaking && !thinking;
  const canType = quiet && left > 0;

  useEffect(() => {
    if (canType) box.current?.focus();
  }, [canType]);

  const send = (event?: SubmitEvent) => {
    event?.preventDefault();
    if (!canType || !text.trim()) return;
    void session.sendMessage(text);
    setText('');
  };
  return (
    <form className="message" onSubmit={send}>
      <label htmlFor="message">
        {left === 0 ? 'No messages left. Time to vote.' : `${left} ${left === 1 ? 'message' : 'messages'} left`}
      </label>
      {left > 0 && (
        <>
          <textarea
            id="message"
            ref={box}
            rows={2}
            value={text}
            disabled={!canType}
            maxLength={balance.messages.maxLength}
            placeholder={quiet ? 'Argue for a plan' : 'They’re talking. Press any key to skip ahead.'}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send();
            }}
          />
          <button type="submit" disabled={!canType || !text.trim()}>
            Say it
          </button>
        </>
      )}
    </form>
  );
}
