// Police helicopters with searchlight and gunner, and the streaks of the shots.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { damp, angleDiff, clamp, soft, paint } from '../shared/util.js';

let shared;
function materials() {
  if (shared) return shared;
  shared = {
    hull: new THREE.MeshPhysicalMaterial({ color: 0x14233f, metalness: 0.5, roughness: 0.35, clearcoat: 1 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xe9edf2, metalness: 0.3, roughness: 0.4, clearcoat: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b141c, metalness: 0.9, roughness: 0.04 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.5, roughness: 0.55 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.6, side: THREE.DoubleSide }),
    blur: new THREE.MeshBasicMaterial({ color: 0x1a1d22, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    text: new THREE.MeshBasicMaterial({ transparent: true, map: paint(512, 128, g => { g.fillStyle = '#10213f'; g.font = '900 96px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE', 256, 66); }) }),
  };
  return shared;
}

function model() {
  const M = materials(), root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = body) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // fuselage: a stretched drop, drawn as a lathe
  const drop = [[0.001, -2.3], [0.55, -2.1], [0.95, -1.5], [1.15, -0.5], [1.16, 0.4], [1.02, 1.3], [0.7, 2.0], [0.32, 2.4], [0.001, 2.52]].map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(drop, 28).rotateX(Math.PI / 2).scale(1, 1.05, 1), M.hull);
  add(new THREE.SphereGeometry(1.06, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.95, 1.15), M.glass, 0, 0.14, 1.28);
  add(new RoundedBoxGeometry(2.34, 0.34, 2.4, 3, 0.12), M.white, 0, -0.18, -0.1);
  add(new RoundedBoxGeometry(1.5, 0.65, 1.9, 4, 0.28), M.hull, 0, 1.12, -0.35);
  for (const side of [-1, 1]) {
    add(new THREE.PlaneGeometry(1.7, 0.42), M.text, side * 1.18, -0.18, -0.1).rotation.y = side * Math.PI / 2;
    add(new RoundedBoxGeometry(0.05, 0.72, 0.9, 2, 0.02), M.glass, side * 1.15, 0.38, 0.15);
    // skids
    add(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 10).rotateX(Math.PI / 2), M.dark, side * 1.05, -1.55, 0.2);
    for (const z of [-0.6, 0.9]) add(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 8), M.dark, side * 0.88, -1.13, z).rotation.z = side * 0.42;
  }
  add(new THREE.CylinderGeometry(0.16, 0.42, 4.4, 14).rotateX(Math.PI / 2), M.hull, 0, 0.28, -4.1);
  add(new RoundedBoxGeometry(0.1, 1.5, 0.75, 2, 0.04), M.hull, 0, 0.8, -6.3).rotation.x = -0.35;
  add(new RoundedBoxGeometry(1.9, 0.07, 0.45, 2, 0.03), M.white, 0, 0.3, -5.6);
  add(new THREE.CylinderGeometry(0.1, 0.13, 0.5, 10), M.dark, 0, 1.6, -0.2);
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.9, -0.2);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.BoxGeometry(5.2, 0.03, 0.3).translate(2.65, 0, 0).rotateY(i * Math.PI / 2);
    add(blade, M.blade, 0, 0, 0, rotor);
  }
  add(new THREE.CircleGeometry(5.3, 48).rotateX(-Math.PI / 2), M.blur, 0, 0, 0, rotor).castShadow = false;
  body.add(rotor);
  const tail = new THREE.Group();
  tail.position.set(0.22, 0.75, -6.4);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.02, 1.2, 0.13).rotateX(i * Math.PI * 2 / 3), M.blade, 0, 0, 0, tail);
  body.add(tail);
  // the gunner in the open door
  for (const part of [
    add(new RoundedBoxGeometry(0.34, 0.5, 0.3, 2, 0.1), M.dark, 1.12, 0.12, -0.55),
    add(new THREE.SphereGeometry(0.15, 12, 10), M.dark, 1.18, 0.5, -0.55),
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8).rotateZ(Math.PI / 2), M.dark, 1.55, 0.15, -0.55),
  ]) part.userData.gunner = true;
  const red = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft('255,60,40'), color: new THREE.Color(3, 3, 3), depthWrite: false }));
  red.position.set(0, -0.35, -2.1); red.scale.setScalar(0.8); body.add(red);
  return { root, body, rotor, tail, red };
}

/** The same airframe in civilian colours, to fly yourself: no gunner, no lettering. */
export function heliModel() {
  const heli = model();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xd8641c, metalness: 0.45, roughness: 0.32, clearcoat: 1 });
  const police = materials();
  heli.root.traverse(part => {
    if (part.material === police.hull) part.material = paint;
    if (part.material === police.text || part.userData.gunner || part.isSprite) part.visible = false;
  });
  return { root: heli.root, rotor: heli.rotor, tail: heli.tail };
}

/** One searchlight for both helicopters. It stays in the scene (dark when unused), because adding or removing a light makes every material recompile and the game freezes for a moment. */
export function createSearchlight(scene) {
  const lamp = new THREE.SpotLight(0xe8f1ff, 0, 90, 0.15, 0.45, 1.4);
  scene.add(lamp, lamp.target);
  return { lamp, owner: null };
}
export function createHelicopter(scene, shared = createSearchlight(scene)) {
  const heli = model();
  const lamp = shared.lamp, self = {};
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xbcd4ff, transparent: true, opacity: 0.018, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const state = { x: 0, y: 40, z: 0, vx: 0, vz: 0, yaw: 0, angle: Math.random() * 6, burst: 0, wait: 4, shot: 0, active: false, aimX: 0, aimZ: 0 };
  const down = new THREE.Vector3(0, -1, 0), beam = new THREE.Vector3();
  let time = 0;
  return {
    state, root: heli.root,
    show(on, near) {
      if (on === state.active) return;
      state.active = on;
      if (on) {
        Object.assign(state, { x: near.x - 160, y: 60, z: near.z - 140, aimX: near.x, aimZ: near.z, wait: 5 });
        scene.add(heli.root, cone);
        if (!shared.owner) { shared.owner = self; lamp.intensity = 800; }
      } else {
        scene.remove(heli.root, cone);
        if (shared.owner === self) { shared.owner = null; lamp.intensity = 0; }
      }
    },
    /** target: where it thinks you are. Returns the gun position when a shot goes off this frame. */
    update(dt, target, { sees, gun, ground }) {
      if (!state.active) return null;
      time += dt;
      state.angle += dt * 0.22;
      const radius = gun && sees ? 24 : 34;
      const wantX = target.x + Math.sin(state.angle) * radius + target.vx * 1.1, wantZ = target.z + Math.cos(state.angle) * radius + target.vz * 1.1;
      // it flies like something heavy: pulls toward the spot and swings past
      let ax = (wantX - state.x) * 0.55 - state.vx * 1.1, az = (wantZ - state.z) * 0.55 - state.vz * 1.1;
      const pull = Math.hypot(ax, az);
      if (pull > 22) { ax *= 22 / pull; az *= 22 / pull; }
      state.vx += ax * dt; state.vz += az * dt;
      state.x += state.vx * dt; state.z += state.vz * dt;
      state.y = damp(state.y, Math.max(ground, target.y) + (gun ? 21 : 29) + Math.sin(time * 0.9) * 1.2, 0.7, dt);
      // it looks at you, nose down when flying forward, banked in turns
      const face = Math.atan2(target.x - state.x, target.z - state.z) + (gun && sees ? -0.9 : 0);
      state.yaw += angleDiff(face, state.yaw) * Math.min(1, dt * 1.6);
      heli.root.position.set(state.x, state.y, state.z);
      heli.root.rotation.y = state.yaw;
      const forward = state.vx * Math.sin(state.yaw) + state.vz * Math.cos(state.yaw), sideways = state.vx * Math.cos(state.yaw) - state.vz * Math.sin(state.yaw);
      heli.body.rotation.set(clamp(forward * 0.012, -0.22, 0.22), 0, clamp(-sideways * 0.012, -0.22, 0.22));
      heli.rotor.rotation.y += dt * 31; heli.tail.rotation.x += dt * 47;
      heli.red.visible = time % 1 < 0.12;

      const follow = sees ? 3.2 : 0.8;
      state.aimX = damp(state.aimX, sees ? target.x + target.vx * 0.2 : target.x + Math.sin(time * 0.8) * 30, follow, dt);
      state.aimZ = damp(state.aimZ, sees ? target.z + target.vz * 0.2 : target.z + Math.cos(time * 0.6) * 30, follow, dt);
      if (!shared.owner) { shared.owner = self; lamp.intensity = 800; }
      const lit = shared.owner === self;
      const lampPos = lit ? lamp.position : cone.position;
      lampPos.set(state.x, state.y - 1.2, state.z);
      if (lit) lamp.target.position.set(state.aimX, target.y, state.aimZ);
      beam.set(state.aimX - state.x, target.y - state.y + 1.2, state.aimZ - state.z);
      const length = beam.length();
      cone.position.set(state.x, state.y - 1.2, state.z);
      cone.quaternion.setFromUnitVectors(down, beam.normalize());
      cone.scale.set(length * 0.15, length, length * 0.15);

      if (!gun || !sees || Math.hypot(target.x - state.x, target.z - state.z) > 70) { state.burst = 0; return null; }
      if (state.burst <= 0) {
        state.wait -= dt;
        if (state.wait <= 0) { state.burst = 7; state.wait = 2.4 + Math.random() * 2; state.shot = 0; }
        return null;
      }
      state.shot -= dt;
      if (state.shot > 0) return null;
      state.shot = 0.11; state.burst--;
      return { x: state.x + Math.cos(state.yaw) * 1.8, y: state.y + 0.1, z: state.z - Math.sin(state.yaw) * 1.8 };
    },
  };
}

/** Short bright streaks that fly from the gun to where the bullet ends. */
export function createTracers(scene, count = 40) {
  const geometry = new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0);
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 1.6) });
  const list = Array.from({ length: count }, () => { const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; scene.add(mesh); return { mesh, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, duration: 0, done: null }; });
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  let next = 0;
  return {
    fire(from, to, done) {
      const item = list[next]; next = (next + 1) % count;
      item.from.copy(from); item.to.copy(to); item.t = 0; item.done = done;
      item.duration = Math.max(0.05, item.from.distanceTo(item.to) / 260);
      item.mesh.visible = true;
    },
    update(dt) {
      for (const item of list) {
        if (!item.mesh.visible) continue;
        item.t += dt / item.duration;
        if (item.t >= 1) { item.mesh.visible = false; item.done?.(item.to); continue; }
        dir.subVectors(item.to, item.from);
        const length = dir.length(), streak = Math.min(7, length * item.t);
        dir.normalize();
        item.mesh.position.copy(item.from).addScaledVector(dir, length * item.t - streak);
        item.mesh.quaternion.setFromUnitVectors(up, dir);
        item.mesh.scale.y = Math.max(0.1, streak);
      }
    },
    clear() { for (const item of list) item.mesh.visible = false; },
  };
}
