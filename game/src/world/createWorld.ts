import * as Phaser from 'phaser';
import { RoomScene } from './RoomScene';

export function createWorld(parent: HTMLElement): Phaser.Game {
  return new Phaser.Game({
    parent,
    width: 640,
    height: 360,
    pixelArt: true,
    backgroundColor: '#12151c',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [RoomScene],
  });
}
