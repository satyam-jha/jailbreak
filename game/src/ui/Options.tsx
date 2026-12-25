import { currentTask } from '../core/run.ts';
import { balance, content } from '../data.ts';
import { OptionBadge, STAT_NAMES, useSession, useView } from './shared.tsx';

const TYPE_NAMES = { safe: 'Safe', risky: 'Risky', absurd: 'Absurd' };

export const heatText = (change: number) =>
  change === 0 ? 'Heat stays the same' : `Heat ${change > 0 ? '+' : '−'}${Math.abs(change)}`;

/** The three plans, and the button that ends the argument. */
export function Options() {
  const session = useSession();
  const { run, choice } = useView();
  if (!run) return null;
  const task = currentTask(run, content);
  return (
    <div className="options">
      <div className="option-row" role="radiogroup" aria-label="Your vote">
        {task.options.map((option) => {
          const { difficulty, heatOnSuccess } = balance.options[option.type];
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={choice === option.id}
              className={`option option-${option.id}`}
              onClick={() => session.choose(option.id)}
            >
              <OptionBadge id={option.id} />
              <span className="option-text">{option.text}</span>
              <small>
                {TYPE_NAMES[option.type]}. {STAT_NAMES[option.stat]} + die must reach {difficulty}.
                {heatOnSuccess !== 0 && ` Success: heat −${Math.abs(heatOnSuccess)}.`}
              </small>
            </button>
          );
        })}
      </div>
      <button type="button" className="primary" disabled={!choice || session.busy} onClick={() => session.callVote()}>
        {choice ? `Vote ${choice} and call the vote` : 'Pick your plan, then call the vote'}
      </button>
    </div>
  );
}
