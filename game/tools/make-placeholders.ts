/**
 * Draws every placeholder image and writes the asset manifest.
 *
 *   npm run placeholders
 *
 * Real art replaces a file in public/assets, or points its manifest entry somewhere
 * else. Entries whose source isn't "placeholder" are never overwritten.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { Manifest, ManifestEntry } from '../src/assets.ts';
import { content } from '../src/data.ts';
import { FURNITURE, ROOM_ORDER } from '../src/world/tiles.ts';

const root = join(import.meta.dirname, '../public/assets');
const manifestPath = join(root, 'manifest.json');
const INK = '#1b2433';

type Direction = 'down' | 'left' | 'right' | 'up';
const DIRECTIONS: Direction[] = ['down', 'left', 'right', 'up'];

// --- Characters --------------------------------------------------------------

interface Look {
  body: string;
  skin: string;
  hair: string;
  /** Extra width in pixels. */
  wide?: number;
  /** Drawn over the head. `side` is -1, 0 or 1 for the way they face. */
  extra: (side: number, back: boolean) => string;
}

const box = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const mop = (fill: string) => box(9, 4, 14, 5, fill, 2);

const looks: Record<string, Look> = {
  planner: {
    body: '#e8853a', skin: '#c98d62', hair: '#2b2130',
    extra: (s, back) => mop('#2b2130') + box(8 + s, 7, 3, 4, '#2b2130') + (back ? '' : box(20 + s, 3, 2, 5, '#f3d24a')),
  },
  bruiser: {
    body: '#e8853a', skin: '#e0ab84', hair: '#8a4b2a', wide: 4,
    extra: (s, back) => box(9, 4, 14, 3, '#8a4b2a', 1) + (back ? '' : box(12 + s, 13, 8, 3, '#8a4b2a', 1)),
  },
  talker: {
    body: '#e8853a', skin: '#a86f4b', hair: '#16121c',
    extra: (s) => box(8, 3, 16, 5, '#16121c', 3) + box(s < 0 ? 20 : 8, 6, 4, 9, '#16121c', 2),
  },
  chef: {
    body: '#f1ede2', skin: '#b87a50', hair: '#fff',
    extra: (s, back) =>
      box(9, 0, 14, 5, '#ffffff', 2) + box(10, 4, 12, 3, '#dcd6c8') + (back ? '' : box(12 + s, 12, 8, 2, '#3a2418', 1)),
  },
  professor: {
    body: '#5d7f6b', skin: '#e6bd97', hair: '#d9d9de',
    extra: (s, back) =>
      box(7, 5, 4, 6, '#d9d9de', 2) + box(21, 5, 4, 6, '#d9d9de', 2) +
      (back
        ? box(9, 4, 14, 6, '#d9d9de', 2)
        : `<g fill="none" stroke="${INK}"><rect x="${11.5 + s * 2}" y="8.5" width="4" height="4"/><rect x="${16.5 + s * 2}" y="8.5" width="4" height="4"/></g>`),
  },
  granny: {
    body: '#b079c4', skin: '#e9c3a3', hair: '#c9c4d4',
    extra: () => box(12, 0, 8, 5, '#c9c4d4', 3) + box(8, 4, 16, 4, '#c9c4d4', 2) + box(9, 19, 14, 2, '#f4d9ee', 1),
  },
  conspiracy: {
    body: '#4c6fa8', skin: '#ddb08c', hair: '#c4ccd6',
    extra: () =>
      `<path d="M8 7 L16 -1 L24 7 Z" fill="#c4ccd6"/><path d="M16 -1 L24 7 L17 7 Z" fill="#94a0ae"/>` +
      box(7, 6, 18, 2, '#e3e9ef'),
  },
  influencer: {
    body: '#ef5f8c', skin: '#cf9468', hair: '#f3cf57',
    extra: (s, back) =>
      box(8, 3, 16, 5, '#f3cf57', 3) + box(7, 5, 3, 11, '#f3cf57', 1) + box(22, 5, 3, 11, '#f3cf57', 1) +
      (back ? '' : box(s < 0 ? 5 : 23, 17, 4, 6, INK, 1) + box(s < 0 ? 6 : 24, 18, 2, 3, '#8fe0f0')),
  },
  sleeper: {
    body: '#7d8fb3', skin: '#8f5f43', hair: '#3d5a8c',
    extra: (s) =>
      `<path d="M8 7 Q14 -2 ${s < 0 ? 6 : 26} 4 L24 7 Z" fill="#3d5a8c"/>` + box(8, 6, 16, 2, '#f1ede2') +
      box(s < 0 ? 4 : 25, 3, 3, 3, '#f1ede2', 2),
  },
  lawyer: {
    body: '#39404f', skin: '#d9a57c', hair: '#5b3a24',
    extra: (_s, back) => mop('#5b3a24') + (back ? '' : box(14, 16, 4, 4, '#f1ede2') + box(15, 17, 2, 6, '#d8433b')),
  },
  muscle: {
    body: '#d8b23c', skin: '#75492f', hair: '#1a1412', wide: 6,
    extra: () => box(9, 4, 14, 2, '#d8433b') + box(10, 3, 12, 2, '#1a1412', 1),
  },
};

function person(id: string, facing: Direction, step: number, initial: string | null): string {
  const look = looks[id];
  if (!look) throw new Error(`No placeholder look for ${id}`);
  const side = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
  const back = facing === 'up';
  const wide = look.wide ?? 0;
  const x = 9 - wide / 2;
  const w = 14 + wide;
  const lift = step % 2 === 1 ? -1 : 0;
  const leg = [0, -2, 0, 2][step] ?? 0;
  const sleepy = id === 'sleeper';

  const eyes = back
    ? ''
    : box(13 + side * 3, sleepy ? 11 : 10, 2, sleepy ? 1 : 2, INK) + box(17 + side * 3, sleepy ? 11 : 10, 2, sleepy ? 1 : 2, INK);
  const letter = initial && !back
    ? `<text x="16" y="25" font-family="Arial" font-weight="bold" font-size="7" text-anchor="middle" fill="${INK}">${initial}</text>`
    : '';
  const stripes = box(x, 18, w, 1, 'rgba(27,36,51,.28)') + box(x, 26, w, 1, 'rgba(27,36,51,.28)');
  return `
    <ellipse cx="16" cy="30" rx="${8 + wide / 2}" ry="2" fill="rgba(0,0,0,.28)"/>
    ${box(11 - wide / 4, 26 + Math.min(0, leg), 4, 4, INK)}${box(17 + wide / 4, 26 - Math.max(0, leg), 4, 4, INK)}
    <g transform="translate(0 ${lift})">
      ${box(x - 1, 15, w + 2, 13, INK, 4)}${box(x, 16, w, 11, look.body, 3)}${stripes}
      ${box(8, 4, 16, 13, INK, 5)}${box(9, 5, 14, 11, look.skin, 4)}
      ${eyes}${look.extra(side, back)}${letter}
    </g>`;
}

const svg = (width: number, height: number, viewBox: string, body: string, crisp = true) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}"${
    crisp ? ' shape-rendering="crispEdges"' : ''
  }>${body}</svg>`;

/** Rows: idle down, left, right, up, then walk down, left, right, up. Four frames each. */
function sheet(id: string, initial: string): string {
  let body = '';
  [0, 1].forEach((walking) =>
    DIRECTIONS.forEach((facing, row) => {
      for (let frame = 0; frame < 4; frame++) {
        // Idle breathes slowly; walking bobs and swings the legs.
        const step = walking ? frame : 0;
        const breathe = !walking && frame === 2 ? 1 : 0;
        const y = (walking * 4 + row) * 32;
        body += `<svg x="${frame * 32}" y="${y}" width="32" height="32"><g transform="translate(0 ${breathe})">${person(id, facing, step, initial)}</g></svg>`;
      }
    }),
  );
  return svg(128, 256, '0 0 128 256', body);
}

function portrait(id: string): string {
  const smile = id === 'sleeper' ? box(15, 13.5, 2, 1.5, INK, 1) : box(14, 13.5, 4, 1, INK, 0.5);
  return svg(96, 96, '4 -2 24 24', person(id, 'down', 0, null) + smile, false);
}

// --- Icons -------------------------------------------------------------------

const face = (fill: string, eyes: string, mouth: string) =>
  svg(16, 16, '0 0 16 16', `<circle cx="8" cy="8" r="7.5" fill="${INK}"/><circle cx="8" cy="8" r="6.5" fill="${fill}"/><g fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round">${eyes}${mouth}</g>`, false);
const dots = '<path d="M5.5 6v1M10.5 6v1"/>';
const moods: Record<string, string> = {
  happy: face('#ffd23f', dots, '<path d="M5 9.5q3 3.2 6 0"/>'),
  angry: face('#ff6b57', '<path d="M4.5 5l2.5 1.5M11.5 5L9 6.5"/>', '<path d="M5.5 11q2.5-2 5 0"/>'),
  suspicious: face('#a5d36b', '<path d="M4.5 6.5h2.5M9 6.5h2.5"/>', '<path d="M6 10.5h4.5"/>'),
  scared: face('#9ad8f0', '<circle cx="5.5" cy="6.5" r="1.2"/><circle cx="10.5" cy="6.5" r="1.2"/>', '<circle cx="8" cy="11" r="1"/>'),
  smug: face('#f7a94b', '<path d="M4.5 6h2.5M9 6h2.5"/>', '<path d="M6 10.5q3 .6 4.5-1.5"/>'),
  sleepy: face('#b9b4e6', '<path d="M4.5 7q1 1 2 0M9.5 7q1 1 2 0"/>', '<path d="M7 11h2"/>'),
};

const icon = (body: string) =>
  svg(32, 32, '0 0 32 32', `<g stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</g>`, false);
const powerups: Record<string, string> = {
  lucky_sock: icon('<path d="M11 4h9v13l-2 4 6 3v4H14q-5 0-5-5z" fill="#6cc27a"/><path d="M11 9h9" fill="none"/>'),
  extra_pudding: icon('<path d="M5 24h22l-2 4H7z" fill="#e9eef0"/><path d="M8 24l3-12h10l3 12z" fill="#f2c14e"/><path d="M10 13h12l-1-4H11z" fill="#8a4b2a"/>'),
  protein_soap: icon('<rect x="5" y="13" width="22" height="13" rx="5" fill="#8fd3e8"/><circle cx="11" cy="8" r="3" fill="#fff"/><circle cx="20" cy="6" r="2" fill="#fff"/>'),
  stolen_crossword: icon('<rect x="5" y="5" width="22" height="22" fill="#fff"/><path d="M5 12h22M5 20h22M12 5v22M20 5v22"/><path d="M12 12h8v8h-8z" fill="#1b2433"/>'),
  quiet_slippers: icon('<path d="M4 20q0-8 8-8 3 0 4 5l1 7H4z" fill="#b079c4"/><path d="M17 24q0-8 7-8 5 0 5 8z" fill="#d3a8e2"/>'),
  fake_moustache: icon('<path d="M16 14q-5-5-9 1-2 3-5 1 2 8 9 6 4-1 5-4 1 3 5 4 7 2 9-6-3 2-5-1-4-6-9-1z" fill="#5b3a24"/>'),
  friendship_bracelet: icon('<circle cx="16" cy="16" r="10" fill="none" stroke-width="6"/><circle cx="16" cy="16" r="10" fill="none" stroke="#ef5f8c" stroke-width="3" stroke-dasharray="5 6"/>'),
  master_spoon: icon('<path d="M14 15h4l1 13h-6z" fill="#c4ccd6"/><ellipse cx="16" cy="9" rx="6" ry="7" fill="#e3e9ef"/>'),
  golden_shoes: icon('<path d="M4 12h8l5 6 10 2v6H4z" fill="#ffd23f"/><path d="M4 23h23" fill="none"/>'),
  energy_drink: icon('<rect x="9" y="5" width="14" height="23" rx="2" fill="#7bd650"/><path d="M17 9l-5 8h4l-1 7 5-9h-4z" fill="#ffd23f"/>'),
  guards_radio: icon('<rect x="9" y="10" width="14" height="18" rx="2" fill="#4a5568"/><path d="M12 10V3" fill="none"/><rect x="12" y="13" width="8" height="4" fill="#7bd650"/><circle cx="16" cy="23" r="2.5" fill="#c4ccd6"/>'),
  truth_serum: icon('<path d="M13 4h6v8l6 13q1 3-2 3H9q-3 0-2-3l6-13z" fill="#e3e9ef"/><path d="M10 20h12l3 6q0 2-2 2H9q-2 0-2-2z" fill="#ef5f8c"/>'),
};

// --- Tiles -------------------------------------------------------------------

/** One row per room: floor, other floor, wall top, wall face, door. */
const palettes: Record<string, [string, string, string, string]> = {
  cell: ['#8d9a94', '#87948e', '#3c4a57', '#566878'],
  canteen: ['#cfc49a', '#b8d0b0', '#5a3f3a', '#8c5a48'],
  laundry: ['#a9c7d1', '#9dbcc7', '#2f5560', '#47808c'],
  dog: ['#a99a72', '#9f9069', '#4c4a35', '#726d4a'],
  cameras: ['#7d7f96', '#75778d', '#2c2d44', '#45476a'],
  office: ['#a2624a', '#985a43', '#3f2c24', '#6b4a35'],
  gate: ['#8b8f96', '#83878e', '#35383f', '#565b66'],
};
const roomRow = ([floor, other, top, front]: [string, string, string, string]) => [
  box(0, 0, 16, 16, floor) + box(0, 15, 16, 1, 'rgba(0,0,0,.08)') + box(15, 0, 1, 16, 'rgba(0,0,0,.08)'),
  box(0, 0, 16, 16, other) + box(0, 15, 16, 1, 'rgba(0,0,0,.08)') + box(15, 0, 1, 16, 'rgba(0,0,0,.08)'),
  box(0, 0, 16, 16, top) + box(0, 0, 16, 1, 'rgba(255,255,255,.08)'),
  box(0, 0, 16, 16, front) + box(0, 7, 16, 1, 'rgba(0,0,0,.22)') + box(5, 0, 1, 7, 'rgba(0,0,0,.22)') + box(11, 8, 1, 7, 'rgba(0,0,0,.22)') + box(0, 14, 16, 2, 'rgba(0,0,0,.35)'),
  box(0, 0, 16, 16, floor) + box(0, 0, 16, 16, 'rgba(255,210,63,.35)') + box(0, 13, 16, 3, '#ffd23f') + box(2, 13, 3, 3, INK) + box(8, 13, 3, 3, INK),
];

/** Furniture sits over the room's floor, so its background is clear. */
const furniture: Record<string, string> = {
  table: box(0, 2, 16, 12, INK) + box(0, 3, 16, 8, '#b98652') + box(0, 3, 16, 2, '#d3a270'),
  bench: box(0, 5, 16, 7, INK) + box(0, 6, 16, 4, '#8a6240'),
  bedHead: box(0, 1, 16, 15, INK) + box(1, 2, 14, 14, '#5d7f9b') + box(2, 3, 12, 6, '#f1ede2', 2),
  bedFoot: box(0, 0, 16, 14, INK) + box(1, 0, 14, 12, '#5d7f9b') + box(1, 3, 14, 2, '#7ea0ba'),
  crate: box(0, 0, 16, 16, INK) + box(1, 1, 14, 14, '#a9783f') + box(1, 7, 14, 2, '#7d5528') + box(7, 1, 2, 14, '#7d5528'),
  washer: box(0, 0, 16, 16, INK) + box(1, 1, 14, 14, '#e9eef0') + `<circle cx="8" cy="9" r="4.5" fill="${INK}"/><circle cx="8" cy="9" r="3.2" fill="#8fd3e8"/>` + box(2, 2, 5, 2, '#d8433b'),
  socks: `<ellipse cx="8" cy="10" rx="8" ry="6" fill="${INK}"/><ellipse cx="8" cy="10" rx="7" ry="5" fill="#d3a8e2"/>` + box(3, 8, 4, 3, '#6cc27a', 1) + box(9, 6, 4, 3, '#ffd23f', 1) + box(8, 11, 4, 3, '#ef5f8c', 1),
  counter: box(0, 0, 16, 16, INK) + box(0, 1, 16, 9, '#c4ccd6') + box(3, 3, 10, 5, '#e8853a', 2) + box(0, 11, 16, 4, '#7c8794'),
  kennel: box(0, 0, 16, 16, INK) + box(1, 1, 14, 14, '#b5452f') + box(4, 6, 8, 9, INK, 3),
  bowl: `<ellipse cx="8" cy="9" rx="6" ry="4" fill="${INK}"/><ellipse cx="8" cy="8" rx="5" ry="3" fill="#d8433b"/><ellipse cx="8" cy="8" rx="3" ry="1.5" fill="#8a4b2a"/>`,
  screen: box(0, 0, 16, 16, INK) + box(1, 1, 14, 10, '#7bd6a0') + box(1, 3, 14, 1, '#4d9f74') + box(1, 7, 14, 1, '#4d9f74') + box(5, 12, 6, 3, '#7c8794'),
  fuses: box(0, 0, 16, 16, INK) + box(1, 1, 14, 14, '#7c8794') + box(3, 3, 4, 4, '#ffd23f') + box(9, 3, 4, 4, '#d8433b') + box(3, 9, 10, 2, INK),
  desk: box(0, 1, 16, 14, INK) + box(0, 2, 16, 9, '#6d3f27') + box(3, 4, 6, 5, '#f1ede2') + box(11, 4, 2, 4, '#ffd23f'),
  plant: box(4, 9, 8, 7, INK) + box(5, 10, 6, 5, '#b5532f') + `<circle cx="8" cy="6" r="5.5" fill="${INK}"/><circle cx="8" cy="6" r="4.5" fill="#6cc27a"/>`,
  shelf: box(0, 0, 16, 16, INK) + box(1, 1, 14, 6, '#7d5528') + box(1, 9, 14, 6, '#7d5528') + box(2, 2, 3, 5, '#d8433b') + box(6, 2, 2, 5, '#5d7f9b') + box(9, 10, 4, 5, '#6cc27a'),
  vanLeft: box(0, 1, 16, 14, INK) + box(1, 2, 15, 10, '#f1ede2') + box(3, 4, 13, 3, '#e8853a') + box(3, 12, 5, 4, INK, 2),
  vanRight: box(0, 1, 15, 14, INK) + box(0, 2, 14, 10, '#f1ede2') + box(8, 3, 5, 5, '#8fd3e8') + box(7, 12, 5, 4, INK, 2),
  lorryLeft: box(0, 0, 16, 15, INK) + box(1, 1, 15, 11, '#5f9b55') + box(4, 3, 2, 7, '#477a3f') + box(10, 3, 2, 7, '#477a3f') + box(3, 12, 5, 4, INK, 2),
  lorryRight: box(0, 1, 15, 14, INK) + box(0, 2, 14, 10, '#7bbf6e') + box(7, 3, 6, 5, '#8fd3e8') + box(7, 12, 5, 4, INK, 2),
  bars: box(0, 0, 16, 3, INK) + [1, 5, 9, 13].map((x) => box(x, 0, 2, 16, INK)).join('') + box(0, 12, 16, 2, INK),
};

function tileset(): string {
  let body = '';
  ROOM_ORDER.forEach((room, row) =>
    roomRow(palettes[room]!).forEach((tile, column) => {
      body += `<svg x="${column * 16}" y="${row * 16}" width="16" height="16">${tile}</svg>`;
    }),
  );
  FURNITURE.forEach((name, i) => {
    const [column, row] = [i % 5, 7 + Math.floor(i / 5)];
    body += `<svg x="${column * 16}" y="${row * 16}" width="16" height="16">${furniture[name]}</svg>`;
  });
  return svg(80, 192, '0 0 80 192', body);
}

const marker = svg(16, 16, '0 0 16 16', box(4, 0, 8, 11, INK, 2) + box(5, 1, 6, 9, '#ffd23f', 1) + box(4, 11, 8, 5, INK, 2) + box(5, 12, 6, 3, '#ffd23f', 1));

// --- Writing -----------------------------------------------------------------

const images: Record<string, { file: string; svg: string; frame?: [number, number] }> = {
  'tiles.rooms': { file: 'tiles/rooms.png', svg: tileset(), frame: [16, 16] },
  'prop.marker': { file: 'tiles/marker.png', svg: marker },
};
for (const { id, short } of [...content.players, ...content.companions]) {
  images[`char.${id}.sheet`] = { file: `characters/${id}.png`, svg: sheet(id, short[0]!), frame: [32, 32] };
  images[`char.${id}.portrait`] = { file: `portraits/${id}.png`, svg: portrait(id) };
}
for (const [id, image] of Object.entries(moods)) images[`mood.${id}`] = { file: `moods/${id}.png`, svg: image };
for (const [id, image] of Object.entries(powerups)) images[`powerup.${id}`] = { file: `powerups/${id}.png`, svg: image };

/** The spec's audio files. They stay empty until jail_audio.zip is added. */
const audio = [
  'music_sneak_loop', 'music_chase_loop', 'sfx_click', 'sfx_pick', 'sfx_powerup',
  'sfx_catch', 'sfx_success', 'sfx_fail', 'sfx_alarm', 'sfx_cell_door',
];

const old: Manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
const manifest: Manifest = {};
let drawn = 0;
for (const [id, image] of Object.entries(images)) {
  const existing = old[id];
  if (existing && existing.source !== 'placeholder') {
    manifest[id] = existing;
    continue;
  }
  const path = join(root, image.file);
  mkdirSync(dirname(path), { recursive: true });
  await sharp(Buffer.from(image.svg)).png().toFile(path);
  const entry: ManifestEntry = { file: image.file, source: 'placeholder', licence: 'own work' };
  if (image.frame) entry.frame = image.frame;
  manifest[id] = entry;
  drawn += 1;
}
for (const id of audio) manifest[id] = old[id] ?? { file: null, source: 'missing', licence: '' };

/** The desktop app's icon: the planner behind bars. Delete it to have it drawn again. */
const iconPath = join(import.meta.dirname, '../../desktop/build/icon.png');
if (!existsSync(iconPath)) {
  const face = await sharp(Buffer.from(portrait('planner'))).resize(704, 704, { kernel: 'nearest' }).png().toBuffer();
  const back = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${box(100, 100, 824, 824, '#5fa3ad', 180)}</svg>`;
  const bars = [232, 416, 600, 784].map((x) => box(x - 24, 100, 48, 824, INK)).join('');
  const front = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${bars}</svg>`;
  mkdirSync(dirname(iconPath), { recursive: true });
  await sharp(Buffer.from(back))
    .composite([{ input: face, left: 160, top: 200 }, { input: Buffer.from(front) }])
    .png()
    .toFile(iconPath);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Drew ${drawn} placeholder images`);
