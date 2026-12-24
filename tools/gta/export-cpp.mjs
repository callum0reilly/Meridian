// Writes city.js out as a C++ header, so the Unreal edition drives round the
// same map as the browser one. Usage: node tools/gta/export-cpp.mjs <out.h>
import { writeFileSync } from 'node:fs';
import * as C from '../../js/games/gta/city.js';

const out = process.argv[2];
if (!out) throw new Error('usage: export-cpp.mjs <out.h>');
const n = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const s = (v) => JSON.stringify(v ?? '');
const rect = (r) => `${n(r.x)}, ${n(r.y)}, ${n(r.w)}, ${n(r.h)}`;
const list = (type, name, rows) => `inline const std::vector<${type}> ${name} = {\n${rows.map((r) => `  {${r}},`).join('\n')}\n};\n`;
const pt = (p) => `${n(p.x)}, ${n(p.y)}`;

writeFileSync(out, `// Generated from js/games/gta/city.js by tools/gta/export-cpp.mjs. Do not edit.
#pragma once
#include <vector>

namespace City {
struct Rect { double x, y, w, h; };
struct Named { Rect r; const char* id; bool ped; };
struct Block { Rect r; const char* kind; const char* name; };
struct Pt { double x, y; };
struct Spot { double x, y, yaw; };
struct Job { const char* name; const char* kind; const char* brief; Pt marker, drop, spawn; int secs, reward, count; };

inline constexpr double W = ${n(C.WORLD_W)}, H = ${n(C.WORLD_H)};
inline constexpr Rect River = {0.0, ${n(C.RIVER.y)}, ${n(C.WORLD_W)}, ${n(C.RIVER.h)}};
inline constexpr Pt Spire = {${pt(C.SPIRE)}}, GardaSpawn = {${pt(C.GARDA_SPAWN)}}, HospitalSpawn = {${pt(C.HOSPITAL_SPAWN)}};
${list('Named', 'Bridges', C.BRIDGES.map((b) => `{${rect({ ...b, ...{ y: C.RIVER.y, h: C.RIVER.h } })}}, ${s(b.name)}, ${!!b.ped}`))}
${list('Rect', 'Water', C.WATER.map(rect))}
${list('Named', 'Roads', C.ROADS.map((r) => `{${rect(r)}}, ${s(r.id)}, ${!!r.ped}`))}
${list('Block', 'Blocks', C.BLOCKS.map((b) => `{${rect(b)}}, ${s(b.kind)}, ${s(b.name)}`))}
${list('Pt', 'Trees', C.TREES.map(([x, y]) => pt({ x, y })))}
${list('std::vector<Pt>', 'Loops', C.LOOPS.map((l) => l.map(([x, y]) => `{${pt({ x, y })}}`).join(', ')))}
${list('Spot', 'Parked', C.PARKED.map((p) => `${pt(p)}, ${n(p.yaw)}`))}
${list('Pt', 'FetchPoints', C.FETCH_POINTS.map(([x, y]) => pt({ x, y })))}
${list('Job', 'Jobs', C.MISSION_DEFS.map((m) => `${s(m.name)}, ${s(m.kind)}, ${s(m.brief)}, {${pt(m.marker)}}, {${pt(m.drop ?? { x: 0, y: 0 })}}, {${pt(m.spawn ?? { x: 0, y: 0 })}}, ${m.secs}, ${m.reward}, ${m.count ?? 0}`))}
}
`);
console.log(`city header -> ${out}`);
