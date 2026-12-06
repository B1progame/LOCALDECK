// Night Pursuit: shake off the police in a city at night. Original game, all pictures and sounds made in code.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAudio } from '../shared/audio.js';
import { createInput } from '../shared/input.js';
import { clamp, damp, angleDiff, random, particles, soft } from '../shared/util.js';
import { createCity, BLOCK } from './city.js';
import { createCar, createHelicopter, newCar, drive, collideWorld, collideCars } from './cars.js';

const de = (navigator.language || '').toLowerCase().startsWith('de');
const t = (german, english) => (de ? german : english);
const $ = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-de]')) node.innerHTML = de ? node.dataset.de : node.dataset.en;

const phone = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.4 : 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const night = new THREE.Color(0x141a36);
scene.fog = new THREE.Fog(night, 70, 250);
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 900);

// what the car paint and the wet road mirror: a dim sky with coloured city lights
const env = new THREE.Scene();
env.background = new THREE.Color(0x141b38);
for (let i = 0; i < 18; i++) {
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.5 + (i % 3), 5), new THREE.MeshBasicMaterial({ color: new THREE.Color([0xff4fa3, 0x4fd6ff, 0xffb02e, 0xfff0d0][i % 4]).multiplyScalar(2.4), side: THREE.DoubleSide }));
  const a = i / 18 * Math.PI * 2;
  panel.position.set(Math.sin(a) * 14, 1 + (i % 4), Math.cos(a) * 14); panel.lookAt(0, panel.position.y, 0);
  env.add(panel);
}
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.02).texture;
scene.environmentIntensity = 0.75;

scene.add(new THREE.HemisphereLight(0x7f95e0, 0x2a1c30, 1.5));
const moon = new THREE.DirectionalLight(0xa8bcff, 1.25);
moon.castShadow = true;
moon.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.05;
scene.add(moon, moon.target);

// sky with stars and a moon
const sky = new THREE.Group();
sky.add(new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec3 d; void main(){ float h = clamp(normalize(d).y, 0., 1.);
    vec3 c = mix(vec3(.19,.07,.17), vec3(.007,.011,.045), pow(h, .35));
    c = mix(vec3(.008,.01,.037), c, smoothstep(-.01, .06, normalize(d).y));
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
})));
{
  const r = random(3), stars = [];
  for (let i = 0; i < 900; i++) { const a = r() * 7, h = 0.12 + r() * 0.88, w = Math.sqrt(1 - h * h); stars.push(Math.sin(a) * w * 560, h * 560, Math.cos(a) * w * 560); }
  sky.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(stars, 3)), new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.4, sizeAttenuation: false, fog: false })));
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft('235,240,255'), color: new THREE.Color(2.2, 2.2, 2.4), fog: false, depthWrite: false }));
  disc.position.set(-230, 250, 420); disc.scale.setScalar(48); sky.add(disc);
}
scene.add(sky);

const city = createCity(scene, { detail: phone ? 0.65 : 1 });
const sparks = particles(300, { size: 0.35, additive: true, gravity: -14, drag: 0.8 });
const smoke = particles(360, { size: 2.4, color: '170,175,190', gravity: 1.2, drag: 1.4 });
const flames = particles(160, { size: 0.8, additive: true, gravity: 0, drag: 3 });
smoke.points.material.opacity = 0.32;
scene.add(sparks.points, smoke.points, flames.points);

// rain streaks around the camera
const drops = phone ? 380 : 900;
const rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(drops * 6), 3)), new THREE.LineBasicMaterial({ color: 0x8fa8e8, transparent: true, opacity: 0.22 }));
rain.frustumCulled = false;
const rainAt = Array.from({ length: drops }, () => [Math.random() * 60 - 30, Math.random() * 24, Math.random() * 60 - 30]);
scene.add(rain);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.62, 0.55, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- sound ----------
const audio = createAudio();
const engine = audio.loop({ source: 'sawtooth', filter: 'lowpass', freq: 500, q: 2 });
const rumble = audio.loop({ source: 'square', filter: 'lowpass', freq: 200 });
const road = audio.loop({ filter: 'lowpass', freq: 600 });
const screech = audio.loop({ filter: 'bandpass', freq: 1700, q: 5 });
const sirens = [0, 1].map(() => audio.loop({ source: 'sawtooth', filter: 'lowpass', freq: 1900, q: 1 }));
const chopper = audio.loop({ filter: 'lowpass', freq: 380 });
let beat = 0, nextBeat = 0;
const BASS = [55, 55, 65.4, 55, 73.4, 55, 65.4, 49];
function music(level) {
  if (!audio.live) return;
  const length = 60 / 118 / 4;
  if (nextBeat < audio.time) nextBeat = audio.time + 0.05;
  while (nextBeat < audio.time + 0.15) {
    const delay = nextBeat - audio.time, step = beat % 16, bar = Math.floor(beat / 16) % 4;
    const note = BASS[(Math.floor(beat / 8) + (bar === 3 ? 2 : 0)) % BASS.length];
    if (step % 4 === 0) audio.tone(150, { delay, length: 0.16, gain: 0.22, to: 42 });
    if (step % 8 === 4) audio.burst({ delay, length: 0.14, gain: 0.1, freq: 1800, type: 'bandpass' });
    if (level > 1 && step % 2 === 0) audio.burst({ delay, length: 0.03, gain: 0.045, freq: 7000, type: 'highpass' });
    if (step % 2 === 0) audio.tone(note * (step % 4 === 2 ? 2 : 1), { delay, length: length * 1.7, type: 'sawtooth', gain: 0.045 });
    if (level > 2 && step % 3 === 0) audio.tone(note * [4, 6, 8, 6][(step / 3) % 4 | 0], { delay, length: 0.12, type: 'square', gain: 0.018 });
    beat++; nextBeat += length;
  }
}
const chime = (notes, gap = 0.08, gain = 0.1) => notes.forEach((f, i) => audio.tone(f, { delay: i * gap, length: 0.3, type: 'triangle', gain }));
function crashSound(force, pan = 0) {
  audio.burst({ length: 0.35, gain: clamp(force / 30, 0.1, 0.65), freq: 1400, to: 150, pan });
  audio.tone(90, { length: 0.25, gain: clamp(force / 40, 0.08, 0.5), to: 40, pan });
  if (force > 10) audio.burst({ delay: 0.05, length: 0.4, gain: 0.16, freq: 4200, type: 'highpass', pan });
}

// ---------- the game ----------
const input = createInput({
  buttons: [
    { key: 'up', text: 'GAS', label: t('Gas', 'Throttle') },
    { key: 'down', text: t('BREMSE', 'BRAKE'), label: t('Bremsen', 'Brake') },
    { key: 'jump', text: 'DRIFT', label: t('Handbremse', 'Handbrake') },
    { key: 'boost', text: 'NITRO', label: 'Nitro' },
  ],
});
const store = {
  get best() { try { return Number(localStorage.getItem('best')) || 0; } catch { return 0; } },
  set best(v) { try { localStorage.setItem('best', String(v)); } catch { /* no storage */ } },
};

const player = { car: newCar(4, 40, 0), view: createCar('player', 0xff5a14) };
scene.add(player.view.root);
const police = [], traffic = [], pickups = [];
let heliOn = null;
const heli = createHelicopter();
const heliState = { x: 0, z: 0 };
const lamps = [0, 1].map(() => { const light = new THREE.PointLight(0xff2010, 0, 26, 1.6); scene.add(light); return light; });
const headlight = new THREE.SpotLight(0xfff0d0, 260, 45, 0.6, 0.6, 1.6);
scene.add(headlight, headlight.target);

const game = { mode: 'menu', time: 0, score: 0, level: 1, heat: 0, hp: 100, nitro: 60, bust: 0, calm: 0, spawn: 0, block: 8, cam: 0, over: 0, near: 0, shake: 0, wrecked: 0 };
const COPS = [0, 1, 2, 3, 5, 6];

let popupTimer;
function popup(text) {
  const el = $('popup');
  el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(popupTimer); popupTimer = setTimeout(() => el.classList.remove('show'), 1750);
}

const roadNear = v => Math.round(v / BLOCK) * BLOCK;

/** A place on a street, some distance from the player. */
function streetSpot(from, to, aheadBias = 0) {
  const p = player.car, heading = Math.atan2(p.vx, p.vz);
  for (let tries = 0; tries < 30; tries++) {
    const angle = Math.random() < aheadBias ? heading + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
    const distance = from + Math.random() * (to - from);
    let x = p.x + Math.sin(angle) * distance, z = p.z + Math.cos(angle) * distance;
    const vertical = Math.abs(x - roadNear(x)) < Math.abs(z - roadNear(z));
    if (vertical) x = roadNear(x); else z = roadNear(z);
    if (Math.hypot(x - p.x, z - p.z) < from * 0.8) continue;
    return { x, z, vertical };
  }
  return { x: roadNear(p.x), z: p.z + from, vertical: true };
}

function addPolice(x, z, yaw, parked = false) {
  const view = createCar('police', 0x0d111c);
  scene.add(view.root);
  police.push({ car: newCar(x, z, yaw), view, hp: 100, parked, stuck: 0, reverse: 0, way: null, think: 0, phase: Math.random() });
}
function addTraffic() {
  const spot = streetSpot(60, 200);
  const direction = Math.random() < 0.5 ? 1 : -1;
  const yaw = spot.vertical ? (direction > 0 ? 0 : Math.PI) : direction * Math.PI / 2;
  const car = newCar(spot.x - Math.cos(yaw) * 4, spot.z + Math.sin(yaw) * 4, yaw);
  const view = createCar('traffic', [0x3566c9, 0xc9c4b8, 0x8a1f2b, 0x2f7a55, 0xd9a21b, 0x6b4a9c, 0x9aa3ad][Math.floor(Math.random() * 7)]);
  scene.add(view.root);
  traffic.push({ car, view, speed: 9 + Math.random() * 5, home: yaw, loose: 0, missed: false });
}
const pickupArt = {
  repair: { color: 0x35e07a, geometry: new THREE.BoxGeometry(1.5, 0.45, 0.45) },
  nitro: { color: 0x36c8ff, geometry: new THREE.OctahedronGeometry(0.75, 0) },
};
function addPickup() {
  const kind = Math.random() < 0.5 ? 'repair' : 'nitro', art = pickupArt[kind], spot = streetSpot(50, 170, 0.5);
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(art.color).multiplyScalar(2.6) });
  const shape = new THREE.Mesh(art.geometry, material);
  group.add(shape);
  if (kind === 'repair') { const cross = new THREE.Mesh(art.geometry, material); cross.rotation.z = Math.PI / 2; group.add(cross); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.08, 8, 32), material); ring.rotation.x = Math.PI / 2; ring.position.y = -1.1; group.add(ring);
  group.position.set(spot.x + (Math.random() - 0.5) * 7, 1.4, spot.z + (Math.random() - 0.5) * 7);
  scene.add(group);
  pickups.push({ kind, group });
}
const remove = (list, item) => { scene.remove((item.view?.root) || item.group); list.splice(list.indexOf(item), 1); };

function reset() {
  for (const list of [police, traffic, pickups]) while (list.length) remove(list, list[0]);
  Object.assign(player.car, newCar(4, 8, 0));
  Object.assign(game, { time: 0, score: 0, level: 1, heat: 0, hp: 100, nitro: 60, bust: 0, calm: 0, spawn: 3, block: 12, over: 0, near: 0, shake: 0, wrecked: 0 });
  while (!city.update(player.car.x, player.car.z, 6)) { /* build the first view */ }
  for (let i = 0; i < (phone ? 7 : 12); i++) addTraffic();
  for (let i = 0; i < 4; i++) addPickup();
  addPolice(4, -34, 0);
  setHeli(false);
}
function setHeli(on) {
  if (on === heliOn) return;
  heliOn = on;
  if (on) { heliState.x = player.car.x - 90; heliState.z = player.car.z - 90; scene.add(heli.root, heli.cone, heli.spot); } else scene.remove(heli.root, heli.cone, heli.spot);
}

function damage(amount) {
  if (game.over) return;
  game.hp = Math.max(0, game.hp - amount);
  game.shake = Math.max(game.shake, clamp(amount / 12, 0.1, 1));
  if (game.hp <= 0) end('wrecked');
}
function end(why) {
  if (game.over) return;
  game.over = 0.001;
  const total = Math.round(game.score), record = total > store.best;
  if (record) store.best = total;
  if (why === 'wrecked') { player.car.dead = true; crashSound(40); popup(t('TOTALSCHADEN', 'WRECKED')); }
  else { popup(t('ERWISCHT!', 'BUSTED!')); chime([440, 349, 277, 220], 0.18, 0.18); }
  setTimeout(() => {
    $('endTitle').textContent = record ? t('Neuer Rekord!', 'New record!') : why === 'wrecked' ? t('Totalschaden', 'Wrecked') : t('Erwischt', 'Busted');
    $('endTime').textContent = clock(game.time);
    $('endScore').textContent = total.toLocaleString();
    $('endBest').textContent = store.best.toLocaleString();
    if (game.mode === 'play') show('end');
  }, 2400);
}

/** Steering of one police car: head for where the player will be, over the streets when a house is in the way. */
function chase(cop, dt) {
  const car = cop.car, p = player.car;
  if (car.dead) return { gas: 0, brake: 0, steer: 0, drift: false };
  const dx = p.x - car.x, dz = p.z - car.z, distance = Math.hypot(dx, dz);
  if (cop.parked) { if (distance < 22) cop.parked = false; return { gas: 0, brake: 0, steer: 0, drift: true }; }
  cop.think -= dt;
  if (cop.think <= 0) {
    cop.think = 0.3;
    cop.direct = distance < 90 && city.sees(car.x, car.z, p.x, p.z);
  }
  let tx, tz;
  if (cop.direct) {
    const lead = clamp(distance / 40, 0, 1.1) * (cop.phase > 0.5 ? 1 : 0.4);
    tx = p.x + p.vx * lead; tz = p.z + p.vz * lead;
    cop.way = null;
  } else {
    if (!cop.way || Math.hypot(cop.way.x - car.x, cop.way.z - car.z) < 11) {
      const here = { x: roadNear(car.x), z: roadNear(car.z) };
      if (Math.hypot(here.x - car.x, here.z - car.z) > 14) {
        // first back onto the nearest street
        cop.way = Math.abs(car.x - here.x) < Math.abs(car.z - here.z) ? { x: here.x, z: car.z } : { x: car.x, z: here.z };
      } else {
        const alongX = Math.abs(p.x - here.x) > Math.abs(p.z - here.z);
        cop.way = alongX ? { x: here.x + Math.sign(p.x - here.x) * BLOCK, z: here.z } : { x: here.x, z: here.z + Math.sign(p.z - here.z) * BLOCK };
      }
    }
    tx = cop.way.x; tz = cop.way.z;
  }
  let steer = clamp(-angleDiff(Math.atan2(tx - car.x, tz - car.z), car.yaw) * 2.2, -1, 1);
  // feel for walls ahead
  const reach = 7 + Math.abs(car.forward) * 0.38;
  const probe = a => city.solid(car.x + Math.sin(car.yaw + a) * reach, car.z + Math.cos(car.yaw + a) * reach, 1.2);
  const left = probe(0.42), right = probe(-0.42);
  if (left && !right) steer = 1; else if (right && !left) steer = -1; else if (left && right) steer = steer >= 0 ? 1 : -1;
  if (Math.abs(car.forward) < 2.5) cop.stuck += dt; else cop.stuck = Math.max(0, cop.stuck - dt * 2);
  if (cop.stuck > 1.4 && distance > 8) { cop.reverse = 1.1; cop.stuck = 0; }
  if (cop.reverse > 0) { cop.reverse -= dt; return { gas: 0, brake: 1, steer: -steer, drift: false }; }
  const sharp = Math.abs(angleDiff(Math.atan2(tx - car.x, tz - car.z), car.yaw));
  let gas = 1, brake = 0;
  if (sharp > 0.9 && car.forward > 17) { gas = 0; brake = 0.8; }
  // close to a slow car they box it in instead of ramming it along the street
  const theirs = Math.hypot(p.vx, p.vz);
  if (distance < 13 && theirs < 17) {
    const wanted = distance < 7 ? Math.max(0, theirs - 3) : theirs + 5;
    if (car.forward > wanted) { gas = 0; brake = car.forward > wanted + 2 && car.forward > 1.5 ? 1 : 0; }
  }
  return { gas, brake, steer, drift: sharp > 1.4 && car.forward > 12 };
}

function roadblock() {
  const spot = streetSpot(95, 130, 1);
  const across = spot.vertical ? Math.PI / 2 : 0;
  for (const side of [-4.2, 3.6]) addPolice(spot.x + (spot.vertical ? side : 0), spot.z + (spot.vertical ? 0 : side), across + (side > 0 ? 0.15 : -0.15), true);
  popup(t('STRASSENSPERRE!', 'ROADBLOCK!'));
}

function step(dt, keys) {
  const p = player.car;
  const playing = !game.over;
  const boosting = playing && keys.boost && game.nitro > 0 && !p.dead;
  if (boosting) game.nitro = Math.max(0, game.nitro - 28 * dt);
  const weak = game.hp < 30 ? 0.85 : 1;
  const controls = playing
    ? { gas: boosting ? 1 : keys.up, brake: keys.down, steer: keys.steer, drift: keys.jumpHeld }
    : { gas: 0, brake: 0.4, steer: 0, drift: false };
  drive(p, controls, { top: (boosting ? 60 : 43) * weak, power: (boosting ? 46 : 22) * weak, grip: 8 }, dt);
  if (boosting) for (const side of [-0.55, 0.55]) {
    const bx = p.x - Math.sin(p.yaw) * 2.4 - Math.cos(p.yaw) * side, bz = p.z - Math.cos(p.yaw) * 2.4 + Math.sin(p.yaw) * side;
    flames.emit(bx, 0.5, bz, -Math.sin(p.yaw) * 8 + p.vx, (Math.random() - 0.3), -Math.cos(p.yaw) * 8 + p.vz, 0.14, Math.random() > 0.4 ? 0x4fb4ff : 0xff8a30);
  }
  if (Math.abs(p.side) > 6 || (controls.drift && Math.abs(p.forward) > 14)) {
    if (Math.random() < 0.6) smoke.emit(p.x - Math.sin(p.yaw) * 1.5 + Math.random() - 0.5, 0.25, p.z - Math.cos(p.yaw) * 1.5 + Math.random() - 0.5, Math.random() - 0.5, 0.2, Math.random() - 0.5, 0.9, 0x8e96ac);
    if (playing && Math.abs(p.side) > 6) game.score += Math.abs(p.side) * dt * 3;
  }

  const hit = collideWorld(p, city);
  if (hit > 5) {
    damage((hit - 5) * 0.45);
    crashSound(hit);
    for (let i = 0; i < hit; i++) sparks.emit(p.x + Math.sin(p.yaw) * 2, 0.7, p.z + Math.cos(p.yaw) * 2, (Math.random() - 0.5) * 12, Math.random() * 6, (Math.random() - 0.5) * 12, 0.5, 0xffb347);
  }

  // police
  const level = game.level;
  for (const cop of police) {
    const car = cop.car;
    const distance = Math.hypot(car.x - p.x, car.z - p.z);
    const controls = chase(cop, dt);
    const catchUp = distance > 60 ? 1.18 : 1;
    drive(car, controls, { top: (30 + level * 3) * catchUp, power: (15 + level * 1.6) * catchUp, grip: 9 }, dt);
    const wall = collideWorld(car, city);
    if (wall > 12 && distance < 80) { cop.hp -= wall; crashSound(wall * 0.4, clamp((car.x - p.x) / 30, -1, 1)); }
    const bump = collideCars(p, car, 1.15, 1);
    if (bump > 3 && playing) {
      damage((bump - 3) * 0.38 * (cop.car.dead ? 0.4 : 1));
      cop.hp -= bump * 2.6;
      game.heat += 1.5;
      crashSound(bump);
      for (let i = 0; i < 12; i++) sparks.emit((p.x + car.x) / 2, 0.9, (p.z + car.z) / 2, (Math.random() - 0.5) * 14, Math.random() * 7, (Math.random() - 0.5) * 14, 0.45, 0xffd27a);
    }
    for (const other of police) if (other !== cop) collideCars(car, other.car);
    if (cop.hp <= 0 && !car.dead) {
      car.dead = true; game.wrecked++;
      if (playing) { game.score += 750; popup(`${t('STREIFE ERLEDIGT', 'COP CAR OUT')}  +750`); chime([523, 784, 1047]); }
    }
    if (car.dead && Math.random() < 0.25) smoke.emit(car.x + Math.sin(car.yaw) * 1.6, 1.2, car.z + Math.cos(car.yaw) * 1.6, 0, 1.4, 0, 1.6, 0x555b6b);
  }
  for (const cop of [...police]) if (Math.hypot(cop.car.x - p.x, cop.car.z - p.z) > (cop.car.dead ? 110 : 220)) remove(police, cop);

  // traffic keeps to its lane and brakes for whatever is ahead
  for (const other of traffic) {
    const car = other.car;
    if (other.loose > 0) {
      other.loose -= dt;
      drive(car, { gas: 0, brake: 0, steer: 0, drift: true }, { top: 20, power: 0, grip: 3 }, dt);
    } else {
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const blocked = [p, ...police.map(c => c.car), ...traffic.map(o => o.car)].some(o => {
        if (o === car) return false;
        const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * fx + dz * fz;
        return ahead > 0 && ahead < 11 && Math.abs(dx * fz - dz * fx) < 2.4;
      });
      car.yaw += angleDiff(other.home, car.yaw) * Math.min(1, dt * 2);
      drive(car, { gas: !blocked && car.forward < other.speed ? 0.5 : 0, brake: blocked && car.forward > 0.5 ? 0.7 : 0, steer: 0, drift: false }, { top: 30, power: 14, grip: 10 }, dt);
    }
    if (collideWorld(car, city) > 4) other.loose = Math.max(other.loose, 1);
    const bump = collideCars(p, car, 1.15, 0.9);
    if (bump > 2) { other.loose = 2.5; if (bump > 4 && playing) { damage((bump - 4) * 0.3); crashSound(bump); other.missed = true; game.heat += 1; } }
    for (const cop of police) if (collideCars(cop.car, car) > 3) other.loose = 2;
    const distance = Math.hypot(car.x - p.x, car.z - p.z);
    if (playing && !other.missed && distance < 3.9 && Math.abs(p.forward - car.forward) > 16) {
      other.missed = true; game.near++; game.score += 150; game.nitro = Math.min(100, game.nitro + 8);
      popup(`${t('KNAPP!', 'NEAR MISS!')}  +150`);
      audio.burst({ length: 0.35, gain: 0.22, freq: 400, to: 2600, type: 'bandpass', q: 1.5 });
    }
    if (distance > 230) { other.gone = true; }
  }
  for (const other of [...traffic]) if (other.gone) { remove(traffic, other); addTraffic(); }

  for (const item of [...pickups]) {
    const d = Math.hypot(item.group.position.x - p.x, item.group.position.z - p.z);
    if (d < 3.2 && playing) {
      if (item.kind === 'repair') { game.hp = Math.min(100, game.hp + 40); popup(t('REPARIERT', 'REPAIRED')); } else { game.nitro = 100; popup('NITRO!'); }
      game.score += 100; chime([784, 1047, 1319], 0.06);
      remove(pickups, item); addPickup();
    } else if (d > 240) { remove(pickups, item); addPickup(); }
  }

  if (!playing) { game.over += dt; if (p.dead && Math.random() < 0.5) smoke.emit(p.x + Math.sin(p.yaw) * 1.5, 1.1, p.z + Math.cos(p.yaw) * 1.5, 0, 1.6, 0, 1.8, 0x3a3f4d); return; }

  game.time += dt;
  game.score += dt * 12 * game.level;
  game.heat += dt;
  const level2 = clamp(1 + Math.floor(game.heat / 28), 1, 5);
  if (level2 > game.level) { game.level = level2; popup(`${t('FAHNDUNGSSTUFE', 'WANTED LEVEL')} ${level2}`); audio.tone(300, { length: 0.7, type: 'sawtooth', gain: 0.12, to: 900 }); }
  // new patrols
  game.spawn -= dt;
  const active = police.filter(c => !c.car.dead && !c.parked).length;
  if (game.spawn <= 0 && active < COPS[game.level]) {
    const spot = streetSpot(85, 140, 0.35);
    addPolice(spot.x, spot.z, Math.atan2(p.x - spot.x, p.z - spot.z));
    game.spawn = 4;
  }
  game.block -= dt;
  if (game.level >= 3 && game.block <= 0 && Math.hypot(p.vx, p.vz) > 12) { roadblock(); game.block = 24 - game.level * 2; }
  setHeli(game.level >= 4);
  // shaking them off cools the heat
  const closest = police.reduce((m, c) => c.car.dead ? m : Math.min(m, Math.hypot(c.car.x - p.x, c.car.z - p.z)), 1e9);
  game.calm = closest > 95 ? game.calm + dt : 0;
  if (game.calm > 5) {
    game.calm = 0; game.spawn = 6;
    game.score += 1000;
    game.heat = Math.max(0, (game.level - 2) * 28);
    game.level = Math.max(1, game.level - 1);
    popup(`${t('ABGEHÄNGT!', 'SHOOK THEM OFF!')}  +1000`); chime([523, 659, 784, 1047], 0.1, 0.16);
  }
  // caught: standing still with a patrol car next to you
  const slow = Math.hypot(p.vx, p.vz) < 4.5;
  game.bust = clamp(game.bust + (slow && closest < 7.5 ? dt / 2.4 : -dt / 1.2));
  if (game.bust >= 1) end('busted');
}

// ---------- picture ----------
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const camPos = new THREE.Vector3(4, 8, -10), camLook = new THREE.Vector3();
let camYaw = 0, now = 0;
const VIEWS = [[9.5, 4.1, 5], [15, 8.5, 6], [7, 36, 6]];
function draw(dt) {
  const p = player.car, speed = Math.hypot(p.vx, p.vz);
  player.view.pose(p, dt);
  for (const cop of police) { cop.view.pose(cop.car, dt); cop.view.bar(now + cop.phase, !cop.car.dead && game.mode !== 'menu'); }
  for (const other of traffic) other.view.pose(other.car, dt);
  for (const item of pickups) { item.group.rotation.y += dt * 2.2; item.group.position.y = 1.4 + Math.sin(now * 3) * 0.2; }

  // the two nearest patrols light up their surroundings
  const near = police.filter(c => !c.car.dead).sort((a, b) => Math.hypot(a.car.x - p.x, a.car.z - p.z) - Math.hypot(b.car.x - p.x, b.car.z - p.z));
  lamps.forEach((light, i) => {
    const cop = near[i];
    if (!cop || game.mode === 'menu') { light.intensity = 0; return; }
    const phase = Math.floor((now + cop.phase) * 7) % 2;
    light.color.set(phase ? 0xff2818 : 0x2050ff); light.intensity = 45;
    light.position.set(cop.car.x, 2.6, cop.car.z);
  });
  headlight.position.set(p.x + Math.sin(p.yaw) * 2, 1.2, p.z + Math.cos(p.yaw) * 2);
  headlight.target.position.set(p.x + Math.sin(p.yaw) * 20, 0, p.z + Math.cos(p.yaw) * 20);

  if (heliOn) {
    const tx = p.x + Math.sin(now * 0.31) * 22, tz = p.z + Math.cos(now * 0.31) * 22;
    heliState.x = damp(heliState.x, tx, 0.9, dt); heliState.z = damp(heliState.z, tz, 0.9, dt);
    heli.update(dt, heliState.x, 27 + Math.sin(now * 1.3), heliState.z, p.x + p.vx * 0.2 + Math.sin(now * 2) * 2, p.z + p.vz * 0.2 + Math.cos(now * 1.7) * 2);
  }

  // camera
  if (game.mode === 'menu') {
    const a = now * 0.18 + 0.7;
    camPos.set(p.x + Math.sin(a) * 7.5, 2.2, p.z + Math.cos(a) * 7.5);
    camLook.set(p.x, 0.8, p.z);
    camYaw = p.yaw;
  } else {
    const [back, up, ahead] = VIEWS[game.cam];
    // follow the way the car is going, so a drift is seen from the side
    const heading = p.forward > 6 ? p.yaw + angleDiff(Math.atan2(p.vx, p.vz), p.yaw) * 0.5 : p.yaw;
    camYaw += angleDiff(heading, camYaw) * Math.min(1, dt * 4.2);
    let reach = 1;
    if (game.cam < 2) while (reach > 0.3 && city.solid(p.x - Math.sin(camYaw) * back * reach, p.z - Math.cos(camYaw) * back * reach, 0.6)) reach -= 0.1;
    camPos.x = damp(camPos.x, p.x - Math.sin(camYaw) * back * reach, 12, dt);
    camPos.z = damp(camPos.z, p.z - Math.cos(camYaw) * back * reach, 12, dt);
    camPos.y = damp(camPos.y, up + (1 - reach) * 4, 4, dt);
    camLook.set(p.x + Math.sin(camYaw) * ahead, 1.3, p.z + Math.cos(camYaw) * ahead);
  }
  camera.position.copy(camPos);
  game.shake = Math.max(0, game.shake - dt * 2.4);
  const jitter = game.shake * 0.5 + (speed > 38 ? (speed - 38) * 0.002 : 0);
  camera.position.x += (Math.random() - 0.5) * jitter; camera.position.y += (Math.random() - 0.5) * jitter;
  camera.lookAt(camLook);
  const fov = (camera.aspect < 0.8 ? 78 : 58) + clamp((speed - 15) / 40) * 22;
  camera.fov = damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix();

  moon.position.set(p.x - 40, 90, p.z + 55); moon.target.position.set(p.x, 0, p.z);
  sky.position.set(camera.position.x, 0, camera.position.z);

  const at = rain.geometry.attributes.position.array;
  rainAt.forEach((d, i) => {
    d[1] -= 32 * dt; if (d[1] < 0) { d[1] += 24; d[0] = Math.random() * 60 - 30; d[2] = Math.random() * 60 - 30; }
    const x = camLook.x + d[0], z = camLook.z + d[2];
    at.set([x, d[1], z, x + 0.12 + p.vx * 0.006, d[1] + 0.9, z + p.vz * 0.006], i * 6);
  });
  rain.geometry.attributes.position.needsUpdate = true;
  sparks.update(dt); smoke.update(dt); flames.update(dt);
}

function sound() {
  const p = player.car, playing = game.mode === 'play';
  const speed = Math.abs(p.forward);
  const gear = Math.min(4, Math.floor(speed / 11)), rpm = clamp((speed - gear * 11) / 11, 0, 1.2);
  const pitch = 48 + rpm * 78 + gear * 9;
  const running = playing && !p.dead;
  engine.set({ gain: running ? 0.1 + rpm * 0.05 : 0, pitch, freq: 320 + rpm * 900 });
  rumble.set({ gain: running ? 0.07 : 0, pitch: pitch / 2, freq: 220 });
  road.set({ gain: playing ? clamp(speed / 45) * 0.28 : 0.04, freq: 300 + speed * 24 });
  screech.set({ gain: playing && (Math.abs(p.side) > 5 || (p.braking && speed > 18)) ? 0.24 : 0, freq: 1500 + Math.abs(p.side) * 30 });
  const near = police.filter(c => !c.car.dead && !c.parked).sort((a, b) => Math.hypot(a.car.x - p.x, a.car.z - p.z) - Math.hypot(b.car.x - p.x, b.car.z - p.z));
  sirens.forEach((siren, i) => {
    const cop = near[i];
    if (!cop || !playing || game.over) return siren.set({ gain: 0 });
    const dx = cop.car.x - p.x, dz = cop.car.z - p.z, d = Math.hypot(dx, dz);
    const wave = i ? (Math.floor(now * 3.2) % 2 ? 940 : 700) : 620 + (Math.sin(now * 3.4) + 1) * 230;
    siren.set({ gain: 0.085 * clamp(1 - d / 150) ** 2, pitch: wave, freq: 700 + 2000 * clamp(1 - d / 100), pan: clamp((-dx * Math.cos(camYaw) + dz * Math.sin(camYaw)) / (d + 6), -1, 1) });
  });
  chopper.set({ gain: heliOn && playing ? 0.12 + Math.sin(now * 68) * 0.1 : 0, freq: 380 });
  if (playing) music(game.level);
}

const map = $('map').getContext('2d');
function minimap() {
  const p = player.car, size = 200, scale = 0.72;
  map.clearRect(0, 0, size, size);
  map.save();
  map.translate(size / 2, size / 2 + 22);
  map.rotate(p.yaw + Math.PI);
  const spot = (x, z) => [(x - p.x) * scale, (z - p.z) * scale];
  map.strokeStyle = 'rgba(150,170,230,.42)'; map.lineWidth = 2 * 8 * scale;
  for (let k = -3; k <= 3; k++) {
    const x = roadNear(p.x) + k * BLOCK, z = roadNear(p.z) + k * BLOCK;
    map.beginPath(); map.moveTo(...spot(x, p.z - 320)); map.lineTo(...spot(x, p.z + 320)); map.moveTo(...spot(p.x - 320, z)); map.lineTo(...spot(p.x + 320, z)); map.stroke();
  }
  const dot = (x, z, color, r) => {
    let [a, b] = spot(x, z);
    const d = Math.hypot(a, b);
    if (d > 82) { a *= 82 / d; b *= 82 / d; }
    map.fillStyle = color; map.beginPath(); map.arc(a, b, r, 0, 7); map.fill();
  };
  for (const item of pickups) dot(item.group.position.x, item.group.position.z, item.kind === 'repair' ? '#35e07a' : '#36c8ff', 4.5);
  for (const cop of police) if (!cop.car.dead) dot(cop.car.x, cop.car.z, Math.floor((now + cop.phase) * 4) % 2 ? '#ff3b30' : '#3d7bff', 6);
  if (heliOn) dot(heliState.x, heliState.z, '#ffffff', 5);
  map.restore();
  map.fillStyle = '#ff7a1f'; map.beginPath(); map.moveTo(100, 110); map.lineTo(109, 134); map.lineTo(100, 128); map.lineTo(91, 134); map.fill();
}

function hud() {
  $('speed').textContent = Math.round(Math.hypot(player.car.vx, player.car.vz) * 3.6);
  $('time').textContent = clock(game.time);
  $('score').textContent = Math.round(game.score).toLocaleString();
  $('stars').innerHTML = '★'.repeat(game.level) + `<i>${'★'.repeat(5 - game.level)}</i>`;
  $('hp').style.width = `${game.hp}%`;
  $('hp').classList.toggle('low', game.hp < 30);
  $('boost').style.width = `${game.nitro}%`;
  $('bust').hidden = game.bust <= 0.02;
  $('bustBar').style.width = `${game.bust * 100}%`;
  $('cool').textContent = game.calm > 0.5 ? `${t('Außer Sicht', 'Out of sight')} ${Math.ceil(5 - game.calm)}` : '';
  minimap();
}

// ---------- screens ----------
function show(name) {
  for (const id of ['menu', 'end', 'pause']) $(id).hidden = id !== name;
  $('hud').hidden = Boolean(name);
  game.mode = name === null ? 'play' : name;
  document.body.classList.toggle('playing', name === null);
  audio.hold(name === 'pause');
}
function start() { reset(); camYaw = 0; camPos.set(player.car.x, 5, player.car.z - 12); show(null); popup(t('HAU AB!', 'RUN!')); chime([440, 880], 0.1); }
$('start').onclick = start;
$('again').onclick = start;
$('restart').onclick = start;
$('resume').onclick = () => show(null);
$('pauseButton').onclick = () => show('pause');
$('camButton').onclick = () => { game.cam = (game.cam + 1) % 3; };
for (const id of ['soundButton', 'menuSound']) $(id).onclick = () => { const muted = audio.toggle(); for (const b of ['soundButton', 'menuSound']) $(b).textContent = muted ? '🔇' : '🔊'; };
if (audio.muted) $('soundButton').textContent = $('menuSound').textContent = '🔇';
$('fullButton').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)?.call(document.documentElement)?.catch?.(() => {}); };
if (input.touch) $('tiltButton').hidden = false;
$('tiltButton').onclick = async () => {
  const on = $('tiltButton').getAttribute('aria-pressed') !== 'true';
  const works = await input.setTilt(on);
  $('tiltButton').setAttribute('aria-pressed', String(on && works));
  if (on && !works) $('tiltButton').textContent = t('Neigen geht hier nicht', 'Tilt is not available here');
};
addEventListener('visibilitychange', () => { if (document.hidden && game.mode === 'play') show('pause'); });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth / (phone ? 3 : 2), innerHeight / (phone ? 3 : 2));
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

reset();
resize();
if (store.best) $('menuBest').textContent = `${t('Dein Rekord', 'Your record')}: ${store.best.toLocaleString()}`;
show('menu');

let last = performance.now(), slow = 0;
function frame(time) {
  const real = (time - last) / 1000, dt = clamp(real, 0.001, 0.05);
  last = time;
  const keys = input.read();
  if (keys.pause && (game.mode === 'play' || game.mode === 'pause')) show(game.mode === 'play' ? 'pause' : null);
  if (game.mode === 'menu' && keys.jump) start();
  if (game.mode !== 'pause') {
    now += dt;
    if (keys.camera) game.cam = (game.cam + 1) % 3;
    if (keys.reset && game.mode === 'play' && !game.over) {
      const p = player.car;
      Object.assign(p, newCar(roadNear(p.x), p.z, Math.cos(p.yaw) >= 0 ? 0 : Math.PI));
    }
    if (game.mode === 'play') for (let i = 0; i < 2; i++) step(dt / 2, keys);
    city.update(player.car.x, player.car.z, 1);
    draw(dt);
    sound();
    hud();
  }
  composer.render();
  // a weak device gets the plain picture
  slow = real > 0.04 && real < 0.5 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 90 && bloom.enabled) bloom.enabled = false;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for tests: run the game without the clock, so that a hidden tab shows the right place
window.__game = {
  game, player, police, traffic, start, show, step,
  frames(n = 40) {
    while (!city.update(player.car.x, player.car.z, 8)) { /* all blocks */ }
    for (let i = 0; i < n; i++) { now += 0.05; draw(0.05); }
    hud(); composer.render();
  },
};
