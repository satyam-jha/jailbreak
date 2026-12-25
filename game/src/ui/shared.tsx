import type { ReactNode } from 'react';
import { createContext, use, useState, useSyncExternalStore } from 'react';
import type { Session, View } from '../app/session.ts';
import { assetUrl, warnMissing } from '../assets.ts';
import type { RunState } from '../core/run.ts';
import type { OptionId, Reliability, Stat, Stats } from '../core/types.ts';
import { STATS } from '../core/types.ts';
import { content } from '../data.ts';

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  return use(SessionContext)!;
}
export function useView(): View {
  const session = useSession();
  return useSyncExternalStore(session.subscribe, session.getView);
}
/** For screens that only appear during a run. */
export function useRun(): RunState {
  return useView().run!;
}

export const STAT_NAMES: Record<Stat, string> = { brawn: 'Brawn', brains: 'Brains', sneak: 'Sneak', charm: 'Charm' };
export const RELIABILITY_NAMES: Record<Reliability, string> = { solid: 'Solid', shaky: 'Shaky', chaos: 'Chaos' };

export const characterFor = (id: string, run: RunState) => {
  const characterId = id === 'player' ? run.playerId : id;
  return [...content.players, ...content.companions].find((character) => character.id === characterId)!;
};
export const nameFor = (id: string, run: RunState) => (id === 'player' ? 'You' : characterFor(id, run).short);

/** An image by asset id, or a lettered box if there isn't one. */
export function Art({ id, label, className = '' }: { id: string; label: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = assetUrl(id);
  if (!url || failed) return <span className={`art art-missing ${className}`}>{label[0]}</span>;
  return (
    <img
      className={`art ${className}`}
      src={url}
      alt=""
      draggable={false}
      onError={() => {
        warnMissing(id);
        setFailed(true);
      }}
    />
  );
}

export function StatBars({ stats }: { stats: Stats }) {
  return (
    <dl className="stats">
      {STATS.map((stat) => (
        <div key={stat}>
          <dt>{STAT_NAMES[stat]}</dt>
          <dd aria-label={`${stats[stat]} out of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <i key={n} className={n <= stats[stat] ? 'on' : ''} />
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export const OptionBadge = ({ id }: { id: OptionId }) => <span className={`badge option-${id}`}>{id}</span>;

export const ReliabilityTag = ({ value }: { value: Reliability }) => (
  <span className={`reliability ${value}`}>{RELIABILITY_NAMES[value]}</span>
);

export function Panel({ title, className = '', children }: { title: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`panel ${className}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
