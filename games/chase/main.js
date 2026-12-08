// Night Pursuit: rob your way across Cobalt Island and get the money home. Original game; the island, the cars,
// every picture and every sound are made in code.
import * as THREE from 'three';
import { safeRenderer, reportGameFailure, installGameDiagnostics, markGameReady } from '../shared/safariCompat.js';

import RAPIER from '@dimforge/rapier3d-compat';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAudio } from '../shared/audio.js';
import { createInput } from '../shared/input.js';
import { clamp, damp, angleDiff, particles } from '../shared/util.js';
import { HEISTS, HIDEOUT, heightAt, insideness, nearRoad, inPad, route } from './map.js';
import { createSettings } from '../shared/settings.js';
import { icon, fillIcons } from '../shared/icons.js';
import { startRoute, drive, tidy } from './traffic.js';
import { createWeather } from './weather.js';
import { createCrowd, createFigure } from './people.js';
import { createCraft } from './craft.js';
import { createCockpit, EYE } from './cockpit.js';
import { createGarage, GADGETS } from './garage.js';
import { createJobs, JOBS } from './jobs.js';
import { createWorld } from './world.js';
import { createCarModel } from './car.js';
import { createVehicle, turn, WHEELS } from './vehicle.js';
import { think, dispatch, newBrain, createSight, streetSpot, ahead } from './police.js';
import { createHelicopter, createSearchlight, createTracers } from './air.js';
import { createSound, STATIONS } from './sound.js';
import { drawIsland, drawMini, drawBig, drawDash, drawCar } from './radar.js';
import { freshWanted, collectLoot, advanceWanted, lootTarget, objectiveColor, bankLoot, STAR_SECONDS } from './wantedObjective.js';

const de = (navigator.language || '').toLowerCase().startsWith('de');
const t = (german, english) => (de ? german : english);
const $ = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-de]')) node.innerHTML = de ? node.dataset.de : node.dataset.en;
fillIcons();
const phone = matchMedia('(pointer: coarse)').matches;
const money = n => `$${Math.round(n).toLocaleString(de ? 'de-DE' : 'en-US')}`;
const STEP = 1 / 60;
// TEST: Night Pursuit wanted level and navigation
// Thresholds and timed objective state live in wantedObjective.js.
const WANTED_COPS = [0, 1, 3, 4, 5, 7];
// what the police send, by star level
const TIERS = [
  null,
  { de: 'Streife', en: 'Patrol', kind: 'sedan', color: 0x0d1730, mass: 1600, power: 0.98, armour: 1, gun: null },
  { de: 'Abfangjäger', en: 'Interceptor', kind: 'sport', color: 0x0d1730, mass: 1500, power: 1.14, armour: 1, gun: null },
  { de: 'Bewaffnete Streife', en: 'Armed patrol', kind: 'suv', color: 0x101a36, mass: 2000, power: 1.2, armour: 1.5, gun: { every: 1.8, accuracy: 0.5, burst: 1, range: 40 } },
  { de: 'Sondereinheit', en: 'Tactical unit', kind: 'muscle', color: 0x14161a, mass: 1650, power: 1.34, armour: 1.4, gun: { every: 2.2, accuracy: 0.65, burst: 3, range: 48 } },
  { de: 'Panzerwagen', en: 'Armoured truck', kind: 'suv', color: 0x0c0d10, mass: 2900, power: 1.55, armour: 2.8, gun: { every: 1.9, accuracy: 0.72, burst: 5, range: 55 } },
];
const DIFFICULTY = {
  easy: { power: 0.88, hurt: 0.55, cops: -1, bust: 4.5, skill: 0.9, slack: 1.3 },
  normal: { power: 1, hurt: 1, cops: 0, bust: 3.2, skill: 1, slack: 1 },
  hard: { power: 1.12, hurt: 1.5, cops: 1, bust: 2.2, skill: 1.1, slack: 0.82 },
};
const SHELL_OFFSET = [{ x: 0, y: 0.12, z: 0.02 }, { x: 0, y: 0.55, z: -0.25 }];

installGameDiagnostics();
async function boot() {
  $('loading').textContent = 'Initializing physics (WebAssembly)...';
  if (typeof WebAssembly !== 'object') throw new Error('WebAssembly is unavailable');
  let initTimer;
  try {
    await Promise.race([RAPIER.init(), new Promise((_, reject) => { initTimer = setTimeout(() => reject(new Error('Physics initialization timed out')), 45000); })]);
  } finally { clearTimeout(initTimer); }
  $('loading').textContent = 'Initializing graphics (WebGL 2)...';
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  physics.timestep = STEP;

  const renderer = safeRenderer(THREE, { antialias: false, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.58;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.35, 12000);
  camera.layers.enable(1);
  $('loading').textContent = 'Generating world...';
  const world = createWorld({ scene, renderer, RAPIER, physics, phone });
  const island = drawIsland(world.layout.buildings);
  const sight = createSight(world.layout.buildings);

  // Safari test: basic rendering on mobile or when HDR render targets are unavailable.
  let composer = null, bloom = null;
  const forwardView = new THREE.Vector3();
  const gl = renderer.getContext();
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  function dropComposer() { bloom?.dispose(); composer?.dispose(); composer = null; bloom = null; }
  if (!phone && hdr) {
    try {
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 0 }));
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.12, 4.2);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    } catch (error) { console.warn('[Safari test] Post-processing initialization failed', error); dropComposer(); }
  }
  function renderPicture() {
    if (composer && set.graphics !== 'low') {
      try { composer.render(); return; }
      catch (error) { console.warn('[Safari test] Falling back to direct rendering', error); dropComposer(); }
    }
    renderer.render(scene, camera);
  }

  const audio = createAudio(), sound = createSound(audio);
  const smoke = particles(520, { size: 1.9, color: '200,200,205', gravity: 0.9, drag: 1.3 });
  const dust = particles(260, { size: 1.5, color: '190,170,140', gravity: -1.2, drag: 1.6 });
  const sparks = particles(360, { size: 0.22, additive: true, gravity: -13, drag: 0.7 });
  const flames = particles(260, { size: 0.9, additive: true, gravity: 2.4, drag: 2.5 });
  smoke.points.material.opacity = 0.34;
  scene.add(smoke.points, dust.points, sparks.points, flames.points);
  const tracers = createTracers(scene);
  const searchlight = createSearchlight(scene), helis = [createHelicopter(scene, searchlight), createHelicopter(scene, searchlight)];
  const headlight = new THREE.SpotLight(0xfff0d6, 420, 60, 0.52, 0.55, 1.5);
  scene.add(headlight, headlight.target);
  const flashers = [0, 1].map(() => { const l = new THREE.PointLight(0xff2010, 0, 30, 1.7); scene.add(l); return l; });

  // ---------- skid marks ----------
  const SKIDS = 900;
  const skidPositions = new Float32Array(SKIDS * 18);
  const skidGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(skidPositions, 3));
  const skidMesh = new THREE.Mesh(skidGeometry, new THREE.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 }));
  skidMesh.frustumCulled = false;
  scene.add(skidMesh);
  let skidNext = 0;
  function skid(from, to, width) {
    const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz);
    if (l < 0.05 || l > 4) return;
    const rx = -dz / l * width / 2, rz = dx / l * width / 2;
    const a = [from.x + rx, from.y, from.z + rz], b = [from.x - rx, from.y, from.z - rz], c = [to.x + rx, to.y, to.z + rz], d = [to.x - rx, to.y, to.z - rz];
    skidPositions.set([...a, ...b, ...c, ...b, ...d, ...c], skidNext * 18);
    skidNext = (skidNext + 1) % SKIDS;
    skidGeometry.attributes.position.needsUpdate = true;
  }

  // ---------- cars ----------
  const tmp = new THREE.Vector3(), quat = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  function makeCar(kind, color, spot, { police = false, mass = 1450, power = 1, top, steady = police } = {}) {
    const y = heightAt(spot.x, spot.z) + 0.75;
    const vehicle = createVehicle(RAPIER, physics, { x: spot.x, y, z: spot.z, yaw: spot.yaw, mass, power, top, steady });
    const model = createCarModel(kind, color, { police });
    scene.add(model.root);
    return {
      vehicle, model, police, health: 100, dead: false, deadFor: 0, cooldown: 0, brain: police ? newBrain() : null,
      controls: { throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false }, armour: 1,
      x: spot.x, y, z: spot.z, yaw: spot.yaw, speed: 0, vx: 0, vy: 0, vz: 0,
      prevPos: new THREE.Vector3(spot.x, y, spot.z), prevRot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw), skids: [null, null],
      phase: Math.random() * 3, zones: { front: 0, rear: 0, left: 0, right: 0 },
    };
  }
  function read(car) {
    const p = car.vehicle.body.translation(), q = car.vehicle.body.rotation(), v = car.vehicle.body.linvel(), f = turn({ x: 0, y: 0, z: 1 }, q);
    car.x = p.x; car.y = p.y; car.z = p.z; car.yaw = Math.atan2(f.x, f.z); car.vx = v.x; car.vy = v.y; car.vz = v.z; car.speed = v.x * f.x + v.y * f.y + v.z * f.z;
  }
  /** A point of the car (in its own coordinates) in the world. */
  function worldPoint(car, x, y, z, out = new THREE.Vector3()) {
    const q = car.vehicle.body.rotation(), p = car.vehicle.body.translation(), r = turn({ x, y, z }, q);
    return out.set(p.x + r.x, p.y + r.y, p.z + r.z);
  }
  // TEST: Night Pursuit physics lifecycle: never use or destroy a retired Rapier vehicle again.
  const retiredCars = new WeakSet();
  function removeCar(car) {
    if (retiredCars.has(car)) return;
    retiredCars.add(car);
    car.vehicle.remove();
    scene.remove(car.model.root);
    car.model.dispose();
  }

  // TEST: Night Pursuit car preview: purely graphical model, never registered with Rapier or the save.
  let dealerPreview = null;
  function clearDealerPreview() {
    if (!dealerPreview) return;
    scene.remove(dealerPreview.root);
    dealerPreview.dispose();
    dealerPreview = null;
  }
  function previewDealerCar(spec) {
    clearDealerPreview();
    const model = createCarModel(spec.shape, garage.save.colors[spec.id] ?? spec.color);
    model.root.name = 'night-pursuit-dealer-preview';
    model.root.userData.previewCar = spec.id;
    model.root.position.copy(player.model.root.position);
    model.root.quaternion.copy(player.model.root.quaternion);
    model.lights(0, true);
    scene.add(model.root);
    dealerPreview = model;
    $('panelTitle').textContent = t('Vorschau', 'Preview') + ': ' + spec.name;
  }
  const garage = createGarage();
  const bought = garage.current();
  let player = makeCar(bought.shape, bought.color, { x: HIDEOUT.x, z: HIDEOUT.z + 4, yaw: 0 }, { mass: bought.mass, power: bought.power, top: bought.top });
  player.spec = bought;
  const cops = [], traffic = [], debris = [], spikes = [], hazards = [];
  const cockpit = createCockpit();
  cockpit.paint.color.set(bought.color);
  scene.add(cockpit.group);
  cockpit.group.visible = false;
  const figure = createFigure(scene);
  figure.root.visible = false;
  const walker = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0 };
  const buildings = world.layout.buildings;
  const crafts = {
    plane: createCraft(scene, 'plane', buildings, { x: 304, z: 262, yaw: Math.PI / 2 }),
    heli: createCraft(scene, 'heli', buildings, { x: 960, z: 180, yaw: -Math.PI / 2 }),
    heli2: createCraft(scene, 'heli', buildings, { x: -238, z: -138, yaw: 0 }),
    boat: createCraft(scene, 'boat', buildings, { x: 618, z: -96, yaw: Math.PI }),
  };
  const crowd = createCrowd(scene, phone ? 60 : 150, world.layout.beach);

  const game = {
    ...freshWanted(),
    mode: 'menu', over: 0, why: '', time: 0, loot: 0, bank: 0, stars: 1, rammed: 0, wrecks: 0, nitro: 100, bust: 0, cam: 0,
    spawn: 2, block: 20, spike: 30, shake: 0, heist: null, progress: 0, cooldown: new Map(), known: { x: 0, z: 0, vx: 0, vz: 0, age: 99 },
    seen: false, target: null, picked: null, route: null, routeIn: 0, dispatchIn: 0, lights: true, station: 1, hurt: 0, atHome: false, top: 0,
    on: 'car', run: 0, forced: 0, gadget: 'blaster', reload: 0, heliHits: 0, heliGone: 0, panel: null, from: 'menu', job: null, started: false,
  };

  // ---------- settings ----------
  const percent = v => `${v}%`;
  const choice = (key, group, label, options, value) => ({ key, group, label, type: 'choice', options, value });
  const range = (key, group, label, min, max, step, value) => ({ key, group, label, type: 'range', min, max, step, value, format: percent });
  const DRIVE = t('Fahren', 'Driving'), VIEW = t('Bild und Kamera', 'Picture and camera'), CITY = t('Welt', 'World'), SOUND = t('Ton', 'Sound');
  const settings = createSettings('np-settings', [
    range('assist', DRIVE, t('Fahrhilfe gegen Driften', 'Drift protection'), 0, 100, 5, 80),
    range('steering', DRIVE, t('Lenkempfindlichkeit', 'Steering sensitivity'), 50, 140, 5, 100),
    { key: 'manual', group: DRIVE, label: t('Handschaltung (Q / E)', 'Manual gears (Q / E)'), type: 'switch', value: false },
    choice('police', DRIVE, t('Schwierigkeit', 'Difficulty'), [['easy', t('Leicht', 'Easy')], ['normal', 'Normal'], ['hard', t('Schwer', 'Hard')]], 'normal'),
    choice('graphics', VIEW, t('Grafik', 'Graphics'), [['low', t('Niedrig', 'Low')], ['medium', t('Mittel', 'Medium')], ['high', t('Hoch', 'High')]], phone ? 'medium' : 'high'),
    range('distance', VIEW, t('Kameraabstand', 'Camera distance'), 70, 160, 5, 100),
    range('fov', VIEW, t('Sichtfeld', 'Field of view'), 80, 125, 5, 100),
    { key: 'shake', group: VIEW, label: t('Kamerawackeln', 'Camera shake'), type: 'switch', value: true },
    choice('time', CITY, t('Tageszeit', 'Time of day'), [['day', t('Tag', 'Day')], ['evening', t('Abend', 'Evening')], ['night', t('Nacht', 'Night')]], 'evening'),
    choice('weather', CITY, t('Wetter', 'Weather'), [['auto', t('Wechselnd', 'Changing')], ['clear', t('Klar', 'Clear')], ['cloudy', t('Bewölkt', 'Cloudy')], ['rain', t('Regen', 'Rain')], ['storm', t('Gewitter', 'Storm')], ['fog', t('Nebel', 'Fog')]], 'auto'),
    choice('traffic', CITY, t('Verkehr', 'Traffic'), [[0, t('Aus', 'Off')], [10, t('Wenig', 'Light')], [20, 'Normal'], [34, t('Viel', 'Heavy')]], phone ? 10 : 20),
    choice('people', CITY, t('Menschen', 'People'), [[0, t('Aus', 'Off')], [0.5, t('Wenig', 'Few')], [1, t('Viele', 'Many')]], 1),
    range('volume', SOUND, t('Lautstärke', 'Volume'), 0, 100, 5, 90),
    range('music', SOUND, t('Radiomusik', 'Radio music'), 0, 100, 5, 80),
  ], key => apply(key));
  const set = settings.values;
  const hard = () => DIFFICULTY[set.police];
  const weather = createWeather({ scene, renderer, world, phone, onThunder: delay => sound.thunder(delay) });

  function apply(key) {
    const all = !key;
    if (all || key === 'time' || key === 'weather') weather.set(set.time, set.weather);
    if (all || key === 'graphics') {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1 : 1.5, { low: 0.85, medium: 1.2, high: 1.6 }[set.graphics]));
      if (bloom) bloom.enabled = set.graphics !== 'low';
      const shadows = set.graphics !== 'low';
      if (renderer.shadowMap.enabled !== shadows) {
        renderer.shadowMap.enabled = shadows;
        scene.traverse(o => { if (o.material) for (const m of [o.material].flat()) m.needsUpdate = true; });
      }
      resize();
    }
    if (all || key === 'traffic') setTraffic();
    if (all || key === 'people') crowd.density(set.people);
    if (all || key === 'volume') audio.volume = set.volume / 100;
    if (all || key === 'music') sound.radio.level = set.music / 100;
    if (all || key === 'manual') player.vehicle.state.manual = set.manual;
  }

  /** Where the person playing is, whatever they sit in. */
  function me() {
    if (game.on === 'car') return player;
    if (game.on === 'foot') return walker;
    const c = crafts[game.on].state;
    return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: c.vx, vy: c.vy, vz: c.vz, speed: c.v };
  }

  /** Builds your car again when the dealer changed it. */
  function applyCar() {
    const spec = garage.current();
    const old = player.spec;
    if (old && old.id === spec.id && old.color === spec.color && old.power === spec.power && old.grip === spec.grip && old.armour === spec.armour) { player.spec = spec; return; }
    const spot = { x: player.x, z: player.z, yaw: player.yaw };
    for (let i = debris.length - 1; i >= 0; i--) if (debris[i].owner === player) removeDebris(i);
    removeCar(player);
    player = makeCar(spec.shape, spec.color, spot, { mass: spec.mass, power: spec.power, top: spec.top });
    player.spec = spec;
    player.vehicle.state.manual = set.manual;
    read(player);
    cockpit.paint.color.set(spec.color);
  }

  let popupTimer;
  function popup(text, small = '') {
    const el = $('popup');
    el.innerHTML = `${text}${small ? `<small>${small}</small>` : ''}`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(popupTimer); popupTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }
  const panFor = (x, z) => {
    const e = camera.matrixWorld.elements, dx = x - camera.position.x, dz = z - camera.position.z;
    return clamp((dx * e[0] + dz * e[2]) / (Math.hypot(dx, dz) + 4), -1, 1);
  };

  // ---------- things that break off ----------
  function drop(car, name) {
    const piece = car.model.detach(name);
    if (!piece) return;
    scene.add(piece.object);
    const { x, y, z } = piece.object.position, q = piece.object.quaternion;
    const body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinvel(car.vx * 0.8 + (Math.random() - 0.5) * 4, car.vy + 2 + Math.random() * 3, car.vz * 0.8 + (Math.random() - 0.5) * 4)
      .setAngvel({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 9 }).setCcdEnabled(true));
    const s = piece.size;
    physics.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(0.05, s.x * 0.42), Math.max(0.05, s.y * 0.3), Math.max(0.05, s.z * 0.42)).setMass(11).setFriction(0.8).setRestitution(0.25), body);
    debris.push({ body, object: piece.object, owner: car });
    while (debris.length > 22) removeDebris(0);
  }
  function removeDebris(i) {
    const [piece] = debris.splice(i, 1);
    physics.removeRigidBody(piece.body);
    scene.remove(piece.object);
  }

  // ---------- crashes ----------
  const velocityBefore = new Map();
  /** Where did we touch? In car coordinates. */
  function contactPoint(car) {
    let best = null, deepest = 1e9;
    car.vehicle.shell.forEach((collider, i) => {
      physics.contactPairsWith(collider, other => {
        physics.contactPair(collider, other, (manifold, flipped) => {
          for (let k = 0; k < manifold.numContacts(); k++) {
            const p = flipped ? manifold.localContactPoint2(k) : manifold.localContactPoint1(k);
            const d = manifold.contactDist(k);
            if (!p || d >= deepest) continue;
            deepest = d;
            best = new THREE.Vector3(p.x + SHELL_OFFSET[i].x, p.y + SHELL_OFFSET[i].y, p.z + SHELL_OFFSET[i].z);
          }
        });
      });
    });
    return best;
  }
  function damage(car, amount) {
    if (car.dead || (car === player && game.over)) return;
    car.health = Math.max(0, car.health - amount / (car === player ? player.spec.armour : car.armour));
    if (car.health > 0) return;
    car.dead = true;
    if (car === player) end('wrecked');
    else {
      if (!car.police) return;
      game.wrecks++;
      game.rammed += 1;
      popup(t('STREIFE ERLEDIGT', 'PATROL CAR OUT'));
      sound.chime([72, 76, 79]);
    }
  }
  /** A lamp post in the way at speed: it breaks off, the car pays for it. */
  function poles(car) {
    const speed = Math.hypot(car.vx, car.vz);
    if (speed < 7) return;
    for (const item of world.poles) {
      if (Math.abs(item.home.x - car.x) > 6 || Math.abs(item.home.z - car.z) > 6 || !item.body.isFixed()) continue;
      inverse.copy(quat.copy(car.vehicle.body.rotation())).invert();
      const local = tmp.set(item.home.x - car.x, 0, item.home.z - car.z).applyQuaternion(inverse);
      const reach = speed * STEP + 0.35;
      if (Math.abs(local.x) > 1.1 || Math.abs(local.z) > 2.3 + reach) continue;
      const v = car.vehicle.body.linvel(), lose = clamp(5.5 / speed + 0.08, 0.12, 0.45);
      world.knock(item, v);
      car.vehicle.body.setLinvel({ x: v.x * (1 - lose), y: v.y, z: v.z * (1 - lose) }, true);
      // a hit off centre turns the car
      car.vehicle.body.applyTorqueImpulse({ x: 0, y: -local.x * Math.sign(local.z) * speed * 260, z: 0 }, true);
      impact(car, { x: -v.x * lose, y: 0, z: -v.z * lose }, new THREE.Vector3(clamp(local.x, -0.95, 0.95), -0.1, Math.sign(local.z) * 2.28));
    }
  }
  function impact(car, dv, known) {
    const force = Math.hypot(dv.x, dv.z) + Math.max(0, Math.abs(dv.y) - 2.2) * 0.6;
    if (force < 1.35 || car.cooldown > 0) return;
    car.cooldown = 0.09;
    inverse.copy(quat.copy(car.vehicle.body.rotation())).invert();
    const push = new THREE.Vector3(dv.x, dv.y * 0.4, dv.z).applyQuaternion(inverse).normalize();   // into the car
    let point = known ?? contactPoint(car);
    if (!point) {
      const out = push.clone().negate();
      const s = 1 / Math.max(Math.abs(out.x) / 0.95, Math.abs(out.z) / 2.28, Math.abs(out.y - 0.05) / 0.55, 0.001);
      point = out.multiplyScalar(s);
    }
    const depth = clamp((force - 1.2) * 0.052, 0.015, 0.4);
    for (const name of car.model.dent(point, push, depth, 0.75 + Math.min(0.7, force * 0.05))) drop(car, name);
    const side = Math.abs(point.z) > 1.25 ? (point.z > 0 ? 'front' : 'rear') : point.x > 0 ? 'left' : 'right';
    car.zones[side] = Math.min(1, car.zones[side] + depth * 1.4);
    if (force > 4.5 && Math.random() < force / 16) car.model.crack();
    // a hard hit next to a wheel bursts the tyre
    if (force > 8) WHEELS.forEach(([wx, wz], i) => { if (!car.vehicle.state.flat[i] && Math.hypot(point.x - wx, point.z - wz) < 0.75 && Math.random() < (force - 7) / 10) popTyre(car, i); });
    const at = worldPoint(car, point.x, point.y, point.z);
    for (let i = 0; i < Math.min(34, force * 3); i++) sparks.emit(at.x, at.y, at.z, car.vx * 0.5 + (Math.random() - 0.5) * 9, Math.random() * 5, car.vz * 0.5 + (Math.random() - 0.5) * 9, 0.25 + Math.random() * 0.45, Math.random() > 0.4 ? 0xffb347 : 0xfff0c0);
    if (force > 5) for (let i = 0; i < 16; i++) sparks.emit(at.x, at.y + 0.2, at.z, car.vx * 0.4 + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, car.vz * 0.4 + (Math.random() - 0.5) * 6, 0.7, 0x9fc8ff);
    const distance = Math.hypot(car.x - player.x, car.z - player.z);
    if (distance < 70) sound.crash(force * (car === player ? 1 : clamp(1 - distance / 70)), panFor(car.x, car.z));
    if (car === player) {
      jobs.hit(force);
      // ramming a patrol car is a crime of its own, and so is wild driving through traffic
      if (force > 4 && cops.some(c => !c.dead && Math.hypot(c.x - car.x, c.z - car.z) < 6)) game.rammed += 0.8;
      else if (force > 6 && !jobs.active && traffic.some(c => Math.hypot(c.x - car.x, c.z - car.z) < 6)) game.rammed += 0.9;
      game.shake = Math.max(game.shake, clamp(force / 12, 0.08, 1));
      damage(car, (force - 1.35) * (side === 'front' ? 1.35 : side === 'rear' ? 0.55 : 0.75));
    } else damage(car, (force - 1.35) * (side === 'front' ? 5 : 3.6));
  }
  function popTyre(car, i) {
    if (car.vehicle.state.flat[i]) return;
    car.vehicle.state.flat[i] = true;
    if (car === player) { sound.pop(); popup(t('REIFEN PLATT!', 'TYRE BLOWN!'), t('In der Werkstatt gibt es neue', 'The garage has new ones')); } else if (Math.hypot(car.x - player.x, car.z - player.z) < 60) sound.pop();
  }

  // ---------- police ----------
  // TEST: use event-based heat rather than recalculating it from cash every frame.
  const stars = dt => advanceWanted(game, dt, Boolean(jobs.active), !(game.smoke > 0) && (Boolean(game.seen) || cops.some(c => !c.dead && !c.brain.parked && Math.hypot(c.x - player.x, c.z - player.z) < 40)));
  const free = spot => [me(), player, ...cops, ...traffic].every(c => Math.hypot(c.x - spot.x, c.z - spot.z) > 14);
  function addCop(spot, parked = false) {
    // mostly the newest kind of unit, now and then an older one
    const level = clamp(game.stars - (Math.random() < 0.35 ? 1 : 0), 1, 5), tier = TIERS[level];
    const cop = makeCar(tier.kind, tier.color, spot, { police: true, mass: tier.mass, power: tier.power * hard().power });
    Object.assign(cop, { armour: tier.armour, tier, slick: 0, stalled: 0, fire: 2, salvo: 0 });
    cop.brain.parked = parked;
    cops.push(cop);
    return cop;
  }
  function spawnSpot(from, to) {
    // out of view if possible: behind the camera or behind a house
    const p = me();
    const behind = spot => free(spot) && !spot.edge.dirt && (!sight(camera.position.x, camera.position.z, spot.x, spot.z) || (spot.x - p.x) * Math.sin(p.yaw) + (spot.z - p.z) * Math.cos(p.yaw) < 0);
    const spot = streetSpot(p.x, p.z, from, to, Math.random, behind);
    if (Math.cos(spot.yaw) * (p.z - spot.z) + Math.sin(spot.yaw) * (p.x - spot.x) < 0) spot.yaw += Math.PI;
    return spot;
  }
  function roadblock() {
    const spot = ahead(player.x, player.z, player.vx, player.vz, 130);
    if (Math.hypot(spot.x - player.x, spot.z - player.z) < 60) return;
    const road = nearRoad(spot.x, spot.z, 2), width = road.edge?.width ?? 14;
    for (const side of [-1, 1]) addCop({ x: spot.x + Math.cos(spot.yaw) * side * width * 0.24, z: spot.z - Math.sin(spot.yaw) * side * width * 0.24, yaw: spot.yaw + Math.PI / 2 + side * 0.12 }, true);
    popup(t('STRASSENSPERRE', 'ROADBLOCK'), t('voraus', 'ahead'));
  }
  const spikeBar = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.7, metalness: 0.4 });
  const spikeSteel = new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.25, metalness: 1, emissive: 0x333844 });
  const thorn = new THREE.ConeGeometry(0.035, 0.12, 6);
  function layStrip() {
    const spot = ahead(player.x, player.z, player.vx, player.vz, 110);
    if (Math.hypot(spot.x - player.x, spot.z - player.z) < 55) return;
    const road = nearRoad(spot.x, spot.z, 2), width = (road.edge?.width ?? 14) * 0.66;
    const group = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, 0.55), spikeBar);
    group.add(bar);
    const thorns = new THREE.InstancedMesh(thorn, spikeSteel, Math.floor(width / 0.17) * 3);
    const m = new THREE.Matrix4();
    for (let i = 0; i < thorns.count; i++) thorns.setMatrixAt(i, m.makeTranslation(-width / 2 + Math.floor(i / 3) * 0.17 + 0.1, 0.08, (i % 3 - 1) * 0.17));
    group.add(thorns);
    const side = Math.random() > 0.5 ? 1 : -1, shift = (road.edge?.width ?? 14) * 0.16 * side;
    const x = spot.x + Math.cos(spot.yaw) * shift, z = spot.z - Math.sin(spot.yaw) * shift;
    group.position.set(x, heightAt(x, z) + 0.12, z);
    group.rotation.y = spot.yaw;
    scene.add(group);
    spikes.push({ group, x, z, yaw: spot.yaw, width, life: 45 });
    popup(t('NAGELBAND', 'SPIKE STRIP'), t('voraus, weich aus', 'ahead, steer around'));
  }
  function checkStrips(car) {
    for (const strip of spikes) {
      if (Math.abs(car.x - strip.x) > 14 || Math.abs(car.z - strip.z) > 14) continue;
      WHEELS.forEach(([wx, wz], i) => {
        const w = worldPoint(car, wx, -0.6, wz, tmp), dx = w.x - strip.x, dz = w.z - strip.z;
        const across = dx * Math.cos(strip.yaw) - dz * Math.sin(strip.yaw), along = dx * Math.sin(strip.yaw) + dz * Math.cos(strip.yaw);
        if (Math.abs(across) < strip.width / 2 && Math.abs(along) < 0.55 && w.y < heightAt(w.x, w.z) + 0.5) popTyre(car, i);
      });
    }
  }

  // ---------- shooting ----------
  const muzzle = new THREE.Vector3(), hitAt = new THREE.Vector3();
  function shoot(from, accuracy) {
    const distance = Math.hypot(from.x - player.x, from.y - player.y, from.z - player.z), flight = distance / 260;
    const spread = (1.15 + Math.hypot(player.vx, player.vz) * 0.045 + Math.abs(player.vehicle.state.steer) * 1.6) / accuracy;
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * spread;
    hitAt.set(player.x + player.vx * flight + gauss(), player.y, player.z + player.vz * flight + gauss());
    muzzle.set(from.x, from.y, from.z);
    sound.shot(distance, panFor(from.x, from.z));
    tracers.fire(muzzle, hitAt, at => {
      inverse.copy(quat.copy(player.vehicle.body.rotation())).invert();
      const local = tmp.set(at.x - player.x - player.vx * 0.016, 0, at.z - player.z - player.vz * 0.016).applyQuaternion(inverse);
      if (Math.abs(local.x) < 1.0 && Math.abs(local.z) < 2.3 && !game.over) {
        game.hurt = 1;
        for (let i = 0; i < 9; i++) sparks.emit(at.x, at.y + 0.4, at.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 0.3, 0xffd890);
        sound.ricochet(panFor(at.x, at.z));
        damage(player, 1.7 * hard().hurt);
        if (Math.random() < 0.12) player.model.crack();
        if (Math.random() < 0.055) popTyre(player, Math.floor(Math.random() * 4));
        const point = new THREE.Vector3(local.x, 0.25, local.z);
        player.model.dent(point, new THREE.Vector3(0, -1, 0), 0.03, 0.22);
      } else {
        const y = heightAt(at.x, at.z);
        for (let i = 0; i < 5; i++) dust.emit(at.x, y + 0.1, at.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.5, 0x9b8f7a);
      }
    });
  }

  // ---------- your equipment ----------
  const stock = id => garage.save.gadgets[id] ?? 0;
  function nextGadget() {
    const order = GADGETS.map(g => g.id), at = order.indexOf(game.gadget);
    for (let k = 1; k <= order.length; k++) { const id = order[(at + k) % order.length]; if (stock(id) > 0) { game.gadget = id; return; } }
  }
  const oilMaterial = new THREE.MeshStandardMaterial({ color: 0x08080c, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 });
  const empMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.8, 4), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  function spend(id) { garage.save.gadgets[id] = stock(id) - 1; garage.keep(); if (garage.save.gadgets[id] <= 0) nextGadget(); }
  function behindCar(distance) { const x = player.x - Math.sin(player.yaw) * distance, z = player.z - Math.cos(player.yaw) * distance; return { x, y: heightAt(x, z), z }; }
  function useGadget() {
    const id = game.gadget;
    if (game.on !== 'car' || game.over || stock(id) <= 0) return;
    if (id === 'oil') {
      const at = behindCar(4.5), mesh = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24).rotateX(-Math.PI / 2).scale(1, 1, 1.5), oilMaterial);
      mesh.position.set(at.x, at.y + 0.13, at.z); mesh.rotation.y = player.yaw;
      scene.add(mesh); hazards.push({ type: 'oil', x: at.x, z: at.z, mesh, life: 25 });
      sound.splash();
    } else if (id === 'nails') {
      const at = behindCar(5), mesh = new THREE.InstancedMesh(thorn, spikeSteel, 220), m = new THREE.Matrix4();
      for (let i = 0; i < 220; i++) mesh.setMatrixAt(i, m.makeRotationZ((Math.random() - 0.5) * 1.4).setPosition((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 4));
      mesh.position.set(at.x, at.y + 0.16, at.z); mesh.rotation.y = player.yaw;
      scene.add(mesh); hazards.push({ type: 'nails', x: at.x, z: at.z, mesh, life: 30 });
      sound.shift();
    } else if (id === 'emp') {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), empMaterial);
      mesh.position.set(player.x, player.y, player.z);
      scene.add(mesh); hazards.push({ type: 'emp', x: player.x, z: player.z, mesh, life: 0.55 });
      for (const cop of cops) if (Math.hypot(cop.x - player.x, cop.z - player.z) < 32) cop.stalled = 5;
      sound.chime([96, 84, 72, 60], 0.05, 0.16);
    } else if (id === 'mines') {
      const at = behindCar(5), mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.16, 14), spikeSteel);
      mesh.position.set(at.x, at.y + 0.14, at.z);
      scene.add(mesh); hazards.push({ type: 'mine', x: at.x, z: at.z, mesh, life: 60 });
      sound.shift();
    } else if (id === 'smoke') {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), smokeMaterial);
      mesh.position.set(player.x, player.y + 1, player.z);
      scene.add(mesh); hazards.push({ type: 'smoke', x: player.x, z: player.z, mesh, life: 7 });
      game.smoke = 7; game.known.age = 99;
      sound.splash();
    } else if (id === 'shotgun') {
      if (game.reload > 0) return;
      game.reload = 0.8;
      worldPoint(player, 0, 0.5, 1.8, barrel);
      sound.blast(6);
      flames.emit(barrel.x, barrel.y, barrel.z, player.vx, 0, player.vz, 0.1, 0xffc060);
      for (let k = 0; k < 7; k++) { aim.set(player.x + Math.sin(player.yaw + (k - 3) * 0.07) * 26, player.y + 0.5, player.z + Math.cos(player.yaw + (k - 3) * 0.07) * 26); tracers.fire(barrel, aim, at => sparks.emit(at.x, at.y, at.z, 0, 3, 0, 0.2, 0xffd890)); }
      for (const cop of cops) {
        if (cop.dead) continue;
        const dx = cop.x - player.x, dz = cop.z - player.z, d = Math.hypot(dx, dz);
        if (d > 30 || Math.abs(angleDiff(Math.atan2(dx, dz), player.yaw)) > 0.4) continue;
        damage(cop, 38 * (1 - d / 45)); if (Math.random() < 0.55) popTyre(cop, Math.floor(Math.random() * 4)); game.rammed += 0.3;
      }
    } else if (id === 'rockets') {
      if (game.reload > 0) return;
      game.reload = 0.7;
      let target = null, best = 1e9;
      for (const cop of cops) { if (cop.dead) continue; const dx = cop.x - player.x, dz = cop.z - player.z, d = Math.hypot(dx, dz); if (d < 150 && Math.abs(angleDiff(Math.atan2(dx, dz), player.yaw)) < 0.6 && d < best) { best = d; target = cop; } }
      worldPoint(player, 0, 0.9, 1.5, barrel);
      const mesh = new THREE.Mesh(rocketGeometry, rocketMaterial);
      mesh.position.copy(barrel);
      scene.add(mesh);
      rockets.push({ mesh, x: barrel.x, y: barrel.y, z: barrel.z, vx: Math.sin(player.yaw) * 55 + player.vx, vz: Math.cos(player.yaw) * 55 + player.vz, target, life: 4 });
      sound.shot(6, 0);
    } else return;
    spend(id);
  }
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x9aa0a8, transparent: true, opacity: 0.55, depthWrite: false });
  const rocketGeometry = new THREE.CylinderGeometry(0.1, 0.12, 1.2, 8).rotateX(Math.PI / 2), rocketMaterial = new THREE.MeshBasicMaterial({ color: 0xffb04a });
  const rockets = [];
  function explode(x, y, z, radius, hurt) {
    sound.blast(Math.hypot(x - player.x, z - player.z));
    for (let i = 0; i < 40; i++) flames.emit(x, y, z, (Math.random() - 0.5) * 14, Math.random() * 9, (Math.random() - 0.5) * 14, 0.7, Math.random() > 0.5 ? 0xff7a1a : 0xffd24a);
    for (const cop of cops) {
      if (cop.dead) continue;
      const d = Math.hypot(cop.x - x, cop.z - z); if (d > radius) continue;
      damage(cop, hurt * (1 - d / (radius * 1.4))); cop.stalled = Math.max(cop.stalled, 3); popTyre(cop, Math.floor(Math.random() * 4)); game.rammed += 0.5;
      cop.vehicle.body.applyImpulse({ x: (cop.x - x) / (d + 1) * cop.vehicle.mass * 4, y: cop.vehicle.mass * 3, z: (cop.z - z) / (d + 1) * cop.vehicle.mass * 4 }, true);
    }
    game.shake = Math.max(game.shake, 0.4);
  }
  function stepRockets(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]; r.life -= dt;
      if (r.target && !r.target.dead) {
        const dx = r.target.x - r.x, dz = r.target.z - r.z, d = Math.hypot(dx, dz) + 0.01, sp = 62;
        r.vx += ((dx / d) * sp - r.vx) * Math.min(1, dt * 3.5); r.vz += ((dz / d) * sp - r.vz) * Math.min(1, dt * 3.5);
        if (d < 5) r.life = 0;
      }
      r.x += r.vx * dt; r.z += r.vz * dt; r.y = Math.max(heightAt(r.x, r.z) + 0.8, r.y + ((r.target ? r.target.y + 0.5 : r.y) - r.y) * Math.min(1, dt * 4));
      r.mesh.position.set(r.x, r.y, r.z); r.mesh.rotation.y = Math.atan2(r.vx, r.vz);
      flames.emit(r.x - r.vx * 0.02, r.y, r.z - r.vz * 0.02, 0, 0.5, 0, 0.25, 0xff9a3a);
      const hitCop = cops.some(c => !c.dead && Math.hypot(c.x - r.x, c.z - r.z) < 3.4);
      if (hitCop || r.life <= 0) { explode(r.x, r.y, r.z, 11, 160); scene.remove(r.mesh); rockets.splice(i, 1); }
    }
  }
  const barrel = new THREE.Vector3(), aim = new THREE.Vector3();
  /** The gun on your bonnet: aims a little by itself at what is roughly ahead. */
  function fire() {
    if (game.reload > 0 || game.gadget !== 'blaster' || game.on !== 'car' || game.over || stock('blaster') <= 0) return;
    game.reload = 0.14;
    const inSights = (x, z) => { const dx = x - player.x, dz = z - player.z, d = Math.hypot(dx, dz); return d < 80 && Math.abs(angleDiff(Math.atan2(dx, dz), player.yaw)) < 0.24 ? d : 1e9; };
    let target = null, best = 1e9;
    for (const cop of cops) { if (cop.dead) continue; const d = inSights(cop.x, cop.z); if (d < best) { best = d; target = cop; } }
    for (const heli of helis) { if (!heli.state.active) continue; const d = inSights(heli.state.x, heli.state.z); if (d < best) { best = d; target = heli; } }
    worldPoint(player, 0, 0.42, 1.7, barrel);
    if (target?.state) aim.set(target.state.x, target.state.y, target.state.z);
    else if (target) aim.set(target.x, target.y + 0.2, target.z);
    else aim.set(player.x + Math.sin(player.yaw) * 70 + (Math.random() - 0.5) * 3, player.y + 0.4, player.z + Math.cos(player.yaw) * 70 + (Math.random() - 0.5) * 3);
    spend('blaster');
    sound.shot(6, 0);
    flames.emit(barrel.x, barrel.y, barrel.z, player.vx, 0, player.vz, 0.06, 0xffd070);
    tracers.fire(barrel, aim, at => {
      for (let i = 0; i < 6; i++) sparks.emit(at.x, at.y, at.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 0.3, 0xffd890);
      if (!target || Math.random() > 0.85) return;
      if (target.state) {
        if (++game.heliHits < 30) return;
        game.heliHits = 0; game.heliGone = 45; game.rammed += 2;
        sound.blast(Math.hypot(at.x - player.x, at.z - player.z));
        for (let i = 0; i < 60; i++) flames.emit(at.x, at.y, at.z, (Math.random() - 0.5) * 16, (Math.random() - 0.3) * 12, (Math.random() - 0.5) * 16, 0.9, Math.random() > 0.5 ? 0xff7a1a : 0xffd24a);
        target.show(false, player);
        popup(t('HUBSCHRAUBER DREHT AB', 'HELICOPTER BACKS OFF'));
      } else if (!target.dead) {
        damage(target, 9);
        if (Math.random() < 0.06) popTyre(target, Math.floor(Math.random() * 4));
        if (Math.random() < 0.1) target.model.crack();
        game.rammed += 0.06;
      }
    });
  }
  function stepHazards(dt) {
    game.reload = Math.max(0, game.reload - dt);
    game.smoke = Math.max(0, (game.smoke || 0) - dt);
    stepRockets(dt);
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.life -= dt;
      if (h.type === 'emp') h.mesh.scale.setScalar(1 + (0.55 - h.life) * 55);
      else if (h.type === 'smoke') { h.mesh.scale.setScalar(2 + (7 - h.life) * 3.2); h.mesh.material.opacity = Math.min(0.55, h.life / 3); }
      else if (h.type === 'mine') { if (cops.some(c => !c.dead && Math.hypot(c.x - h.x, c.z - h.z) < 3.8)) { explode(h.x, heightAt(h.x, h.z) + 0.5, h.z, 10, 170); h.life = 0; } }
      else for (const cop of cops) {
        if (Math.hypot(cop.x - h.x, cop.z - h.z) > 3.6) continue;
        if (h.type === 'oil' && cop.slick <= 0) { cop.slick = 2.6; cop.vehicle.body.applyTorqueImpulse({ x: 0, y: (Math.random() < 0.5 ? -1 : 1) * cop.vehicle.mass * 2.2, z: 0 }, true); }
        if (h.type === 'nails') { popTyre(cop, 0); popTyre(cop, 1); }
      }
      if (h.life <= 0) { scene.remove(h.mesh); if (h.mesh.geometry !== thorn) h.mesh.geometry.dispose(); hazards.splice(i, 1); }
    }
  }

  // ---------- traffic ----------
  const TRAFFIC_COLORS = [0x2f5fae, 0xc9c8c2, 0x5b6068, 0x1d1f24, 0x2f6a4e, 0xcf9b2c, 0x7b2230, 0x8fa4bd];
  function placeTraffic(item, from = 70, to = 240) {
    const focus = me();
    const spot = streetSpot(focus.x, focus.z, from, to, Math.random, s => free(s) && !s.edge.dirt && s.edge.length > 30);
    startRoute(item, spot.edge, spot.i, Math.random() > 0.5);
    const [x, z] = item.path[0], [nx, nz] = item.path[Math.min(2, item.path.length - 1)], yaw = Math.atan2(nx - x, nz - z);
    Object.assign(item, { wreck: false, cruise: 10 + Math.random() * 6, last: null, now: 0, x, z, yaw, vx: 0, vz: 0 });
    item.body.setTranslation({ x, y: heightAt(x, z) + 0.7, z }, true);
    item.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true); item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setEnabledRotations(false, true, false, true);
    item.collider.setFriction(0);
    item.model.repair();
  }
  function addTraffic() {
    const kind = ['sedan', 'sedan', 'suv', 'compact', 'compact', 'pickup', 'muscle'][Math.floor(Math.random() * 7)];
    const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
    const model = createCarModel(kind, color, { detail: false });
    scene.add(model.root);
    const body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false));
    const collider = physics.createCollider(RAPIER.ColliderDesc.roundCuboid(0.8, 0.52, 2.08, 0.1).setTranslation(0, -0.025, 0).setMass(1350).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
    const item = { model, body, collider, kind, color, x: 0, z: 0, yaw: 0, path: [], stops: [] };
    traffic.push(item);
    placeTraffic(item);
    return item;
  }
  function setTraffic() {
    const count = phone ? Math.round(set.traffic * 0.6) : set.traffic;
    while (traffic.length > count) {
      const item = traffic.pop();
      physics.removeRigidBody(item.body);
      scene.remove(item.model.root);
      item.model.dispose();
    }
    while (traffic.length < count) addTraffic();
  }
  function driveTraffic(item, dt, others) {
    const p = item.body.translation(), v = item.body.linvel();
    item.x = p.x; item.z = p.z; item.vx = v.x; item.vz = v.z;
    if (item.last && Math.hypot(v.x - item.last.x, v.z - item.last.z) > 2.3) {
      // hit: from now on it is just a heavy thing that slides and tumbles
      const force = Math.hypot(v.x - item.last.x, v.z - item.last.z);
      item.wreck = true; item.last = null;
      item.body.setEnabledRotations(true, true, true, true);
      item.collider.setFriction(0.7);
      item.collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Average);
      const local = new THREE.Vector3(player.x - p.x, 0, player.z - p.z).applyQuaternion(inverse.copy(quat.copy(item.body.rotation())).invert());
      if (local.lengthSq() < 40) item.model.dent(local.clone().clampLength(0, 2.2), local.clone().normalize().negate(), clamp(force * 0.045, 0.1, 0.4), 1.3);
      item.model.crack();
    }
    if (item.wreck) return;
    const q = item.body.rotation();
    item.yaw = Math.atan2(2 * q.w * q.y, 1 - 2 * q.y * q.y);
    const next = drive(item, others, world.time, dt);
    tidy(item);
    item.body.setAngvel({ x: 0, y: next.turn, z: 0 }, true);
    item.last = { x: Math.sin(item.yaw) * next.speed, y: v.y, z: Math.cos(item.yaw) * next.speed };
    item.body.setLinvel(item.last, true);
    item.now = next.speed;
  }

  // ---------- on foot, and getting in and out ----------
  const boxAt = (x, z) => buildings.find(b => b.kind !== 'hangar' && Math.abs(x - b.x) < b.w / 2 + 0.35 && Math.abs(z - b.z) < b.d / 2 + 0.35);
  function walk(dt, keys) {
    walker.yaw -= keys.steer * dt * 2.7;
    walker.speed = damp(walker.speed, (keys.up - keys.down * 0.6) * (keys.boost ? 6.5 : 2.7), 9, dt);
    walker.vx = Math.sin(walker.yaw) * walker.speed; walker.vz = Math.cos(walker.yaw) * walker.speed;
    const x = walker.x + walker.vx * dt, z = walker.z + walker.vz * dt;
    // walls and water: slide along on whichever axis is still free
    if (!boxAt(x, walker.z) && insideness(x, walker.z) > 0.5) walker.x = x;
    if (!boxAt(walker.x, z) && insideness(walker.x, z) > 0.5) walker.z = z;
    for (const car of [player, ...traffic, ...cops]) {
      const dx = walker.x - car.x, dz = walker.z - car.z, d = Math.hypot(dx, dz);
      if (d < 1.8 && d > 0.01) { walker.x = car.x + dx / d * 1.8; walker.z = car.z + dz / d * 1.8; }
    }
    walker.y = heightAt(walker.x, walker.z) + 0.1;
  }
  /** What could be got into from here. */
  function reachable() {
    if (game.over) return null;
    if (game.on === 'car') return Math.hypot(player.vx, player.vz) < 4 ? { type: 'leave' } : null;
    if (game.on !== 'foot') {
      const c = crafts[game.on].state;
      if (game.on === 'boat') return insideness(c.x, c.z) > -12 ? { type: 'leave' } : null;
      return c.ground && Math.hypot(c.vx, c.vz) < 4 ? { type: 'leave' } : null;
    }
    const near = (x, z, r) => Math.hypot(x - walker.x, z - walker.z) < r;
    if (near(player.x, player.z, 4.2)) return { type: 'car' };
    for (const [name, craft] of Object.entries(crafts)) if (near(craft.state.x, craft.state.z, name === 'boat' ? 12 : name === 'plane' ? 7 : 5.5)) return { type: 'craft', name };
    const other = traffic.find(item => !item.wreck && near(item.x, item.z, 3.6));
    return other ? { type: 'take', item: other } : null;
  }
  const CRAFT_NAMES = { plane: t('Flugzeug', 'plane'), heli: t('Hubschrauber', 'helicopter'), heli2: t('Hubschrauber', 'helicopter'), boat: t('Boot', 'boat') };
  function leaveTo(x, z, yaw) {
    game.on = 'foot';
    Object.assign(walker, { x, z, y: heightAt(x, z), yaw, speed: 0, vx: 0, vz: 0 });
    camYaw = yaw;
  }
  function interact() {
    const what = reachable();
    if (!what) return;
    sound.shift();
    if (what.type === 'leave') {
      if (game.on === 'car') leaveTo(player.x + Math.cos(player.yaw) * 1.9, player.z - Math.sin(player.yaw) * 1.9, player.yaw);
      else {
        const c = crafts[game.on].state;
        let x = c.x + Math.cos(c.yaw) * 2.6, z = c.z - Math.sin(c.yaw) * 2.6;
        if (game.on === 'boat') search: for (let r = 3; r < 22; r += 1.5) for (let a = 0; a < 6.3; a += 0.4) {
          if (insideness(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r) < 1.5) continue;
          x = c.x + Math.sin(a) * r; z = c.z + Math.cos(a) * r;
          break search;
        }
        leaveTo(x, z, c.yaw);
      }
    } else if (what.type === 'car') game.on = 'car';
    else if (what.type === 'craft') {
      game.on = what.name;
      popup(CRAFT_NAMES[what.name].toUpperCase(), what.name === 'boat' ? t('W S Gas, A D lenken', 'W S throttle, A D steer') : what.name === 'plane' ? t('W Schub, Leertaste ziehen, Shift drücken', 'W throttle, Space pull up, Shift push down') : t('Leertaste steigen, Shift sinken', 'Space up, Shift down'));
    } else {
      // someone else's car: it is yours until you visit your garage again
      const item = what.item, spot = { x: item.x, z: item.z, yaw: item.yaw }, { kind, color } = item;
      placeTraffic(item, 120, 260);
      for (let i = debris.length - 1; i >= 0; i--) if (debris[i].owner === player) removeDebris(i);
      removeCar(player);
      player = makeCar(kind, color, spot, { mass: 1450, power: 0.95, top: 62 });
      player.spec = { id: 'borrowed', shape: kind, color, name: t('Geliehener Wagen', 'Borrowed car'), power: 0.95, grip: 1, armour: 1, nitro: 1 };
      player.vehicle.state.manual = set.manual;
      read(player);
      cockpit.paint.color.set(color);
      game.on = 'car';
      if (cops.some(c => !c.dead && c.brain.sees)) game.rammed += 3;
    }
  }
  function wreckCraft(event) {
    const c = crafts[game.on].state;
    if (event === 'splash') {
      sound.splash();
      for (let i = 0; i < 60; i++) dust.emit(c.x + (Math.random() - 0.5) * 5, 0.2, c.z + (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 8, 4 + Math.random() * 8, (Math.random() - 0.5) * 8, 1.2, 0xd8eeff);
      end('sunk');
    } else if (game.on === 'boat') game.shake = 0.5;
    else {
      sound.blast(0);
      game.shake = 1;
      for (let i = 0; i < 90; i++) flames.emit(c.x, c.y, c.z, (Math.random() - 0.5) * 18, Math.random() * 12, (Math.random() - 0.5) * 18, 1.1, Math.random() > 0.5 ? 0xff7a1a : 0xffd24a);
      for (let i = 0; i < 40; i++) smoke.emit(c.x, c.y + 1, c.z, (Math.random() - 0.5) * 7, 2 + Math.random() * 5, (Math.random() - 0.5) * 7, 2.4, 0x2a2b30);
      end('crashed');
    }
  }

  // ---------- one step of the world ----------
  const feel = (unit, angle, reach) => {
    const dx = Math.sin(unit.yaw + angle), dz = Math.cos(unit.yaw + angle), sx = unit.x + dx * 2.5, sz = unit.z + dz * 2.5;
    const rise = (heightAt(sx + dx * reach, sz + dz * reach) - heightAt(sx, sz)) / reach;
    const hit = physics.castRay(new RAPIER.Ray({ x: sx, y: unit.y + 0.2, z: sz }, { x: dx, y: rise, z: dz }), reach, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
    return hit ? hit.timeOfImpact : reach;
  };

  const sensed = keys => ({ ...keys, steer: clamp(keys.steer * set.steering / 100, -1, 1) });
  let frameStage = 'initialization';
  function step(dt, raw) {
    frameStage = 'physics: read bodies';
    const keys = sensed(raw);
    const driving = !game.over;
    read(player);
    for (const cop of cops) read(cop);
    if (driving && game.on === 'foot') walk(dt, keys);
    for (const [name, craft] of Object.entries(crafts)) {
      const mine = game.on === name;
      const event = craft.update(dt, { up: keys.up, down: keys.down, steer: keys.steer, climb: keys.jumpHeld, dive: keys.boost, boost: keys.boost }, mine && driving);
      if (event && mine && driving) wreckCraft(event);
    }
    const p = me();
    const playerView = { x: p.x, y: p.y, z: p.z, vx: p.vx, vz: p.vz, yaw: p.yaw };

    // who can see you?
    game.seen = !(game.smoke > 0) && cops.some(c => !c.dead && c.brain.sees) || helis.some(h => h.state.active && Math.hypot(h.state.aimX - p.x, h.state.aimZ - p.z) < 14);
    if (game.seen) Object.assign(game.known, { x: p.x, z: p.z, vx: p.vx, vz: p.vz, age: 0 }); else game.known.age += dt;

    // your car
    const state = player.vehicle.state;
    const seated = driving && game.on === 'car';
    const boosting = seated && keys.boost && game.nitro > 0 && keys.up > 0;
    game.nitro = clamp(game.nitro + (boosting ? -26 / player.spec.nitro : 3.5) * dt, 0, 100);
    state.engine = player.health <= 0 ? 0 : player.health < 55 ? 0.45 + player.health / 100 : 1;
    state.handbrake = seated ? keys.jumpHeld : driving;
    state.assist = set.assist / 100;
    state.tyres = player.spec.grip * weather.grip;
    player.controls = seated
      ? { throttle: keys.up, brake: keys.down, steer: keys.steer, handbrake: keys.jumpHeld, boost: boosting }
      : { throttle: 0, brake: driving ? 0 : 0.25, steer: 0, handbrake: driving, boost: false };
    const gearBefore = state.gear;
    frameStage = "physics: player vehicle controller";
    player.vehicle.step(player.controls, dt);
    if (state.gear !== gearBefore && seated) sound.shift();
    if (seated && keys.fireHeld) fire();

    frameStage = "physics: NPC vehicle controllers";
    // the police
    const ctx = { player: playerView, known: game.known, stars: Math.max(1, game.stars), sight, feel, units: cops, random: Math.random };
    game.dispatchIn -= dt;
    if (game.dispatchIn <= 0) { dispatch(cops, ctx); game.dispatchIn = 0.8; }
    for (const cop of cops) {
      cop.controls = think(cop, ctx, dt);
      cop.slick = Math.max(0, cop.slick - dt); cop.stalled = Math.max(0, cop.stalled - dt);
      cop.vehicle.state.engine = cop.dead || cop.stalled > 0 ? 0 : cop.health < 50 ? 0.6 : 1;
      cop.vehicle.state.tyres = weather.grip * (cop.slick > 0 ? 0.25 : 1);
      if (cop.stalled > 0) {
        cop.controls = { throttle: 0, brake: 0.3, steer: 0, handbrake: false, boost: false };
        if (Math.random() < 0.25) sparks.emit(cop.x + (Math.random() - 0.5) * 2, cop.y + 0.6, cop.z + (Math.random() - 0.5) * 2, 0, 1.5, 0, 0.2, 0x77c8ff);
      }
      cop.vehicle.state.handbrake = cop.controls.handbrake;
      if (cop.vehicle.state.upsideDown > 2.5 && !cop.dead && Math.hypot(cop.x - p.x, cop.z - p.z) > 18) cop.vehicle.recover();
      cop.vehicle.step(cop.controls, dt);
      // the armed units shoot at your car, never at you on foot
      const gun = cop.tier.gun;
      if (gun && seated && game.stars >= 3 && !cop.dead && cop.stalled <= 0 && cop.brain.sees) {
        const d = Math.hypot(cop.x - player.x, cop.z - player.z);
        cop.fire -= dt;
        if (cop.fire <= 0 && d > 8 && d < gun.range) {
          shoot({ x: cop.x, y: cop.y + 0.8, z: cop.z }, gun.accuracy);
          cop.salvo = cop.salvo > 0 ? cop.salvo - 1 : gun.burst - 1;
          cop.fire = cop.salvo > 0 ? 0.12 : gun.every + Math.random();
        }
      }
    }
    for (const racer of jobs.racers) {
      read(racer);
      racer.vehicle.state.handbrake = racer.controls.handbrake;
      racer.vehicle.state.tyres = weather.grip;
      racer.vehicle.step(racer.controls, dt);
    }
    const others = [player, ...cops, ...traffic, ...jobs.racers];
    if (game.on === 'foot') others.push(walker);
    for (const item of traffic) driveTraffic(item, dt, others);
    stepHazards(dt);

    frameStage = 'physics: capture live vehicle state';
    velocityBefore.clear();
    for (const car of [player, ...cops, ...jobs.racers]) {
      if (retiredCars.has(car)) continue;
      poles(car);
      if (retiredCars.has(car)) continue;
      velocityBefore.set(car, car.vehicle.body.linvel());
      const p = car.vehicle.body.translation(), q = car.vehicle.body.rotation();
      car.prevPos.set(p.x, p.y, p.z); car.prevRot.set(q.x, q.y, q.z, q.w);
    }
    frameStage = 'physics: Rapier world.step';
    physics.step();
    frameStage = 'physics: collision processing';
    for (const [car, before] of velocityBefore) {
      if (retiredCars.has(car)) continue;
      const after = car.vehicle.body.linvel();
      car.cooldown = Math.max(0, car.cooldown - dt);
      impact(car, { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z });
      if (retiredCars.has(car)) continue;
      read(car);
      checkStrips(car);
    }

    // into the sea
    if (driving && game.on === 'car' && player.y < -0.35) { sound.splash(); end('sunk'); for (let i = 0; i < 60; i++) dust.emit(player.x + (Math.random() - 0.5) * 4, 0.1, player.z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6, 3 + Math.random() * 7, (Math.random() - 0.5) * 6, 1.2, 0xd8eeff); }
    if (player.y < -0.2) { const v = player.vehicle.body.linvel(); player.vehicle.body.setLinvel({ x: v.x * 0.96, y: v.y * 0.9, z: v.z * 0.96 }, true); }

    if (!driving) { game.over += dt; return; }
    game.time += dt;
    const here = me();
    const speed = Math.hypot(here.vx, here.vz);
    game.top = Math.max(game.top, speed);

    frameStage = "physics: wanted state and vehicle removal";
    // stars
    const previousLevel = game.stars;
    const level = stars(dt);
    if (level > game.stars) {
      if (!game.stars) game.known.age = 0;   // they have just noticed you: the search starts now
      popup(`${t('FAHNDUNGSSTUFE', 'WANTED LEVEL')} ${level}`, de ? TIERS[level].de : TIERS[level].en);
      sound.chime([57, 64, 69, 76], 0.11, 0.13);
    }
    game.stars = level;
    // TEST: finish the arcade objective when its countdown reaches zero.
    if (game.loot && !jobs.active && level !== previousLevel) {
      game.routeIn = 0;
      if (level === 0) {
        game.rammed = 0; game.wantedRams = 0; game.forced = 0;
        for (const cop of cops.splice(0)) removeCar(cop);
        game.seen = false; game.known.age = 99;
        popup(t('FAHNDUNG BEENDET', 'WANTED LEVEL CLEARED'), t('Zur Werkstatt', 'Return to garage'));
      }
    }

    // new patrols
    game.spawn -= dt;
    const active = cops.filter(c => !c.dead && !c.brain.parked).length;
    const most = level ? Math.max(1, WANTED_COPS[level] + hard().cops) : 0;
    // no new patrols while you are out of sight: that is what makes losing them possible
    if (game.spawn <= 0 && (game.seen || game.known.age < 6) && active < (phone ? Math.min(4, most) : most)) { addCop(spawnSpot(110, 220)); game.spawn = Math.max(2.5, 8 - level); }
    for (let i = cops.length - 1; i >= 0; i--) {
      const cop = cops[i], d = Math.hypot(cop.x - here.x, cop.z - here.z);
      cop.deadFor = cop.dead ? cop.deadFor + dt : 0;
      if (cop.y < -1 || d > (cop.brain.parked ? 260 : 340) || (cop.deadFor > 14 && d > 60) || (cop.brain.jams > 5 && d > 90) || (!level && d > 50)) { removeCar(cop); cops.splice(i, 1); }
    }
    const inCar = game.on === 'car';
    if (level >= 2 && inCar) { game.block -= dt; if (game.block <= 0 && speed > 12 && game.seen) { roadblock(); game.block = 42 - level * 4; } }
    if (level >= 3 && inCar) { game.spike -= dt; if (game.spike <= 0 && speed > 12 && game.seen) { layStrip(); game.spike = 38 - level * 4; } }
    for (let i = spikes.length - 1; i >= 0; i--) { spikes[i].life -= dt; if (spikes[i].life <= 0) { scene.remove(spikes[i].group); spikes[i].group.traverse(o => { if (o.isMesh && o.geometry !== thorn) o.geometry.dispose(); }); spikes.splice(i, 1); } }
    game.heliGone = Math.max(0, game.heliGone - dt);
    helis[0].show(level >= 3 && !game.heliGone, here);
    helis[1].show(level >= 5 && !game.heliGone, { x: here.x + 320, z: here.z + 300 });

    // lost them?
    if (!game.loot && game.known.age > 14 && (game.rammed > 0 || (game.forced && !jobs.active))) {
      game.rammed = 0; game.forced = 0;
      popup(t('ABGEHÄNGT', 'LOST THEM'), game.loot ? t('Sie suchen noch', 'They are still searching') : '');
    }

    // caught
    const holding = level > 0 && (inCar || game.on === 'foot') && speed < 3 && cops.some(c => !c.dead && Math.hypot(c.x - here.x, c.z - here.z) < (inCar ? 8 : 4));
    game.bust = clamp(game.bust + (holding ? dt / hard().bust : -dt / 1.5));
    if (game.bust >= 1) end('busted');

    frameStage = "physics: garage and objective update";
    heists(dt, speed);
    game.job = jobs.update(dt, { x: here.x, y: here.y, z: here.z, speed });

    for (let i = traffic.length - 1; i >= 0; i--) {
      const item = traffic[i], d = Math.hypot(item.x - here.x, item.z - here.z);
      if (d > 270 || (item.wreck && d > 130) || item.body.translation().y < -2) placeTraffic(item, 110, 250);
    }
  }

  function heists(dt, speed) {
    for (const [id, left] of game.cooldown) { if (left <= dt) game.cooldown.delete(id); else game.cooldown.set(id, left - dt); }
    const here = game.on === 'car' && !jobs.active && HEISTS.find(h => !game.cooldown.has(h.id) && Math.hypot(h.x - player.x, h.z - player.z) < 5.6);
    if (here && speed < 2.5) {
      if (game.heist !== here) { game.heist = here; game.progress = 0; }
      game.progress += dt / here.seconds;
      if (Math.floor(game.progress * here.seconds * 3) !== Math.floor((game.progress - dt / here.seconds) * here.seconds * 3)) audio.tone(520 + game.progress * 600, { length: 0.06, type: 'square', gain: 0.05 });
      if (game.progress >= 1) {
        collectLoot(game, here.loot, here.x, here.z);
        game.picked = null;
        game.cooldown.set(here.id, 150);
        game.heist = null; game.progress = 0;
        // the alarm tells them where you are
        Object.assign(game.known, { x: player.x, z: player.z, vx: 0, vz: 0, age: 0 });
        popup(`+ ${money(here.loot)}`, t('Folge der blauen Route. Fahndung läuft ab.', 'Follow the blue route. Wanted timer active.'));
        sound.chime([72, 76, 79, 84, 88], 0.07, 0.14);
        if (cops.filter(c => !c.dead).length < 2) addCop(spawnSpot(90, 150));
      }
    } else if (game.heist) { game.progress -= dt * 0.8; if (game.progress <= 0) { game.heist = null; game.progress = 0; } }

    const home = game.on === 'car' && Math.hypot(HIDEOUT.x - player.x, HIDEOUT.z - player.z) < 6;
    if (home && speed < 2.5) {
      const watched = game.loot ? game.stars > 0 || game.wantedHeat > 0 : game.seen || cops.some(c => !c.dead && Math.hypot(c.x - player.x, c.z - player.z) < 45);
      const hurt = player.health < 100 || player.vehicle.state.flat.some(Boolean) || Object.values(player.zones).some(Boolean);
      if (!game.atHome) {
        game.atHome = true;
        if (watched) popup(t('WERKSTATT GESPERRT', 'GARAGE LOCKED'), game.loot ? t('Warte auf null Sterne', 'Complete the wanted countdown') : t('Erst abhängen, dann in die Werkstatt', 'Lose them before using the garage'));
      }
      if (!watched && (game.loot || hurt || player.spec.id === 'borrowed')) {
        const had = game.loot ? bankLoot(game, garage) : 0;
        game.run += had;
        game.loot = 0; game.rammed = 0; game.forced = 0; game.stars = 0; game.nitro = 100;
        applyCar();
        repair();
        for (let i = cops.length - 1; i >= 0; i--) { removeCar(cops[i]); cops.splice(i, 1); }
        game.spawn = 14; game.known.age = 99;
        if (game.run > garage.save.best) { garage.save.best = game.run; garage.keep(); }
        popup(had ? `${money(had)} ${t('GESICHERT', 'BANKED')}` : t('REPARIERT', 'REPAIRED'), t('Auto wie neu', 'Good as new'));
        sound.chime([60, 64, 67, 72, 76], 0.1, 0.14);
      }
    } else if (!home) game.atHome = false;
  }
  function repair() {
    player.health = 100;
    player.vehicle.state.flat = [false, false, false, false];
    player.model.repair();
    Object.assign(player.zones, { front: 0, rear: 0, left: 0, right: 0 });
    for (let i = debris.length - 1; i >= 0; i--) if (debris[i].owner === player) removeDebris(i);
  }

  // ---------- picture ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), lerped = new THREE.Vector3(), turned = new THREE.Quaternion();
  let camYaw = 0, now = 0, shore = 0;
  // near, far, first person, from above
  const VIEWS = [{ back: 6.4, up: 2.1, ahead: 4, high: 0.8 }, { back: 10.5, up: 3.9, ahead: 6, high: 0.9 }, {}, { back: 3, up: 34, ahead: 5, high: 0 }];
  const FOOT_VIEWS = [{ back: 4.2, up: 2.3, ahead: 3, high: 1.3 }, { back: 8, up: 4, ahead: 4, high: 1.1 }, {}, { back: 2, up: 24, ahead: 3, high: 0 }];

  function place(car, dt, alpha, brake) {
    car.model.follow(car.vehicle, dt, { brake, lights: game.lights && !car.dead });
    lerped.copy(car.model.root.position);
    car.model.root.position.lerpVectors(car.prevPos, lerped, alpha);
    turned.copy(car.model.root.quaternion);
    car.model.root.quaternion.slerpQuaternions(car.prevRot, turned, alpha);
  }

  function effects(car, dt) {
    const s = car.vehicle.state, speed = Math.hypot(car.vx, car.vz);
    const road = nearRoad(car.x, car.z), paved = (road.edge && road.distance < road.edge.width / 2 + 0.5) || inPad(car.x, car.z);
    for (let side = 0; side < 2; side++) {
      const i = 2 + side, [wx, wz] = WHEELS[i];
      const w = worldPoint(car, wx, -0.6, wz), ground = heightAt(w.x, w.z), touching = car.vehicle.controller.wheelIsInContact(i);
      const sliding = touching && (s.slip > 5 || (car.controls.handbrake && speed > 8) || (s.flat[i] && speed > 6) || (car.controls.throttle > 0.9 && speed < 7 && speed > 0.5) || (car.controls.brake > 0.8 && speed > 18));
      if (sliding && paved) {
        const point = { x: w.x, y: Math.max(ground + 0.12, w.y - 0.02), z: w.z };
        if (car.skids[side]) skid(car.skids[side], point, 0.24);
        car.skids[side] = point;
        if (Math.random() < 0.5) smoke.emit(w.x, w.y + 0.1, w.z, car.vx * 0.2 + (Math.random() - 0.5) * 1.5, 0.5, car.vz * 0.2 + (Math.random() - 0.5) * 1.5, 1 + Math.random(), 0xbfc3cc);
        if (s.flat[i] && speed > 8) sparks.emit(w.x, w.y, w.z, car.vx * 0.6, Math.random() * 2, car.vz * 0.6, 0.35, 0xffa840);
      } else car.skids[side] = null;
      if (touching && !paved && speed > 5 && Math.random() < speed / 45) dust.emit(w.x, w.y + 0.05, w.z, car.vx * 0.25 + Math.random() - 0.5, 0.6 + Math.random(), car.vz * 0.25 + Math.random() - 0.5, 0.9, insideness(w.x, w.z) < 40 ? 0xd9c08c : 0x8a7a55);
    }
    // a damaged engine smokes, a dying one burns
    if (car.health < 55) {
      const e = worldPoint(car, (Math.random() - 0.5) * 0.7, 0.3, 1.5);
      if (Math.random() < (55 - car.health) / 55) smoke.emit(e.x, e.y, e.z, car.vx * 0.5, 1.4, car.vz * 0.5, 1.6, car.health < 28 ? 0x2a2b30 : 0x9a9da6);
      if (car.health < 14 && Math.random() < 0.8) flames.emit(e.x, e.y - 0.1, e.z, car.vx * 0.7 + (Math.random() - 0.5), 1 + Math.random(), car.vz * 0.7 + (Math.random() - 0.5), 0.35, Math.random() > 0.4 ? 0xff7a1a : 0xffd24a);
    }
    if (car.controls.boost) for (const side of [-0.52, 0.52]) {
      const e = worldPoint(car, side, -0.36, -2.4), back = turn({ x: 0, y: 0, z: -1 }, car.vehicle.body.rotation());
      flames.emit(e.x, e.y, e.z, car.vx + back.x * 7, car.vy, car.vz + back.z * 7, 0.09, Math.random() > 0.4 ? 0x55a8ff : 0xffa040);
    }
  }

  function draw(dt, alpha, keys) {
    now += dt;
    read(player);
    for (const cop of cops) read(cop);
    place(player, dt, alpha, player.controls.brake);
    for (const racer of jobs.racers) { place(racer, dt, alpha, racer.controls.brake); effects(racer, dt); }
    for (const cop of cops) { place(cop, dt, alpha, cop.controls.brake); cop.model.bar(now + cop.phase, !cop.dead); effects(cop, dt); }
    effects(player, dt);
    for (const item of traffic) {
      const p = item.body.translation(), q = item.body.rotation();
      item.model.root.position.set(p.x, p.y, p.z);
      item.model.root.quaternion.set(q.x, q.y, q.z, q.w);
      item.model.roll(item.wreck ? 0 : item.now ?? 0, dt);
    }
    for (const piece of debris) {
      const p = piece.body.translation(), q = piece.body.rotation();
      piece.object.position.set(p.x, p.y, p.z);
      piece.object.quaternion.set(q.x, q.y, q.z, q.w);
    }

    // police lights on the surroundings
    const near = cops.filter(c => !c.dead).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
    flashers.forEach((light, i) => {
      const cop = near[i], phase = cop && Math.floor((now + cop.phase) * 9) % 4;
      light.intensity = cop && game.mode !== 'menu' ? 60 : 0;
      if (!cop) return;
      light.color.set(phase < 2 ? 0xff2210 : 0x1848ff);
      light.position.set(cop.x, cop.y + 1.4, cop.z);
    });
    const root = player.model.root, f = tmp.set(0, 0, 1).applyQuaternion(root.quaternion);
    headlight.position.copy(root.position).addScaledVector(f, 2.2); headlight.position.y += 0.15;
    headlight.target.position.copy(root.position).addScaledVector(f, 22); headlight.target.position.y -= 1.2;
    const beams = player.model.lamps.head.filter(l => !l.dead).length;
    headlight.intensity = game.lights ? (set.time === 'night' ? 380 : 210) * beams : 0;

    // helicopters
    const self = me();
    for (const heli of helis) {
      const gun = heli.update(dt, { x: game.seen ? self.x : game.known.x, y: self.y, z: game.seen ? self.z : game.known.z, vx: game.seen ? self.vx : 0, vz: game.seen ? self.vz : 0 }, { sees: game.known.age < 2, gun: game.stars >= 4 && !game.over && game.mode === 'play' && game.on === 'car', ground: heightAt(heli.state.x, heli.state.z) });
      if (gun) shoot(gun, 0.85);
    }
    tracers.update(dt);

    // camera
    const speed = Math.hypot(self.vx, self.vz);
    const onFoot = game.on === 'foot', inCraft = game.on !== 'car' && !onFoot;
    if (onFoot) figure.set(walker.x, walker.y, walker.z, walker.yaw, Math.abs(walker.speed), dt);
    const previewActive = game.mode === 'panel' && game.panel === 'dealer' && dealerPreview !== null;
    const at = previewActive ? dealerPreview.root.position : onFoot ? figure.root.position : inCraft ? crafts[game.on].root.position : root.position;
    const view = (onFoot ? FOOT_VIEWS : VIEWS)[game.cam];
    const showroom = game.mode === 'menu' || game.mode === 'panel';
    const inside = !showroom && game.cam === 2;
    const cab = inside && game.on === 'car';
    figure.root.visible = onFoot && !inside;
    player.model.root.visible = !cab && !previewActive;
    if (dealerPreview) dealerPreview.root.visible = previewActive;
    cockpit.group.visible = cab;
    for (const [name, craft] of Object.entries(crafts)) if (craft.canopy) craft.canopy.visible = !(inside && game.on === name);
    const stretch = game.cam < 2 ? set.distance / 100 : 1;
    if (showroom) {
      // the panel stands beside the car on wide screens and above the cards on narrow ones (same limit as the style sheet)
      const a = now * 0.14 + 2.3, shop = game.mode === 'panel' && game.panel === 'dealer', side = innerWidth > 760, reach = shop ? (side ? 8.8 : 9.8) : 7.2;
      camPos.set(at.x + Math.sin(a) * reach, at.y + (shop ? 1.9 : 1.25), at.z + Math.cos(a) * reach);
      const aside = side ? (shop ? 2.7 : 1.9) : 0;
      camLook.set(at.x - Math.cos(a) * aside, at.y + 0.05 - (shop && !side ? 1.6 : 0), at.z + Math.sin(a) * aside);
      camYaw = self.yaw;
      camera.position.copy(camPos);
      camera.up.set(0, 1, 0);
      camera.lookAt(camLook);
    } else if (inCraft) {
      crafts[game.on].camera(game.cam === 3 ? 1 : game.cam, camPos, camLook);
      if (inside) { camera.position.copy(camPos); camera.up.set(0, 1, 0).applyQuaternion(crafts[game.on].root.quaternion); }
      else { camera.position.set(damp(camera.position.x, camPos.x, 8, dt), damp(camera.position.y, camPos.y, 6, dt), damp(camera.position.z, camPos.z, 8, dt)); camera.up.set(0, 1, 0); }
      camera.lookAt(camLook);
      camYaw = self.yaw;
    } else if (inside && onFoot) {
      camera.position.set(walker.x, walker.y + 1.68, walker.z);
      camera.up.set(0, 1, 0);
      camLook.set(walker.x + Math.sin(walker.yaw) * 10, walker.y + 1.55, walker.z + Math.cos(walker.yaw) * 10);
      camera.lookAt(camLook);
      camYaw = walker.yaw;
    } else if (cab) {
      cockpit.group.position.copy(root.position); cockpit.group.quaternion.copy(root.quaternion);
      camera.position.copy(EYE).applyQuaternion(root.quaternion).add(at);
      camera.up.set(0, 1, 0).applyQuaternion(root.quaternion);
      camLook.set(EYE.x - keys.steer * 1.2, EYE.y - 0.9, keys.lookBack ? -10 : 10).applyQuaternion(root.quaternion).add(at);
      camera.lookAt(camLook);
      camYaw = player.yaw;
      const s = player.vehicle.state;
      cockpit.update({ steer: s.steer, kmh: speed * 3.6, rpm: s.rpm, gear: player.speed < -0.5 ? 'R' : speed < 0.5 ? 'N' : s.gear, map: $('map') }, now);
    } else {
      // behind the way the car moves, so that a slide is seen from the side
      const heading = onFoot ? walker.yaw : player.speed > 6 ? player.yaw + angleDiff(Math.atan2(player.vx, player.vz), player.yaw) * 0.55 : player.yaw;
      camYaw += angleDiff(heading, camYaw) * Math.min(1, dt * (speed > 3 || onFoot ? 4.5 : 2));
      const yaw = camYaw + (keys.lookBack ? Math.PI : 0);
      const back = view.back * stretch, up = view.up * stretch, lift = onFoot ? 1.5 : 0.9;
      const wantX = at.x - Math.sin(yaw) * back, wantZ = at.z - Math.cos(yaw) * back, wantY = Math.max(at.y + up, heightAt(wantX, wantZ) + 0.9);
      let reach = 1;
      if (game.cam < 2) {
        const dir = tmp.set(wantX - at.x, wantY - at.y - lift, wantZ - at.z), length = dir.length();
        dir.divideScalar(length);
        const hit = physics.castRay(new RAPIER.Ray({ x: at.x, y: at.y + lift, z: at.z }, dir), length, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
        if (hit) reach = Math.max(0.25, (hit.timeOfImpact - 0.4) / length);
      }
      camPos.set(at.x + (wantX - at.x) * reach, at.y + lift + (wantY - at.y - lift) * reach, at.z + (wantZ - at.z) * reach);
      camera.position.x = keys.lookBack ? camPos.x : damp(camera.position.x, camPos.x, 16, dt);
      camera.position.z = keys.lookBack ? camPos.z : damp(camera.position.z, camPos.z, 16, dt);
      camera.position.y = damp(camera.position.y, camPos.y, 7, dt);
      camera.up.set(0, 1, 0);
      camLook.set(at.x + Math.sin(yaw) * view.ahead, at.y + view.high, at.z + Math.cos(yaw) * view.ahead);
      camera.lookAt(camLook);
    }
    game.shake = Math.max(0, game.shake - dt * 2.2);
    const jitter = set.shake ? (game.shake * 0.35 + (speed > 40 && game.on === 'car' ? (speed - 40) * 0.0016 : 0)) * (cab ? 0.25 : 1) : 0;
    camera.position.x += (Math.random() - 0.5) * jitter; camera.position.y += (Math.random() - 0.5) * jitter;
    const fov = (camera.aspect < 0.8 ? 80 : inside ? 70 : 55) * set.fov / 100 + (game.on === 'car' ? clamp((speed - 20) / 50) * 18 + (player.controls.boost ? 6 : 0) : 0);
    camera.fov = damp(camera.fov, fov, 3, dt);
    camera.near = inside ? 0.08 : 0.35;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    weather.update(dt, camera);
    // the eye closes a little when it looks into the low sun
    const facing = Math.max(0, forwardView.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(world.sunDir));
    renderer.toneMappingExposure = damp(renderer.toneMappingExposure, weather.state.exposure * (1 - 0.3 * facing ** 4), 5, dt);
    crowd.update(dt, self, [player, ...cops, ...traffic, ...jobs.racers], game.horn);

    world.update(dt, at);
    world.home.visible = !showroom;
    for (const marker of world.markers) marker.visible = !jobs.active && !game.cooldown.has(HEISTS[world.markers.indexOf(marker)].id);
    smoke.update(dt); dust.update(dt); sparks.update(dt); flames.update(dt);
  }

  function noises(dt) {
    const playing = game.mode === 'play';
    const s = player.vehicle.state, p = me(), inCar = game.on === 'car', craft = !inCar && game.on !== 'foot' ? crafts[game.on].state : null;
    const sirens = cops.filter(c => !c.dead && !c.brain.parked && game.stars).map(c => {
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1;
      return { distance: d, pan: panFor(c.x, c.z), closing: -((c.vx - p.vx) * dx + (c.vz - p.vz) * dz) / d };
    }).sort((a, b) => a.distance - b.distance).slice(0, 3);
    const heliNear = Math.max(0, ...helis.filter(h => h.state.active).map(h => clamp(1 - Math.hypot(h.state.x - p.x, h.state.z - p.z) / 150)), game.on.startsWith('heli') ? 0.9 : 0);
    shore = damp(shore, clamp(1 - insideness(camera.position.x, camera.position.z) / 70), 2, dt);
    const road = nearRoad(p.x, p.z);
    const speed = Math.hypot(p.vx, p.vz);
    sound.update(now, dt, {
      play: playing && !player.dead, rpm: inCar ? s.rpm : game.on === 'boat' ? 1200 + Math.abs(craft.v) * 130 : 0, throttle: inCar ? player.controls.throttle : craft ? 0.6 : 0, speed: inCar || craft ? speed : 0, slip: inCar ? s.slip : 0,
      offroad: inCar && s.grounded > 0 && !(road.edge && road.distance < road.edge.width / 2 + 0.5) && !inPad(p.x, p.z),
      horn: game.horn && inCar, boost: inCar && player.controls.boost, sirens, rotor: playing ? heliNear : 0, shore: playing ? shore : 0.5,
      prop: playing && game.on === 'plane' ? 0.2 + craft.throttle * 0.8 : 0, rain: weather.state.rain,
      intensity: clamp((game.stars - 1) / 4 + (game.stars && cops.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 40) ? 0.2 : 0) + (jobs.racers.length ? 0.5 : 0)),
      music: playing || game.mode === 'menu' || game.mode === 'panel',
    });
  }

  // ---------- HUD ----------
  const mini = $('map').getContext('2d'), dash = $('dash').getContext('2d'), status = $('status').getContext('2d');
  const openHeists = () => (jobs.active ? [] : HEISTS.filter(h => !game.cooldown.has(h.id)));
  function marks() {
    const list = [];
    const goal = jobs.mark;
    if (goal && Number.isFinite(goal.x)) list.push({ x: goal.x, z: goal.z, color: '#5fe0ff', name: t('Auftrag', 'Mission') });
    for (const name of ['plane', 'heli', 'boat']) list.push({ x: crafts[name].state.x, z: crafts[name].state.z, color: '#c9d4e8', name: CRAFT_NAMES[name].replace(/^./, c => c.toUpperCase()) });
    if (game.on !== 'car') list.push({ x: player.x, z: player.z, color: '#ff7a1f', name: t('Dein Auto', 'Your car') });
    return list;
  }
  const radarState = () => {
    const p = me();
    return { x: p.x, z: p.z, yaw: p.yaw, route: game.route, target: game.target, heists: openHeists(), marks: marks(), cops: game.stars ? cops.filter(c => !c.dead) : [], helis: helis.filter(h => h.state.active).map(h => h.state), time: now };
  };
  // glowing chevrons on the road show the way to the goal (and out of town when the police are after you)
  const guideMesh = (() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.3, 1.1, 0, -0.8, 0, 0, -0.25, 0, 0, 1.3, 0, 0, -0.25, -1.1, 0, -0.8], 3));
    const mat = new THREE.MeshBasicMaterial({ color: 0xffbf2f, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, toneMapped: false });
    const mesh = new THREE.InstancedMesh(geo, mat, 56);
    mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 4; scene.add(mesh);
    return mesh;
  })();
  const guideM = new THREE.Matrix4(), guideQ = new THREE.Quaternion(), guideV = new THREE.Vector3(), guideS = new THREE.Vector3(), guideUp = new THREE.Vector3(0, 1, 0);
  function placeGuide() {
    const route = game.route, p = me();
    if (!route || route.length < 2 || game.on === 'air' || game.over) { guideMesh.count = 0; return; }
    guideMesh.material.color.set(objectiveColor(game.target, game.stars > 0 ? '#ff4d4d' : '#ffbf2f'));
    guideMesh.material.opacity = 0.55 + 0.3 * Math.sin(now * 5);
    let n = 0, carry = (now * 6) % 5, x = route[0][0], z = route[0][1];
    for (let i = 1; i < route.length && n < 56; i++) {
      const tx = route[i][0], tz = route[i][1], dx = tx - x, dz = tz - z, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const yaw = Math.atan2(dx, dz);
      let at = carry;
      while (at < len && n < 56) {
        const px = x + dx / len * at, pz = z + dz / len * at, d = Math.hypot(px - p.x, pz - p.z);
        if (d > 6) { const k = Math.max(0.35, 1 - d / 260); guideQ.setFromAxisAngle(guideUp, yaw); guideM.compose(guideV.set(px, heightAt(px, pz) + 0.14, pz), guideQ, guideS.set(k, 1, k)); guideMesh.setMatrixAt(n++, guideM); }
        at += 5;
      }
      carry = at - len; x = tx; z = tz;
    }
    guideMesh.count = n; guideMesh.instanceMatrix.needsUpdate = true;
  }
  function navigate(dt) {
    const p = me();
    if (game.picked && !jobs.active && Math.hypot(game.picked.x - p.x, game.picked.z - p.z) < 8) game.picked = null;
    // TEST: the cash objective takes priority over an old manual waypoint.
    const objective = lootTarget(game, HIDEOUT, Boolean(jobs.active));
    let target = objective ? { ...objective, name: objective.kind === 'wanted-home' ? t('Zur Werkstatt', 'Return to garage') : t('Checkpoint', 'Checkpoint') } : game.picked;
    if (!target && game.stars > 0 && !jobs.active) target = { ...HIDEOUT, name: t('Flucht: Werkstatt', 'Escape: garage') };
    else if (!target && !jobs.active && game.on === 'car') {
      const open = openHeists().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (open) target = { x: open.x, z: open.z, name: `${de ? open.de : open.en} · ${money(open.loot)}` };
    }
    if (game.target?.x !== target?.x || game.target?.z !== target?.z || game.target?.kind !== target?.kind) game.routeIn = 0;
    game.target = target;
    game.routeIn -= dt;
    if (game.routeIn > 0) { placeGuide(); return; }
    game.routeIn = 0.6;
    game.route = !target ? null : game.on === 'car' || game.on === 'foot' ? [[p.x, p.z], ...route(p.x, p.z, target.x, target.z)] : [[p.x, p.z], [target.x, target.z]];
    placeGuide();
  }
  const shown = {};
  const text = (id, value) => { if (shown[id] !== value) { shown[id] = value; $(id).innerHTML = value; } };
  const keyHint = () => (input.touch ? '' : '<kbd>F</kbd> ');
  function prompt() {
    const what = reachable();
    if (!what) return '';
    if (what.type === 'leave') return game.on === 'car' && Math.hypot(player.vx, player.vz) > 1 ? '' : `${keyHint()}${t('Aussteigen', 'Get out')}`;
    if (what.type === 'car') return `${keyHint()}${t('In dein Auto', 'Into your car')}`;
    if (what.type === 'take') return `${keyHint()}${t('Wagen nehmen', 'Take this car')}`;
    return `${keyHint()}${t('Einsteigen', 'Get in')}: ${CRAFT_NAMES[what.name]}`;
  }
  function hud(dt) {
    navigate(dt);
    const s = player.vehicle.state, p = me(), inCar = game.on === 'car';
    text('loot', money(game.loot));
    text('bank', money(garage.save.cash));
    text('stars', Array.from({ length: 5 }, (_, i) => icon('star', 22).replace('class="ic"', `class="ic${i < game.stars ? ' on' : ''}"`)).join(''));
    $('stars').classList.toggle('seen', game.seen && game.stars > 0);
    text('objective', game.target ? `${game.target.name ?? ''} <b>${Math.round(Math.hypot(game.target.x - p.x, game.target.z - p.z))} m</b>` : '');
    text('hint', game.loot && !jobs.active ? (game.stars > 0 || game.wantedHeat > 0 ? (game.seen ? t('Sichtkontakt: Countdown pausiert! ', 'Spotted: countdown held! ') : '') + t('Nächster Stern: ', 'Next star: ') + Math.ceil(Math.max(0, STAR_SECONDS - game.wantedTime)) + ' s' : t('Werkstatt bereit', 'Garage available')) : game.stars && !game.seen && game.known.age < 60 && cops.length ? t('Außer Sicht', 'Out of sight') : '');
    $('job').hidden = !game.job;
    if (game.job) text('job', `<strong>${game.job.title}</strong>${game.job.text}<b>${game.job.value}</b>`);
    $('bust').hidden = game.bust <= 0.02;
    $('bustBar').style.width = `${game.bust * 100}%`;
    $('heist').hidden = !game.heist;
    if (game.heist) { text('heistName', `${de ? game.heist.de : game.heist.en} · ${money(game.heist.loot)}`); $('heistBar').style.width = `${game.progress * 100}%`; }
    game.hurt = Math.max(0, game.hurt - dt * 2.5);
    $('flash').style.opacity = Math.max(game.hurt * 0.8, inCar && player.health < 25 ? 0.25 + Math.sin(now * 5) * 0.15 : 0);
    text('prompt', prompt());
    $('prompt').hidden = !shown.prompt;
    const gadget = GADGETS.find(g => g.id === game.gadget), armed = inCar && stock(game.gadget) > 0;
    text('gadget', armed ? `${icon(gadget.icon, 18)}<span>${de ? gadget.de : gadget.en} · ${stock(game.gadget)}</span>${input.touch ? '' : '<kbd>X</kbd><kbd>G</kbd>'}` : '');
    $('gadget').hidden = !armed;
    const owned = GADGETS.filter(g => stock(g.id) > 0);
    text('weapons', inCar && owned.length > 1 ? owned.map((g, n) => `<button type="button" data-w="${g.id}" class="${g.id === game.gadget ? 'on' : ''}" aria-label="${de ? g.de : g.en}">${icon(g.icon, 16)}<span>${stock(g.id)}</span>${input.touch ? '' : `<i>${GADGETS.indexOf(g) + 1}</i>`}</button>`).join('') : '');
    $('cross').hidden = !(armed && game.cam === 2 && game.gadget === 'blaster');
    drawMini(mini, $('map').width, island, radarState(), game.cam === 3 ? 0.9 : 1.55 - clamp(Math.hypot(p.vx, p.vz) / 55) * 0.7);
    $('dash').hidden = game.on === 'foot';
    $('status').hidden = !inCar;
    if (inCar) {
      drawDash(dash, $('dash').width, $('dash').height, { rpm: s.rpm, speed: Math.hypot(player.vx, player.vz) * 3.6, gear: player.speed < -0.5 ? 'R' : Math.hypot(player.vx, player.vz) < 0.5 ? 'N' : s.gear, boost: game.nitro / 100, manual: s.manual });
      drawCar(status, $('status').width, $('status').height, { zones: player.zones, flat: s.flat, health: player.health, de });
    } else if (game.on !== 'foot') {
      const info = crafts[game.on].info();
      drawDash(dash, $('dash').width, $('dash').height, { rpm: info.throttle * 7600, speed: info.speed, gear: game.on === 'boat' ? '' : `${Math.round(info.altitude)}m`, boost: info.throttle, manual: false });
    }
  }

  // ---------- screens ----------
  function show(name) {
    if (name !== 'panel') clearDealerPreview();
    for (const id of ['menu', 'end', 'pause', 'bigmap', 'panel']) $(id).hidden = id !== name;
    $('hud').hidden = Boolean(name);
    game.mode = name === null ? 'play' : name;
    document.body.classList.toggle('playing', name === null);
    audio.hold(name === 'pause' || name === 'bigmap');
    if (name === 'bigmap') drawBig($('big'), island, radarState(), de);
    if (name === 'menu') {
      $('menuCash').textContent = money(garage.save.cash);
      $('menuCar').textContent = garage.current().name;
      $('menuBest').textContent = garage.save.best ? `${t('Beste Runde', 'Best run')} ${money(garage.save.best)}` : '';
    }
  }

  const clock = v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
  const TITLES = { jobs: t('Missionen', 'Missions'), dealer: t('Autohaus', 'Car dealer'), settings: t('Einstellungen', 'Settings'), help: t('Steuerung', 'Controls') };
  const KEYLIST = [
    ['W / S', t('Gas, Bremse und rückwärts', 'Throttle, brake and reverse')],
    ['A / D', t('Lenken', 'Steer')],
    [t('Leertaste', 'Space'), t('Handbremse. Flugzeug und Hubschrauber: steigen', 'Handbrake. Aircraft: climb')],
    ['Shift', t('Nitro. Zu Fuß: rennen. In der Luft: sinken', 'Nitro. On foot: run. In the air: descend')],
    ['F / Enter', t('Ein- und aussteigen', 'Get in and out')],
    ['X', t('Ausrüstung benutzen (halten für Dauerfeuer)', 'Use equipment (hold to keep firing)')],
    ['G', t('Ausrüstung wechseln', 'Switch equipment')],
    ['C', t('Kamera: nah, weit, erste Person, oben', 'Camera: near, far, first person, top')],
    ['V', t('Nach hinten sehen', 'Look back')],
    ['M', t('Karte', 'Map')], ['N', 'Radio'], ['H', t('Hupe', 'Horn')], ['L', t('Licht', 'Lights')],
    ['T, Q / E', t('Handschaltung', 'Manual gears')], ['R', t('Auto aufrichten', 'Recover the car')], ['P / Esc', 'Pause'],
    [t('Handy', 'Phone'), t('Links ziehen zum Lenken, rechts die Tasten', 'Drag on the left to steer, buttons on the right')],
    ['Gamepad', t('R2 Gas, L2 Bremse, A Handbremse, B Nitro, LB aussteigen, RB schießen', 'R2 throttle, L2 brake, A handbrake, B nitro, LB get out, RB fire')],
  ];
  function openPanel(name) {
    clearDealerPreview();
    if (game.mode !== 'panel') game.from = game.mode === 'pause' ? 'pause' : 'menu';
    game.panel = name;
    const body = $('panelBody');
    body.textContent = '';
    body.scrollTop = 0;
    $('panelTitle').textContent = TITLES[name];
    const cash = () => { $('panelCash').textContent = name === 'dealer' || name === 'jobs' ? money(garage.save.cash) : ''; };
    cash();
    $('panel').classList.toggle('see-through', name === 'dealer');
    if (name === 'settings') settings.render(body, { on: t('An', 'On'), off: t('Aus', 'Off'), text: t('Auf Standard zurücksetzen', 'Reset to defaults') });
    else if (name === 'dealer') garage.render(body, de, money, () => { clearDealerPreview(); $('panelTitle').textContent = TITLES.dealer; applyCar(); cash(); }, previewDealerCar);
    else if (name === 'jobs') {
      const cards = document.createElement('div');
      cards.className = 'cards';
      for (const job of JOBS) {
        const [title, about] = de ? job.de : job.en, record = garage.save.records[job.id];
        const tile = document.createElement('div');
        tile.className = `tile${jobs.active?.id === job.id ? ' active' : ''}`;
        tile.innerHTML = `<h3>${icon(job.icon)}${title}</h3><p>${about}</p>${record ? `<p class="price">${t('Bestzeit', 'Best time')} ${clock(record)}</p>` : ''}`;
        const go = document.createElement('button');
        go.type = 'button';
        go.innerHTML = `${icon('play', 16)}<span>Start</span>`;
        go.onclick = () => startJob(job.id);
        tile.append(go);
        cards.append(tile);
      }
      body.append(cards);
      if (jobs.active) {
        const stop = document.createElement('button');
        stop.type = 'button';
        stop.className = 'ghost';
        stop.textContent = t('Mission abbrechen', 'Stop the mission');
        stop.onclick = () => { jobs.stop(); game.job = null; game.forced = 0; openPanel('jobs'); };
        body.append(stop);
      }
    } else {
      const list = document.createElement('div');
      list.className = 'keylist';
      for (const [key, what] of KEYLIST) {
        const row = document.createElement('div');
        row.innerHTML = `<kbd>${key}</kbd><span>${what}</span>`;
        list.append(row);
      }
      body.append(list);
    }
    show('panel');
  }

  let endTimer;
  function end(why) {
    if (game.over) return;
    game.over = 0.001; game.why = why;
    const title = { busted: t('Erwischt', 'Busted'), wrecked: t('Totalschaden', 'Wrecked'), sunk: t('Versenkt', 'Sunk'), crashed: t('Abgestürzt', 'Crashed') }[why];
    const fine = Math.min(garage.save.cash, why === 'busted' ? 1000 : 500);
    garage.earn(-fine);
    jobs.stop();
    game.job = null;
    popup(title.toUpperCase());
    if (why === 'busted') sound.chime([69, 65, 61, 57], 0.18, 0.18); else if (why === 'wrecked') sound.crash(26);
    clearTimeout(endTimer);
    endTimer = setTimeout(() => {
      if (!game.over) return;
      $('endTitle').textContent = title;
      $('endBank').textContent = money(garage.save.cash);
      $('endLost').textContent = money(game.loot);
      $('endBest').textContent = money(garage.save.best);
      $('endNote').textContent = `${why === 'busted' ? t('Strafe', 'Fine') : t('Reparatur und Bergung', 'Repairs and recovery')}: ${money(fine)}${game.loot ? `. ${t('Die Beute ist weg.', 'The loot is gone.')}` : ''}`;
      if (game.mode === 'play') show('end');
    }, why === 'wrecked' ? 3200 : 2100);
  }
  function clearUp() {
    for (const cop of cops.splice(0)) removeCar(cop);
    while (debris.length) removeDebris(0);
    for (const strip of spikes.splice(0)) { scene.remove(strip.group); strip.group.traverse(o => { if (o.isMesh && o.geometry !== thorn) o.geometry.dispose(); }); }
    for (const h of hazards.splice(0)) scene.remove(h.mesh);
    tracers.clear();
  }
  function reset() {
    clearTimeout(endTimer);
    jobs.stop();
    clearUp();
    world.restore();
    Object.assign(game, freshWanted());
    Object.assign(game, { over: 0, why: '', time: 0, loot: 0, run: 0, stars: 0, forced: 0, rammed: 0, wrecks: 0, nitro: 100, bust: 0, spawn: 5, block: 20, spike: 25, shake: 0, heist: null, progress: 0, seen: false, target: null, picked: null, route: null, routeIn: 0, hurt: 0, atHome: true, top: 0, on: 'car', heliHits: 0, heliGone: 0, job: null });
    game.cooldown.clear();
    Object.assign(game.known, { x: HIDEOUT.x, z: HIDEOUT.z, vx: 0, vz: 0, age: 99 });
    if (player.spec.id === 'borrowed') player.spec = { id: 'gone' };
    applyCar();
    const x = HIDEOUT.x, z = HIDEOUT.z + 5;
    player.vehicle.recover({ x, y: heightAt(x, z) - 0.35, z, yaw: 0 });
    player.dead = false; player.skids = [null, null];
    repair();
    read(player);
    player.prevPos.set(player.x, player.y, player.z); player.prevRot.set(0, 0, 0, 1);
    for (const craft of Object.values(crafts)) craft.spawn();
    for (const item of traffic) placeTraffic(item, 40, 240);
    crowd.scatter(player);
    helis[0].show(false, player); helis[1].show(false, player);
    camYaw = 0;
    camera.position.set(x, player.y + 2.5, z - 8);
  }
  function begin() {
    reset();
    show(null);
    sound.radio.tune(game.station);
    game.started = true;
  }
  function start() {
    begin();
    popup(t('FREIE FAHRT', 'FREE ROAM'), t('Raub etwas aus, nimm eine Mission an oder fahr einfach', 'Rob something, take a mission or just drive'));
    sound.chime([69, 81], 0.1);
  }
  function startJob(id) {
    // TEST: don't silently discard cash when changing to an unrelated mission.
    if (game.loot && !game.over) { popup(t('ZUERST GELD SICHERN', 'BANK MONEY FIRST'), t('Zur Werkstatt', 'Return to garage')); return; }
    Object.assign(game, freshWanted());
    if (!game.started || game.over) begin(); else { clearUp(); show(null); }
    Object.assign(game, { loot: 0, rammed: 0, forced: 0, stars: 0, on: 'car' });
    jobs.start(id, me());
  }

  const jobs = createJobs({
    scene, world, de,
    hooks: {
      popup,
      chime: notes => sound.chime(notes, 0.09, 0.12),
      pay: amount => garage.earn(amount),
      waypoint: place => { game.picked = place ? { x: place.x, z: place.z, name: place.de ? (de ? place.de : place.en) : t('Ziel', 'Goal') } : null; game.routeIn = 0; },
      wrecks: () => game.wrecks,
      heliDown: () => game.heliGone > 0,
      slack: () => hard().slack,
      skill: () => hard().skill,
      stars: level => {
        game.forced = level;
        if (level) { Object.assign(game.known, { x: player.x, z: player.z, age: 0 }); game.spawn = 2; game.heliGone = 0; return; }
        game.rammed = 0; game.loot = 0;
        for (const cop of cops) cop.brain.parked = true;
      },
      record: (id, time) => { const old = garage.save.records[id]; if (!old || time < old) { garage.save.records[id] = time; garage.keep(); } },
      done: () => { game.job = null; game.picked = null; },
      freeze: () => player.vehicle.body.setLinvel({ x: 0, y: player.vehicle.body.linvel().y, z: 0 }, true),
      makeRacer: (spot, color) => { const car = makeCar('sport', color, spot, { mass: 1420, power: 1.05 * hard().skill * player.spec.power, steady: true }); car.armour = 2; return car; },
      removeCar,
      teleport: spot => {
        game.on = 'car';
        player.vehicle.recover({ x: spot.x, y: heightAt(spot.x, spot.z) - 0.35, z: spot.z, yaw: spot.yaw });
        read(player); player.prevPos.set(player.x, player.y, player.z); camYaw = spot.yaw;
        camera.position.set(spot.x - Math.sin(spot.yaw) * 7, player.y + 2.4, spot.z - Math.cos(spot.yaw) * 7);
      },
      board: name => {
        const craft = crafts[name];
        craft.spawn();
        game.on = name;
        camYaw = craft.state.yaw;
        camera.position.set(craft.state.x - Math.sin(craft.state.yaw) * 12, craft.state.y + 5, craft.state.z - Math.cos(craft.state.yaw) * 12);
      },
    },
  });

  const input = createInput({
    buttons: [
      { key: 'up', text: t('GAS', 'GAS'), label: t('Gas', 'Throttle') },
      { key: 'down', text: t('BREMSE', 'BRAKE'), label: t('Bremsen und rückwärts', 'Brake and reverse') },
      { key: 'jump', text: 'DRIFT', label: t('Handbremse', 'Handbrake') },
      { key: 'boost', text: 'NITRO', label: 'Nitro' },
    ],
  });
  function radio() {
    game.station = (game.station + 1) % (STATIONS.length + 1);
    sound.radio.tune(game.station);
    popup(STATIONS[game.station]?.name ?? t('Radio aus', 'Radio off'));
  }
  $('start').onclick = start;
  $('again').onclick = start;
  $('restart').onclick = start;
  $('resume').onclick = () => show(null);
  $('quit').onclick = $('endQuit').onclick = () => { reset(); game.started = false; show('menu'); };
  for (const button of document.querySelectorAll('[data-panel]')) button.onclick = () => openPanel(button.dataset.panel);
  $('panelBack').onclick = () => show(game.from);
  $('pauseButton').onclick = () => show('pause');
  $('camButton').onclick = () => { game.cam = (game.cam + 1) % VIEWS.length; };
  $('mapButton').onclick = () => show('bigmap');
  $('radioButton').onclick = radio;
  $('lightButton').onclick = () => { game.lights = !game.lights; };
  $('recoverButton').onclick = () => recover();
  $('prompt').onclick = () => interact();
  $('weapons').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) game.gadget = b.dataset.w; });
  addEventListener('keydown', e => { const n = /^Digit([1-9])$/.exec(e.code); if (!n || game.mode !== 'play') return; const g = GADGETS[+n[1] - 1]; if (g && stock(g.id) > 0) { game.gadget = g.id; popup(de ? g.de : g.en, `${stock(g.id)}`); } });
  $('gadget').onclick = () => { if (game.gadget !== 'blaster') return useGadget(); for (let i = 0; i < 4; i++) setTimeout(fire, i * 160); };
  $('mapClose').onclick = () => show(null);
  $('map').onclick = () => show('bigmap');
  // a clicked button must not keep the focus, or the space bar would press it again
  for (const button of $('hud').querySelectorAll('button')) button.addEventListener('pointerup', () => button.blur());
  $('big').onclick = event => {
    const box = $('big').getBoundingClientRect(), scale = Math.min(box.width / $('big').width, box.height / $('big').height);
    const px = (event.clientX - box.left - (box.width - $('big').width * scale) / 2) / scale, py = (event.clientY - box.top - (box.height - $('big').height * scale) / 2) / scale;
    const at = island.toWorld(px, py);
    if (jobs.active) return;
    const place = [...openHeists(), { ...HIDEOUT, de: 'Werkstatt', en: 'Garage' }].find(h => Math.hypot(h.x - at.x, h.z - at.z) < 45);
    game.picked = place ? { x: place.x, z: place.z, name: de ? place.de : place.en } : { ...at, name: t('Dein Ziel', 'Your waypoint') };
    game.routeIn = 0; navigate(0);
    drawBig($('big'), island, radarState(), de);
  };
  const soundLabel = () => { $('soundButton').innerHTML = `${icon(audio.muted ? 'muted' : 'sound')}<span>${audio.muted ? t('Ton aus', 'Muted') : t('Ton an', 'Sound on')}</span>`; };
  $('soundButton').onclick = () => { audio.toggle(); soundLabel(); };
  soundLabel();
  $('fullButton').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)?.call(document.documentElement)?.catch?.(() => {}); };
  if (input.touch) $('tiltButton').hidden = false;
  $('tiltButton').onclick = async () => {
    const on = $('tiltButton').getAttribute('aria-pressed') !== 'true';
    const works = await input.setTilt(on);
    $('tiltButton').setAttribute('aria-pressed', String(on && works));
    if (on && !works) $('tiltButton').textContent = t('Neigen geht hier nicht', 'Tilt is not available here');
  };
  addEventListener('visibilitychange', () => { if (document.hidden && game.mode === 'play') show('pause'); });

  function recover() {
    if (game.over || game.mode !== 'play' || game.on !== 'car') return;
    if (Math.hypot(player.vx, player.vz) > 7 && !player.vehicle.state.upsideDown) return popup(t('Erst langsamer', 'Slow down first'));
    const road = nearRoad(player.x, player.z, 4);
    if (road.edge && road.distance > road.edge.width) player.vehicle.recover({ x: road.x, y: road.y, z: road.z, yaw: player.yaw });
    else player.vehicle.recover();
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  apply();
  reset();
  for (let i = 0; i < 60; i++) { player.vehicle.step({ throttle: 0, brake: 0, steer: 0, handbrake: true }, STEP); physics.step(); }
  read(player);
  player.prevPos.set(player.x, player.y, player.z);
  resize();
  $('loading').hidden = true;
  show('menu');

  let last = performance.now(), bank = 0, slow = 0;
  const still = { throttle: 0, brake: 0, steer: 0, up: 0, down: 0, jumpHeld: false, boost: false, lookBack: false };
  function updateFrame(time) {
    const real = (time - last) / 1000, dt = clamp(real, 0.001, 0.05);
    last = time;
    const keys = input.read();
    if (keys.pause && game.mode === 'panel') show(game.from);
    else if (keys.pause && ['play', 'pause', 'bigmap'].includes(game.mode)) show(game.mode === 'play' ? 'pause' : null);
    else if (keys.map && (game.mode === 'play' || game.mode === 'bigmap')) show(game.mode === 'play' ? 'bigmap' : null);
    if (game.mode === 'menu' && keys.jump) start();
    if (game.mode !== 'pause' && game.mode !== 'bigmap') {
      if (game.mode === 'play') {
        if (keys.camera) game.cam = (game.cam + 1) % VIEWS.length;
        if (keys.radio) radio();
        if (keys.lights) game.lights = !game.lights;
        if (keys.enter) interact();
        if (keys.fire && game.gadget !== 'blaster') useGadget();
        if (keys.gadget) nextGadget();
        if (keys.gearbox) { settings.set('manual', !player.vehicle.state.manual); popup(player.vehicle.state.manual ? t('Handschaltung (Q / E)', 'Manual gears (Q / E)') : t('Automatik', 'Automatic')); }
        if (keys.gearUp && player.vehicle.state.manual) { player.vehicle.shiftGear(1); sound.shift(); }
        if (keys.gearDown && player.vehicle.state.manual) { player.vehicle.shiftGear(-1); sound.shift(); }
        if (keys.reset) recover();
      }
      game.horn = keys.horn;
      // fixed steps for the physics, whatever the screen does
      bank = Math.min(bank + dt, STEP * 4);
      while (bank >= STEP) {
        if (game.mode === 'play') step(STEP, keys);
        bank -= STEP;
      }
      frameStage = "draw: scene and vehicles";
      draw(dt, game.mode === 'play' ? bank / STEP : 1, game.mode === 'play' ? keys : still);
      frameStage = 'audio'; noises(dt);
      frameStage = 'HUD and navigation'; if (game.mode === 'play') hud(dt);
      frameStage = 'WebGL rendering'; renderPicture();
    }
    // a weak device gets the plain picture
    slow = real > 0.034 && real < 0.5 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 80 && (game.mode === 'play' || game.mode === 'menu')) {
      slow = 0;
      if (bloom?.enabled) bloom.enabled = false;
      else if (renderer.getPixelRatio() > 0.8) { renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() - 0.25)); resize(); }
    }
  }
  // Safari test: report frame failures instead of leaving a frozen canvas.
  function frame(time) {
    frameStage = 'input and frame setup';
    try { updateFrame(time); markGameReady(); } catch (error) {
      console.error('[Night Pursuit physics test]', frameStage, error?.stack || error);
      reportGameFailure(error, 'Night Pursuit: ' + frameStage);
      return;
    }
    requestAnimationFrame(frame);
  }
  // Compile every police model and its shaders now, so the first patrol after a heist does not stall the frame.
  try {
    const warm = [];
    for (const tier of TIERS) {
      if (!tier || warm.some(w => w.key === tier.kind + tier.color)) continue;
      const model = createCarModel(tier.kind, tier.color, { police: true });
      model.root.position.set(0, -500, 0);
      scene.add(model.root);
      warm.push({ key: tier.kind + tier.color, model });
    }
    renderer.compile(scene, camera);
    for (const w of warm) { scene.remove(w.model.root); w.model.dispose(); }
  } catch (error) { console.warn('[Night Pursuit] police warm-up skipped', error); }
  requestAnimationFrame(frame);

  // for tests: run the game without the clock, so that a hidden tab shows the right place
  window.__game = {
    game, get player() { return player; }, cops, traffic, debris, helis, world, physics, renderer, scene, camera, composer, bloom, headlight, start, show,
    startJob, openPanel, settings, weather, jobs, crafts, walker, garage, interact, useGadget,
    run(seconds, keys = {}) {
      const all = { steer: 0, up: 0, down: 0, jumpHeld: false, boost: false, ...keys };
      for (let i = 0; i < seconds * 60; i++) { if (game.mode === 'play') step(STEP, all); if (i % 3 === 0) { draw(STEP * 3, 1, all); hud(STEP * 3); } }
      draw(STEP, 1, all); hud(STEP); renderPicture();
      read(player);
      return { x: +player.x.toFixed(1), y: +player.y.toFixed(2), z: +player.z.toFixed(1), speed: +(Math.hypot(player.vx, player.vz) * 3.6).toFixed(0), health: +player.health.toFixed(0), stars: game.stars, cops: cops.length, debris: debris.length, over: game.why, flat: player.vehicle.state.flat.filter(Boolean).length };
    },
    teleport(x, z, yaw = 0, speed = 0) {
      player.vehicle.recover({ x, y: heightAt(x, z) - 0.35, z, yaw });
      player.vehicle.body.setLinvel({ x: Math.sin(yaw) * speed, y: 0, z: Math.cos(yaw) * speed }, true);
      read(player); player.prevPos.set(player.x, player.y, player.z);
      camYaw = yaw; camera.position.set(x - Math.sin(yaw) * 7, player.y + 2.4, z - Math.cos(yaw) * 7);
    },
  };
}

boot().catch(error => {
  reportGameFailure(error, 'Night Pursuit startup');
  const box = $('loading');
  box.hidden = false;
  box.textContent = `${t('Das Spiel konnte nicht starten', 'The game could not start')}: ${error.message}`;
});
