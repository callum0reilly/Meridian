// Dumps city.js as JSON so Blender builds the art from the same rectangles the
// rules collide against. Usage: node tools/gta/export-city.mjs out.json
import { writeFileSync } from 'node:fs';
import * as CITY from '../../js/games/gta/city.js';

const { WORLD_W, WORLD_H, RIVER, BRIDGES, WATER, ROADS, BLOCKS, SPIRE, TREES, BUILDINGS, MISSION_DEFS, SHOPS, CRATES, PARKED, ROOMS, SEA } = CITY;
const out = process.argv[2];
if (!out) throw new Error('usage: export-city.mjs <out.json>');
writeFileSync(out, JSON.stringify({
  WORLD_W, WORLD_H, RIVER, BRIDGES, WATER, ROADS, BLOCKS, SPIRE, TREES, BUILDINGS, MISSION_DEFS, SHOPS, CRATES, PARKED, ROOMS, SEA,
}));
console.log(`city: ${BLOCKS.length} blocks, ${BUILDINGS.length} buildings -> ${out}`);
