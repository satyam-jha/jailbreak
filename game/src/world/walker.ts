import type { Room, Tile } from './tiles.ts';
import { centre, findPath, nearestStop, TILE, tileAt } from './tiles.ts';

export interface WalkerFeel {
  speed: number;
  hurrySpeed: number;
  wanderTiles: number;
  followTiles: number;
  pauseMinMs: number;
  pauseMaxMs: number;
  stuckMs: number;
}

/**
 * One companion's legs. They stroll near the player, catch up when left behind, and
 * stand still when spoken to. Pure logic, so it can be tested without Phaser.
 *
 * Walkers pass through people, so they can never pin the player in a corner.
 */
export class Walker {
  x: number;
  y: number;
  /** Movement during the last update, for picking an animation. */
  dx = 0;
  dy = 0;
  /** Where this walker is or is heading, so others choose a different spot. */
  target: Tile;

  readonly #room: Room;
  readonly #feel: WalkerFeel;
  readonly #random: () => number;
  #path: Tile[] = [];
  #pauseMs: number;
  #stuckMs = 0;
  #assigned = false;
  #hurry = false;

  constructor(room: Room, start: Tile, feel: WalkerFeel, random: () => number = Math.random) {
    this.#room = room;
    this.#feel = feel;
    this.#random = random;
    ({ x: this.x, y: this.y } = centre(start));
    this.target = start;
    this.#pauseMs = random() * feel.pauseMaxMs;
  }

  get tile(): Tile {
    return tileAt(this.x, this.y);
  }

  get arrived(): boolean {
    return this.#path.length === 0 && this.tile.x === this.target.x && this.tile.y === this.target.y;
  }

  /** Stand still for a while, for example when spoken to. */
  hold(ms: number): void {
    this.#path = [];
    this.target = this.tile;
    this.#pauseMs = ms;
  }

  /** Go to a set place and stay there. */
  sendTo(tile: Tile): void {
    this.#assigned = true;
    this.#hurry = true;
    this.#go(tile);
  }

  update(ms: number, player: { x: number; y: number }, taken: Tile[]): void {
    const before = { x: this.x, y: this.y };
    if (!this.#assigned) this.#wander(ms, tileAt(player.x, player.y), taken);
    this.#walk((ms / 1000) * (this.#hurry ? this.#feel.hurrySpeed : this.#feel.speed));
    this.dx = this.x - before.x;
    this.dy = this.y - before.y;

    const wantsToMove = !this.arrived && this.#pauseMs <= 0;
    this.#stuckMs = wantsToMove && Math.hypot(this.dx, this.dy) < 0.01 ? this.#stuckMs + ms : 0;
    if (this.#stuckMs >= this.#feel.stuckMs) this.#rescue(player, taken);
  }

  #wander(ms: number, player: Tile, taken: Tile[]): void {
    const { tile } = this;
    const distance = Math.hypot(tile.x - player.x, tile.y - player.y);
    if (this.#pauseMs > 0) {
      this.#pauseMs -= ms;
      return;
    }
    const leftBehind = distance > this.#feel.followTiles;
    const targetDistance = Math.hypot(this.target.x - player.x, this.target.y - player.y);
    if (!this.arrived && !(leftBehind && targetDistance > this.#feel.followTiles)) return;

    this.#hurry = leftBehind;
    const reach = this.#feel.wanderTiles;
    for (let attempt = 0; attempt < 12; attempt++) {
      const spot = {
        x: player.x + Math.round((this.#random() * 2 - 1) * reach),
        y: player.y + Math.round((this.#random() * 2 - 1) * reach),
      };
      // Not on the player's toes, and not where someone else is standing.
      if (Math.hypot(spot.x - player.x, spot.y - player.y) < 1.5) continue;
      if (!this.#room.canStop(spot) || taken.some((other) => other.x === spot.x && other.y === spot.y)) continue;
      this.#go(spot);
      this.#pauseMs = 0;
      return;
    }
    this.#pauseMs = this.#feel.pauseMinMs;
  }

  #go(tile: Tile): void {
    this.target = tile;
    this.#path = findPath(this.#room, this.tile, tile) ?? [];
  }

  #walk(distance: number): void {
    let left = distance;
    while (left > 0 && this.#path.length > 0) {
      const next = centre(this.#path[0]!);
      const gap = Math.hypot(next.x - this.x, next.y - this.y);
      if (gap > left) {
        this.x += ((next.x - this.x) / gap) * left;
        this.y += ((next.y - this.y) / gap) * left;
        return;
      }
      ({ x: this.x, y: this.y } = next);
      left -= gap;
      this.#path.shift();
      if (this.#path.length === 0 && !this.#assigned) {
        const { pauseMinMs, pauseMaxMs } = this.#feel;
        this.#pauseMs = pauseMinMs + this.#random() * (pauseMaxMs - pauseMinMs);
      }
    }
  }

  /** Stuck for too long: appear beside the player, or at the assigned place. */
  #rescue(player: { x: number; y: number }, taken: Tile[]): void {
    const goal = this.#assigned ? this.target : tileAt(player.x, player.y);
    const spot = this.#assigned ? goal : nearestStop(this.#room, goal, [...taken, goal]);
    this.#stuckMs = 0;
    if (!spot) return;
    ({ x: this.x, y: this.y } = centre(spot));
    this.target = spot;
    this.#path = [];
    this.#pauseMs = this.#assigned ? 0 : this.#feel.pauseMinMs;
  }
}

export const tilesApart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) / TILE;
