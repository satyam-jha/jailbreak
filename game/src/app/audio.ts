import { assetUrl } from '../assets.ts';

/** Plays sounds by asset id. Ids with no file yet are silent. */
let unlocked = false;
let wanted: string | null = null;
let music: { id: string; player: HTMLAudioElement } | null = null;

export function playSound(id: string): void {
  const url = unlocked ? assetUrl(id) : null;
  if (url) void new Audio(url).play().catch(() => {});
}

export function playMusic(id: string | null): void {
  wanted = id;
  if (!unlocked || music?.id === id) return;
  music?.player.pause();
  music = null;
  const url = id && assetUrl(id);
  if (!id || !url) return;
  const player = new Audio(url);
  player.loop = true;
  void player.play().catch(() => {});
  music = { id, player };
}

/** Browsers block sound until the first click or key press. */
export function unlockAudioOnFirstInput(): void {
  const unlock = () => {
    unlocked = true;
    playMusic(wanted);
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}
