import * as Phaser from 'phaser';
import feel from '../../config/feel.json' with { type: 'json' };
import { isHeld } from '../app/actions.ts';
import { anchors } from '../app/anchors.ts';
import type { Session, View } from '../app/session.ts';
import { MARKER } from '../app/session.ts';
import { assetFrame, assetIds, assetUrl, warnMissing } from '../assets.ts';
import type { Room, Tile } from './tiles.ts';
import { centre, huddleSpots, loadRoom, nearestStop, TILE, tileAt } from './tiles.ts';
import { tilesApart, Walker } from './walker.ts';

export const WIDTH = 640;
export const HEIGHT = 360;
/** Rooms are 352 px tall, so centre them. */
const TOP = 4;
const HEAD = 24;
const DIRECTIONS = ['down', 'left', 'right', 'up'] as const;
type Direction = (typeof DIRECTIONS)[number];

interface Actor {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
  facing: Direction;
  walker: Walker | null;
}

const PLAYER = 'player';

/** Draws the current room and everyone in it. Reads the session; changes only what's nearby. */
export class RoomScene extends Phaser.Scene {
  readonly #session: Session;
  #shown = '';
  #room: Room | null = null;
  #map: Phaser.Tilemaps.Tilemap | null = null;
  #marker: Phaser.GameObjects.Image | null = null;
  #actors: Actor[] = [];
  #gathered = false;

  constructor(session: Session) {
    super('room');
    this.#session = session;
  }

  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => warnMissing(String(file.key)));
    for (const id of assetIds()) {
      if (!/^(char\..*\.sheet|tiles\.|prop\.)/.test(id)) continue;
      const url = assetUrl(id);
      if (!url) continue;
      const frame = assetFrame(id);
      if (frame) this.load.spritesheet(id, url, { frameWidth: frame[0], frameHeight: frame[1] });
      else this.load.image(id, url);
    }
  }

  create(): void {
    this.cameras.main.setScroll(0, -TOP);
    if (!this.textures.exists('tiles.rooms')) this.#plainTexture('tiles.rooms', 5, 12, TILE, '#7c8794', '');
    if (!this.textures.exists('prop.marker')) this.#plainTexture('prop.marker', 1, 1, TILE, '#ffd23f', '!');
  }

  update(time: number, delta: number): void {
    const { view } = this.#session;
    this.#syncRoom(view);
    if (!this.#room || this.#actors.length === 0) return;

    const free = view.run?.phase === 'room';
    if (!free && !this.#gathered) this.#gather();
    this.#movePlayer(delta, free);
    this.#moveCrew(delta, view);
    this.#marker?.setY(centre(this.#room.marker).y - 4 + Math.sin(time / 220) * 2).setVisible(free);

    const speaker = view.speaking?.speaker ?? view.chatter?.id;
    for (const actor of this.#actors) {
      const { id, sprite } = actor;
      sprite.setDepth(sprite.y);
      // Whoever is talking bounces.
      sprite.setOrigin(0.5, 0.85 + (id === speaker ? Math.abs(Math.sin(time / 110)) * 0.12 : 0));
      anchors.set(id, { x: sprite.x / WIDTH, y: (sprite.y - HEAD + TOP) / HEIGHT });
    }
    const markerAt = centre(this.#room.marker);
    anchors.set(MARKER, { x: markerAt.x / WIDTH, y: (markerAt.y - 14 + TOP) / HEIGHT });
    if (free) this.#session.setNearby(this.#findNearby());

    const { sprite } = this.#actors.find((actor) => actor.id === PLAYER)!;
    this.game.canvas.dataset.player = `${Math.round(sprite.x)},${Math.round(sprite.y)}`;
  }

  // --- Building a room -------------------------------------------------------

  #syncRoom({ run }: View): void {
    const inRoom = run !== null && run.phase !== 'pickPlayer' && run.phase !== 'draft';
    const id = inRoom ? run.taskIds[run.taskIndex]! : 'cell';
    const key = inRoom ? `${run.seed}/${run.taskIndex}/${run.crew.join()}` : 'title';
    if (key === this.#shown) return;
    this.#shown = key;

    this.#map?.destroy();
    this.#marker?.destroy();
    for (const { sprite } of this.#actors) sprite.destroy();
    this.physics.world.colliders.destroy();
    anchors.clear();
    this.#actors = [];
    this.#gathered = false;

    const room = loadRoom(id);
    this.#room = room;
    this.#map = this.make.tilemap({ data: room.ground, tileWidth: TILE, tileHeight: TILE });
    const tiles = this.#map.addTilesetImage('tiles.rooms', 'tiles.rooms', TILE, TILE)!;
    this.#map.createLayer(0, tiles, 0, 0)!.setDepth(-2);
    const furniture = this.#map.createBlankLayer('furniture', tiles)!.setDepth(-1);
    room.furniture.forEach((row, y) => row.forEach((tile, x) => tile >= 0 && furniture.putTileAt(tile, x, y)));

    const { x, y } = centre(room.marker);
    this.#marker = this.add.image(x, y, 'prop.marker').setDepth(y).setVisible(false);
    if (inRoom) this.#addActors(room, run.playerId!, run.crew);
    // Browser tests read these two to see which room is drawn and where the player is.
    this.game.canvas.dataset.room = id;
  }

  #addActors(room: Room, playerId: string, crew: string[]): void {
    const player = this.#addActor(PLAYER, playerId, { x: room.door.x, y: room.door.y - 1 });
    player.facing = 'up';
    player.sprite.setSize(10, 7).setOffset(11, 23);

    // Invisible blocks for walls and furniture, joined into rows so edges don't catch.
    const walls = this.physics.add.staticGroup();
    room.ground.forEach((row, y) => {
      let start = -1;
      for (let x = 0; x <= row.length; x++) {
        const solid = x < row.length && room.isSolid({ x, y });
        if (solid && start < 0) start = x;
        if (!solid && start >= 0) {
          const width = (x - start) * TILE;
          const wall = this.add.zone(start * TILE + width / 2, (y + 0.5) * TILE, width, TILE);
          walls.add(wall);
          start = -1;
        }
      }
    });
    // The doorway leads out of the room, so close it behind them.
    walls.add(this.add.zone((room.door.x + 1) * TILE, (room.door.y + 1) * TILE, TILE * 2, TILE));
    this.physics.add.collider(player.sprite, walls);

    const taken: Tile[] = [];
    for (const id of crew) {
      const start = nearestStop(room, { x: room.door.x, y: room.door.y - 3 }, [...taken, { x: room.door.x, y: room.door.y - 3 }]);
      if (!start) throw new Error('No space for the crew');
      taken.push(start);
      const actor = this.#addActor(id, id, start);
      actor.walker = new Walker(room, start, feel.companion);
    }
  }

  #addActor(id: string, characterId: string, tile: Tile): Actor {
    const texture = `char.${characterId}.sheet`;
    if (!this.textures.exists(texture)) {
      warnMissing(texture);
      this.#plainTexture(texture, 4, 8, 32, '#e8853a', characterId[0]!.toUpperCase());
    }
    DIRECTIONS.forEach((direction, row) => {
      for (const [name, offset, frameRate] of [['idle', 0, 3], ['walk', 4, 9]] as const) {
        const key = `${characterId}-${name}-${direction}`;
        if (this.anims.exists(key)) continue;
        const start = (row + offset) * 4;
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(texture, { start, end: start + 3 }),
          frameRate,
          repeat: -1,
        });
      }
    });
    const { x, y } = centre(tile);
    const sprite = this.physics.add.sprite(x, y, texture).setName(characterId);
    const actor: Actor = { id, sprite, facing: 'down', walker: null };
    this.#actors.push(actor);
    return actor;
  }

  /** A stand-in for a missing image: one plain labelled shape per frame. */
  #plainTexture(key: string, columns: number, rows: number, size: number, colour: string, label: string): void {
    const texture = this.textures.createCanvas(key, columns * size, rows * size)!;
    const g = texture.getContext();
    g.font = `bold ${size / 2}px sans-serif`;
    g.textAlign = 'center';
    for (let frame = 0; frame < columns * rows; frame++) {
      const [x, y] = [(frame % columns) * size, Math.floor(frame / columns) * size];
      g.fillStyle = colour;
      g.fillRect(x + size * 0.2, y + size * 0.1, size * 0.6, size * 0.85);
      g.fillStyle = '#1b2433';
      g.fillText(label, x + size / 2, y + size * 0.7);
      texture.add(frame, 0, x, y, size, size);
    }
    texture.refresh();
  }

  // --- Moving ----------------------------------------------------------------

  #gather(): void {
    this.#gathered = true;
    const spots = huddleSpots(this.#room!);
    const crew = this.#actors.filter((actor) => actor.id !== PLAYER);
    // Left-most person takes the left-most place, so nobody crosses over.
    crew.sort((a, b) => a.sprite.x - b.sprite.x).forEach((actor, i) => actor.walker?.sendTo(spots.crew[i]!));
    const player = this.#actors.find((actor) => actor.id === PLAYER)!;
    player.sprite.setVelocity(0, 0);
    player.walker = new Walker(this.#room!, tileAt(player.sprite.x, player.sprite.y), feel.companion);
    player.walker.x = player.sprite.x;
    player.walker.y = player.sprite.y;
    player.walker.sendTo(spots.player);
  }

  #movePlayer(delta: number, free: boolean): void {
    const player = this.#actors.find((actor) => actor.id === PLAYER)!;
    if (!free) {
      this.#follow(player, delta, []);
      return;
    }
    const x = Number(isHeld('move_right')) - Number(isHeld('move_left'));
    const y = Number(isHeld('move_down')) - Number(isHeld('move_up'));
    const velocity = new Phaser.Math.Vector2(x, y).normalize().scale(feel.player.speed);
    player.sprite.setVelocity(velocity.x, velocity.y);
    this.#animate(player, x, y);
  }

  #moveCrew(delta: number, view: View): void {
    const crew = this.#actors.filter((actor) => actor.id !== PLAYER);
    for (const actor of crew) {
      const taken = crew.filter((other) => other !== actor).map((other) => other.walker!.target);
      if (view.chatter?.id === actor.id) {
        actor.walker!.hold(400);
        const { sprite } = this.#actors.find((other) => other.id === PLAYER)!;
        this.#animate(actor, 0, 0, this.#towards(actor, sprite));
        continue;
      }
      this.#follow(actor, delta, taken);
    }
  }

  #follow(actor: Actor, delta: number, taken: Tile[]): void {
    const walker = actor.walker!;
    const { sprite } = this.#actors.find((other) => other.id === PLAYER)!;
    walker.update(Math.min(delta, 100), sprite, taken);
    actor.sprite.setPosition(walker.x, walker.y);
    const atHuddle = this.#gathered && walker.arrived;
    this.#animate(actor, walker.dx, walker.dy, atHuddle ? this.#towards(actor, centre(this.#room!.marker)) : undefined);
  }

  #towards(actor: Actor, target: { x: number; y: number }): Direction {
    const [dx, dy] = [target.x - actor.sprite.x, target.y - actor.sprite.y];
    // Companions look sideways or down at the group, so their faces stay visible.
    if (Math.abs(dx) > 8) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }

  #animate(actor: Actor, dx: number, dy: number, facing?: Direction): void {
    const moving = Math.hypot(dx, dy) > 0.01;
    if (facing) actor.facing = facing;
    else if (moving) actor.facing = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    actor.sprite.play(`${actor.sprite.name}-${moving ? 'walk' : 'idle'}-${actor.facing}`, true);
  }

  /** The marker wins when it's in reach, so a companion standing by can't block the huddle. */
  #findNearby(): string | null {
    const { sprite: player } = this.#actors.find((actor) => actor.id === PLAYER)!;
    if (tilesApart(player, centre(this.#room!.marker)) <= feel.interactTiles) return MARKER;
    const [closest] = this.#actors
      .filter(({ id }) => id !== PLAYER)
      .map(({ id, sprite }) => ({ id, distance: tilesApart(player, sprite) }))
      .filter(({ distance }) => distance <= feel.interactTiles)
      .sort((a, b) => a.distance - b.distance);
    return closest?.id ?? null;
  }
}
