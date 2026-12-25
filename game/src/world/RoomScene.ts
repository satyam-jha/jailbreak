import * as Phaser from 'phaser';
import rooms from '../../config/rooms.json';

export const TILE = 16;

const COLOURS = { '#': 0x3d4657, '.': 0x8a8577, D: 0xb5763a } as const;
const SEAM = 0x000000;

/** Draws one room from its text grid. Real tiles replace the flat colours in milestone 3. */
export class RoomScene extends Phaser.Scene {
  constructor() {
    super('room');
  }

  create(): void {
    const g = this.add.graphics();
    rooms.cell.layout.forEach((row, y) => {
      [...row].forEach((tile, x) => {
        g.fillStyle(COLOURS[tile as keyof typeof COLOURS]);
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
        g.fillStyle(SEAM, 0.12);
        g.fillRect(x * TILE, y * TILE, TILE, 1);
        g.fillRect(x * TILE, y * TILE, 1, TILE);
      });
    });
    // Tells browser tests that the room has been drawn.
    this.game.canvas.dataset.room = 'cell';
  }
}
