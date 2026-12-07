// Summit Line: downhill mountain biking on seven trails, with real riding physics.
import * as THREE from 'three';
import { safeRenderer, reportGameFailure, installGameDiagnostics, markGameReady } from '../shared/safariCompat.js';

import { createAudio } from '../shared/audio.js';
import { createInput } from '../shared/input.js';
import { clamp, damp, angleDiff, particles } from '../shared/util.js';
import { TRACKS, makeTerrain } from './tracks.js';
import { createRider, stepRider, SAG } from './physics.js';
import { createWorld, createSky } from './world.js';
import { createBike } from './bike.js';
import { createSettings } from '../shared/settings.js';
import { icon, fillIcons } from '../shared/icons.js';
import { BIKES, LEVELS, bikeOf, levelOf, kitFor, stats } from './garage.js';

const de = (navigator.language || '').toLowerCase().startsWith('de');
const t = (german, english) => (de ? german : english);
const $ = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-de]')) node.innerHTML = de ? node.dataset.de : node.dataset.en;

installGameDiagnostics();
const phone = matchMedia('(pointer: coarse)').matches;
const renderer = safeRenderer(THREE, { antialias: !phone, powerPreference: 'default' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1 : 1.5)); // Safari test: conservative pixel budget
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1500);
const env = new THREE.Scene();
env.background = new THREE.Color(0xbcd6f5);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
bulb.position.set(-8, 10, 9); env.add(bulb);
// Safari test: environment lighting is optional; dispose temporary GPU resources.
let pmrem, environmentTarget;
try { pmrem = new THREE.PMREMGenerator(renderer); environmentTarget = pmrem.fromScene(env, 0.04); scene.environment = environmentTarget.texture; }
catch (error) { console.warn('[Safari test] Environment map unavailable', error); scene.environment = null; }
finally { pmrem?.dispose(); }
addEventListener('pagehide', event => { if (!event.persisted) environmentTarget?.dispose(); });
const hemi = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(phone ? 512 : 2048, phone ? 512 : 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
const headlight = new THREE.SpotLight(0xfff2d6, 0, 70, 0.52, 0.6, 1.1);
scene.add(hemi, sun, sun.target, headlight, headlight.target);

let bike = createBike();
const bikePivot = new THREE.Group();   // position, heading, pitch and lean of bike and rider
bikePivot.rotation.order = 'YXZ';
bikePivot.add(bike.root);
scene.add(bikePivot);
// the ghost of the fastest run
const ghost = createBike();
const mist = new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.26, depthWrite: false });
ghost.root.traverse(o => { if (o.isMesh) { o.material = mist; o.castShadow = false; } });
const ghostPivot = new THREE.Group();
ghostPivot.rotation.order = 'YXZ';
ghostPivot.add(ghost.root);
ghostPivot.visible = false;
scene.add(ghostPivot);

const dust = particles(260, { size: 0.55, gravity: -1.2, drag: 2.2 });
const confetti = particles(500, { size: 0.28, gravity: -3, drag: 1.2 });
const WEATHER = {
  snow: { pool: particles(260, { size: 0.12, gravity: -0.4, drag: 0.4 }), rate: 0.9, colors: [0xffffff], velocity: [-0.6, -0.5, 0.2], life: 3 },
  leaves: { pool: particles(160, { size: 0.2, gravity: -0.5, drag: 0.7 }), rate: 0.35, colors: [0xe8852a, 0xd2492a, 0xf0b93a], velocity: [-1, -0.6, 0.3], life: 4 },
  dust: { pool: particles(120, { size: 0.35, gravity: -0.05, drag: 0.1 }), rate: 0.25, colors: [0xf0c090], velocity: [-2.4, 0, 0.3], life: 3 },
  embers: { pool: particles(180, { size: 0.16, gravity: 0.25, drag: 0.2, color: '255,150,60', additive: true }), rate: 0.5, colors: [0xff7a22, 0xffb040, 0xff4a12], velocity: [-0.5, 0.7, 0], life: 4 },
  fireflies: { pool: particles(120, { size: 0.2, gravity: 0, drag: 0.05, color: '220,255,140', additive: true }), rate: 0.3, colors: [0xd8ff80], velocity: [0, 0.05, 0], life: 4, low: true },
};
scene.add(dust.points, confetti.points, ...Object.values(WEATHER).map(w => w.pool.points));

const audio = createAudio();
const wind = audio.loop({ filter: 'lowpass', freq: 300 });
const tyre = audio.loop({ filter: 'bandpass', freq: 400, q: 0.7 });
const ambience = audio.loop({ filter: 'bandpass', freq: 500, q: 0.5 });
const input = createInput({
  buttons: [
    { key: 'up', text: t('TRETEN', 'PEDAL'), label: t('Treten', 'Pedal') },
    { key: 'down', text: t('BREMSE', 'BRAKE'), label: t('Bremsen', 'Brake') },
    { key: 'jump', text: t('SPRUNG', 'HOP'), label: t('Springen: halten und loslassen', 'Hop: hold and release') },
    { key: 'boost', text: 'SPRINT TRICK', label: t('Sprint am Boden, Trick in der Luft', 'Sprint on the ground, trick in the air') },
  ],
});

const memory = {};
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)) ?? memory[key] ?? null; } catch { return memory[key] ?? null; } },
  set(key, value) { memory[key] = value; try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* no storage */ } },
};

const settings = createSettings('summit-settings', [
  { key: 'shake', group: t('Bild', 'Picture'), label: t('Kamerawackeln', 'Camera shake'), type: 'switch', value: true },
  { key: 'shadows', group: t('Bild', 'Picture'), label: t('Schatten', 'Shadows'), type: 'switch', value: !phone },
  { key: 'dust', group: t('Bild', 'Picture'), label: t('Staub und Partikel', 'Dust and particles'), type: 'choice', options: [[0.4, t('Wenig', 'Few')], [1, 'Normal'], [1.6, t('Viel', 'Many')]], value: 1 },
  { key: 'units', group: t('Anzeige', 'Display'), label: t('Tempo in', 'Speed in'), type: 'choice', options: [['kmh', 'km/h'], ['mph', 'mph']], value: 'kmh' },
  { key: 'volume', group: t('Ton', 'Sound'), label: t('Lautstärke', 'Volume'), type: 'range', min: 0, max: 100, step: 5, value: 100, format: v => `${v}%` },
], (key, value) => { if (key === 'shadows') applyShadows(); if (key === 'volume') audio.volume = value / 100; });
function applyShadows() { sun.castShadow = settings.values.shadows; renderer.shadowMap.enabled = settings.values.shadows; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }

const state = { mode: 'menu', track: store.get('track') || 0, time: 0, score: 0, gate: 0, finished: false, crashTime: 0, cam: 0, tick: 0, chirp: 1, sample: 0 };
if (!TRACKS[state.track]) state.track = 0;
let terrain, world, sky, rider, info, record = [], ghostRun = null;
const crash = { vel: new THREE.Vector3() };

const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const medalOf = (track, time) => (time <= track.medals[0] ? 'gold' : time <= track.medals[1] ? 'silver' : time <= track.medals[2] ? 'bronze' : '');
const medalIcon = (kind, size = 16) => (kind ? `<span class="m ${kind}">${icon('trophy', size)}</span>` : '');
const wallet = { get cash() { return store.get('cash') ?? 0; }, set cash(v) { store.set('cash', Math.max(0, Math.round(v))); } };
const garage = { get owned() { return store.get('owned') ?? ['rookie']; }, get bike() { const id = store.get('bike'); return this.owned.includes(id) ? id : 'rookie'; }, get level() { return store.get('level') ?? 'normal'; } };
function setBike(id) {
  const wasVisible = bike.root.parent === bikePivot;
  if (wasVisible) bikePivot.remove(bike.root);
  bike = createBike(bikeOf(id).colors);
  bikePivot.add(bike.root);
  bike.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
}
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3(), euler = new THREE.Euler(), forward = new THREE.Vector3();
let camHeading = 0;
let worldReady = false, pendingStart = false; // Safari test: spread terrain work across frames

function loadTrack(index) {
  if (info === TRACKS[index]) return;
  world?.destroy(); sky?.destroy();
  info = TRACKS[index];
  state.track = index;
  store.set('track', index);
  terrain = makeTerrain(info);
  const theme = info.sky;
  sky = createSky(scene, theme, info.night);
  world = createWorld(scene, terrain, { detail: phone ? 0.65 : 1, words: { start: 'START', finish: t('ZIEL', 'FINISH'), gate: 'CHECK' } });
  hemi.color.set(theme.skyLight); hemi.groundColor.set(theme.groundLight); hemi.intensity = theme.ambient;
  sun.color.set(theme.sun); sun.intensity = theme.sunPower;
  scene.environmentIntensity = info.night ? 0.12 : 0.35;
  renderer.toneMappingExposure = theme.exposure;
  headlight.intensity = info.night ? 260 : 0;
  for (const w of Object.values(WEATHER)) w.pool.points.visible = false;
  if (info.weather) WEATHER[info.weather].pool.points.visible = true;
  $('marks').innerHTML = info.gates.map(z => `<i style="left:${z / info.length * 100}%"></i>`).join('');
  reset();
  pendingStart = false;
  worldReady = world.update(rider.x, rider.z, 4);
  camPos.set(rider.x + 4, rider.y + 2, rider.z + 4); camLook.set(rider.x, rider.y, rider.z);
}

function place(z, speed) {
  rider = createRider(terrain, z, kitFor(garage.bike, garage.level));
  rider.speed = speed;
  camHeading = rider.yaw;
  state.crashTime = 0;
  bike.rider.position.set(0, 0, 0); bike.rider.rotation.set(0, 0, 0); bike.root.rotation.set(0, 0, 0); bike.root.position.set(0, 0, 0);
}

function reset() {
  Object.assign(state, { time: 0, score: 0, gate: 0, finished: false, sample: 0 });
  place(-2, 0);
  record = [];
  ghostRun = store.get(`ghost-${info.id}`);
}

/** A place to stand again after a fall: not on a ramp and not right before a log. */
function safeSpot(z) {
  let at = z - 8;
  for (let i = 0; i < 8; i++) {
    const near = info.jumps.find(j => at > j - 20 && at < j + 3) ?? info.logs.find(l => at > l - 12 && at < l + 1);
    if (near === undefined) break;
    at = near - 22;
  }
  return Math.max(-2, at);
}

let popupTimer;
function popup(text) {
  const el = $('popup');
  el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(popupTimer); popupTimer = setTimeout(() => el.classList.remove('show'), 1750);
}
const chime = (notes, gap = 0.09, gain = 0.12) => notes.forEach((f, i) => audio.tone(f, { delay: i * gap, length: 0.35, type: 'triangle', gain }));
const puff = (x, y, z, n, spread, up, color) => { for (let i = 0; i < n; i++) dust.emit(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), (Math.random() - 0.5) * spread, Math.random() * up, (Math.random() - 0.5) * spread, 1, color); };
const award = (points, text) => { state.score += points; popup(`${text}  +${points}`); };

const REASONS = {
  bars: ['Über den Lenker!', 'Over the bars!'], loop: ['Nach hinten gekippt!', 'Looped out!'], hard: ['Zu hart!', 'Too hard!'],
  angle: ['Schiefe Landung!', 'Bad landing!'], slide: ['Weggerutscht!', 'Washed out!'], log: ['Baumstamm! Vorher springen.', 'Log! Hop before it.'], tree: ['Autsch!', 'Ouch!'],
};
function startCrash(reason) {
  if (state.crashTime > 0) return;
  state.crashTime = 0.001;
  rider.crashed = true;
  crash.vel.set(Math.sin(rider.course) * rider.speed * 0.55, 3.4, Math.cos(rider.course) * rider.speed * 0.55);
  // the rider is thrown, hits the ground, bounces, rolls and lies still
  const over = reason === 'bars' ? 1 : reason === 'loop' ? -1 : Math.random() < 0.5 ? 1 : -1;
  crash.rag = { f: 0, h: 0, vf: clamp(rider.speed * 0.62, 2, 17), vh: 2.6 + clamp(rider.speed * 0.14, 0, 4), spin: over * (5 + clamp(rider.speed * 0.45, 0, 11)), rz: 0, ry: 0, ryv: (Math.random() - 0.5) * 6, bounces: 0 };
  audio.burst({ length: 0.5, gain: 0.7, freq: 900, to: 120 });
  audio.tone(110, { length: 0.35, gain: 0.45, to: 40 });
  audio.burst({ delay: 0.18, length: 0.25, gain: 0.35, freq: 2500, type: 'bandpass' });
  popup(t(...REASONS[reason]));
  rider.speed *= 0.5;
  puff(rider.x, terrain.height(rider.x, rider.z) + 0.3, rider.z, 30, 6, 3, rider.surface.dust);
}

function handle(event) {
  const floor = () => terrain.height(rider.x, rider.z);
  if (event.type === 'crash') return startCrash(event.reason);
  if (event.type === 'hop') audio.burst({ length: 0.12, gain: 0.16, freq: 1200, type: 'bandpass' });
  if (event.type === 'bump') { audio.tone(90, { length: 0.12, gain: 0.25, to: 50 }); puff(rider.x, floor() + 0.3, rider.z, 8, 3, 2, 0xb98d62); }
  if (event.type === 'land') {
    if (event.impact > 2) {
      audio.tone(85, { length: 0.18, gain: clamp(event.impact / 20, 0.1, 0.45), to: 45 });
      audio.burst({ length: 0.2, gain: clamp(event.impact / 26, 0.08, 0.4), freq: 700 });
      puff(rider.x, floor() + 0.15, rider.z, Math.min(30, Math.round(event.impact * 4)), 4, 1.6, rider.surface.dust);
    }
    if (rider.crashed) return;
    const names = [];
    let points = Math.round(Math.max(0, event.air - 0.4) * 140);
    if (event.flips) { names.push(`${Math.abs(event.flips) > 1 ? `${Math.abs(event.flips)}× ` : ''}${event.flips < 0 ? t('FRONTFLIP', 'FRONT FLIP') : t('BACKFLIP', 'BACK FLIP')}`); points += Math.abs(event.flips) * 600; }
    if (event.spins) { names.push(`${event.spins * 360}°`); points += event.spins * 400; }
    if (event.trick > 0.45) { names.push('NO-HANDER'); points += Math.round(event.trick * 220); }
    if (points > 40) {
      const clean = event.impact < 4.5;
      award(clean ? Math.round(points * 1.25) : points, `${clean ? `${t('SAUBER', 'CLEAN')} ` : ''}${names.join(' + ') || t('FLUG', 'AIR')}`);
      chime([523, 659, 784, 1047].slice(0, 2 + Math.min(2, names.length)), 0.07, 0.09);
    }
  }
  if (event.type === 'wheelie') { award(Math.round(event.seconds * 160), `${t('HINTERRAD', 'MANUAL')} ${event.seconds.toFixed(1)} s`); chime([440, 554], 0.07, 0.07); }
  if (event.type === 'stoppie') { award(Math.round(event.seconds * 260), t('VORDERRAD', 'STOPPIE')); chime([440, 660], 0.07, 0.07); }
  if (event.type === 'drift') award(Math.round(event.seconds * 120), 'DRIFT');
}

const STILL = { steer: 0, up: 0, down: 0, front: 0, lean: 0, jumpHeld: false, boost: false };
function controls(keys) {
  const trick = keys.boost && rider.air;
  return {
    steer: keys.steer, pedal: keys.up, brake: keys.down, front: keys.front,
    // while doing a trick, pedal and brake also tip the bike
    lean: trick && !keys.lean ? (keys.up ? 1 : keys.down ? -1 : 0) : keys.lean,
    hop: keys.jumpHeld, trick, sprint: keys.boost,
  };
}

function step(dt, keys) {
  if (!state.finished) state.time += dt;
  if (state.crashTime > 0) return stepCrash(dt, keys);
  for (const event of stepRider(rider, controls(keys), terrain, dt)) handle(event);
  if (rider.crashed) return;

  // trees, rocks, houses
  for (const o of world.near(rider.x, rider.z)) {
    const dx = rider.x - o.x, dz = rider.z - o.z, d = Math.hypot(dx, dz), min = o.r + 0.32;
    if (d >= min || (o.top && rider.y - 0.7 > o.top)) continue;
    const head = -(dx * Math.sin(rider.course) + dz * Math.cos(rider.course)) / (d || 1);
    if (rider.speed * head > 6.5) return startCrash('tree');
    rider.x = o.x + dx / (d || 1) * min; rider.z = o.z + dz / (d || 1) * min;
    rider.speed *= 1 - clamp(head) * 0.5;
  }
  // over the edge of the cliff
  if (info.sea && rider.y < terrain.seaAt(rider.z) + 6 && rider.x < terrain.trailX(rider.z) - 20) { startCrash('hard'); state.crashTime = 2; }

  // ride log of this run for the ghost
  state.sample += dt;
  if (!state.finished && state.sample >= 0.1) {
    state.sample -= 0.1;
    record.push([rider.x, rider.y, rider.z, rider.yaw, rider.pitch, rider.roll].map(n => Math.round(n * 100) / 100));
  }
  if (!state.finished) {
    if (state.gate < info.gates.length && rider.z >= info.gates[state.gate]) {
      state.gate++;
      const bonus = Math.abs(rider.x - terrain.trailX(rider.z)) < 5 ? 250 : 0;
      state.score += bonus;
      popup(`CHECKPOINT ${state.gate}/${info.gates.length}${bonus ? `  +${bonus}` : ''}`);
      chime([659, 880, 1175], 0.08);
    }
    if (rider.z >= info.length) finish();
  }
}

function stepCrash(dt, keys) {
  state.crashTime += dt;
  rider.speed = Math.max(0, rider.speed - 9 * dt);
  rider.x += Math.sin(rider.course) * rider.speed * dt; rider.z += Math.cos(rider.course) * rider.speed * dt;
  rider.y = damp(rider.y, terrain.height(rider.x, rider.z) + 0.9, 8, dt); rider.pitch = damp(rider.pitch, 0, 6, dt); rider.air = false;
  if (state.crashTime > 2.4 || (state.crashTime > 0.9 && keys.jumpHeld)) {
    state.score = Math.max(0, state.score - 150);
    place(safeSpot(rider.z), 5);
  }
}

function finish() {
  state.finished = true;
  const key = `run-${info.id}`, old = store.get(key);
  const medal = medalOf(info, state.time);
  const level = levelOf(garage.level);
  const total = Math.round((state.score + Math.max(0, Math.round((info.medals[2] + 30 - state.time) * 25))) * level.score);
  const earned = Math.round((total / 22 + { gold: 500, silver: 300, bronze: 150, '': 40 }[medal]) * level.cash);
  wallet.cash += earned;
  const fastest = !old || state.time < old.time;
  const best = { time: fastest ? state.time : old.time, score: Math.max(total, old?.score ?? 0) };
  store.set(key, best);
  if (fastest && record.length > 20) store.set(`ghost-${info.id}`, record);
  chime([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.16);
  for (let i = 0; i < 5; i++) audio.burst({ delay: i * 0.3, length: 0.9, gain: 0.14, freq: 1500, type: 'bandpass', q: 0.4 });
  for (let i = 0; i < 420; i++) confetti.emit(rider.x + (Math.random() - 0.5) * 8, rider.y + 2 + Math.random() * 5, rider.z + 4 + Math.random() * 8, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 2.5 + Math.random() * 2, [0xff4d4d, 0xffd23f, 0x35c46a, 0x38a3ff, 0xff7ad9][i % 5]);
  popup(`${t('ZIEL!', 'FINISH!')}`);
  const time = state.time, trail = info;
  setTimeout(() => {
    if (state.mode !== 'play' || !state.finished || info !== trail) return;
    $('endTime').textContent = clock(time);
    $('endScore').textContent = total.toLocaleString();
    $('endBest').textContent = clock(best.time);
    $('endMedal').innerHTML = medal ? medalIcon(medal, 64) : icon('flag', 64);
    $('endCash').innerHTML = `${icon('cash', 16)} +${earned.toLocaleString()}`;
    $('endTitle').textContent = fastest && old ? t('Neue Bestzeit!', 'New best time!') : medal ? t('Medaille geholt', 'Medal won') : t('Unten angekommen', 'You made it down');
    const next = trail.medals.findLast(limit => time > limit);
    $('endNext').textContent = next ? `${t('Nächste Medaille unter', 'Next medal under')} ${clock(next)}` : t('Gold auf dieser Strecke.', 'Gold on this trail.');
    show('end');
  }, 2600);
}

// ---------- picture ----------
function draw(dt, keys, now) {
  const crashed = state.crashTime > 0;
  const fx = Math.sin(rider.yaw), fz = Math.cos(rider.yaw);
  // the physics knows the centre of mass; the model stands on the ground below it
  const c = Math.cos(rider.pitch), s = Math.sin(rider.pitch), back = -0.27 * rider.shift;
  const rx = back * c + 0.95 * s, ry = back * s - 0.95 * c + SAG;
  bikePivot.position.set(rider.x + fx * rx, rider.y + ry, rider.z + fz * rx);
  bikePivot.rotation.set(-rider.pitch, rider.yaw, rider.roll);

  if (crashed) {
    const k = state.crashTime;
    bike.root.rotation.z = Math.min(1.45, k * 5);
    bike.root.position.y = -Math.min(0.1, k * 0.2);
    const r = crash.rag;
    r.vh -= 14 * dt; r.h += r.vh * dt; r.f += r.vf * dt; r.rz += r.spin * dt; r.ry += r.ryv * dt; r.ryv *= 1 - Math.min(1, 1.2 * dt);
    if (r.h < 0) {
      r.h = 0;
      if (Math.abs(r.vh) > 1.6) { r.vh = -r.vh * 0.36; r.vf *= 0.72; r.spin *= 0.62; r.bounces++; audio.tone(90, { length: 0.16, gain: clamp(Math.abs(r.vh) / 6, 0.12, 0.4), to: 45 }); puff(rider.x + fx * r.f, terrain.height(rider.x, rider.z) + 0.2, rider.z + fz * r.f, 10, 3, 1.4, rider.surface.dust); }
      else { r.vh = 0; r.vf *= 1 - Math.min(1, 3.2 * dt); r.spin *= 1 - Math.min(1, 4.5 * dt); }
    }
    bike.rider.position.set(Math.min(14, r.f), Math.max(0, r.h), 0);
    bike.rider.rotation.set(0, r.ry, r.rz);
  }
  const crouch = clamp((rider.squashF + rider.squashR) / 0.17 - 0.85 + rider.preload * 0.9);
  bike.update(dt, {
    speed: rider.speed, pedal: crashed || rider.air ? 0 : keys.up * (rider.sprinting ? 1.5 : rider.speed < 15 ? 1 : 0.4),
    turn: rider.lean, crouch, shift: rider.shift, stand: state.mode === 'play' ? clamp(0.35 + rider.speed / 20) : 0.2, air: rider.air ? 1 : 0,
  });
  if (!crashed) bike.rider.position.y = rider.air && rider.trick > 0.1 ? 0.12 * Math.min(1, rider.trick * 3) : Math.sin(now * 31) * 0.006 * clamp(rider.speed / 15);

  // dust behind the rear wheel
  if (!crashed && !rider.air) {
    const hard = (keys.down || keys.front) && rider.speed > 6, slide = rider.skid > 0.2 && rider.speed > 5;
    if ((hard || slide) && Math.random() < 0.7) puff(rider.x - fx * 0.6, bikePivot.position.y + 0.1, rider.z - fz * 0.6, 1, 2.5, 1.4, rider.surface.dust);
    else if (rider.speed > 11 && Math.random() < 0.25) puff(rider.x - fx * 0.7, bikePivot.position.y + 0.1, rider.z - fz * 0.7, 1, 1, 0.8, rider.surface.dust);
  }

  // the ghost
  ghostPivot.visible = false;
  if (ghostRun && state.mode === 'play' && !state.finished) {
    const at = state.time * 10, i = Math.floor(at);
    const a = ghostRun[i], b = ghostRun[i + 1];
    if (a && b) {
      const f = at - i, v = k => a[k] + (b[k] - a[k]) * f;
      const gc = Math.cos(v(4)), gs = Math.sin(v(4)), gy = v(3);
      ghostPivot.position.set(v(0) + Math.sin(gy) * 0.95 * gs, v(1) - 0.95 * gc + SAG, v(2) + Math.cos(gy) * 0.95 * gs);
      ghostPivot.rotation.set(-v(4), gy, v(5));
      ghostPivot.visible = ghostPivot.position.distanceTo(bikePivot.position) > 2.2;
      ghost.update(dt, { speed: 8, stand: 0.6 });
    }
  }

  // camera follows the direction of travel
  const speed = rider.speed;
  camHeading += angleDiff(rider.course, camHeading) * Math.min(1, dt * 9);
  forward.set(Math.sin(camHeading), 0, Math.cos(camHeading));
  const base = bikePivot.position;
  if (state.mode === 'menu') {
    const a = now * 0.16 + 2.3;
    want.set(base.x + Math.sin(a) * 5.2, base.y + 1.9, base.z + Math.cos(a) * 5.2);
    look.set(base.x, base.y + 0.85, base.z);
  } else if (state.cam === 3) {
    want.set(base.x + forward.z * 6.5 + forward.x, base.y + 1.8, base.z - forward.x * 6.5 + forward.z);
    look.set(base.x + forward.x * 0.8, base.y + 0.8, base.z + forward.z * 0.8);
  } else {
    const views = [[5.4, 2.35, 3.2], [8.6, 4.4, 4], [-0.15, 1.72, 12]];
    const [behind, up, ahead] = views[state.cam];
    want.set(base.x - forward.x * behind, base.y + up, base.z - forward.z * behind);
    look.set(base.x + forward.x * ahead, base.y + (state.cam === 2 ? 1.25 : 0.85), base.z + forward.z * ahead);
  }
  const floor = terrain.height(want.x, want.z) + 0.9;
  if (want.y < floor) want.y = floor;
  const helmet = state.cam === 2 && state.mode === 'play';
  const stiff = helmet ? 40 : 7;
  camPos.x = damp(camPos.x, want.x, stiff, dt); camPos.y = damp(camPos.y, want.y, stiff * 0.8, dt); camPos.z = damp(camPos.z, want.z, stiff, dt);
  camLook.x = damp(camLook.x, look.x, stiff * 1.6, dt); camLook.y = damp(camLook.y, look.y, stiff * 1.6, dt); camLook.z = damp(camLook.z, look.z, stiff * 1.6, dt);
  camera.position.copy(camPos);
  const rough = !settings.values.shake || rider.air || crashed ? 0 : clamp((speed - 9) / 18) * (rider.surface.grip > 0.75 ? 0.025 : 0.06);
  camera.position.y += (Math.random() - 0.5) * rough; camera.position.x += (Math.random() - 0.5) * rough;
  camera.lookAt(camLook);
  if (helmet) camera.rotateZ(-rider.roll * 0.35);
  bike.rider.visible = !helmet || crashed;
  const fov = (camera.aspect < 0.8 ? 76 : 60) + clamp((speed - 6) / 20) * (rider.sprinting ? 20 : 16);
  camera.fov = damp(camera.fov, fov, 4, dt); camera.updateProjectionMatrix();

  sun.position.set(rider.x, rider.y, rider.z + 10).addScaledVector(sky.sunDir, 70);
  sun.target.position.set(rider.x, rider.y, rider.z + 10);
  headlight.position.set(base.x + fx * 0.45, base.y + 1.25, base.z + fz * 0.45);
  headlight.target.position.set(base.x + fx * 14, base.y - 0.6, base.z + fz * 14);
  sky.update(now, camera.position);
  world.animate(now, camera.position);

  const weather = WEATHER[info.weather];
  if (weather) {
    if ((info.weather !== 'snow' || info.ice || terrain.snowAt(rider.z) > 0.25) && Math.random() < weather.rate) {
      const x = camera.position.x + (Math.random() - 0.5) * 24 + forward.x * 10, z = camera.position.z + (Math.random() - 0.5) * 24 + forward.z * 10;
      const y = weather.low ? terrain.ground(x, z) + 0.4 + Math.random() * 2 : camera.position.y + Math.random() * 6 - (info.weather === 'embers' ? 6 : 0);
      weather.pool.emit(x, y, z, weather.velocity[0] + Math.random() - 0.5, weather.velocity[1], weather.velocity[2] + Math.random() - 0.5, weather.life, weather.colors[Math.floor(Math.random() * weather.colors.length)]);
    }
    weather.pool.update(dt);
  }
  dust.update(dt); confetti.update(dt);
}

function sound(dt, keys) {
  const playing = state.mode === 'play';
  const v = playing ? rider.speed : 0;
  wind.set({ gain: playing ? clamp(v / 26) ** 2 * 0.55 + 0.015 : 0.02, freq: 250 + v * 55 });
  const rolling = playing && !rider.air && state.crashTime === 0;
  const sliding = keys.down || rider.skid > 0.2;
  tyre.set({ gain: rolling ? clamp(v / 20) * (sliding ? 0.5 : 0.2) : 0, freq: sliding && v > 3 ? 1700 : rider.surface.grip > 0.75 ? 380 + v * 12 : 220 + v * 8 });
  const swell = Math.sin(performance.now() / 1900);
  ambience.set({ gain: info.sea ? 0.09 + swell * 0.05 : info.lava ? 0.07 : 0.012, freq: info.sea ? 520 + swell * 250 : info.lava ? 130 : 600 });
  // the freewheel clicks when coasting
  state.tick -= dt;
  if (playing && state.tick <= 0 && v > 1.5 && state.crashTime === 0) {
    if (!keys.up || rider.air) audio.burst({ length: 0.018, gain: 0.09, freq: 3400, type: 'bandpass', q: 6 });
    else audio.burst({ length: 0.04, gain: 0.035, freq: 700, type: 'bandpass', q: 3 });
    state.tick = keys.up && !rider.air ? (rider.sprinting ? 0.1 : 0.16) : clamp(0.5 / v, 0.028, 0.2);
  }
  state.chirp -= dt;
  if (state.chirp <= 0) {
    if (info.night) { for (let i = 0; i < 5; i++) audio.tone(4300, { delay: i * 0.055, length: 0.03, gain: 0.018, pan: Math.random() * 2 - 1 }); state.chirp = 0.5 + Math.random(); }
    else if (!info.lava && !info.ice) {
      const base = 2200 + Math.random() * 1800, pan = Math.random() * 2 - 1;
      for (let i = 0; i < 2 + Math.random() * 3; i++) audio.tone(base, { delay: i * 0.11, length: 0.09, gain: 0.025, to: base * (Math.random() > 0.5 ? 1.35 : 0.75), pan });
      state.chirp = 1.5 + Math.random() * 4;
    } else state.chirp = 3;
    if (info.finish === 'village' && rider.z > info.length - 150 && Math.random() < 0.4) for (const [f, d] of [[392, 0], [494, 0.5], [330, 1]]) audio.tone(f, { delay: d, length: 1.8, gain: 0.05, type: 'triangle' });
  }
}

function hud() {
  $('unit').textContent = settings.values.units === 'mph' ? 'mph' : 'km/h';
  $('speed').textContent = Math.round(rider.speed * (settings.values.units === 'mph' ? 2.237 : 3.6));
  $('time').textContent = clock(state.time);
  $('score').textContent = Math.round(state.score).toLocaleString();
  $('alt').textContent = `${Math.round(1840 + terrain.ground(rider.x, rider.z))} m`;
  $('progress').style.width = `${clamp(rider.z / info.length) * 100}%`;
  $('togo').textContent = state.finished ? t('Freie Fahrt', 'Free ride') : `${t(...info.name)} · ${Math.max(0, Math.round(info.length - rider.z))} m`;
  $('stamina').style.width = `${rider.stamina * 100}%`;
  $('power').style.width = `${rider.preload * 100}%`;
  // how far ahead of or behind the ghost
  let delta = '';
  if (ghostRun && !state.finished && rider.z > 20) {
    const i = ghostRun.findIndex(sample => sample[2] >= rider.z);
    if (i > 0) { const d = state.time - i / 10; delta = `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`; $('delta').className = d > 0 ? 'behind' : 'ahead'; }
  }
  $('delta').textContent = delta;
  const balancing = rider.wheelie > 0.25 || rider.stoppie > 0.25;
  $('balance').hidden = !balancing;
  if (balancing) $('balance').textContent = `${rider.wheelie > 0.25 ? t('HINTERRAD', 'MANUAL') : t('VORDERRAD', 'STOPPIE')} ${(rider.wheelie || rider.stoppie).toFixed(1)}`;
}

// ---------- screens ----------
/** A small side view of a trail in its own colours. */
function picture(canvas, track) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const hex = n => `#${n.toString(16).padStart(6, '0')}`;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, hex(track.sky.top)); sky.addColorStop(1, hex(track.sky.horizon));
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const peaks = (color, base, high, seed) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w + 30; x += 30) g.lineTo(x, base - Math.abs(Math.sin(x * 0.037 + seed) * Math.cos(x * 0.011 + seed * 2)) * high);
    g.lineTo(w, h); g.fill();
  };
  if (track.night) { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) g.fillRect((i * 83) % w, (i * 47) % (h / 2), 1.5, 1.5); g.beginPath(); g.arc(w * 0.78, h * 0.24, 9, 0, 7); g.fill(); }
  peaks(hex(track.sky.peaks[1]), h * 0.72, h * 0.5, 1.3);
  peaks(hex(track.sky.peaks[0]), h * 0.85, h * 0.4, 4.1);
  if (track.sea) { g.fillStyle = '#1b7da6'; g.fillRect(0, h * 0.7, w, h); }
  const shape = makeTerrain(track);
  const top = shape.base(0), bottom = shape.base(track.length);
  const line = x => h * 0.4 + (top - shape.base(x / w * track.length)) / (top - bottom) * h * 0.48;
  g.fillStyle = hex(track.snow || track.ice ? 0xe9f1ff : track.colors.grass);
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 3) g.lineTo(x, line(x));
  g.lineTo(w, h); g.fill();
  g.strokeStyle = hex(track.colors.dirt); g.lineWidth = 4; g.beginPath();
  for (let x = 0; x <= w; x += 3) g[x ? 'lineTo' : 'moveTo'](x, line(x) - 1);
  g.stroke();
  g.fillStyle = '#ff6a1f';
  for (const j of track.jumps) { const x = j / track.length * w; g.beginPath(); g.moveTo(x - 6, line(x) - 1); g.lineTo(x + 1, line(x) - 7); g.lineTo(x + 1, line(x) - 1); g.fill(); }
}

function cards() {
  $('tracks').innerHTML = TRACKS.map((track, i) => {
    const best = store.get(`run-${track.id}`);
    return `<button class="track" data-i="${i}" aria-pressed="${i === state.track}">
      <canvas width="240" height="110"></canvas>
      <span class="name">${t(...track.name)}</span>
      <span class="meta"><span class="level" aria-label="${t('Schwierigkeit', 'Difficulty')} ${track.level}/5">${'●'.repeat(track.level)}<i>${'●'.repeat(5 - track.level)}</i></span>${(track.length / 1000).toFixed(1)} km</span>
      <span class="best">${best ? `${medalIcon(medalOf(track, best.time))} ${clock(best.time)}` : t('noch offen', 'not ridden')}</span>
    </button>`;
  }).join('');
  for (const button of $('tracks').children) {
    const i = Number(button.dataset.i);
    picture(button.querySelector('canvas'), TRACKS[i]);
    button.onclick = () => choose(i);
  }
}
function choose(i) {
  loadTrack((i + TRACKS.length) % TRACKS.length);
  for (const button of $('tracks').children) button.setAttribute('aria-pressed', String(Number(button.dataset.i) === state.track));
  $('about').innerHTML = `${t(...info.text)} ${medalIcon('gold')} ${clock(info.medals[0])}`;
  const card = $('tracks').children[state.track];
  $('tracks').scrollLeft = card.offsetLeft - $('tracks').offsetLeft - ($('tracks').clientWidth - card.clientWidth) / 2;
}

function show(name) {
  for (const id of ['menu', 'end', 'pause', 'shop', 'settingsScreen']) $(id).hidden = id !== name;
  $('hud').hidden = Boolean(name);
  state.mode = name === null ? 'play' : name;
  document.body.classList.toggle('playing', name === null);
  audio.hold(name === 'pause');
}
function go() { if (!worldReady) { pendingStart = true; return; } pendingStart = false; reset(); show(null); chime([440, 660], 0.12); popup(t('LOS!', 'GO!')); }
function toMenu() { pendingStart = false; reset(); cards(); show('menu'); choose(state.track); refreshMenu(); }
function refreshMenu() {
  for (const id of ['menuCash', 'shopCash']) { const el = $(id); el.querySelector('b')?.remove(); el.insertAdjacentHTML('beforeend', `<b>${wallet.cash.toLocaleString()}</b>`); }
  $('levels').innerHTML = LEVELS.map(l => `<button type="button" data-l="${l.id}" aria-pressed="${l.id === garage.level}">${t(...l.name)}<small>x${l.score}</small></button>`).join('');
  for (const b of $('levels').children) b.onclick = () => { store.set('level', b.dataset.l); refreshMenu(); };
}
function shop() {
  refreshMenu();
  $('shopList').innerHTML = BIKES.map(b => {
    const own = garage.owned.includes(b.id), on = garage.bike === b.id, can = wallet.cash >= b.price;
    const colors = [b.colors.frame, b.colors.jersey, b.colors.accent].map(c => `<i style="background:#${c.toString(16).padStart(6, '0')}"></i>`).join('');
    const bars = stats(b.id).map(([de, en, v]) => `<div class="st"><span>${t(de, en)}</span><div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`).join('');
    const label = on ? t('Ausgewählt', 'Selected') : own ? t('Fahren', 'Ride') : `${b.price.toLocaleString()}`;
    return `<div class="bk" data-id="${b.id}" aria-pressed="${on}"><div class="swatch">${colors}</div><b>${t(...b.name)}</b><p>${t(...b.text)}${b.kit.motor ? ` ${t('(Motor)', '(motor)')}` : ''}</p>${bars}<button type="button" class="${own ? 'own' : ''}" ${on || (!own && !can) ? 'disabled' : ''}>${own ? '' : icon('cash', 15) + ' '}${label}</button></div>`;
  }).join('');
  for (const card of $('shopList').children) card.querySelector('button').onclick = () => {
    const b = bikeOf(card.dataset.id);
    if (!garage.owned.includes(b.id)) { if (wallet.cash < b.price) return; wallet.cash -= b.price; store.set('owned', [...garage.owned, b.id]); chime([523, 784, 1047], 0.08, 0.12); }
    store.set('bike', b.id); setBike(b.id); shop();
  };
  const own = $('shopList').querySelector(`[data-id="${garage.bike}"]`); if (own) own.scrollIntoView({ inline: 'center', block: 'nearest' });
}
$('shopButton').onclick = () => { show('shop'); shop(); };
$('shopBack').onclick = toMenu;
$('settingsButton').onclick = () => { show('settingsScreen'); settings.render($('settingsBody'), { on: t('An', 'On'), off: t('Aus', 'Off'), text: t('Zurücksetzen', 'Reset') }); };
$('settingsBack').onclick = toMenu;
$('start').onclick = go;
$('again').onclick = go;
$('nextTrack').onclick = () => { loadTrack((state.track + 1) % TRACKS.length); go(); };
$('menuButton').onclick = toMenu;
$('quit').onclick = toMenu;
$('roam').onclick = () => show(null);
$('resume').onclick = () => show(null);
$('restart').onclick = go;
$('pauseButton').onclick = () => show('pause');
$('camButton').onclick = () => { state.cam = (state.cam + 1) % 4; };
for (const id of ['soundButton', 'menuSound']) $(id).onclick = () => { const muted = audio.toggle(); for (const b of ['soundButton', 'menuSound']) $(b).innerHTML = icon(muted ? 'muted' : 'sound', 18); };
if (audio.muted) $('soundButton').innerHTML = $('menuSound').innerHTML = icon('muted', 18);
$('fullButton').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)?.call(document.documentElement)?.catch?.(() => {}); };
if (input.touch) $('tiltButton').hidden = false;
$('tiltButton').onclick = async () => {
  const on = $('tiltButton').getAttribute('aria-pressed') !== 'true';
  const works = await input.setTilt(on);
  $('tiltButton').setAttribute('aria-pressed', String(on && works));
  if (on && !works) $('tiltButton').textContent = t('Neigen geht hier nicht', 'Tilt is not available here');
};
addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') show('pause'); });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

fillIcons();
audio.volume = settings.values.volume / 100;
setBike(garage.bike);
applyShadows();
loadTrack(state.track);
cards();
show('menu');
choose(state.track);
refreshMenu();

let last = performance.now(), now = 0, owed = 0, held = 0, jumpWas = false;
function updateFrame(time) {
  const dt = Math.min(0.05, Math.max(0.001, (time - last) / 1000));
  last = time;
  const keys = input.read();
  if (keys.pause && (state.mode === 'play' || state.mode === 'pause')) show(state.mode === 'play' ? 'pause' : null);
  if (state.mode === 'menu') {
    // left and right pick a trail, jump starts
    const side = Math.abs(keys.steer) > 0.6 ? Math.sign(keys.steer) : 0;
    if (side && side !== held) choose(state.track + side);
    held = side;
    if (keys.jump && !jumpWas) go();
  }
  jumpWas = keys.jumpHeld;
  if (state.mode !== 'pause') {
    now += dt;
    const idle = state.mode !== 'play';
    const active = idle ? { ...STILL, down: state.mode === 'end' ? 0.5 : 0 } : keys;
    if (keys.camera) state.cam = (state.cam + 1) % 4;
    if (keys.reset && !idle) place(safeSpot(rider.z + 4), 4);
    if (worldReady && state.mode !== 'menu') {
      owed = Math.min(owed + dt, 0.1);
      for (; owed >= 1 / 120; owed -= 1 / 120) step(1 / 120, active);
    }
    if (!worldReady) { worldReady = world.update(rider.x, rider.z, 4); if (pendingStart && worldReady) go(); } else world.update(rider.x, rider.z, 1);
    draw(dt, active, now);
    sound(dt, active);
    hud();
  }
  renderer.render(scene, camera);
}
// Safari test: exceptions in animation callbacks are not caught by startup code.
function frame(time) {
  try { updateFrame(time); markGameReady(); } catch (error) { reportGameFailure(error, 'Summit Line animation'); return; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// for tests: run the game without the clock, so that a hidden tab shows the right place
window.__game = {
  state, show, choose, renderer, scene, camera,
  get rider() { return rider; },
  get terrain() { return terrain; },
  start: go,
  crash: reason => startCrash(reason || 'bars'),
  /** Rides `seconds` with an autopilot that follows the trail; `keys` override it. */
  run(seconds, keys = {}) {
    for (let i = 0; i < seconds * 60; i++) {
      const look = 4 + rider.speed * 0.45;
      const steer = clamp(-angleDiff(Math.atan2(terrain.trailX(rider.z + look) - rider.x, look), rider.yaw) * 2.6, -1, 1);
      step(1 / 60, { ...STILL, steer, up: rider.speed < 14 ? 1 : 0, ...keys });
      world.update(rider.x, rider.z, 2);
      draw(1 / 60, { ...STILL, ...keys }, now += 1 / 60);
    }
    hud(); renderer.render(scene, camera);
    return { z: Math.round(rider.z), kmh: Math.round(rider.speed * 3.6), air: rider.air, crashed: state.crashTime > 0, score: state.score, time: Math.round(state.time) };
  },
  jumpTo(z, speed = 12) { place(z, speed); while (!world.update(rider.x, rider.z, 4)) { /* all chunks */ } camPos.set(rider.x, rider.y + 2, rider.z - 5); camLook.set(rider.x, rider.y, rider.z); },
};
