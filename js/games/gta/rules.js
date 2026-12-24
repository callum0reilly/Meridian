// GTA: Dublin. Pure logic — no DOM, no Three.js, no timers, no network.
//
// Same contract as the other rules modules: one state object owned by the
// host, mutated through exported functions. The host runs step() at 20Hz and
// broadcasts a snapshot; clients predict their own body/car with the very same
// stepFoot/stepCarPhysics exported here, which is the only reason prediction
// and authority ever agree (see impostor/rules.js for the long version).
//
// Nothing here is hidden information — the whole city is public — so unlike
// Impostor there is no per-player redaction; one snapshot serves everyone.
//
// There is no win condition. It's a sandbox: money is the scoreboard, the
// wanted stars are the difficulty knob you turn on yourself.

import {
  fits, bulletBlocked, hasLOS, clearRun, spawnPoint, onRoad, route, flowTo, flowNext,
  LOOPS, PARKED, MISSION_DEFS, FETCH_POINTS, TAXI_POINTS, SHOPS, CRATES, STREETS,
  HOSPITAL_SPAWN, WORLD_W, WORLD_H, ROOMS, DOORS, roomAt,
} from './city.js';

export const TICK_HZ = 20;
export const TICK_MS = 1000 / TICK_HZ;
export const secs = (s) => Math.round(s * TICK_HZ);

export const MIN_PLAYERS = 1;      // the host can roam solo; friends join mid-game
export const MAX_PLAYERS = 8;

export const COLORS = ['red', 'blue', 'green', 'pink', 'orange', 'yellow', 'purple', 'cyan'];
export const COLOR_HEX = {
  red: '#e5484d', blue: '#3d7dff', green: '#30a46c', pink: '#f07eb8',
  orange: '#f7861c', yellow: '#ffc53d', purple: '#8b5cf6', cyan: '#22c4d6',
};

/* ---- bodies ---- */
export const PLAYER_R = 12;
export const PED_R = 11;
export const CAR_R = 16;           // against walls a car is one circle; arcade, not CAD
const BUMPERS = [-12, 12], BUMPER_R = 11;  // against each other, a circle at each end
// Against people a car is a box, and a person is a slimmer circle than the one
// that keeps their shoulders out of the walls.
const BODY_R = 7, CAR_HALF_W = 10;
export const halfLength = (car) => (specOf(car).bumpers?.at(-1) ?? 12) + 12;

export const FOOT_SPEED = 170 / TICK_HZ;
export const SPRINT_SPEED = 265 / TICK_HZ;
const AIM_SPEED = 110 / TICK_HZ;
const PED_WALK = 2.6, PED_FLEE = 6.2, COP_RUN = 9.4;

/* ---- cars, in units per tick ----
   One row per model: hatch, saloon, suv, van, taxi, sports, bus. */
export const CARS = [
  { name: 'hatch', top: 23, accel: 0.58, grip: 0.36, turn: 0.082, hp: 90 },
  { name: 'saloon', top: 25, accel: 0.55, grip: 0.34, turn: 0.075, hp: 100 },
  { name: 'suv', top: 23, accel: 0.52, grip: 0.38, turn: 0.068, hp: 140 },
  { name: 'van', top: 20, accel: 0.42, grip: 0.36, turn: 0.062, hp: 160 },
  { name: 'taxi', top: 25, accel: 0.57, grip: 0.34, turn: 0.076, hp: 110 },
  { name: 'sports', top: 31, accel: 0.86, grip: 0.31, turn: 0.084, hp: 90 },
  { name: 'bus', top: 17, accel: 0.3, grip: 0.45, turn: 0.05, hp: 420, mass: 4, bumpers: [-34, -17, 0, 17, 34] },
];
const GARDA_CAR = { name: 'garda', top: 27.5, accel: 0.68, grip: 0.42, turn: 0.082, hp: 130 };
const JOYRIDER = { ...CARS[5], top: 23 };   // a chancer, not a racing driver
export const specOf = (car) => (car.kind === 'garda' ? GARDA_CAR : car.kind === 'target' ? JOYRIDER : CARS[car.model] ?? CARS[1]);
const BRAKE = 1.5, REVERSE = 10, ROLL = 0.05;
const SPORTS = 5, TAXI = 4, BUS = 6;
export const ORANGE = 99;          // the paint job reserved for cars worth stealing
const RUNOVER_SPEED = 8;           // below this a bumper is a nudge, not a weapon
const BOOM_RADIUS = 95, BOOM_DMG = 75;
const BURNING = 18;                // below this much health it's on fire: get out

/* ---- guns ----
   Index is the weapon number everywhere, including on the wire. The pistol
   never runs dry, so nobody is ever left with nothing to do. */
export const GUNS = [
  { id: 'pistol', name: 'Pistol', dmg: 20, car: 10, cd: 6, range: 440, spread: 0.008, pellets: 1, auto: false },
  { id: 'smg', name: 'SMG', dmg: 12, car: 6, cd: 2, range: 400, spread: 0.045, pellets: 1, auto: true, ammo: 90, max: 360 },
  { id: 'shotgun', name: 'Shotgun', dmg: 14, car: 9, cd: 17, range: 230, spread: 0.13, pellets: 7, auto: false, ammo: 16, max: 64 },
  { id: 'rpg', name: 'RPG', dmg: 0, car: 0, cd: 34, range: 900, spread: 0, pellets: 0, auto: false, ammo: 2, max: 8 },
  { id: 'rifle', name: 'Rifle', dmg: 26, car: 14, cd: 3, range: 620, spread: 0.018, pellets: 1, auto: true, ammo: 60, max: 240 },
  { id: 'hurl', name: 'Hurley', dmg: 34, car: 12, cd: 11, range: 34, spread: 0, pellets: 0, auto: false, ammo: 1, max: 1, melee: true },
];
const RPG = 3, RIFLE = 4;
const freshAmmo = () => GUNS.map((_, i) => (i ? 0 : Infinity));
export const ARMOUR_MAX = 100;
const HURT_CD = secs(0.6);         // i-frames after a car hits you
const REGEN_AFTER = secs(7), REGEN_TO = 50;

/* ---- reach ---- */
export const ENTER_RANGE = 75;
export const MARKER_RANGE = 55;
export const SHOP_RANGE = 50;
const PICKUP_RANGE = 45, DROP_RANGE = 60;

export const PRICES = {
  guns: [
    { id: 'smg', label: 'SMG, 90 rounds', price: 350 },
    { id: 'shotgun', label: 'Shotgun, 16 shells', price: 450 },
    { id: 'rpg', label: 'RPG, 2 rockets', price: 1500 },
    { id: 'armour', label: 'Stab vest', price: 250 },
    { id: 'rifle', label: 'Rifle, 60 rounds', price: 900 },
    { id: 'hurl', label: 'Hurley', price: 40 },
  ],
  food: [
    { id: 'chips', label: 'Snack box (+60 health)', price: 15 },
    { id: 'spicebag', label: 'Spice bag (full health)', price: 30 },
  ],
  spray: [{ id: 'spray', label: 'Respray, repair, lose the Garda', price: 150 }],
  pub: [
    { id: 'pint', label: 'Pint and a toastie (+40 health)', price: 12 },
    { id: 'round', label: 'A round for the house', price: 120 },
  ],
  clothes: [
    { id: 'fit1', label: 'Charcoal suit', price: 400 },
    { id: 'fit2', label: 'Long camel coat', price: 320 },
    { id: 'fit3', label: 'Black beanie and bomber', price: 180 },
    { id: 'fit4', label: 'Match-day green', price: 90 },
    { id: 'fit5', label: 'Flat cap and tweed', price: 260 },
    { id: 'fit0', label: 'Your own clothes back', price: 0 },
  ],
  arcade: [
    { id: 'slots', label: 'Pull the one-arm bandit', price: 50 },
    { id: 'chips', label: 'Snack box (+60 health)', price: 15 },
  ],
};
/** Places you can own. The index is the bit it takes in p.owned. */
export const ESTATE = ROOMS.filter((r) => r.price);
export const owns = (owned, room) => { const i = ESTATE.indexOf(room); return i >= 0 && !!(owned & (1 << i)); };
const RENT_EVERY = secs(60);

const TILL_TIME = secs(3), TILL_BACK = secs(150), TILL_RANGE = 62;

/* ---- heat ----
   One pool of trouble per player; stars are derived. It drains slowly while a
   guard can see you and quickly once none can, so escaping means hiding. */
const HEAT = { ped: 70, carjack: 30, gardajack: 50, hitPlayer: 10, killPlayer: 90, gardaDown: 60, cop: 65, hitCop: 12, shot: 3 };
const STAR = 70, HEAT_MAX = STAR * 5.6;
const DECAY_SEEN = 0.1, DECAY_HIDDEN = 0.6;
export const wantedOf = (p) => Math.min(5, Math.floor(p.heat / STAR));

/* ---- garda ---- */
const SIGHT = 520;
const COP_HP = 60, COP_RANGE = 270, COP_DMG = 7, COP_CD = secs(0.9);
const ARREST = secs(1.4), ARREST_RANGE = 34;
const STAND_DOWN = secs(8);
const HELI_HP = 160, HELI_STARS = 3;
const BLOCK_EVERY = secs(22);

/* ---- death and money ---- */
const RESPAWN = secs(5);
const DEATH_TAX = 0.1;             // the Mater doesn't treat you for free
const BOUNTY = 200;
const STATION_DOOR = { x: 2240, y: 800 };

export const PED_COUNT = 46;
export const TRAFFIC_COUNT = 24;
// The crowd is only ever where somebody can see it. Anyone who drops this far
// behind is quietly moved to a street you haven't reached yet.
const PED_NEAR = 420, PED_FAR = 900, CAR_FAR = 1300;
const PED_RESPAWN = secs(9);
const RUST = secs(30);             // how long a burnt-out wreck litters the street
const DROP_LIFE = secs(25), CRATE_BACK = secs(45);
const TRAFFIC_SPEED = 9;

/* ============================== setup ============================== */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function randomPavement(rng, r, around = null) {
  for (let i = 0; i < 200; i++) {
    let x = 40 + rng() * (WORLD_W - 80), y = 40 + rng() * (WORLD_H - 80);
    if (around && i < 120) {
      const a = rng() * Math.PI * 2, d = PED_NEAR + rng() * (PED_FAR - PED_NEAR - 80);
      x = around.x + Math.cos(a) * d; y = around.y + Math.sin(a) * d;
    }
    if (fits(x, y, r) && !onRoad(x, y) && !roomAt(x, y)) return { x, y };
  }
  return { x: 1540, y: 700 };      // the Spire plaza always exists
}

export function createState(seats, { seed = 1 } = {}) {
  const rng = mulberry32(seed);
  const state = {
    phase: 'playing',
    tick: 0,
    seats: seats.map((s) => ({ id: s.id, name: s.name, color: s.color })),
    players: {},
    cars: [],
    peds: [],
    cops: [],
    staff: [],                     // whoever works or drinks indoors; never moves, see STAFF
    tills: {},                     // room id -> tick it's worth robbing again
    rockets: [],
    drops: [],                     // cash and guns on the ground: { id, kind, x, y, n, until }
    crates: CRATES.map(() => 0),   // tick each fixed pickup is next available
    heli: null,                    // { x, y, yaw, hp, targetId, fireCd }
    blockAt: 0,
    shots: [],                     // since the last drainFx: [x1,y1,x2,y2,gun]
    booms: [],                     // since the last drainFx: [x,y]
    events: [],                    // since the last drainFx: [seat, what, ...]
    log: [],
    nextId: 1,
    rng,
  };
  for (const s of state.seats) spawnPlayer(state, s.id);

  for (const p of PARKED) state.cars.push(makeCar(state, { x: p.x, y: p.y, yaw: p.yaw }));
  for (let i = 0; i < TRAFFIC_COUNT; i++) {
    const loop = i % LOOPS.length;
    addTraffic(state, loop, (Math.floor(i / LOOPS.length) * 2 + i) % LOOPS[loop].length);
  }
  for (let i = 0; i < PED_COUNT; i++) state.peds.push(makePed(state));
  state.staff = STAFF.map((s) => ({ ...s, dead: false, respawnAt: 0, fleeUntil: 0, fleeYaw: 0, downUntil: 0, indoors: true }));
  return state;
}

/** Everyone indoors, in the order the wire sends them. */
export const STAFF = ROOMS.flatMap((room) => room.staff.map((s) => ({ ...s, room: room.id })));

function makeCar(state, opts) {
  const car = {
    id: state.nextId++, kind: 'civ',
    model: Math.floor(state.rng() * BUS),
    paint: Math.floor(state.rng() * 9),
    speed: 0, slip: 0, hp: 0, dead: false, driver: null, riders: [],
    route: null, mission: null, path: null, pathAt: 0, targetId: null, crew: 0,
    fireCd: 0, leaveAt: 0, rustAt: 0, stuck: 0, reverse: 0, blocked: 0, panicUntil: 0,
    ...opts,
  };
  car.hp = specOf(car).hp;
  return car;
}

/** On a lane, heading for its waypoint `wp`; or, with no `at`, starting from that waypoint. */
function addTraffic(state, loop, wp, at = null) {
  const L = LOOPS[loop], to = at ? wp : (wp + 1) % L.length, next = L[to];
  const { x, y } = at ?? { x: L[wp][0], y: L[wp][1] };
  const bus = !state.cars.some((c) => c.model === BUS && !c.dead) && state.cars.length > PARKED.length;
  state.cars.push(makeCar(state, {
    ...(bus && { model: BUS }),
    x, y, yaw: Math.atan2(next[1] - y, next[0] - x), driver: 'ai',
    route: { loop, wp: to },
  }));
}

function makePed(state) {
  const who = players(state);
  const at = randomPavement(state.rng, PED_R, who.length ? who[Math.floor(state.rng() * who.length)] : null);
  return {
    x: at.x, y: at.y, yaw: state.rng() * Math.PI * 2,
    turnAt: state.tick + secs(1 + state.rng() * 4),
    dead: false, respawnAt: 0, fleeUntil: 0, fleeYaw: 0, downUntil: 0,
  };
}

function spawnPlayer(state, id) {
  const seat = state.seats.findIndex((s) => s.id === id);
  const at = spawnPoint(seat);
  state.players[id] = {
    id, seat,
    x: at.x, y: at.y, yaw: Math.PI / 2,
    hp: 100, armour: 0, alive: true, busted: false, respawnAt: 0, hurtAt: 0,
    money: 0, kills: 0, deaths: 0,
    heat: 0, seen: false, arrest: 0, hurtCd: 0, fireCd: 0,
    carId: null, mission: null, drift: 0,
    gun: 0, ammo: freshAmmo(),
    owned: 0, fit: 0, rob: null, bumpAt: 0,
    ix: 0, iy: 0, sprint: false, steer: 0, throttle: 0, handbrake: false,
    aim: null, aiming: false, aimUp: false, assist: false, trigger: false,
    left: false,
  };
}

/** Hand a returning player what they had last time. The host takes their word
    for it, within reason: it's a game among friends. */
export function applySave(state, id, save) {
  const p = state.players[id];
  if (!p || !save || typeof save !== 'object') return;
  const int = (v, hi) => clamp(Math.floor(+v) || 0, 0, hi);
  p.money = int(save.money, 5e6);
  p.owned = int(save.owned, 2 ** ESTATE.length - 1);
  p.fit = int(save.fit, 5);
  if (Array.isArray(save.ammo)) GUNS.forEach((g, i) => { if (i) p.ammo[i] = int(save.ammo[i], g.max); });
  const home = ESTATE.filter((r) => r.home && owns(p.owned, r)).at(-1);
  if (home) { p.x = home.spot.x; p.y = home.spot.y; }
}

/** Drop-in join: GTA has no rounds, so a friend can arrive whenever. */
export function addPlayer(state, seat) {
  state.seats.push({ id: seat.id, name: seat.name, color: seat.color });
  spawnPlayer(state, seat.id);
  logLine(state, `${seat.name} rolled into town.`);
}

export function applyLeave(state, id) {
  const p = state.players[id];
  if (!p || p.left) return false;
  p.left = true;
  vacate(state, p);
  endMission(state, p);
  logLine(state, `${nameOf(state, id)} left town.`);
  return true;
}

/* ============================== input ============================== */

export function setFootInput(state, id, ix, iy, sprint) {
  const p = state.players[id];
  if (!p) return;
  const len = Math.hypot(ix, iy);
  if (!Number.isFinite(len) || len < 0.05) { p.ix = 0; p.iy = 0; }
  else { const k = Math.min(1, len) / len; p.ix = ix * k; p.iy = iy * k; }
  p.sprint = !!sprint;
}

export function setDriveInput(state, id, steer, throttle, handbrake) {
  const p = state.players[id];
  if (!p) return;
  p.steer = clamp(+steer || 0, -1, 1);
  p.throttle = clamp(+throttle || 0, -1, 1);
  p.handbrake = !!handbrake;
}

/** aim: a heading, or null to shoot wherever you're facing. */
export function setAim(state, id, { aim = null, aiming = false, up = false, assist = false, trigger = false } = {}) {
  const p = state.players[id];
  if (!p) return;
  p.aim = Number.isFinite(aim) ? aim : null;
  p.aiming = !!aiming && p.aim != null;
  p.aimUp = !!up;
  p.assist = !!assist;
  // A click shorter than a tick must still fire, so a press is latched until
  // step() has seen it.
  if (trigger && !p.trigger) p.pressed = true;
  p.trigger = !!trigger;
}

export function setGun(state, id, gun) {
  const p = state.players[id];
  if (!p || !GUNS[gun] || !(p.ammo[gun] > 0)) return false;
  p.gun = gun;
  p.fireCd = Math.max(p.fireCd, 4);
  return true;
}

/* ============================== stepping ============================== */

/**
 * Walk one body one tick. Shared with the client for prediction — one
 * function, both ends, or they drift apart. Axis-by-axis retry so walls are
 * slid along rather than stuck to.
 */
export function stepFoot(p, bodies = null) {
  const sp = p.aiming ? AIM_SPEED : p.sprint ? SPRINT_SPEED : FOOT_SPEED;
  const dx = p.ix * sp, dy = p.iy * sp;
  if (p.aiming && p.aim != null) p.yaw = p.aim;
  if (dx || dy) {
    if (!p.aiming) p.yaw = Math.atan2(dy, dx);
    if (!slide(p, dx, dy, PLAYER_R) || Math.abs(dx) > Math.abs(dy) * 2 || Math.abs(dy) > Math.abs(dx) * 2) funnel(p, dx, dy);
  }
  if (bodies) separate(p, bodies);
}

/** Heading for a doorway but clipping its frame? Get nudged into line with it. */
function funnel(p, dx, dy) {
  for (const d of DOORS) {
    const across = d.ns ? p.x - d.x : p.y - d.y, along = d.ns ? p.y - d.y : p.x - d.x;
    if (Math.abs(along) > 26 || Math.abs(across) > d.w / 2 + 6 || Math.abs(across) < 1) continue;
    const go = d.ns ? dy : dx;
    if (Math.abs(go) < Math.abs(d.ns ? dx : dy) || Math.sign(go) === Math.sign(along) && Math.abs(along) > 6) continue;
    const k = -Math.sign(across) * Math.min(Math.abs(across), 5);
    if (d.ns) { if (fits(p.x + k, p.y, PLAYER_R)) p.x += k; } else if (fits(p.x, p.y + k, PLAYER_R)) p.y += k;
    return;
  }
}

/**
 * Push a body back out of any other body it has walked into, and return the
 * ones it touched. People are circles, cars are boxes: { x, y } or
 * { x, y, yaw, half }. The client runs this too, against whoever it can see,
 * or you'd sink into a stranger and spring back a moment later.
 */
export function separate(p, bodies, r = PLAYER_R) {
  let hit = null;
  for (const b of bodies) {
    let dx = p.x - b.x, dy = p.y - b.y;
    if (b.half) {
      const reach = b.half + BODY_R;
      if (Math.abs(dx) > reach + 8 || Math.abs(dy) > reach + 8) continue;
      const c = Math.cos(b.yaw), n = Math.sin(b.yaw), f = dx * c + dy * n, s = dy * c - dx * n;
      const outF = reach - Math.abs(f), outS = CAR_HALF_W + BODY_R - Math.abs(s);
      if (outF <= 0 || outS <= 0) continue;
      const sf = f < 0 ? -1 : 1, ss = s < 0 ? -1 : 1;
      // The short way out; if there's a wall there, the other way.
      const ways = [[-n * ss * outS, c * ss * outS], [c * sf * outF, n * sf * outF], [n * ss * (34 - outS), -c * ss * (34 - outS)]];
      if (outF < outS) ways.unshift(...ways.splice(1, 1));
      const way = ways.find(([x, y]) => fits(p.x + x, p.y + y, r));
      if (way) { p.x += way[0]; p.y += way[1]; }
    } else {
      const min = BODY_R * 2;
      if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
      let d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      slide(p, dx / d * (min - d), dy / d * (min - d), r);
    }
    (hit ??= []).push(b);
  }
  return hit;
}

function slide(p, dx, dy, r) {
  if (fits(p.x + dx, p.y + dy, r)) { p.x += dx; p.y += dy; return true; }
  if (dx && fits(p.x + dx, p.y, r)) { p.x += dx; return true; }
  if (dy && fits(p.x, p.y + dy, r)) { p.y += dy; return true; }
  return false;
}

/**
 * Drive one car one tick. Also shared with the client. Returns the impact
 * speed if it hit a wall this tick (0 otherwise) — the host turns that into
 * damage; the predicting client ignores it.
 *
 * The car carries momentum in two parts: `speed` along the nose and `slip`
 * across it. Turning swings the nose while the momentum carries on, and tyre
 * grip then scrubs the sideways part away. The handbrake is nothing more than
 * very little grip — which is all a drift ever was.
 */
export function stepCarPhysics(car, steer, throttle, handbrake = false) {
  const spec = specOf(car);
  let f = car.speed, s = car.slip || 0;

  if (throttle > 0) f += throttle * (f < 0 ? BRAKE : spec.accel * (1.15 - 0.7 * clamp(f / spec.top, 0, 1)));
  else if (throttle < 0) f += throttle * (f > 0 ? BRAKE : spec.accel * 0.6);
  if (handbrake) f *= 0.972;
  f *= 0.988;
  if (!throttle) f -= Math.sign(f) * Math.min(Math.abs(f), ROLL);
  f = clamp(f, -REVERSE, spec.top);

  // Full lock at town speed, less at the top end so it doesn't twitch.
  const bite = clamp(f / 9, -1, 1) * (1 - 0.38 * clamp((Math.abs(f) - 12) / 18, 0, 1));
  const dyaw = steer * spec.turn * bite * (handbrake ? 1.45 : 1);
  car.yaw += dyaw;
  const c = Math.cos(dyaw), n = Math.sin(dyaw);
  [f, s] = [f * c + s * n, s * c - f * n];
  s *= 1 - (handbrake ? 0.055 : spec.grip * (Math.abs(s) > 5 ? 0.42 : 1));
  if (Math.abs(s) < 0.05) s = 0;

  const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw);
  let vx = cy * f - sy * s, vy = sy * f + cy * s, impact = 0;
  if (fits(car.x + vx, car.y + vy, CAR_R)) { car.x += vx; car.y += vy; }
  else {
    if (fits(car.x + vx, car.y, CAR_R)) { car.x += vx; impact = Math.abs(vy); vy *= -0.2; vx *= 0.93; }
    else if (fits(car.x, car.y + vy, CAR_R)) { car.y += vy; impact = Math.abs(vx); vx *= -0.2; vy *= 0.93; }
    else { impact = Math.hypot(vx, vy); vx *= -0.3; vy *= -0.3; }
    // A glancing blow turns the nose along the wall instead of burying it.
    const v = Math.hypot(vx, vy);
    if (v > 3 && f > 0 && impact < v) car.yaw += clamp(angleDiff(car.yaw, Math.atan2(vy, vx)), -0.09, 0.09);
    const c2 = Math.cos(car.yaw), s2 = Math.sin(car.yaw);
    f = vx * c2 + vy * s2; s = vy * c2 - vx * s2;
  }
  car.speed = f; car.slip = s;
  return impact;
}

/**
 * Advance one tick.
 * @returns {{sync: boolean}} true when the log gained a line — money changed
 * hands, somebody got wasted, a job opened or closed — and the host owes
 * everyone a room push on top of the snapshot.
 */
export function step(state) {
  state.tick += 1;
  const lines = state.lines || 0;

  for (const p of players(state)) {
    if (p.fireCd > 0) p.fireCd -= 1;
    if (p.hurtCd > 0) p.hurtCd -= 1;
    if (p.heat > 0) p.heat = clamp(p.heat - (p.seen ? DECAY_SEEN : DECAY_HIDDEN), 0, HEAT_MAX);

    if (!p.alive) {
      if (state.tick >= p.respawnAt) respawn(state, p);
      continue;
    }
    if (p.hp < REGEN_TO && state.tick - p.hurtAt > REGEN_AFTER) p.hp = Math.min(REGEN_TO, p.hp + 0.4);
    if (p.carId == null) { stepFoot(p); jostle(state, p); }
    if ((p.trigger && GUNS[p.gun].auto) || p.pressed) {
      if (applyFire(state, p.id) || p.fireCd === 0) p.pressed = false;
      else if (p.fireCd > 5) p.pressed = false;   // no buffering a whole reload ahead
    }
    collect(state, p);
  }

  stepCars(state);
  keepApart(state);
  // Your body rides along with the car — missions, minimap dots and the Garda
  // all target the player, and they must not aim at where you parked ten
  // minutes ago.
  for (const p of players(state)) {
    const car = p.carId != null && carById(state, p.carId);
    if (car) { p.x = car.x; p.y = car.y; p.yaw = car.yaw; }
  }
  stepRockets(state);
  stepGardai(state);
  stepCops(state);
  stepHeli(state);
  stepPeds(state);
  stepStaff(state);
  stepTills(state);
  stepMissions(state);
  restock(state);

  return { sync: (state.lines || 0) !== lines };
}

/**
 * Take the tracers, explosions and personal events that have piled up since
 * the last call. Triggers are pulled between ticks and a slow host runs
 * several ticks per snapshot, so clearing these inside step() would throw most
 * of them away.
 */
export function drainFx(state) {
  const { shots, booms, events } = state;
  state.shots = [];
  state.booms = [];
  state.events = [];
  return { shots, booms, events };
}

const tell = (state, p, ...what) => { state.events.push([p.seat, ...what]); };

function pay(state, p, amount, why) {
  p.money = Math.max(0, p.money + amount);
  tell(state, p, 'cash', amount, why);
}

/* ---- bodies ---- nobody walks through anybody ---- */

const upright = (q, tick) => !q.dead && !(q.downUntil > tick);
const carBox = (car) => ({ x: car.x, y: car.y, yaw: car.yaw, half: halfLength(car), car });

/** Walk into someone and you stop. Run into them and they go down. */
function jostle(state, p) {
  const speed = Math.hypot(p.ix, p.iy) * (p.sprint && !p.aiming ? 1 : 0.5);
  const near = (q) => q !== p && Math.abs(q.x - p.x) < 60 && Math.abs(q.y - p.y) < 60;
  const people = [...state.peds.filter((q) => near(q) && upright(q, state.tick)), ...state.staff.filter((q) => near(q) && !q.dead),
    ...state.cops.filter(near), ...players(state).filter((q) => near(q) && q.alive && q.carId == null)];
  const hit = separate(p, [...people, ...state.cars.filter(near).map(carBox)]);
  if (!hit || state.tick < p.bumpAt) return;
  for (const b of hit) {
    if (b.car) {
      if (speed > 0.9) { p.bumpAt = state.tick + 12; tell(state, p, 'bump', 1); }
      continue;
    }
    if (b.fleeUntil === undefined || !speed) continue;
    p.bumpAt = state.tick + 14;
    const a = Math.atan2(b.y - p.y, b.x - p.x);
    if (speed > 0.9 && !b.indoors) {
      b.downUntil = state.tick + secs(1.8);
      b.fleeYaw = a; b.fleeUntil = state.tick + secs(5);
      slide(b, Math.cos(a) * 12, Math.sin(a) * 12, PED_R);
    } else if (!b.indoors) { b.yaw = a + Math.PI; b.turnAt = state.tick + secs(1.2); b.pauseUntil = state.tick + secs(1); }
    tell(state, p, 'bump', speed > 0.9 ? 2 : 0);
    break;
  }
}

/** Everyone the computer moves, and anyone a car has rolled up against. */
function keepApart(state) {
  const boxes = state.cars.map(carBox);
  const crowd = [...state.peds.filter((q) => upright(q, state.tick)), ...state.cops];
  const people = players(state).filter((q) => q.alive && q.carId == null);
  for (const q of crowd) {
    const near = (b) => b !== q && Math.abs(b.x - q.x) < 60 && Math.abs(b.y - q.y) < 60;
    const others = [...crowd.filter(near), ...people.filter(near), ...boxes.filter(near)];
    if (others.length && separate(q, others, PED_R)?.some((b) => b.car) && q.turnAt > state.tick + 8 && state.rng() < 0.2) q.turnAt = state.tick;
  }
  for (const p of people) separate(p, boxes.filter((b) => Math.abs(b.x - p.x) < 60 && Math.abs(b.y - p.y) < 60));
}

/* ---- cars ---- */

function stepCars(state) {
  for (const car of state.cars) {
    if (car.dead) { car.speed = 0; car.slip = 0; continue; }
    if (car.hp < BURNING) damageCar(state, car, 0.25, car.lastHit ?? null);
    if (car.dead) continue;

    const driver = playerDriver(car);
    if (driver) {
      const p = state.players[driver];
      const impact = stepCarPhysics(car, p.steer, p.throttle, p.handbrake);
      if (impact > 7) damageCar(state, car, (impact - 7) * 1.7, null);
      if (impact > 5) tell(state, p, 'crash', Math.round(impact));
      runOver(state, car, driver);
      drift(state, p, car);
    } else if (car.driver === 'ai') {
      driveAI(state, car);
      runOver(state, car, null);
    } else if (Math.abs(car.speed) + Math.abs(car.slip) > 0.3) {
      car.speed *= 0.93;           // abandoned mid-roll; it coasts to a stop
      stepCarPhysics(car, 0, 0);
    } else { car.speed = 0; car.slip = 0; }
  }

  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) collide(state, state.cars[i], state.cars[j]);
  }
}

/** Hold a slide and it pays when you straighten up; hit something and it doesn't. */
function drift(state, p, car) {
  if (Math.abs(car.slip) > 4 && Math.abs(car.speed) > 6) p.drift += Math.abs(car.slip);
  else if (p.drift > 0 && Math.abs(car.slip) < 2) {
    if (p.drift > 110) pay(state, p, Math.min(250, Math.round(p.drift / 5)), 'Drift');
    p.drift = 0;
  }
}

/** Car on car: deepest overlap of the four bumper pairs, then a real bounce. */
function collide(state, a, b) {
  if ((a.dead && b.dead) || Math.abs(a.x - b.x) > 92 || Math.abs(a.y - b.y) > 92) return;
  let best = null;
  const sa = specOf(a), sb = specOf(b);
  for (const i of sa.bumpers ?? BUMPERS) for (const j of sb.bumpers ?? BUMPERS) {
    const ax = Math.cos(a.yaw) * i, ay = Math.sin(a.yaw) * i, bx = Math.cos(b.yaw) * j, by = Math.sin(b.yaw) * j;
    const dx = b.x + bx - a.x - ax, dy = b.y + by - a.y - ay, d = Math.hypot(dx, dy);
    if (d < BUMPER_R * 2 && (!best || d < best.d)) best = { d, dx, dy, ax, ay, bx, by };
  }
  if (!best) return;
  const d = best.d || 0.01, ux = best.d ? best.dx / d : 1, uy = best.d ? best.dy / d : 0;
  const push = (BUMPER_R * 2 - d) / 2;
  if (fits(a.x - ux * push, a.y - uy * push, CAR_R)) { a.x -= ux * push; a.y -= uy * push; }
  if (fits(b.x + ux * push, b.y + uy * push, CAR_R)) { b.x += ux * push; b.y += uy * push; }

  const va = velocity(a), vb = velocity(b);
  const closing = (va[0] - vb[0]) * ux + (va[1] - vb[1]) * uy;
  if (closing <= 0) return;
  const j = closing * 1.24, ma = sa.mass ?? 1, mb = sb.mass ?? 1;   // a little bounce
  const ja = j * mb / (ma + mb), jb = j * ma / (ma + mb);           // and the bus always wins
  if (!a.dead) setVelocity(a, va[0] - ux * ja, va[1] - uy * ja);
  if (!b.dead) setVelocity(b, vb[0] + ux * jb, vb[1] + uy * jb);
  if (!a.dead) a.yaw += clamp((best.ay * ux - best.ax * uy) * ja * 0.0011, -0.16, 0.16);
  if (!b.dead) b.yaw += clamp((best.bx * uy - best.by * ux) * jb * 0.0011, -0.16, 0.16);

  if (closing < 5) return;
  const aFast = Math.hypot(...va) >= Math.hypot(...vb);
  const [hitter, victim] = aFast ? [a, b] : [b, a];
  const who = playerDriver(hitter);
  for (const c of [a, b]) { const q = state.players[playerDriver(c)]; if (q) { tell(state, q, 'crash', Math.round(closing)); q.drift = 0; } }
  if (victim.driver === 'ai' && victim.kind === 'civ') victim.panicUntil = state.tick + secs(5);
  if (who && victim.kind === 'garda' && victim.driver === 'ai') state.players[who].heat += HEAT.hitPlayer;
  damageCar(state, victim, (closing - 4) * 1.9, who);
  damageCar(state, hitter, (closing - 4) * 0.8, null);
}

const velocity = (c) => {
  const k = Math.cos(c.yaw), n = Math.sin(c.yaw), s = c.slip || 0;
  return [k * c.speed - n * s, n * c.speed + k * s];
};
const setVelocity = (c, vx, vy) => {
  const k = Math.cos(c.yaw), n = Math.sin(c.yaw);
  c.speed = vx * k + vy * n; c.slip = vy * k - vx * n;
};

const playerDriver = (car) => (typeof car.driver === 'string' && car.driver !== 'ai' ? car.driver : null);
const carById = (state, id) => state.cars.find((c) => c.id === id) ?? null;

/** Anyone on foot caught under a fast bumper. */
function runOver(state, car, driverId) {
  if (Math.hypot(car.speed, car.slip) < RUNOVER_SPEED) return;
  const c = Math.cos(car.yaw), n = Math.sin(car.yaw), half = (specOf(car).bumpers?.at(-1) ?? 12) + 15;
  const under = (q) => Math.abs((q.x - car.x) * c + (q.y - car.y) * n) < half && Math.abs((q.y - car.y) * c - (q.x - car.x) * n) < 21;
  for (const ped of [...state.peds, ...state.staff]) {
    if (ped.dead || !under(ped)) continue;
    killPed(state, ped);
    if (driverId) { state.players[driverId].heat += HEAT.ped; tell(state, state.players[driverId], 'thump'); }
  }
  if (driverId) for (const cop of [...state.cops]) if (under(cop)) hurtCop(state, cop, 80, driverId);
  for (const p of players(state)) {
    if (!p.alive || p.carId != null || p.id === driverId || p.hurtCd > 0 || !under(p)) continue;
    p.hurtCd = HURT_CD;
    hurtPlayer(state, p, 34, driverId);
  }
}

/** Point the car at (tx,ty) and aim for `want` units/tick, with a way out of corners. */
function steerTo(state, car, tx, ty, want) {
  const diff = angleDiff(car.yaw, Math.atan2(ty - car.y, tx - car.x));
  if (car.reverse > 0) {
    car.reverse -= 1;
    return stepCarPhysics(car, -Math.sign(diff || 1), -1);
  }
  const target = want * (Math.abs(diff) > 1 ? 0.35 : Math.abs(diff) > 0.45 ? 0.6 : 1);
  const throttle = clamp((target - car.speed) * 0.5, -1, 1);
  if (want > 2 && Math.abs(car.speed) < 1.2) {
    if ((car.stuck += 1) > 24) { car.stuck = 0; car.reverse = 22; }
  } else car.stuck = 0;
  return stepCarPhysics(car, clamp(diff * 3, -1, 1), throttle);
}

function driveAI(state, car) {
  if (car.kind === 'garda') return;              // stepGardai has the wheel
  if (!car.route) return;
  const loop = LOOPS[car.route.loop];
  const to = loop[car.route.wp], from = loop[(car.route.wp + loop.length - 1) % loop.length];
  const sx = to[0] - from[0], sy = to[1] - from[1], len = Math.hypot(sx, sy);
  const along = ((car.x - from[0]) * sx + (car.y - from[1]) * sy) / len;
  const left = len - along;
  if (left < 26) { car.route.wp = (car.route.wp + 1) % loop.length; return driveAI2(state, car, loop); }
  // Aim at a point a little further down your own lane, not at the corner.
  const ahead = Math.min(len, along + 62);
  let want = car.kind === 'target' ? 22 : car.panicUntil > state.tick ? 17 : TRAFFIC_SPEED;
  if (left < 130) want = Math.min(want, car.kind === 'target' ? 10 : 6.5);
  if (car.kind === 'civ' && car.blocked < 60) {
    const inWay = obstacle(state, car);
    if (inWay) {
      want = 0;
      car.blocked += 1;
      if (inWay.player && car.blocked === 14) tell(state, inWay.player, 'horn', Math.round(car.x), Math.round(car.y));
    } else car.blocked = 0;
  } else if (car.blocked >= 60 && (car.blocked += 1) > 95) car.blocked = 0;   // politeness runs out
  const impact = steerTo(state, car, from[0] + sx * ahead / len, from[1] + sy * ahead / len, want);
  if (impact > 9) damageCar(state, car, (impact - 9) * 1.5, null);
}
const driveAI2 = (state, car, loop) => {
  const wp = loop[car.route.wp];
  steerTo(state, car, wp[0], wp[1], 6);
};

/** Whatever this car would rather not drive into. */
function obstacle(state, car) {
  const c = Math.cos(car.yaw), n = Math.sin(car.yaw), nose = specOf(car).bumpers?.at(-1) ?? 12;
  const reach = nose + 36 + car.speed * 3.5;
  const inFront = (q, half) => {
    const dx = q.x - car.x, dy = q.y - car.y, f = dx * c + dy * n;
    return f > 8 && f < reach && Math.abs(dy * c - dx * n) < half;
  };
  for (const p of players(state)) if (p.alive && p.carId == null && inFront(p, 17)) return { player: p };
  for (const o of state.cars) {
    if (o === car || !inFront(o, 20)) continue;
    return { player: state.players[playerDriver(o)] };
  }
  for (const ped of state.peds) if (!ped.dead && inFront(ped, 15)) return { ped };
  return null;
}

/* ---- the kerbs, the traffic and the bins get refilled ---- */

function restock(state) {
  state.cars = state.cars.filter((c) => !c.dead || state.tick < c.rustAt);
  state.drops = state.drops.filter((d) => state.tick < d.until);
  if (state.tick % secs(5) !== 0) return;
  const alone = (x, y, r) => !players(state).some((p) => within(p, { x, y }, r));
  // A long rampage must not slowly empty Dublin of anything left to drive.
  let parked = state.cars.filter((c) => c.kind === 'civ' && !c.dead && c.driver !== 'ai').length;
  for (const spot of PARKED) {
    if (parked >= PARKED.length) break;
    if (!alone(spot.x, spot.y, 420) || state.cars.some((c) => within(c, spot, 60))) continue;
    state.cars.push(makeCar(state, { x: spot.x, y: spot.y, yaw: spot.yaw }));
    parked += 1;
  }
  // Cars abandoned out of sight go to the pound, or they pile up forever.
  for (const c of state.cars) {
    if (parked <= PARKED.length + 6) break;
    if (c.kind !== 'civ' || c.dead || c.driver || c.riders.length || c.mission || !alone(c.x, c.y, 700)) continue;
    if (PARKED.some((s) => within(c, s, 40))) continue;
    c.dead = true; c.rustAt = 0; parked -= 1;
  }
  // Traffic nobody can see is moved to somewhere somebody might.
  const who = players(state);
  state.cars = state.cars.filter((c) => !(c.route && c.kind === 'civ' && !c.mission && alone(c.x, c.y, CAR_FAR)) || !who.length);
  for (let i = state.cars.filter((c) => c.route && c.kind === 'civ' && !c.dead).length, tries = 0; i < TRAFFIC_COUNT && tries < 60; tries++) {
    const loop = Math.floor(state.rng() * LOOPS.length), wp = Math.floor(state.rng() * LOOPS[loop].length);
    const L = LOOPS[loop], a = L[(wp + L.length - 1) % L.length], b = L[wp], k = state.rng();
    const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
    if (!alone(x, y, 560) || (who.length && alone(x, y, CAR_FAR - 150)) || state.cars.some((c) => within(c, { x, y }, 90))) continue;
    addTraffic(state, loop, wp, { x, y });
    i += 1;
  }
}

/* ============================== the Garda ============================== */

/** Where to drive next to get from here to (x,y) by street. */
function follow(state, unit, x, y) {
  if (within(unit, { x, y }, 460) && clearRun(unit.x, unit.y, x, y, PLAYER_R)) { unit.path = null; return [x, y]; }
  if (!unit.path || state.tick >= unit.pathAt) { unit.path = route(unit.x, unit.y, x, y); unit.pathAt = state.tick + secs(1.5); }
  while (unit.path.length > 1 && within(unit, { x: unit.path[0][0], y: unit.path[0][1] }, 60)) unit.path.shift();
  return unit.path[0];
}

const wantedPlayers = (state) => players(state).filter((p) => p.alive && wantedOf(p) > 0);

function pickTarget(state, unit) {
  const now = unit.targetId ? state.players[unit.targetId] : null;
  if (now && !now.left && now.alive && wantedOf(now) > 0) return now;
  let best = null, bd = Infinity;
  for (const p of wantedPlayers(state)) {
    const d = (p.x - unit.x) ** 2 + (p.y - unit.y) ** 2;
    if (d < bd) { best = p; bd = d; }
  }
  unit.targetId = best?.id ?? null;
  return best;
}

/** Somewhere on a street, close enough to matter and far enough to not pop in. */
function offstage(state, p, near = 480, far = 1000) {
  for (let i = 0; i < 24; i++) {
    const [a, b] = STREETS[Math.floor(state.rng() * STREETS.length)], k = state.rng();
    const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
    if (within(p, { x, y }, near) || !within(p, { x, y }, far)) continue;
    if (players(state).some((q) => within(q, { x, y }, near * 0.8)) || state.cars.some((c) => within(c, { x, y }, 60))) continue;
    if (fits(x, y, CAR_R)) return { x, y, yaw: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }
  return null;
}

function stepGardai(state) {
  const wanted = wantedPlayers(state);
  const worst = wanted.reduce((a, p) => (!a || p.heat > a.heat ? p : a), null);
  const stars = worst ? wantedOf(worst) : 0;
  const force = state.cars.filter((c) => c.kind === 'garda' && !c.dead);

  // Who can they see? Checked a few times a second; it only steers the cooldown.
  if (state.tick % 5 === 0) {
    const eyes = [...force.filter((c) => c.driver === 'ai'), ...state.cops.filter((c) => !c.gang)];
    for (const p of players(state)) {
      p.seen = p.alive && wantedOf(p) > 0 && ((state.heli?.targetId === p.id && within(state.heli, p, 260) && !roomAt(p.x, p.y))
        || eyes.some((e) => within(e, p, SIGHT) && hasLOS(e.x, e.y, p.x, p.y)));
    }
  }

  if (stars > 0) {
    // One car per star, arriving one at a time, not as a wall.
    const active = force.filter((c) => c.driver === 'ai').length + Math.ceil(state.cops.filter((c) => !c.gang).length / 2);
    if (active < stars && state.tick % secs(2) === 0) {
      const at = offstage(state, worst);
      if (at) state.cars.push(makeCar(state, { kind: 'garda', ...at, driver: 'ai', crew: stars >= 3 ? 2 : 1 }));
    }
    if (stars >= 3 && state.tick >= state.blockAt) {
      state.blockAt = state.tick + BLOCK_EVERY;
      roadblock(state, worst);
    }
    if (stars >= HELI_STARS && !state.heli) {
      const side = state.rng() < 0.5 ? -200 : WORLD_W + 200;
      state.heli = { x: side, y: worst.y, yaw: 0, hp: HELI_HP, targetId: worst.id, fireCd: secs(4), gone: false };
    }
  } else if (state.blockAt < state.tick + secs(4)) state.blockAt = state.tick + secs(4);

  for (const car of force) {
    if (car.fireCd > 0) car.fireCd -= 1;
    const t = pickTarget(state, car);
    if (car.driver !== 'ai') {
      // An empty squad car waits for its crew, then somebody tows it.
      if (!playerDriver(car) && !car.riders.length && !state.cops.some((c) => !c.gang && within(c, car, 500))) retire(state, car);
      continue;
    }
    if (!t) { retire(state, car); if (!car.dead) steerTo(state, car, ...follow(state, car, 2280, 840), 14); continue; }
    car.leaveAt = 0;
    const ride = t.carId != null ? carById(state, t.carId) : null;
    const dist = Math.hypot(t.x - car.x, t.y - car.y), sees = dist < SIGHT && hasLOS(car.x, car.y, t.x, t.y);
    const cornered = !ride || Math.hypot(ride.speed, ride.slip) < 4;
    // Down a lane no car fits through counts as cornered too: go in on foot.
    car.near = !ride && dist < 300 && (car.y < 940) === (t.y < 940) ? (car.near || 0) + 1 : 0;
    if (cornered && ((sees && dist < 210 && clearRun(car.x, car.y, t.x, t.y, 5)) || car.near > secs(2.5))) {
      steerTo(state, car, t.x, t.y, dist > 150 && car.near <= secs(2.5) ? 7 : 0);
      if (Math.abs(car.speed) < 3 && car.crew > 0) deploy(state, car, t);
      continue;
    }
    // In pursuit: at two stars and up they stop being polite about your paintwork.
    const lead = ride && sees ? 7 : 0, [vx, vy] = ride ? velocity(ride) : [0, 0];
    const [gx, gy] = follow(state, car, t.x, t.y);
    const top = wantedOf(t) >= 2 ? 27.5 : 21;
    steerTo(state, car, gx + vx * lead, gy + vy * lead, dist < 90 && wantedOf(t) < 2 ? 8 : top);
    if (sees && ride && wantedOf(t) >= 3 && dist < 320 && car.fireCd <= 0) { car.fireCd = secs(1.1); gardaShot(state, car, t, 0.45); }
  }
}

function retire(state, car) {
  if (!car.leaveAt) car.leaveAt = state.tick + STAND_DOWN;
  const watched = players(state).some((p) => within(p, car, 520));
  if (state.tick >= car.leaveAt + (watched ? secs(12) : 0)) { car.dead = true; car.rustAt = 0; }
}

function makeCop(state, x, y, targetId) {
  state.cops.push({ id: state.nextId++, x, y, yaw: 0, hp: COP_HP, targetId, fireCd: secs(0.7 + state.rng() * 0.8), path: null, pathAt: 0, leaveAt: 0, aiming: false });
}

function deploy(state, car, t) {
  car.driver = null;
  car.speed = 0; car.slip = 0;
  for (const s of [1, -1]) {
    if (car.crew <= 0) break;
    const x = car.x - Math.sin(car.yaw) * 34 * s, y = car.y + Math.cos(car.yaw) * 34 * s;
    if (!fits(x, y, PLAYER_R)) continue;
    makeCop(state, x, y, t.id);
    car.crew -= 1;
  }
  if (car.crew > 0) { car.driver = 'ai'; car.crew = Math.max(1, car.crew); }  // no room to open a door
}

/** Two squad cars nose to nose across a street you're probably about to use. */
function roadblock(state, t) {
  const at = offstage(state, t, 520, 900);
  if (!at) return;
  const across = at.yaw + Math.PI / 2;
  for (const s of [-1, 1]) {
    const x = at.x + Math.cos(across) * 24 * s, y = at.y + Math.sin(across) * 24 * s;
    if (!fits(x, y, CAR_R)) continue;
    state.cars.push(makeCar(state, { kind: 'garda', x, y, yaw: across, driver: null, crew: 0 }));
    const cx = x - Math.cos(at.yaw) * 34, cy = y - Math.sin(at.yaw) * 34;
    if (fits(cx, cy, PLAYER_R)) makeCop(state, cx, cy, t.id);
  }
}

/** A guard's aim: worse with distance, worse again if you're moving. */
function gardaShot(state, from, t, skill) {
  const d = Math.hypot(t.x - from.x, t.y - from.y);
  const ride = t.carId != null ? carById(state, t.carId) : null;
  const moving = ride ? Math.hypot(ride.speed, ride.slip) / 26 : Math.hypot(t.ix, t.iy) * (t.sprint ? 0.6 : 0.3);
  const hit = state.rng() < skill * (1 - d / 700) * (1 - 0.6 * moving);
  const off = hit ? 0 : 26 + state.rng() * 20, a = state.rng() * Math.PI * 2;
  state.shots.push([Math.round(from.x), Math.round(from.y), Math.round(t.x + Math.cos(a) * off), Math.round(t.y + Math.sin(a) * off), 0]);
  if (!hit) return;
  if (ride) damageCar(state, ride, COP_DMG, null);
  if (!ride || state.rng() < 0.4) hurtPlayer(state, t, COP_DMG, null);
}

/** One flood fill per hunted player, redone only when they've moved on. */
function flowFor(state, t) {
  const c = t.flow;
  if (!c || (state.tick - c.at > 10 && Math.hypot(c.x - t.x, c.y - t.y) > 20)) t.flow = { at: state.tick, x: t.x, y: t.y, field: flowTo(t.x, t.y) };
  return t.flow.field;
}

function stepCops(state) {
  for (const cop of [...state.cops]) {
    if (cop.fireCd > 0) cop.fireCd -= 1;
    if (cop.gang) { stepGang(state, cop); continue; }
    const t = pickTarget(state, cop);
    const lost = !t || !within(cop, t, 900);
    if (lost) {
      cop.aiming = false;
      cop.leaveAt ||= state.tick + STAND_DOWN;
      if (state.tick >= cop.leaveAt && !players(state).some((p) => within(p, cop, 420))) state.cops.splice(state.cops.indexOf(cop), 1);
      else if (state.tick >= cop.leaveAt + secs(15)) state.cops.splice(state.cops.indexOf(cop), 1);
      continue;
    }
    cop.leaveAt = 0;
    const d = Math.hypot(t.x - cop.x, t.y - cop.y), sees = d < SIGHT && hasLOS(cop.x, cop.y, t.x, t.y);
    const shooting = wantedOf(t) >= 2;
    cop.aiming = sees && shooting && d < COP_RANGE;
    if (cop.aiming) {
      cop.yaw = Math.atan2(t.y - cop.y, t.x - cop.x);
      if (cop.fireCd <= 0) { cop.fireCd = COP_CD + Math.floor(state.rng() * 8); gardaShot(state, cop, t, 0.8); }
    }
    if (!cop.aiming || d > 150) {
      const [gx, gy] = clearRun(cop.x, cop.y, t.x, t.y, 11) ? [t.x, t.y] : flowNext(flowFor(state, t), cop.x, cop.y) ?? [t.x, t.y];
      const a = Math.atan2(gy - cop.y, gx - cop.x), sp = cop.aiming ? 4 : COP_RUN;
      if (!cop.aiming) cop.yaw = a;
      if (d > 20 && !slide(cop, Math.cos(a) * sp, Math.sin(a) * sp, PLAYER_R)) slide(cop, -Math.sin(a) * sp, Math.cos(a) * sp, PLAYER_R);
    }
    // One star is an arrest, not a shootout: they have to lay hands on you.
    const ride = t.carId != null ? carById(state, t.carId) : null;
    if (d < ARREST_RANGE && !shooting && (!ride || Math.abs(ride.speed) < 2)) t.grabbed = state.tick;
  }
  for (const p of players(state)) {
    p.arrest = p.alive && p.grabbed === state.tick ? p.arrest + 1 : Math.max(0, p.arrest - 2);
    if (p.arrest >= ARREST) bust(state, p);
  }
}

/** Not the law: they guard a spot, and only want whoever came to take it. */
function stepGang(state, g) {
  const t = state.players[g.gang];
  const d = t ? Math.hypot(t.x - g.x, t.y - g.y) : Infinity;
  const sees = !!t?.alive && !t.left && d < 420 && hasLOS(g.x, g.y, t.x, t.y);
  if (sees) g.angry = state.tick + secs(6);
  g.aiming = sees && d < COP_RANGE;
  if (g.aiming) {
    g.yaw = Math.atan2(t.y - g.y, t.x - g.x);
    if (g.fireCd <= 0) { g.fireCd = COP_CD + Math.floor(state.rng() * 14); gardaShot(state, g, t, 0.5); }
  }
  if (!t?.alive || !(g.angry > state.tick) || (g.aiming && d < 170)) return;
  const [gx, gy] = clearRun(g.x, g.y, t.x, t.y, 11) ? [t.x, t.y] : flowNext(flowFor(state, t), g.x, g.y) ?? [t.x, t.y];
  const a = Math.atan2(gy - g.y, gx - g.x), sp = g.aiming ? 3 : 7;
  if (!g.aiming) g.yaw = a;
  slide(g, Math.cos(a) * sp, Math.sin(a) * sp, PLAYER_R);
}

function bust(state, p) {
  vacate(state, p);
  const fine = Math.floor(p.money * DEATH_TAX);
  p.alive = false; p.busted = true; p.arrest = 0;
  p.respawnAt = state.tick + RESPAWN;
  p.money -= fine;
  p.ammo = freshAmmo(); p.gun = 0; p.armour = 0;
  failMission(state, p);
  stopInput(p);
  logLine(state, `${nameOf(state, p.id)} was lifted by the Garda.`);
}

function stepHeli(state) {
  const h = state.heli;
  if (!h) return;
  const t = h.gone ? null : pickTarget(state, h);
  if (!t || wantedOf(t) < HELI_STARS) h.gone = true;
  const gx = h.gone ? -500 : t.x - Math.cos(state.tick / 70) * 120, gy = h.gone ? h.y : t.y - Math.sin(state.tick / 70) * 120;
  const dx = gx - h.x, dy = gy - h.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(24, d * 0.09);
  h.x += dx / d * sp; h.y += dy / d * sp;
  if (h.gone) { h.yaw += angleDiff(h.yaw, Math.PI) * 0.1; if (h.x < -400) state.heli = null; return; }
  h.yaw += angleDiff(h.yaw, Math.atan2(t.y - h.y, t.x - h.x)) * 0.12;
  if (h.fireCd > 0) h.fireCd -= 1;
  else if (wantedOf(t) >= 4 && within(h, t, 230) && !roomAt(t.x, t.y)) { h.fireCd = secs(0.8); gardaShot(state, h, t, 0.5); state.shots.at(-1)[4] = 9; }
}

/* ---- pedestrians ---- */

function stepPeds(state) {
  for (let i = 0; i < state.peds.length; i++) {
    const ped = state.peds[i];
    if (ped.dead) {
      if (state.tick >= ped.respawnAt) state.peds[i] = makePed(state);
      continue;
    }
    if ((state.tick + i) % 40 === 0 && !players(state).some((p) => within(p, ped, PED_FAR))) { state.peds[i] = makePed(state); continue; }
    if (state.tick < ped.downUntil || state.tick < ped.pauseUntil) continue;
    const fleeing = state.tick < ped.fleeUntil;
    const yaw = fleeing ? ped.fleeYaw : ped.yaw;
    const sp = fleeing ? PED_FLEE : PED_WALK;
    const nx = ped.x + Math.cos(yaw) * sp, ny = ped.y + Math.sin(yaw) * sp;
    if (fits(nx, ny, PED_R)) { ped.x = nx; ped.y = ny; ped.yaw = yaw; }
    else if (fleeing) ped.fleeYaw += (state.rng() < 0.5 ? -1 : 1) * 1.2;
    else ped.turnAt = 0;
    if (!fleeing && state.tick >= ped.turnAt) stroll(state, ped);
  }
}

/** The indoor crowd hold their places; all they do is die, cower and come back. */
function stepStaff(state) {
  if (state.tick % 10) return;
  for (const q of state.staff) {
    if (q.dead && state.tick >= q.respawnAt && !players(state).some((p) => within(p, q, 300))) q.dead = false;
  }
}

/* ---- tills ---- */

/** The till in reach: { room } if there's one here to empty. */
export function tillAt(p, tills, tick) {
  if (p.carId != null && p.carId >= 0) return null;
  const room = roomAt(p.x, p.y);
  if (!room?.till || !within(p, room.spot, TILL_RANGE) || owns(p.owned, room)) return null;
  return (tills[room.id] ?? 0) > tick ? null : room;
}

function stepTills(state) {
  for (const p of players(state)) {
    if (state.tick % RENT_EVERY === 0 && p.owned) {
      const rent = ESTATE.reduce((n, r) => n + (owns(p.owned, r) ? r.income ?? 0 : 0), 0);
      if (rent) pay(state, p, rent, 'Takings');
    }
    if (!p.rob) continue;
    const room = ROOMS.find((r) => r.id === p.rob.room);
    if (!p.alive || roomAt(p.x, p.y) !== room || !within(p, room.spot, TILL_RANGE + 15)) { p.rob = null; continue; }
    for (const q of state.staff) if (q.room === room.id) q.fleeUntil = state.tick + secs(4);
    if ((p.rob.left -= 1) > 0) continue;
    p.rob = null;
    state.tills[room.id] = state.tick + TILL_BACK;
    pay(state, p, 140 + Math.floor(state.rng() * 320), room.name);
    p.heat = Math.max(p.heat + 20, STAR * 2 + 15);
    tell(state, p, 'alarm');
    state.events.push([-1, 'bell', Math.round(room.spot.x), Math.round(room.spot.y)]);
    logLine(state, `${nameOf(state, p.id)} emptied the till at ${room.name}.`);
    const m = p.mission;
    if (m && MISSION_DEFS[m.def].kind === 'rob') {
      m.stage += 1;
      const left = MISSION_DEFS[m.def].count - m.stage;
      if (left > 0) tell(state, p, 'check', left); else finishMission(state, p);
    }
  }
}

/** Pick a new heading, preferring one that stays on the pavement. */
function stroll(state, ped) {
  ped.turnAt = state.tick + secs(2 + state.rng() * 5);
  for (let i = 0; i < 8; i++) {
    // Streets run square to the map, so people mostly do too.
    const yaw = Math.floor(state.rng() * 4) * Math.PI / 2 + (state.rng() - 0.5) * 0.3;
    const x = ped.x + Math.cos(yaw) * 70, y = ped.y + Math.sin(yaw) * 70;
    ped.yaw = yaw;
    if (fits(x, y, PED_R) && (!onRoad(x, y) || state.rng() < 0.12)) return;
  }
}

function killPed(state, ped) {
  ped.dead = true;
  ped.respawnAt = state.tick + (ped.indoors ? secs(45) : PED_RESPAWN);
  dropLoot(state, 'cash', ped.x, ped.y, 5 + Math.floor(state.rng() * 40));
}

/** Gunfire nearby sends the innocent running, and drivers with them. */
function scatter(state, x, y, r = 280) {
  const inside = roomAt(x, y);
  for (const q of state.staff) if (within(q, { x, y }, r) && inside?.id === q.room) q.fleeUntil = state.tick + secs(6);
  for (const ped of state.peds) {
    if (ped.dead || !within(ped, { x, y }, r)) continue;
    if (state.tick >= ped.fleeUntil) ped.fleeYaw = Math.atan2(ped.y - y, ped.x - x);
    ped.fleeUntil = state.tick + secs(4);
  }
  for (const car of state.cars) if (car.route && within(car, { x, y }, r * 0.7)) car.panicUntil = state.tick + secs(4);
}

/* ============================== pickups ============================== */

function dropLoot(state, kind, x, y, n) {
  if (state.drops.length > 40) state.drops.shift();
  state.drops.push({ id: state.nextId++, kind, x, y, n, until: state.tick + DROP_LIFE });
}

function give(state, p, kind, n) {
  const gun = GUNS.findIndex((g) => g.id === kind);
  if (kind === 'cash') { pay(state, p, n, ''); return true; }
  if (kind === 'health') { if (p.hp >= 100) return false; p.hp = Math.min(100, p.hp + (n ?? 50)); }
  else if (kind === 'armour') { if (p.armour >= ARMOUR_MAX) return false; p.armour = ARMOUR_MAX; }
  else {
    const g = GUNS[gun];
    if (p.ammo[gun] >= g.max) return false;
    const fresh = p.ammo[gun] <= 0;
    p.ammo[gun] = Math.min(g.max, p.ammo[gun] + (n ?? g.ammo));
    if (fresh && gun > p.gun && gun !== RPG && !g.melee) p.gun = gun;
  }
  tell(state, p, 'got', kind);
  return true;
}

function collect(state, p) {
  for (const d of state.drops) {
    if (within(p, d, d.kind === 'cash' ? 30 : 26) && give(state, p, d.kind, d.n)) d.until = 0;
  }
  CRATES.forEach(([kind, x, y], i) => {
    if (state.tick >= state.crates[i] && within(p, { x, y }, 28) && give(state, p, kind)) state.crates[i] = state.tick + CRATE_BACK;
  });
}

/* ============================== guns ============================== */

/** Everything a bullet can hit that isn't a building. */
function targets(state, p) {
  const out = [];
  for (const cop of state.cops) out.push({ x: cop.x, y: cop.y, r: PLAYER_R + 3, cop });
  for (const q of players(state)) if (q.id !== p.id && q.alive && q.carId == null) out.push({ x: q.x, y: q.y, r: PLAYER_R + 3, player: q });
  for (const ped of [...state.peds, ...state.staff]) if (!ped.dead) out.push({ x: ped.x, y: ped.y, r: PED_R + 3, ped });
  for (const car of state.cars) {
    if (car.dead || car.id === p.carId) continue;
    for (const k of specOf(car).bumpers ?? BUMPERS) out.push({ x: car.x + Math.cos(car.yaw) * k, y: car.y + Math.sin(car.yaw) * k, r: 13, car });
  }
  return out;
}

/** Nudge the shot onto someone worth shooting: a little for a mouse, more for a thumb. */
function assistAim(state, p, ox, oy, yaw, range) {
  const cone = p.assist ? 0.24 : 0.045;
  let best = yaw, score = 1;
  for (const t of targets(state, p)) {
    if (t.ped || (t.car && t.car.kind === 'civ' && !playerDriver(t.car))) continue;
    const d = Math.hypot(t.x - ox, t.y - oy);
    if (d > range || d < 5) continue;
    const a = Math.atan2(t.y - oy, t.x - ox), off = Math.abs(angleDiff(yaw, a));
    if (off < cone && off / cone + d / range * 0.4 < score && hasLOS(ox, oy, t.x, t.y)) { best = a; score = off / cone + d / range * 0.4; }
  }
  return best;
}

/**
 * Pull the trigger. The shot goes where you're aiming, or where you face if
 * you aren't. Hitscan, first thing in the way wins, buildings eat the rest.
 * Returns what the first pellet hit, {} for a miss, null if you couldn't fire.
 */
export function applyFire(state, id) {
  const p = state.players[id];
  if (!p || !p.alive || p.left || p.fireCd > 0) return null;
  if (!(p.ammo[p.gun] > 0)) p.gun = 0;
  const gun = GUNS[p.gun];
  p.fireCd = gun.cd;
  if (gun.melee) return swing(state, p, gun);
  p.ammo[p.gun] -= 1;
  if (!(p.ammo[p.gun] > 0) && p.gun === 3) tell(state, p, 'dry');

  const inCar = p.carId != null;
  let yaw = p.aim ?? p.yaw;
  if (!inCar && p.aim != null) p.yaw = p.aim;
  const reach = inCar ? 26 : 0;
  yaw = assistAim(state, p, p.x, p.y, yaw, gun.range);
  const ox = p.x + Math.cos(yaw) * reach, oy = p.y + Math.sin(yaw) * reach;
  scatter(state, ox, oy);
  if (state.cops.some((c) => !c.gang && within(c, p, 400))) p.heat += HEAT.shot;

  if (p.gun === 3) {
    state.rockets.push({ id: state.nextId++, x: ox + Math.cos(yaw) * 18, y: oy + Math.sin(yaw) * 18, yaw, by: id, up: p.aimUp, life: secs(1.6), skip: p.carId });
    state.shots.push([Math.round(ox), Math.round(oy), Math.round(ox), Math.round(oy), 3]);
    return {};
  }
  const list = targets(state, p);
  let first = null;
  for (let i = 0; i < gun.pellets; i++) {
    const hit = bullet(state, p, list, ox, oy, yaw + (state.rng() - 0.5) * 2 * gun.spread, gun);
    first ??= hit;
  }
  return first;
}

/** A hurley: whoever is nearest in front of you, and nobody at all from a car. */
function swing(state, p, gun) {
  if (p.carId != null) return {};
  if (p.aim != null) p.yaw = p.aim;
  state.events.push([-1, 'swing', p.seat, Math.round(p.x), Math.round(p.y)]);
  let best = null, bd = Infinity;
  for (const t of targets(state, p)) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d > gun.range + (t.car ? 8 : 0) || d >= bd || Math.abs(angleDiff(p.yaw, Math.atan2(t.y - p.y, t.x - p.x))) > 1.1) continue;
    if (!hasLOS(p.x, p.y, t.x, t.y)) continue;
    best = t; bd = d;
  }
  if (!best) return {};
  tell(state, p, 'thump');
  strike(state, p, best, gun);
  return best;
}

function bullet(state, p, list, ox, oy, yaw, gun) {
  const dx = Math.cos(yaw), dy = Math.sin(yaw);
  const gi = GUNS.indexOf(gun);
  const h = state.heli;
  if (p.aimUp && h) {
    // Aiming at the sky: only the helicopter is up there.
    const ax = h.x - ox, ay = h.y - oy, f = ax * dx + ay * dy;
    if (f > -40 && f < gun.range && Math.abs(ay * dx - ax * dy) < 34) {
      state.shots.push([Math.round(ox), Math.round(oy), Math.round(h.x), Math.round(h.y), gi + 10]);
      hurtHeli(state, gun.dmg, p.id);
      return { heli: true };
    }
  }
  let wall = gun.range;
  for (let d = 8; d <= gun.range; d += 8) if (bulletBlocked(ox + dx * d, oy + dy * d)) { wall = d; break; }
  let hit = null, at = wall;
  for (const t of list) {
    const ax = t.x - ox, ay = t.y - oy, f = ax * dx + ay * dy, side = ay * dx - ax * dy;
    if (Math.abs(side) > t.r || f < 0) continue;
    const d = f - Math.sqrt(t.r * t.r - side * side);
    if (d < at) { at = Math.max(0, d); hit = t; }
  }
  state.shots.push([Math.round(ox), Math.round(oy), Math.round(ox + dx * at), Math.round(oy + dy * at), gi]);
  if (!hit) return {};
  strike(state, p, hit, gun);
  return hit;
}

function strike(state, p, hit, gun) {
  if (hit.ped) { if (!hit.ped.dead) { killPed(state, hit.ped); p.heat += HEAT.ped; tell(state, p, 'kill'); } }
  else if (hit.cop) { tell(state, p, 'hit'); hurtCop(state, hit.cop, gun.dmg, p.id); }
  else if (hit.player) { p.heat += HEAT.hitPlayer; tell(state, p, 'hit'); hurtPlayer(state, hit.player, gun.dmg, p.id); }
  else if (hit.car) {
    tell(state, p, 'hit');
    if (hit.car.kind === 'garda' && hit.car.driver === 'ai') p.heat += HEAT.hitCop;
    damageCar(state, hit.car, gun.car, p.id);
  }
}

function stepRockets(state) {
  for (const r of [...state.rockets]) {
    let done = (r.life -= 1) <= 0;
    for (let i = 0; i < 4 && !done; i++) {
      r.x += Math.cos(r.yaw) * 8; r.y += Math.sin(r.yaw) * 8;
      if (r.up) {
        if (state.heli && within(state.heli, r, 40)) { hurtHeli(state, 999, r.by); done = true; }
        continue;
      }
      const near = (q, d) => within(q, r, d);
      done = bulletBlocked(r.x, r.y) || state.cops.some((c) => near(c, 18)) || [...state.peds, ...state.staff].some((q) => !q.dead && near(q, 17))
        || state.cars.some((c) => !c.dead && c.id !== r.skip && near(c, 23))
        || players(state).some((q) => q.alive && q.id !== r.by && q.carId == null && near(q, 18));
    }
    if (!done) continue;
    state.rockets.splice(state.rockets.indexOf(r), 1);
    if (!r.up) explode(state, r.x, r.y, r.by);
  }
}

function hurtHeli(state, dmg, byId) {
  const h = state.heli, p = state.players[byId];
  if (!h) return;
  h.hp -= dmg;
  if (p) { p.heat += HEAT.hitCop; tell(state, p, 'hit'); }
  if (h.hp > 0) return;
  state.heli = null;
  state.blockAt += secs(10);
  if (p) { p.heat += HEAT.gardaDown; pay(state, p, 500, 'Helicopter down'); }
  explode(state, clamp(h.x, 0, WORLD_W), clamp(h.y, 0, WORLD_H), byId);
}

function hurtCop(state, cop, dmg, byId) {
  const i = state.cops.indexOf(cop), p = state.players[byId];
  if (i < 0) return;
  cop.hp -= dmg;
  if (cop.gang) {
    cop.angry = state.tick + secs(10);
    if (cop.hp > 0) return;
    state.cops.splice(i, 1);
    dropLoot(state, state.rng() < 0.35 ? 'smg' : 'cash', cop.x, cop.y, 60);
    state.events.push([-1, 'copdown', Math.round(cop.x), Math.round(cop.y), Math.round(cop.yaw * 100), cop.id]);
    if (p) tell(state, p, 'kill');
    const boss = state.players[cop.gang], left = state.cops.filter((c) => c.gang === cop.gang).length;
    if (boss?.mission && left) tell(state, boss, 'check', left);
    if (boss?.mission && !left) finishMission(state, boss);
    return;
  }
  if (p) p.heat = Math.max(p.heat + HEAT.hitCop, STAR * 2);
  if (cop.hp > 0) return;
  state.cops.splice(i, 1);
  dropLoot(state, state.rng() < 0.4 ? 'smg' : 'cash', cop.x, cop.y, 30);
  state.events.push([-1, 'copdown', Math.round(cop.x), Math.round(cop.y), Math.round(cop.yaw * 100)]);
  if (p) { p.heat += HEAT.cop; tell(state, p, 'kill'); }
}

function hurtPlayer(state, p, dmg, byId) {
  if (!p.alive) return;
  const soaked = Math.min(p.armour, dmg * 0.75);
  p.armour -= soaked;
  p.hp -= dmg - soaked;
  p.hurtAt = state.tick;
  tell(state, p, 'hurt', Math.round(dmg));
  if (p.hp <= 0) killPlayer(state, p, byId);
}

/** Out of whatever they're in, at the wheel or not. */
function vacate(state, p) {
  const car = p.carId != null ? carById(state, p.carId) : null;
  if (car) {
    if (car.driver === p.id) car.driver = null;
    car.riders = car.riders.filter((r) => r !== p.id);
  }
  p.carId = null;
  p.drift = 0;
}

const stopInput = (p) => Object.assign(p, { ix: 0, iy: 0, steer: 0, throttle: 0, handbrake: false, trigger: false, pressed: false, aiming: false });

function killPlayer(state, p, byId) {
  p.alive = false; p.busted = false; p.rob = null;
  p.hp = 0; p.armour = 0;
  p.deaths += 1;
  p.respawnAt = state.tick + RESPAWN;
  p.money -= Math.floor(p.money * DEATH_TAX);
  stopInput(p);
  vacate(state, p);
  if (p.mission && MISSION_DEFS[p.mission.def].fatal) failMission(state, p);
  const killer = byId ? state.players[byId] : null;
  if (killer && killer.id !== p.id) {
    killer.kills += 1;
    pay(state, killer, BOUNTY, 'Bounty');
    killer.heat += HEAT.killPlayer;
    logLine(state, `${nameOf(state, p.id)} was wasted by ${nameOf(state, byId)} (+$${BOUNTY}).`);
  } else {
    logLine(state, `${nameOf(state, p.id)} was wasted.`);
  }
}

function respawn(state, p) {
  const at = p.busted ? STATION_DOOR : HOSPITAL_SPAWN;
  for (let i = 0; i < 12; i++) {
    const x = at.x + (i % 4) * 28 - 42, y = at.y + Math.floor(i / 4) * 28;
    if (fits(x, y, PLAYER_R)) { p.x = x; p.y = y; break; }
  }
  p.alive = true; p.busted = false;
  p.hp = 100;
  p.heat = 0;                      // the Garda lose interest in the deceased
  p.arrest = 0;
  p.yaw = Math.PI / 2;
}

export function damageCar(state, car, dmg, byId) {
  if (car.dead) return;
  car.hp -= dmg;
  if (byId) car.lastHit = byId;
  if (car.hp > 0) return;

  car.hp = 0;
  car.dead = true;
  car.speed = 0; car.slip = 0;
  car.rustAt = state.tick + RUST;
  if (car.kind === 'garda' && byId) state.players[byId].heat += HEAT.gardaDown;

  const owner = car.mission ? state.players[car.mission] : null;
  if (owner?.mission) {
    if (MISSION_DEFS[owner.mission.def].kind === 'chase') finishMission(state, owner);
    else failMission(state, owner);
  }
  const inside = [playerDriver(car), ...car.riders].filter(Boolean).map((id) => state.players[id]);
  car.driver = null;
  car.riders = [];
  for (const p of inside) if (p.alive) killPlayer(state, p, byId);
  explode(state, car.x, car.y, byId);
}

/** Anyone standing too close, in or out of a car, has a bad day. */
function explode(state, x, y, byId) {
  const at = { x, y }, p = byId ? state.players[byId] : null;
  state.booms.push([Math.round(x), Math.round(y)]);
  scatter(state, x, y, 420);
  const power = (q) => 1 - 0.6 * Math.hypot(q.x - x, q.y - y) / BOOM_RADIUS;
  for (const q of players(state)) if (q.alive && within(q, at, BOOM_RADIUS)) hurtPlayer(state, q, BOOM_DMG * power(q) * (q.carId != null ? 0.4 : 1), byId);
  for (const ped of [...state.peds, ...state.staff]) if (!ped.dead && within(ped, at, BOOM_RADIUS) && hasLOS(x, y, ped.x, ped.y)) { killPed(state, ped); if (p) p.heat += HEAT.ped / 2; }
  for (const cop of [...state.cops]) if (within(cop, at, BOOM_RADIUS)) hurtCop(state, cop, 90 * power(cop), byId);
  for (const car of [...state.cars]) {
    if (car.dead || !within(car, at, BOOM_RADIUS)) continue;
    const [vx, vy] = velocity(car), d = Math.hypot(car.x - x, car.y - y) || 1, k = 11 * power(car);
    setVelocity(car, vx + (car.x - x) / d * k, vy + (car.y - y) / d * k);
    damageCar(state, car, 105 * power(car), byId);
  }
}

/* ============================== E: use ============================== */

/** The car you could take right now, or null. Locked: the joyrider's — the
    chase is a chase, not a repossession. A friend's car offers you a seat. */
export function carAt(state, id) {
  const p = state.players[id];
  if (!p || !p.alive || p.carId != null) return null;
  let best = null, bestD = Infinity;
  for (const car of state.cars) {
    if (car.dead || car.kind === 'target') continue;
    if (playerDriver(car) && car.riders.length >= 3) continue;
    const d = (car.x - p.x) ** 2 + (car.y - p.y) ** 2;
    if (d < ENTER_RANGE ** 2 && d < bestD && hasLOS(p.x, p.y, car.x, car.y)) { best = car; bestD = d; }
  }
  return best;
}

/** The mission marker `id` is standing on, if they're free to take the job. */
export function markerAt(state, id) {
  const p = state.players[id];
  if (!p || !p.alive || p.mission || p.carId != null) return null;
  for (let i = 0; i < MISSION_DEFS.length; i++) {
    const def = MISSION_DEFS[i];
    if (within(p, def.marker, MARKER_RANGE)) return { def, idx: i };
  }
  return null;
}

/**
 * What there is to buy where you're standing: { name, room, items } or null.
 * p needs x, y, inCar and owned, so the client can ask about itself too.
 */
export function counterAt({ x, y, inCar, owned }) {
  const room = roomAt(x, y);
  if (!room || !within({ x, y }, room.spot, room.kind === 'garage' ? SHOP_RANGE + 15 : SHOP_RANGE)) return null;
  const items = [];
  if (room.kind === 'garage') { if (inCar) items.push(...PRICES.spray); } else if (!inCar && room.shop) items.push(...PRICES[room.shop]);
  if (!inCar && room.price && !owns(owned, room)) {
    items.push({ id: 'deed', label: room.home ? 'Buy the place: a bed, and somewhere to start' : `Buy the business ($${room.income} a minute)`, price: room.price });
  }
  return items.length ? { name: room.name, room, items } : null;
}
export function shopAt(state, id) {
  const p = state.players[id];
  return p?.alive ? counterAt({ x: p.x, y: p.y, inCar: p.carId != null, owned: p.owned }) : null;
}

/** @returns {{ok: boolean, why?: string}} */
export function applyBuy(state, id, itemId) {
  const p = state.players[id], shop = shopAt(state, id);
  const item = shop?.items.find((i) => i.id === itemId);
  const no = (why) => { if (p) tell(state, p, 'nope', why); return { ok: false, why }; };
  if (!item) return no('Nothing for sale here');
  if (p.money < item.price) return no('Not enough cash');
  if (item.id === 'spray') {
    const car = carById(state, p.carId);
    if (car?.driver !== id) return no('Ask the driver');
    if (p.seen) return no('Not while the Garda are watching');
    if (Math.abs(car.speed) > 3) return no('Stop the car first');
    car.hp = specOf(car).hp;
    if (car.paint !== ORANGE) car.paint = (car.paint + 1 + Math.floor(state.rng() * 7)) % 9;
    const m = p.mission && MISSION_DEFS[p.mission.def].kind;
    for (const q of [p, ...car.riders.map((r) => state.players[r])]) if (m !== 'survive') q.heat = 0;
    tell(state, p, 'got', 'spray');
  } else if (item.id === 'chips' || item.id === 'spicebag' || item.id === 'pint') {
    if (!give(state, p, 'health', { chips: 60, spicebag: 100, pint: 40 }[item.id])) return no('You’re grand, you’re full');
  } else if (item.id === 'round') {
    if (!p.seen) p.heat = Math.max(0, p.heat - STAR);
    tell(state, p, 'got', 'round');
  } else if (item.id === 'deed') {
    p.owned |= 1 << ESTATE.indexOf(shop.room);
    tell(state, p, 'got', shop.room.home ? 'home' : 'deed');
    logLine(state, `${nameOf(state, id)} bought ${shop.room.name}.`);
  } else if (item.id.startsWith('fit')) {
    if (p.fit === +item.id[3]) return no('You’re already wearing it');
    p.fit = +item.id[3];
    if (!p.seen) p.heat = Math.max(0, p.heat - STAR * 2);
    tell(state, p, 'got', 'fit');
  } else if (item.id === 'slots') {
    const k = state.rng(), win = k < 0.04 ? 600 : k < 0.24 ? 100 : 0;
    pay(state, p, win - item.price, win ? 'Winner' : 'No luck');
    return { ok: true };
  } else if (!give(state, p, item.id)) return no('You can’t carry any more');
  pay(state, p, -item.price, '');
  return { ok: true };
}

/**
 * The E key: exit the car you're in, else take the job you're standing on,
 * else sleep in your own bed, else rob the till in front of you, else get into
 * the car you're next to. One key, resolved host-side.
 */
export function applyUse(state, id) {
  const p = state.players[id];
  if (!p || !p.alive || p.left) return null;

  if (p.carId != null) {
    const car = carById(state, p.carId);
    if (!car) { p.carId = null; return null; }
    // Step out beside the car — first side that isn't a wall or the river.
    const side = car.yaw - Math.PI / 2;          // right-hand drive
    const spots = [
      [car.x + Math.cos(side) * 34, car.y + Math.sin(side) * 34],
      [car.x - Math.cos(side) * 34, car.y - Math.sin(side) * 34],
      [car.x - Math.cos(car.yaw) * 50, car.y - Math.sin(car.yaw) * 50],
      [car.x + Math.cos(car.yaw) * 50, car.y + Math.sin(car.yaw) * 50],
    ];
    for (const [x, y] of spots) {
      if (!fits(x, y, PLAYER_R)) continue;
      vacate(state, p);
      p.x = x; p.y = y;
      return { exited: car.id };
    }
    return null;                   // wedged in an alley; drive somewhere saner
  }

  const marker = markerAt(state, id);
  if (marker) return startMission(state, p, marker.idx);

  const room = roomAt(p.x, p.y);
  if (room?.home && owns(p.owned, room) && within(p, room.spot, TILL_RANGE)) {
    p.hp = 100; p.arrest = 0;
    if (!p.seen) p.heat = 0;
    tell(state, p, 'got', 'rest');
    return { rested: room.id };
  }
  const till = !p.rob && tillAt(p, state.tills, state.tick);
  if (till) {
    p.rob = { room: till.id, left: TILL_TIME };
    p.heat += HEAT.carjack;
    tell(state, p, 'rob');
    return { robbing: till.id };
  }

  const car = carAt(state, id);
  if (!car) return null;
  p.steer = 0; p.throttle = 0; p.handbrake = false; p.arrest = 0;
  p.carId = car.id;
  if (playerDriver(car)) {
    car.riders.push(id);
    return { entered: car.id, riding: true };
  }
  const jacked = car.driver === 'ai';
  if (jacked) {
    p.heat += car.kind === 'garda' ? HEAT.gardajack : HEAT.carjack;
    evict(state, car, p);
  }
  car.driver = id;
  car.route = null;
  car.reverse = 0; car.crew = 0; car.leaveAt = 0;
  return { entered: car.id, jacked };
}

/** The previous owner lands on the road and legs it. */
function evict(state, car, p) {
  if (car.kind === 'garda') { deploy(state, car, p); return; }
  const far = state.peds.filter((q) => !players(state).some((o) => within(o, q, 500)));
  const ped = far[0];
  const x = car.x + Math.sin(car.yaw) * 30, y = car.y - Math.cos(car.yaw) * 30;
  if (!ped || !fits(x, y, PED_R)) return;
  Object.assign(ped, { x, y, dead: false, fleeYaw: Math.atan2(y - p.y, x - p.x) + 0.4, fleeUntil: state.tick + secs(6) });
}

/* ============================== missions ============================== */

/** Put a car on the road for a job, shoving aside whatever is parked there. */
function jobCar(state, p, opts) {
  state.cars = state.cars.filter((c) => c.driver || c.riders.length || !within(c, opts, 55));
  const car = makeCar(state, { mission: p.id, ...opts });
  state.cars.push(car);
  return car.id;
}

function shuffled(state, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(state.rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function startMission(state, p, idx) {
  const def = MISSION_DEFS[idx];
  // stage: how far through a job with steps you are; hold: ticks held so far.
  const m = { def: idx, endsAt: state.tick + secs(def.secs), targets: null, carId: null, stage: 0, hold: 0 };

  if (def.kind === 'fetch') m.targets = shuffled(state, FETCH_POINTS).slice(0, def.count).map(([x, y]) => ({ x, y }));
  else if (def.kind === 'chase') {
    m.carId = jobCar(state, p, {
      kind: 'target', x: def.spawn.x, y: def.spawn.y, yaw: -Math.PI / 2,
      driver: 'ai', route: { loop: def.loop, wp: def.wp },
    });
  } else if (def.kind === 'race') {
    m.carId = jobCar(state, p, { model: SPORTS, paint: ORANGE, ...def.spawn, yaw: 0 });
    m.targets = Array.from({ length: def.laps }, () => def.cps).flat().map(([x, y]) => ({ x, y }));
  } else if (def.kind === 'taxi') {
    m.carId = jobCar(state, p, { model: TAXI, paint: 3, ...def.spawn, yaw: Math.PI / 2 });
    const far = shuffled(state, TAXI_POINTS);
    // Pick-up, drop-off, pick-up, drop-off, each a decent spin from the last.
    m.targets = [];
    let at = def.spawn;
    for (let i = 0; i < def.count * 2; i++) {
      const n = far.findIndex(([x, y]) => Math.hypot(x - at.x, y - at.y) > (i % 2 ? 650 : 200));
      const [[x, y]] = far.splice(Math.max(0, n), 1);
      m.targets.push(at = { x, y });
    }
  } else if (def.kind === 'boost') {
    const spots = PARKED.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) > 500 && Math.hypot(s.x - def.drop.x, s.y - def.drop.y) > 700);
    m.carId = jobCar(state, p, { model: SPORTS, paint: ORANGE, ...shuffled(state, spots)[0] });
  } else if (def.kind === 'survive') p.heat = Math.max(p.heat, STAR * def.stars + 20);
  else if (def.kind === 'clear') {
    for (const [x, y] of def.foes) {
      makeCop(state, x, y, p.id);
      Object.assign(state.cops.at(-1), { gang: p.id, yaw: Math.PI / 2, angry: 0 });
    }
  }

  p.mission = m;
  tell(state, p, 'job', idx);
  logLine(state, `${nameOf(state, p.id)} took the job: ${def.name}.`);
  return { mission: idx };
}

function stepMissions(state) {
  for (const p of players(state)) {
    const m = p.mission;
    if (!m) continue;
    const def = MISSION_DEFS[m.def];
    const car = m.carId != null ? carById(state, m.carId) : null;
    const driving = car && car.driver === p.id;

    if (state.tick >= m.endsAt) {
      if (def.kind === 'survive' && p.alive) finishMission(state, p);
      else failMission(state, p);
      continue;
    }
    if (!p.alive) continue;        // the clock keeps running while you respawn

    if (def.kind === 'delivery') {
      if (within(p, def.drop, DROP_RANGE)) finishMission(state, p);
    } else if (def.kind === 'fetch') {
      const before = m.targets.length;
      m.targets = m.targets.filter((t) => !within(p, t, PICKUP_RANGE));
      if (m.targets.length < before) tell(state, p, 'check', m.targets.length);
      if (!m.targets.length) finishMission(state, p);
    } else if (def.kind === 'race') {
      // The clock starts when you do, not while you're running to the car.
      if (!m.stage) { m.endsAt = state.tick + secs(def.secs); if (driving) m.stage = 1; else if (!within(p, car, 700)) failMission(state, p); }
      if (driving && within(p, m.targets[0], 85)) {
        m.targets.shift();
        tell(state, p, 'check', m.targets.length);
        if (!m.targets.length) finishMission(state, p, Math.floor((m.endsAt - state.tick) / TICK_HZ) * 25);
      }
    } else if (def.kind === 'taxi') {
      if (driving && within(p, m.targets[0], 62) && Math.abs(car.speed) < 2.5) {
        m.targets.shift();
        m.stage += 1;
        if (m.stage % 2 === 0) pay(state, p, 60 + Math.floor((m.endsAt - state.tick) / TICK_HZ) * 3, 'Fare');
        m.endsAt = state.tick + secs(def.secs);
        tell(state, p, 'check', m.targets.length);
        if (!m.targets.length) finishMission(state, p);
      }
    } else if (def.kind === 'boost') {
      if (driving && !m.stage) { m.stage = 1; p.heat = Math.max(p.heat, STAR * 2 + 30); tell(state, p, 'check', 1); }
      if (car && within(car, def.drop, DROP_RANGE) && Math.abs(car.speed) < 6) {
        const mint = clamp(car.hp / specOf(car).hp, 0.25, 1);
        if (driving) vacate(state, p);
        finishMission(state, p, Math.round(def.reward * (mint - 1)));
      }
    } else if (def.kind === 'survive') p.heat = Math.max(p.heat, STAR * def.stars + 5);
    else if (def.kind === 'heist') {
      if (!m.stage) {
        m.hold = within(p, def.marker, 80) ? m.hold + 1 : Math.max(0, m.hold - 1);
        if (m.hold >= secs(def.hold)) {
          m.stage = 1;
          p.heat = Math.max(p.heat, STAR * def.stars + 40);
          tell(state, p, 'check', 1);
          logLine(state, `The alarm is going at the Bank of Ireland!`);
        }
      } else if (within(p, def.drop, DROP_RANGE + 15)) { p.heat = Math.min(p.heat, STAR); finishMission(state, p); }
    }
    // 'chase' completes from damageCar when the target dies, 'clear' from
    // hurtCop when the last of them does, and 'rob' from stepTills.
  }
}

/** Everyone who came along gets the same money, so bring your friends. */
function finishMission(state, p, bonus = 0) {
  const def = MISSION_DEFS[p.mission.def], total = def.reward + bonus;
  const crew = players(state).filter((q) => q !== p && q.alive && !q.mission && within(q, p, 260));
  pay(state, p, total, def.name);
  tell(state, p, 'passed', p.mission.def, total);
  for (const q of crew) { pay(state, q, total, def.name); tell(state, q, 'passed', p.mission.def, total); }
  logLine(state, `${nameOf(state, p.id)}${crew.length ? ` and ${crew.map((q) => nameOf(state, q.id)).join(', ')}` : ''} finished ${def.name} — $${total.toLocaleString('en-IE')}.`);
  endMission(state, p);
}

function failMission(state, p) {
  if (!p.mission) return;
  const def = MISSION_DEFS[p.mission.def];
  tell(state, p, 'failed', p.mission.def);
  logLine(state, `${nameOf(state, p.id)} blew the ${def.name} job.`);
  endMission(state, p);
}

/** Tear a job down without judging it. Its car vanishes unless someone's in it. */
function endMission(state, p) {
  const m = p.mission;
  p.mission = null;
  if (m) state.cops = state.cops.filter((c) => c.gang !== p.id);
  if (m?.carId == null) return;
  const car = carById(state, m.carId);
  if (!car) return;
  car.mission = null;
  if (!car.dead && !playerDriver(car) && !car.riders.length) state.cars.splice(state.cars.indexOf(car), 1);
}

/** Where the gold line on your map leads: { x, y } or null. */
export function objective(state, p) {
  const m = p.mission;
  if (!m) return null;
  const def = MISSION_DEFS[m.def], car = m.carId != null ? carById(state, m.carId) : null;
  if (car && def.kind !== 'chase' && car.driver !== p.id) return car;
  switch (def.kind) {
    case 'delivery': case 'boost': return def.drop;
    case 'chase': return car;
    case 'fetch': return m.targets.reduce((a, t) => (dist2(t, p) < dist2(a, p) ? t : a));
    case 'race': case 'taxi': return m.targets[0];
    case 'heist': return m.stage ? def.drop : def.marker;
    case 'clear': return state.cops.filter((c) => c.gang === p.id).reduce((a, c) => (!a || dist2(c, p) < dist2(a, p) ? c : a), null);
    case 'rob': return ROOMS.filter((r) => r.till && !((state.tills[r.id] ?? 0) > state.tick) && !owns(p.owned, r)).map((r) => r.spot)
      .reduce((a, t) => (!a || dist2(t, p) < dist2(a, p) ? t : a), null);
    default: return null;
  }
}

/* ============================== helpers ============================== */

const players = (state) => state.seats
  .map((s) => state.players[s.id])
  .filter((p) => p && !p.left);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const within = (a, b, r) => dist2(a, b) <= r * r;
export const angleDiff = (from, to) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const nameOf = (state, id) => state.seats.find((s) => s.id === id)?.name || 'Someone';

function logLine(state, text) {
  state.log.push(text);
  state.lines = (state.lines || 0) + 1;
  if (state.log.length > 40) state.log.shift();
}
