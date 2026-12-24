// GTA: Dublin — lobby, network, host simulation, and the Three.js city.
//
// ---- Authority ----
//
// Same star topology as Impostor: the host runs rules.js at 20Hz and pushes
// the result out; clients send intents. Unlike Impostor nothing is secret —
// the whole city is public — so one snapshot is broadcast to everyone rather
// than culled per player.
//
// ---- Prediction ----
//
// Your own body (and your own car) simulate locally with the exact step
// functions the host runs, then ease onto the host's answer as it arrives.
// Everyone else interpolates one snapshot behind. Cars at 500 units/sec make
// this non-negotiable: an unpredicted car on a 100ms round trip steers like a
// canal barge.
//
// ---- Aiming ----
//
// The camera belongs to the client, so the client works out what its crosshair
// is on and sends a heading. The host still decides what the bullet hits.
//
// ---- Drawing ----
//
// Lives in world.js. This file works out where everyone is; that one draws
// them there. The city is a static model built from city.js, so every player
// renders the identical Dublin without a byte of geometry on the wire.

import { createRoom, joinRoom, normaliseCode } from '../../net.js';
import * as CITY from './city.js';
import * as R from './rules.js';
import { loadArt, createWorld } from './world.js';
import { createAudio } from './audio.js';

const GAME = 'gta';

/* ---- client-side smoothing (see impostor/index.js for the reasoning) ---- */
const INTERP_MS = 80;
const SNAP_FOOT = 90;
const SNAP_CAR = 150;
const MAX_CATCHUP = 3;

const KINDS = ['civ', 'garda', 'target'];
const KIND_IDX = { civ: 0, garda: 1, target: 2 };
const DROP_KINDS = ['cash', 'smg', 'shotgun', 'rpg', 'health', 'armour', 'rifle', 'hurl'];
const ALIVE = 1, AIMING = 2, SEEN = 4, BUSTED = 8;   // player flags on the wire

const SAVE = 'meridian.gta.save';                    // your money, guns and deeds, kept in this browser
const CIVVIES = [0x33363c, 0x4a3b2c, 0x2f3b33, 0x5a2a2a];   // what a gang wears to work
const SHOP_LOOK = { guns: ['#ff6a5a', 'G'], food: ['#4ade80', 'F'], spray: ['#4aa8ff', 'P'], pub: ['#e8a33a', 'B'], clothes: ['#d9a2ff', 'C'], arcade: ['#ff8ac6', 'A'] };

const GOT = {
  rifle: 'Rifle', hurl: 'Hurley. Mind the windows.', round: 'The whole pub loves you. The Garda ask around, and nobody saw a thing.',
  home: 'Keys are yours. Rest here to heal, and you’ll start here next time.', deed: 'It’s yours now. Takings come in every minute.',
  fit: 'Very sharp. Nobody would know you.', rest: 'Slept like a baby.',
  smg: 'SMG', shotgun: 'Shotgun', rpg: 'Rocket launcher. Mind yourself.', armour: 'Stab vest on',
  health: 'Patched up', spray: 'Fresh paint. The Garda have no idea.',
};
const CONTROLS = [
  ['WASD', 'Walk, drive'], ['Mouse', 'Look and aim'], ['Click', 'Shoot'], ['Right click', 'Take aim'],
  ['Shift', 'Sprint'], ['E', 'Car, job, till, bed'], ['Space', 'Handbrake (shoots on foot)'], ['1–6 or wheel', 'Weapons'],
  ['B', 'Buy, at a counter'], ['H', 'Horn'], ['R', 'Radio'], ['M', 'Map (click to set a route)'], ['N', 'Sound on or off'], ['Tab', 'This'],
];

/* ---- where you are, for the bottom-right caption ---- */
const STREETS = {
  parnell: 'Parnell Street', northquay: 'Bachelors Walk', southquay: 'Aston Quay', capel: 'Capel Street',
  parliament: 'Parliament Street', oconnell: 'O’Connell Street', westmoreland: 'Westmoreland Street',
  henry: 'Henry Street', marlborough: 'Marlborough Street', dame: 'Dame Street', georges: 'South Great George’s Street',
  grafton: 'Grafton Street', nassau: 'Nassau Street', dawson: 'Dawson Street', southrd: 'Kevin Street',
  summerhill: 'Summerhill', guild: 'Guild Street', mayor: 'Mayor Street', eastwall: 'East Wall Road', macken: 'Macken Street', cardiff: 'Cardiff Lane',
  pearse: 'Pearse Street', pigeon: 'Pigeon House Road', irishtown: 'Irishtown Road',
};
function placeName(x, y) {
  const room = CITY.roomAt(x, y);
  if (room) return room.name;
  const inside = (r, pad) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;
  for (const b of CITY.BRIDGES) if (inside({ ...b, y: CITY.RIVER.y, h: CITY.RIVER.h }, 0)) return b.name;
  if (x > 800 && x < 1400 && y > 1090 && y < 1300) return 'Temple Bar';
  for (const b of CITY.BLOCKS) if (b.name && inside(b, 34)) return b.name;
  for (const r of CITY.ROADS) if (inside(r, 14)) return STREETS[r.id];
  return null;
}

const LOBBY_HTML = `
  <div class="lobby">
    <div class="lobby-card">
      <h2>GTA 7: Dublin</h2>
      <div class="lead">Drive, rob and cause chaos around the Liffey. Create a room and
        share the code — friends can join any time, even mid-rampage.</div>

      <div class="field">
        <label for="gta-name">Your name</label>
        <input id="gta-name" class="name" maxlength="12" placeholder="Nickname" autocomplete="off">
      </div>

      <button class="primary create">Create a room</button>

      <div class="or">or</div>

      <div class="field">
        <label for="gta-code">Room code</label>
        <div class="row">
          <input id="gta-code" class="code-input codein" maxlength="5" placeholder="ABC12"
                 autocomplete="off" autocorrect="off" spellcheck="false">
          <button class="join">Join</button>
        </div>
      </div>

      <div class="saved" hidden><span></span><button class="wipe">Start over</button></div>
      <div class="err lobbyerr"></div>
    </div>
  </div>
`;

const WAIT_HTML = `
  <div class="lobby">
    <div class="lobby-card">
      <h2>The city awaits</h2>
      <div class="lead">Share this code. You can head in alone — the rest can catch up.</div>
      <div class="code-display">
        <div class="cap">Room code</div>
        <div class="code codeval"></div>
        <button class="copy">Copy code</button>
      </div>
      <ul class="seats"></ul>
      <button class="primary start">Hit the streets</button>
      <div class="hint starthint"></div>
      <div class="err waiterr"></div>
    </div>
  </div>
`;

const GAME_HTML = `
  <div class="city">
    <div class="viewport">
      <canvas class="gl"></canvas>
      <div class="loading">Loading Dublin…</div>
      <div class="hud">
        <canvas class="minimap" width="440" height="320"></canvas>
        <div class="vitals"><div class="hpbar"><div class="hpfill"></div></div><div class="arbar"><div class="arfill"></div></div></div>
        <div class="status">
          <div class="money">$0</div>
          <div class="stars"><span>★</span><span>★</span><span>★</span><span>★</span><span>★</span></div>
          <div class="weapon"><span class="wname">Pistol</span><span class="wammo">∞</span></div>
        </div>
        <div class="missionbox" hidden>
          <div class="mname"></div>
          <div class="mline"></div>
          <div class="mtime"></div>
        </div>
        <div class="pops"></div>
        <div class="reticle" hidden><i></i><i></i><i></i><i></i><b></b></div>
        <div class="hitmark"></div>
        <div class="feed"></div>
        <div class="toast"></div>
        <div class="robbing" hidden><span>Emptying the till…</span><i><b></b></i></div>
        <div class="prompts"></div>
        <div class="shop" hidden></div>
        <div class="speedo" hidden><span class="kmh">0</span><small>km/h</small></div>
        <div class="place"></div>
        <div class="keysheet"></div>
        <div class="banner"><div class="big"></div><div class="sub"></div></div>
        <canvas class="bigmap" width="1900" height="1000" hidden></canvas>
        <div class="wasted" hidden><div class="big">WASTED</div><div class="sub"></div></div>
        <div class="scores" hidden></div>
        <div class="touch" hidden>
          <div class="stick"><i></i></div>
          <div class="pads foot">
            <button data-k="fire" class="hot">Fire</button><button data-k="aim">Aim</button>
            <button data-k="run">Run</button><button data-k="use">Use</button>
          </div>
          <div class="pads wheel">
            <button data-k="gas" class="hot">Go</button><button data-k="brake">Brake</button>
            <button data-k="hand">Drift</button><button data-k="use">Out</button><button data-k="fire">Fire</button>
          </div>
          <div class="minis"><button data-k="gun">Gun</button><button data-k="shop">Shop</button><button data-k="map">Map</button></div>
        </div>
      </div>
    </div>
  </div>
`;

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function init(root, header) {
  let room = null;
  let state = null;         // host only
  let view = null;          // seats + log, from room pushes
  let selfId = null;
  let myName = 'Player';

  /* ---- the local model, rebuilt from snapshots ---- */
  let plEnts = new Map();   // seat -> eased entity
  let carEnts = new Map();  // carId -> eased entity
  let pedEnts = [];         // index-aligned with the host's ped array
  let staffFlags = [];      // index-aligned with R.STAFF: 1 dead, 2 hands up
  let tills = {};           // roomId -> 1 while it's empty
  let waypoint = null, savedAt = 0, saved = '';
  let copEnts = new Map();  // garda on foot, id -> eased entity
  let heliEnt = null;       // { x, y, yaw, tx, ty }
  let rockets = [], loot = [];
  let me = null;            // { x, y, yaw, ix, iy, sprint, aim, aiming } — predicted on foot
  let predCar = null;       // { x, y, yaw, speed, slip, kind, model } — predicted at the wheel
  let myCarId = -1;
  let myRow = null;         // my slice of the latest snapshot (hp, money, wanted…)
  let myMission = null;     // { def, secs, count, x, y, stage, hold }

  let raf = null;
  let simTimer = null;
  let simLast = 0, acc = 0, predictAcc = 0;
  let active = false;

  /* ---- input ---- */
  let keys = new Set();
  const pad = { x: 0, y: 0 };                    // thumbstick
  let mouseFire = false, mouseAim = false, locked = false;
  let touch = matchMedia('(pointer: coarse)').matches;
  let lastFireAt = -1e9;
  let sent = '', sentCore = '', sentAt = 0;
  let input = { x: 0, y: 0, sp: false, s: 0, th: 0, hb: false, a: null, am: false, up: false, as: false, tr: false };
  let onTarget = false;
  let showScores = false, shopOpen = false, mapOpen = false;

  /* ---- feedback ---- */
  let audio = null;
  let hurt = 0, shownMoney = 0, lastStars = 0, wasAlive = true, enteredAt = 0;
  let corpses = [];
  let path = null, pathAt = 0;

  /* ---- drawing ---- */
  let gl = null;            // the world from world.js — null until built
  let sceneBuilding = false;
  let camYaw = Math.PI / 2;
  let figures = { players: new Map(), cars: new Map(), cops: new Map(), peds: [], staff: [] };
  let place = null;
  let mapBase = null;       // prerendered map, half a pixel to the unit

  const el = (sel) => root.querySelector('.' + sel);

  header.innerHTML = '<div class="tag gtatag">Sure look, it’s grand.</div>' +
                     '<button class="leave" hidden>Leave room</button>';
  const leaveBtn = header.querySelector('.leave');
  leaveBtn.onclick = () => {
    if (!confirm('Leave the room? This ends the game for you.')) return;
    teardown();
    showLobby();
  };

  /* ---- what you keep between sessions ---- */

  function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE)) || null; } catch { return null; } }
  function keepSave(now) {
    if (!myRow || now - savedAt < 3000) return;
    savedAt = now;
    const s = JSON.stringify({ money: myRow[8], owned: myRow[18], fit: myRow[19], ammo: [null, ...myRow.slice(13, 18)] });
    if (s === saved) return;
    saved = s;
    try { localStorage.setItem(SAVE, s); } catch { /* private window: this session only */ }
  }

  function teardown() {
    stopSim();
    stopRender();
    room?.close();
    room = null; state = null; view = null; selfId = null;
    plEnts = new Map(); carEnts = new Map(); copEnts = new Map(); pedEnts = [];
    heliEnt = null; rockets = []; loot = []; corpses = []; path = null;
    shopOpen = mapOpen = showScores = false; sent = sentCore = '';
    hurt = 0; shownMoney = 0; lastStars = 0; wasAlive = true;
    if (document.pointerLockElement) document.exitPointerLock();
    audio?.close(); audio = null;
    me = null; predCar = null; myCarId = -1; myRow = null; myMission = null;
    keys.clear(); mouseFire = mouseAim = false;
    if (gl) { gl.dispose(); gl = null; }
    figures = { players: new Map(), cars: new Map(), cops: new Map(), peds: [], staff: [] };
    staffFlags = []; tills = {}; waypoint = null; saved = '';
    place = null; soft = null;
    leaveBtn.hidden = true;
  }

  /** Browsers only allow sound after a click, so this hangs off the lobby buttons. */
  function startAudio() {
    try { audio ??= createAudio(); audio?.unlock(); } catch (e) { console.warn('[gta] no sound', e); }
  }
  const play = (...a) => audio?.play(...a);

  /* ============================== lobby ============================== */

  function showLobby(err) {
    root.innerHTML = LOBBY_HTML;
    leaveBtn.hidden = true;
    const nameIn = el('name');
    nameIn.value = myName === 'Player' ? '' : myName;
    if (err) el('lobbyerr').textContent = err;
    const old = loadSave(), box = el('saved');
    if (old) {
      const n = R.ESTATE.filter((q) => R.owns(old.owned, q)).length;
      box.hidden = !(old.money > 0 || n);
      box.querySelector('span').textContent = `Carrying on with $${(+old.money || 0).toLocaleString()}${n ? ` and ${n} ${n === 1 ? 'property' : 'properties'}` : ''}.`;
      el('wipe').onclick = () => { if (confirm('Start over? Your money, guns and properties will be gone.')) { localStorage.removeItem(SAVE); box.hidden = true; } };
    }

    const codeIn = el('codein');
    codeIn.addEventListener('input', () => { codeIn.value = normaliseCode(codeIn.value); });

    const takeName = () => {
      myName = (nameIn.value || '').trim().slice(0, 12) || 'Player';
      return myName;
    };
    const busy = (btn, label) => { btn.disabled = true; btn.textContent = label; };

    el('create').onclick = async () => {
      const btn = el('create');
      takeName();
      startAudio();
      busy(btn, 'Creating…');
      el('lobbyerr').textContent = '';
      try {
        room = await createRoom(GAME, { onJoin, onMessage: onHostMessage, onLeave, onError: onNetError });
        selfId = room.selfId;
        state = {
          phase: 'lobby',
          code: room.code,
          hostId: selfId,
          seats: [{ id: selfId, name: myName, color: R.COLORS[0], connected: true, save: loadSave() }],
          game: null,
        };
        leaveBtn.hidden = false;
        pushRoom();
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Create a room';
        el('lobbyerr').textContent = e.message;
      }
    };

    el('join').onclick = async () => {
      const btn = el('join');
      const code = normaliseCode(codeIn.value);
      takeName();
      startAudio();
      el('lobbyerr').textContent = '';
      if (code.length !== 5) { el('lobbyerr').textContent = 'Enter the 5-character room code.'; return; }
      busy(btn, '…');
      try {
        room = await joinRoom(GAME, code, { onMessage: onClientMessage, onLeave: onHostGone, onError: onNetError });
        selfId = room.selfId;
        room.send(null, { t: 'hello', name: myName, save: loadSave() });
        leaveBtn.hidden = false;
        root.innerHTML = '<div class="lobby"><div class="lobby-card">' +
          '<h2>Heading in…</h2><div class="lead">Connected. Waiting for the host.</div>' +
          '</div></div>';
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Join';
        el('lobbyerr').textContent = e.message;
      }
    };

    codeIn.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') el('join').click(); });
    nameIn.focus();
  }

  /* ========================= host: the room ========================= */

  function intent(msg) {
    if (room?.isHost) onHostMessage(msg, selfId);
    else room?.send(null, msg);
  }

  function onJoin(peerId) {
    if (state.seats.length >= R.MAX_PLAYERS) {
      room.send(peerId, { t: 'denied', msg: `That room is full (${R.MAX_PLAYERS} players).` });
    }
    // Mid-game joins are welcome — the seat is dealt when 'hello' arrives.
  }

  function onLeave(peerId) {
    if (!state) return;
    const seat = state.seats.find((s) => s.id === peerId);
    if (!seat) return;
    if (state.phase === 'lobby') {
      state.seats = state.seats.filter((s) => s.id !== peerId);
      state.seats.forEach((s, i) => { s.color = R.COLORS[i % R.COLORS.length]; });
    } else {
      seat.connected = false;
      R.applyLeave(state.game, peerId);
    }
    pushRoom();
  }

  function onHostMessage(msg, fromId) {
    if (!state) return;
    const seat = state.seats.find((s) => s.id === fromId);

    if (msg.t === 'hello') {
      if (seat) return;
      if (state.seats.length >= R.MAX_PLAYERS) {
        room.send(fromId, { t: 'denied', msg: `That room is full (${R.MAX_PLAYERS} players).` });
        return;
      }
      const newSeat = {
        id: fromId,
        name: String(msg.name || 'Player').trim().slice(0, 12) || 'Player',
        color: R.COLORS[state.seats.length % R.COLORS.length],
        connected: true,
        save: msg.save,
      };
      state.seats.push(newSeat);
      if (state.phase === 'playing') { R.addPlayer(state.game, newSeat); R.applySave(state.game, fromId, msg.save); }
      pushRoom();
      return;
    }

    if (!seat) return;

    if (msg.t === 'start') {
      if (fromId !== state.hostId || state.phase !== 'lobby') return;
      state.phase = 'playing';
      state.game = R.createState(state.seats, { seed: Date.now() >>> 0 });
      for (const s of state.seats) R.applySave(state.game, s.id, s.save);
      startSim();
      pushRoom();
      return;
    }

    const g = state.game;
    if (!g) return;
    if (msg.t === 'in') {
      R.setFootInput(g, fromId, +msg.x || 0, +msg.y || 0, !!msg.sp);
      R.setDriveInput(g, fromId, +msg.s || 0, +msg.th || 0, !!msg.hb);
      R.setAim(g, fromId, { aim: msg.a == null ? null : +msg.a, aiming: !!msg.am, up: !!msg.up, assist: !!msg.as, trigger: !!msg.tr });
      return;
    }
    if (msg.t === 'gun') { R.setGun(g, fromId, msg.n | 0); return; }
    if (msg.t === 'buy') { R.applyBuy(g, fromId, String(msg.id)); return; }
    if (msg.t === 'horn') {
      const p = g.players[fromId];
      if (p?.carId != null && !(g.tick - (seat.hornAt ?? -99) < 9)) { seat.hornAt = g.tick; g.events.push([-1, 'horn', Math.round(p.x), Math.round(p.y)]); }
      return;
    }
    if (msg.t === 'use') { if (R.applyUse(g, fromId)) pushRoom(); }
  }

  /* ==================== host: push and snapshot ==================== */

  function roomView() {
    return {
      phase: state.phase,
      code: state.code,
      hostId: state.hostId,
      seats: state.seats.map((s) => ({ id: s.id, name: s.name, color: s.color, connected: s.connected })),
      log: state.game ? state.game.log.slice(-10) : [],
    };
  }

  function pushRoom() {
    if (!room?.isHost) return;
    const msg = { t: 'room', room: roomView() };
    room.broadcast(msg);
    applyRoom(msg.room);
  }

  const r0 = Math.round, r100 = (v) => Math.round(v * 100);

  function buildSnapshot() {
    const g = state.game;
    const fx = R.drainFx(g);
    const pl = [], mis = [];
    g.seats.forEach((s, i) => {
      const p = g.players[s.id];
      if (!p || p.left) return;
      const flags = (p.alive ? ALIVE : 0) | (p.aiming || p.trigger ? AIMING : 0) | (p.seen ? SEEN : 0) | (p.busted ? BUSTED : 0);
      pl.push([i, r0(p.x), r0(p.y), r100(p.yaw), Math.ceil(p.hp), R.wantedOf(p), flags, p.carId ?? -1,
        p.money, p.kills, p.deaths, r0(p.armour), p.gun, ...p.ammo.slice(1), p.owned, p.fit, p.rob ? p.rob.left : 0]);
      if (p.mission) {
        const m = p.mission, o = R.objective(g, p), def = CITY.MISSION_DEFS[m.def];
        mis.push([i, m.def, Math.max(0, Math.ceil((m.endsAt - g.tick) / R.TICK_HZ)), def.kind === 'clear' ? g.cops.filter((c) => c.gang === p.id).length : def.kind === 'rob' ? def.count - m.stage : m.targets?.length ?? 0,
          o ? r0(o.x) : -1, o ? r0(o.y) : -1, m.stage, def.hold ? r100(m.hold / R.secs(def.hold)) : 0]);
      }
    });
    const quarry = g.heli && g.players[g.heli.targetId];

    return {
      t: 's',
      pl,
      mis,
      cars: g.cars.map((c) => [c.id, KIND_IDX[c.kind], c.model, c.paint,
        r0(c.x), r0(c.y), r100(c.yaw), r0(c.speed * 10), r0((c.slip || 0) * 10),
        c.driver == null ? -1 : c.driver === 'ai' ? -2 : (g.players[c.driver]?.seat ?? -1),
        r0(c.hp / R.specOf(c).hp * 100), c.dead ? 1 : 0, c.riders.length]),
      peds: g.peds.map((pd) => [r0(pd.x), r0(pd.y), r100(pd.yaw), (pd.dead ? 1 : 0) | (pd.downUntil > g.tick ? 2 : 0)]),
      st: g.staff.map((q) => (q.dead ? 1 : q.fleeUntil > g.tick ? 2 : 0)).join(''),
      tl: CITY.ROOMS.reduce((bits, q, i) => ((g.tills[q.id] ?? 0) > g.tick ? bits | (1 << i) : bits), 0),
      cops: g.cops.map((c) => [c.id, r0(c.x), r0(c.y), r100(c.yaw), (c.aiming ? 1 : 0) | (c.gang ? 2 : 0)]),
      rk: g.rockets.map((k) => [k.id, r0(k.x), r0(k.y), r100(k.yaw), k.up ? 1 : 0]),
      dr: g.drops.map((d) => [d.id, DROP_KINDS.indexOf(d.kind), r0(d.x), r0(d.y)]),
      cr: g.crates.reduce((bits, at, i) => (g.tick >= at ? bits | (1 << i) : bits), 0),
      he: g.heli ? [r0(g.heli.x), r0(g.heli.y), r100(g.heli.yaw), quarry ? r0(quarry.x) : 0, quarry ? r0(quarry.y) : 0] : 0,
      sh: fx.shots,
      bm: fx.booms,
      ev: fx.events,
    };
  }

  /* ======================= host: simulation clock ======================= */

  function startSim() {
    if (!room?.isHost || simTimer !== null) return;
    simLast = performance.now();
    acc = 0;
    simTimer = setInterval(() => {
      const now = performance.now();
      acc += now - simLast;
      simLast = now;

      let n = 0, sync = false;
      while (acc >= R.TICK_MS && n < MAX_CATCHUP) {
        acc -= R.TICK_MS;
        n += 1;
        if (R.step(state.game).sync) sync = true;
      }
      if (acc >= R.TICK_MS * MAX_CATCHUP) acc = 0;
      if (!n) return;

      const snap = buildSnapshot();
      room.broadcast(snap);
      applySnapshot(snap);
      if (sync) pushRoom();
    }, R.TICK_MS);
  }

  function stopSim() {
    if (simTimer === null) return;
    clearInterval(simTimer);
    simTimer = null;
  }

  /* ======================= client: messages ======================= */

  function onClientMessage(msg) {
    if (msg.t === 'room') { applyRoom(msg.room); leaveBtn.hidden = false; }
    else if (msg.t === 's') applySnapshot(msg);
    else if (msg.t === 'denied') { teardown(); showLobby(msg.msg); }
  }

  function onHostGone() {
    if (!view) return;
    teardown();
    showLobby('The host left, so the city closed. WebRTC games live in the host’s browser tab.');
  }

  function onNetError(err) {
    const target = root.querySelector('.lobbyerr') || root.querySelector('.waiterr');
    if (target) target.textContent = err.message;
    else console.error('[gta] net error', err);
  }

  function applyRoom(next) {
    const wasPlaying = view?.phase === 'playing';
    view = next;
    if (view.phase === 'playing' && !wasPlaying) enterCity();
    render();
  }

  async function enterCity() {
    root.innerHTML = GAME_HTML;
    if (!sceneBuilding && !gl) {
      sceneBuilding = true;
      try {
        const art = await loadArt((k) => {
          const load = el('loading');
          if (load) load.textContent = `Loading Dublin… ${Math.round(k * 100)}%`;
        });
        // They may have left the room while the city was downloading.
        if (!room || !el('gl')) return;
        gl = createWorld(art, el('gl'), el('viewport'), { onSound: play });
        buildMinimapBase();
      } catch (e) {
        console.error('[gta] the city failed to load', e);
        const load = el('loading');
        if (load) load.textContent = 'Couldn’t load the city — check your connection and rejoin.';
        return;
      } finally {
        sceneBuilding = false;
      }
    }
    const load = el('loading');
    if (load) load.hidden = true;
    enteredAt = performance.now();
    wireTouch();
    toast(touch ? 'Drag to look around. Gold markers are work.' : 'Click to look around. Gold markers are work.', 7000);
    startRender();
  }

  const mySeat = () => view?.seats.findIndex((s) => s.id === selfId) ?? -1;

  let lastSnapshotPl = [];

  function applySnapshot(s) {
    if (view?.phase !== 'playing') return;
    const now = performance.now();
    const seat = mySeat();
    lastSnapshotPl = s.pl;         // kept raw for the leaderboard

    const ease = (map, id, x, y, yaw) => {
      let e = map.get(id);
      if (!e || Math.hypot(x - e.x, y - e.y) > 260) map.set(id, e = { x, y, fx: x, fy: y, tx: x, ty: y, t0: now, yawF: yaw, yawT: yaw });
      else {
        e.fx = e.x; e.fy = e.y; e.tx = x; e.ty = y;
        e.yawF = e.yaw ?? e.yawT; e.yawT = yaw;
        e.t0 = now;
      }
      return e;
    };
    const prune = (map, seen) => { for (const id of [...map.keys()]) if (!seen.has(id)) map.delete(id); };

    /* cars first, so a just-entered car exists before the player row needs it */
    const seenCars = new Set();
    for (const [id, kind, model, paint, x, y, yaw, spd, slip, driverSeat, hp, dead, riders] of s.cars) {
      seenCars.add(id);
      Object.assign(ease(carEnts, id, x, y, yaw / 100), { kind, model, paint, speed: spd / 10, slip: slip / 10, driverSeat, hp, dead: !!dead, riders });
    }
    prune(carEnts, seenCars);

    const seenPl = new Set();
    myRow = null;
    for (const row of s.pl) {
      const [i, x, y, yaw] = row;
      seenPl.add(i);
      if (i === seat) { myRow = row; reconcileSelf(row); continue; }
      Object.assign(ease(plEnts, i, x, y, yaw / 100), { hp: row[4], wanted: row[5], alive: !!(row[6] & ALIVE), aiming: !!(row[6] & AIMING), carId: row[7], gun: row[12], fit: row[19] });
    }
    prune(plEnts, seenPl);

    const seenCops = new Set();
    for (const [id, x, y, yaw, bits] of s.cops) {
      seenCops.add(id);
      Object.assign(ease(copEnts, id, x, y, yaw / 100), { aiming: !!(bits & 1), gang: !!(bits & 2) });
    }
    prune(copEnts, seenCops);

    pedEnts.length = s.peds.length;
    for (let i = 0; i < s.peds.length; i++) {
      const [x, y, yaw100, bits] = s.peds[i], dead = !!(bits & 1), down = !!(bits & 2);
      const e = pedEnts[i];
      if (!e || (Math.hypot(x - e.x, y - e.y) > SNAP_FOOT)) {
        pedEnts[i] = { x, y, fx: x, fy: y, tx: x, ty: y, t0: now, yawF: yaw100 / 100, yawT: yaw100 / 100, dead, down };
      } else {
        e.fx = e.x; e.fy = e.y; e.tx = x; e.ty = y;
        e.yawF = e.yaw ?? e.yawT; e.yawT = yaw100 / 100;
        e.t0 = now;
        e.dead = dead; e.down = down;
      }
    }

    staffFlags = [...s.st].map(Number);
    tills = {};
    CITY.ROOMS.forEach((q, i) => { if (s.tl & (1 << i)) tills[q.id] = 1; });
    keepSave(now);
    rockets = s.rk.map(([id, x, y, yaw, up]) => [id, x, y, yaw / 100, up]);
    loot = s.dr.map(([id, k, x, y]) => [id, DROP_KINDS[k], x, y]);
    CITY.CRATES.forEach(([kind, x, y], i) => { if (s.cr & (1 << i)) loot.push([`c${i}`, kind, x, y]); });
    heliEnt = s.he ? { x: s.he[0], y: s.he[1], yaw: s.he[2] / 100, tx: s.he[3], ty: s.he[4] } : null;

    const m = s.mis.find((q) => q[0] === seat);
    myMission = m ? { def: m[1], secs: m[2], count: m[3], x: m[4], y: m[5], stage: m[6], hold: m[7] } : null;
    if (!waypoint && (myMission?.def === undefined || myMission.x < 0)) path = null;

    if (gl) {
      for (const [x1, y1, x2, y2, gun] of s.sh) {
        gl.tracer(x1, y1, x2, y2, gun);
        play(`shot${gun === 9 ? 1 : gun % 10}`, x1, y1);
        // Whoever is standing at the muzzle has their gun up.
        for (const f of [...figures.players.values(), ...figures.cops.values()]) {
          if (f.x != null && Math.hypot(f.x - x1, f.y - y1) < 45) gl.aim(f, now);
        }
      }
      for (const [x, y] of s.bm) { gl.boom(x, y); play('boom', x, y); }
      for (const [who, what, ...a] of s.ev) if (who === seat || who === -1) onEvent(what, a, now);
    }
  }

  /** Something happened to you, or near enough that you'd hear it. */
  function onEvent(what, a, now) {
    const def = CITY.MISSION_DEFS[a[0]];
    switch (what) {
      case 'cash':
        if (!a[0]) break;
        pop(`${a[0] > 0 ? '+' : '−'}$${Math.abs(a[0]).toLocaleString()}${a[1] ? ` <small>${esc(a[1])}</small>` : ''}`, a[0] > 0 ? 'good' : 'bad');
        play('cash');
        break;
      case 'hit': case 'kill': {
        const h = el('hitmark');
        h.className = 'hitmark'; void h.offsetWidth; h.className = `hitmark show ${what}`;
        play(what);
        break;
      }
      case 'hurt': hurt = Math.min(1, hurt + 0.25 + a[0] / 60); gl.jolt(1 + a[0] / 12); play('hurt'); break;
      case 'got': if (GOT[a[0]]) toast(GOT[a[0]]); play('got'); break;
      case 'crash': gl.jolt(Math.min(7, a[0] / 3)); play('crash', undefined, undefined, a[0] / 26); break;
      case 'thump': gl.jolt(2.5); play('thump'); break;
      case 'bump': play(a[0] === 1 ? 'clunk' : 'bump'); if (a[0]) gl.jolt(1.6); if (a[0] !== 1) grumble(a[0]); break;
      case 'swing': { const f = figures.players.get(a[0]); if (f) gl.swing(f, now); play('swing', a[1], a[2]); break; }
      case 'rob': toast('Fill the bag. Don’t go anywhere.'); play('nope'); break;
      case 'alarm': toast('That’s the alarm. Leg it.'); break;
      case 'bell': play('bell', a[0], a[1]); break;
      case 'horn': play('horn', a[0], a[1]); break;
      case 'job': banner(def.name, def.brief, 'job', 6000); play('job'); break;
      case 'check': play('check'); break;
      case 'passed': banner('JOB DONE', `${esc(def.name)} · +$${a[1].toLocaleString()}`, 'passed', 5000); play('passed'); break;
      case 'failed': banner('JOB BLOWN', esc(def.name), 'failed', 4000); play('failed'); break;
      case 'nope': toast(a[0]); play('nope'); break;
      case 'dry': play('dry'); break;
      case 'copdown': {
        const f = a[3] == null ? gl.makePerson(0, { cop: true }) : gangster(a[3]);
        corpses.push({ f, x: a[0], y: a[1], yaw: a[2] / 100, until: now + 9000 });
        break;
      }
    }
  }

  const gangster = (id) => gl.makePerson(id, { top: CIVVIES[id % CIVVIES.length] });

  const SORRY = [['Watch it!', 'Ah, here.', 'Mind yourself.', 'Sorry, pal.', 'You blind or wha’?'], ['Me hip!', 'State of you!', 'I’m calling the guards!', 'What is wrong with you?']];
  function grumble(k) { const l = SORRY[k ? 1 : 0]; pop(`<small>“${l[Math.floor(Math.random() * l.length)]}”</small>`, 'said'); }

  /** Fold the host's answer into our predicted self — foot or wheel. */
  function reconcileSelf(row) {
    const [, x, y, yaw100, , , flags, carId] = row;
    const wasCar = myCarId;
    myCarId = carId;
    if (wasCar !== carId && (wasCar >= 0 || carId >= 0)) { play('door'); shopOpen = false; }

    if (carId >= 0) {
      const host = carEnts.get(carId);
      if (me) { me.x = x; me.y = y; me.yaw = yaw100 / 100; }
      // Passengers don't predict anything; the driver might turn either way.
      if (!host || host.driverSeat !== row[0]) { predCar = null; return; }
      if (!predCar || wasCar !== carId || Math.hypot(host.tx - predCar.x, host.ty - predCar.y) > SNAP_CAR) {
        predCar = { x: host.tx, y: host.ty, yaw: host.yawT, speed: host.speed, slip: host.slip };
      } else {
        predCar.x += (host.tx - predCar.x) * 0.2;
        predCar.y += (host.ty - predCar.y) * 0.2;
        predCar.yaw += shortest(predCar.yaw, host.yawT) * 0.25;
        // Trust ourselves about speed, unless we've plainly hit something.
        const k = Math.abs(host.speed - predCar.speed) > 6 ? 1 : 0.25;
        predCar.speed += (host.speed - predCar.speed) * k;
        predCar.slip += (host.slip - predCar.slip) * k;
      }
      predCar.kind = KINDS[host.kind];
      predCar.model = host.model;
      return;
    }

    predCar = null;
    if (!me || !(flags & ALIVE)) { me = { x, y, yaw: yaw100 / 100, ix: 0, iy: 0, sprint: false, aim: null, aiming: false }; return; }
    if (Math.hypot(x - me.x, y - me.y) > SNAP_FOOT) { me.x = x; me.y = y; return; }
    me.x += (x - me.x) * 0.25;
    me.y += (y - me.y) * 0.25;
  }

  /* ============================== input ============================== */

  const playing = () => active && view?.phase === 'playing' && !!gl;
  const controllable = () => playing() && !!(myRow?.[6] & ALIVE);
  const MOVE = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' '];

  function onKeyDown(ev) {
    if (!playing() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'tab') { ev.preventDefault(); showScores = true; return; }
    if (MOVE.includes(k)) {
      if (k.startsWith('arrow') || k === ' ') ev.preventDefault();
      keys.add(k);
      return;
    }
    if (!ev.repeat) press(k);
  }

  /** One-shot actions, from the keyboard or the touch buttons. */
  function press(k) {
    if (k === 'm') { mapOpen = !mapOpen; if (mapOpen && document.pointerLockElement) document.exitPointerLock(); return; }
    if (k === 'n') { if (audio) { audio.muted = !audio.muted; toast(audio.muted ? 'Sound off' : 'Sound on'); } return; }
    if (!controllable()) return;
    const n = +k;
    if (shopOpen && n >= 1) { const it = shopHere()?.items[n - 1]; if (it) intent({ t: 'buy', id: it.id }); return; }
    if (n >= 1 && n <= R.GUNS.length) { pickGun(n - 1); return; }
    if (k === 'e') intent({ t: 'use' });
    else if (k === 'b') shopOpen = !shopOpen && !!shopHere();
    else if (k === 'q') cycleGun(1);
    else if (k === 'h' && myCarId >= 0) intent({ t: 'horn' });
    else if (k === 'r' && myCarId >= 0 && audio) toast(audio.nextStation());
  }

  const ammoOf = (n) => (n === 0 ? Infinity : myRow?.[12 + n] ?? 0);
  function pickGun(n) {
    if (ammoOf(n) > 0) intent({ t: 'gun', n });
    else if (!touch || n) { toast(`No ${R.GUNS[n].name}. Try The Tool Shed.`); play('nope'); }
  }
  function cycleGun(by) {
    let n = myRow?.[12] ?? 0;
    for (let i = 0; i < R.GUNS.length; i++) {
      n = (n + by + R.GUNS.length) % R.GUNS.length;
      if (ammoOf(n) > 0) { intent({ t: 'gun', n }); return; }
    }
  }

  function onKeyUp(ev) {
    const k = ev.key.toLowerCase();
    if (k === 'tab') { showScores = false; return; }
    keys.delete(k);
  }

  const releaseAll = () => { keys.clear(); mouseFire = mouseAim = false; pad.x = pad.y = 0; showScores = false; pumpInput(); };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);

  /* ---- mouse: click once to capture it, then it looks, shoots and aims ---- */

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement != null && document.pointerLockElement === el('gl');
    if (!locked) mouseFire = mouseAim = false;
  });
  /** Click the big map to be shown the way there; click near it again to forget it. */
  root.addEventListener('pointerdown', (ev) => {
    if (!playing() || !ev.target.classList?.contains('bigmap')) return;
    const b = ev.target.getBoundingClientRect();
    const at = { x: (ev.clientX - b.left) / b.width * CITY.WORLD_W, y: (ev.clientY - b.top) / b.height * CITY.WORLD_H };
    pathAt = 0;
    if (waypoint && dist2(waypoint, at) < 70 ** 2) { waypoint = null; path = null; return; }
    waypoint = nearestOpen(at);
    play('check');
  });
  /** The closest place to a point that you could actually stand. */
  function nearestOpen({ x, y }) {
    for (let d = 0; d < 700; d += 20) for (let i = 0; i < 16; i++) {
      const q = { x: x + Math.cos(i * Math.PI / 8) * d, y: y + Math.sin(i * Math.PI / 8) * d };
      if (CITY.fits(q.x, q.y, R.PLAYER_R)) return q;
    }
    return null;
  }

  root.addEventListener('mousedown', (ev) => {
    if (!playing() || touch || !ev.target.classList?.contains('gl')) return;
    startAudio();
    if (!locked) {
      // Refused straight after Esc, and in some embedded browsers. The next
      // click asks again.
      try { ev.target.requestPointerLock()?.catch?.(() => {}); } catch { /* same */ }
      return;
    }
    if (ev.button === 0) mouseFire = true;
    if (ev.button === 2) mouseAim = true;
  });
  window.addEventListener('mouseup', (ev) => {
    if (ev.button === 0) mouseFire = false;
    if (ev.button === 2) mouseAim = false;
  });
  root.addEventListener('contextmenu', (ev) => { if (ev.target.classList?.contains('gl')) ev.preventDefault(); });
  window.addEventListener('mousemove', (ev) => {
    if (!locked || !playing()) return;
    const k = mouseAim ? 0.0013 : 0.0023;
    // Some browsers report one enormous jump just after the pointer is caught.
    if (Math.abs(ev.movementX) > 300 || Math.abs(ev.movementY) > 300) return;
    gl.look(ev.movementX * k, ev.movementY * k, performance.now());
  });
  let wheelAt = 0;
  root.addEventListener('wheel', (ev) => {
    if (!locked || !controllable()) return;
    ev.preventDefault();
    if (performance.now() - wheelAt < 160 || Math.abs(ev.deltaY) < 4) return;
    wheelAt = performance.now();
    cycleGun(Math.sign(ev.deltaY));
  }, { passive: false });

  /* ---- touch: a stick on the left, buttons on the right, drag to look ---- */

  function wireTouch() {
    const box = el('touch'), glc = el('gl'), stick = root.querySelector('.stick'), knob = stick.querySelector('i');
    const show = () => { box.hidden = !touch; root.querySelector('.city').classList.toggle('touchy', touch); };
    show();
    let stickId = null, lookId = null, lx = 0, ly = 0;
    const move = (ev) => {
      const r = stick.getBoundingClientRect(), R0 = r.width / 2;
      let x = (ev.clientX - r.left - R0) / R0, y = (ev.clientY - r.top - R0) / R0;
      const l = Math.max(1, Math.hypot(x, y));
      x /= l; y /= l;
      pad.x = Math.abs(x) < 0.12 ? 0 : x; pad.y = Math.abs(y) < 0.12 ? 0 : y;
      knob.style.transform = `translate(${x * R0 * 0.6}px, ${y * R0 * 0.6}px)`;
    };
    stick.onpointerdown = (ev) => { stickId = ev.pointerId; stick.setPointerCapture(stickId); startAudio(); move(ev); };
    stick.onpointermove = (ev) => { if (ev.pointerId === stickId) move(ev); };
    stick.onpointerup = stick.onpointercancel = () => { stickId = null; pad.x = pad.y = 0; knob.style.transform = ''; };
    glc.onpointerdown = (ev) => {
      if (ev.pointerType !== 'touch') return;
      if (!touch) { touch = true; show(); }
      startAudio();
      lookId = ev.pointerId; lx = ev.clientX; ly = ev.clientY;
    };
    glc.onpointermove = (ev) => {
      if (ev.pointerId !== lookId || !gl) return;
      gl.look((ev.clientX - lx) * 0.006, (ev.clientY - ly) * 0.005, performance.now());
      lx = ev.clientX; ly = ev.clientY;
    };
    glc.onpointerup = glc.onpointercancel = (ev) => { if (ev.pointerId === lookId) lookId = null; };

    const HOLD = { fire: 't-fire', aim: 't-aim', gas: 't-gas', brake: 't-brake', hand: 't-hand' };
    const ONCE = { use: 'e', gun: 'q', shop: 'b', map: 'm' };
    for (const b of box.querySelectorAll('button')) {
      const k = b.dataset.k;
      b.onpointerdown = (ev) => {
        ev.preventDefault();
        if (k === 'run') { if (keys.has('t-run')) keys.delete('t-run'); else keys.add('t-run'); b.classList.toggle('on', keys.has('t-run')); return; }
        b.classList.add('on');
        if (HOLD[k]) keys.add(HOLD[k]); else press(ONCE[k]);
      };
      b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (k !== 'run') b.classList.remove('on'); if (HOLD[k]) keys.delete(HOLD[k]); };
    }
  }

  const held = (...ks) => (ks.some((k) => keys.has(k)) ? 1 : 0);

  /** Read the controls and tell the host, on change and at most 20 times a second. */
  function pumpInput() {
    const now = performance.now(), can = controllable(), inCar = myCarId >= 0;
    const fwd = held('w', 'arrowup') - held('s', 'arrowdown') || -pad.y;
    const side = held('d', 'arrowright') - held('a', 'arrowleft') || pad.x;
    const n = { x: 0, y: 0, sp: false, s: 0, th: 0, hb: false, a: null, am: false, up: false, as: false, tr: false };

    if (can) {
      const keyFire = held('t-fire', 'f') || (!inCar && held(' ')), fire = mouseFire || keyFire;
      const auto = R.GUNS[myRow[12]]?.auto;
      // Holding the button on a gun that fires once per pull pulls it again for you.
      n.tr = !!fire && (auto || now % 300 < 200 || now - lastFireAt > 300);
      if (fire) lastFireAt = now;
      const steady = mouseAim || held('t-aim');
      const recent = now - lastFireAt < 700;
      if (inCar) {
        n.s = side; n.th = touch ? held('t-gas', 'w') - held('t-brake', 's') : fwd; n.hb = !!held(' ', 't-hand');
      } else if (fwd || side) {
        // Camera-relative: W walks away from the camera, D walks screen-right.
        const x = fwd * Math.cos(camYaw) - side * Math.sin(camYaw), y = fwd * Math.sin(camYaw) + side * Math.cos(camYaw);
        const len = Math.max(1, Math.hypot(x, y));
        n.x = +(x / len).toFixed(2); n.y = +(y / len).toFixed(2);
        n.sp = !!held('shift', 't-run');
      }
      // With no mouse there's no crosshair, so you shoot where you face and
      // the host is generous about it.
      const sighted = locked || touch;
      n.as = !locked;
      if (sighted && (steady || recent) && gl) {
        const from = predCar ?? me, hit = gl.aimPoint(bodies());
        n.a = +Math.atan2(hit.y - from.y, hit.x - from.x).toFixed(3);
        n.up = hit.up;
        n.am = !inCar;
        onTarget = !!hit.on?.[4] || (hit.up && !!heliEnt);
      } else onTarget = false;
    }
    input = n;
    if (me && !inCar) { me.ix = n.x; me.iy = n.y; me.sprint = n.sp; me.aim = n.a; me.aiming = n.am; }

    const core = `${n.sp}${n.s}${n.th}${n.hb}${n.am}${n.up}${n.as}${n.tr}${n.a == null}${!n.x && !n.y}`, all = `${core}|${n.x}|${n.y}|${n.a}`;
    if (all === sent || (core === sentCore && now - sentAt < 50)) return;
    sent = all; sentCore = core; sentAt = now;
    if (room) intent({ t: 'in', ...n });
  }

  /** Everything the crosshair could rest on: [x, y, radius, height, is it a target]. */
  function bodies() {
    const out = [];
    for (const c of copEnts.values()) out.push([c.x, c.y, 10, 24, true]);
    if (me) R.STAFF.forEach((q, i) => { if (staffFlags[i] !== 1 && dist2(q, me) < 300 ** 2) out.push([q.x, q.y, 9, 23, false]); });
    for (const p of plEnts.values()) if (p.alive && p.carId < 0) out.push([p.x, p.y, 10, 24, true]);
    for (const p of pedEnts) if (!p.dead) out.push([p.x, p.y, 9, 23, false]);
    for (const [id, c] of carEnts) if (!c.dead && id !== myCarId) out.push([c.x, c.y, 17, c.model === 6 ? 40 : 18, c.kind !== 0]);
    return out;
  }

  /** Everyone and everything we could walk into, for the prediction to stop at. */
  function solidNear(at) {
    const near = (q) => Math.abs(q.x - at.x) < 70 && Math.abs(q.y - at.y) < 70;
    const out = [];
    for (const q of pedEnts) if (!q.dead && !q.down && near(q)) out.push(q);
    for (const q of copEnts.values()) if (near(q)) out.push(q);
    for (const q of plEnts.values()) if (q.alive && q.carId < 0 && near(q)) out.push(q);
    R.STAFF.forEach((q, i) => { if (staffFlags[i] !== 1 && near(q)) out.push(q); });
    for (const c of carEnts.values()) if (near(c)) out.push({ x: c.x, y: c.y, yaw: c.yaw ?? c.yawT, half: R.halfLength({ kind: KINDS[c.kind], model: c.model }) });
    return out;
  }

  /** Run our own body forward on the same clock the host uses. */
  function predict(dt) {
    if (!controllable()) return;
    predictAcc = Math.min(predictAcc + dt, R.TICK_MS * MAX_CATCHUP);
    while (predictAcc >= R.TICK_MS) {
      predictAcc -= R.TICK_MS;
      if (predCar) R.stepCarPhysics(predCar, input.s, input.th, input.hb);
      else if (me && myCarId < 0) R.stepFoot(me, solidNear(me));
    }
  }

  /* ============================== the loop ============================== */

  function startRender() {
    if (raf !== null || !active) return;
    predictAcc = 0;
    let last = performance.now();
    const frame = (ts) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(120, ts - last);
      last = ts;
      pumpInput();
      predict(dt);
      if (gl) drawFrame(ts, dt);
      drawHUD(ts);
    };
    raf = requestAnimationFrame(frame);
  }

  function stopRender() {
    if (raf === null) return;
    cancelAnimationFrame(raf);
    raf = null;
  }

  /* ---- per-frame scene update ---- */

  const lerpK = (e, now) => Math.min(1, (now - e.t0) / INTERP_MS);
  function eased(e, now) {
    const k = lerpK(e, now);
    e.x = e.fx + (e.tx - e.fx) * k;
    e.y = e.fy + (e.ty - e.fy) * k;
    e.yaw = e.yawF + shortest(e.yawF, e.yawT) * k;
    return e;
  }

  function drawFrame(ts, dt) {
    const now = performance.now();
    const { players, cars, cops, peds } = figures;
    const ride = myCarId >= 0 ? carEnts.get(myCarId) : null;
    const focus = predCar ? { x: predCar.x, y: predCar.y, yaw: predCar.yaw, speed: predCar.speed, car: true }
      : ride ? { ...pick(eased(ride, now)), speed: ride.speed, car: true }
        : me ? { x: me.x, y: me.y, yaw: me.yaw, speed: 0, car: false }
          : { x: 1540, y: 900, yaw: Math.PI / 2, speed: 0, car: false };
    const far = (e, d = 1050) => Math.abs(e.x - focus.x) > d || Math.abs(e.y - focus.y) > d;
    // The simulation moves at 20Hz; ease what we draw so the frames between
    // ticks aren't wasted. Teleports (respawn, stepping into a car) snap.
    smoothFocus(focus, dt);
    const alive = !!((myRow?.[6] ?? ALIVE) & ALIVE), hp = myRow?.[4] ?? 100;
    hurt *= Math.exp(-dt * 0.0035);
    focus.bus = ride?.model === 6 && ride.kind === 0;
    focus.aiming = alive && (mouseAim || !!held('t-aim'));
    focus.hurt = alive ? Math.max(hurt, hp < 30 ? (30 - hp) / 30 * (0.5 + Math.sin(ts / 260) * 0.12) : 0) : 0.85;
    gl.begin(focus, now, dt);

    /* players, me included */
    const seat = mySeat();
    const rows = new Map();
    for (const [i, e] of plEnts) rows.set(i, { ...eased(e, now), dead: !e.alive, shown: e.carId === -1 });
    if (me && seat >= 0) rows.set(seat, { x: focus.x, y: focus.y, yaw: input.am && input.a != null ? input.a : focus.yaw, dead: !alive, shown: myCarId < 0, aiming: input.am, gun: myRow?.[12] ?? 0, fit: myRow?.[19] ?? 0 });
    for (const [i, s] of rows) {
      let f = players.get(i);
      if (f && f.fit !== (s.fit ?? 0)) { gl.remove(f); f = null; }     // new clothes, new figure
      if (!f) {
        const who = view.seats[i];
        f = gl.makePerson(i, { fit: s.fit ?? 0, top: parseInt((R.COLOR_HEX[who?.color] || '#888888').slice(1), 16), name: i === seat ? null : who?.name || '?' });
        f.fit = s.fit ?? 0;
        players.set(i, f);
      }
      f.g.visible = s.shown;
      gl.updatePerson(f, s, now, dt);
    }
    for (const [i, f] of players) if (!rows.has(i)) { gl.remove(f); players.delete(i); }
    stepSounds(focus, alive, now);

    /* cars */
    for (const [id, e] of carEnts) {
      let c = cars.get(id);
      const look = `${e.kind},${e.model},${e.paint}`;
      if (!c || c.look !== look) {
        if (c) gl.remove(c);
        c = gl.makeCar(e.kind, e.model, e.paint);
        c.look = look;
        cars.set(id, c);
      }
      const at = id === myCarId ? focus : eased(e, now), mine = id === myCarId && predCar;
      gl.updateCar(c, {
        x: at.x, y: at.y, yaw: at.yaw, speed: mine ? predCar.speed : e.speed, slip: mine ? predCar.slip : e.slip,
        hp: e.hp, dead: e.dead, driven: e.driverSeat !== -1,
      }, now, dt);
    }
    for (const [id, c] of cars) if (!carEnts.has(id)) { gl.remove(c); cars.delete(id); }

    /* garda on foot, and the ones who no longer are */
    for (const [id, e] of copEnts) {
      let f = cops.get(id);
      if (!f) cops.set(id, f = e.gang ? gangster(id) : gl.makePerson(id, { cop: true }));
      gl.updatePerson(f, { ...eased(e, now), gun: e.gang ? 1 + id % 2 : 0 }, now, dt);
    }
    for (const [id, f] of cops) if (!copEnts.has(id)) { gl.remove(f); cops.delete(id); }
    corpses = corpses.filter((c) => {
      if (now > c.until) { gl.remove(c.f); return false; }
      gl.updatePerson(c.f, { x: c.x, y: c.y, yaw: c.yaw, dead: true }, now, dt);
      return true;
    });

    /* peds */
    pedEnts.forEach((e, i) => {
      const f = peds[i] ??= gl.makePerson(i + 3);
      eased(e, now);
      f.g.visible = !far(e);
      if (f.g.visible) gl.updatePerson(f, e, now, dt);
    });

    /* the people who never go outside */
    R.STAFF.forEach((q, i) => {
      const seen = !far(q, 380);
      if (!figures.staff[i]) {
        if (!seen) return;
        figures.staff[i] = gl.makePerson(i * 7 + 2, q.role === 'garda' ? { cop: true } : q.role === 'medic' ? { top: 0x3fa39a } : q.role === 'clerk' ? { top: 0x2c3138 } : {});
      }
      const f = figures.staff[i], k = staffFlags[i];
      f.g.visible = seen;
      if (seen) gl.updatePerson(f, { x: q.x, y: q.y, yaw: q.yaw, dead: k === 1, hands: k === 2, dance: q.role === 'dancer' && !k }, now, dt);
    });

    const def = myMission && CITY.MISSION_DEFS[myMission.def];
    const goal = myMission && myMission.x >= 0 ? { x: myMission.x, y: myMission.y, gate: def.kind === 'race' && myMission.stage > 0 } : null;
    gl.setMission(goal, !!myMission, now);
    gl.setItems(def?.kind === 'fetch' && goal ? [...loot, [`p${goal.x},${goal.y}`, 'crate', goal.x, goal.y]] : loot, now);
    gl.setRockets(rockets, now, dt);
    gl.setHeli(heliEnt, now, dt);
    gl.render(focus, now, dt);
    camYaw = gl.camYaw;

    // The gold line, by street. Twice a second is plenty.
    if (waypoint && dist2(focus, waypoint) < 60 ** 2) { waypoint = null; play('check'); }
    const to = goal ?? waypoint;
    if (to && now - pathAt > 500) { pathAt = now; path = [[focus.x, focus.y], ...CITY.route(focus.x, focus.y, to.x, to.y)]; }
    if (!to) path = null;
    drawMinimap(focus, goal);
    if (mapOpen) drawBigMap(focus, goal);
    showPlace(placeName(focus.x, focus.y));

    if (audio) {
      const near = [...carEnts].filter(([id, e]) => id !== myCarId && !e.dead && e.driverSeat !== -1)
        .map(([, e]) => ({ x: e.x, y: e.y, speed: e.speed, kind: e.kind, d: (e.x - focus.x) ** 2 + (e.y - focus.y) ** 2 })).sort((a, b) => a.d - b.d);
      const slip = Math.abs(predCar?.slip ?? ride?.slip ?? 0);
      audio.update({
        x: focus.x, y: focus.y, yaw: camYaw, dt,
        mine: ride && !ride.dead ? { speed: focus.speed, throttle: input.th, screech: Math.min(1, Math.max(0, slip - 2.6) / 6) } : null,
        cars: near.slice(0, 4), sirens: near.filter((c) => c.kind === 1).slice(0, 2), heli: heliEnt, storm: gl.storm, dark: gl.dark, venue: venueAt(focus),
      });
    }
  }

  /** Whichever room with music in it you can hear, and how much of it. */
  function venueAt(f) {
    let best = null;
    for (const q of CITY.ROOMS) {
      const station = { club: 3, arcade: 2, pub: 1 }[q.kind];
      if (!station) continue;
      const out = Math.hypot(Math.max(q.x - f.x, 0, f.x - q.x - q.w), Math.max(q.y - f.y, 0, f.y - q.y - q.h));
      const gain = out < 1 ? 1 : 0.3 * Math.max(0, 1 - out / 190);
      if (gain > (best?.gain ?? 0)) best = { station, gain: gain * (q.kind === 'club' ? 1 : 0.55), muffled: out >= 1 };
    }
    return best;
  }

  const pick = ({ x, y, yaw }) => ({ x, y, yaw });

  let stepX = 0, stepY = 0;
  /** A footfall every stride. */
  function stepSounds(f, alive) {
    if (f.car || !alive) { stepX = f.x; stepY = f.y; return; }
    const d = Math.hypot(f.x - stepX, f.y - stepY);
    if (d > (input.sp ? 34 : 24)) { stepX = f.x; stepY = f.y; if (d < 90) play('step', f.x, f.y); }
  }

  let soft = null;                 // last drawn { x, y, yaw, car }
  function smoothFocus(f, dt) {
    if (soft && soft.car === f.car && Math.hypot(f.x - soft.x, f.y - soft.y) < 70) {
      const k = 1 - Math.exp(-dt * 0.022);
      f.x = soft.x + (f.x - soft.x) * k;
      f.y = soft.y + (f.y - soft.y) * k;
      f.yaw = soft.yaw + shortest(soft.yaw, f.yaw) * k;
    }
    soft = { x: f.x, y: f.y, yaw: f.yaw, car: f.car };
  }

  function showPlace(name) {
    if (!name || name === place) return;
    place = name;
    const box = el('place');
    if (!box) return;
    box.textContent = name;
    box.classList.remove('show');
    void box.offsetWidth;          // restart the CSS animation
    box.classList.add('show');
  }

  /* ============================== minimap ============================== */

  const MAP_K = 0.5;

  function buildMinimapBase() {
    const k = MAP_K;
    const c = document.createElement('canvas');
    c.width = CITY.WORLD_W * k; c.height = CITY.WORLD_H * k;
    const x = c.getContext('2d');
    x.fillStyle = '#272b31';
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#555d66';
    for (const r of CITY.ROADS) x.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
    x.fillStyle = '#2e5f86';
    for (const w of CITY.WATER) x.fillRect(w.x * k, w.y * k, w.w * k, w.h * k);
    x.fillStyle = '#555d66';
    for (const b of CITY.BRIDGES) x.fillRect(b.x * k, CITY.RIVER.y * k, b.w * k, CITY.RIVER.h * k);
    x.strokeStyle = 'rgba(0,0,0,.35)';
    for (const b of CITY.BLOCKS) {
      x.fillStyle = { park: '#2f5b40', trinity: '#2f5b40', sand: '#a8946a', stack: '#5a4a3c' }[b.kind] ?? '#363c46';
      x.fillRect(b.x * k, b.y * k, b.w * k, b.h * k);
      x.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k);
    }
    x.fillStyle = '#7d8794';                 // the buildings you can go into
    for (const r of CITY.ROOMS) x.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
    for (const d of CITY.DOORS) x.fillRect((d.x - (d.ns ? d.w / 2 : 14)) * k, (d.y - (d.ns ? 14 : d.w / 2)) * k, (d.ns ? d.w : 28) * k, (d.ns ? 28 : d.w) * k);
    mapBase = c;
  }

  /** Everything worth marking: [x, y, colour, letter, always keep it on the map]. */
  function blips(goal) {
    const out = [];
    if (!myMission) CITY.MISSION_DEFS.forEach((d) => out.push([d.marker.x, d.marker.y, '#ffc53d', d.name[0]]));
    for (const s of CITY.SHOPS) out.push([s.x, s.y, ...SHOP_LOOK[s.id]]);
    for (const q of R.ESTATE) if (q.home) { const mine = R.owns(myRow?.[18] ?? 0, q); out.push([q.spot.x, q.spot.y, mine ? '#ffffff' : '#9aa4b2', mine ? 'H' : '$']); }
    const flash = Math.floor(performance.now() / 260) % 2 ? '#3d7dff' : '#e5484d';
    for (const e of carEnts.values()) if (e.kind === 1 && !e.dead && e.driverSeat === -2) out.push([e.x, e.y, flash]);
    for (const e of copEnts.values()) out.push([e.x, e.y, e.gang ? '#e5484d' : '#6ea0ff']);
    if (heliEnt) out.push([heliEnt.x, heliEnt.y, flash, 'H']);
    for (const [i, e] of plEnts) if (e.alive) out.push([e.x, e.y, R.COLOR_HEX[view.seats[i]?.color] || '#888', view.seats[i]?.name?.[0]?.toUpperCase(), true]);
    if (goal) out.push([goal.x, goal.y, '#ffc53d', '', true]);
    if (waypoint) out.push([waypoint.x, waypoint.y, '#ff7ac8', '', true]);
    return out;
  }
  function drawBlip(x, px, py, color, letter, r) {
    x.beginPath(); x.arc(px, py, letter ? r : r * 0.7, 0, Math.PI * 2);
    x.fillStyle = color; x.fill();
    x.lineWidth = r * 0.22; x.strokeStyle = 'rgba(10,14,20,.85)'; x.stroke();
    if (letter) { x.fillStyle = '#10141c'; x.font = `800 ${r * 1.35}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(letter, px, py + r * 0.08); }
  }
  function drawArrow(x, px, py, a, r) {
    x.save(); x.translate(px, py); x.rotate(a);
    x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.72, r * 0.75); x.lineTo(0, r * 0.35); x.lineTo(-r * 0.72, r * 0.75); x.closePath();
    x.fillStyle = '#fff'; x.fill(); x.lineWidth = r * 0.16; x.strokeStyle = '#10141c'; x.stroke();
    x.restore();
  }
  function drawPath(x, k) {
    if (!path) return;
    x.beginPath();
    path.forEach(([px, py], i) => (i ? x.lineTo(px * k, py * k) : x.moveTo(px * k, py * k)));
    x.lineJoin = x.lineCap = 'round'; x.strokeStyle = myMission ? '#ffc53d' : '#ff7ac8';
    x.stroke();
  }

  /** Turns with the camera, so up is always the way you're looking. */
  function drawMinimap(f, goal) {
    const canvas = el('minimap');
    if (!canvas || !mapBase) return;
    const x = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    const k = f.car ? 0.42 - Math.min(0.12, Math.abs(f.speed) * 0.005) : 0.5;
    const cx = W / 2, cy = H * 0.62, turn = -camYaw - Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
    x.fillStyle = '#1d2126';
    x.fillRect(0, 0, W, H);
    x.save();
    x.translate(cx, cy); x.rotate(turn); x.scale(k / MAP_K, k / MAP_K); x.translate(-f.x * MAP_K, -f.y * MAP_K);
    x.drawImage(mapBase, 0, 0);
    x.lineWidth = 7 * MAP_K / k;
    drawPath(x, MAP_K);
    x.restore();
    for (const [bx, by, color, letter, keep] of blips(goal)) {
      const dx = (bx - f.x) * k, dy = (by - f.y) * k;
      let px = cx + dx * c - dy * s, py = cy + dx * s + dy * c;
      if (keep) { px = Math.max(16, Math.min(W - 16, px)); py = Math.max(16, Math.min(H - 16, py)); }
      if (px > -20 && py > -20 && px < W + 20 && py < H + 20) drawBlip(x, px, py, color, letter, 12);
    }
    drawArrow(x, cx, cy, f.yaw + Math.PI / 2 + turn, 15);
  }

  function drawBigMap(f, goal) {
    const canvas = el('bigmap'), k = canvas.width / CITY.WORLD_W, x = canvas.getContext('2d');
    x.drawImage(mapBase, 0, 0, canvas.width, canvas.height);
    x.lineWidth = 8;
    drawPath(x, k);
    x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '600 17px system-ui';
    // Names only where there's room for them: jobs first, then buildings.
    const taken = [];
    const label = (text, px, py) => {
      const w = x.measureText(text).width / 2 + 6;
      const at = [py, py + 46, py - 18].find((y) => !taken.some(([l, t, r, b]) => px - w < r && px + w > l && y - 14 < b && y + 5 > t));
      if (at === undefined) return;
      taken.push([px - w, at - 14, px + w, at + 5]);
      x.fillText(text, px, at);
    };
    const pins = blips(goal);
    for (const [bx, by, , letter] of pins) if (letter) taken.push([bx * k - 14, by * k - 14, bx * k + 14, by * k + 14]);
    if (!myMission) {
      x.font = '700 17px system-ui'; x.fillStyle = '#ffe6a8';
      for (const d of CITY.MISSION_DEFS) label(d.name, d.marker.x * k, d.marker.y * k - 21);
    }
    x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '600 17px system-ui';
    for (const b of CITY.BLOCKS) if (b.name && b.w > 150) label(b.name, (b.x + b.w / 2) * k, (b.y + b.h / 2) * k);
    for (const [bx, by, color, letter] of pins) drawBlip(x, bx * k, by * k, color, letter, 14);
    x.font = '600 16px system-ui'; x.fillStyle = 'rgba(255,255,255,.75)'; x.textAlign = 'left';
    x.fillText('Click anywhere for directions. M to close.', 18, canvas.height - 18);
    drawArrow(x, f.x * k, f.y * k, f.yaw + Math.PI / 2, 19);
  }

  /* ============================== HUD ============================== */

  const put = (sel, text) => { const e = el(sel); if (e.textContent !== text) e.textContent = text; };

  function toast(text, ms = 2600) {
    const t = el('toast');
    if (!t) return;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), ms);
  }
  function banner(big, sub, cls, ms) {
    const b = el('banner');
    if (!b) return;
    b.className = `banner ${cls}`;
    b.querySelector('.big').textContent = big;
    b.querySelector('.sub').innerHTML = sub;
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(banner.timer);
    banner.timer = setTimeout(() => b.classList.remove('show'), ms);
  }
  function pop(html, cls) {
    const box = el('pops');
    if (!box) return;
    const d = document.createElement('div');
    d.className = `pop ${cls}`;
    d.innerHTML = html;
    box.append(d);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => d.remove(), 2400);
  }

  function missionLine(def, m) {
    const mine = myCarId >= 0 && !!predCar;
    switch (def.kind) {
      case 'delivery': return 'Get the post to Trinity front gate.';
      case 'fetch': return `Parcels left: ${m.count}`;
      case 'race': return m.stage ? `Gate ${def.cps.length * def.laps - m.count + 1} of ${def.cps.length * def.laps}` : 'Get in the orange car.';
      case 'taxi': return m.stage % 2 ? 'Drop them off. Stop on the marker.' : mine ? 'Pick up the fare. Stop on the marker.' : 'Get in the taxi.';
      case 'boost': return m.stage ? (def.id === 'export' ? 'Drive it into the warehouse at Berth 9.' : 'Bring it to the docks. No scratches.') : 'Find the orange sports car.';
      case 'survive': return 'Stay out of the cells.';
      case 'heist': return m.stage ? 'Get to the yard at St James’s Gate!' : `Hold the door: ${Math.min(100, m.hold)}%`;
      case 'clear': return `Clear the warehouse. ${m.count} left.`;
      case 'rob': return `Tills to go: ${m.count}`;
      default: return 'Wreck the orange car.';
    }
  }

  function drawHUD(ts) {
    if (view?.phase !== 'playing' || !root.querySelector('.hud') || !gl) return;

    if (myRow) {
      const [, , , , hp, stars, flags, , money, , , armour, gun] = myRow;
      const alive = !!(flags & ALIVE);
      shownMoney += (money - shownMoney) * 0.16;
      if (Math.abs(money - shownMoney) < 1) shownMoney = money;
      put('money', '$' + Math.round(shownMoney).toLocaleString());
      const row = el('stars');
      for (let i = 0; i < 5; i++) row.children[i].classList.toggle('lit', i < stars);
      // Blinking stars mean they've lost you and it's cooling off.
      row.classList.toggle('hiding', stars > 0 && !(flags & SEEN));
      if (stars > lastStars) play('star');
      lastStars = stars;
      el('hpfill').style.width = Math.max(0, hp) + '%';
      el('hpfill').classList.toggle('low', hp < 30);
      el('arfill').style.width = armour + '%';
      put('wname', R.GUNS[gun].name);
      put('wammo', R.GUNS[gun].melee ? '' : gun ? String(ammoOf(gun)) : '∞');
      const rob = myRow[20];
      el('robbing').hidden = !rob;
      if (rob) el('robbing').querySelector('b').style.width = `${100 - rob / R.secs(3) * 100}%`;
      el('wasted').hidden = alive;
      if (!alive && wasAlive) {
        const busted = !!(flags & BUSTED);
        el('wasted').classList.toggle('busted', busted);
        el('wasted').querySelector('.big').textContent = busted ? 'BUSTED' : 'WASTED';
        el('wasted').querySelector('.sub').textContent = busted ? 'Pearse Street kept your guns.' : 'Waking up at the Mater…';
        shopOpen = false;
        play('wasted');
      }
      wasAlive = alive;
    }

    const mb = el('missionbox');
    mb.hidden = !myMission;
    if (myMission) {
      const def = CITY.MISSION_DEFS[myMission.def];
      put('mname', def.name);
      put('mline', missionLine(def, myMission));
      put('mtime', `${Math.floor(myMission.secs / 60)}:${String(myMission.secs % 60).padStart(2, '0')}`);
      el('mtime').classList.toggle('low', myMission.secs <= 10);
    }

    const ride = myCarId >= 0 ? carEnts.get(myCarId) : null;
    el('speedo').hidden = !ride;
    if (ride) put('kmh', String(Math.round(Math.abs(predCar?.speed ?? ride.speed) * 6)));

    const ret = el('reticle');
    ret.hidden = !(locked || touch) || !controllable();
    ret.classList.toggle('aim', input.am || input.a != null);
    ret.classList.toggle('on', onTarget);

    const sheet = el('keysheet');
    const early = ts - enteredAt < 45000 && !touch;
    put('keysheet', !early ? (touch ? '' : 'Tab: controls') : !locked ? 'Click the city to take control. Esc lets go.'
      : ride ? 'WASD drive · Space handbrake · Click shoot · E get out · R radio' : 'WASD walk · Shift sprint · Click shoot · Right click aim · E car or job · M map');
    sheet.classList.toggle('loud', early && !locked);
    if (touch) root.querySelector('.city').classList.toggle('driving', !!ride);

    el('bigmap').hidden = !mapOpen;
    renderShop();
    renderPrompts();

    const board = el('scores');
    board.hidden = !(showScores && myRow);
    if (!board.hidden) {
      board.innerHTML = '<div class="shead">Leaderboard</div>' + scoreRows() + '<div class="shead keys">Controls</div><div class="keys">' +
        CONTROLS.map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(v)}</span>`).join('') + '</div>';
    }
  }

  /* ---- the shop ---- */

  const shopHere = () => {
    const at = predCar ?? me;
    return at ? R.counterAt({ x: at.x, y: at.y, inCar: myCarId >= 0, owned: myRow?.[18] ?? 0 }) : null;
  };

  let shopKey = '';
  function renderShop() {
    const shop = shopHere(), box = el('shop');
    if (!shop) shopOpen = false;
    box.hidden = !shopOpen;
    if (!shopOpen) { shopKey = ''; return; }
    const money = myRow?.[8] ?? 0, key = shop.name + shop.items.map((i) => i.id + (money >= i.price));
    if (key === shopKey) return;
    shopKey = key;
    box.innerHTML = `<div class="shead">${esc(shop.name)}</div>` + shop.items.map((it, i) =>
      `<button data-id="${it.id}" class="${money < it.price ? 'poor' : ''}"><kbd>${i + 1}</kbd><span>${esc(it.label)}</span><b>${it.price ? `$${it.price.toLocaleString()}` : 'Free'}</b></button>`).join('');
    for (const b of box.querySelectorAll('button')) b.onclick = () => intent({ t: 'buy', id: b.dataset.id });
  }

  function scoreRows() {
    return [...lastSnapshotPl]
      .sort((a, b) => b[8] - a[8])
      .map((row) => {
        const s = view.seats[row[0]];
        return `<div class="srow"><span class="chip" style="background:${R.COLOR_HEX[s?.color] || '#888'}"></span>` +
          `<span class="nm">${esc(s?.name || '?')}${row[0] === mySeat() ? ' (you)' : ''}</span>` +
          `<span class="cash">$${row[8].toLocaleString()}</span>` +
          `<span class="kd">${row[9]}/${row[10]}</span></div>`;
      }).join('');
  }

  let promptKey = '';
  function renderPrompts() {
    const box = el('prompts');
    if (!box) return;
    const out = [];
    const pos = predCar ?? me;

    if (controllable() && pos) {
      const shop = shopHere();
      if (shop && !shopOpen) out.push(['B', shop.items.length === 1 && shop.items[0].id === 'deed' ? `${shop.name} is for sale` : `Buy at ${shop.name}`, 'buy']);
      if (myCarId >= 0) {
        if (Math.abs(predCar?.speed ?? 0) < 4 && predCar) out.push(['E', 'Get out', 'go']);
      } else {
        const job = !myMission && CITY.MISSION_DEFS.find((def) => dist2(pos, def.marker) < R.MARKER_RANGE ** 2);
        const owned = myRow?.[18] ?? 0, here = CITY.roomAt(pos.x, pos.y);
        const bed = here?.home && R.owns(owned, here) && dist2(pos, here.spot) < 62 ** 2;
        if (job) out.push(['E', `${job.name} · $${job.reward.toLocaleString()}`, 'go']);
        else if (bed) out.push(['E', 'Get some sleep', 'go']);
        else if (myRow?.[20]) { /* busy */ }
        else if (R.tillAt({ x: pos.x, y: pos.y, carId: null, owned }, tills, 0)) out.push(['E', 'Rob the till', 'danger']);
        else {
          let best = null, bd = R.ENTER_RANGE ** 2;
          for (const e of carEnts.values()) {
            if (e.dead || e.kind === 2 || (e.driverSeat >= 0 && e.riders >= 3)) continue;
            const d = dist2(pos, e);
            if (d < bd && CITY.hasLOS(pos.x, pos.y, e.x, e.y)) { best = e; bd = d; }
          }
          if (best) {
            out.push(['E', best.driverSeat >= 0 ? `Ride with ${view.seats[best.driverSeat]?.name ?? 'them'}` : best.driverSeat === -2 ? 'Carjack' : 'Take the car',
              best.driverSeat >= 0 ? 'go' : 'danger']);
          }
        }
      }
    }
    const html = out.map(([k, label, cls]) => `<div class="prompt ${cls}"><kbd>${esc(k)}</kbd>${esc(label)}</div>`).join('');
    if (html !== promptKey || !box.children.length) { promptKey = html; box.innerHTML = html; }
  }

  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  /* ============================== panels ============================== */

  function render() {
    if (!view) return;
    if (view.phase === 'lobby') { renderWait(); return; }
    const feed = el('feed');
    if (feed) {
      feed.innerHTML = (view.log || []).slice(-6).map((l) => `<div>${esc(l)}</div>`).join('');
    }
  }

  function renderWait() {
    if (!root.querySelector('.codeval')) root.innerHTML = WAIT_HTML;
    el('codeval').textContent = view.code;

    el('seats').innerHTML = view.seats.map((s) => `
      <li class="${s.connected ? '' : 'gone'}">
        <div class="chip" style="background:${R.COLOR_HEX[s.color]}"></div>
        <div class="nm">${esc(s.name)}</div>
        <div class="badge">${s.id === view.hostId ? 'host' : ''}${s.id === selfId ? ' · you' : ''}</div>
      </li>`).join('');

    const isHost = selfId === view.hostId;
    const startBtn = el('start');
    startBtn.hidden = !isHost;
    startBtn.onclick = () => intent({ t: 'start' });
    el('starthint').textContent = isHost
      ? (view.seats.length === 1 ? 'Solo run — or wait for the crew.' : `${view.seats.length} ready to cause trouble.`)
      : 'Waiting for the host to start…';

    const copy = el('copy');
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(view.code);
        copy.textContent = 'Copied!';
      } catch {
        copy.textContent = 'Press Ctrl+C';
      }
      setTimeout(() => { copy.textContent = 'Copy code'; }, 1400);
    };
  }

  /* ========================= tab lifecycle ========================= */

  function onShow() {
    active = true;
    audio?.unlock();
    if (view?.phase === 'playing' && gl) startRender();
  }

  function onHide() {
    releaseAll();
    active = false;
    if (locked) document.exitPointerLock();
    audio?.pause();
    stopRender();
  }

  gta.onShow = onShow;
  gta.onHide = onHide;

  const shortest = (from, to) => {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };

  showLobby();
}

const gta = { id: GAME, title: 'GTA 7: Dublin', init };

export default gta;
