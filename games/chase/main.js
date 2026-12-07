// Night Pursuit: rob your way across Cobalt Island and get the money home. Original game; the island, the cars,
// every picture and every sound are made in code.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAudio } from '../shared/audio.js';
import { createInput } from '../shared/input.js';
import { clamp, damp, angleDiff, particles } from '../shared/util.js';
import { HEISTS, HIDEOUT, EDGES, heightAt, insideness, nearRoad, inPad, route } from './map.js';
import { createWorld } from './world.js';
import { createCarModel } from './car.js';
import { createVehicle, turn, WHEELS } from './vehicle.js';
import { think, dispatch, newBrain, createSight, streetSpot, ahead } from './police.js';
import { createHelicopter, createTracers } from './air.js';
import { createSound, STATIONS } from './sound.js';
import { drawIsland, drawMini, drawBig, drawDash, drawCar } from './radar.js';

const de = (navigator.language || '').toLowerCase().startsWith('de');
const t = (german, english) => (de ? german : english);
const $ = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-de]')) node.innerHTML = de ? node.dataset.de : node.dataset.en;
const phone = matchMedia('(pointer: coarse)').matches;
const money = n => `$${Math.round(n).toLocaleString(de ? 'de-DE' : 'en-US')}`;
const STEP = 1 / 60;
const STARS = [0, 0, 5000, 25000, 60000, 120000];
const WANTED_COPS = [0, 1, 3, 4, 5, 7];
const SHELL_OFFSET = [{ x: 0, y: 0.12, z: 0.02 }, { x: 0, y: 0.55, z: -0.25 }];

async function boot() {
  await RAPIER.init();
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  physics.timestep = STEP;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.25 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.58;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.35, 12000);
  camera.layers.enable(1);
  const world = createWorld({ scene, renderer, RAPIER, physics, phone });
  const island = drawIsland(world.layout.buildings);
  const sight = createSight(world.layout.buildings);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.12, 4.2);
  if (!phone) composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const audio = createAudio(), sound = createSound(audio);
  const smoke = particles(520, { size: 1.9, color: '200,200,205', gravity: 0.9, drag: 1.3 });
  const dust = particles(260, { size: 1.5, color: '190,170,140', gravity: -1.2, drag: 1.6 });
  const sparks = particles(360, { size: 0.22, additive: true, gravity: -13, drag: 0.7 });
  const flames = particles(260, { size: 0.9, additive: true, gravity: 2.4, drag: 2.5 });
  smoke.points.material.opacity = 0.34;
  scene.add(smoke.points, dust.points, sparks.points, flames.points);
  const tracers = createTracers(scene);
  const helis = [createHelicopter(scene), createHelicopter(scene)];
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
  function makeCar(kind, color, spot, { police = false, mass = 1450, power = 1 } = {}) {
    const y = heightAt(spot.x, spot.z) + 0.75;
    const vehicle = createVehicle(RAPIER, physics, { x: spot.x, y, z: spot.z, yaw: spot.yaw, mass, power });
    const model = createCarModel(kind, color, { police });
    scene.add(model.root);
    return {
      vehicle, model, police, health: 100, dead: false, deadFor: 0, cooldown: 0, brain: police ? newBrain() : null,
      controls: { throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false },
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
  function removeCar(car) {
    car.vehicle.remove();
    scene.remove(car.model.root);
    car.model.dispose();
  }

  const player = makeCar('sport', 0xa80f14, { x: HIDEOUT.x, z: HIDEOUT.z + 4, yaw: 0 });
  const cops = [], traffic = [], debris = [], spikes = [];

  const game = {
    mode: 'menu', over: 0, why: '', time: 0, loot: 0, bank: 0, stars: 1, rammed: 0, wrecks: 0, nitro: 100, bust: 0, cam: 0,
    spawn: 2, block: 20, spike: 30, shake: 0, heist: null, progress: 0, cooldown: new Map(), known: { x: 0, z: 0, vx: 0, vz: 0, age: 99 },
    seen: false, target: null, picked: null, route: null, routeIn: 0, dispatchIn: 0, lights: true, station: 1, hurt: 0, atHome: false, top: 0,
  };
  const store = {
    get best() { try { return Number(localStorage.getItem('best-heist')) || 0; } catch { return 0; } },
    set best(v) { try { localStorage.setItem('best-heist', String(v)); } catch { /* no storage */ } },
  };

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
    car.health = Math.max(0, car.health - amount);
    if (car.health > 0) return;
    car.dead = true;
    if (car === player) end('wrecked');
    else {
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
  const stars = () => {
    let level = 1;
    for (let s = 2; s <= 5; s++) if (game.loot >= STARS[s]) level = s;
    return Math.min(5, level + Math.floor(game.rammed / 3));
  };
  const free = spot => [player, ...cops, ...traffic].every(c => Math.hypot(c.x - spot.x, c.z - spot.z) > 14);
  function addCop(spot, parked = false) {
    const heavy = game.stars >= 5 && Math.random() < 0.45;
    const cop = makeCar(heavy ? 'suv' : 'sedan', heavy ? 0x14161a : 0x0d1730, spot, { police: true, mass: heavy ? 2100 : 1650, power: (heavy ? 1.25 : 1.02) + game.stars * 0.04 });
    cop.brain.parked = parked;
    cops.push(cop);
    return cop;
  }
  function spawnSpot(from, to) {
    // out of view if possible: behind the camera or behind a house
    const behind = spot => free(spot) && (!sight(camera.position.x, camera.position.z, spot.x, spot.z) || (spot.x - player.x) * Math.sin(player.yaw) + (spot.z - player.z) * Math.cos(player.yaw) < 0);
    const spot = streetSpot(player.x, player.z, from, to, Math.random, behind);
    if (Math.cos(spot.yaw) * (player.z - spot.z) + Math.sin(spot.yaw) * (player.x - spot.x) < 0) spot.yaw += Math.PI;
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
        damage(player, 1.7);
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

  // ---------- traffic ----------
  const TRAFFIC_COLORS = [0x2f5fae, 0xc9c8c2, 0x5b6068, 0x1d1f24, 0x2f6a4e, 0xcf9b2c, 0x7b2230, 0x8fa4bd];
  function placeTraffic(item, from = 70, to = 240) {
    const spot = streetSpot(player.x, player.z, from, to, Math.random, s => free(s) && s.edge.length > 30);
    item.edge = spot.edge; item.i = spot.i; item.way = Math.random() > 0.5 ? 1 : -1; item.wreck = false; item.speed = 9 + Math.random() * 6; item.last = null;
    const yaw = item.way > 0 ? spot.yaw : spot.yaw + Math.PI;
    const x = spot.x - Math.cos(yaw) * spot.width * 0.23, z = spot.z + Math.sin(yaw) * spot.width * 0.23;
    item.body.setTranslation({ x, y: heightAt(x, z) + 0.7, z }, true);
    item.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true); item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setEnabledRotations(false, true, false, true);
    item.collider.setFriction(0);
    item.x = x; item.z = z; item.yaw = yaw;
    item.model.repair();
  }
  function addTraffic() {
    const kind = Math.random() < 0.3 ? 'suv' : 'sedan';
    const model = createCarModel(kind, TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)], { detail: false });
    scene.add(model.root);
    const body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false));
    const collider = physics.createCollider(RAPIER.ColliderDesc.roundCuboid(0.8, 0.52, 2.08, 0.1).setTranslation(0, -0.025, 0).setMass(1350).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
    const item = { model, body, collider, x: 0, z: 0, yaw: 0, speed: 10 };
    traffic.push(item);
    placeTraffic(item);
    return item;
  }
  function driveTraffic(item, dt) {
    const p = item.body.translation(), v = item.body.linvel();
    item.x = p.x; item.z = p.z;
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
    const points = item.edge.points;
    let [tx, tz] = points[clamp(item.i, 0, points.length - 1)];
    const ahead1 = points[clamp(item.i + item.way, 0, points.length - 1)];
    if (Math.hypot(tx - p.x, tz - p.z) < item.edge.width * 0.45 + 2) {
      item.i += item.way;
      if (item.i < 0 || item.i >= points.length) {
        const node = item.i < 0 ? item.edge.a : item.edge.b;
        const options = node.links.filter(l => l.edge !== item.edge);
        const link = options[Math.floor(Math.random() * options.length)] ?? node.links[0];
        item.edge = link.edge; item.way = link.forward ? 1 : -1; item.i = link.forward ? 1 : link.edge.points.length - 2;
      }
      [tx, tz] = item.edge.points[clamp(item.i, 0, item.edge.points.length - 1)];
    }
    const along = Math.atan2(ahead1[0] - points[clamp(item.i, 0, points.length - 1)][0], ahead1[1] - points[clamp(item.i, 0, points.length - 1)][1]);
    const dir = Number.isFinite(along) && (ahead1[0] !== tx || ahead1[1] !== tz) ? along : Math.atan2(tx - p.x, tz - p.z);
    // aim for the right hand lane
    const lx = tx - Math.cos(dir) * item.edge.width * 0.23, lz = tz + Math.sin(dir) * item.edge.width * 0.23;
    const want = Math.atan2(lx - p.x, lz - p.z);
    const yaw = Math.atan2(2 * (item.body.rotation().w * item.body.rotation().y), 1 - 2 * item.body.rotation().y ** 2);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let speed = item.speed;
    for (const other of [player, ...cops, ...traffic]) {
      if (other === item) continue;
      const dx = other.x - p.x, dz = other.z - p.z, front = dx * fx + dz * fz;
      if (front > 0 && front < 13 && Math.abs(dx * fz - dz * fx) < 2.4) speed = Math.min(speed, Math.max(0, (front - 6) * 1.5));
    }
    item.body.setAngvel({ x: 0, y: clamp(angleDiff(want, yaw) * 3, -1.8, 1.8), z: 0 }, true);
    const has = v.x * fx + v.z * fz, next = has + clamp(speed - has, -14 * dt, 5 * dt);
    item.last = { x: fx * next, y: v.y, z: fz * next };
    item.body.setLinvel(item.last, true);
    item.yaw = yaw; item.now = next;
  }

  // ---------- one step of the world ----------
  const feel = (unit, angle, reach) => {
    const dx = Math.sin(unit.yaw + angle), dz = Math.cos(unit.yaw + angle), sx = unit.x + dx * 2.5, sz = unit.z + dz * 2.5;
    const rise = (heightAt(sx + dx * reach, sz + dz * reach) - heightAt(sx, sz)) / reach;
    const hit = physics.castRay(new RAPIER.Ray({ x: sx, y: unit.y + 0.2, z: sz }, { x: dx, y: rise, z: dz }), reach, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
    return hit ? hit.timeOfImpact : reach;
  };

  function step(dt, keys) {
    const driving = !game.over;
    read(player);
    for (const cop of cops) read(cop);
    const playerView = { x: player.x, y: player.y, z: player.z, vx: player.vx, vz: player.vz, yaw: player.yaw };

    // who can see you?
    game.seen = cops.some(c => !c.dead && c.brain.sees) || helis.some(h => h.state.active && Math.hypot(h.state.aimX - player.x, h.state.aimZ - player.z) < 14);
    if (game.seen) Object.assign(game.known, { x: player.x, z: player.z, vx: player.vx, vz: player.vz, age: 0 }); else game.known.age += dt;

    // the player
    const state = player.vehicle.state;
    const boosting = driving && keys.boost && game.nitro > 0 && keys.up > 0;
    game.nitro = clamp(game.nitro + (boosting ? -26 : 3.5) * dt, 0, 100);
    state.engine = player.health <= 0 ? 0 : player.health < 55 ? 0.45 + player.health / 100 : 1;
    state.handbrake = driving && keys.jumpHeld;
    player.controls = driving
      ? { throttle: keys.up, brake: keys.down, steer: keys.steer, handbrake: keys.jumpHeld, boost: boosting }
      : { throttle: 0, brake: 0.25, steer: 0, handbrake: false, boost: false };
    const gearBefore = state.gear;
    player.vehicle.step(player.controls, dt);
    if (state.gear !== gearBefore && driving) sound.shift();

    // the police
    const ctx = { player: playerView, known: game.known, stars: game.stars, sight, feel, units: cops, random: Math.random };
    game.dispatchIn -= dt;
    if (game.dispatchIn <= 0) { dispatch(cops, ctx); game.dispatchIn = 0.8; }
    for (const cop of cops) {
      cop.controls = think(cop, ctx, dt);
      cop.vehicle.state.engine = cop.dead ? 0 : cop.health < 50 ? 0.6 : 1;
      cop.vehicle.state.handbrake = cop.controls.handbrake;
      if (cop.vehicle.state.upsideDown > 2.5 && !cop.dead && Math.hypot(cop.x - player.x, cop.z - player.z) > 18) cop.vehicle.recover();
      cop.vehicle.step(cop.controls, dt);
      // from four stars on the passengers shoot too
      if (driving && game.stars >= 5 && !cop.dead && cop.brain.sees) {
        const d = Math.hypot(cop.x - player.x, cop.z - player.z);
        cop.fire = (cop.fire ?? 2) - dt;
        if (cop.fire <= 0 && d > 8 && d < 42) { cop.fire = 0.9 + Math.random() * 1.6; shoot({ x: cop.x, y: cop.y + 0.8, z: cop.z }, 0.7); }
      }
    }
    for (const item of traffic) driveTraffic(item, dt);

    velocityBefore.clear();
    for (const car of [player, ...cops]) {
      poles(car);
      velocityBefore.set(car, car.vehicle.body.linvel());
      const p = car.vehicle.body.translation(), q = car.vehicle.body.rotation();
      car.prevPos.set(p.x, p.y, p.z); car.prevRot.set(q.x, q.y, q.z, q.w);
    }
    physics.step();
    for (const [car, before] of velocityBefore) {
      const after = car.vehicle.body.linvel();
      car.cooldown = Math.max(0, car.cooldown - dt);
      impact(car, { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z });
      read(car);
      checkStrips(car);
    }

    // into the sea
    if (driving && player.y < -0.35) { sound.splash(); end('sunk'); for (let i = 0; i < 60; i++) dust.emit(player.x + (Math.random() - 0.5) * 4, 0.1, player.z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6, 3 + Math.random() * 7, (Math.random() - 0.5) * 6, 1.2, 0xd8eeff); }
    if (player.y < -0.2) { const v = player.vehicle.body.linvel(); player.vehicle.body.setLinvel({ x: v.x * 0.96, y: v.y * 0.9, z: v.z * 0.96 }, true); }

    if (!driving) { game.over += dt; return; }
    game.time += dt;
    const speed = Math.hypot(player.vx, player.vz);
    game.top = Math.max(game.top, speed);

    // stars
    const level = stars();
    if (level > game.stars) {
      popup('★'.repeat(level), [t('', ''), '', t('Mehr Streifen', 'More patrols'), t('Hubschrauber und Nagelbänder', 'Helicopter and spike strips'), t('Der Hubschrauber schießt', 'The helicopter opens fire'), t('Alle gegen dich', 'Everyone is after you')][level]);
      sound.chime([57, 64, 69, 76], 0.11, 0.13);
    }
    game.stars = level;

    // new patrols
    game.spawn -= dt;
    const active = cops.filter(c => !c.dead && !c.brain.parked).length;
    const limit = phone ? Math.min(4, WANTED_COPS[level]) : WANTED_COPS[level];
    if (game.spawn <= 0 && active < limit) { addCop(spawnSpot(110, 220)); game.spawn = Math.max(2.5, 8 - level); }
    for (let i = cops.length - 1; i >= 0; i--) {
      const cop = cops[i], d = Math.hypot(cop.x - player.x, cop.z - player.z);
      cop.deadFor = cop.dead ? cop.deadFor + dt : 0;
      if (cop.y < -1 || d > (cop.brain.parked ? 260 : 340) || (cop.deadFor > 14 && d > 60) || (cop.brain.jams > 5 && d > 90)) { removeCar(cop); cops.splice(i, 1); }
    }
    if (level >= 2) { game.block -= dt; if (game.block <= 0 && speed > 12 && game.seen) { roadblock(); game.block = 42 - level * 4; } }
    if (level >= 3) { game.spike -= dt; if (game.spike <= 0 && speed > 12 && game.seen) { layStrip(); game.spike = 38 - level * 4; } }
    for (let i = spikes.length - 1; i >= 0; i--) { spikes[i].life -= dt; if (spikes[i].life <= 0) { scene.remove(spikes[i].group); spikes.splice(i, 1); } }
    helis[0].show(level >= 3, player);
    helis[1].show(level >= 5, { x: player.x + 320, z: player.z + 300 });

    // lost them?
    if (game.known.age > 14 && game.rammed > 0) { game.rammed = 0; popup(t('ABGEHÄNGT', 'LOST THEM'), t('Sie suchen noch', 'They are still searching')); }

    // caught
    const holding = speed < 3 && cops.some(c => !c.dead && Math.hypot(c.x - player.x, c.z - player.z) < 8);
    game.bust = clamp(game.bust + (holding ? dt / 3.2 : -dt / 1.5));
    if (game.bust >= 1) end('busted');

    heists(dt, speed);

    for (let i = traffic.length - 1; i >= 0; i--) {
      const item = traffic[i], d = Math.hypot(item.x - player.x, item.z - player.z);
      if (d > 270 || (item.wreck && d > 130) || item.body.translation().y < -2) placeTraffic(item, 110, 250);
    }
  }

  function heists(dt, speed) {
    for (const [id, left] of game.cooldown) { if (left <= dt) game.cooldown.delete(id); else game.cooldown.set(id, left - dt); }
    const here = HEISTS.find(h => !game.cooldown.has(h.id) && Math.hypot(h.x - player.x, h.z - player.z) < 5.6);
    if (here && speed < 2.5) {
      if (game.heist !== here) { game.heist = here; game.progress = 0; }
      game.progress += dt / here.seconds;
      if (Math.floor(game.progress * here.seconds * 3) !== Math.floor((game.progress - dt / here.seconds) * here.seconds * 3)) audio.tone(520 + game.progress * 600, { length: 0.06, type: 'square', gain: 0.05 });
      if (game.progress >= 1) {
        game.loot += here.loot;
        game.cooldown.set(here.id, 150);
        game.heist = null; game.progress = 0;
        // the alarm tells them where you are
        Object.assign(game.known, { x: player.x, z: player.z, vx: 0, vz: 0, age: 0 });
        popup(`+ ${money(here.loot)}`, t('Jetzt weg hier. Zur Werkstatt, um es zu sichern.', 'Get out. Bank it at the garage.'));
        sound.chime([72, 76, 79, 84, 88], 0.07, 0.14);
        if (cops.filter(c => !c.dead).length < 2) addCop(spawnSpot(90, 150));
      }
    } else if (game.heist) { game.progress -= dt * 0.8; if (game.progress <= 0) { game.heist = null; game.progress = 0; } }

    const home = Math.hypot(HIDEOUT.x - player.x, HIDEOUT.z - player.z) < 6;
    if (home && speed < 2.5) {
      const watched = game.seen || cops.some(c => !c.dead && Math.hypot(c.x - player.x, c.z - player.z) < 45);
      const hurt = player.health < 100 || player.vehicle.state.flat.some(Boolean) || Object.values(player.zones).some(Boolean);
      if (!game.atHome) {
        game.atHome = true;
        if (watched) popup(t('SIE SEHEN DICH', 'THEY CAN SEE YOU'), t('Erst abhängen, dann in die Werkstatt', 'Lose them before using the garage'));
      }
      if (!watched && (game.loot || hurt)) {
        game.bank += game.loot;
        const had = game.loot;
        game.loot = 0; game.rammed = 0; game.stars = 1; game.nitro = 100;
        repair();
        for (let i = cops.length - 1; i >= 0; i--) { removeCar(cops[i]); cops.splice(i, 1); }
        game.spawn = 14; game.known.age = 99;
        if (game.bank > store.best) store.best = game.bank;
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
  const VIEWS = [{ back: 6.4, up: 2.1, ahead: 4, high: 0.8 }, { back: 10.5, up: 3.9, ahead: 6, high: 0.9 }, { hood: true }, { back: 3, up: 34, ahead: 5, high: 0 }];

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
    headlight.intensity = game.lights ? 210 * beams : 0;

    // helicopters
    for (const heli of helis) {
      const gun = heli.update(dt, { x: game.seen ? player.x : game.known.x, y: player.y, z: game.seen ? player.z : game.known.z, vx: game.seen ? player.vx : 0, vz: game.seen ? player.vz : 0 }, { sees: game.known.age < 2, gun: game.stars >= 4 && !game.over && game.mode === 'play', ground: heightAt(heli.state.x, heli.state.z) });
      if (gun) shoot(gun, 0.85);
    }
    tracers.update(dt);

    // camera
    const speed = Math.hypot(player.vx, player.vz), at = root.position;
    const view = VIEWS[game.cam];
    if (game.mode === 'menu') {
      const a = now * 0.14 + 2.3;
      camPos.set(at.x + Math.sin(a) * 7.2, at.y + 1.25, at.z + Math.cos(a) * 7.2);
      camLook.set(at.x, at.y + 0.05, at.z);
      camYaw = player.yaw;
      camera.position.copy(camPos);
      camera.up.set(0, 1, 0);
      camera.lookAt(camLook);
    } else if (view.hood) {
      camPos.set(0, 0.74, 0.45).applyQuaternion(root.quaternion).add(at);
      camera.position.copy(camPos);
      camera.up.set(0, 1, 0).applyQuaternion(root.quaternion);
      camLook.set(0, 0.62, keys.lookBack ? -10 : 10).applyQuaternion(root.quaternion).add(at);
      camera.lookAt(camLook);
      camYaw = player.yaw;
    } else {
      // behind the way the car moves, so that a slide is seen from the side
      const heading = player.speed > 6 ? player.yaw + angleDiff(Math.atan2(player.vx, player.vz), player.yaw) * 0.55 : player.yaw;
      camYaw += angleDiff(heading, camYaw) * Math.min(1, dt * (player.speed > 3 ? 4.5 : 2));
      const yaw = camYaw + (keys.lookBack ? Math.PI : 0);
      const wantX = at.x - Math.sin(yaw) * view.back, wantZ = at.z - Math.cos(yaw) * view.back, wantY = Math.max(at.y + view.up, heightAt(wantX, wantZ) + 0.9);
      let reach = 1;
      if (game.cam < 2) {
        const dir = tmp.set(wantX - at.x, wantY - at.y - 0.9, wantZ - at.z), length = dir.length();
        dir.divideScalar(length);
        const hit = physics.castRay(new RAPIER.Ray({ x: at.x, y: at.y + 0.9, z: at.z }, dir), length, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
        if (hit) reach = Math.max(0.25, (hit.timeOfImpact - 0.4) / length);
      }
      camPos.set(at.x + (wantX - at.x) * reach, at.y + 0.9 + (wantY - at.y - 0.9) * reach, at.z + (wantZ - at.z) * reach);
      camera.position.x = keys.lookBack ? camPos.x : damp(camera.position.x, camPos.x, 16, dt);
      camera.position.z = keys.lookBack ? camPos.z : damp(camera.position.z, camPos.z, 16, dt);
      camera.position.y = damp(camera.position.y, camPos.y, 7, dt);
      camera.up.set(0, 1, 0);
      camLook.set(at.x + Math.sin(yaw) * view.ahead, at.y + view.high, at.z + Math.cos(yaw) * view.ahead);
      camera.lookAt(camLook);
    }
    game.shake = Math.max(0, game.shake - dt * 2.2);
    const jitter = game.shake * 0.35 + (speed > 40 ? (speed - 40) * 0.0016 : 0);
    camera.position.x += (Math.random() - 0.5) * jitter; camera.position.y += (Math.random() - 0.5) * jitter;
    const fov = (camera.aspect < 0.8 ? 80 : view.hood ? 68 : 55) + clamp((speed - 20) / 50) * 18 + (player.controls.boost ? 6 : 0);
    camera.fov = damp(camera.fov, fov, 3, dt);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    world.update(dt, at);
    for (const marker of world.markers) marker.visible = !game.cooldown.has(HEISTS[world.markers.indexOf(marker)].id);
    smoke.update(dt); dust.update(dt); sparks.update(dt); flames.update(dt);
  }

  function noises(dt) {
    const playing = game.mode === 'play';
    const s = player.vehicle.state;
    const sirens = cops.filter(c => !c.dead && !c.brain.parked).map(c => {
      const dx = c.x - player.x, dz = c.z - player.z, d = Math.hypot(dx, dz) || 1;
      return { distance: d, pan: panFor(c.x, c.z), closing: -((c.vx - player.vx) * dx + (c.vz - player.vz) * dz) / d };
    }).sort((a, b) => a.distance - b.distance).slice(0, 3);
    const heliNear = Math.max(0, ...helis.filter(h => h.state.active).map(h => clamp(1 - Math.hypot(h.state.x - player.x, h.state.z - player.z) / 150)));
    shore = damp(shore, clamp(1 - insideness(camera.position.x, camera.position.z) / 70), 2, dt);
    const road = nearRoad(player.x, player.z);
    sound.update(now, dt, {
      play: playing && !player.dead, rpm: s.rpm, throttle: player.controls.throttle, speed: Math.hypot(player.vx, player.vz), slip: s.slip,
      offroad: s.grounded > 0 && !(road.edge && road.distance < road.edge.width / 2 + 0.5) && !inPad(player.x, player.z),
      horn: game.horn, boost: player.controls.boost, sirens, rotor: playing ? heliNear : 0, shore: playing ? shore : 0.5,
      intensity: clamp((game.stars - 1) / 4 + (cops.some(c => Math.hypot(c.x - player.x, c.z - player.z) < 40) ? 0.2 : 0)),
      music: game.mode === 'play' || game.mode === 'menu',
    });
  }

  // ---------- HUD ----------
  const mini = $('map').getContext('2d'), dash = $('dash').getContext('2d'), status = $('status').getContext('2d');
  const openHeists = () => HEISTS.filter(h => !game.cooldown.has(h.id));
  const radarState = () => ({ x: player.x, z: player.z, yaw: player.yaw, route: game.route, target: game.target, heists: openHeists(), cops: cops.filter(c => !c.dead), helis: helis.filter(h => h.state.active).map(h => h.state), time: now });
  function navigate(dt) {
    if (game.picked && Math.hypot(game.picked.x - player.x, game.picked.z - player.z) < 8) game.picked = null;
    let target = game.picked;
    if (!target) {
      if (game.loot >= 40000 || (game.loot > 0 && player.health < 45)) target = { ...HIDEOUT, name: t('Werkstatt', 'Garage') };
      else {
        const open = openHeists().sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
        if (open) target = { x: open.x, z: open.z, name: `${de ? open.de : open.en} · ${money(open.loot)}` };
      }
    }
    game.target = target;
    game.routeIn -= dt;
    if (game.routeIn <= 0) { game.routeIn = 0.6; game.route = target ? [[player.x, player.z], ...route(player.x, player.z, target.x, target.z)] : null; }
  }
  let shown = {};
  const text = (id, value) => { if (shown[id] !== value) { shown[id] = value; $(id).innerHTML = value; } };
  function hud(dt) {
    navigate(dt);
    const s = player.vehicle.state;
    text('loot', money(game.loot));
    text('bank', money(game.bank));
    text('stars', '★'.repeat(game.stars) + `<i>${'★'.repeat(5 - game.stars)}</i>`);
    $('stars').classList.toggle('seen', game.seen);
    text('objective', game.target ? `${game.target.name} <b>${Math.round(Math.hypot(game.target.x - player.x, game.target.z - player.z))} m</b>` : '');
    text('hint', !game.seen && game.known.age < 60 && cops.length ? t('Außer Sicht', 'Out of sight') : '');
    $('bust').hidden = game.bust <= 0.02;
    $('bustBar').style.width = `${game.bust * 100}%`;
    $('heist').hidden = !game.heist;
    if (game.heist) { text('heistName', `${de ? game.heist.de : game.heist.en} · ${money(game.heist.loot)}`); $('heistBar').style.width = `${game.progress * 100}%`; }
    game.hurt = Math.max(0, game.hurt - dt * 2.5);
    $('flash').style.opacity = Math.max(game.hurt * 0.8, player.health < 25 ? 0.25 + Math.sin(now * 5) * 0.15 : 0);
    drawMini(mini, $('map').width, island, radarState(), game.cam === 3 ? 0.9 : 1.55 - clamp(Math.hypot(player.vx, player.vz) / 55) * 0.7);
    drawDash(dash, $('dash').width, $('dash').height, { rpm: s.rpm, speed: Math.hypot(player.vx, player.vz) * 3.6, gear: player.speed < -0.5 ? 'R' : Math.hypot(player.vx, player.vz) < 0.5 ? 'N' : s.gear, boost: game.nitro / 100, manual: s.manual });
    drawCar(status, $('status').width, $('status').height, { zones: player.zones, flat: s.flat, health: player.health, de });
  }

  // ---------- screens ----------
  function show(name) {
    for (const id of ['menu', 'end', 'pause', 'bigmap']) $(id).hidden = id !== name;
    $('hud').hidden = Boolean(name);
    game.mode = name === null ? 'play' : name;
    document.body.classList.toggle('playing', name === null);
    audio.hold(name === 'pause' || name === 'bigmap');
    if (name === 'bigmap') drawBig($('big'), island, radarState(), de);
  }
  function end(why) {
    if (game.over) return;
    game.over = 0.001; game.why = why;
    const record = game.bank > 0 && game.bank >= store.best;
    const title = { busted: t('Erwischt', 'Busted'), wrecked: t('Totalschaden', 'Wrecked'), sunk: t('Versenkt', 'Sunk') }[why];
    popup(title.toUpperCase());
    if (why === 'busted') sound.chime([69, 65, 61, 57], 0.18, 0.18); else if (why === 'wrecked') sound.crash(26);
    setTimeout(() => {
      $('endTitle').textContent = title;
      $('endBank').textContent = money(game.bank);
      $('endLost').textContent = money(game.loot);
      $('endBest').textContent = money(store.best);
      $('endNote').textContent = record ? t('Neuer Rekord!', 'New record!') : game.loot ? t('Nur gesichertes Geld zählt. Bring die Beute zur Werkstatt.', 'Only banked money counts. Take the loot to the garage.') : '';
      if (game.mode === 'play') show('end');
    }, why === 'wrecked' ? 3200 : 2100);
  }
  function reset() {
    for (const cop of cops.splice(0)) removeCar(cop);
    while (debris.length) removeDebris(0);
    for (const strip of spikes.splice(0)) scene.remove(strip.group);
    tracers.clear();
    world.restore();
    Object.assign(game, { over: 0, why: '', time: 0, loot: 0, bank: 0, stars: 1, rammed: 0, wrecks: 0, nitro: 100, bust: 0, spawn: 5, block: 20, spike: 25, shake: 0, heist: null, progress: 0, seen: false, target: null, picked: null, route: null, routeIn: 0, hurt: 0, atHome: true, top: 0 });
    game.cooldown.clear();
    Object.assign(game.known, { x: HIDEOUT.x, z: HIDEOUT.z, vx: 0, vz: 0, age: 0 });
    const x = HIDEOUT.x, z = HIDEOUT.z + 5;
    player.vehicle.recover({ x, y: heightAt(x, z) - 0.35, z, yaw: 0 });
    player.dead = false; player.skids = [null, null];
    repair();
    read(player);
    player.prevPos.set(player.x, player.y, player.z); player.prevRot.set(0, 0, 0, 1);
    for (const item of traffic) placeTraffic(item, 50, 240);
    // the first patrol is already waiting down the street
    addCop({ x: -312, z: -150, yaw: 0 });
    helis[0].show(false, player); helis[1].show(false, player);
    camYaw = 0;
    camera.position.set(x, player.y + 2.5, z - 8);
  }
  function start() {
    reset();
    show(null);
    sound.radio.tune(game.station);
    popup(t('LOS GEHTS', 'GO'), t('Raub etwas aus und bring das Geld zurück', 'Rob something and bring the money home'));
    sound.chime([69, 81], 0.1);
  }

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
  $('pauseButton').onclick = () => show('pause');
  $('camButton').onclick = () => { game.cam = (game.cam + 1) % VIEWS.length; };
  $('mapButton').onclick = () => show('bigmap');
  $('radioButton').onclick = radio;
  $('lightButton').onclick = () => { game.lights = !game.lights; };
  $('recoverButton').onclick = () => recover();
  $('mapClose').onclick = () => show(null);
  $('map').onclick = () => show('bigmap');
  $('big').onclick = event => {
    const box = $('big').getBoundingClientRect(), scale = Math.min(box.width / $('big').width, box.height / $('big').height);
    const px = (event.clientX - box.left - (box.width - $('big').width * scale) / 2) / scale, py = (event.clientY - box.top - (box.height - $('big').height * scale) / 2) / scale;
    const at = island.toWorld(px, py);
    const place = [...openHeists(), { ...HIDEOUT, de: 'Werkstatt', en: 'Garage' }].find(h => Math.hypot(h.x - at.x, h.z - at.z) < 30);
    game.picked = place ? { x: place.x, z: place.z, name: de ? place.de : place.en } : { ...at, name: t('Dein Ziel', 'Your waypoint') };
    game.routeIn = 0; navigate(0);
    drawBig($('big'), island, radarState(), de);
  };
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

  function recover() {
    if (game.over || game.mode !== 'play') return;
    if (Math.hypot(player.vx, player.vz) > 7 && !player.vehicle.state.upsideDown) return popup(t('Erst langsamer', 'Slow down first'));
    const road = nearRoad(player.x, player.z, 4);
    if (road.edge && road.distance > road.edge.width) player.vehicle.recover({ x: road.x, y: road.y, z: road.z, yaw: player.yaw });
    else player.vehicle.recover();
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
    bloom.setSize(innerWidth / 2, innerHeight / 2);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  for (let i = 0; i < (phone ? 7 : 14); i++) addTraffic();
  reset();
  for (let i = 0; i < 60; i++) { player.vehicle.step({ throttle: 0, brake: 0, steer: 0, handbrake: true }, STEP); physics.step(); }
  read(player);
  player.prevPos.set(player.x, player.y, player.z);
  resize();
  if (store.best) $('menuBest').textContent = `${t('Dein Rekord', 'Your record')}: ${money(store.best)}`;
  $('loading').hidden = true;
  show('menu');

  let last = performance.now(), bank = 0, slow = 0;
  const still = { throttle: 0, brake: 0, steer: 0, up: 0, down: 0, jumpHeld: false, boost: false, lookBack: false };
  function frame(time) {
    const real = (time - last) / 1000, dt = clamp(real, 0.001, 0.05);
    last = time;
    const keys = input.read();
    if (keys.pause && ['play', 'pause', 'bigmap'].includes(game.mode)) show(game.mode === 'play' ? 'pause' : null);
    else if (keys.map && (game.mode === 'play' || game.mode === 'bigmap')) show(game.mode === 'play' ? 'bigmap' : null);
    if (game.mode === 'menu' && keys.jump) start();
    if (game.mode !== 'pause' && game.mode !== 'bigmap') {
      if (game.mode === 'play') {
        if (keys.camera) game.cam = (game.cam + 1) % VIEWS.length;
        if (keys.radio) radio();
        if (keys.lights) game.lights = !game.lights;
        if (keys.gearbox) { player.vehicle.state.manual = !player.vehicle.state.manual; popup(player.vehicle.state.manual ? t('Handschaltung (Q / E)', 'Manual gears (Q / E)') : t('Automatik', 'Automatic')); }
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
      draw(dt, game.mode === 'play' ? bank / STEP : 1, game.mode === 'play' ? keys : still);
      noises(dt);
      if (game.mode === 'play') hud(dt);
      composer.render();
    }
    // a weak device gets the plain picture
    slow = real > 0.034 && real < 0.5 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 80) {
      slow = 0;
      if (bloom.enabled && !phone) bloom.enabled = false;
      else if (renderer.getPixelRatio() > 0.8) { renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() - 0.25)); resize(); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // for tests: run the game without the clock, so that a hidden tab shows the right place
  window.__game = {
    game, player, cops, traffic, debris, helis, world, physics, renderer, scene, camera, composer, bloom, headlight, start, show,
    run(seconds, keys = {}) {
      const all = { steer: 0, up: 0, down: 0, jumpHeld: false, boost: false, ...keys };
      for (let i = 0; i < seconds * 60; i++) { if (game.mode === 'play') step(STEP, all); if (i % 3 === 0) { draw(STEP * 3, 1, all); hud(STEP * 3); } }
      draw(STEP, 1, all); hud(STEP); composer.render();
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
  console.error(error);
  const box = $('loading');
  box.hidden = false;
  box.textContent = `${t('Das Spiel konnte nicht starten', 'The game could not start')}: ${error.message}`;
});
