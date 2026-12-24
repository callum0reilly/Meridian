// The insides of buildings. Pure data, like city.js, which cuts these rooms out
// of its solid blocks: the walls, the door and the furniture you bump into are
// all derived from what's here, and tools/gta/room_art.py models the same list.
//
// x, y, w, h is the floor you can stand on. It sits WALL inside the edge of its
// block, so the gap between the two is the wall. `doors` name the side they are
// on and where along it. A 30-wide door fits a person but not a car (a car is
// 32 across); 56 is a garage. Door centres sit on x or y = 10 mod 20 so that the
// 20-unit cells the Garda path-find on line up with them.
//
// `spot` is where you stand to be served; `till` marks one worth robbing.
// Furniture is [kind, x, y, w, h]. TALL kinds also stop bullets and sight.

export const WALL = 10;
export const DOOR = 30, GARAGE = 56;
export const CEILING = 44;          // where the camera has to stop

export const TALL = new Set(['wall', 'shelf', 'gunrack', 'vat', 'crates', 'arcade', 'lockers', 'vault', 'rails', 'fridge']);

const E = 0, S = Math.PI / 2, W = Math.PI, N = -Math.PI / 2;
const door = (side, at, w = DOOR) => ({ side, at, w });

export const ROOMS = [
  {
    id: 'shed', name: 'The Tool Shed', kind: 'guns', sign: 'THE TOOL SHED', color: '#7d1f2a',
    x: 510, y: 230, w: 120, h: 130, doors: [door('W', 310)], shop: 'guns', till: true, spot: { x: 570, y: 300 },
    items: [['counter', 595, 260, 12, 80], ['gunrack', 624, 240, 6, 110], ['crates', 520, 236, 30, 22], ['shelf', 560, 344, 50, 12]],
    staff: [{ x: 615, y: 300, yaw: W, role: 'clerk' }],
  },
  {
    id: 'shed2', name: 'The Tool Shed', kind: 'guns', sign: 'THE TOOL SHED', color: '#7d1f2a',
    x: 1294, y: 1430, w: 132, h: 120, doors: [door('N', 1350)], shop: 'guns', till: true, spot: { x: 1350, y: 1495 },
    items: [['counter', 1310, 1520, 90, 10], ['gunrack', 1300, 1545, 120, 5], ['shelf', 1408, 1460, 12, 50], ['crates', 1298, 1455, 22, 26]],
    staff: [{ x: 1350, y: 1537, yaw: N, role: 'clerk' }],
  },
  {
    id: 'chipper', name: 'Rí-Rá Chipper', kind: 'food', sign: 'RÍ-RÁ CHIPPER', color: '#c65a1e',
    x: 664, y: 272, w: 132, h: 98, doors: [door('S', 730)], shop: 'food', till: true, spot: { x: 730, y: 325 }, price: 3500, income: 90,
    items: [['counter', 672, 298, 100, 11], ['kitchen', 668, 272, 124, 8], ['table', 676, 336, 18, 18], ['table', 768, 336, 18, 18]],
    staff: [{ x: 730, y: 289, yaw: S, role: 'clerk' }, { x: 705, y: 346, yaw: W, role: 'patron' }],
  },
  {
    id: 'kebab', name: 'Temple Bar Kebabs', kind: 'food', sign: 'KEBABS', color: '#a3161a',
    x: 1168, y: 1238, w: 74, h: 52, doors: [door('S', 1210)], shop: 'food', till: true, spot: { x: 1210, y: 1276 },
    items: [['counter', 1172, 1250, 66, 6]],
    staff: [{ x: 1206, y: 1244, yaw: S, role: 'clerk' }],
  },
  {
    id: 'templebar', name: 'The Temple Bar', kind: 'pub', color: '#c0261d',
    x: 990, y: 1240, w: 120, h: 50, doors: [door('N', 1050), door('S', 1050)], shop: 'pub', till: true, spot: { x: 1026, y: 1266 }, price: 9000, income: 240,
    items: [['bar', 994, 1244, 7, 42], ['table', 1086, 1244, 14, 14], ['table', 1086, 1272, 14, 14]],
    staff: [{ x: 1078, y: 1251, yaw: E, role: 'patron' }, { x: 1078, y: 1279, yaw: E, role: 'patron' }],
  },
  {
    id: 'threads', name: 'Threads', kind: 'clothes', sign: 'THREADS', color: '#1f4f8f',
    x: 818, y: 272, w: 130, h: 98, doors: [door('S', 890)], shop: 'clothes', till: true, spot: { x: 890, y: 318 }, price: 5000, income: 130,
    items: [['counter', 860, 288, 60, 10], ['rails', 822, 280, 10, 74], ['rails', 934, 280, 10, 74]],
    staff: [{ x: 890, y: 280, yaw: S, role: 'clerk' }, { x: 846, y: 326, yaw: W, role: 'patron' }],
  },
  {
    id: 'mart', name: 'Moore Street Mart', kind: 'mart', sign: 'MOORE ST MART', color: '#1d6b45',
    x: 1126, y: 262, w: 130, h: 108, doors: [door('S', 1190)], shop: 'food', till: true, spot: { x: 1212, y: 330 }, price: 4200, income: 110,
    items: [['counter', 1230, 306, 8, 48], ['shelf', 1130, 290, 60, 10], ['fridge', 1130, 262, 120, 8], ['shelf', 1130, 344, 40, 10]],
    staff: [{ x: 1247, y: 330, yaw: W, role: 'clerk' }, { x: 1160, y: 316, yaw: N, role: 'patron' }],
  },
  {
    id: 'offy', name: 'Capel Street Off-Licence', kind: 'mart', sign: 'OFF-LICENCE', color: '#5b2a6e',
    x: 230, y: 490, w: 100, h: 120, doors: [door('E', 550)], shop: 'food', till: true, spot: { x: 286, y: 550 },
    items: [['counter', 250, 526, 10, 50], ['shelf', 230, 490, 90, 10], ['fridge', 230, 600, 90, 10]],
    staff: [{ x: 240, y: 550, yaw: E, role: 'clerk' }],
  },
  {
    id: 'flat', name: 'Your Flat', kind: 'flat', sign: 'FLATS', color: '#0f6f78', home: true,
    x: 566, y: 1434, w: 104, h: 104, doors: [door('E', 1490)], spot: { x: 600, y: 1490 }, price: 1500,
    items: [['bed', 570, 1440, 34, 26], ['sofa', 612, 1524, 40, 12], ['kitchen', 566, 1506, 8, 32], ['tv', 624, 1434, 28, 6]],
    staff: [],
  },
  {
    id: 'spray', name: 'Quick Lick Resprays', kind: 'garage', sign: 'QUICK LICK', color: '#0f6f78',
    x: 1820, y: 482, w: 126, h: 126, doors: [door('W', 550, GARAGE)], spot: { x: 1876, y: 550 }, price: 7000, income: 180,
    items: [['bench', 1936, 490, 10, 100], ['tyres', 1890, 484, 28, 14]],
    staff: [{ x: 1926, y: 596, yaw: W, role: 'patron' }],
  },
  {
    id: 'spray2', name: 'Quick Lick Resprays', kind: 'garage', sign: 'QUICK LICK', color: '#0f6f78',
    x: 95, y: 1564, w: 90, h: 106, doors: [door('S', 140, GARAGE)], spot: { x: 140, y: 1622 },
    items: [['bench', 100, 1564, 70, 9], ['tyres', 97, 1580, 12, 12]],
    staff: [],
  },
  {
    id: 'bank', name: 'Bank of Ireland', kind: 'bank', civic: true, color: '#b9b6ae',
    x: 1570, y: 1130, w: 120, h: 160, doors: [door('W', 1210)], spot: { x: 1632, y: 1210 },
    items: [['wall', 1650, 1130, 5, 64], ['wall', 1650, 1226, 5, 64], ['counter', 1586, 1150, 50, 9], ['counter', 1586, 1261, 50, 9], ['vault', 1680, 1186, 10, 48]],
    staff: [{ x: 1610, y: 1140, yaw: S, role: 'clerk' }, { x: 1610, y: 1280, yaw: N, role: 'clerk' }, { x: 1600, y: 1178, yaw: N, role: 'patron' }],
  },
  {
    id: 'gpo', name: 'The GPO', kind: 'hall', civic: true, color: '#b9b6ae',
    x: 1340, y: 570, w: 90, h: 180, doors: [door('E', 650)], spot: { x: 1380, y: 650 },
    items: [['counter', 1352, 580, 10, 150], ['table', 1396, 590, 16, 16], ['table', 1396, 710, 16, 16]],
    staff: [{ x: 1346, y: 620, yaw: E, role: 'clerk' }, { x: 1346, y: 690, yaw: E, role: 'clerk' }, { x: 1374, y: 620, yaw: W, role: 'patron' }],
  },
  {
    id: 'garda', name: 'Garda Station', kind: 'station', civic: true, color: '#c2ccd4',
    x: 2210, y: 650, w: 140, h: 120, doors: [door('S', 2290)], spot: { x: 2290, y: 730 },
    items: [['counter', 2250, 700, 80, 9], ['lockers', 2210, 650, 60, 8], ['wall', 2210, 716, 24, 4], ['desk', 2300, 660, 30, 14]],
    staff: [{ x: 2290, y: 690, yaw: S, role: 'garda' }],
  },
  {
    id: 'mater', name: 'The Mater', kind: 'ward', civic: true, color: '#eceae2',
    x: 2310, y: 210, w: 140, h: 140, doors: [door('S', 2390)], spot: { x: 2390, y: 300 },
    items: [['counter', 2360, 270, 60, 9], ['cot', 2314, 216, 14, 30], ['cot', 2344, 216, 14, 30], ['cot', 2430, 216, 14, 30], ['sofa', 2314, 330, 34, 11]],
    staff: [{ x: 2390, y: 259, yaw: S, role: 'medic' }, { x: 2336, y: 262, yaw: N, role: 'medic' }],
  },
  {
    id: 'brewery', name: 'St James’s Gate', kind: 'works', color: '#6b5a4a',
    x: 90, y: 1790, w: 260, h: 140, doors: [door('E', 1850, 48)], spot: { x: 280, y: 1850 },
    items: [['vat', 110, 1800, 34, 34], ['vat', 164, 1800, 34, 34], ['vat', 218, 1800, 34, 34], ['vat', 110, 1886, 34, 34], ['vat', 164, 1886, 34, 34], ['crates', 230, 1898, 40, 24]],
    staff: [{ x: 300, y: 1910, yaw: N, role: 'patron' }],
  },
  /* ---- the Docklands ---- */
  {
    id: 'warehouse', name: 'Berth 9 Warehouse', kind: 'works', color: '#56606a',
    x: 3140, y: 200, w: 220, h: 150, doors: [door('S', 3250, GARAGE)], spot: { x: 3250, y: 270 },
    items: [['crates', 3150, 210, 40, 30], ['crates', 3150, 290, 30, 40], ['crates', 3306, 212, 44, 30], ['crates', 3316, 296, 34, 30], ['crates', 3230, 226, 40, 18]],
    staff: [],
  },
  {
    id: 'club', name: 'Bassline', kind: 'club', sign: 'BASSLINE', color: '#2a1140',
    x: 2715, y: 1270, w: 240, h: 130, doors: [door('S', 2830)], shop: 'pub', till: true, spot: { x: 2768, y: 1330 }, price: 18000, income: 480,
    items: [['bar', 2732, 1290, 9, 84], ['dj', 2806, 1274, 50, 14], ['table', 2924, 1290, 18, 18], ['table', 2924, 1364, 18, 18]],
    staff: [
      { x: 2722, y: 1330, yaw: E, role: 'clerk' },
      ...[[2790, 1312], [2816, 1326], [2846, 1310], [2872, 1330], [2800, 1346], [2866, 1356], [2894, 1316]].map(([x, y], i) => ({ x, y, yaw: i * 2.1, role: 'dancer' })),
    ],
  },
  {
    id: 'caff', name: 'Docker’s Caff', kind: 'food', sign: 'DOCKER\'S CAFF', color: '#1c5d7a',
    x: 2722, y: 1550, w: 136, h: 104, doors: [door('N', 2790)], shop: 'food', till: true, spot: { x: 2790, y: 1604 }, price: 3000, income: 80,
    items: [['counter', 2740, 1624, 90, 10], ['kitchen', 2726, 1646, 128, 8], ['table', 2732, 1570, 18, 18], ['table', 2830, 1570, 18, 18]],
    staff: [{ x: 2790, y: 1639, yaw: N, role: 'clerk' }, { x: 2760, y: 1579, yaw: W, role: 'patron' }],
  },
  {
    id: 'shed3', name: 'Dockside Tools', kind: 'guns', sign: 'DOCKSIDE TOOLS', color: '#2b3036',
    x: 3414, y: 1130, w: 130, h: 108, doors: [door('N', 3470)], shop: 'guns', till: true, spot: { x: 3470, y: 1186 },
    items: [['counter', 3430, 1206, 90, 10], ['gunrack', 3420, 1232, 118, 6], ['crates', 3520, 1140, 20, 30]],
    staff: [{ x: 3470, y: 1223, yaw: N, role: 'clerk' }],
  },
  {
    id: 'penthouse', name: 'Quayside Apartment', kind: 'flat', sign: 'QUAYSIDE', color: '#30343a', home: true,
    x: 2766, y: 296, w: 160, h: 134, doors: [door('S', 2850)], spot: { x: 2830, y: 350 }, price: 12000,
    items: [['bed', 2772, 302, 34, 26], ['sofa', 2790, 392, 44, 12], ['kitchen', 2866, 296, 56, 8], ['tv', 2790, 350, 28, 5], ['table', 2888, 336, 20, 20]],
    staff: [],
  },
  {
    id: 'arcade', name: 'Strand Amusements', kind: 'arcade', sign: 'AMUSEMENTS', color: '#c04b8a',
    x: 3470, y: 1555, w: 180, h: 95, doors: [door('N', 3550)], shop: 'arcade', till: true, spot: { x: 3550, y: 1602 }, price: 8000, income: 210,
    items: [['counter', 3520, 1626, 60, 10], ['arcade', 3474, 1562, 14, 80], ['arcade', 3632, 1562, 14, 80]],
    staff: [{ x: 3550, y: 1643, yaw: N, role: 'clerk' }, { x: 3500, y: 1590, yaw: W, role: 'patron' }, { x: 3620, y: 1614, yaw: E, role: 'patron' }],
  },
];

export const roomById = (id) => ROOMS.find((r) => r.id === id) ?? null;

/** The rectangle a doorway cuts through the wall, from the room to `out` past the street face. */
export function doorway(room, d, out = 0) {
  const a = d.at - d.w / 2, t = WALL + out;
  switch (d.side) {
    case 'N': return { x: a, y: room.y - t, w: d.w, h: t };
    case 'S': return { x: a, y: room.y + room.h, w: d.w, h: t };
    case 'W': return { x: room.x - t, y: a, w: t, h: d.w };
    default: return { x: room.x + room.w, y: a, w: t, h: d.w };
  }
}
