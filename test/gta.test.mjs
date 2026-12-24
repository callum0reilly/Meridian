// Tests for the GTA: Dublin rules and city geometry.
// Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createState, addPlayer, applyLeave,
  setFootInput, setDriveInput, applyFire, applyUse,
  step, stepCarPhysics, damageCar, drainFx, wantedOf, secs, setAim, setGun, applyBuy, objective, carAt,
  PLAYER_R, CAR_R, GUNS, PRICES, PED_COUNT, TRAFFIC_COUNT, ORANGE,
} from '../js/games/gta/rules.js';
import {
  fits, hasLOS, spawnPoint,
  PARKED, MISSION_DEFS, HOSPITAL_SPAWN, SHOPS, CRATES, TAXI_POINTS, FETCH_POINTS, LOOPS, STREETS, route,
} from '../js/games/gta/city.js';

/* ---------------- helpers ---------------- */

const SEATS = [
  { id: 'host', name: 'Cal', color: 'red' },
  { id: 'c2', name: 'Byrne', color: 'blue' },
];

const mk = (seats = SEATS, seed = 42) => createState(seats, { seed });
const run = (g, n) => { for (let i = 0; i < n; i++) step(g); };

/** Park a player somewhere specific for a test. */
const put = (g, id, x, y, yaw = 0) => {
  const p = g.players[id];
  p.x = x; p.y = y; p.yaw = yaw;
  return p;
};

/** Kill the ambient pedestrians so a test about shooting is only about the
    target it planted. */
const clearPeds = (g) => {
  for (const ped of g.peds) { ped.dead = true; ped.respawnAt = Infinity; }
};

/* ---------------- geometry ---------------- */

test('the city is standable where it should be, and not where it should not', () => {
  assert.equal(fits(1655, 660, PLAYER_R), true);   // spawn plaza
  assert.equal(fits(200, 280, PLAYER_R), false);   // inside a terrace block
  assert.equal(fits(1000, 940, PLAYER_R), false);  // in the Liffey
  assert.equal(fits(1540, 940, CAR_R), true);      // on O'Connell Bridge
});

test('buildings block line of sight; open street does not', () => {
  assert.equal(hasLOS(1300, 660, 1460, 660), false);  // through the GPO
  assert.equal(hasLOS(150, 60, 300, 60), true);
});

test('every spawn point, parked car and mission marker is on walkable ground', () => {
  for (let i = 0; i < 8; i++) {
    const at = spawnPoint(i);
    assert.equal(fits(at.x, at.y, PLAYER_R), true, `spawn ${i}`);
  }
  for (const p of PARKED) {
    assert.equal(fits(p.x, p.y, CAR_R), true, `parked at ${p.x},${p.y}`);
  }
  for (const def of MISSION_DEFS) {
    assert.equal(fits(def.marker.x, def.marker.y, PLAYER_R), true, `marker ${def.id}`);
  }
});

test('every lane, street, shop, crate and job stop is clear of the walls', () => {
  const line = (a, b, what) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t <= d; t += 8) {
      const x = a[0] + (b[0] - a[0]) * t / d, y = a[1] + (b[1] - a[1]) * t / d;
      assert.ok(fits(x, y, CAR_R), `${what} blocked at ${x | 0},${y | 0}`);
    }
  };
  LOOPS.forEach((l, i) => l.forEach((p, j) => line(p, l[(j + 1) % l.length], `loop ${i}`)));
  STREETS.forEach(([a, b]) => line(a, b, 'street'));
  for (const s of SHOPS) assert.ok(fits(s.x, s.y, s.id === 'spray' ? CAR_R : PLAYER_R), s.name);
  for (const [k, x, y] of CRATES) assert.ok(fits(x, y, PLAYER_R), `${k} ${x},${y}`);
  for (const [x, y] of [...TAXI_POINTS, ...FETCH_POINTS]) assert.ok(fits(x, y, PLAYER_R), `stop ${x},${y}`);
  for (const d of MISSION_DEFS) {
    for (const p of [d.drop, d.spawn, ...(d.cps || []).map(([x, y]) => ({ x, y }))]) if (p) assert.ok(fits(p.x, p.y, CAR_R), `${d.id} ${p.x},${p.y}`);
  }
});

test('route finds a way by street between any two corners of the city', () => {
  for (const [a, b] of [[[60, 840], [2540, 1940]], [[425, 135], [110, 1750]], [[2390, 425], [60, 1040]]]) {
    const r = route(...a, ...b);
    assert.deepEqual(r.at(-1), b);
    for (let i = 1; i < r.length; i++) assert.ok(hasLOS(...r[i - 1], ...r[i]), `leg ${i} of ${JSON.stringify(r)}`);
  }
});

/* ---------------- setup ---------------- */

test('createState deals players, traffic and pedestrians onto valid ground', () => {
  const g = mk();
  assert.equal(Object.keys(g.players).length, 2);
  for (const p of Object.values(g.players)) {
    assert.equal(fits(p.x, p.y, PLAYER_R), true);
    assert.equal(p.hp, 100);
    assert.equal(p.money, 0);
  }
  assert.equal(g.cars.length, PARKED.length + TRAFFIC_COUNT);
  for (const c of g.cars) assert.equal(fits(c.x, c.y, CAR_R), true, `car ${c.id}`);
  assert.equal(g.peds.length, PED_COUNT);
});

test('the same seed builds the same city twice', () => {
  const a = mk(SEATS, 7), b = mk(SEATS, 7);
  assert.deepEqual(a.peds.map((p) => [p.x, p.y]), b.peds.map((p) => [p.x, p.y]));
  assert.deepEqual(a.cars.map((c) => c.model), b.cars.map((c) => c.model));
});

/* ---------------- on foot ---------------- */

test('walking moves you, sprinting moves you faster', () => {
  const g = mk();
  const p = put(g, 'host', 150, 60);
  setFootInput(g, 'host', 1, 0, false);
  run(g, 10);
  const walked = p.x - 150;
  assert.ok(walked > 50, `walked ${walked}`);

  put(g, 'host', 150, 60);
  setFootInput(g, 'host', 1, 0, true);
  run(g, 10);
  assert.ok(p.x - 150 > walked, 'sprint should outrun a walk');
});

test('walls stop you, and a diagonal slides along them', () => {
  const g = mk();
  const p = put(g, 'host', 360, 280);       // just east of a terrace block
  setFootInput(g, 'host', -1, 0, false);
  run(g, 40);
  assert.ok(p.x > 351, `pushed into the wall to ${p.x}`);

  const y0 = p.y;
  setFootInput(g, 'host', -1, 1, false);
  run(g, 10);
  assert.ok(p.y > y0, 'should slide south along the wall');
  assert.ok(p.x > 351, 'still outside the wall');
});

/* ---------------- cars ---------------- */

test('car physics: top speed is clamped and steering turns the nose', () => {
  const car = { x: 2200, y: 1040, yaw: 0, speed: 0, kind: 'civ' };
  let top = 0;
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(car, 0, 1);
    top = Math.max(top, Math.abs(car.speed));
  }
  assert.ok(top <= 26.01, `top speed ${top}`);

  const yaw0 = car.yaw;
  for (let i = 0; i < 10; i++) stepCarPhysics(car, 1, 1);
  assert.ok(car.yaw > yaw0, 'steering right should raise yaw');
});

test('hitting a wall reports an impact and kills the speed', () => {
  const car = { x: 380, y: 280, yaw: Math.PI, speed: 20, kind: 'civ' };
  let impact = 0;
  for (let i = 0; i < 5; i++) impact = Math.max(impact, stepCarPhysics(car, 0, 0));
  assert.ok(impact > 0, 'no impact reported');
  assert.ok(Math.abs(car.speed) < 20, 'speed should not survive the wall');
});

test('enter a parked car, drive it, get back out', () => {
  const g = mk();
  const car = g.cars.find((c) => c.x === 2380 && c.y === 440);
  assert.ok(car, 'the Mater kerb car exists');
  const p = put(g, 'host', 2380, 480);

  const res = applyUse(g, 'host');
  assert.equal(res?.entered, car.id);
  assert.equal(p.carId, car.id);
  assert.equal(car.driver, 'host');

  setDriveInput(g, 'host', 0, 1);
  run(g, secs(1));
  assert.ok(car.y > 520, `drove to y=${car.y}`);
  // The body syncs to the car at the top of each tick, so it can trail by
  // at most one tick of travel.
  assert.ok(Math.abs(p.y - car.y) < 30, 'the body rides with the car');

  const out = applyUse(g, 'host');
  assert.ok(out?.exited);
  assert.equal(p.carId, null);
  assert.equal(car.driver, null);
});

test('carjacking a driven car heats you up', () => {
  const g = mk();
  const traffic = g.cars.find((c) => c.driver === 'ai');
  put(g, 'host', traffic.x, traffic.y - 40);
  const res = applyUse(g, 'host');
  assert.equal(res?.jacked, true);
  assert.equal(traffic.driver, 'host');
  assert.equal(traffic.route, null);
  assert.ok(g.players.host.heat >= 30);
});

/* ---------------- guns and heat ---------------- */

test('shooting a pedestrian kills them and earns a wanted star', () => {
  const g = mk();
  clearPeds(g);
  g.peds[0] = {
    x: 220, y: 60, yaw: 0, turnAt: 0,
    dead: false, respawnAt: 0, fleeUntil: 0, fleeYaw: 0,
  };
  const p = put(g, 'host', 150, 60, 0);

  applyFire(g, 'host');
  assert.equal(g.peds[0].dead, true);
  assert.equal(wantedOf(p), 1);
});

test('a shot fired between ticks still reaches the next snapshot, once', () => {
  const g = mk();
  clearPeds(g);
  put(g, 'host', 150, 60, 0);
  applyFire(g, 'host');
  damageCar(g, g.cars[0], 999, null);
  run(g, 3);                          // a slow host can run several ticks per snapshot
  const fx = drainFx(g);
  assert.equal(fx.shots.length, 1);
  assert.ok(fx.booms.length >= 1);
  assert.deepEqual(drainFx(g), { shots: [], booms: [], events: [] });
});

test('heat cools back to zero on its own', () => {
  const g = mk();
  const p = put(g, 'host', 150, 60);
  p.heat = 10;
  run(g, secs(2));
  assert.equal(p.heat, 0);
  assert.equal(wantedOf(p), 0);
});

test('stars summon the Garda', () => {
  const g = mk();
  const p = put(g, 'host', 150, 60);
  p.heat = 200;
  run(g, secs(5));
  const force = g.cars.filter((c) => c.kind === 'garda');
  assert.ok(force.length >= 1 && force.length <= 5, `${force.length} cars responded`);
});

test('shooting a player: damage, a bounty, and a bed in the Mater', () => {
  const g = mk();
  clearPeds(g);
  const p = put(g, 'host', 150, 60, 0);
  const q = put(g, 'c2', 230, 60);

  p.fireCd = 0;
  applyFire(g, 'host');
  assert.equal(q.hp, 80);

  for (let i = 0; i < 4; i++) { p.fireCd = 0; applyFire(g, 'host'); }
  assert.equal(q.alive, false);
  assert.equal(q.deaths, 1);
  assert.equal(p.kills, 1);
  assert.equal(p.money, 200);

  run(g, secs(6));
  assert.equal(q.alive, true);
  assert.equal(q.hp, 100);
  const d = Math.hypot(q.x - HOSPITAL_SPAWN.x, q.y - HOSPITAL_SPAWN.y);
  assert.ok(d < 200, `respawned ${d} from the Mater`);
});

/* ---------------- missions ---------------- */

test('Post Run: deliver to Trinity, get paid', () => {
  const g = mk();
  put(g, 'host', MISSION_DEFS[0].marker.x, MISSION_DEFS[0].marker.y);
  const res = applyUse(g, 'host');
  assert.equal(res?.mission, 0);
  assert.ok(g.players.host.mission);

  put(g, 'host', MISSION_DEFS[0].drop.x, MISSION_DEFS[0].drop.y);
  step(g);
  assert.equal(g.players.host.mission, null);
  assert.equal(g.players.host.money, MISSION_DEFS[0].reward);
});

test('a mission that times out pays nothing', () => {
  const g = mk();
  put(g, 'host', MISSION_DEFS[0].marker.x, MISSION_DEFS[0].marker.y);
  applyUse(g, 'host');
  put(g, 'host', 150, 60);            // wander off and ignore the job
  run(g, secs(MISSION_DEFS[0].secs) + 2);
  assert.equal(g.players.host.mission, null);
  assert.equal(g.players.host.money, 0);
});

test('Joyrider: wrecking the target car completes the chase', () => {
  const g = mk();
  put(g, 'host', MISSION_DEFS[1].marker.x, MISSION_DEFS[1].marker.y);
  const res = applyUse(g, 'host');
  assert.equal(res?.mission, 1);
  const target = g.cars.find((c) => c.kind === 'target');
  assert.ok(target, 'the joyrider spawned');

  damageCar(g, target, 999, 'host');
  assert.equal(target.dead, true);
  assert.equal(g.players.host.mission, null);
  assert.equal(g.players.host.money, MISSION_DEFS[1].reward);
});

test('Green Errands: collect every parcel', () => {
  const g = mk();
  const p = put(g, 'host', MISSION_DEFS[2].marker.x, MISSION_DEFS[2].marker.y);
  const res = applyUse(g, 'host');
  assert.equal(res?.mission, 2);
  assert.equal(p.mission.targets.length, MISSION_DEFS[2].count);

  for (let guard = 0; guard < 10 && p.mission; guard++) {
    const t = p.mission.targets[0];
    p.x = t.x; p.y = t.y;
    step(g);
  }
  assert.equal(p.mission, null);
  assert.equal(p.money, MISSION_DEFS[2].reward);
});

test('wrecks rust away and the kerb restocks', () => {
  const g = mk();
  const car = g.cars.find((c) => c.x === 2380 && c.y === 440);
  damageCar(g, car, 999, null);
  assert.equal(car.dead, true);

  run(g, secs(31));
  assert.equal(g.cars.includes(car), false, 'the wreck should be towed');

  run(g, secs(21));
  const live = g.cars.filter((c) => c.kind === 'civ' && !c.dead).length;
  assert.ok(live >= 14, `only ${live} drivable cars left in Dublin`);
});

/** Walk up to a job, take it, and hand back its definition. */
const take = (g, id, kind) => {
  const idx = MISSION_DEFS.findIndex((d) => d.kind === kind), def = MISSION_DEFS[idx];
  put(g, id, def.marker.x, def.marker.y);
  assert.equal(applyUse(g, id)?.mission, idx);
  return def;
};
/** Teleport the job car, player at the wheel, to a point and let a tick pass. */
const teleport = (g, p, at) => {
  const car = g.cars.find((c) => c.id === p.mission.carId);
  car.x = at.x; car.y = at.y; car.speed = 0; car.slip = 0; car.driver = p.id;
  p.carId = car.id;
  run(g, 2);
};

test('Grand Prix: the clock waits for you, and every checkpoint counts', () => {
  const g = mk([SEATS[0]]), p = g.players.host, def = take(g, 'host', 'race');
  run(g, secs(3));
  assert.equal(p.mission.endsAt, g.tick + secs(def.secs), 'the race should not have started');
  assert.equal(p.mission.targets.length, def.cps.length * def.laps);
  for (let i = 0; i < 40 && p.mission; i++) teleport(g, p, p.mission.targets[0]);
  assert.equal(p.mission, null);
  assert.ok(p.money > def.reward, `time left should pay extra: ${p.money}`);
});

test('Nitelink: three fares, each with a tip', () => {
  const g = mk([SEATS[0]]), p = g.players.host, def = take(g, 'host', 'taxi');
  for (let i = 0; i < 12 && p.mission; i++) teleport(g, p, p.mission.targets[0]);
  assert.equal(p.mission, null);
  assert.ok(p.money > def.reward + 3 * 60, `${p.money}`);
});

test('Gone in 90: a dented car is worth less, and stealing it is noticed', () => {
  const g = mk([SEATS[0]]), p = g.players.host, def = take(g, 'host', 'boost');
  const car = g.cars.find((c) => c.id === p.mission.carId);
  assert.equal(car.paint, ORANGE);
  assert.equal(objective(g, p), car);
  teleport(g, p, { x: 1590, y: 300 });
  assert.ok(wantedOf(p) >= 2);
  assert.deepEqual(objective(g, p), def.drop);
  car.hp /= 2;
  teleport(g, p, def.drop);
  assert.equal(p.mission, null);
  assert.ok(p.money > 0 && p.money < def.reward * 0.6, `${p.money}`);
  assert.equal(p.carId, null);
});

test('Slag the Guards: outlasting them pays, dying does not', () => {
  const g = mk([SEATS[0]]), p = g.players.host, def = take(g, 'host', 'survive');
  assert.equal(wantedOf(p), def.stars);
  for (let i = 0; i <= secs(def.secs) + 1; i++) { p.hp = 100; step(g); }
  assert.equal(p.mission, null);
  assert.ok(p.money >= def.reward);

  const h = mk([SEATS[0]]), q = h.players.host;
  take(h, 'host', 'survive');
  q.hp = 1; q.heat = 350;
  run(h, secs(60));
  assert.ok(q.deaths >= 1);
  assert.equal(q.mission, null);
  assert.equal(q.money, 0);
});

test('The Bank Job: hold, leg it, and the whole crew gets paid', () => {
  const g = mk(), p = g.players.host, q = g.players.c2, def = take(g, 'host', 'heist');
  run(g, secs(def.hold) + 1);
  assert.equal(p.mission.stage, 1);
  assert.ok(wantedOf(p) >= def.stars);
  put(g, 'host', def.drop.x, def.drop.y); put(g, 'c2', def.drop.x + 60, def.drop.y);
  step(g);
  assert.equal(p.mission, null);
  assert.equal(p.money, def.reward);
  assert.equal(q.money, def.reward);
});

/* ---------------- handling, guns, shops, the law ---------------- */

test('the handbrake slides the car; without it the tyres bite', () => {
  const go = (hb) => {
    const car = { x: 300, y: 1040, yaw: 0, speed: 20, slip: 0, kind: 'civ', model: 1 };
    let slip = 0;
    for (let i = 0; i < 8; i++) { stepCarPhysics(car, 0.6, 1, hb); slip = Math.max(slip, Math.abs(car.slip)); }
    return slip;
  };
  assert.ok(go(true) > 5, `handbrake slip ${go(true)}`);
  assert.ok(go(true) > go(false) * 2, `${go(true)} vs ${go(false)}`);
});

test('a click shorter than a tick still fires exactly once', () => {
  const g = mk();
  put(g, 'host', 150, 60, 0);
  setAim(g, 'host', { aim: 0, trigger: true });
  setAim(g, 'host', { aim: 0, trigger: false });
  run(g, 20);
  assert.equal(drainFx(g).shots.length, 1);
});

test('shots go where you aim, not where you face; automatics keep firing', () => {
  const g = mk();
  clearPeds(g);
  const p = put(g, 'host', 150, 60, Math.PI), q = put(g, 'c2', 300, 60);
  assert.equal(setGun(g, 'host', 1), false, 'no SMG yet');
  p.ammo[1] = 5;
  assert.equal(setGun(g, 'host', 1), true);
  setAim(g, 'host', { aim: 0, aiming: true, trigger: true });
  run(g, 20);
  assert.ok(q.hp < 100);
  assert.equal(p.ammo[1], 0);
  assert.equal(p.gun, 0, 'an empty gun falls back to the pistol');
});

test('a rocket flies, then flattens what it reaches', () => {
  const g = mk();
  const p = put(g, 'host', 1655, 660, 0), car = g.cars.find((c) => c.kind === 'civ' && !c.driver);
  Object.assign(car, { x: 1655, y: 400, yaw: 0, hp: 90 });
  p.ammo[3] = 1; p.gun = 3; p.aim = -Math.PI / 2;
  applyFire(g, 'host');
  assert.equal(car.dead, false);
  run(g, 14);
  assert.equal(car.dead, true);
  assert.equal(p.alive, true);
});

test('armour soaks most of a hit', () => {
  const g = mk();
  clearPeds(g);
  put(g, 'host', 150, 60, 0);
  const q = put(g, 'c2', 230, 60);
  q.armour = 100;
  applyFire(g, 'host');
  assert.equal(q.hp, 95);
  assert.equal(q.armour, 85);
});

test('shops: you need the cash, and to be at the counter', () => {
  const g = mk([SEATS[0]]), p = g.players.host, guns = SHOPS.find((s) => s.id === 'guns');
  p.money = 400;
  assert.equal(applyBuy(g, 'host', 'smg').ok, false, 'not from across town');
  put(g, 'host', guns.x, guns.y);
  assert.equal(applyBuy(g, 'host', 'rpg').ok, false);
  assert.equal(applyBuy(g, 'host', 'smg').ok, true);
  assert.equal(p.money, 400 - PRICES.guns[0].price);
  assert.equal(p.ammo[1], GUNS[1].ammo);
});

test('a respray fixes the car and loses the Garda, unless they are watching', () => {
  const g = mk([SEATS[0]]), p = g.players.host, shop = SHOPS.find((s) => s.id === 'spray');
  const car = g.cars.find((c) => c.kind === 'civ' && !c.driver);
  Object.assign(car, { x: shop.x, y: shop.y, hp: 30, driver: 'host' });
  put(g, 'host', shop.x, shop.y);
  Object.assign(p, { carId: car.id, money: 500, heat: 200, seen: true });
  assert.equal(applyBuy(g, 'host', 'spray').ok, false);
  p.seen = false;
  assert.equal(applyBuy(g, 'host', 'spray').ok, true);
  assert.equal(p.heat, 0);
  assert.ok(car.hp >= 90);
});

test('one star is an arrest: they lift you, fine you and take the guns', () => {
  const g = mk([SEATS[0]]), p = put(g, 'host', 1655, 660);
  Object.assign(p, { money: 1000, gun: 1 });
  p.ammo[1] = 50;
  for (let i = 0; i < secs(40) && p.alive; i++) { p.heat = 80; step(g); }
  assert.equal(p.alive, false);
  assert.equal(p.busted, true);
  assert.equal(p.deaths, 0);
  assert.equal(p.money, 900);
  assert.equal(p.ammo[1], 0);
  run(g, secs(6));
  assert.equal(p.alive, true);
  assert.equal(p.heat, 0);
});

test('the Garda come round by the bridge, not through the Liffey', () => {
  const g = mk([SEATS[0]], 3), p = put(g, 'host', 1100, 1040);
  g.cars = [];
  g.cars.push({ ...mk().cars[0], id: 900, kind: 'garda', x: 1100, y: 840, yaw: 0, driver: 'ai', crew: 1, hp: 130 });
  let near = Infinity;
  for (let i = 0; i < secs(25); i++) {
    p.hp = 100; p.heat = 80; p.arrest = 0;
    step(g);
    for (const c of g.cops) near = Math.min(near, Math.hypot(c.x - p.x, c.y - p.y));
  }
  assert.ok(near < 60, `closest guard got within ${near}`);
});

test('a lane too narrow for a squad car is no hiding place', () => {
  const g = mk([SEATS[0]], 5), p = put(g, 'host', 1100, 1210);
  for (let i = 0; i < secs(60) && p.alive; i++) { p.heat = 80; step(g); }
  assert.equal(p.busted, true);
});

test('three stars bring the helicopter; losing the heat sends it home', () => {
  const g = mk([SEATS[0]]), p = put(g, 'host', 1655, 660);
  p.heat = 230;
  run(g, 5);
  assert.ok(g.heli);
  p.heat = 0;
  run(g, secs(20));
  assert.equal(g.heli, null);
});

test('hiding cools you down much faster than being watched', () => {
  const g = mk([SEATS[0]]), p = put(g, 'host', 60, 1960);
  p.heat = 60; p.seen = false; run(g, 1); const hidden = 60 - p.heat;
  p.heat = 60; p.seen = true; run(g, 1); const watched = 60 - p.heat;
  assert.ok(hidden > watched * 3);
});

test('friends can ride along, shoot, and both die if it goes up', () => {
  const g = mk();
  const car = g.cars.find((c) => c.x === 2380 && c.y === 440);
  put(g, 'host', 2380, 480); applyUse(g, 'host');
  put(g, 'c2', 2380, 480);
  assert.equal(carAt(g, 'c2'), car);
  assert.equal(applyUse(g, 'c2')?.riding, true);
  setDriveInput(g, 'host', 0, 1);
  run(g, 15);
  const q = g.players.c2;
  assert.ok(Math.hypot(q.x - car.x, q.y - car.y) < 1);
  assert.ok(applyFire(g, 'c2'));
  damageCar(g, car, 999, null);
  assert.equal(g.players.host.alive, false);
  assert.equal(q.alive, false);
  assert.deepEqual(car.riders, []);
});

test('ten busy minutes: nothing leaves the map, sticks in a wall or piles up', () => {
  const g = mk(SEATS, 9);
  for (let i = 0; i < secs(600); i++) {
    if (i % 200 === 0) g.players.host.heat = (i / 200 % 6) * 72;
    step(g);
    if (i % 40) continue;
    for (const o of [...g.cars.filter((c) => !c.dead), ...g.cops, ...g.peds, ...Object.values(g.players)]) {
      assert.ok(Number.isFinite(o.x + o.y + o.yaw) && fits(o.x, o.y, 10), `lost at ${o.x},${o.y}`);
    }
    assert.ok(g.cars.length < 60 && g.cops.length < 20 && g.drops.length <= 41);
    drainFx(g);
  }
});

/* ---------------- coming and going ---------------- */

test('leaving mid-drive abandons the car; a late friend can drop in', () => {
  const g = mk();
  const car = g.cars.find((c) => c.x === 2380 && c.y === 440);
  put(g, 'host', 2380, 480);
  applyUse(g, 'host');
  assert.equal(car.driver, 'host');

  applyLeave(g, 'host');
  assert.equal(g.players.host.left, true);
  assert.equal(car.driver, null);

  addPlayer(g, { id: 'c3', name: 'Late', color: 'green' });
  assert.equal(g.seats.length, 3);
  const late = g.players.c3;
  assert.ok(late);
  assert.equal(fits(late.x, late.y, PLAYER_R), true);
  run(g, 5);                          // and the world keeps turning
  assert.equal(late.alive, true);
});
