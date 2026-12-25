import { getCompanion, getPowerup } from '../core/run.ts';
import { getOption } from '../core/stances.ts';
import type { Companion, OptionId, Tag } from '../core/types.ts';
import { balance, content } from '../data.ts';
import { Art, OptionBadge, Panel, ReliabilityTag, StatBars, useRun, useSession } from './shared.tsx';

export function Title({ start }: { start: () => void }) {
  return (
    <main className="screen title">
      <h1>Jailbreak</h1>
      <p>Recruit four crooks. Talk them into a plan. Watch them vote for a different one.</p>
      <button type="button" className="primary" autoFocus onClick={start}>
        Start a breakout
      </button>
      <div className="lineup" aria-hidden="true">
        {content.companions.map(({ id, short }) => (
          <Art key={id} id={`char.${id}.portrait`} label={short} />
        ))}
      </div>
    </main>
  );
}

export function PickPlayer() {
  const session = useSession();
  return (
    <main className="screen">
      <h1>Who are you in for?</h1>
      <p>Your best stat helps whenever your own plan wins the vote.</p>
      <div className="cards">
        {content.players.map((player) => (
          <button key={player.id} type="button" className="card" onClick={() => session.pickPlayer(player.id)}>
            <Art id={`char.${player.id}.portrait`} label={player.short} />
            <h2>{player.name}</h2>
            <StatBars stats={player.stats} />
            <span className="card-action">Play as {player.short}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

export function Draft() {
  const session = useSession();
  const run = useRun();
  return (
    <main className="screen">
      <h1>
        Recruit your crew: {run.crew.length + 1} of {balance.crewSize}
      </h1>
      <ul className="recruited" aria-label="Recruited so far">
        {Array.from({ length: balance.crewSize }, (_, i) => {
          const id = run.crew[i];
          return (
            <li key={i} className={id ? '' : 'empty'}>
              {id && <Art id={`char.${id}.portrait`} label={getCompanion(content, id).short} />}
            </li>
          );
        })}
      </ul>
      <div className="cards" key={run.crew.length}>
        {run.draftOffer.map((id) => (
          <RecruitCard key={id} companion={getCompanion(content, id)} onPick={() => session.recruit(id)} />
        ))}
      </div>
    </main>
  );
}

const list = (tags: Tag[]) => tags.join(' and ');

function RecruitCard({ companion, onPick }: { companion: Companion; onPick: () => void }) {
  return (
    <button type="button" className="card" onClick={onPick}>
      <Art id={`char.${companion.id}.portrait`} label={companion.short} />
      <h2>{companion.name}</h2>
      <p>
        <ReliabilityTag value={companion.reliability} />
      </p>
      <p>{companion.personality}.</p>
      <p>
        Likes {list(companion.likes)} plans. Hates {list(companion.hates)} ones.
      </p>
      <StatBars stats={companion.stats} />
      <span className="card-action">Recruit {companion.short}</span>
    </button>
  );
}

export function PowerupOffer() {
  const session = useSession();
  const run = useRun();
  return (
    <div className="over-room">
      <Panel title="Take one thing with you" className="powerups">
        <p>One of these has a catch. You’ll find out which after you take it.</p>
        <div className="cards">
          {run.powerupOffer.map((id) => {
            const powerup = getPowerup(content, id);
            return (
              <button key={id} type="button" className="card" onClick={() => session.pickPowerup(id)}>
                <Art id={`powerup.${id}`} label={powerup.name} />
                <h3>{powerup.name}</h3>
                <p>{powerup.text}</p>
              </button>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

export function PowerupTaken() {
  const session = useSession();
  const powerup = getPowerup(content, useRun().powerupsTaken.at(-1)!);
  return (
    <div className="over-room">
      <Panel title={powerup.name} className="taken-card">
        <Art id={`powerup.${powerup.id}`} label={powerup.name} />
        <p>{powerup.text}</p>
        {powerup.catch ? (
          <>
            <p className="stamp verdict">The catch</p>
            <p>
              <b>{powerup.catch.text}</b>
            </p>
          </>
        ) : (
          <p>No catch. This one was honest.</p>
        )}
        <button type="button" className="primary" autoFocus onClick={() => session.next()}>
          Carry on
        </button>
      </Panel>
    </div>
  );
}

function planText(taskId: string, option: OptionId): string {
  const task = [...content.tasks, content.finalTask].find(({ id }) => id === taskId)!;
  return getOption(task, option).text;
}

export function EndScreen({ start }: { start: () => void }) {
  const session = useSession();
  const run = useRun();
  const escaped = run.ending === 'escaped';
  return (
    <main className={`screen end ${run.ending}`}>
      <h1>{escaped ? 'You’re out!' : 'Caught!'}</h1>
      <p>{escaped ? 'Freedom smells of bins and victory.' : 'Back to your cell. Dinner is soup again.'}</p>
      <dl className="facts">
        <div>
          <dt>Final heat</dt>
          <dd>
            {run.bonuses.heat}/{balance.heat.max}
          </dd>
        </div>
        <div>
          <dt>Seed</dt>
          <dd>{run.seed}</dd>
        </div>
      </dl>
      <Panel title="Who broke their promise" className="promises">
        {run.brokenPromises.length === 0 && <p>Nobody. Check they’re the same people.</p>}
        <ul>
          {run.brokenPromises.map((promise, i) => {
            const companion = getCompanion(content, promise.companionId);
            return (
              <li key={i}>
                <Art id={`char.${companion.id}.portrait`} label={companion.short} />
                <div>
                  <b>{companion.short}</b> promised <OptionBadge id={promise.promised} />, voted{' '}
                  <OptionBadge id={promise.voted} /> for “{planText(promise.taskId, promise.voted)}”
                  {promise.excuse && <q>{promise.excuse}</q>}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
      <div className="buttons">
        <button type="button" className="primary" autoFocus onClick={start}>
          Play again
        </button>
        <button type="button" onClick={() => session.toTitle()}>
          Back to title
        </button>
      </div>
    </main>
  );
}
