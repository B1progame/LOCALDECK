// Cars: the models made with Forma, their lights, and one physics for player, police and traffic.
import * as THREE from 'three';
import { loadModel } from '../shared/models.js';
import { clamp, damp, soft, paint } from '../shared/util.js';
import sport from '../models/sport.json';
import sedan from '../models/sedan.json';
import heli from '../models/heli.json';

const tune = (material, name) => {
  if (name === 'headlight') { material.emissive.set(0xfff1cf); material.emissiveIntensity = 3.2; }
  if (name === 'taillight') { material.emissive.set(0xff1408); material.emissiveIntensity = 1.4; }
  if (name === 'glass') { material.color.set(0x0c1424); material.metalness = 0.9; material.roughness = 0.08; }
  if (name === 'paint') { material.metalness = 0.65; material.roughness = 0.24; }
};

let parts = null;
function library() {
  if (parts) return parts;
  const flat = (map, extra) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, ...extra });
  const beam = paint(128, 256, g => {
    // many soft spots that grow with the distance, so that the beam has no edges
    for (const x of [44, 84]) for (let i = 0; i < 14; i++) {
      const y = 244 - i * 15, radius = 9 + i * 2.5, light = g.createRadialGradient(x, y, 0, x, y, radius);
      light.addColorStop(0, `rgba(255,236,196,${0.3 * (1 - i / 15)})`); light.addColorStop(1, 'rgba(255,236,196,0)');
      g.fillStyle = light; g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  });
  parts = {
    sport: loadModel(sport, tune), sedan: loadModel(sedan, tune), heli: loadModel(heli, tune),
    shadow: flat(soft('0,0,0'), { opacity: 0.85 }),
    beam: flat(beam, { blending: THREE.AdditiveBlending, opacity: 0.42 }),
    glow: { red: soft('255,30,20'), blue: soft('40,90,255') },
    plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  };
  return parts;
}

/** kind: 'player', 'police' or 'traffic'. */
export function createCar(kind, color) {
  const lib = library(), model = kind === 'player' ? lib.sport : lib.sedan;
  const root = new THREE.Group(), body = new THREE.Group(), shell = new THREE.Group();
  shell.rotation.y = -Math.PI / 2;   // the models look along +X
  const own = new Map();
  const mine = material => {
    let copy = own.get(material);
    if (!copy) {
      own.set(material, copy = material.clone());
      if (material.name === 'paint' && color !== undefined) copy.color.set(color);
      if (material.name === 'door' && kind === 'traffic') copy.color.set(color);
      if (material.name === 'paint' && kind === 'player') copy.emissive.set(color).multiplyScalar(0.16);
    }
    return copy;
  };
  for (const name of ['body', 'cabin', ...(kind === 'police' ? ['bar'] : [])]) {
    const piece = model[name].clone();
    piece.traverse(o => { if (o.isMesh) o.material = mine(o.material); });
    shell.add(piece);
  }
  body.add(shell);
  const wheels = [], steering = [];
  for (const [x, z] of [[1.35, -0.95], [1.35, 0.95], [-1.35, -0.95], [-1.35, 0.95]]) {
    const pivot = new THREE.Group(), wheel = model.wheel.clone();
    pivot.position.set(x, 0.36, z);
    const side = new THREE.Group(); side.rotation.y = z > 0 ? Math.PI : 0; side.add(wheel); pivot.add(side);
    shell.add(pivot);
    wheels.push({ wheel, flip: z > 0 ? -1 : 1 });
    if (x > 0) steering.push(pivot);
  }
  const shadow = new THREE.Mesh(lib.plane, lib.shadow); shadow.scale.set(3.6, 1, 6); shadow.position.y = 0.04;
  const beam = new THREE.Mesh(lib.plane, lib.beam); beam.scale.set(7, 1, 17); beam.position.set(0, 0.07, 10.3);
  root.add(body, shadow, beam);

  const material = name => [...own.entries()].find(([source]) => source.name === name)?.[1];
  const tail = material('taillight');
  let bar = null;
  if (kind === 'police') {
    const red = material('red'), blue = material('blue');
    red.emissive.set(0xff1a10); blue.emissive.set(0x1450ff);
    const sprite = map => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(2.6); s.position.y = 1.85; body.add(s); return s; };
    const left = sprite(lib.glow.red), right = sprite(lib.glow.blue);
    left.position.x = 0.55; right.position.x = -0.55;
    const wash = new THREE.Mesh(lib.plane, new THREE.MeshBasicMaterial({ map: lib.glow.red, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2 }));
    wash.scale.set(12, 1, 12); wash.position.y = 0.09; root.add(wash);
    bar = (time, on) => {
      const phase = Math.floor(time * 7) % 2, strobe = Math.floor(time * 28) % 2;
      red.emissiveIntensity = on && phase ? 3.5 * (0.5 + strobe) : 0.15;
      blue.emissiveIntensity = on && !phase ? 3.5 * (0.5 + strobe) : 0.15;
      left.visible = on && Boolean(phase); right.visible = on && !phase; wash.visible = on;
      wash.material.map = phase ? lib.glow.red : lib.glow.blue;
    };
  }
  let spin = 0;
  return {
    root, body, bar,
    /** car: physics state; dt for the wheels and the lean of the body */
    pose(car, dt) {
      root.position.set(car.x, 0, car.z);
      root.rotation.y = car.yaw;
      spin += car.forward * dt / 0.36;
      for (const w of wheels) w.wheel.rotation.z = -spin * w.flip;
      for (const pivot of steering) pivot.rotation.y = -car.steer * 0.45;
      body.rotation.z = damp(body.rotation.z, clamp(car.side * 0.006 - car.steer * car.forward * 0.0019, -0.09, 0.09), 8, dt);
      body.rotation.x = damp(body.rotation.x, clamp(-car.push * 0.0016, -0.05, 0.05), 6, dt);
      if (tail) tail.emissiveIntensity = car.braking ? 5 : 1.4;
      beam.visible = !car.dead;
    },
  };
}

export function createHelicopter() {
  const lib = library(), root = new THREE.Group(), shell = new THREE.Group();
  shell.rotation.y = -Math.PI / 2;
  const rotor = new THREE.Group(), tail = new THREE.Group();
  for (let i = 0; i < 2; i++) { const blade = lib.heli.rotor.clone(); blade.rotation.y = i * Math.PI / 2; rotor.add(blade); }
  rotor.position.y = 1.38;
  for (let i = 0; i < 2; i++) { const blade = lib.heli.tail.clone(); blade.rotation.z = i * Math.PI / 2; tail.add(blade); }
  tail.position.set(-4.35, 0.35, 0.22);
  shell.add(lib.heli.body.clone(), rotor, tail);
  root.add(shell);
  // the beam is bright at the lamp and fades out before the ground
  const beamShape = new THREE.ConeGeometry(3.6, 1, 28, 6, true).translate(0, -0.5, 0), at = beamShape.attributes.position;
  const fade = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) fade.fill(Math.pow(1 + at.getY(i), 1.6), i * 3, i * 3 + 3);
  beamShape.setAttribute('color', new THREE.BufferAttribute(fade, 3));
  const cone = new THREE.Mesh(beamShape, new THREE.MeshBasicMaterial({ color: 0xcfe0ff, vertexColors: true, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending }));
  const spot = new THREE.Mesh(lib.plane, new THREE.MeshBasicMaterial({ map: soft('200,220,255'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.24 }));
  spot.scale.set(15, 1, 15);
  return {
    root, cone, spot,
    update(dt, x, y, z, aimX, aimZ) {
      root.position.set(x, y, z);
      root.rotation.y = Math.atan2(aimX - x, aimZ - z);
      rotor.rotation.y += dt * 38; tail.rotation.z += dt * 50;
      cone.position.set(x, y - 1, z);
      const aim = new THREE.Vector3(aimX - x, 1 - y, aimZ - z);
      cone.scale.y = aim.length();
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim.normalize());
      spot.position.set(aimX, 0.12, aimZ);
    },
  };
}

export const newCar = (x, z, yaw) => ({ x, z, yaw, vx: 0, vz: 0, forward: 0, side: 0, steer: 0, push: 0, braking: false, dead: false });

/** One step of driving. input: { gas, brake, steer, drift }; spec: { top, power, grip }. */
export function drive(car, input, spec, dt) {
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), rx = -fz, rz = fx;
  let forward = car.vx * fx + car.vz * fz, side = car.vx * rx + car.vz * rz;
  const before = forward;
  car.steer = damp(car.steer, input.steer, 10, dt);
  car.braking = false;
  if (!car.dead) {
    if (input.gas > 0) forward += input.gas * spec.power * clamp(1 - forward / spec.top, 0, 1.4) * dt;
    if (input.brake > 0) {
      if (forward > 1) { forward -= input.brake * 32 * dt; car.braking = true; }
      else forward -= input.brake * 12 * clamp(1 + forward / 13) * dt;
    }
  }
  forward -= forward * (car.dead ? 1.6 : 0.12) * dt + Math.sign(forward) * Math.min(Math.abs(forward), 1.1 * dt);
  if (input.drift) forward -= forward * 0.45 * dt;
  side *= Math.exp(-(input.drift ? 1.5 : spec.grip) * dt);
  // tight when slow, wide when fast, and wider swings with the handbrake
  const rate = 2.75 / (1 + Math.abs(forward) / 36) * (input.drift ? 1.45 : 1);
  car.yaw -= car.steer * rate * clamp(forward / 7, -1, 1) * dt;
  car.vx = fx * forward + rx * side; car.vz = fz * forward + rz * side;
  car.x += car.vx * dt; car.z += car.vz * dt;
  car.push = damp(car.push, (forward - before) / Math.max(dt, 1e-4), 8, dt);
  car.forward = forward; car.side = side;
}

/** Pushes the car out of walls and posts. Returns the hardest impact speed. */
export function collideWorld(car, city) {
  let hardest = 0;
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  for (const end of [1.35, -1.35]) {
    const px = car.x + fx * end, pz = car.z + fz * end, chunk = city.chunkAt(px, pz);
    if (!chunk) continue;
    const touch = (nx, nz, depth) => {
      car.x += nx * depth; car.z += nz * depth;
      const into = car.vx * nx + car.vz * nz;
      if (into < 0) {
        car.vx -= nx * into * 1.35; car.vz -= nz * into * 1.35;
        car.yaw += clamp((fx * nz - fz * nx) * end * -into * 0.012, -0.22, 0.22);
        car.vx *= 0.985; car.vz *= 0.985;
        hardest = Math.max(hardest, -into);
      }
    };
    for (const [ax, az, bx, bz] of chunk.walls) {
      const cx = clamp(px, ax, bx), cz = clamp(pz, az, bz), dx = px - cx, dz = pz - cz, d = Math.hypot(dx, dz);
      if (d >= 1.05) continue;
      if (d > 0.001) touch(dx / d, dz / d, 1.05 - d);
      else {   // already inside: leave by the nearest side
        const out = [[px - ax, -1, 0], [bx - px, 1, 0], [pz - az, 0, -1], [bz - pz, 0, 1]].sort((p, q) => p[0] - q[0])[0];
        touch(out[1], out[2], out[0] + 1.05);
      }
    }
    for (const [x, z, r] of chunk.posts) {
      const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz);
      if (d < r + 0.95 && d > 0.001) touch(dx / d, dz / d, r + 0.95 - d);
    }
  }
  return hardest;
}

/** Two cars bumping into each other. Returns the impact speed. */
export function collideCars(a, b, massA = 1, massB = 1) {
  if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) return 0;
  let hardest = 0;
  for (const i of [1.25, -1.25]) for (const j of [1.25, -1.25]) {
    const dx = a.x + Math.sin(a.yaw) * i - b.x - Math.sin(b.yaw) * j, dz = a.z + Math.cos(a.yaw) * i - b.z - Math.cos(b.yaw) * j;
    const d = Math.hypot(dx, dz);
    if (d >= 2.1 || d < 0.001) continue;
    const nx = dx / d, nz = dz / d, depth = 2.1 - d, share = massB / (massA + massB);
    a.x += nx * depth * share; a.z += nz * depth * share; b.x -= nx * depth * (1 - share); b.z -= nz * depth * (1 - share);
    const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (closing < 0) {
      const kick = -closing * 1.25;
      a.vx += nx * kick * share; a.vz += nz * kick * share; b.vx -= nx * kick * (1 - share); b.vz -= nz * kick * (1 - share);
      a.yaw += (Math.random() - 0.5) * Math.min(0.14, kick * 0.008); b.yaw += (Math.random() - 0.5) * Math.min(0.2, kick * 0.012);
      hardest = Math.max(hardest, -closing);
    }
  }
  return hardest;
}
