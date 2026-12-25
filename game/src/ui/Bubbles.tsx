import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { anchors } from '../app/anchors.ts';
import { MARKER } from '../app/session.ts';
import { Art, nameFor, OptionBadge, useSession, useView } from './shared.tsx';

/** Badges, prompts and speech bubbles that float above heads in the room. */
export function Bubbles() {
  const session = useSession();
  const { run, speaking, chatter, nearby, thinking, badges } = useView();
  if (!run) return null;
  const huddle = run.phase === 'huddle';
  return (
    <div className="bubbles" onClick={() => session.skip()}>
      {huddle && Object.entries(badges).map(([id, option]) => (
        <Anchored key={id} to={id} className="head-badge">
          {/* Keyed by option, so a change of mind replays the pop. */}
          <span key={option} className="pop">
            <OptionBadge id={option} />
          </span>
        </Anchored>
      ))}
      {huddle && thinking && run.crew.map((id) => (
        <Anchored key={id} to={id} className="thinking">
          <i /> <i /> <i />
        </Anchored>
      ))}
      {run.phase === 'room' && nearby && nearby !== chatter?.id && (
        <Anchored key={nearby} to={nearby} className="prompt">
          <kbd>E</kbd> {nearby === MARKER ? 'Start the huddle' : `Talk to ${nameFor(nearby, run)}`}
        </Anchored>
      )}
      {huddle && speaking && (
        <Anchored key={speaking.text} to={speaking.speaker} className="bubble" keepInside>
          <strong>
            <Art id={`mood.${speaking.mood}`} label=" " className="mood" />
            {nameFor(speaking.speaker, run)}
            {speaking.to !== 'all' && <span> to {speaking.to === 'player' ? 'you' : nameFor(speaking.to, run)}</span>}
          </strong>
          {speaking.text}
        </Anchored>
      )}
      {run.phase === 'room' && chatter && (
        <Anchored key={chatter.text} to={chatter.id} className="bubble" keepInside>
          <strong>{nameFor(chatter.id, run)}</strong>
          {chatter.text}
        </Anchored>
      )}
    </div>
  );
}

/** Follows someone's head. With `keepInside`, slides sideways to stay within the room. */
function Anchored(props: { to: string; className: string; keepInside?: boolean; children: ReactNode }) {
  const { to, className, keepInside = false, children } = props;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const place = () => {
      const element = ref.current;
      const at = anchors.get(to);
      const area = element?.offsetParent as HTMLElement | null;
      if (element && at && area) {
        const [stageWidth, stageHeight] = [area.parentElement!.clientWidth, area.parentElement!.clientHeight];
        const [width, height] = [element.offsetWidth, element.offsetHeight];
        const x = at.x * stageWidth;
        let left = x - width / 2;
        let top = at.y * stageHeight - height;
        if (keepInside) {
          left = Math.max(8, Math.min(area.clientWidth - width - 8, left));
          top = Math.max(8, top);
        }
        element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        element.style.setProperty('--tail', `${x - left}px`);
        element.style.visibility = 'visible';
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [to, keepInside]);
  return (
    <div ref={ref} className={`anchored ${className}`} style={{ visibility: 'hidden' }}>
      {children}
    </div>
  );
}
