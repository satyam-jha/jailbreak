import * as Phaser from 'phaser';
import type { Session } from '../app/session.ts';
import { HEIGHT, RoomScene, WIDTH } from './RoomScene.ts';

export function createWorld(parent: HTMLElement, session: Session): Phaser.Game {
  return new Phaser.Game({
    parent,
    width: WIDTH,
    height: HEIGHT,
    pixelArt: true,
    backgroundColor: '#1b2433',
    // Keys are handled in app/actions.ts, so Phaser never takes them from a text box.
    input: { keyboard: false },
    audio: { noAudio: true },
    physics: { default: 'arcade' },
    scale: { mode: Phaser.Scale.FIT },
    scene: new RoomScene(session),
  });
}
