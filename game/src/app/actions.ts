/** Named actions, so touch controls can press the same ones later. */
export type ActionName = 'move_up' | 'move_down' | 'move_left' | 'move_right' | 'interact';

const KEYS: Record<string, ActionName> = {
  KeyW: 'move_up',
  ArrowUp: 'move_up',
  KeyS: 'move_down',
  ArrowDown: 'move_down',
  KeyA: 'move_left',
  ArrowLeft: 'move_left',
  KeyD: 'move_right',
  ArrowRight: 'move_right',
  KeyE: 'interact',
};

const held = new Set<string>();

export const actionFor = (code: string): ActionName | undefined => KEYS[code];

export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.matches('input, textarea') || target.isContentEditable);
}

export function isHeld(action: ActionName): boolean {
  for (const code of held) if (KEYS[code] === action) return true;
  return false;
}

/** Tracks held keys. Keys pressed in a text box never count, and entering one lets go of everything. */
export function watchKeys(): void {
  window.addEventListener('keydown', (event) => {
    if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
    if (KEYS[event.code]) held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('focusin', (event) => {
    if (isTyping(event.target)) held.clear();
  });
  window.addEventListener('blur', () => held.clear());
}
