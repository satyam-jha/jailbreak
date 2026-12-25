import rooms from '../../config/rooms.json' with { type: 'json' };

export const TILE = 16;
export const COLUMNS = 28;
export const ROWS = 22;

/** Rows of the tileset: each room has its own floor, walls and door. */
export const ROOM_ORDER = ['cell', 'canteen', 'laundry', 'dog', 'cameras', 'office', 'gate'];
export const TILES_PER_ROW = 5;

/** Furniture tiles, in tileset order, after the room rows. */
export const FURNITURE = [
  'table', 'bench', 'bedHead', 'bedFoot', 'crate',
  'washer', 'socks', 'counter', 'kennel', 'bowl',
  'screen', 'fuses', 'desk', 'plant', 'shelf',
  'vanLeft', 'vanRight', 'lorryLeft', 'lorryRight', 'bars',
];

const WALL_TOP = '#';
const WALL_FACE = '=';
const DOOR = 'D';
const MARKER = 'M';

export interface Tile {
  x: number;
  y: number;
}

export interface Room {
  /** Tileset numbers for the floor and walls. */
  ground: number[][];
  /** Tileset numbers for furniture, or -1. */
  furniture: number[][];
  marker: Tile;
  door: Tile;
  isSolid(tile: Tile): boolean;
  /** Free floor where a companion may stop: not solid, and not in or beside a doorway. */
  canStop(tile: Tile): boolean;
}

export const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
export const centre = (tile: Tile) => ({ x: (tile.x + 0.5) * TILE, y: (tile.y + 0.5) * TILE });
export const tileAt = (x: number, y: number): Tile => ({ x: Math.floor(x / TILE), y: Math.floor(y / TILE) });

export function loadRoom(id: string): Room {
  const layout = (rooms.rooms as Record<string, string[]>)[id];
  const palette = ROOM_ORDER.indexOf(id) * TILES_PER_ROW;
  if (!layout || palette < 0) throw new Error(`Unknown room "${id}"`);
  const legend = rooms.legend as Record<string, string>;

  const symbol = ({ x, y }: Tile) => layout[y]?.[x] ?? WALL_TOP;
  const find = (wanted: string): Tile => {
    const y = layout.findIndex((row) => row.includes(wanted));
    if (y < 0) throw new Error(`Room "${id}" has no "${wanted}"`);
    return { x: layout[y]!.indexOf(wanted), y };
  };
  const isSolid = (tile: Tile) => {
    const s = symbol(tile);
    return s === WALL_TOP || s === WALL_FACE || s in legend;
  };
  const grid = (number: (s: string, x: number, y: number) => number) =>
    layout.map((row, y) => [...row].map((s, x) => number(s, x, y)));

  return {
    ground: grid((s, x, y) => {
      if (s === WALL_TOP) return palette + 2;
      if (s === WALL_FACE) return palette + 3;
      if (s === DOOR) return palette + 4;
      return palette + ((x + y) % 2);
    }),
    furniture: grid((s) => {
      const name = legend[s];
      if (!name) return -1;
      return ROOM_ORDER.length * TILES_PER_ROW + FURNITURE.indexOf(name);
    }),
    marker: find(MARKER),
    door: find(DOOR),
    isSolid,
    canStop: (tile) =>
      !isSolid(tile) &&
      symbol(tile) !== MARKER &&
      ![-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => symbol({ x: tile.x + dx, y: tile.y + dy }) === DOOR)),
  };
}

/** Where everyone stands for the huddle, as steps from the marker. */
const HUDDLE = { player: { x: 0, y: 3 }, crew: [{ x: -6, y: 1 }, { x: -3, y: -1 }, { x: 3, y: -1 }, { x: 6, y: 1 }] };

export function huddleSpots(room: Room): { player: Tile; crew: Tile[] } {
  const from = ({ x, y }: Tile) => ({ x: room.marker.x + x, y: room.marker.y + y });
  return { player: from(HUDDLE.player), crew: HUDDLE.crew.map(from) };
}

/** Shortest walk between two tiles, without the first one. Null if there is no way through. */
export function findPath(room: Room, from: Tile, to: Tile): Tile[] | null {
  if (room.isSolid(to)) return null;
  const key = ({ x, y }: Tile) => y * COLUMNS + x;
  const cameFrom = new Map<number, Tile | null>([[key(from), null]]);
  const queue = [from];
  for (const tile of queue) {
    if (same(tile, to)) {
      const path: Tile[] = [];
      for (let step: Tile | null = tile; step && !same(step, from); step = cameFrom.get(key(step)) ?? null) path.unshift(step);
      return path;
    }
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const next = { x: tile.x + dx, y: tile.y + dy };
      if (room.isSolid(next) || cameFrom.has(key(next))) continue;
      cameFrom.set(key(next), tile);
      queue.push(next);
    }
  }
  return null;
}

/** The free tile nearest to `to`, skipping any in `taken`. */
export function nearestStop(room: Room, to: Tile, taken: Tile[]): Tile | null {
  let best: { tile: Tile; distance: number } | null = null;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLUMNS; x++) {
      const tile = { x, y };
      const distance = Math.hypot(x - to.x, y - to.y);
      if (best && distance >= best.distance) continue;
      if (!room.canStop(tile) || taken.some((other) => same(other, tile))) continue;
      best = { tile, distance };
    }
  }
  return best?.tile ?? null;
}
