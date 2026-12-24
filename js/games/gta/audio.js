// Every sound in GTA: Dublin, made on the spot with Web Audio. No samples:
// noise, oscillators and envelopes, so it costs nothing to download.
//
// index.js says what happened and where; this works out how loud and from
// which side. Nothing plays until the player has clicked something, because
// browsers (rightly) insist.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const STATIONS = ['Radio off', 'Liffey FM', 'Nightline 88.4', 'Pirate 102'];

export function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ac = new Ctx();
  const master = ac.createGain(), sfx = ac.createGain(), music = ac.createGain();
  const squash = ac.createDynamicsCompressor();
  squash.threshold.value = -16; squash.ratio.value = 6;
  sfx.connect(squash); music.connect(squash); squash.connect(master); master.connect(ac.destination);
  master.gain.value = 0.75; music.gain.value = 0;

  const noise = (() => {
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  const crunch = (() => {
    const w = ac.createWaveShaper(), c = new Float32Array(257);
    for (let i = 0; i < 257; i++) c[i] = Math.tanh((i / 128 - 1) * 3);
    w.curve = c;
    return w;
  })();
  crunch.connect(sfx);
  // A short tail off the buildings, so shots sound like they're in a street.
  const verb = ac.createConvolver();
  {
    const n = ac.sampleRate * 1.6, b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4; }
    verb.buffer = b;
    const g = ac.createGain();
    g.gain.value = 0.22;
    verb.connect(g).connect(sfx);
  }

  const ear = { x: 0, y: 0, yaw: 0 };
  /** Where a sound comes out: { gain, pan } for something at (x,y). */
  const place = (x, y, reach) => {
    if (x == null) return { gain: 1, pan: 0 };
    const dx = x - ear.x, dy = y - ear.y, d = Math.hypot(dx, dy);
    const side = d < 1 ? 0 : (dy * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / d;
    return { gain: 1 / (1 + (d / reach) ** 2), pan: clamp(side * Math.min(1, d / 80), -1, 1) * 0.8 };
  };
  const out = (x, y, reach, vol, wet = false) => {
    const { gain, pan } = place(x, y, reach);
    if (gain * vol < 0.004) return null;
    const g = ac.createGain(), p = ac.createStereoPanner();
    g.gain.value = gain * vol; p.pan.value = pan;
    g.connect(p).connect(sfx);
    if (wet) p.connect(verb);
    return g;
  };

  /** A burst of filtered noise. */
  function hiss(to, { at = 0, dur, from, till = from, q = 0.8, vol = 1, type = 'lowpass', attack = 0.001 }) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, till), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(to);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function tone(to, { at = 0, dur, from, till = from, vol = 1, type = 'sine', attack = 0.002 }) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, till), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(to);
    o.start(t); o.stop(t + dur + 0.05);
  }
  const chime = (notes, step, vol = 0.16, type = 'triangle') => notes.forEach((n, i) => tone(sfx, { at: i * step, dur: 0.32, from: n, vol, type }));

  const SOUNDS = {
    shot0(o) { hiss(o, { dur: 0.16, from: 6500, till: 500, vol: 0.9 }); tone(o, { dur: 0.09, from: 220, till: 50, vol: 0.8 }); },
    shot1(o) { hiss(o, { dur: 0.09, from: 5200, till: 700, vol: 0.7 }); tone(o, { dur: 0.05, from: 260, till: 70, vol: 0.5 }); },
    shot2(o) { hiss(o, { dur: 0.36, from: 4200, till: 180, vol: 1.2 }); tone(o, { dur: 0.2, from: 150, till: 34, vol: 1.1 }); hiss(o, { at: 0.42, dur: 0.05, from: 2600, vol: 0.2, type: 'bandpass' }); hiss(o, { at: 0.54, dur: 0.06, from: 1900, vol: 0.22, type: 'bandpass' }); },
    shot3(o) { hiss(o, { dur: 0.9, from: 900, till: 3800, vol: 0.8, type: 'bandpass', attack: 0.02 }); tone(o, { dur: 0.3, from: 120, till: 40, vol: 0.9 }); },
    shot4(o) { hiss(o, { dur: 0.13, from: 7200, till: 420, vol: 1 }); tone(o, { dur: 0.08, from: 190, till: 48, vol: 0.9 }); },
    swing(o) { hiss(o, { dur: 0.17, from: 500, till: 1900, vol: 0.5, type: 'bandpass', attack: 0.05 }); },
    bump(o) { hiss(o, { dur: 0.09, from: 420, till: 110, vol: 0.7 }); tone(o, { dur: 0.08, from: 95, till: 55, vol: 0.5 }); },
    clunk(o) { hiss(o, { dur: 0.07, from: 900, till: 200, vol: 0.5 }); tone(o, { dur: 0.16, from: 165, till: 120, vol: 0.45, type: 'triangle' }); },
    bell(o) { for (let i = 0; i < 44; i++) tone(o, { at: i * 0.09, dur: 0.08, from: i % 2 ? 1980 : 2140, vol: 0.12, type: 'square' }); },
    boom(o) { hiss(o, { dur: 1.9, from: 2600, till: 45, vol: 2.2 }); tone(o, { dur: 0.9, from: 95, till: 20, vol: 2 }); hiss(o, { at: 0.12, dur: 1.2, from: 5200, till: 900, vol: 0.24, type: 'highpass' }); },
    crash(o, k) { hiss(o, { dur: 0.14 + k * 0.3, from: 3400, till: 260, vol: 0.5 + k }); tone(o, { dur: 0.16, from: 130, till: 44, vol: 0.5 + k * 0.7 }); if (k > 0.35) for (let i = 0; i < 7; i++) hiss(o, { at: 0.05 + Math.random() * 0.35, dur: 0.06, from: 4500 + Math.random() * 4500, q: 14, vol: 0.4, type: 'bandpass' }); },
    knock(o, k) { hiss(o, { dur: 0.12, from: 1900, till: 300, vol: 0.7 }); tone(o, { dur: 0.35, from: 420 - k * 110, till: 380 - k * 110, vol: 0.32, type: 'triangle' }); tone(o, { dur: 0.22, from: 1130 - k * 260, vol: 0.13, type: 'square' }); },
    clatter(o, k) { hiss(o, { dur: 0.07, from: 2300, q: 5, vol: 0.4, type: 'bandpass' }); tone(o, { dur: 0.12, from: 700 - k * 200, vol: 0.12, type: 'square' }); },
    thump(o) { hiss(o, { dur: 0.13, from: 500, till: 90, vol: 1.1 }); tone(o, { dur: 0.14, from: 110, till: 42, vol: 1 }); },
    horn(o) { for (const f of [392, 494]) tone(o, { dur: 0.55, from: f, vol: 0.16, type: 'sawtooth', attack: 0.02 }); },
    step(o) { hiss(o, { dur: 0.05, from: 700 + Math.random() * 500, till: 160, vol: 0.22 }); },
    door(o) { hiss(o, { dur: 0.09, from: 900, till: 120, vol: 0.8 }); tone(o, { dur: 0.09, from: 120, till: 60, vol: 0.6 }); },
    hit() { tone(sfx, { dur: 0.05, from: 1900, till: 1500, vol: 0.16, type: 'square' }); },
    kill() { tone(sfx, { dur: 0.07, from: 1300, vol: 0.2, type: 'square' }); tone(sfx, { at: 0.07, dur: 0.12, from: 860, vol: 0.2, type: 'square' }); },
    hurt() { hiss(sfx, { dur: 0.1, from: 900, till: 200, vol: 0.45 }); },
    cash() { chime([1568, 2093], 0.06, 0.1); },
    got() { chime([660, 990], 0.07, 0.14); },
    nope() { chime([220, 185], 0.1, 0.14, 'square'); },
    dry() { hiss(sfx, { dur: 0.03, from: 3000, vol: 0.3, type: 'bandpass' }); },
    check() { chime([784, 1175], 0.08, 0.17); },
    job() { chime([392, 523, 659], 0.1, 0.15); },
    passed() { chime([523, 659, 784, 1047, 784, 1047], 0.13, 0.2); },
    failed() { chime([392, 370, 349, 262], 0.2, 0.17); },
    wasted() { tone(sfx, { dur: 2.6, from: 130, till: 41, vol: 0.5, type: 'sawtooth', attack: 0.03 }); hiss(sfx, { dur: 1.6, from: 700, till: 60, vol: 0.5 }); },
    star() { tone(sfx, { dur: 0.22, from: 620, till: 930, vol: 0.12, type: 'square' }); },
  };
  const REACH = { shot0: 330, shot1: 330, shot2: 380, shot3: 380, boom: 720, crash: 220, shot4: 380, bell: 300, horn: 260, step: 70 };
  const recent = new Map();

  function play(name, x, y, power = 0.5) {
    if (ac.state !== 'running' || !SOUNDS[name]) return;
    // Twenty identical sounds in one frame is just clipping.
    const now = ac.currentTime, key = name + (x == null ? '' : `${Math.round(x / 90)},${Math.round(y / 90)}`);
    if (now - (recent.get(key) ?? -1) < 0.035) return;
    recent.set(key, now);
    if (recent.size > 200) recent.clear();
    const o = out(x, y, REACH[name] ?? 170, 0.6, /shot|boom|crash|horn/.test(name));
    if (o) SOUNDS[name](o, clamp(power, 0, 1.5));
  }

  /* ---- things that never stop: engines, sirens, rotor, tyres, rain ---- */

  const ramp = (param, v, t = 0.06) => param.setTargetAtTime(v, ac.currentTime, t);

  function voice(build) {
    const g = ac.createGain(), p = ac.createStereoPanner();
    g.gain.value = 0;
    g.connect(p).connect(sfx);
    return { g, p, ...build(g) };
  }
  const looped = (to, type, freq, q) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter();
    s.buffer = noise; s.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(to);
    s.start(0, Math.random());
    return f;
  };
  const osc = (to, type, freq, vol = 1) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g).connect(to);
    o.start();
    return o;
  };

  const engine = () => voice((g) => {
    const f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 1.4;
    f.connect(g);
    // Uneven partials are what separates a four-cylinder from an organ.
    const os = [osc(f, 'sawtooth', 50, 0.5), osc(f, 'square', 25, 0.35), osc(f, 'sawtooth', 75.6, 0.22)];
    const air = ac.createGain();
    air.gain.value = 0.12;
    air.connect(f);
    looped(air, 'bandpass', 380, 0.7);
    return { f, os, gear: 0, rpm: 0 };
  });
  const engines = Array.from({ length: 5 }, engine);   // [0] is yours

  function runEngine(e, speed, throttle, vol, own, dt) {
    const v = Math.abs(speed), gears = [0, 6, 11.5, 17, 23, 40];
    while (e.gear < 4 && v > gears[e.gear + 1] + 0.6) e.gear += 1;
    while (e.gear > 0 && v < gears[e.gear] - 0.8) e.gear -= 1;
    const want = 0.2 + 0.8 * clamp((v - gears[e.gear] * 0.62) / (gears[e.gear + 1] - gears[e.gear] * 0.62), 0, 1) + Math.abs(throttle) * 0.1;
    e.rpm += (want - e.rpm) * (1 - Math.exp(-dt * 0.011));
    const f = 26 + e.rpm * 92;
    ramp(e.os[0].frequency, f, 0.03); ramp(e.os[1].frequency, f / 2, 0.03); ramp(e.os[2].frequency, f * 1.503, 0.03);
    ramp(e.f.frequency, 240 + e.rpm * 1100 + Math.abs(throttle) * 900);
    ramp(e.g.gain, vol * (own ? 0.12 + e.rpm * 0.1 + Math.abs(throttle) * 0.07 : 0.13));
  }

  const sirens = Array.from({ length: 2 }, () => voice((g) => {
    const f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 0.8;
    f.connect(g);
    return { o: osc(f, 'sawtooth', 700, 0.5), o2: osc(f, 'square', 705, 0.2) };
  }));
  const rotor = voice((g) => {
    const chop = ac.createGain();
    chop.gain.value = 0.5;
    chop.connect(g);
    osc(chop.gain, 'sawtooth', 13, 0.5);
    looped(chop, 'lowpass', 420, 1);
    return {};
  });
  const tyres = voice((g) => ({ f: looped(g, 'bandpass', 1900, 7), f2: looped(g, 'bandpass', 2700, 9) }));
  const rain = voice((g) => { looped(g, 'highpass', 2600, 0.4); looped(g, 'bandpass', 900, 0.4); return {}; });
  const hum = voice((g) => { looped(g, 'lowpass', 210, 0.5); return {}; });
  const wind = voice((g) => ({ f: looped(g, 'bandpass', 500, 0.6) }));

  const loop = (v, x, y, reach, vol) => {
    const { gain, pan } = place(x, y, reach);
    ramp(v.g.gain, gain * vol); ramp(v.p.pan, pan);
  };

  /**
   * Once a frame. s: { x, y, yaw, dt, mine: {speed, throttle, screech}|null,
   * cars: [{x,y,speed}], sirens: [{x,y}], heli: {x,y}|null, storm, dark }
   */
  function update(s) {
    if (ac.state !== 'running') return;
    ear.x = s.x; ear.y = s.y; ear.yaw = s.yaw;
    const t = ac.currentTime;
    if (s.mine) { runEngine(engines[0], s.mine.speed, s.mine.throttle, 1, true, s.dt); ramp(engines[0].p.pan, 0); } else ramp(engines[0].g.gain, 0, 0.12);
    for (let i = 1; i < engines.length; i++) {
      const c = s.cars[i - 1], e = engines[i];
      if (!c) { ramp(e.g.gain, 0); continue; }
      const { gain, pan } = place(c.x, c.y, 95);
      runEngine(e, c.speed, 0.2, gain, false, s.dt);
      ramp(e.p.pan, pan);
    }
    sirens.forEach((v, i) => {
      const c = s.sirens[i];
      if (!c) { ramp(v.g.gain, 0, 0.2); return; }
      // Nearly in tune with one another, which is the unsettling part.
      const k = (t * (0.32 + i * 0.05) + i * 0.4) % 1, f = 620 + 640 * (k < 0.5 ? k * 2 : 2 - k * 2);
      ramp(v.o.frequency, f, 0.02); ramp(v.o2.frequency, f * 1.006, 0.02);
      loop(v, c.x, c.y, 330, 0.2);
    });
    if (s.heli) loop(rotor, s.heli.x, s.heli.y, 320, 1.1); else ramp(rotor.g.gain, 0, 0.3);
    ramp(tyres.g.gain, s.mine ? s.mine.screech * 0.42 : 0, 0.05);
    ramp(tyres.f.frequency, 1500 + (s.mine?.screech ?? 0) * 900);
    ramp(rain.g.gain, s.storm * 0.1, 0.4);
    ramp(hum.g.gain, 0.22 - s.dark * 0.08, 0.5);
    ramp(wind.g.gain, s.mine ? clamp(Math.abs(s.mine.speed) / 30, 0, 1) ** 2 * 0.22 : 0);
    const next = s.mine ? station : s.venue?.station ?? onAir;
    if (next !== onAir) { onAir = next; beat = 0; tune = null; }
    ramp(music.gain, s.mine ? (station ? 0.34 : 0) : (s.venue?.gain ?? 0) * 0.4, 0.25);
    ramp(wall.frequency, !s.mine && s.venue?.muffled ? 320 : 18000, 0.15);
  }

  /* ---- the radio: three stations, all written by dice ---- */

  const wall = ac.createBiquadFilter();       // music heard through one
  wall.type = 'lowpass'; wall.frequency.value = 18000;
  music.disconnect(); music.connect(wall).connect(squash);
  let onAir = 0;
  let station = 1, beat = 0, nextAt = 0, tune = null;
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);
  const note = (n, at, dur, vol, type, cut = 2400) => {
    const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    o.type = type; o.frequency.value = midi(n);
    f.type = 'lowpass'; f.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(f).connect(g).connect(music);
    o.start(at); o.stop(at + dur + 0.03);
  };
  const drum = (at, from, till, dur, vol, type = 'lowpass') => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(till, at + dur);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(music);
    s.start(at, Math.random()); s.stop(at + dur);
  };
  const kick = (at, vol) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(130, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    o.connect(g).connect(music);
    o.start(at); o.stop(at + 0.26);
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // A tune is a phrase that wanders the scale, played AABB so it sticks.
  const wander = (scale, n, lo, hi) => {
    let i = Math.floor((lo + hi) / 2);
    return Array.from({ length: n }, (_, k) => { i = clamp(i + pick([-2, -1, -1, 1, 1, 2, k % 4 ? 0 : 3]), lo, hi); return scale[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7); });
  };
  const PLAY = {
    1: { step: 0.118, bar: 12, make: () => ({ a: wander([62, 64, 66, 67, 69, 71, 73], 24, 0, 11), b: wander([62, 64, 66, 67, 69, 71, 73], 24, 4, 14), ch: pick([[50, 50, 55, 57], [50, 55, 50, 57], [47, 55, 50, 57]]) }),
      run(b, at, t) {              // a jig: fiddle, guitar, bodhrán
        const part = Math.floor(b / 48) % 2 ? t.b : t.a, n = part[b % 24], c = t.ch[Math.floor(b / 12) % 4];
        note(n + 12, at, b % 3 === 0 ? 0.24 : 0.13, b % 3 === 0 ? 0.2 : 0.13, 'sawtooth', 2800);
        if (b % 6 === 0) { note(c, at, 0.4, 0.3, 'triangle'); for (const k of [12, 19, 24]) note(c + k, at + 0.012 * (k / 12), 0.3, 0.07, 'triangle'); }
        if (b % 3 === 0) kick(at, b % 6 === 0 ? 0.42 : 0.24); else drum(at, 900, 300, 0.05, 0.08);
      } },
    2: { step: 0.142, bar: 16, make: () => ({ ch: pick([[45, 41, 48, 43], [40, 48, 43, 50], [45, 48, 41, 43]]), l: wander([69, 71, 72, 74, 76, 77, 79], 16, 0, 9) }),
      run(b, at, t) {              // neon and rain
        const c = t.ch[Math.floor(b / 16) % 4], minor = c === 45 || c === 40 ? 3 : 4;
        note(c - 12 + (b % 4 === 2 ? 12 : 0), at, 0.13, 0.3, 'sawtooth', 700);
        if (b % 16 === 0) for (const k of [12, 12 + minor, 19]) note(c + k, at, 2.2, 0.055, 'sawtooth', 1300);
        note(c + [12, 19, 24, 24 + minor][b % 4], at, 0.18, 0.05, 'square', 2600);
        if (Math.floor(b / 64) % 2 && b % 2 === 0) note(t.l[(b / 2) % 16], at, 0.42, 0.11, 'triangle');
        if (b % 8 === 0) kick(at, 0.55);
        if (b % 8 === 4) drum(at, 5200, 900, 0.2, 0.3);
        if (b % 2 === 0) drum(at, 9000, 8000, 0.03, 0.09, 'highpass');
      } },
    3: { step: 0.088, bar: 16, make: () => ({ ch: pick([[36, 36, 39, 34], [33, 36, 31, 34], [38, 38, 41, 36]]), k: pick(['x-----x---x-----', 'x---------x-----', 'x-x-------x--x--']) }),
      run(b, at, t) {              // someone's flat in Phibsborough
        const c = t.ch[Math.floor(b / 32) % 4], s = b % 16;
        if (t.k[s] === 'x') kick(at, 0.62);
        if (s === 4 || s === 12) drum(at, 4600, 1200, 0.16, 0.42);
        if (s === 7 || s === 15) drum(at, 3800, 1500, 0.06, 0.14);
        drum(at, 9500, 8500, 0.025, s % 4 === 2 ? 0.13 : 0.06, 'highpass');
        if (s === 0 || s === 6 || s === 11) note(c, at, 0.34, 0.42, 'sawtooth', 260 + 240 * ((b >> 3) % 3));
        if (s === 2 && Math.floor(b / 32) % 2 === 0) for (const k of [24, 27, 31, 34]) note(c + k, at, 0.5, 0.045, 'square', 1500);
      } },
  };
  const dj = setInterval(() => {
    const st = PLAY[onAir];
    if (!st || ac.state !== 'running' || music.gain.value < 0.01) { nextAt = 0; return; }
    if (nextAt < ac.currentTime) { nextAt = ac.currentTime + 0.05; }
    while (nextAt < ac.currentTime + 0.25) {
      if (!tune || beat % (st.bar * 32) === 0) tune = st.make();
      st.run(beat, nextAt, tune);
      nextAt += st.step; beat += 1;
    }
  }, 90);

  let muted = false;
  return {
    play, update,
    unlock() { if (ac.state === 'suspended') ac.resume().catch(() => {}); },
    pause() { ac.suspend().catch(() => {}); },
    close() { clearInterval(dj); ac.close().catch(() => {}); },
    nextStation() { station = (station + 1) % STATIONS.length; return STATIONS[station]; },
    get station() { return STATIONS[station]; },
    set muted(v) { muted = v; ramp(master.gain, v ? 0 : 0.75, 0.03); },
    get muted() { return muted; },
    get state() { return ac.state; },
  };
}
