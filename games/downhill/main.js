// Summit Line: ride a mountain bike from the snowy summit down to the village, or just roam the mountain.
import * as THREE from 'three';
import { createAudio } from '../shared/audio.js';
import { createInput } from '../shared/input.js';
import { clamp, damp, lerp, smooth, angleDiff, particles } from '../shared/util.js';
import { createWorld, createSky, ground, height, normalAt, trailX, FINISH, GATES } from './world.js';
import { createBike } from './bike.js';

const de = (navigator.language || '').toLowerCase().startsWith('de');
const t = (german, english) => (de ? german : english);
const $ = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-de]')) node.innerHTML = de ? node.dataset.de : node.dataset.en;

const phone = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1500);
const sky = createSky(scene);
const env = new THREE.Scene();
env.background = new THREE.Color(0xbcd6f5);
const lamp = new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
lamp.position.set(-8, 10, 9); env.add(lamp);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.04).texture;
scene.environmentIntensity = 0.35;
scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x64533a, 1.15));
const sun = new THREE.DirectionalLight(0xffedcc, 2.7);
sun.castShadow = true;
sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const world = createWorld(scene, { detail: phone ? 0.65 : 1, words: { start: 'START', finish: t('ZIEL', 'FINISH'), gate: 'CHECK' } });
const bike = createBike();
const bikePivot = new THREE.Group();   // position, heading and lean of bike and rider
bikePivot.rotation.order = 'YXZ';
bikePivot.add(bike.root);
scene.add(bikePivot);
const dust = particles(220, { size: 0.55, gravity: -1.2, drag: 2.2 });
const confetti = particles(500, { size: 0.28, gravity: -3, drag: 1.2 });
const flakes = particles(260, { size: 0.12, gravity: -0.4, drag: 0.4 });
scene.add(dust.points, confetti.points, flakes.points);

const audio = createAudio();
const wind = audio.loop({ filter: 'lowpass', freq: 300 });
const tyre = audio.loop({ filter: 'bandpass', freq: 400, q: 0.7 });
const input = createInput({
  buttons: [
    { key: 'up', text: t('TRETEN', 'PEDAL'), label: t('Treten', 'Pedal') },
    { key: 'down', text: t('BREMSE', 'BRAKE'), label: t('Bremsen', 'Brake') },
    { key: 'jump', text: t('SPRUNG', 'JUMP'), label: t('Springen', 'Jump') },
    { key: 'boost', text: 'TRICK', label: t('Trick', 'Trick') },
  ],
});

const store = {
  get best() { try { return Number(localStorage.getItem('best')) || 0; } catch { return 0; } },
  set best(v) { try { localStorage.setItem('best', String(v)); } catch { /* no storage */ } },
};

const state = {
  mode: 'menu', x: 0, y: 0, z: -2, yaw: 0, speed: 0, vy: 0, groundV: 0, air: false, airTime: 0,
  flip: 0, spin: 0, trick: 0, crouch: 0, lean: 0, pitch: 0, turn: 0, time: 0, score: 0, gate: 0, finished: false, crashTime: 0, cam: 0, tick: 0, chirp: 1,
};
const crash = { vel: new THREE.Vector3(), spin: new THREE.Vector3() };

function reset(z = -2, keep = false) {
  Object.assign(state, { x: trailX(z), z, yaw: Math.atan2(trailX(z + 6) - trailX(z), 6), speed: z > 0 ? 3 : 0, vy: 0, groundV: 0, air: false, flip: 0, spin: 0, trick: 0, crouch: 0, crashTime: 0 });
  state.y = height(state.x, state.z);
  if (!keep) Object.assign(state, { time: 0, score: 0, gate: 0, finished: false });
  bike.rider.position.set(0, 0, 0); bike.rider.rotation.set(0, 0, 0); bike.root.rotation.set(0, 0, 0); bike.root.position.set(0, 0, 0);
}

let popupTimer;
function popup(text) {
  const el = $('popup');
  el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(popupTimer); popupTimer = setTimeout(() => el.classList.remove('show'), 1750);
}
const chime = (notes, gap = 0.09, gain = 0.12) => notes.forEach((f, i) => audio.tone(f, { delay: i * gap, length: 0.35, type: 'triangle', gain }));

function startCrash(reason) {
  if (state.crashTime > 0) return;
  state.crashTime = 0.001;
  crash.vel.set(Math.sin(state.yaw) * state.speed * 0.55, 3.4, Math.cos(state.yaw) * state.speed * 0.55);
  crash.spin.set(7 + Math.random() * 4, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4);
  audio.burst({ length: 0.5, gain: 0.7, freq: 900, to: 120 });
  audio.tone(110, { length: 0.35, gain: 0.45, to: 40 });
  audio.burst({ delay: 0.18, length: 0.25, gain: 0.35, freq: 2500, type: 'bandpass' });
  popup(reason);
  state.speed *= 0.4;
  for (let i = 0; i < 30; i++) dust.emit(state.x, state.y + 0.3, state.z, (Math.random() - 0.5) * 6, Math.random() * 3, (Math.random() - 0.5) * 6, 1.1, state.z < 320 ? 0xffffff : 0xc9a074);
}

function land(impact) {
  const flips = Math.round(state.flip / (Math.PI * 2)), spins = Math.round(state.spin / (Math.PI * 2));
  const badFlip = Math.abs(state.flip - flips * Math.PI * 2) > 0.95, badSpin = Math.abs(state.spin - spins * Math.PI * 2) > 0.95;
  if (badFlip || badSpin) return startCrash(t('Schiefe Landung!', 'Bad landing!'));
  if (impact > 15) return startCrash(t('Zu hart!', 'Too hard!'));
  state.crouch = clamp(impact / 8);
  if (impact > 2.5) {
    audio.tone(85, { length: 0.18, gain: clamp(impact / 20, 0.1, 0.45), to: 45 });
    audio.burst({ length: 0.2, gain: clamp(impact / 26, 0.08, 0.4), freq: 700 });
    for (let i = 0; i < 20; i++) dust.emit(state.x + (Math.random() - 0.5), state.y + 0.15, state.z + (Math.random() - 0.5), (Math.random() - 0.5) * 4, Math.random() * 1.6, (Math.random() - 0.5) * 4, 0.9, state.z < 320 ? 0xffffff : 0xc9a074);
  }
  const names = [];
  let points = Math.round(Math.max(0, state.airTime - 0.35) * 120);
  if (flips) { names.push(`${Math.abs(flips) > 1 ? `${Math.abs(flips)}× ` : ''}${flips > 0 ? t('FRONTFLIP', 'FRONT FLIP') : t('BACKFLIP', 'BACK FLIP')}`); points += Math.abs(flips) * 500; }
  if (spins) { names.push(`${Math.abs(spins) * 360}°`); points += Math.abs(spins) * 350; }
  if (state.trick > 0.45) { names.push(t('NO-HANDER', 'NO-HANDER')); points += Math.round(state.trick * 220); }
  if (points > 40) {
    state.score += points;
    popup(`${names.join(' + ') || t('FLUG', 'AIR')}  +${points}`);
    chime([523, 659, 784, 1047].slice(0, 2 + Math.min(2, names.length)), 0.07, 0.09);
  }
  state.flip = state.spin = state.trick = 0;
}

const forward = new THREE.Vector3(), normal = new THREE.Vector3();
function step(dt, keys) {
  state.time += state.finished ? 0 : dt;
  if (state.crashTime > 0) return stepCrash(dt, keys);
  const pedal = keys.up, brake = keys.down, steer = keys.steer;
  const fx = Math.sin(state.yaw), fz = Math.cos(state.yaw);
  const on = Math.abs(state.x - trailX(state.z));
  state.turn = damp(state.turn, steer, 9, dt);

  if (!state.air) {
    const slope = (ground(state.x + fx * 0.8, state.z + fz * 0.8) - ground(state.x - fx * 0.8, state.z - fz * 0.8)) / 1.6;
    const rolling = state.z > FINISH - 40 && on < 12 ? 0.5 : on < 2.6 ? 0.28 : 0.85;
    let a = -9.81 * slope * 0.82 + pedal * 5.2 * clamp(1 - state.speed / 15) - rolling - state.speed * state.speed * 0.0052;
    a -= brake * 9;
    state.speed = clamp(state.speed + a * dt, 0, 30);
    // turning: tight when slow, wide when fast
    state.yaw -= state.turn * (2.35 / (1 + state.speed * 0.085)) * clamp(state.speed / 2.2, 0.25, 1) * dt;
    if (keys.jump) {
      state.air = true; state.airTime = 0; state.vy = Math.max(state.groundV, 0) + 4.6;
      audio.burst({ length: 0.12, gain: 0.16, freq: 1200, type: 'bandpass' });
    }
    if (brake > 0 && state.speed > 7) {
      if (Math.random() < 0.6) dust.emit(state.x - fx * 0.6, state.y + 0.1, state.z - fz * 0.6, -fx * 2 + Math.random() - 0.5, 1, -fz * 2 + Math.random() - 0.5, 0.8, state.z < 320 ? 0xffffff : 0xb98d62);
    } else if (state.speed > 11 && on > 2.4 && Math.random() < 0.35) dust.emit(state.x - fx * 0.6, state.y + 0.1, state.z - fz * 0.6, Math.random() - 0.5, 0.8, Math.random() - 0.5, 0.7, state.z < 320 ? 0xffffff : 0x9fbf72);
  } else {
    state.airTime += dt;
    state.yaw -= state.turn * 0.55 * dt;
    if (state.airTime > 0.12) {
      // tricks only with the trick key, so that pedalling over a ramp does not flip the bike
      const trick = keys.boost;
      if (trick) {
        state.trick += dt;
        if (keys.up) state.flip += 6.4 * dt;
        if (keys.down) state.flip -= 6.4 * dt;
        if (Math.abs(steer) > 0.5) state.spin -= Math.sign(steer) * 7.2 * dt;
      } else if (state.trick <= 0.45) state.trick = 0;
      // without input the bike levels out for the landing
      if (!trick || (!keys.up && !keys.down)) state.flip += angleDiff(0, state.flip) * Math.min(1, dt * 2.2);
      if (!trick || Math.abs(steer) <= 0.5) state.spin += angleDiff(0, state.spin) * Math.min(1, dt * 2.4);
    }
  }

  const nx = state.x + Math.sin(state.yaw) * state.speed * dt, nz = state.z + Math.cos(state.yaw) * state.speed * dt;
  const floor = height(nx, nz);
  if (!state.air) {
    const climb = (floor - state.y) / Math.max(dt, 1e-4);
    const ballistic = state.y + state.groundV * dt - 11 * dt * dt;
    if (state.speed > 4 && ballistic > floor + 0.012 && state.groundV - climb > 1.2) {
      state.air = true; state.airTime = 0; state.vy = Math.min(state.groundV, 9);
      state.y = ballistic;
    } else { state.groundV = damp(state.groundV, clamp(climb, -14, 12), 18, dt); state.y = floor; }
  }
  if (state.air) {
    state.vy -= 12.5 * dt;
    state.y += state.vy * dt;
    if (state.y <= floor) {
      const slopeV = (floor - height(nx - Math.sin(state.yaw), nz - Math.cos(state.yaw))) * state.speed;
      state.y = floor; state.air = false; state.groundV = clamp(slopeV, -14, 12);
      land(slopeV - state.vy);
      state.vy = 0;
    }
  }
  state.x = nx; state.z = nz;

  // trees, rocks, houses
  for (const o of world.near(state.x, state.z)) {
    const dx = state.x - o.x, dz = state.z - o.z, d = Math.hypot(dx, dz), min = o.r + 0.32;
    if (d >= min || (o.top && state.y > o.top)) continue;
    const head = -(dx * Math.sin(state.yaw) + dz * Math.cos(state.yaw)) / (d || 1);
    if (state.speed * head > 6.5) return startCrash(t('Autsch!', 'Ouch!'));
    state.x = o.x + dx / (d || 1) * min; state.z = o.z + dz / (d || 1) * min;
    state.speed *= 1 - clamp(head) * 0.5;
  }

  // checkpoints and finish
  if (!state.finished) {
    if (state.gate < GATES.length && state.z >= GATES[state.gate]) {
      state.gate++;
      const bonus = Math.abs(state.x - trailX(state.z)) < 5 ? 250 : 0;
      state.score += bonus;
      popup(`CHECKPOINT ${state.gate}/${GATES.length}${bonus ? `  +${bonus}` : ''}`);
      chime([659, 880, 1175], 0.08);
    }
    if (state.z >= FINISH) finish();
  }
}

function stepCrash(dt, keys) {
  state.crashTime += dt;
  state.speed = Math.max(0, state.speed - 9 * dt);
  state.x += Math.sin(state.yaw) * state.speed * dt; state.z += Math.cos(state.yaw) * state.speed * dt;
  state.y = height(state.x, state.z); state.air = false;
  if (state.crashTime > 2.3 || (state.crashTime > 0.9 && keys.jump)) { state.score = Math.max(0, state.score - 150); reset(Math.max(-2, state.z - 6), true); state.speed = 4; }
}

function finish() {
  state.finished = true;
  const timeBonus = Math.max(0, Math.round((220 - state.time) * 20));
  const total = state.score + timeBonus;
  const record = total > store.best;
  if (record) store.best = total;
  chime([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.16);
  for (let i = 0; i < 5; i++) audio.burst({ delay: i * 0.3, length: 0.9, gain: 0.14, freq: 1500, type: 'bandpass', q: 0.4 });
  for (let i = 0; i < 420; i++) confetti.emit(state.x + (Math.random() - 0.5) * 8, state.y + 3 + Math.random() * 5, state.z + 4 + Math.random() * 8, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 2.5 + Math.random() * 2, [0xff4d4d, 0xffd23f, 0x35c46a, 0x38a3ff, 0xff7ad9][i % 5]);
  popup(t('ZIEL!', 'FINISH!'));
  setTimeout(() => {
    $('endTime').textContent = clock(state.time);
    $('endScore').textContent = total.toLocaleString();
    $('endBest').textContent = store.best.toLocaleString();
    $('endTitle').textContent = record ? t('Neuer Rekord!', 'New record!') : t('Unten angekommen', 'You made it down');
    show('end');
  }, 2600);
}

const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// ---------- picture ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3(), euler = new THREE.Euler();
function draw(dt, keys, now) {
  const crashed = state.crashTime > 0;
  bikePivot.position.set(state.x, state.y, state.z);
  forward.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  if (!state.air) {
    normalAt(state.x, state.z, normal);
    const slope = (height(state.x + forward.x * 0.65, state.z + forward.z * 0.65) - height(state.x - forward.x * 0.65, state.z - forward.z * 0.65)) / 1.3;
    state.pitch = damp(state.pitch, -Math.atan(clamp(slope, -1.2, 1.2)), 16, dt);
  } else state.pitch = damp(state.pitch, -Math.atan2(state.vy, Math.max(6, state.speed)) * 0.45, 4, dt);
  const lean = state.air ? state.turn * 0.18 : Math.atan(state.speed * state.turn * (2.35 / (1 + state.speed * 0.085)) / 9.81) * 0.8;
  state.lean = damp(state.lean, clamp(lean, -0.62, 0.62), 8, dt);
  state.crouch = damp(state.crouch, 0, 5, dt);
  bikePivot.rotation.set(state.pitch + state.flip, state.yaw + state.spin, state.lean);

  if (crashed) {
    const k = state.crashTime;
    bike.root.rotation.z = Math.min(1.45, k * 5);
    bike.root.position.y = -Math.min(0.1, k * 0.2);
    // the rider flies off, tumbles and comes to rest
    const air = Math.min(k, 0.75);
    bike.rider.position.x += crash.vel.length() * dt * Math.max(0, 1 - k) * 0.5;
    bike.rider.position.y = Math.max(-0.85, crash.vel.y * air - 7 * air * air - Math.max(0, k - 0.75) * 2);
    bike.rider.position.z = Math.min(1.1, k * 2);
    if (k < 0.75) { euler.set(crash.spin.z * air * 0.3, crash.spin.y * air * 0.3, -crash.spin.x * air); bike.rider.rotation.copy(euler); }
    else bike.rider.rotation.set(1.35, bike.rider.rotation.y, bike.rider.rotation.z);
  }
  const pedalling = state.air ? 0 : keys.up * (state.speed < 15 ? 1 : 0.4);
  bike.update(dt, { speed: state.speed, pedal: crashed ? 0 : pedalling, turn: state.turn, crouch: state.crouch, stand: state.mode === 'play' ? clamp(0.35 + state.speed / 20) : 0.2, air: state.air ? 1 : 0 });
  if (!crashed) bike.rider.position.y = state.air && state.trick > 0.1 ? 0.12 * Math.min(1, state.trick * 3) : Math.sin(now * 31) * 0.006 * clamp(state.speed / 15);

  // camera
  const speed = state.speed;
  if (state.mode === 'menu') {
    const a = now * 0.16 + 2.3;
    want.set(state.x + Math.sin(a) * 5.2, state.y + 1.9, state.z + Math.cos(a) * 5.2);
    look.set(state.x, state.y + 0.85, state.z);
  } else {
    const views = [[5.4, 2.35, 3.2], [8.6, 4.4, 4], [-0.15, 1.72, 12]];
    const [back, up, ahead] = views[state.cam];
    want.set(state.x - forward.x * back, state.y + up, state.z - forward.z * back);
    look.set(state.x + forward.x * ahead, state.y + (state.cam === 2 ? 1.25 : 0.85), state.z + forward.z * ahead);
  }
  const floor = height(want.x, want.z) + 0.9;
  if (want.y < floor) want.y = floor;
  const stiff = state.cam === 2 && state.mode === 'play' ? 40 : 7;
  camPos.x = damp(camPos.x, want.x, stiff, dt); camPos.y = damp(camPos.y, want.y, stiff * 0.8, dt); camPos.z = damp(camPos.z, want.z, stiff, dt);
  camLook.x = damp(camLook.x, look.x, stiff * 1.6, dt); camLook.y = damp(camLook.y, look.y, stiff * 1.6, dt); camLook.z = damp(camLook.z, look.z, stiff * 1.6, dt);
  camera.position.copy(camPos);
  const rough = state.air || crashed ? 0 : clamp((speed - 9) / 18) * (Math.abs(state.x - trailX(state.z)) < 2.6 ? 0.025 : 0.06);
  camera.position.y += (Math.random() - 0.5) * rough; camera.position.x += (Math.random() - 0.5) * rough;
  camera.lookAt(camLook);
  if (state.cam === 2 && state.mode === 'play') camera.rotateZ(-state.lean * 0.35);
  bike.rider.visible = !(state.cam === 2 && state.mode === 'play') || crashed;
  const fov = (camera.aspect < 0.8 ? 76 : 60) + clamp((speed - 6) / 20) * 16;
  camera.fov = damp(camera.fov, fov, 4, dt); camera.updateProjectionMatrix();

  sun.position.set(state.x, state.y, state.z + 10).addScaledVector(sky.sunDir, 70);
  sun.target.position.set(state.x, state.y, state.z + 10);
  sky.update(now, camera.position);
  if (state.z < 420 && Math.random() < 0.9) flakes.emit(camera.position.x + (Math.random() - 0.5) * 24 + forward.x * 9, camera.position.y + Math.random() * 6, camera.position.z + (Math.random() - 0.5) * 24 + forward.z * 9, -0.6, -0.5, 0.2, 3);
  dust.update(dt); confetti.update(dt); flakes.update(dt);
}

function sound(dt, keys) {
  const playing = state.mode === 'play';
  const v = playing ? state.speed : 0;
  wind.set({ gain: playing ? clamp(v / 26) ** 2 * 0.55 + 0.015 : 0.02, freq: 250 + v * 55 });
  tyre.set({ gain: playing && !state.air && state.crashTime === 0 ? clamp(v / 20) * (keys.down ? 0.5 : 0.2) : 0, freq: keys.down && v > 3 ? 1700 : Math.abs(state.x - trailX(state.z)) < 2.6 ? 380 + v * 12 : 220 + v * 8 });
  // the freewheel clicks when coasting
  state.tick -= dt;
  if (playing && state.tick <= 0 && v > 1.5 && state.crashTime === 0) {
    if (!keys.up || state.air) audio.burst({ length: 0.018, gain: 0.09, freq: 3400, type: 'bandpass', q: 6 });
    else audio.burst({ length: 0.04, gain: 0.035, freq: 700, type: 'bandpass', q: 3 });
    state.tick = keys.up && !state.air ? 0.16 : clamp(0.5 / v, 0.028, 0.2);
  }
  state.chirp -= dt;
  if (state.chirp <= 0) {
    const base = 2200 + Math.random() * 1800, pan = Math.random() * 2 - 1;
    for (let i = 0; i < 2 + Math.random() * 3; i++) audio.tone(base, { delay: i * 0.11, length: 0.09, gain: 0.025, to: base * (Math.random() > 0.5 ? 1.35 : 0.75), pan });
    if (state.z > FINISH - 150 && Math.random() < 0.4) for (const [f, d] of [[392, 0], [494, 0.5], [330, 1]]) audio.tone(f, { delay: d, length: 1.8, gain: 0.05, type: 'triangle' });
    state.chirp = 1.5 + Math.random() * 4;
  }
}

function hud() {
  $('speed').textContent = Math.round(state.speed * 3.6);
  $('time').textContent = clock(state.time);
  $('score').textContent = Math.round(state.score).toLocaleString();
  $('alt').textContent = `${Math.round(640 + ground(state.x, state.z) + 1200)} m`;
  $('progress').style.width = `${clamp(state.z / FINISH) * 100}%`;
  $('togo').textContent = state.finished ? t('Freie Fahrt', 'Free ride') : `${Math.max(0, Math.round(FINISH - state.z))} m ${t('bis zum Dorf', 'to the village')}`;
}

// ---------- screens ----------
function show(name) {
  for (const id of ['menu', 'end', 'pause']) $(id).hidden = id !== name;
  $('hud').hidden = Boolean(name);
  state.mode = name === null ? 'play' : name;
  document.body.classList.toggle('playing', name === null);
  audio.hold(name === 'pause');
}
$('start').onclick = () => { reset(); show(null); chime([440, 660], 0.12); popup(t('LOS!', 'GO!')); };
$('again').onclick = () => { reset(); show(null); popup(t('LOS!', 'GO!')); };
$('roam').onclick = () => show(null);
$('resume').onclick = () => show(null);
$('restart').onclick = () => { reset(); show(null); };
$('pauseButton').onclick = () => show('pause');
$('camButton').onclick = () => { state.cam = (state.cam + 1) % 3; };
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
addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') show('pause'); });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

reset();
while (!world.update(state.x, state.z, 4)) { /* build the first view */ }
camPos.set(state.x + 4, state.y + 2, state.z + 4); camLook.set(state.x, state.y + 1, state.z);
if (store.best) $('menuBest').textContent = `${t('Dein Rekord', 'Your record')}: ${store.best.toLocaleString()}`;
show('menu');

let last = performance.now(), now = 0;
function frame(time) {
  const dt = Math.min(0.05, Math.max(0.001, (time - last) / 1000));
  last = time;
  const keys = input.read();
  if (keys.pause && (state.mode === 'play' || state.mode === 'pause')) show(state.mode === 'play' ? 'pause' : null);
  if (state.mode === 'menu' && keys.jump) $('start').onclick();
  if (state.mode !== 'pause') {
    now += dt;
    const idle = state.mode !== 'play';
    const controls = idle ? { steer: 0, up: 0, down: state.mode === 'end' ? 0.5 : 0, jump: false, boost: false } : keys;
    if (keys.camera) state.cam = (state.cam + 1) % 3;
    if (keys.reset && !idle) reset(Math.max(-2, state.z - 4), true);
    if (state.mode !== 'menu') for (let i = 0; i < 2; i++) step(dt / 2, i ? { ...controls, jump: false } : controls);
    world.update(state.x, state.z, 1);
    draw(dt, controls, now);
    sound(dt, controls);
    hud();
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// for tests: run the picture without the clock, so that a hidden tab shows the right place
window.__game = {
  state, reset, step, show, trailX,
  frames(n = 40) {
    while (!world.update(state.x, state.z, 4)) { /* all chunks */ }
    for (let i = 0; i < n; i++) draw(0.05, { steer: 0, up: 0, down: 0, boost: false }, i * 0.05);
    hud(); renderer.render(scene, camera);
  },
};
