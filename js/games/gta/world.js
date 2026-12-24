// The Three.js half of GTA: Dublin — everything you can see and nothing you
// can bump into.
//
// The models come from Blender (tools/gta/), which builds them from the same
// city.js rectangles the rules collide against. This file loads them, lights
// them, animates them and draws them; index.js tells it where things are. It
// never decides anything about the game.
//
// ---- Loading ----
// three.js and the ~7MB of models are fetched on first game start, not at page
// load: someone here to play Uno shouldn't pay for Dublin. `three` resolves
// through the import map in index.html, because its own addons import it by
// that bare name.
//
// ---- Time of day ----
// Derived from the wall clock, and so is the weather, so everyone in a room sees
// the same sky without a byte of it on the wire.
//
// ---- Street furniture ----
// Bins, bollards, bikes and lampposts are yours alone: each player's browser
// knocks over its own. Nothing in the rules depends on them, so nobody has to
// agree about where a traffic cone ended up.

import * as CITY from './city.js';

const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';
const asset = (f) => new URL(`../../../assets/gta/${f}`, import.meta.url).href;

const KERB = 1.2;                  // pavement height — tools/gta/city_art.py agrees
const DAY_MS = 10 * 60 * 1000;
const WHEEL_R = 4;

const CIV = ['hatch', 'saloon', 'suv', 'van', 'taxi', 'sports', 'bus'];
const PAINT = [0xa3161a, 0x1c4b9c, 0x1d5a3a, 0xc4c8cc, 0xd9d6cc, 0x4a2a78, 0x16181c, 0x8f9499, 0xb5651d];
const ORANGE = 0xff5a00;
const GUN_NAMES = ['pistol', 'smg', 'shotgun', 'rpg', 'rifle', 'hurl'];
const HURL = 5;
// What a car can knock over, how heavy it is, and how far away its middle is.
const HELI_H = 128;
const CITY_CEILING = 44;            // rooms.js CEILING
const LOOSE = { bin: 1, bench: 1.6, bollard: 1.3, postbox: 2, bike: 0.7, table: 0.8, planter: 2, cone: 0.35, signal: 2.2, lamp: 2.4, rack: 1.8 };
const PEOPLE = ['jacket', 'coat', 'suit', 'beanie', 'dress', 'cap'];
const TOPS = [0x39424e, 0x6a3b32, 0x2f4a3c, 0x7a6a4f, 0x54304f, 0x23303f, 0x8a8478, 0x1f1f24, 0x9a5a2c];
const LEGS = [0x1c2433, 0x2b2b2e, 0x3a3228, 0x1b1c20, 0x45484d];
const SKIN = [0xe3b391, 0xd19a76, 0xa8714b, 0x7a4a2e, 0x55331f, 0xefc7a8];
// What Threads sells, in the order rules.js numbers it. 0 is what you came in.
const FITS = [
  null, { kind: 'suit', top: 0x2a2d33, legs: 0x24262b }, { kind: 'coat', top: 0xb58a55, legs: 0x23262e }, { kind: 'beanie', top: 0x17181b, legs: 0x2b2b2e },
  { kind: 'jacket', top: 0x1c8a4c, legs: 0xe6e4dc }, { kind: 'cap', top: 0x6e5a3e, legs: 0x4a3f30 },
];
const HAIR = [0x1a110b, 0x3d2413, 0x7a3a16, 0xb08a4c, 0x0d0c0c, 0x77726c];

const COOL = new Set(['food', 'mart', 'clothes', 'garage', 'station', 'ward']);   // strip lights, not bulbs

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ============================== loading ============================== */

let artPromise = null;

/** Fetch three.js and every model once per page; retried if it failed. */
export function loadArt(onProgress) {
  artPromise ??= fetchArt(onProgress).catch((e) => { artPromise = null; throw e; });
  return artPromise;
}

async function fetchArt(onProgress = () => {}) {
  const [THREE, { GLTFLoader }, { DRACOLoader }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { GTAOPass }, { ShaderPass }] =
    await Promise.all([
      import('three'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/GTAOPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
    ]);
  const draco = new DRACOLoader().setDecoderPath(DRACO);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [city, cars, people, props, meta] = await Promise.all([
    loader.loadAsync(asset('city.glb'), (ev) => { if (ev.total) onProgress(ev.loaded / ev.total); }),
    loader.loadAsync(asset('cars.glb')),
    loader.loadAsync(asset('people.glb')),
    loader.loadAsync(asset('props.glb')),
    fetch(asset('city.json')).then((r) => { if (!r.ok) throw new Error(`city.json: ${r.status}`); return r.json(); }),
  ]);
  draco.dispose();
  return {
    THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, GTAOPass, ShaderPass,
    city: city.scene, cars: cars.scene, people: people.scene, props: props.scene, lamps: meta.lamps, furniture: meta.props,
  };
}

/* ============================== ground ============================== */

const inR = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

/** Visual ground height. The rules are flat; the kerb is only for looks. */
export function groundY(x, y) {
  for (const r of CITY.ROADS) if (!r.ped && inR(r, x, y)) return 0;
  for (const b of CITY.BRIDGES) {
    if (!b.ped && x > b.x && x < b.x + b.w && y >= CITY.RIVER.y && y <= CITY.RIVER.y + CITY.RIVER.h) return 0;
  }
  return CITY.roomAt(x, y) ? KERB + 0.3 : KERB;
}

/* ============================== the world ============================== */

/** onSound(what, x, y, power) is told about things only this side knows happened. */
export function createWorld(art, canvas, viewport, { onSound = () => {} } = {}) {
  const { THREE } = art;
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xa9bac9, 0.00042);
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 3, 9000);
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

  /* ---- canvas-drawn sprites ---- */
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const glowTex = canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)');
    g.addColorStop(0.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  const beamTex = canvasTex(128, 64, (x) => {
    for (const cy of [22, 42]) {
      const g = x.createRadialGradient(6, cy, 2, 50, 32, 74);
      g.addColorStop(0, 'rgba(255,240,205,.8)'); g.addColorStop(0.5, 'rgba(255,240,205,.22)'); g.addColorStop(1, 'rgba(255,240,205,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(0, cy - 3); x.lineTo(128, -4); x.lineTo(128, 68); x.lineTo(0, cy + 3); x.fill();
    }
  });

  /* ---- sky: gradient, sun or moon, cloud, stars ---- */
  const skyU = {
    zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sunDir: { value: v3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
    night: { value: 0 }, time: { value: 0 }, storm: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `
      varying vec3 d;
      uniform vec3 zenith, horizon, sunDir, sunCol; uniform float night, time, storm;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a*n(p); p = p*2.03 + 17.; a *= .5; } return s; }
      void main(){
        vec3 v = normalize(d);
        float up = max(v.y, 0.);
        vec3 c = mix(horizon, zenith, pow(up, .48));
        float s = max(dot(v, sunDir), 0.);
        c += sunCol * (pow(s, 6.) * .16 + pow(s, 60.) * .35) * (1. - night * .8);
        c += sunCol * smoothstep(.9994, .9998, s) * mix(18., 5., night);
        if (night > .01 && v.y > .02) {
          vec2 g = v.xz / (v.y + .25) * 130.; float r = h(floor(g));
          c += step(.9965, r) * smoothstep(.45, .0, length(fract(g) - .5)) * night * .9;
        }
        if (v.y > .015) {
          vec2 p = v.xz / (v.y + .12) * 1.25 + time * .006;
          float k = smoothstep(mix(.44, .12, storm), mix(.80, .5, storm), fbm(p)) * smoothstep(.015, .18, v.y);
          float lit = clamp(1.25 - fbm(p + sunDir.xz * .18) * .9, 0., 1.);
          vec3 cc = mix(horizon * .72, horizon * .9 + sunCol * .32, lit) * mix(1., .55, night) * mix(1., .62, storm);
          c = mix(c, cc, k * mix(.86, .97, storm));
        }
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // A second, tiny scene with only the sky in it is what the city reflects.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat);
  envScene.add(envSky);
  const envFloor = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: 0x55585c }));
  envFloor.rotation.x = -Math.PI / 2; envFloor.position.y = -4;
  envScene.add(envFloor);
  let envRT = null, envAt = -Infinity;

  /* ---- lights ---- */
  const SH = 430;
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 50, far: 2400 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x4a4640, 0.4);
  scene.add(hemi);

  const lampLights = Array.from({ length: 5 }, () => {
    const l = new THREE.PointLight(0xffb566, 0, 170, 1.4);
    scene.add(l);
    return l;
  });
  const flash = new THREE.PointLight(0xffa050, 0, 420, 1.2);   // explosions and muzzles
  const strobe = new THREE.PointLight(0x3060ff, 0, 260, 1.3);  // nearest Garda light bar
  const head = new THREE.SpotLight(0xffeecb, 0, 420, 0.5, 0.65, 1.0);
  const search = new THREE.SpotLight(0xdfe9ff, 0, 460, 0.2, 0.5, 0.7);   // the helicopter's
  scene.add(flash, strobe, head, head.target, search, search.target);

  /* ---- the city ---- */
  const M = {};                    // material name -> material
  const city = art.city.clone(true); // shares geometry; a scene can only own its own nodes
  const rooms = new Map(CITY.ROOMS.map((r) => [r.id, []]));   // each room's meshes, to hide from afar
  city.traverse((o) => {
    if (!o.isMesh) return;
    M[o.material.name] = o.material;
    const n = o.material.name;
    o.castShadow = !['water', 'hills', 'marking', 'tarmac', 'paving', 'setts', 'grass', 'lamp', 'neon'].includes(n);
    o.receiveShadow = !['water', 'hills', 'lamp', 'neon', 'bluelamp'].includes(n);
    const inside = o.name.match(/^city_room-([a-z0-9]+)_/)?.[1];
    if (inside) {
      rooms.get(inside)?.push(o);
      o.castShadow = false;        // the building round it already does
      o.receiveShadow = !['glass', 'sign', 'pink', 'cyan', 'daylight', 'lamp'].includes(n);
    }
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    if (n === 'water' || n === 'hills') o.castShadow = o.receiveShadow = false;
  });
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const m of Object.values(M)) {
    if (m.map) m.map.anisotropy = aniso;
    if (m.normalMap) m.normalMap.anisotropy = aniso;
  }
  Object.assign(M.marking, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  Object.assign(M.leaves, { transparent: false, alphaTest: 0.42, depthWrite: true, side: THREE.DoubleSide });
  M.hills.fog = false;
  M.window.emissive.set(0xffffff);
  M.curtain.emissive.set(0xffffff);
  M.glass.depthWrite = false;

  // Rain: ground darkens, goes glossy, and puddles where the noise says so.
  const wetU = { wet: { value: 0 } };
  for (const n of ['tarmac', 'paving', 'setts']) {
    M[n].onBeforeCompile = (sh) => {
      sh.uniforms.wet = wetU.wet;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nwPos = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 wPos; uniform float wet;
        float wh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        float worn = wn(wPos.xz * .021) * .6 + wn(wPos.xz * .11) * .4;
        diffuseColor.rgb *= .86 + .28 * worn;
        float puddle = smoothstep(.56, .68, wn(wPos.xz * .034) * .65 + wn(wPos.xz * .13) * .35) * wet;
        diffuseColor.rgb *= 1. - wet * .42 - puddle * .2;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(.34, .03, puddle), wet);')
        .replace('#include <normal_fragment_maps>', 'vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, flatN, puddle * .96));');
    };
    M[n].needsUpdate = true;
  }

  // Ripples: tileable noise turned into a normal map, scrolled every frame.
  const ripple = (() => {
    const N = 256, c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d'), im = x.createImageData(N, N);
    const T = Math.PI * 2 / N;
    const waves = [[3, 1, .9], [1, 4, .8], [5, -3, .5], [7, 6, .35], [-9, 5, .28], [13, 11, .18], [17, -12, .14], [-21, 19, .1]];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let dx = 0, dy = 0;
      for (const [a, b, k] of waves) { const s = Math.cos((a * i + b * j) * T + a * 1.7 + b) * k; dx += s * a * .055; dy += s * b * .055; }
      const l = Math.hypot(dx, dy, 1), o = (j * N + i) * 4;
      im.data[o] = 128 + 127 * dx / l; im.data[o + 1] = 128 + 127 * dy / l; im.data[o + 2] = 128 + 127 / l; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  Object.assign(M.water, { normalMap: ripple, roughness: 0.09, metalness: 0.15 });
  M.water.normalScale.set(0.22, 0.22);
  ripple.repeat.set(2.6, 2.6);
  M.water.color.set(0x1a3a36);
  M.water.needsUpdate = true;
  scene.add(city);

  /* ---- street lighting: halos and pools of light on the ground ---- */
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex, color: 0xffa94f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, opacity: 0,
  });
  const poolGeo = new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, art.lamps.length);
  const mat4 = new THREE.Matrix4();
  art.lamps.forEach(([x, y], i) => pools.setMatrixAt(i, mat4.makeTranslation(x, KERB + 0.5, y)));
  pools.frustumCulled = false;
  const haloMat = new THREE.PointsMaterial({
    map: glowTex, color: 0xffb765, size: 26, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  });
  const halos = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(art.lamps.flatMap(([x, y, z]) => [x, z, y]), 3)), haloMat);
  halos.frustumCulled = false;
  scene.add(pools, halos);

  // Lamps mirrored in the wet: a streak where each reflection would land,
  // stretched towards you. A lie, but the right shape and nearly free.
  const streakU = { map: { value: glowTex }, amount: { value: 0 }, eye: { value: v3(0, 0, 0) } };
  const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: streakU,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: `uniform vec3 eye; varying vec2 u; varying float k; void main(){ u = uv;
      vec3 l = instanceMatrix[3].xyz; vec2 to = eye.xz - l.xz; float d = length(to); vec2 a = to / max(d, .01), s = vec2(-a.y, a.x);
      vec2 c = l.xz + to * l.y / (l.y + eye.y); float len = clamp(d * .34, 26., 170.);
      vec2 p = c + a * position.x * len + s * position.z * mix(9., 17., clamp(d / 600., 0., 1.));
      k = smoothstep(900., 260., d); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 1.9, p.y, 1.); }`,
    fragmentShader: 'uniform sampler2D map; uniform float amount; varying vec2 u; varying float k; void main(){ gl_FragColor = vec4(1., .62, .27, smoothstep(.05, 1., texture2D(map, u).a) * amount * k); }',
  }), art.lamps.length);
  art.lamps.forEach(([x, y, z], i) => streaks.setMatrixAt(i, mat4.makeTranslation(x, z, y)));
  streaks.frustumCulled = false;
  scene.add(streaks);

  /* ============================== street furniture ============================== */

  // props.glb is flat: "<group>_<name>_<material>". Gather it back into models.
  const kitT = {};
  for (const o of art.props.children) {
    const [, group, name] = o.name.match(/^([a-z]+)_([a-z]+)_/) ?? [];
    if (group) ((kitT[group] ??= {})[name] ??= []).push(o);
    if (o.isMesh) (kitT.mats ??= {})[o.material.name] = o.material;
  }
  const kitModel = (group, name) => {
    const g = new THREE.Group();
    for (const o of kitT[group][name]) {
      const c = o.clone();
      c.castShadow = !['lamp', 'glass'].includes(o.material.name);
      g.add(c);
    }
    return g;
  };
  const KM = kitT.mats;

  const props = [];
  const fleet = {};                // kind -> instanced meshes
  for (const [kind, list] of Object.entries(art.furniture)) {
    fleet[kind] = kitT.prop[kind].map((o) => {
      const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      im.frustumCulled = false;
      im.castShadow = !['lamp', 'glass', 'go', 'stop', 'ad'].includes(o.material.name) && kind !== 'cone';
      im.receiveShadow = true;
      scene.add(im);
      return im;
    });
    for (const [x, y, yaw] of list) props.push({ kind, x, y, yaw, down: null, lamp: kind === 'lamp' ? art.lamps.findIndex((l) => Math.hypot(l[0] - x, l[1] - y) < 1) : -1 });
  }
  const deadLamps = new Set();
  let propsAt = null, propsDirty = true;
  const quat = new THREE.Quaternion(), UP = v3(0, 1, 0), ONE = v3(1, 1, 1);

  /** Only what's nearby is drawn, and only re-sorted once you've gone somewhere. */
  function placeProps(ts) {
    if (!propsDirty && propsAt && Math.hypot(propsAt[0] - focus.x, propsAt[1] - focus.y) < 90) return;
    propsAt = [focus.x, focus.y];
    propsDirty = false;
    const n = {};
    for (const p of props) {
      if (p.down) {
        if (ts - p.down.at > 25000 && Math.hypot(p.x - focus.x, p.y - focus.y) > 600) { setLamp(p, true); scene.remove(p.down.g); p.down = null; } else continue;
      }
      const reach = p.kind === 'lamp' || p.kind === 'signal' || p.kind === 'shelter' ? 1500 : 620;
      if (Math.abs(p.x - focus.x) > reach || Math.abs(p.y - focus.y) > reach) continue;
      mat4.compose(v3(p.x, groundY(p.x, p.y), p.y), quat.setFromAxisAngle(UP, -p.yaw), ONE);
      const i = n[p.kind] = (n[p.kind] ?? -1) + 1;
      for (const im of fleet[p.kind]) im.setMatrixAt(i, mat4);
    }
    for (const [kind, ims] of Object.entries(fleet)) for (const im of ims) { im.count = (n[kind] ?? -1) + 1; im.instanceMatrix.needsUpdate = true; }
  }
  function setLamp(p, on) {
    if (p.lamp < 0) return;
    const [x, y, z] = art.lamps[p.lamp], hide = on ? 0 : -4000;
    if (on) deadLamps.delete(p.lamp); else deadLamps.add(p.lamp);
    pools.setMatrixAt(p.lamp, mat4.makeTranslation(x, KERB + 0.5 + hide, y)); pools.instanceMatrix.needsUpdate = true;
    streaks.setMatrixAt(p.lamp, mat4.makeTranslation(x + hide * 4, z, y)); streaks.instanceMatrix.needsUpdate = true;
    halos.geometry.attributes.position.setY(p.lamp, z + hide); halos.geometry.attributes.position.needsUpdate = true;
  }

  const tumbling = [];
  /** Send a prop flying: from (x,y) at (vx,vy) units a second. */
  function knock(p, vx, vy, ts) {
    const g = kitModel('prop', p.kind), w = LOOSE[p.kind], sp = Math.hypot(vx, vy);
    g.position.set(p.x, groundY(p.x, p.y), p.y);
    g.quaternion.setFromAxisAngle(UP, -p.yaw);
    scene.add(g);
    const k = 1 / (0.6 + w * 0.55);
    const b = { g, at: ts, tall: p.kind === 'lamp' || p.kind === 'signal', w, vx: vx * k + rnd(20), vz: vy * k + rnd(20), vy: Math.min(190, sp * 0.42 * k + 24),
      axis: v3(vy, 0, -vx).normalize().add(v3(rnd(0.3), rnd(0.5), rnd(0.3))).normalize(), spin: sp * 0.028 * k, floor: g.position.y + 1.2 };
    p.down = b;
    tumbling.push(b);
    propsDirty = true;
    setLamp(p, false);
    for (let i = 0; i < 7; i++) fire(p.x + rnd(4), 5, p.y + rnd(4), { size: 2, life: 300, up: 60, spread: 90, g: 200 });
    onSound('knock', p.x, p.y, w);
  }
  function knockProps(x, y, vx, vy, reach, ts) {
    for (const p of props) {
      if (p.down || !LOOSE[p.kind] || Math.abs(p.x - x) > reach || Math.abs(p.y - y) > reach) continue;
      if (Math.hypot(p.x - x, p.y - y) < reach) { knock(p, vx, vy, ts); return true; }
    }
    return false;
  }
  function stepTumbling(dt) {
    const s = Math.min(0.05, dt / 1000);
    for (let i = tumbling.length - 1; i >= 0; i--) {
      const b = tumbling[i], q = b.g.position;
      b.vy -= 300 * s;
      q.x += b.vx * s; q.y += b.vy * s; q.z += b.vz * s;
      if (CITY.bulletBlocked(q.x, q.z)) { q.x -= b.vx * s; q.z -= b.vz * s; b.vx *= -0.35; b.vz *= -0.35; }
      b.g.quaternion.premultiply(quat.setFromAxisAngle(b.axis, b.spin * s));
      if (q.y < b.floor) {
        q.y = b.floor;
        if (b.vy < -70) onSound('clatter', q.x, q.z, b.w * 0.5);
        b.vy *= b.vy < -40 ? -0.3 : 0;
        b.vx *= 0.72; b.vz *= 0.72; b.spin *= 0.62;
        if (Math.hypot(b.vx, b.vz) < 6 && Math.abs(b.spin) < 0.5) {
          // Come to rest lying down, not balanced on a corner.
          const up = v3(0, 1, 0).applyQuaternion(b.g.quaternion);
          if (Math.abs(up.y) > 0.12 && !(b.settle > 60)) { b.settle = (b.settle ?? 0) + 1; b.g.quaternion.premultiply(quat.setFromAxisAngle(v3(up.z, 0, -up.x).normalize(), 0.09 * Math.sign(up.y))); }
          else tumbling.splice(i, 1);
        }
      }
    }
  }

  /* ============================== vehicles ============================== */

  const tmpl = (root, prefix) => {
    const out = {};
    for (const o of root.children) if (o.name.startsWith(prefix)) out[o.name.slice(prefix.length)] = o;
    return out;
  };
  const carT = tmpl(art.cars, 'car_');
  const personT = tmpl(art.people, 'person_');

  const C = {};
  art.cars.traverse((o) => { if (o.isMesh) C[o.material.name] = o.material; });
  const paints = new Map();
  const paintOf = (hex) => {
    if (!paints.has(hex)) {
      paints.set(hex, new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 }));
    }
    return paints.get(hex);
  };
  const lit = (m, k) => { const c = m.clone(); c.emissiveIntensity = k; return c; };
  const tail = { off: lit(C.taillight, 0.05), dim: lit(C.taillight, 0.8), brake: lit(C.taillight, 6) };
  const bars = { bar_blue: [lit(C.bar_blue, 0.1), lit(C.bar_blue, 14)], bar_red: [lit(C.bar_red, 0.1), lit(C.bar_red, 12)] };
  const husk = new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 0.95, metalness: 0.3 });
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  });
  const beamGeo = new THREE.PlaneGeometry(150, 74).rotateX(-Math.PI / 2).translate(98, 0, 0);

  /** kind: 0 civilian, 1 Garda, 2 the joyrider. paint: 0-8, or 99 for orange. */
  function makeCar(kind, model, paint = 0) {
    const src = carT[kind === 1 ? 'garda' : kind === 2 ? 'sports' : CIV[model % CIV.length]].clone(true);
    const g = new THREE.Group(), chassis = new THREE.Group();
    const wheels = [], tails = [], lights = [];
    const hex = kind === 1 ? 0xe9ecee : kind === 2 || paint === 99 ? ORANGE : PAINT[paint % PAINT.length];
    const bus = kind === 0 && model === 6;
    for (const o of [...src.children]) {
      const w = o.name.match(/__wheel_([fr])([lr])$/);
      if (w) {
        o.rotation.set(0, w[2] === 'r' ? Math.PI : 0, 0, 'YXZ');
        wheels.push({ o, front: w[1] === 'f', flip: w[2] === 'r' });
        g.add(o);
      } else chassis.add(o);
    }
    g.add(chassis);
    g.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.material.name;
      o.castShadow = ['carpaint', 'tyre', 'carglass', 'bus_y', 'bus_b'].includes(n);
      o.receiveShadow = n === 'carpaint' || n === 'bus_y' || n === 'bus_b';
      if (n === 'carpaint') o.material = paintOf(hex);
      else if (n === 'taillight') { tails.push(o); o.material = tail.off; }
      else if (bars[n]) { lights.push([o, n]); o.material = bars[n][0]; }
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bus ? 22 : 0, 0.9, 0);
    beam.visible = false;
    g.add(beam);
    scene.add(g);
    return { g, chassis, wheels, tails, lights, beam, kind, paint, bus, half: bus ? 46 : 24, roll: 0, steer: 0, lean: 0, pitch: 0, y: null, yaw: null, spd: 0, dead: false };
  }

  /** s: { x, y, yaw, speed, slip (units/tick), hp, dead, driven } */
  let nearCars = [], frameCars = [];
  function updateCar(c, s, ts, dt) {
    frameCars.push(c);
    const k = 1 - Math.exp(-dt * 0.012);
    c.y = c.y == null ? groundY(s.x, s.y) : mix(c.y, groundY(s.x, s.y), k);
    c.g.position.set(s.x, c.y, s.y);
    c.g.rotation.y = -s.yaw;

    if (s.dead) {
      if (!c.dead) {
        c.dead = true;
        c.beam.visible = false;
        c.g.traverse((o) => { if (o.isMesh && o !== c.beam) o.material = husk; });
        c.chassis.rotation.set(0.05, 0, -0.04);
        c.chassis.position.y = -1.3;
      }
      c.vx = c.vy = 0; c.x = s.x; c.wy = s.y;
      if (Math.random() < dt * 0.02) smoke(s.x, 10, s.y, { size: 16, grow: 34, life: 2600, up: 26, shade: 0.06, alpha: 0.5 });
      if (Math.random() < dt * 0.012) fire(s.x + rnd(10), 9, s.y + rnd(6), { size: 11, life: 420, up: 24 });
      return;
    }

    // Steering is read off the change in heading, so remote cars turn their
    // wheels too without it being sent.
    const dyaw = c.yaw == null ? 0 : Math.atan2(Math.sin(s.yaw - c.yaw), Math.cos(s.yaw - c.yaw));
    c.yaw = s.yaw;
    const rate = dt > 0 ? dyaw / dt * 1000 : 0;                 // rad/s
    const accel = dt > 0 ? (s.speed - c.spd) / dt * 50 : 0;     // units/tick per tick
    c.spd = s.speed;
    c.steer = mix(c.steer, clamp(rate * 9 / Math.max(6, Math.abs(s.speed)) * Math.sign(s.speed || 1), -0.55, 0.55), k);
    c.lean = mix(c.lean, clamp(rate * s.speed * 0.0016, -0.075, 0.075), k);
    c.pitch = mix(c.pitch, clamp(accel * 0.03, -0.045, 0.04), k * 0.6);
    c.chassis.rotation.set(c.lean, 0, c.pitch);
    c.roll += s.speed * dt * 0.02 / WHEEL_R;
    for (const w of c.wheels) {
      w.o.rotation.y = (w.flip ? Math.PI : 0) - (w.front ? c.steer : 0);
      w.o.rotation.z = w.flip ? c.roll : -c.roll;
    }

    const braking = s.driven && accel < -0.5 && Math.abs(s.speed) > 1;
    const tm = braking ? tail.brake : s.driven && dark > 0.25 ? tail.dim : tail.off;
    for (const t of c.tails) t.material = tm;
    c.beam.visible = s.driven && dark > 0.12;

    if (c.lights.length) {
      const on = s.driven, beat = Math.floor(ts / 130) % 4;
      for (const [o, n] of c.lights) o.material = bars[n][on && (n === 'bar_blue' ? beat === 0 || beat === 2 : beat === 1 || beat === 3) ? 1 : 0];
      const d = (s.x - focus.x) ** 2 + (s.y - focus.y) ** 2;
      if (on && d < strobeD) { strobeD = d; strobeAt = [s.x, s.y, beat % 2]; }
    }

    const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw), slide = s.slip || 0;
    const vx = (cos * s.speed - sin * slide) * 20, vy = (sin * s.speed + cos * slide) * 20;
    c.vx = vx; c.vy = vy; c.x = s.x; c.wy = s.y;
    if (Math.abs(s.speed) + Math.abs(slide) > 4) {
      const f = c.half - 8, sg = Math.sign(s.speed || 1);
      for (const [a, b] of [[f, 7], [f, -7]]) {
        if (knockProps(s.x + cos * a * sg - sin * b, s.y + sin * a * sg + cos * b, vx, vy, 11, ts) && (s.x - focus.x) ** 2 + (s.y - focus.y) ** 2 < 400) shake = Math.max(shake, 1.6);
      }
    }
    // Spray off a wet road.
    if (wetU.wet.value > 0.4 && Math.abs(s.speed) > 8 && Math.random() < dt * 0.03) {
      smoke(s.x - cos * 20 + rnd(7), 2, s.y - sin * 20 + rnd(7), { size: 6, grow: 20, life: 500, up: 14, shade: 0.8, alpha: 0.13 * wetU.wet.value });
    }

    // Rubber: sliding sideways, or hard braking at speed.
    if (Math.abs(slide) > 3.2 || (braking && Math.abs(s.speed) > 13)) {
      if (Math.abs(slide) > 3.2) c.screech = ts;
      for (const sd of [-8.4, 8.4]) {
        const wx = s.x - cos * 14 - sin * sd, wy = s.y - sin * 14 + cos * sd;
        skid(wx, wy, s.yaw, c.y);
        if (Math.random() < dt * (wetU.wet.value > 0.4 ? 0.008 : 0.034)) smoke(wx, 2, wy, { size: 6, grow: 24, life: 950, up: 9, shade: 0.8, alpha: 0.3 });
      }
    }
    if (s.hp < 55 && Math.random() < dt * (s.hp < 25 ? 0.03 : 0.012)) {
      const nx = s.x + Math.cos(s.yaw) * 17, ny = s.y + Math.sin(s.yaw) * 17;
      smoke(nx, 11, ny, { size: 6, grow: 20, life: 1300, up: 24, shade: s.hp < 25 ? 0.08 : 0.55, alpha: 0.42 });
      if (s.hp < 25) fire(nx, 10, ny, { size: 7, life: 320, up: 18 });
    }
  }

  /* ============================== people ============================== */

  const cloth = new Map();
  const clothOf = (base, hex) => {
    const key = base.name + hex;
    if (!cloth.has(key)) { const m = base.clone(); m.color.setHex(hex); cloth.set(key, m); }
    return cloth.get(key);
  };

  function textSprite(text, size) {
    const c = document.createElement('canvas');
    const font = '700 40px ui-sans-serif, system-ui, sans-serif';
    let x = c.getContext('2d');
    x.font = font;
    c.width = Math.ceil(x.measureText(text).width) + 20;
    c.height = 56;
    x = c.getContext('2d');
    x.font = font;
    x.textBaseline = 'middle';
    x.lineWidth = 7; x.lineJoin = 'round';
    x.strokeStyle = 'rgba(8,12,18,.8)';
    x.strokeText(text, 10, 29);
    x.fillStyle = '#fff';
    x.fillText(text, 10, 29);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false }));
    s.scale.set(size * c.width / c.height, size, 1);
    return s;
  }

  /** look: any integer; the same one always dresses the same person. */
  function makePerson(look, { top, name, cop, fit = 0 } = {}) {
    const wear = FITS[fit], kind = cop ? 'garda' : wear?.kind ?? PEOPLE[look % PEOPLE.length];
    const g = personT[kind].clone(true);
    const pick = (arr, k) => arr[(look * k + (look >> 2)) % arr.length];
    const hue = { top: cop ? 0x16203a : wear?.top ?? top ?? pick(TOPS, 5), legs: cop ? 0x11151f : wear?.legs ?? pick(LEGS, 3), skin: pick(SKIN, 7), hair: pick(HAIR, 11), accent: pick(TOPS, 13) };
    const j = {};
    g.traverse((o) => {
      const part = o.name.match(/__(\w+?)(?:_\d+)?$/)?.[1];
      if (part && !j[part]) j[part] = o;
      if (!o.isMesh) return;
      const n = o.material.name;
      o.castShadow = n !== 'hair' && n !== 'inner';
      if (hue[n] !== undefined) o.material = clothOf(o.material, hue[n]);
    });
    const guns = GUN_NAMES.map((n) => {
      const gun = kitModel('gun', n);
      gun.position.set(0.25, -3.95, 0);
      gun.rotation.set(0, 0, -Math.PI / 2);
      gun.visible = false;
      j.fore_r.add(gun);
      return gun;
    });
    for (const k of ['arm_l', 'arm_r']) j[k].rotation.order = 'YXZ';
    if (name) {
      const label = textSprite(name, 6.5);
      label.position.y = 28;
      g.add(label);
    }
    g.position.set(0, -500, 0);
    scene.add(g);
    return { g, j, guns, cop: !!cop, phase: look, v: 0, x: null, y: null, h: null, aimUntil: 0, swingAt: -1e9, fall: 0, fling: null, up: 0, trip: 0, hands: 0 };
  }

  /** s: { x, y, yaw, dead, gun, aiming, down, hands, dance } — gait speed is measured from actual movement. */
  function updatePerson(p, s, ts, dt) {
    const step = p.x == null ? 0 : Math.hypot(s.x - p.x, s.y - p.y);
    const dx = p.x == null ? 0 : s.x - p.x, dy = p.y == null ? 0 : s.y - p.y;
    p.x = s.x; p.y = s.y;
    if (step < 60 && dt > 0) p.v = mix(p.v, step / dt * 1000, 1 - Math.exp(-dt * 0.014));
    const v = p.v;
    p.h = p.h == null ? groundY(s.x, s.y) : mix(p.h, groundY(s.x, s.y), 1 - Math.exp(-dt * 0.02));

    // Someone who dies next to a moving bumper goes for a flight.
    if (s.dead && p.fall === 0) {
      let by = null;
      for (const c of nearCars) if (Math.hypot(c.x - s.x, c.wy - s.y) < c.half + 22 && Math.hypot(c.vx, c.vy) > 130) by = c;
      p.fling = by ? { x: 0, y: 0, z: 0, vx: by.vx * 0.55, vy: 95 + Math.hypot(by.vx, by.vy) * 0.17, vz: by.vy * 0.55, spin: 7 + Math.random() * 5, a: 0 } : null;
    }
    if (!s.dead) p.fling = null;
    p.fall = s.dead ? Math.min(1, p.fall + dt / 380) : 0;
    // Knocked over rather than shot: down fast, up slowly.
    p.trip = clamp(p.trip + (s.down ? dt / 260 : -dt / 620), 0, 1);
    p.hands = mix(p.hands, s.hands ? 1 : 0, 1 - Math.exp(-dt * 0.014));
    const f = Math.max(p.fall * p.fall, smooth(0, 1, p.trip));
    const { j } = p;
    // Backwards while aiming is still walking, with the legs run in reverse.
    const back = s.aiming && dx * Math.cos(s.yaw) + dy * Math.sin(s.yaw) < -0.01 ? -1 : 1;
    const go = smooth(6, 40, v), amp = go * Math.min(0.32 + v * 0.0026, 0.95), run = smooth(150, 250, v);
    p.phase += back * dt / 1000 * Math.min(4 + v * 0.055, 17);
    const sn = Math.sin(p.phase), cs = Math.cos(p.phase);

    p.g.position.set(s.x, p.h + f * 1.8 + go * Math.abs(cs) * 0.5, s.y);
    p.g.rotation.set(0, -s.yaw, f * Math.PI / 2);
    const fl = p.fling;
    if (fl) {
      const q = dt / 1000;
      if (fl.y > 0 || fl.vy > 0) {
        fl.vy -= 320 * q;
        const nx = fl.x + fl.vx * q, nz = fl.z + fl.vz * q;
        if (CITY.bulletBlocked(s.x + nx, s.y + nz)) { fl.vx *= -0.2; fl.vz *= -0.2; } else { fl.x = nx; fl.z = nz; }
        fl.y = Math.max(0, fl.y + fl.vy * q); fl.a += fl.spin * q;
        if (fl.y === 0) { fl.vy = 0; fl.a = Math.PI / 2; }
      }
      p.g.position.set(s.x + fl.x, p.h + 1.8 + fl.y, s.y + fl.z);
      p.g.rotation.z = fl.a;
    }
    j.thigh_l.rotation.z = sn * amp;
    j.thigh_r.rotation.z = -sn * amp;
    j.shin_l.rotation.z = -Math.max(0, cs * back) * amp * 1.5 - run * 0.2;
    j.shin_r.rotation.z = -Math.max(0, -cs * back) * amp * 1.5 - run * 0.2;
    j.torso.rotation.set(0, sn * amp * 0.14, -run * 0.16);
    j.head.rotation.z = run * 0.06 + Math.sin(ts / 1300 + p.phase * 0.01) * 0.03;
    const gun = s.gun ?? 0, long = gun > 0;
    const aim = (ts < p.aimUntil || s.aiming) && !s.dead && gun !== HURL;
    // Pistols live in a pocket; anything longer has to be carried.
    p.guns.forEach((g, i) => { g.visible = i === gun && !s.dead && (aim || long); });
    p.up = mix(p.up, aim ? 1 : 0, 1 - Math.exp(-dt * 0.022));
    const u = p.up, kick = Math.max(0, (p.aimUntil - ts - 1400) / 100) * 0.12;
    const swing = 0.16 + amp * 0.5 + run * 0.8, lie = f * 1.5;
    if (long && !s.dead) {
      j.arm_r.rotation.set(mix(-0.1, 0, u), mix(0.25, 0.1, u), mix(-0.15 + sn * amp * 0.2, 0.62 + kick, u));
      j.fore_r.rotation.z = mix(1.05, Math.PI / 2 - 0.62, u);
      j.arm_l.rotation.set(0, mix(-0.55, -0.5, u), mix(0.45 + sn * amp * 0.2, 1.05 + kick, u));
      j.fore_l.rotation.z = mix(1.0, 0.45, u);
    } else {
      j.arm_l.rotation.set(0.07 * (1 - u), -0.42 * u, mix(-sn * amp * 0.8 - lie, Math.PI / 2 - 0.12 + kick, u));
      j.fore_l.rotation.z = mix(swing, 0.1, u);
      j.arm_r.rotation.set(-0.07 * (1 - u), 0.12 * u, mix(sn * amp * 0.8 + f * 1.2, Math.PI / 2 + kick, u));
      j.fore_r.rotation.z = mix(swing, 0, u);
    }
    if (gun === HURL && !s.dead) {   // over the shoulder, then round and through
      const k = clamp((ts - p.swingAt) / 300, 0, 1), hit = k < 1 ? Math.sin(k * Math.PI) : 0;
      j.arm_r.rotation.set(0, mix(0.2, -0.9, hit), mix(0.7 + sn * amp * 0.15, 1.9, hit));
      j.fore_r.rotation.z = mix(1.7, 0.1, hit);
      j.torso.rotation.y += mix(0, 0.7, Math.sin(k * Math.PI * 2) * (k < 1 ? 1 : 0));
    }
    if (p.hands > 0.02 && !s.dead) {
      const h = p.hands, shake2 = Math.sin(ts / 45 + p.phase) * 0.03;
      j.arm_l.rotation.set(0.25 * h, 0, mix(j.arm_l.rotation.z, 2.5 + shake2, h));
      j.arm_r.rotation.set(-0.25 * h, 0, mix(j.arm_r.rotation.z, 2.5 - shake2, h));
      j.fore_l.rotation.z = mix(j.fore_l.rotation.z, 0.5, h); j.fore_r.rotation.z = mix(j.fore_r.rotation.z, 0.5, h);
      j.head.rotation.z -= 0.15 * h;
    } else if (s.dance && !s.dead) {
      const b = ts / 236 * Math.PI + s.x, up = Math.abs(Math.sin(b));
      p.g.position.y += up * 1.1;
      p.g.rotation.y += Math.sin(b / 4) * 0.5;
      j.arm_l.rotation.set(0.3, 0, 1.4 + Math.sin(b) * 0.7); j.arm_r.rotation.set(-0.3, 0, 1.4 - Math.sin(b) * 0.7);
      j.fore_l.rotation.z = 1.2; j.fore_r.rotation.z = 1.2;
      j.thigh_l.rotation.z = up * 0.35; j.shin_l.rotation.z = -up * 0.6; j.thigh_r.rotation.z = (1 - up) * 0.35; j.shin_r.rotation.z = -(1 - up) * 0.6;
      j.torso.rotation.y = Math.sin(b) * 0.25;
    }
  }

  const aim = (p, ts) => { p.aimUntil = ts + 1500; };
  const swing = (p, ts) => { p.swingAt = ts; };

  const remove = (o) => {
    scene.remove(o.g);
    o.g.traverse((n) => { if (n.isSprite) { n.material.map.dispose(); n.material.dispose(); } });
  };

  /* ============================== particles ============================== */

  const rnd = (r) => (Math.random() - 0.5) * 2 * r;

  function particles(max, blending) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('tint', new THREE.BufferAttribute(col, 4));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const u = { map: { value: glowTex }, scale: { value: 500 } };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending, uniforms: u,
      vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 c; void main(){ c = tint; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size * scale / max(1., -p.z); }',
      fragmentShader: 'uniform sampler2D map; varying vec4 c; void main(){ gl_FragColor = vec4(c.rgb, c.a * smoothstep(0., .55, texture2D(map, gl_PointCoord).a)); }',
    }));
    pts.frustumCulled = false;
    scene.add(pts);
    const live = [];
    return {
      add(p) { if (live.length < max) live.push(p); },
      step(dt) {
        const s = dt / 1000;
        let n = 0;
        for (let i = live.length - 1; i >= 0; i--) {
          const p = live[i];
          p.age += dt;
          if (p.age >= p.life) { live[i] = live[live.length - 1]; live.pop(); }
        }
        for (const p of live) {
          const k = p.age / p.life;
          p.x += p.vx * s; p.y += p.vy * s; p.z += p.vz * s;
          p.vy -= p.g * s;
          if (p.y < 0.5) { p.y = 0.5; p.vy *= -0.3; }
          p.vx *= 1 - s * 1.4; p.vz *= 1 - s * 1.4;
          pos.set([p.x, p.y, p.z], n * 3);
          col.set([p.r, p.gr, p.b, p.a * (1 - k) * Math.min(1, k * 9)], n * 4);
          size[n++] = p.size + p.grow * k;
        }
        geo.setDrawRange(0, n);
        for (const a of ['position', 'tint', 'size']) geo.attributes[a].needsUpdate = true;
        u.scale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
      },
    };
  }
  const smokes = particles(500, THREE.NormalBlending);
  const fires = particles(400, THREE.AdditiveBlending);

  function smoke(x, h, y, { size = 8, grow = 20, life = 1200, up = 16, shade = 0.4, alpha = 0.4, spread = 5 } = {}) {
    const l = shade * mix(1, 0.3, dark);
    smokes.add({ x, y: h, z: y, vx: rnd(spread), vy: up * (0.7 + Math.random() * 0.6), vz: rnd(spread), g: 0, size, grow, life, age: 0, r: l, gr: l, b: l * 1.04, a: alpha });
  }
  function fire(x, h, y, { size = 9, life = 380, up = 20, spread = 6, g = 0, hot = 1 } = {}) {
    fires.add({ x, y: h, z: y, vx: rnd(spread), vy: up * (0.6 + Math.random() * 0.8), vz: rnd(spread), g, size, grow: -size * 0.4, life, age: 0, r: 3.4 * hot, gr: 1.25 * hot, b: 0.28 * hot, a: 0.85 });
  }

  /* ---- tracers, muzzle flash, explosions ---- */
  const tracers = [];
  let flashE = 0, shake = 0;

  const tracerGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 5, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
  const tracerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.6, 1.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

  /** gun: weapon number, +10 if aimed at the sky, 9 from the helicopter. */
  function tracer(x1, y1, x2, y2, gun = 0) {
    const L = Math.hypot(x2 - x1, y2 - y1);
    const h1 = gun === 9 ? HELI_H - 8 : 14.6, h2 = gun >= 10 ? HELI_H : gun === 9 ? 6 : 13;
    if (L > 1) {
      const from = v3(x1, h1, y1), dir = v3(x2, h2, y2).sub(from), len = dir.length();
      dir.normalize();
      const line = new THREE.Mesh(tracerGeo, tracerMat);
      line.quaternion.setFromUnitVectors(v3(1, 0, 0), dir);
      scene.add(line);
      tracers.push({ line, from: from.addScaledVector(dir, 9), dir, len: Math.max(1, len - 9), age: 0 });
      const ux = dir.x, uz = dir.z;
      fire(x1 + ux * 12, h1, y1 + uz * 12, { size: gun === 2 ? 15 : 10, life: 60, up: 0, spread: 0 });
      if (gun < 9) {
        for (let i = 0; i < 4; i++) fire(x2, 12, y2, { size: 2, life: 260, up: 34, spread: 55, g: 170 });
        smoke(x2, 12, y2, { size: 3, grow: 9, life: 480, up: 7, shade: 0.6, alpha: 0.35 });
        smoke(x1 + ux * 13, h1, y1 + uz * 13, { size: 2, grow: 8, life: 420, up: 9, shade: 0.7, alpha: 0.22 });
        casing(x1, y1, ux, uz);
      }
      flash.position.set(x1 + ux * 14, 17, y1 + uz * 14);
    } else {                       // a rocket leaving the tube
      for (let i = 0; i < 14; i++) smoke(x1 + rnd(5), 15, y1 + rnd(5), { size: 7, grow: 26, life: 900, up: 8, spread: 22, shade: 0.75, alpha: 0.4 });
      flash.position.set(x1, 18, y1);
    }
    flashE = Math.max(flashE, mix(120, 320, dark));
    if ((x1 - focus.x) ** 2 + (y1 - focus.y) ** 2 < 900) shake = Math.max(shake, [0.5, 0.45, 1.6, 2.4, 0.6][gun % 10] ?? 0);
  }

  /* ---- little solid things that bounce: casings and explosion shrapnel ---- */
  const BITS = 160;
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.6 }), BITS);
  bits.frustumCulled = false;
  bits.castShadow = true;
  scene.add(bits);
  const bitList = [];
  let bitN = 0;
  function bit(x, h, y, vx, vy, vz, size, color, life) {
    bitList[bitN] = { x, h, y, vx, vy, vz, size, life, age: 0, rx: rnd(3), rz: rnd(3), sp: 6 + Math.random() * 14 };
    bits.setColorAt(bitN, new THREE.Color(color));
    bits.instanceColor.needsUpdate = true;
    bitN = (bitN + 1) % BITS;
  }
  const casing = (x, y, ux, uy) => bit(x + ux * 7, 14.4, y + uy * 7, -uy * 26 + rnd(9), 42 + rnd(9), ux * 26 + rnd(9), [0.7, 0.26, 0.26], 0xd9a441, 1500);
  function stepBits(dt) {
    const s = Math.min(0.05, dt / 1000), e = new THREE.Euler();
    for (let i = 0; i < BITS; i++) {
      const b = bitList[i];
      if (!b || (b.age += dt) > b.life) { bits.setMatrixAt(i, mat4.makeScale(0, 0, 0)); continue; }
      b.vy -= 260 * s;
      b.x += b.vx * s; b.h += b.vy * s; b.y += b.vz * s;
      if (b.h < 1.6) { b.h = 1.6; b.vy *= -0.35; b.vx *= 0.6; b.vz *= 0.6; b.sp *= 0.5; }
      b.rx += b.sp * s; b.rz += b.sp * s * 0.7;
      const k = b.age > b.life - 300 ? (b.life - b.age) / 300 : 1;
      mat4.compose(v3(b.x, b.h, b.y), quat.setFromEuler(e.set(b.rx, 0, b.rz)), v3(b.size[0] * k, b.size[1] * k, b.size[2] * k));
      bits.setMatrixAt(i, mat4);
    }
    bits.count = BITS;
    bits.instanceMatrix.needsUpdate = true;
  }

  function boom(x, y) {
    for (let i = 0; i < 46; i++) fire(x + rnd(14), 8 + Math.random() * 14, y + rnd(14), { size: 22 + Math.random() * 20, life: 420 + Math.random() * 480, up: 58, spread: 75 });
    for (let i = 0; i < 26; i++) fire(x, 12, y, { size: 3, life: 1100, up: 130, spread: 170, g: 230, hot: 1.6 });
    for (let i = 0; i < 26; i++) smoke(x + rnd(18), 14, y + rnd(18), { size: 24, grow: 62, life: 1800 + Math.random() * 1700, up: 46, spread: 34, shade: 0.07, alpha: 0.62 });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.28, v = 60 + Math.random() * 190;
      bit(x, 10, y, Math.cos(a) * v, 90 + Math.random() * 170, Math.sin(a) * v, [1 + Math.random() * 4, 0.4, 1 + Math.random() * 3], i % 3 ? 0x15161a : 0x7a7f86, 5000);
    }
    for (const p of props) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (!p.down && LOOSE[p.kind] && d < 95) knock(p, (p.x - x) / (d || 1) * (330 - d * 2.4), (p.y - y) / (d || 1) * (330 - d * 2.4), performance.now());
    }
    flash.position.set(x, 34, y);
    flashE = 9000;
    shake = Math.max(shake, 12 * Math.exp(-Math.hypot(x - focus.x, y - focus.y) / 330));
  }

  /* ---- skid marks: a ring buffer of little dark quads ---- */
  const SKIDS = 700;
  const skids = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(13, 1.7).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), SKIDS);
  skids.count = 0;
  skids.frustumCulled = false;
  scene.add(skids);
  skids.renderOrder = 1;
  let skidN = 0;
  function skid(x, y, yaw, h) {
    mat4.makeRotationY(-yaw).setPosition(x, h + 0.4, y);
    skids.setMatrixAt(skidN % SKIDS, mat4);
    skidN += 1;
    skids.count = Math.min(SKIDS, skidN);
    skids.instanceMatrix.needsUpdate = true;
  }

  /* ---- mission markers and the objective beacon ---- */
  const shaftTex = canvasTex(4, 128, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = g; x.fillRect(0, 0, 4, 128);
  });
  const shaft = (r, h, color, opacity) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 36, 1, true),
      new THREE.MeshBasicMaterial({ map: shaftTex, color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.y = h / 2;
    scene.add(m);
    return m;
  };
  const spot = (x, y, color, r = 22) => { const m = shaft(r, 17, color, 0.5); m.position.x = x; m.position.z = y; return m; };
  const markers = CITY.MISSION_DEFS.map((def) => spot(def.marker.x, def.marker.y, 0xffb020));
  const shopMarks = CITY.SHOPS.map((s) => spot(s.x, s.y, { guns: 0xff5a4a, food: 0x4ade80, spray: 0x4aa8ff, pub: 0xe8a33a, clothes: 0xd17bff, arcade: 0xff6ab8 }[s.id], s.id === 'spray' ? 30 : 14));
  const beacon = shaft(12, 520, 0xffb020, 0.5);
  const gate = new THREE.Mesh(new THREE.TorusGeometry(46, 1.6, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.7, 0.2), transparent: true, opacity: 0.85, fog: false }));
  gate.visible = false;
  scene.add(gate);

  /** target: { x, y, gate } of the current objective, or null when free to take a job. */
  function setMission(target, busy, ts) {
    const pulse = 1 + Math.sin(ts / 400) * 0.14;
    for (const m of markers) { m.visible = !busy; m.scale.y = pulse; }
    for (const m of shopMarks) m.scale.y = pulse;
    for (const m of [...markers, ...shopMarks]) m.material.opacity = mix(0.5, 0.2, dark);
    beacon.visible = !!target;
    gate.visible = !!target?.gate;
    if (!target) return;
    beacon.position.x = target.x; beacon.position.z = target.y;
    if (target.gate) { gate.position.set(target.x, 22, target.y); gate.rotation.y = Math.atan2(focus.x - target.x, focus.y - target.y); }
  }

  /* ---- things to pick up: they float and turn ---- */
  const items = new Map();
  const glowMat = {};
  function setItems(list, ts) {
    const seen = new Set();
    for (const [key, kind, x, y] of list) {
      seen.add(key);
      let it = items.get(key);
      if (!it) {
        const isGun = GUN_NAMES.includes(kind), g = new THREE.Group(), m = kitModel(isGun ? 'gun' : 'item', kind);
        m.scale.setScalar(isGun ? 1.5 : kind === 'cash' ? 1.5 : 1.25);
        g.add(m);
        const col = kind === 'health' ? 0xff5a5a : kind === 'armour' ? 0x5a9cff : kind === 'cash' ? 0x7be495 : 0xffc24a;
        glowMat[kind] ??= new THREE.MeshBasicMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
        const disc = new THREE.Mesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), glowMat[kind]);
        disc.userData.noAO = true;
        g.add(disc);
        g.position.set(x, groundY(x, y) + 0.4, y);
        scene.add(g);
        it = { g, m, t: Math.random() * 6 };
        items.set(key, it);
      }
      it.m.rotation.y = ts / 700 + it.t;
      it.m.position.y = 6.5 + Math.sin(ts / 420 + it.t) * 1.2;
    }
    for (const [key, it] of items) if (!seen.has(key)) { scene.remove(it.g); items.delete(key); }
  }

  /* ---- rockets ---- */
  const rocketFigs = new Map();
  function setRockets(list, ts, dt) {
    const seen = new Set();
    for (const [id, x, y, yaw, up] of list) {
      seen.add(id);
      let r = rocketFigs.get(id);
      if (!r) { const g = kitModel('gun', 'rocket'); g.scale.setScalar(1.6); g.position.set(x, 15, y); scene.add(g); rocketFigs.set(id, r = { g, x, y }); }
      r.x = mix(r.x, x, Math.min(1, dt * 0.02)); r.y = mix(r.y, y, Math.min(1, dt * 0.02));
      const h = up ? Math.min(HELI_H, r.g.position.y + dt * 0.22) : 14.5;
      r.g.position.set(r.x, h, r.y);
      r.g.rotation.set(0, -yaw, up ? 0.5 : 0, 'YXZ');
      for (let i = 0; i < 2; i++) {
        smoke(r.x - Math.cos(yaw) * 9 + rnd(2), h, r.y - Math.sin(yaw) * 9 + rnd(2), { size: 5, grow: 15, life: 900, up: 4, shade: 0.7, alpha: 0.34 });
        fire(r.x - Math.cos(yaw) * 8, h, r.y - Math.sin(yaw) * 8, { size: 9, life: 90, up: 0, spread: 8 });
      }
    }
    for (const [id, r] of rocketFigs) if (!seen.has(id)) { scene.remove(r.g); rocketFigs.delete(id); }
  }

  /* ---- the helicopter ---- */
  const heli = new THREE.Group();
  {
    heli.add(kitModel('heli', 'body'));
    const rotor = kitModel('heli', 'rotor'), tailR = kitModel('heli', 'tail');
    rotor.position.set(-1, 25, 0); tailR.position.set(-45, 23, 1.4);
    heli.add(rotor, tailR);
    const blur = new THREE.Mesh(new THREE.CircleGeometry(44, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    blur.position.set(-1, 25.4, 0);
    blur.userData.noAO = true;
    heli.add(blur);
    heli.userData = { rotor, tailR, x: null, y: 0, bank: 0 };
    heli.visible = false;
    scene.add(heli);
  }
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(2, 34, 1, 28, 1, true).translate(0, -0.5, 0),
    new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xcfe0ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  cone.visible = false;
  scene.add(cone);

  /** s: { x, y, yaw, tx, ty } or null; (tx,ty) is where its searchlight points. */
  function setHeli(s, ts, dt) {
    const u = heli.userData;
    heli.visible = !!s;
    cone.visible = !!s && dark > 0.15;
    search.intensity = 0;
    if (!s) { u.x = null; return; }
    if (u.x == null) { u.x = s.x; u.y = s.y; }
    const k = 1 - Math.exp(-dt * 0.008), px = u.x, py = u.y;
    u.x = mix(u.x, s.x, k); u.y = mix(u.y, s.y, k);
    const speed = Math.hypot(u.x - px, u.y - py) / Math.max(1, dt) * 1000;
    u.bank = mix(u.bank, clamp(speed / 480, 0, 1) * 0.3, 0.05);
    heli.position.set(u.x, HELI_H + Math.sin(ts / 900) * 3, u.y);
    heli.rotation.set(Math.sin(ts / 1300) * 0.04, -s.yaw, -u.bank, 'YXZ');
    u.rotor.rotation.y = ts * 0.031; u.tailR.rotation.z = ts * 0.05;
    KM.strobe.emissiveIntensity = Math.floor(ts / 420) % 2 ? 12 : 0.2;
    if (dark > 0.15 && s.tx != null) {
      const from = v3(u.x, HELI_H + 4, u.y), to = v3(s.tx, 2, s.ty);
      search.position.copy(from); search.target.position.copy(to);
      search.intensity = dark * 420;
      cone.position.copy(from);
      cone.scale.set(1, from.distanceTo(to), 1);
      cone.quaternion.setFromUnitVectors(v3(0, 1, 0), from.clone().sub(to).normalize());
      cone.material.opacity = dark * 0.035;
    }
  }

  /* ---- rain: a box of streaks that travels with the camera ---- */
  const DROPS = 2600;
  const rainU = { time: { value: 0 }, eye: { value: v3(0, 0, 0) }, amount: { value: 0 }, lit: { value: 1 } };
  const rain = (() => {
    const pos = new Float32Array(DROPS * 6), end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      pos.set([x, y, z, x, y, z], i * 6); end.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: rainU,
      vertexShader: `attribute float end; uniform vec3 eye; uniform float time; varying float a; void main(){
        vec3 b = vec3(320., 190., 320.); vec3 p = position * b; p.y -= time * (300. + 90. * fract(position.x * 57.)); p.x += time * 26.;
        p = mod(p - eye + b * .5, b) - b * .5 + eye; p += vec3(-.9, 9., 0.) * end; a = 1. - end * .8;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform float amount, lit; varying float a; void main(){ gl_FragColor = vec4(vec3(.72, .8, .9) * lit, a * .3 * amount); }',
    }));
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return m;
  })();
  let storm = 0, stormPin = null;

  /** Roughly a third of the time, for a few minutes at a stretch. It's Dublin. */
  function setWeather(ts, dt) {
    const m = Date.now() / 60000;
    const want = stormPin ?? smooth(0.35, 0.75, Math.sin(m * 0.62) * 0.6 + Math.sin(m * 0.237 + 1.3) * 0.6);
    storm = storm === 0 && ts < 2000 ? want : mix(storm, want, 1 - Math.exp(-dt * 0.0006));
    if (stormPin != null) storm = stormPin;
    wetU.wet.value = Math.max(storm, mix(wetU.wet.value, storm, 1 - Math.exp(-dt * 0.00004)));   // slow to dry
    skyU.storm.value = storm;
    rain.visible = storm > 0.05 && tier > 0 && !CITY.roomAt(camera.position.x, camera.position.z);
    rainU.amount.value = storm; rainU.time.value = (ts / 1000) % 1000; rainU.eye.value.copy(camera.position); rainU.lit.value = mix(1, 0.4, dark);
    streakU.amount.value = wetU.wet.value * dark * 0.62; streakU.eye.value.copy(camera.position);
    streaks.visible = streakU.amount.value > 0.01;
  }

  /* ============================== time of day ============================== */

  // [sun elevation, zenith, horizon, sun colour, sun strength, ambient, exposure]
  const KEYS = [
    [-0.45, 0x050a1c, 0x131c33, 0x8fa8d8, 0.55, 0.50, 1.25],
    [-0.10, 0x131d42, 0x3d3a58, 0x8fa8d8, 0.45, 0.55, 1.15],
    [0.04, 0x35548f, 0xe08a55, 0xff8a45, 1.60, 0.70, 1.00],
    [0.22, 0x3f78b8, 0xe6c79c, 0xffc98a, 3.00, 0.85, 0.92],
    [0.60, 0x3a78bd, 0xb4cde0, 0xfff1dc, 3.60, 0.95, 0.86],
  ].map((k) => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2]), new THREE.Color(k[3]), ...k.slice(4)]);
  let dark = 0;                    // 0 noon … 1 night; drives every lamp and window
  let clock = null;                // tests and screenshots can pin the hour

  function setSky(ts) {
    const t = clock ?? (Date.now() % DAY_MS) / DAY_MS;
    const a = t * Math.PI * 2;
    const e = Math.sin(a) * 0.62 + 0.2;            // biased: longer days than nights
    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i += 1;
    const A = KEYS[i], B = KEYS[i + 1], k = clamp((e - A[0]) / (B[0] - A[0]), 0, 1);
    skyU.zenith.value.lerpColors(A[1], B[1], k);
    skyU.horizon.value.lerpColors(A[2], B[2], k);
    skyU.sunCol.value.lerpColors(A[3], B[3], k);
    if (storm > 0.01) {            // cloud cover: grey, dim, and close
      const g = skyU.horizon.value, l = g.r * 0.3 + g.g * 0.5 + g.b * 0.2, grey = new THREE.Color(l * 0.78, l * 0.84, l * 0.92);
      g.lerp(grey, storm * 0.8); skyU.zenith.value.lerp(grey.multiplyScalar(0.62), storm * 0.85);
    }
    skyU.time.value = ts / 1000;
    dark = 1 - smooth(-0.06, 0.16, e);
    skyU.night.value = smooth(0.02, -0.16, e) || 1 - smooth(-0.16, 0.02, e);

    // Below the horizon the same light becomes the moon, opposite the sun.
    const moon = e < -0.03;
    const el = Math.max(moon ? 0.55 : 0.07, moon ? 0.55 : e);
    const az = moon ? 2.2 : 0.5 + Math.cos(a) * 1.25;
    skyU.sunDir.value.set(Math.sin(az) * -1, el * 1.35, Math.cos(az)).normalize();
    // Fade through the handover so shadows don't snap from one to the other.
    sun.intensity = mix(A[4], B[4], k) * clamp(Math.abs(e + 0.03) * 14, 0, 1) * (1 - storm * 0.8);
    sun.color.copy(skyU.sunCol.value);
    hemi.intensity = mix(A[5], B[5], k) * (mix(0.55, 0.95, storm) + dark * 0.5);
    hemi.color.copy(skyU.horizon.value).lerp(new THREE.Color(1, 1, 1), 0.4);
    renderer.toneMappingExposure = mix(A[6], B[6], k);
    scene.fog.color.copy(skyU.horizon.value);
    scene.fog.density = mix(0.00042, 0.0011, storm);
    M.hills.color.copy(skyU.horizon.value).multiplyScalar(0.7);
    M.hills.emissive.copy(skyU.horizon.value).multiplyScalar(0.5);   // haze

    M.window.emissiveIntensity = mix(0.02, 1.15, dark);
    M.lamp.emissiveIntensity = KM.lamp.emissiveIntensity = mix(CITY.roomAt(focus.x, focus.y) ? 1.6 : 0.05, 4.2, dark);
    KM.ad.emissive.setRGB(0.25, 0.6, 0.45); KM.ad.emissiveIntensity = mix(0.1, 1.4, dark);
    const green = Math.floor(Date.now() / 9000) % 2;
    KM.go.emissiveIntensity = green ? 6 : 0.05; KM.stop.emissiveIntensity = green ? 0.05 : 6;
    M.neon.emissiveIntensity = mix(0.7, 4, dark);
    M.curtain.emissiveIntensity = mix(0.02, 0.3, dark);
    M.pink.emissiveIntensity = M.cyan.emissiveIntensity = 1.7;
    M.daylight.emissiveIntensity = 1.5;
    M.sign.emissiveIntensity = mix(0.12, 0.85, dark);
    M.bluelamp.emissiveIntensity = mix(0.4, 6, dark);
    C.headlight.emissiveIntensity = mix(0.25, 7, dark);
    C.taxisign.emissiveIntensity = mix(0.2, 2.6, dark);
    poolMat.opacity = dark * 0.42;
    haloMat.opacity = dark * 0.55;
    beamMat.opacity = dark * 0.13;
    pools.visible = halos.visible = dark > 0.02;

    if (ts - envAt > 6000) {
      envAt = ts;
      envFloor.material.color.copy(skyU.horizon.value).multiplyScalar(0.35);
      const rt = pmrem.fromScene(envScene, 0.02, 1, 100);
      scene.environment = rt.texture;
      envRT?.dispose();
      envRT = rt;
    }
  }

  /* ============================== camera ============================== */

  const focus = { x: 1540, y: 900 };
  const cam = { yaw: Math.PI / 2, arm: 74, look: v3(1540, 14, 900), ready: false };
  let strobeD = Infinity, strobeAt = null;

  const view = { yaw: Math.PI / 2, pitch: 0.24, used: -1e9, aim: 0, free: false };

  /** Mouse or thumb movement, in radians. */
  function look(dyaw, dpitch, ts) {
    view.yaw += dyaw;
    view.pitch = clamp(view.pitch + dpitch, -0.75, 1.15);
    view.used = ts;
    view.free = true;
  }

  /** f: { x, y, yaw, speed, car, aiming, long } — sits behind you, and never inside a wall. */
  function moveCamera(f, ts, dt) {
    const fast = f.car ? clamp(Math.abs(f.speed) / 28, 0, 1) : 0;
    // Leave it alone and it drifts back behind you: soon in a car, and on foot
    // only for people who aren't steering it with a mouse.
    const idle = ts - view.used;
    if (!f.aiming && (f.car ? idle > 1400 : !view.free)) {
      const behind = f.car && f.speed < -3 ? f.yaw + Math.PI : f.yaw;
      const d = Math.atan2(Math.sin(behind - view.yaw), Math.cos(behind - view.yaw));
      view.yaw += d * (1 - Math.exp(-dt * (f.car ? 0.0036 : 0.003)));
      view.pitch = mix(view.pitch, f.car ? 0.27 : 0.24, 1 - Math.exp(-dt * 0.002));
    }
    view.aim = mix(view.aim, f.aiming ? 1 : 0, 1 - Math.exp(-dt * 0.016));
    const a = view.aim;
    cam.yaw = view.yaw;
    const dx = Math.cos(cam.yaw), dy = Math.sin(cam.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const want = f.car ? mix((f.bus ? 210 : 122) + fast * 26, f.bus ? 150 : 92, a) : mix(74, 34, a);
    const side = f.car ? 0 : mix(8, 8.5, a), base = f.car ? (f.bus ? 40 : 20) : mix(20.5, 19.5, a);
    const ox = f.x - dy * side, oy = f.y + dx * side;
    let arm = want, tight = false;
    // A doorway is a hole in the plan but not overhead, so the camera stays on
    // your side of it until you're through.
    const here = CITY.roomAt(f.x, f.y);
    for (let d = 8; d <= want + 6; d += 5) {
      if (CITY.roomAt(ox - dx * d * cp, oy - dy * d * cp) !== here) { arm = Math.max(18, d - 9); tight = d < 30; break; }
      if (CITY.bulletBlocked(ox - dx * d * cp, oy - dy * d * cp)) { arm = Math.max(14, d - 11); break; }
    }
    cam.arm = mix(cam.arm, arm, 1 - Math.exp(-dt * (arm < cam.arm ? 0.03 : 0.005)));
    // Squeezed against a wall, look down over the shoulder instead.
    const squeeze = (1 - cam.arm / want) * (1 - a) * (here ? 14 : 26);
    const k = cam.ready ? 1 - Math.exp(-dt * (f.car ? 0.02 : 0.045)) : 1;
    cam.look.lerp(v3(ox, base, oy), k);
    if (Math.hypot(cam.look.x - ox, cam.look.z - oy) > 200) cam.look.set(ox, base, oy);
    cam.ready = true;
    camera.position.set(cam.look.x - dx * cam.arm * cp, Math.max(3.5, cam.look.y + sp * cam.arm + squeeze), cam.look.z - dy * cam.arm * cp);
    // Shop doorways are 23 high and ceilings 46, whatever the pitch would like.
    const roof = CITY.roomAt(camera.position.x, camera.position.z);
    if (roof || tight) {
      const inside = roof && camera.position.x > roof.x && camera.position.x < roof.x + roof.w && camera.position.z > roof.y && camera.position.z < roof.y + roof.h;
      camera.position.y = Math.min(camera.position.y, inside ? CITY_CEILING - 2 : 21);
    }
    if (shake > 0.05) {
      camera.position.add(v3(rnd(shake), rnd(shake), rnd(shake)));
      shake *= Math.exp(-dt * 0.007);
    }
    // Look along the pitch from the camera itself, so the crosshair is honest.
    const far = 200;
    camera.lookAt(cam.look.x + dx * far * cp, cam.look.y - sp * far - squeeze * 1.6, cam.look.z + dy * far * cp);
    const fov = mix(60 + fast * 15, f.car ? 54 : 47, a);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = mix(camera.fov, fov, 1 - Math.exp(-dt * 0.007)); camera.updateProjectionMatrix(); }
  }

  const ray = v3(0, 0, 0);
  /** What the crosshair is on: { x, y, up, on }. `bodies` is [x, y, radius, height, ...] per target; `on` is the one hit. */
  function aimPoint(bodies) {
    camera.getWorldDirection(ray);
    const o = camera.position, flat = Math.hypot(ray.x, ray.z) || 1e-4;
    const skip = cam.arm * 0.8;    // nothing between the camera and you counts
    let best = 700, on = null;
    for (let d = skip; d < best; d += 7) {
      const h = o.y + ray.y / flat * d, x = o.x + ray.x / flat * d, y = o.z + ray.z / flat * d;
      if (h < 6 || (h < 60 && CITY.bulletBlocked(x, y))) { best = d; break; }
    }
    for (const body of bodies) {
      const [bx, by, r, tall] = body;
      const ax = bx - o.x, ay = by - o.z, d = (ax * ray.x + ay * ray.z) / flat;
      if (d < skip || d > best + 20) continue;
      if (Math.abs(ay * ray.x - ax * ray.z) / flat > r) continue;
      const h = o.y + ray.y / flat * d;
      if (h > -4 && h < tall) { best = d; on = body; }
    }
    return { x: o.x + ray.x / flat * best, y: o.z + ray.z / flat * best, up: ray.y > 0.16 && !on, on };
  }

  /* ============================== output ============================== */

  const composer = new art.EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  // Only the scene itself wants multisampling, not every full-screen pass after
  // it, so one buffer has it, and render() below always draws the scene there.
  composer.renderTarget1.samples = 0;
  composer.addPass(new art.RenderPass(scene, camera));
  // Contact shadows: under cars, in doorways, where walls meet the street.
  const ao = new art.GTAOPass(scene, camera, 4, 4);
  ao.updateGtaoMaterial({ radius: 9, distanceExponent: 1.4, thickness: 6, scale: 1.25, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
  ao.blendIntensity = 0.85;
  for (const o of [sky, pools, streaks, beacon, gate, cone, skids, ...markers, ...shopMarks]) o.userData.noAO = true;
  city.traverse((o) => { if (o.isMesh && ['leaves', 'hills', 'marking'].includes(o.material.name)) o.userData.noAO = true; });
  // Its depth pass redraws everything with one plain material, so anything
  // see-through has to sit it out.
  const hidden = [];
  ao.overrideVisibility = () => {
    scene.traverse((o) => { if (o.visible && (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || o.material?.transparent)) { o.visible = false; hidden.push(o); } });
  };
  ao.restoreVisibility = () => { for (const o of hidden) o.visible = true; hidden.length = 0; };
  // Half size: it's a soft effect and a quarter of the work.
  const aoSize = ao.setSize.bind(ao);
  ao.setSize = (w, h) => aoSize(Math.ceil(w / 2), Math.ceil(h / 2));
  composer.addPass(ao);
  const bloom = new art.UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1.1);
  composer.addPass(bloom);
  composer.addPass(new art.OutputPass());
  const grade = new art.ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, hurt: { value: 0 }, rush: { value: 0 }, dark: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time, hurt, rush, dark; varying vec2 u;
      void main(){
        vec2 q = u - .5; float r2 = dot(q, q);
        vec3 c = texture2D(tDiffuse, u).rgb;
        if (rush > .02) { for (int i = 1; i < 6; i++) c += texture2D(tDiffuse, u - q * r2 * rush * .055 * float(i)).rgb; c /= 6.; }
        float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, 1.14 - hurt * .8);
        c = mix(c, c * c * (3. - 2. * c), .28);                                  // a little contrast
        c *= mix(vec3(1.), mix(vec3(.94, .98, 1.05), vec3(1.05, 1.01, .94), smoothstep(.15, .7, l)), .7);  // cool shadows, warm lights
        c = mix(c, vec3(.55, .02, .02), hurt * smoothstep(.12, .5, r2) * .7);
        c *= 1. - smoothstep(.2, .85, r2) * .55;
        c += (fract(sin(dot(u * 900. + time, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .018;
        gl_FragColor = vec4(c, 1.); }`,
  });
  composer.addPass(grade);

  // Quality steps, best last. It starts high and steps down for good whenever
  // frames run long; what each step costs was measured, not guessed.
  const TIERS = [
    { pr: 0.75, shadow: 1024 },
    { pr: 1, bloom: true, shadow: 1024 },
    { pr: 1.2, bloom: true, shadow: 2048 },
    { pr: 1.2, bloom: true, shadow: 2048, ao: true },
    { pr: 1.5, bloom: true, shadow: 2048, ao: true },
  ];
  const phone = matchMedia('(pointer: coarse)').matches;
  let tier = phone ? 1 : 4, slow = 0, warm = 0;
  function applyTier() {
    const T = TIERS[tier], pr = Math.min(T.pr, window.devicePixelRatio || 1);
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    bloom.enabled = !!T.bloom;
    ao.enabled = !!T.ao;
    const want = T.shadow;
    if (sun.shadow.mapSize.x !== want) {
      sun.shadow.mapSize.set(want, want);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    resize();
  }
  function watchSpeed(dt) {
    if (dt > 110 || (warm += dt) < 2000) return;    // tab switch, or still warming up
    slow = clamp(slow + (dt > 20 ? dt : -dt), 0, 1201);
    if (slow > 1200 && tier > 0) { tier -= 1; slow = 0; warm = 0; applyTier(); }
  }

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(viewport);
  applyTier();

  /** Call before updating entities: anything they report is relative to this. */
  function begin(f, ts, dt = 16) {
    nearCars = frameCars; frameCars = [];
    focus.x = f.x; focus.y = f.y;
    strobeD = Infinity; strobeAt = null;
    setWeather(ts, dt);
    setSky(ts);
    placeProps(ts);
    for (const [id, list] of rooms) {
      const r = CITY.ROOMS.find((q) => q.id === id), away = Math.max(r.x - f.x, f.x - r.x - r.w, r.y - f.y, f.y - r.y - r.h);
      for (const o of list) o.visible = away < 420;
    }
  }

  function render(f, ts, dt) {
    moveCamera(f, ts, dt);
    grade.uniforms.time.value = ts / 1000 % 10;
    grade.uniforms.hurt.value = f.hurt || 0;
    grade.uniforms.rush.value = f.car ? smooth(17, 30, Math.abs(f.speed)) : 0;
    stepTumbling(dt);
    stepBits(dt);

    // Shadows cover a square ahead of you, snapped to texels so they don't crawl.
    const texel = SH * 2 / sun.shadow.mapSize.x * 8;
    const ax = Math.round((f.x + Math.cos(cam.yaw) * 210) / texel) * texel;
    const az = Math.round((f.y + Math.sin(cam.yaw) * 210) / texel) * texel;
    sun.target.position.set(ax, 0, az);
    sun.position.copy(skyU.sunDir.value).multiplyScalar(1100).add(sun.target.position);

    // Four real lights on the nearest lamps; the rest are painted pools. Go
    // indoors and they come in with you.
    const [lx, ly] = [camera.position.x, camera.position.z];
    let lit = CITY.roomAt(f.x, f.y) ?? CITY.roomAt(lx, ly), bd = 170;
    if (!lit) for (const r of CITY.ROOMS) { const d = Math.hypot(r.x + r.w / 2 - f.x, r.y + r.h / 2 - f.y); if (d < bd) { bd = d; lit = r; } }
    if (lit) {
      const club = lit.kind === 'club' || lit.kind === 'arcade', long = lit.w >= lit.h, day = 1 - dark;
      lampLights.forEach((l, i) => {
        const k = (i + 0.5) / lampLights.length;
        l.position.set(lit.x + lit.w * (long ? k : i % 2 ? 0.7 : 0.3), 33, lit.y + lit.h * (long ? (i % 2 ? 0.7 : 0.3) : k));
        if (club) l.color.setHSL((ts / 5200 + i * 0.23) % 1, 0.85, 0.55); else l.color.setHex(COOL.has(lit.kind) ? 0xf3f6ff : 0xffc98a);
        l.intensity = club ? 170 + 150 * Math.max(0, Math.sin(ts / 236 + i * 1.7)) : (COOL.has(lit.kind) ? 90 : 95) * mix(1, 1.5, day);
      });
    } else if (dark > 0.05) {
      for (const l of lampLights) l.color.setHex(0xffb566);
      const near = art.lamps.filter((l, i) => !deadLamps.has(i)).map((l) => [(l[0] - f.x) ** 2 + (l[1] - f.y) ** 2, l]).sort((a, b) => a[0] - b[0]);
      lampLights.forEach((l, i) => {
        const [d, p] = near[i];
        l.position.set(p[0], p[2], p[1]);
        l.intensity = dark * 700 * (1 - smooth(110, 240, Math.sqrt(d)));
      });
    } else for (const l of lampLights) l.intensity = 0;

    if (strobeAt && strobeD < 420 ** 2) {
      strobe.position.set(strobeAt[0], 32, strobeAt[1]);
      strobe.color.setHex(strobeAt[2] ? 0xff2a20 : 0x2a55ff);
      strobe.intensity = mix(120, 480, dark);
    } else strobe.intensity = 0;

    if (f.car && dark > 0.12) {
      const cx = Math.cos(f.yaw), cy = Math.sin(f.yaw);
      head.position.set(f.x + cx * 20, 12, f.y + cy * 20);
      head.target.position.set(f.x + cx * 160, 2, f.y + cy * 160);
      head.intensity = dark * 1500;
    } else head.intensity = 0;

    flash.intensity = flashE;
    flashE *= Math.exp(-dt * 0.011);
    if (flashE < 5) flashE = 0;

    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.age += dt;
      // A short bright dart rather than a laser beam.
      const head2 = Math.min(t.len, t.age * 5.5 + 30), tailAt = Math.max(0, head2 - 70);
      t.line.position.copy(t.from).addScaledVector(t.dir, tailAt);
      t.line.scale.set(Math.max(0.1, head2 - tailAt), 1, 1);
      if (head2 >= t.len && t.age > 60) { scene.remove(t.line); tracers.splice(i, 1); }
    }
    smokes.step(dt);
    fires.step(dt);
    ripple.offset.set(ts * 0.000021, ts * 0.000009);

    composer.readBuffer = composer.renderTarget2;
    composer.writeBuffer = composer.renderTarget1;
    if (tier > 0) composer.render(dt / 1000);
    else renderer.render(scene, camera);
    watchSpeed(dt);
  }

  function dispose() {
    watcher.disconnect();
    envRT?.dispose();
    pmrem.dispose();
    composer.dispose();
    renderer.dispose();
  }

  return {
    makeCar, updateCar, makePerson, updatePerson, aim, swing, remove,
    tracer, boom, setMission, setItems, setRockets, setHeli, look, aimPoint, begin, render, dispose,
    get storm() { return storm; },
    get dark() { return dark; },
    jolt(v) { shake = Math.max(shake, v); },
    /** 0..1 pins the weather; null lets it change. */
    set weather(v) { stormPin = v; envAt = -Infinity; },
    set tier(v) { tier = v; applyTier(); },
    get camYaw() { return cam.yaw; },
    /** 0..1 pins the time of day (0.25 noon, 0.75 midnight); null lets it run. */
    set clock(v) { clock = v; envAt = -Infinity; },
    get stats() { return { tier, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
  };
}
