import { describe, expect, it } from 'vitest';
import feel from '../../config/feel.json' with { type: 'json' };
import { createRng } from '../../src/core/rng.ts';
import { content } from '../../src/data.ts';
import type { Room, Tile } from '../../src/world/tiles.ts';
import {
  centre, COLUMNS, findPath, huddleSpots, loadRoom, nearestStop, ROOM_ORDER, ROWS, same,
} from '../../src/world/tiles.ts';
import { tilesApart, Walker } from '../../src/world/walker.ts';

const tasks = [...content.tasks, content.finalTask];

describe.each(tasks)('room for "$name"', ({ id }) => {
  const room = loadRoom(id);

  it('is complete and fully reachable', () => {
    expect(ROOM_ORDER).toContain(id);
    expect(room.ground).toHaveLength(ROWS);
    for (const row of room.ground) expect(row).toHaveLength(COLUMNS);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLUMNS; x++) {
        if (!room.isSolid({ x, y })) expect(findPath(room, room.door, { x, y }), `${x},${y}`).not.toBeNull();
      }
    }
  });

  it('has a straight, clear walk from the door to the marker', () => {
    expect(room.marker.x).toBe(room.door.x);
    for (let y = room.marker.y; y <= room.door.y; y++) expect(room.isSolid({ x: room.door.x, y })).toBe(false);
  });

  it('has room for the huddle', () => {
    const { player, crew } = huddleSpots(room);
    for (const spot of [player, ...crew]) expect(room.canStop(spot)).toBe(true);
  });
});

describe('Walker', () => {
  const stroll = (room: Room, seconds: number, player: Tile, start: Tile, seed = 1) => {
    const walker = new Walker(room, start, feel.companion, createRng(seed)('mock').next);
    const visited: { x: number; y: number }[] = [];
    for (let ms = 0; ms < seconds * 1000; ms += 16) {
      walker.update(16, centre(player), []);
      visited.push({ x: walker.x, y: walker.y });
    }
    return { walker, visited };
  };

  it('never enters walls or furniture, and never stops by a door', () => {
    for (const id of ROOM_ORDER) {
      const room = loadRoom(id);
      const walker = new Walker(room, { x: 11, y: 18 }, feel.companion, createRng(3)('mock').next);
      for (let ms = 0; ms < 60_000; ms += 16) {
        // The player stands right in the doorway, the most tempting place to crowd.
        walker.update(16, centre(room.door), []);
        expect(room.isSolid(walker.tile)).toBe(false);
        if (walker.dx === 0 && walker.dy === 0) expect(room.canStop(walker.tile)).toBe(true);
      }
    }
  });

  it('keeps moving around near the player', () => {
    const { visited } = stroll(loadRoom('cell'), 60, { x: 13, y: 10 }, { x: 11, y: 10 });
    const tiles = new Set(visited.map((spot) => `${Math.floor(spot.x / 16)},${Math.floor(spot.y / 16)}`));
    expect(tiles.size).toBeGreaterThan(8);
  });

  it('catches up when left behind', () => {
    const player = { x: 3, y: 18 };
    const { walker } = stroll(loadRoom('cell'), 12, player, { x: 24, y: 6 });
    expect(tilesApart(walker, centre(player))).toBeLessThan(feel.companion.followTiles + 1);
  });

  it('stands still when spoken to', () => {
    const room = loadRoom('cell');
    const walker = new Walker(room, { x: 11, y: 10 }, feel.companion, createRng(1)('mock').next);
    for (let i = 0; i < 300; i++) walker.update(16, centre({ x: 13, y: 10 }), []);
    walker.hold(2000);
    const { x, y } = walker;
    for (let ms = 0; ms < 1900; ms += 16) walker.update(16, centre({ x: 13, y: 10 }), []);
    expect({ x: walker.x, y: walker.y }).toEqual({ x, y });
  });

  it('walks to its huddle spot and stays', () => {
    const room = loadRoom('office');
    const spot = huddleSpots(room).crew[0]!;
    const walker = new Walker(room, { x: 17, y: 18 }, feel.companion);
    walker.sendTo(spot);
    for (let ms = 0; ms < 10_000; ms += 16) walker.update(16, centre(room.door), []);
    expect(same(walker.tile, spot)).toBe(true);
    expect(walker.arrived).toBe(true);
  });

  it('moves next to the player after 2 seconds of being stuck', () => {
    const open = loadRoom('cell');
    const cage = { x: 24, y: 18 };
    // The same room with walls all around one tile.
    const room: Room = {
      ...open,
      isSolid: (tile) => open.isSolid(tile) || (Math.max(Math.abs(tile.x - cage.x), Math.abs(tile.y - cage.y)) === 1),
    };
    const player = { x: 10, y: 10 };
    const walker = new Walker(room, cage, feel.companion, () => 0);
    let ms = 0;
    while (tilesApart(walker, centre(cage)) < 1 && ms < 10_000) {
      walker.update(16, centre(player), []);
      ms += 16;
    }
    expect(ms).toBeGreaterThanOrEqual(2000);
    expect(ms).toBeLessThan(2500);
    expect(tilesApart(walker, centre(player))).toBeLessThan(2);
  });
});

it('nearestStop avoids taken tiles', () => {
  const room = loadRoom('cell');
  const first = nearestStop(room, { x: 10, y: 10 }, [])!;
  const second = nearestStop(room, { x: 10, y: 10 }, [first])!;
  expect(first).toEqual({ x: 10, y: 10 });
  expect(same(first, second)).toBe(false);
});
