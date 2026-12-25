import { useEffect } from 'react';
import { actionFor, isTyping } from '../app/actions.ts';
import type { Session } from '../app/session.ts';
import { Bubbles } from './Bubbles.tsx';
import { Draft, EndScreen, PickPlayer, PowerupOffer, PowerupTaken, Title } from './Cards.tsx';
import { Options } from './Options.tsx';
import { SessionContext, useView } from './shared.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Ballots, Result } from './Vote.tsx';

export function App({ session, pickSeed }: { session: Session; pickSeed: () => number }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || ['Tab', 'Shift', 'Escape'].includes(event.key)) return;
      const { run, speaking } = session.view;
      if (speaking || (run?.phase === 'vote' && !session.allVotesShown)) {
        // Stops this key from also landing in the message box or on a button that's about to appear.
        event.preventDefault();
        session.skip();
      } else if (actionFor(event.code) === 'interact') {
        event.preventDefault();
        session.interact();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  return (
    <SessionContext value={session}>
      <Screen start={() => session.start(pickSeed())} />
    </SessionContext>
  );
}

function Screen({ start }: { start: () => void }) {
  const { run } = useView();
  if (!run) return <Title start={start} />;
  switch (run.phase) {
    case 'pickPlayer':
      return <PickPlayer />;
    case 'draft':
      return <Draft />;
    case 'end':
      return <EndScreen start={start} />;
    default:
      return (
        <>
          <Bubbles />
          {run.phase === 'huddle' && <Options />}
          {run.phase === 'vote' && <Ballots />}
          {run.phase === 'result' && <Result />}
          {run.phase === 'powerup' && <PowerupOffer />}
          {run.phase === 'powerupTaken' && <PowerupTaken />}
          <Sidebar />
        </>
      );
  }
}
