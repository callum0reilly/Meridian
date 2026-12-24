// Tests for the parts of GTA: Dublin you bump into, walk into and hold up.
// Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createState, setFootInput, stepFoot, setAim, applyUse, applyBuy, applyFire, applySave, step, secs, wantedOf, drainFx, counterAt, carAt,
  separate, halfLength, PLAYER_R, CAR_R, ESTATE, owns, GUNS,
} from '../js/games/gta/rules.js';
import {
  fits, hasLOS, bulletBlocked, roomAt, flowTo, flowNext, route, ROOMS, DOORS, SOLIDS, MISSION_DEFS, WORLD_W, WORLD_H,
} from '../js/games/gta/city.js';

const mk = (seed = 42, seats = [{ id: 'host', name: 'Cal', color: 'red' }]) => createState(seats, { seed });
const run = (g, n) => { for (let i = 0; i < n; i++) step(g); };
const put = (g, x, y, yaw = 0, id = 'host') => Object.assign(g.players[id], { x, y, yaw });
/** An empty street: nobody and nothing but the player. */
const alone = (g) => { for (const q of g.peds) { q.dead = true; q.respawnAt = Infinity; } g.cars = []; return g; };
const ped = (x, y) => ({ x, y, yaw: 0, turnAt: Infinity, dead: false, respawnAt: 0, fleeUntil: 0, fleeYaw: 0, downUntil: 0, pauseUntil: Infinity });
const spare = (g) => mk().cars.find((c) => c.kind === 'civ' && !c.driver && c.model < 6);

/* ---------------- bumping into things ---------------- */

test('you cannot walk through a person', () => {
  const g = alone(mk()), p = put(g, 150, 60);
  g.staff.push({ ...ped(190, 60), indoors: true });      // rooted to the spot
  setFootInput(g, 'host', 1, 0, false);
  for (let i = 0; i < 40; i++) {
    step(g);
    assert.ok(Math.hypot(p.x - 190, p.y - 60) > 12, `inside them at ${p.x}`);
  }
});

test('you cannot walk or sprint through a car, from any side', () => {
  for (const sprint of [false, true]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = alone(mk()), car = { ...spare(g), x: 1650, y: 640, yaw: 0, speed: 0, slip: 0 };
    g.cars = [car];
    const p = put(g, 1650 - dx * 60, 640 - dy * 60);
    setFootInput(g, 'host', dx, dy, sprint);
    for (let i = 0; i < 25; i++) {
      step(g);
      const inside = Math.abs(p.x - car.x) < halfLength(car) && Math.abs(p.y - car.y) < 10;
      assert.ok(!inside, `in the bodywork at ${p.x},${p.y}`);
    }
    assert.ok(dx * (p.x - 1650) + dy * (p.y - 640) < 0, `came out the far side going ${dx},${dy}`);
  }
});

test('sprinting into someone knocks them down, and they get up again', () => {
  const g = alone(mk()), p = put(g, 150, 60);
  g.peds[0] = ped(260, 60);
  setFootInput(g, 'host', 1, 0, true);
  run(g, 12);
  assert.ok(g.peds[0].downUntil > g.tick, 'still on their feet');
  assert.equal(g.peds[0].dead, false);
  assert.equal(wantedOf(p), 0, 'clumsiness is not a crime');
  assert.ok(drainFx(g).events.some((e) => e[1] === 'bump'));
  setFootInput(g, 'host', 0, 0, false);
  run(g, secs(2));
  assert.ok(g.peds[0].downUntil <= g.tick);
});

test('the crowd keeps out of itself and out of parked cars', () => {
  const g = mk(5);
  let worst = Infinity;
  for (let i = 0; i < secs(60); i++) {
    step(g);
    if (i < 40 || i % 5) continue;
    const up = g.peds.filter((q) => !q.dead && !(q.downUntil > g.tick));
    for (const a of up) for (const b of up) if (a !== b) worst = Math.min(worst, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(worst > 5, `two people within ${worst}`);
});

test('your own screen stops you where the host does, so nothing springs back', () => {
  const g = alone(mk()), car = { ...spare(g), x: 1650, y: 640, yaw: 0.4, speed: 0, slip: 0 };
  g.cars = [car];
  const p = put(g, 1590, 632), me = { x: 1590, y: 632, yaw: 0, aim: null, aiming: false, ix: 1, iy: 0, sprint: true };
  setFootInput(g, 'host', 1, 0, true);
  for (let i = 0; i < 30; i++) {
    step(g);
    stepFoot(me, [{ x: car.x, y: car.y, yaw: car.yaw, half: halfLength(car) }]);
    assert.ok(Math.hypot(me.x - p.x, me.y - p.y) < 3, `${me.x},${me.y} against ${p.x},${p.y}`);
  }
});

test('being pushed never puts you in a wall', () => {
  const at = { x: 352, y: 280 };                          // back to a terrace
  separate(at, [{ x: 372, y: 280, yaw: Math.PI / 2, half: 24 }]);
  assert.ok(fits(at.x, at.y, PLAYER_R));
});

/* ---------------- rooms ---------------- */

test('every room is enclosed, clear to stand in, and reachable on foot from the street', () => {
  for (const r of ROOMS) {
    assert.ok(fits(r.spot.x, r.spot.y, r.kind === 'garage' ? CAR_R : PLAYER_R), `${r.id}: spot`);
    assert.equal(roomAt(r.spot.x, r.spot.y), r);
    for (const [k, x, y, w, h] of r.items) assert.ok(x >= r.x && y >= r.y && x + w <= r.x + r.w && y + h <= r.y + r.h, `${r.id}: ${k} pokes out`);
    for (const s of r.staff) assert.ok(fits(s.x, s.y, 5), `${r.id}: staff at ${s.x},${s.y}`);
    // Masonry all the way round, except at the doors.
    const gap = (x, y) => DOORS.some((d) => d.room === r && Math.abs(d.x - x) <= (d.ns ? d.w / 2 : 12) && Math.abs(d.y - y) <= (d.ns ? 12 : d.w / 2));
    for (let x = r.x + 2; x < r.x + r.w; x += 6) for (const y of [r.y - 5, r.y + r.h + 5]) assert.ok(bulletBlocked(x, y) || gap(x, y), `${r.id}: hole at ${x},${y}`);
    for (let y = r.y + 2; y < r.y + r.h; y += 6) for (const x of [r.x - 5, r.x + r.w + 5]) assert.ok(bulletBlocked(x, y) || gap(x, y), `${r.id}: hole at ${x},${y}`);
    for (const d of DOORS.filter((q) => q.room === r)) {
      const s = d.ns ? [0, Math.sign(d.y - r.y - r.h / 2)] : [Math.sign(d.x - r.x - r.w / 2), 0];
      const at = { x: d.x + s[0] * 40, y: d.y + s[1] * 40 }, field = flowTo(r.spot.x, r.spot.y);
      for (let i = 0; i < 60 && Math.hypot(at.x - r.spot.x, at.y - r.spot.y) > 26; i++) {
        const to = flowNext(field, at.x, at.y);
        assert.ok(to, `${r.id}: lost at ${at.x | 0},${at.y | 0}`);
        const k = Math.min(1, 9 / Math.hypot(to[0] - at.x, to[1] - at.y));
        at.x += (to[0] - at.x) * k; at.y += (to[1] - at.y) * k;
      }
      assert.ok(Math.hypot(at.x - r.spot.x, at.y - r.spot.y) <= 26, `${r.id}: never got in`);
    }
  }
});

test('you can walk in off-centre: the doorway straightens you up', () => {
  const g = alone(mk()), p = put(g, 743, 420);           // Henry Street, 13 off the chipper's door
  setFootInput(g, 'host', 0, -1, false);
  run(g, 14);
  assert.equal(roomAt(p.x, p.y)?.id, 'chipper', `stopped at ${p.x},${p.y}`);
});

test('a person fits through a shop door and a car does not; a garage takes both', () => {
  for (const d of DOORS) {
    assert.ok(fits(d.x, d.y, PLAYER_R));
    assert.equal(fits(d.x, d.y, CAR_R), d.w > 40, d.room.id);
  }
});

test('walls hide you, doorways do not, and counters can be shot over', () => {
  assert.equal(hasLOS(730, 330, 640, 420), false);
  assert.equal(hasLOS(730, 330, 730, 430), true);
  assert.equal(hasLOS(730, 330, 730, 289), true);
});

test('the gold line to somewhere indoors arrives by the door', () => {
  const r = ROOMS.find((q) => q.id === 'warehouse'), way = route(1655, 660, r.spot.x, r.spot.y);
  assert.ok(hasLOS(...way.at(-2), ...way.at(-1)), JSON.stringify(way.slice(-3)));
});

test('you cannot take a car through a wall', () => {
  const g = alone(mk());
  put(g, 520, 365);
  g.cars = [{ ...spare(g), x: 520, y: 412, yaw: 0 }];
  assert.equal(carAt(g, 'host'), null);
});

/* ---------------- tills, deeds, clothes ---------------- */

test('hold up a till: it pays once, the Garda hear about it, and it refills', () => {
  const g = mk(), p = g.players.host, r = ROOMS.find((q) => q.id === 'mart');
  put(g, r.spot.x, r.spot.y);
  assert.equal(applyUse(g, 'host')?.robbing, 'mart');
  run(g, secs(3) + 1);
  assert.ok(p.money >= 140, `${p.money}`);
  assert.equal(wantedOf(p), 2);
  p.heat = 0;
  assert.equal(applyUse(g, 'host'), null, 'twice in a row');
  g.tills.mart = 0;
  assert.equal(applyUse(g, 'host')?.robbing, 'mart');
});

test('walk away from a hold-up and you get nothing', () => {
  const g = mk(), p = g.players.host, r = ROOMS.find((q) => q.id === 'mart');
  put(g, r.spot.x, r.spot.y);
  applyUse(g, 'host');
  run(g, 10);
  put(g, 1190, 420);
  run(g, secs(4));
  assert.equal(p.money, 0);
  assert.equal(p.rob, null);
});

test('buy a business: it leaves the menu, stops being robbable and pays rent', () => {
  const g = mk(), p = g.players.host, r = ROOMS.find((q) => q.id === 'chipper');
  put(g, r.spot.x, r.spot.y);
  p.money = r.price;
  assert.equal(applyBuy(g, 'host', 'deed').ok, true);
  assert.equal(p.money, 0);
  assert.ok(owns(p.owned, r));
  assert.ok(!counterAt({ ...r.spot, inCar: false, owned: p.owned }).items.some((i) => i.id === 'deed'));
  assert.equal(applyUse(g, 'host'), null);
  run(g, secs(60));
  assert.equal(p.money, r.income);
});

test('your own bed heals you and hides you', () => {
  const g = mk(), p = g.players.host, r = ROOMS.find((q) => q.id === 'flat');
  put(g, r.spot.x, r.spot.y);
  Object.assign(p, { hp: 20, heat: 30 });
  assert.equal(applyUse(g, 'host'), null, 'not yours yet');
  p.owned = 1 << ESTATE.indexOf(r);
  assert.equal(applyUse(g, 'host')?.rested, 'flat');
  assert.equal(p.hp, 100);
  assert.equal(p.heat, 0);
});

test('a change of clothes loses two stars, unless they are watching', () => {
  const g = mk(), p = g.players.host, r = ROOMS.find((q) => q.id === 'threads');
  put(g, r.spot.x, r.spot.y);
  Object.assign(p, { money: 1000, heat: 215, seen: true });
  applyBuy(g, 'host', 'fit1');
  assert.equal(wantedOf(p), 3);
  p.seen = false;
  applyBuy(g, 'host', 'fit2');
  assert.equal(wantedOf(p), 1);
  assert.equal(p.fit, 2);
});

test('a save comes back, and nonsense in one is ignored', () => {
  const g = mk(), p = g.players.host;
  applySave(g, 'host', { money: 1234, owned: 1, fit: 3, ammo: [null, 50, 9999, -4, 'x', 1] });
  assert.deepEqual([p.money, p.owned, p.fit], [1234, 1, 3]);
  assert.deepEqual(p.ammo, [Infinity, 50, GUNS[2].max, 0, 0, 1]);
  applySave(g, 'host', { money: NaN, owned: 'all', ammo: 7 });
  assert.equal(p.money, 0);
  applySave(g, 'host', null);
});

/* ---------------- melee and the new jobs ---------------- */

test('a hurley reaches what is in front of you and never runs out', () => {
  const g = alone(mk()), p = put(g, 150, 60);
  p.ammo[5] = 1; p.gun = 5;
  g.peds[0] = ped(190, 60);
  applyFire(g, 'host');
  assert.equal(g.peds[0].dead, false, 'too far');
  p.fireCd = 0; p.x = 165;
  applyFire(g, 'host');
  assert.equal(g.peds[0].dead, true);
  assert.equal(p.ammo[5], 1);
});

const take = (g, id) => {
  const def = MISSION_DEFS.find((d) => d.id === id);
  put(g, def.marker.x, def.marker.y);
  assert.ok(applyUse(g, 'host')?.mission >= 0);
  return def;
};

test('Berth 9: the gang shoots back, and clearing them out pays', () => {
  const g = mk(), p = g.players.host, def = take(g, 'berth');
  assert.equal(g.cops.length, def.foes.length);
  put(g, 3250, 340);
  run(g, secs(4));
  assert.ok(p.hp < 100, 'nobody fired');
  assert.equal(wantedOf(p), 0);
  p.ammo[4] = 200;
  for (let i = 0; i < secs(60) && p.mission; i++) {
    const t = g.cops.filter((c) => c.gang).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    p.hp = 100; p.gun = 4;
    const at = t && [[0, 30], [30, 0], [-30, 0], [0, -30]].map(([x, y]) => [t.x + x, t.y + y]).find(([x, y]) => fits(x, y, PLAYER_R) && hasLOS(x, y, t.x, t.y));
    if (at) [p.x, p.y] = at;
    setAim(g, 'host', { aim: t ? Math.atan2(t.y - p.y, t.x - p.x) : 0, trigger: true });
    step(g);
  }
  assert.equal(p.mission, null);
  assert.ok(p.money >= def.reward);
  assert.equal(g.cops.filter((c) => c.gang).length, 0);
});

test('dying in there sends the gang home', () => {
  const g = mk(), p = g.players.host;
  take(g, 'berth');
  p.hp = 1; put(g, 3250, 340);
  run(g, secs(8));
  assert.equal(p.mission, null);
  assert.equal(g.cops.filter((c) => c.gang).length, 0);
});

test('Doing the Rounds: three tills and out', () => {
  const g = mk(), p = g.players.host, def = take(g, 'rounds');
  for (const id of ['chipper', 'mart', 'threads']) {
    const r = ROOMS.find((q) => q.id === id);
    put(g, r.spot.x, r.spot.y);
    assert.equal(applyUse(g, 'host')?.robbing, id);
    for (let i = 0; i < secs(3) + 1; i++) { p.hp = 100; p.arrest = 0; step(g); }
  }
  assert.equal(p.mission, null);
  assert.ok(p.money > def.reward);
});

test('the Garda will follow you indoors', () => {
  const g = mk(7), r = ROOMS.find((q) => q.id === 'templebar');
  const p = put(g, r.spot.x, r.spot.y);
  for (let i = 0; i < secs(60) && p.alive; i++) { p.heat = 80; step(g); }
  assert.equal(p.busted, true);
});

test('the crowd and the traffic stay near the players, wherever they go', () => {
  const g = mk(3);
  put(g, 3300, 1650);
  run(g, secs(20));
  const near = (list, r) => list.filter((q) => Math.hypot(q.x - 3300, q.y - 1650) < r).length;
  assert.ok(near(g.peds, 950) > 30, `${near(g.peds, 950)} people`);
  assert.ok(near(g.cars.filter((c) => c.driver === 'ai'), 1350) > 8, `${near(g.cars.filter((c) => c.driver === 'ai'), 1350)} cars`);
});

test('the bigger map costs little to simulate', () => {
  const g = mk(1);
  g.players.host.heat = 300;
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) { g.players.host.hp = 100; g.players.host.heat = 300; step(g); drainFx(g); }
  const each = (performance.now() - t0) / 600;
  assert.ok(each < 8, `${each.toFixed(2)}ms a tick`);
  assert.ok(SOLIDS.length > 100 && WORLD_W > WORLD_H);
});
