// Dublin city centre, flattened to rectangles. Pure geometry — rules.js
// imports this, this imports only the room list, and none of it touches the DOM,
// so the whole map is testable in Node.
//
// The plan (north at y=0, all logic on a flat x/y plane — the renderer maps
// y here onto Three.js z and invents the third dimension itself):
//
//     Parnell St ───────────────────────────────
//       Capel │     Henry St ── │O'Connell│ │Marl.│   [Mater]
//        St   │                 │  St     │           [Custom Hse][Garda]
//     ═ north quays ══════════════════════════════════════════
//     ~~~ Liffey ~ Grattan br ~ Ha'penny ~ O'Connell bridge ~~~
//     ═ south quays ══════════════════════════════════════════
//        │Parliament   TEMPLE BAR   │Westmoreland│ [Bank]
//     ── Dame St ─────────────────────────  [ TRINITY COLLEGE ]
//     [Christ Ch.]   │George's│  │Grafton│ ── Nassau St ──
//                                              │Dawson│
//     ─────────────────────────────────  [St Stephen's Green]
//     [Guinness]
//
// East of x = 2600 the river carries on into the Docklands: towers and the
// arena north, the container port beyond them, and a strand with a pier where
// the south side runs out.
//
// Everything solid is an axis-aligned rectangle; "walkable" means "not inside
// any of them". Roads are visual and give the traffic loops somewhere honest
// to drive, but nothing stops you walking off the pavement — this is a game
// about not respecting the rules of the road.

import { ROOMS, WALL, TALL, doorway } from './rooms.js';

export { ROOMS };
export const WORLD_W = 3800;
export const WORLD_H = 2000;

/* ---- the Liffey ---- */

export const RIVER = { y: 880, h: 120 };

/** Land over the water. Sorted west→east; WATER below is derived as the gaps. */
export const BRIDGES = [
  { id: 'grattan', name: 'Grattan Bridge', x: 380, w: 90, ped: false },
  { id: 'hapenny', name: "Ha'penny Bridge", x: 780, w: 80, ped: true },
  { id: 'oconnell', name: "O'Connell Bridge", x: 1440, w: 200, ped: false },
  { id: 'harp', name: 'The Harp Bridge', x: 2990, w: 110, ped: false },
];

/** The bay, off the strand, with a pier left standing in it. */
export const SEA = [
  { x: 3120, y: 1760, w: 280, h: 240 }, { x: 3450, y: 1760, w: 350, h: 240 }, { x: 3400, y: 1965, w: 50, h: 35 },
];

export const WATER = (() => {
  const out = [];
  let x = 0;
  for (const b of BRIDGES) {
    if (b.x > x) out.push({ x, y: RIVER.y, w: b.x - x, h: RIVER.h });
    x = b.x + b.w;
  }
  out.push({ x, y: RIVER.y, w: WORLD_W - x, h: RIVER.h });
  return [...out, ...SEA];
})();

/* ---- roads ----
   Visual, plus the rails the AI drives on. `ped` streets (Henry, Grafton, the
   Ha'penny) are rendered as paving and get no traffic. */

export const ROADS = [
  { id: 'parnell', x: 340, y: 100, w: 1360, h: 70 },
  { id: 'northquay', x: 40, y: 800, w: 3720, h: 80 },
  { id: 'southquay', x: 40, y: 1000, w: 3720, h: 80 },
  { id: 'capel', x: 380, y: 100, w: 90, h: 700 },
  { id: 'parliament', x: 380, y: 1000, w: 90, h: 380 },
  { id: 'oconnell', x: 1440, y: 100, w: 200, h: 700 },
  { id: 'westmoreland', x: 1440, y: 1080, w: 120, h: 220 },
  { id: 'henry', x: 600, y: 400, w: 840, h: 60, ped: true },
  { id: 'marlborough', x: 1720, y: 170, w: 70, h: 630 },
  { id: 'dame', x: 200, y: 1300, w: 1500, h: 80 },
  { id: 'georges', x: 700, y: 1380, w: 80, h: 400 },
  { id: 'grafton', x: 1560, y: 1380, w: 70, h: 370, ped: true },
  { id: 'nassau', x: 1630, y: 1440, w: 770, h: 70 },
  { id: 'dawson', x: 1950, y: 1510, w: 80, h: 270 },
  { id: 'southrd', x: 80, y: 1720, w: 1870, h: 60 },
  { id: 'summerhill', x: 1700, y: 100, w: 2060, h: 70 },
  { id: 'guild', x: 2600, y: 170, w: 90, h: 630 },
  { id: 'mayor', x: 3000, y: 170, w: 90, h: 630 },
  { id: 'eastwall', x: 3670, y: 170, w: 90, h: 630 },
  { id: 'macken', x: 2580, y: 1080, w: 90, h: 890 },
  { id: 'cardiff', x: 3000, y: 1080, w: 90, h: 890 },
  { id: 'pearse', x: 2400, y: 1440, w: 1360, h: 70 },
  { id: 'pigeon', x: 3670, y: 1080, w: 90, h: 360 },
  { id: 'irishtown', x: 2670, y: 1900, w: 330, h: 70 },
];

/* ---- blocks ----
   kind 'block' is filled with generated Georgian terraces (see buildingsOf).
   Named kinds are landmarks the renderer draws by hand. Every kind except
   'park' and 'sand' is solid, apart from the rooms cut out of them. */

const CONTAINERS = (() => {
  const out = [], gap = new Set(['0,1', '2,0', '3,3', '4,1', '1,2']);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
    if (!gap.has(`${i},${j}`)) out.push({ kind: 'stack', x: 3140 + i * 110, y: 500 + j * 70, w: 52, h: 22, n: 1 + (i * 7 + j * 5) % 3 });
  }
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) out.push({ kind: 'stack', x: 3430 + i * 110, y: 215 + j * 75, w: 52, h: 22, n: 1 + (i + j * 2) % 3 });
  return out;
})();

export const BLOCKS = [
  { kind: 'block', x: 80, y: 190, w: 260, h: 190 },
  { kind: 'block', x: 500, y: 190, w: 920, h: 190 },
  { kind: 'block', x: 1810, y: 190, w: 450, h: 190 },
  { kind: 'hospital', name: 'The Mater', x: 2300, y: 200, w: 160, h: 160 },
  { kind: 'block', x: 80, y: 470, w: 260, h: 310 },
  { kind: 'block', x: 500, y: 470, w: 800, h: 310 },
  { kind: 'gpo', name: 'The GPO', x: 1330, y: 560, w: 110, h: 200 },
  { kind: 'block', x: 1810, y: 470, w: 450, h: 150 },
  { kind: 'custom', name: 'Custom House', x: 1810, y: 640, w: 330, h: 140 },
  { kind: 'garda', name: 'Garda Station', x: 2200, y: 640, w: 160, h: 140 },
  { kind: 'block', x: 2420, y: 470, w: 140, h: 310 },
  { kind: 'block', x: 80, y: 1120, w: 300, h: 180 },
  { kind: 'block', x: 500, y: 1120, w: 260, h: 180 },
  // Temple Bar: two rows of pubs with lanes between and through them.
  { kind: 'pub', x: 820, y: 1120, w: 110, h: 70 },
  { kind: 'pub', x: 960, y: 1120, w: 120, h: 70 },
  { kind: 'pub', x: 1120, y: 1120, w: 100, h: 70 },
  { kind: 'pub', x: 1260, y: 1120, w: 120, h: 70 },
  { kind: 'pub', x: 820, y: 1230, w: 110, h: 70 },
  { kind: 'templebar', name: 'The Temple Bar', x: 980, y: 1230, w: 140, h: 70 },
  { kind: 'pub', x: 1160, y: 1230, w: 90, h: 70 },
  { kind: 'pub', x: 1290, y: 1230, w: 90, h: 70 },
  { kind: 'bank', name: 'Bank of Ireland', x: 1560, y: 1120, w: 140, h: 180 },
  { kind: 'trinity', name: 'Trinity College', x: 1700, y: 1060, w: 700, h: 380 },
  { kind: 'block', x: 80, y: 1420, w: 120, h: 260 },
  { kind: 'christ', name: 'Christ Church', x: 240, y: 1420, w: 180, h: 180 },
  { kind: 'block', x: 460, y: 1420, w: 220, h: 260 },
  { kind: 'block', x: 800, y: 1420, w: 640, h: 260 },
  { kind: 'block', x: 1660, y: 1530, w: 270, h: 170 },
  { kind: 'block', x: 2050, y: 1530, w: 450, h: 370 },
  { kind: 'park', name: "St Stephen's Green", x: 1450, y: 1800, w: 500, h: 180 },
  { kind: 'guinness', name: "St James's Gate", x: 80, y: 1780, w: 280, h: 160 },
  { kind: 'block', x: 460, y: 1800, w: 400, h: 150 },
  { kind: 'block', x: 920, y: 1800, w: 480, h: 150 },
  // The Docklands. New blocks go at the end: BUILDINGS is dealt out in order.
  { kind: 'tower', name: 'Liffey Exchange', x: 2720, y: 190, w: 250, h: 250, ht: 300 },
  { kind: 'arena', name: 'The Drum', x: 2720, y: 480, w: 250, h: 290 },
  { kind: 'shed', name: 'Berth 9', x: 3130, y: 190, w: 240, h: 170 },
  ...CONTAINERS,
  { kind: 'tower', name: 'Harbour Point', x: 2700, y: 1120, w: 270, h: 290, ht: 230 },
  { kind: 'tower', name: 'The Glasshouse', x: 3120, y: 1120, w: 240, h: 290, ht: 170 },
  { kind: 'block', x: 3400, y: 1120, w: 240, h: 290 },
  { kind: 'block', x: 2700, y: 1540, w: 270, h: 330 },
  { kind: 'sand', name: 'Sandymount Strand', x: 3120, y: 1540, w: 680, h: 220 },
  { kind: 'arcade', name: 'Strand Amusements', x: 3460, y: 1545, w: 200, h: 115 },
  { kind: 'light', name: 'The Pier', x: 3417, y: 1930, w: 16, h: 16 },
];

/** Kinds you can walk on: they're here for their looks and their names. */
const OPEN = new Set(['park', 'sand']);

export const SPIRE = { x: 1540, y: 660 };

/** Trees are small solids — a car should crumple against one, not ghost
    through it. The O'Connell median row leaves a gap where the Spire stands. */
export const TREES = [
  [1540, 260], [1540, 360], [1540, 460], [1540, 560], [1540, 760],
  [1500, 1850], [1560, 1920], [1650, 1830], [1720, 1900],
  [1800, 1840], [1880, 1910], [1900, 1830], [1600, 1860],
  [2705, 220], [2705, 300], [2705, 380], [2982, 520], [2982, 620], [2982, 720],
  [2690, 1180], [2690, 1260], [2690, 1340], [3106, 1180], [3106, 1280], [3106, 1380],
];

const TREE_HALF = 7;

/* ---- collision ---- */

/** What's left of `a` once `b` is cut out of it: up to four rectangles. */
const minus = (a, b) => {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x0 >= x1 || y0 >= y1) return [a];
  return [
    { x: a.x, y: a.y, w: a.w, h: y0 - a.y }, { x: a.x, y: y1, w: a.w, h: a.y + a.h - y1 },
    { x: a.x, y: y0, w: x0 - a.x, h: y1 - y0 }, { x: x1, y: y0, w: a.x + a.w - x1, h: y1 - y0 },
  ].filter((r) => r.w > 0 && r.h > 0);
};

const HOLES = ROOMS.flatMap((r) => [r, ...r.doors.map((d) => doorway(r, d))]);
const FURNITURE = ROOMS.flatMap((r) => r.items.map(([k, x, y, w, h]) => ({ k, x, y, w, h })));

/** Stops a bullet: masonry with the rooms cut out, plus the taller furniture. */
export const WALLS = [
  ...HOLES.reduce((list, hole) => list.flatMap((r) => minus(r, hole)), BLOCKS.filter((b) => !OPEN.has(b.kind))),
  ...FURNITURE.filter((f) => TALL.has(f.k)),
];

/** Stops a body: all of that, and everything low enough to shoot over. */
export const SOLIDS = [
  ...WALLS,
  ...FURNITURE.filter((f) => !TALL.has(f.k)),
  ...WATER,
  ...TREES.map(([x, y]) => ({ x: x - TREE_HALF, y: y - TREE_HALF, w: TREE_HALF * 2, h: TREE_HALF * 2 })),
  { x: SPIRE.x - 8, y: SPIRE.y - 8, w: 16, h: 16 },
];

const inRect = (r, x, y, pad) =>
  x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;

/* These get asked thousands of times a tick, so the rectangles are sorted into
   buckets, each holding whatever comes within REACH of it. */
const BUCKET = 100, REACH = 34, BW = Math.ceil(WORLD_W / BUCKET), BH = Math.ceil(WORLD_H / BUCKET);
const sorted = (rects) => {
  const cells = Array.from({ length: BW * BH }, () => []);
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor((r.x - REACH) / BUCKET)), x1 = Math.min(BW - 1, Math.floor((r.x + r.w + REACH) / BUCKET));
    const y0 = Math.max(0, Math.floor((r.y - REACH) / BUCKET)), y1 = Math.min(BH - 1, Math.floor((r.y + r.h + REACH) / BUCKET));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) cells[j * BW + i].push(r);
  }
  return cells;
};
const solidAt = sorted(SOLIDS), wallAt = sorted(WALLS), roomsAt = sorted(ROOMS);
const NONE = [];
const near = (cells, x, y) => cells[Math.floor(y / BUCKET) * BW + Math.floor(x / BUCKET)] ?? NONE;

/** Can a body of radius r (up to REACH) stand at (x, y)? */
export function fits(x, y, r) {
  if (!(x >= r && y >= r && x <= WORLD_W - r && y <= WORLD_H - r)) return false;
  for (const s of near(solidAt, x, y)) if (inRect(s, x, y, r)) return false;
  return true;
}

/** Do buildings stop a bullet here? Water, trees and tabletops don't — you can
    shoot across the river, and through a sapling. */
export function bulletBlocked(x, y) {
  if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return false;
  // Edges count: a wall is several rectangles, and there's no gap where they meet.
  for (const s of near(wallAt, x, y)) if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return true;
  return false;
}

/** The room this point is inside, or null out on the street. A doorway counts. */
export function roomAt(x, y) {
  if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return null;
  for (const r of near(roomsAt, x, y)) {
    if (inRect(r, x, y, 0.01) || r.doors.some((d) => inRect(doorway(r, d), x, y, 0))) return r;
  }
  return null;
}

/** Every doorway, for steering bodies through rather than into the frame. */
export const DOORS = ROOMS.flatMap((room) => room.doors.map((d) => {
  const r = doorway(room, d), ns = d.side === 'N' || d.side === 'S';
  return { room, w: d.w, ns, x: r.x + r.w / 2, y: r.y + r.h / 2 };
}));

/** Straight line of sight for AI and bullets, sampled finer than a wall is thick. */
export function hasLOS(x1, y1, x2, y2) {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(d / 8);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (bulletBlocked(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
  }
  return true;
}

/** Could something this wide go straight there? Unlike hasLOS, minds the river. */
export function clearRun(x1, y1, x2, y2, r) {
  const d = Math.hypot(x2 - x1, y2 - y1);
  for (let t = 12; t < d; t += 12) {
    if (!fits(x1 + (x2 - x1) * t / d, y1 + (y2 - y1) * t / d, r)) return false;
  }
  return true;
}

/** Players spawn in a ring on the plaza just east of the Spire — open ground,
    clear of the traffic lanes, so nobody gets clipped while reading the HUD. */
export function spawnPoint(i) {
  const a = (i % 8) * (Math.PI / 4) + Math.PI / 8;
  return { x: 1655 + Math.cos(a) * 55, y: 660 + Math.sin(a) * 55 };
}

const within = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

/** Carriageway: where cars belong and pedestrians mostly don't. */
export function onRoad(x, y) {
  for (const r of ROADS) if (!r.ped && within(r, x, y)) return true;
  for (const b of BRIDGES) {
    if (!b.ped && x > b.x && x < b.x + b.w && y >= RIVER.y && y <= RIVER.y + RIVER.h) return true;
  }
  return false;
}

/* ---- traffic ----
   Closed waypoint loops, one lane each. This is Ireland: everyone drives on
   the left, so a clockwise loop keeps to the outside lane of its block and an
   anticlockwise one to the inside. */

export const LOOPS = [
  [[402, 118], [1600, 118], [1600, 852], [402, 852]],
  [[1488, 152], [448, 152], [448, 820], [1488, 820]],
  [[402, 1020], [1535, 1020], [1535, 1362], [402, 1362]],
  [[1465, 1060], [448, 1060], [448, 1318], [1465, 1318]],
  [[1600, 118], [1600, 980], [1535, 1080], [1535, 1362], [402, 1362], [402, 118]],
  [[1488, 152], [448, 152], [448, 1318], [1465, 1318], [1465, 1070], [1488, 980]],
  [[718, 1318], [1650, 1318], [1665, 1458], [2012, 1458], [2012, 1762], [718, 1762]],
  [[1640, 1362], [762, 1362], [762, 1738], [1968, 1738], [1968, 1492], [1650, 1492]],
  // The Docklands, and the long way round to it.
  [[2625, 118], [3735, 118], [3735, 858], [2625, 858]],
  [[3692, 152], [3068, 152], [3068, 822], [3692, 822]],
  [[2602, 1022], [3735, 1022], [3735, 1492], [2602, 1492]],
  [[3022, 1058], [2648, 1058], [2648, 1458], [3022, 1458]],
  [[1732, 118], [3068, 118], [3068, 1058], [2648, 1058], [2648, 1492], [2602, 1492], [2602, 1022], [3022, 1022], [3022, 858], [1732, 858]],
  [[2602, 1458], [3068, 1458], [3068, 1952], [2602, 1952]],
];

/** Kerbside spawns: { x, y, yaw }. Yaw 0 faces east. All placed off the
    traffic lanes, or passing cars would grind them to scrap. */
export const PARKED = [
  { x: 240, y: 820, yaw: 0 }, { x: 1755, y: 300, yaw: Math.PI / 2 },
  { x: 1900, y: 820, yaw: 0 }, { x: 2200, y: 820, yaw: 0 },
  { x: 180, y: 1040, yaw: Math.PI }, { x: 2450, y: 1040, yaw: Math.PI },
  { x: 2000, y: 1040, yaw: Math.PI },
  { x: 1690, y: 300, yaw: Math.PI / 2 }, { x: 1690, y: 520, yaw: -Math.PI / 2 },
  { x: 300, y: 1340, yaw: 0 }, { x: 2150, y: 1475, yaw: 0 },
  { x: 2380, y: 440, yaw: Math.PI / 2 },
  { x: 1500, y: 1560, yaw: Math.PI / 2 }, { x: 300, y: 1750, yaw: 0 },
  { x: 2560, y: 300, yaw: Math.PI / 2 }, { x: 2850, y: 460, yaw: 0 }, { x: 3290, y: 400, yaw: 0 }, { x: 3400, y: 460, yaw: Math.PI / 2 },
  { x: 2560, y: 1250, yaw: Math.PI / 2 }, { x: 2900, y: 1428, yaw: 0 }, { x: 3200, y: 1525, yaw: 0 }, { x: 3380, y: 1300, yaw: Math.PI / 2 },
];

/* ---- the street graph ----
   For the Garda's route-finding and the gold line on everyone's minimap.
   Nodes are junctions; every edge is straight and clear for a car. */

const NODES = {
  a: [425, 135], a2: [425, 430], c: [425, 840], e: [425, 1040], g: [425, 1340],
  b: [1590, 135], b2: [1590, 430], d: [1590, 840], d2: [1590, 1010], f: [1500, 1060], h: [1500, 1340],
  q: [1755, 135], q2: [1755, 425], r: [1755, 840], s: [2390, 840], s2: [2390, 425], s3: [2540, 840],
  t: [1755, 1040], t2: [2540, 1040], z: [2540, 1475], z2: [2540, 1940],
  v: [60, 840], w: [60, 1040], x: [230, 1340], p1: [820, 840], p2: [820, 1040],
  i: [740, 1340], o: [740, 1750], o2: [410, 1750], p: [110, 1750], j: [1650, 1340], k: [1655, 1475], l: [1990, 1475], n: [1990, 1750],
  u: [1595, 1400], u2: [1595, 1750],
  ga: [2645, 135], gb: [2645, 840], ma: [3045, 135], mb: [3045, 840], wa: [3715, 135], wb: [3715, 840],
  kb: [2625, 1040], kz: [2625, 1475], ke: [2625, 1935], cb: [3045, 1040], cz: [3045, 1475], ce: [3045, 1935], pb: [3715, 1040], pz: [3715, 1475],
};
const EDGES = ['a-b', 'a-a2', 'a2-c', 'a2-b2', 'b-b2', 'b2-d', 'c-e', 'c-v', 'e-w', 'e-g', 'c-p1', 'p1-d', 'e-p2', 'p2-f', 'p1-p2',
  'd-d2', 'd2-f', 'f-h', 'g-i', 'i-h', 'g-x', 'h-j', 'j-k', 'j-u', 'u-u2', 'k-l', 'l-z', 'l-n', 'n-u2', 'u2-o', 'o-i', 'o-o2', 'o2-p',
  'b-q', 'q-q2', 'q2-r', 'd-r', 'r-s', 's-s3', 's-s2', 'q2-s2', 'd2-t', 't-t2', 't2-z', 'z-z2',
  'q-ga', 'ga-gb', 's3-gb', 'ga-ma', 'gb-mb', 'ma-wa', 'ma-mb', 'mb-wb', 'wa-wb', 'mb-cb', 't2-kb', 'kb-cb', 'cb-pb', 'kb-kz', 'z-kz', 'kz-cz', 'cb-cz',
  'cz-pz', 'pb-pz', 'kz-ke', 'cz-ce', 'ke-ce']
  .map((e) => e.split('-'));

const nearestOnEdge = (x, y) => {
  let best = null;
  for (const [m, n] of EDGES) {
    const [ax, ay] = NODES[m], [bx, by] = NODES[n];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(px - x, py - y);
    if (!best || d < best.d) best = { d, x: px, y: py, m, n };
  }
  return best;
};

/** Shortest way by street: a list of [x, y] corners ending at the target. */
export function route(x1, y1, x2, y2) {
  // Somewhere indoors is reached by way of its nearest door.
  const room = roomAt(x2, y2);
  if (room && roomAt(x1, y1) !== room) {
    const outs = DOORS.filter((d) => d.room === room).map((d) => (d.ns ? [d.x, d.y + Math.sign(d.y - room.y - room.h / 2) * 26] : [d.x + Math.sign(d.x - room.x - room.w / 2) * 26, d.y]));
    const [ox, oy] = outs.reduce((a, b) => (Math.hypot(b[0] - x1, b[1] - y1) < Math.hypot(a[0] - x1, a[1] - y1) ? b : a));
    return [...route(x1, y1, ox, oy), [x2, y2]];
  }
  const s = nearestOnEdge(x1, y1), g = nearestOnEdge(x2, y2);
  if ((s.m === g.m && s.n === g.n)) return [[g.x, g.y], [x2, y2]];
  const dist = {}, prev = {}, open = new Set(Object.keys(NODES));
  for (const k of open) dist[k] = Infinity;
  for (const k of [s.m, s.n]) dist[k] = Math.hypot(NODES[k][0] - s.x, NODES[k][1] - s.y);
  while (open.size) {
    let u = null;
    for (const k of open) if (u === null || dist[k] < dist[u]) u = k;
    open.delete(u);
    for (const [m, n] of EDGES) {
      const v = m === u ? n : n === u ? m : null;
      if (!v || !open.has(v)) continue;
      const d = dist[u] + Math.hypot(NODES[u][0] - NODES[v][0], NODES[u][1] - NODES[v][1]);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  const tail = (k) => dist[k] + Math.hypot(NODES[k][0] - g.x, NODES[k][1] - g.y);
  const out = [];
  for (let k = tail(g.m) < tail(g.n) ? g.m : g.n; k; k = prev[k]) out.unshift([...NODES[k]]);
  return [...out, [g.x, g.y], [x2, y2]];
}

/** Every street edge, for tests and for scattering things along the roads. */
export const STREETS = EDGES.map(([m, n]) => [NODES[m], NODES[n]]);

/* ---- on foot ----
   Lanes, alleys and parks aren't on the street graph, so anyone walking uses a
   flow field instead: one flood fill out from the target, shared by everyone
   heading there. Each cell holds how many steps are left. */

const CELL = 20, GW = WORLD_W / CELL, GH = WORLD_H / CELL;
let walk = null;
const cellOf = (x, y) => Math.max(0, Math.min(GH - 1, Math.floor(y / CELL))) * GW + Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));

export function flowTo(x, y) {
  walk ??= Uint8Array.from({ length: GW * GH }, (_, i) => (fits((i % GW + 0.5) * CELL, (Math.floor(i / GW) + 0.5) * CELL, 12) ? 1 : 0));
  const field = new Int16Array(GW * GH).fill(-1), queue = [];
  const c = cellOf(x, y), cx = c % GW, cy = (c - cx) / GW;
  // The target may be hugging a wall, in a cell whose middle isn't walkable.
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const nx = cx + i, ny = cy + j, n = ny * GW + nx;
    if (nx >= 0 && ny >= 0 && nx < GW && ny < GH && (walk[n] || n === c)) { field[n] = n === c ? 0 : 1; queue.push(n); }
  }
  queue.sort((a, b) => field[a] - field[b]);
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q], nx = n % GW;
    if (field[n] > 160) break;    // nobody chases on foot from further than this
    for (const [m, ok] of [[n - 1, nx > 0], [n + 1, nx < GW - 1], [n - GW, n >= GW], [n + GW, n < GW * (GH - 1)]]) {
      if (ok && walk[m] && field[m] < 0) { field[m] = field[n] + 1; queue.push(m); }
    }
  }
  return field;
}

/** The furthest point down the field you could walk straight to, or null. */
export function flowNext(field, x, y) {
  let n = cellOf(x, y), best = null;
  for (let step = 0; step < 7; step++) {
    const nx = n % GW;
    let to = -1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const m = n + j * GW + i;
      if (nx + i < 0 || nx + i >= GW || m < 0 || m >= field.length || field[m] < 0) continue;
      if (field[n] >= 0 && field[m] >= field[n]) continue;
      if (to < 0 || field[m] < field[to]) to = m;
    }
    if (to < 0) break;
    const px = (to % GW + 0.5) * CELL, py = (Math.floor(to / GW) + 0.5) * CELL;
    if (best && !clearRun(x, y, px, py, 11)) break;
    best = [px, py];
    n = to;
  }
  return best;
}

/* ---- shops ---- walk in and stand at the counter; the respray wants a car. */

export const SHOPS = ROOMS.filter((r) => r.shop || r.kind === 'garage')
  .map((r) => ({ id: r.shop ?? 'spray', name: r.name, room: r.id, ...r.spot }));

/** Crates that refill themselves: [kind, x, y]. */
export const CRATES = [
  ['health', 2330, 415], ['health', 1595, 1650], ['health', 230, 430], ['health', 2540, 1300],
  ['armour', 1700, 1780], ['armour', 150, 1375], ['armour', 2100, 425],
  ['smg', 1100, 430], ['smg', 2540, 1850], ['shotgun', 60, 1060], ['shotgun', 1460, 1650], ['rpg', 2570, 60],
  ['health', 2380, 235], ['armour', 2240, 670], ['smg', 3340, 260], ['rifle', 3425, 1905], ['health', 3300, 1650], ['armour', 3600, 60], ['shotgun', 200, 1860],
];

export const GARDA_SPAWN = { x: 2280, y: 840 };     // the quay outside the station
export const HOSPITAL_SPAWN = { x: 2380, y: 420 };  // the Mater's front step

/* ---- missions ----
   Stand on the marker, press E. One job at a time. */

export const MISSION_DEFS = [
  {
    id: 'post', name: 'Post Run', kind: 'delivery',
    marker: { x: 1460, y: 660 },
    drop: { x: 1620, y: 1340 },
    secs: 50, reward: 300,
    brief: 'The GPO mail van died. Get the sacks to Trinity front gate — grab a car.',
  },
  {
    id: 'joyride', name: 'Joyrider', kind: 'chase',
    marker: { x: 1100, y: 1210 },
    spawn: { x: 402, y: 300 }, loop: 4, wp: 5,
    secs: 90, reward: 600,
    brief: "Some chancer robbed a publican's car. Wreck it before he's gone.",
  },
  {
    id: 'errands', name: 'Green Errands', kind: 'fetch',
    marker: { x: 1700, y: 1750 },
    count: 5, secs: 110, reward: 450,
    brief: 'Five parcels left around town. Collect the lot before the clock runs out.',
  },
  {
    id: 'race', name: 'Liffey Grand Prix', kind: 'race',
    marker: { x: 1675, y: 770 },
    spawn: { x: 1675, y: 710 },
    laps: 2, secs: 85, reward: 700,
    cps: [[1755, 500], [1755, 150], [1590, 200], [1590, 940], [1500, 1200], [1000, 1340], [425, 1200], [425, 940], [820, 840], [1500, 840]],
    brief: 'Two laps of the river. The orange one with the wing is yours. Every second left is cash.',
  },
  {
    id: 'taxi', name: 'Nitelink', kind: 'taxi',
    marker: { x: 1480, y: 1470 },
    spawn: { x: 1530, y: 1500 },
    count: 3, secs: 60, reward: 250,
    brief: 'Three fares. Pull up beside them, stop, get them there. They tip for speed.',
  },
  {
    id: 'boost', name: 'Gone in 90 Seconds', kind: 'boost',
    marker: { x: 1280, y: 850 },
    drop: { x: 2540, y: 840 },
    secs: 100, reward: 1100,
    brief: 'A collector wants a certain orange sports car at the docks. He pays by the undented panel.',
  },
  {
    id: 'heat', name: 'Slag the Guards', kind: 'survive', fatal: true,
    marker: { x: 2280, y: 798 },
    stars: 3, secs: 75, reward: 1200,
    brief: 'Bet you won’t say it to their faces. Three stars. Last 75 seconds.',
  },
  {
    id: 'heist', name: 'The Bank Job', kind: 'heist', fatal: true,
    marker: { x: 1666, y: 1210 },
    drop: { x: 400, y: 1850 },
    hold: 10, stars: 4, secs: 200, reward: 4000,
    brief: 'Hold the vault till it’s open, then get to the yard at St James’s Gate. Bring friends.',
  },
  {
    id: 'berth', name: 'Berth 9', kind: 'clear', fatal: true,
    marker: { x: 3110, y: 580 },
    foes: [[3210, 330], [3290, 330], [3210, 260], [3290, 250], [3330, 280], [3170, 260], [3250, 310]],
    secs: 180, reward: 2200,
    brief: 'The Canal Lot have taken over a warehouse in the port. Go in and take it back.',
  },
  {
    id: 'rounds', name: 'Doing the Rounds', kind: 'rob',
    marker: { x: 1420, y: 1395 },
    count: 3, secs: 240, reward: 1500,
    brief: 'Empty three tills before the clock runs out. Any shop will do. Keep moving.',
  },
  {
    id: 'export', name: 'Export Only', kind: 'boost',
    marker: { x: 2684, y: 1098 },
    drop: { x: 3250, y: 290 },
    secs: 130, reward: 1800,
    brief: 'There’s a container waiting at Berth 9 with a car-shaped hole in it. Drive it right inside.',
  },
  {
    id: 'strand', name: 'Docklands Dash', kind: 'race',
    marker: { x: 2900, y: 1100 },
    spawn: { x: 2760, y: 1040 },
    laps: 2, secs: 95, reward: 1000,
    cps: [[3045, 940], [3045, 500], [3045, 150], [3400, 135], [3715, 400], [3715, 840], [3300, 840], [3045, 940], [3300, 1040], [3715, 1250], [3400, 1475], [2900, 1475], [2625, 1250], [2760, 1040]],
    brief: 'Two laps round the basin, over the Harp Bridge and back. Every second left is cash.',
  },
];

/** Where fares wait and where they want to go: kerbs, all of them. */
export const TAXI_POINTS = [
  [1655, 200], [560, 170], [1900, 850], [2300, 1470], [120, 850], [600, 1395], [1200, 1395], [1700, 1040], [2380, 460], [1595, 1700], [250, 1395], [1000, 170],
  [2850, 850], [3400, 150], [2850, 1465], [3550, 1520],
];

/** Candidate parcel spots for the fetch job — all on open road or plaza. */
export const FETCH_POINTS = [
  [1500, 760], [2380, 420], [300, 1340], [740, 1500],
  [1000, 820], [620, 430], [1750, 1475], [425, 1050],
  [2640, 500], [3400, 1700], [3425, 1900], [3400, 440],
];

/* ---- generated terraces ----
   Each 'block' becomes 2–6 hand-height buildings, deterministically, so every
   player renders the identical city without a byte of it on the wire. */

const BRICK = ['#8a5a44', '#9c6b50', '#7b4f3e', '#a87e62', '#6e7f8d', '#8d8577', '#b0876a', '#5f6c78', '#97684d', '#77645a'];
const PUBS = ['#b3372f', '#1f6f43', '#28457c', '#8a6d2f', '#54306e', '#245c66'];

export const BUILDINGS = (() => {
  const out = [];
  let n = 0;
  const rand = () => {          // tiny deterministic LCG, seeded once
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 4294967296;
  };
  for (const b of BLOCKS) {
    if (b.kind === 'pub' || b.kind === 'templebar') {
      out.push({
        x: b.x, y: b.y, w: b.w, h: b.h,
        ht: 34 + Math.floor(rand() * 14),
        color: b.kind === 'templebar' ? '#b3372f' : PUBS[Math.floor(rand() * PUBS.length)],
        pub: true,
      });
      continue;
    }
    if (b.kind !== 'block') continue;
    const alongX = b.w >= b.h;
    const len = alongX ? b.w : b.h;
    const pieces = Math.max(1, Math.min(6, Math.round(len / 150)));
    const step = len / pieces;
    for (let i = 0; i < pieces; i++) {
      const inset = 4 + rand() * 10;
      out.push({
        x: alongX ? b.x + i * step + 3 : b.x + inset / 2,
        y: alongX ? b.y + inset / 2 : b.y + i * step + 3,
        w: alongX ? step - 6 : b.w - inset,
        h: alongX ? b.h - inset : step - 6,
        ht: 42 + Math.floor(rand() * 52),
        color: BRICK[Math.floor(rand() * BRICK.length)],
      });
    }
  }
  return out;
})();
