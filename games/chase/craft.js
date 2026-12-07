// A plane, a helicopter and a speedboat you can take. Each has its own simple flight or water physics.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, damp } from '../shared/util.js';
import { heightAt, insideness } from './map.js';
import { heliModel } from './air.js';

const G = 9.81;
const std = options => new THREE.MeshStandardMaterial(options);
const paintJob = color => new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.32, clearcoat: 1, side: THREE.DoubleSide });

function builder(root) {
  return (geometry, material, x = 0, y = 0, z = 0, parent = root) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
}

function planeModel() {
  const root = new THREE.Group(), add = builder(root);
  const white = paintJob(0xf1f3f6), red = paintJob(0xc7261c), glass = new THREE.MeshPhysicalMaterial({ color: 0x14222e, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.8 });
  const dark = std({ color: 0x1b1d21, roughness: 0.6, metalness: 0.4 });
  const body = [[0.001, -3.9], [0.12, -3.8], [0.34, -2.4], [0.62, -0.8], [0.7, 0.4], [0.66, 1.5], [0.5, 2.35], [0.3, 2.6], [0.001, 2.62]].map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(body, 28).rotateX(Math.PI / 2), white);
  const canopy = add(new THREE.SphereGeometry(0.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.92, 0.85, 1.7), glass, 0, 0.38, 0.35);
  // high wing with red tips and two struts
  add(new RoundedBoxGeometry(10.4, 0.16, 1.55, 3, 0.07), white, 0, 0.98, 0.25);
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(1.2, 0.18, 1.57, 3, 0.07), red, side * 4.65, 0.985, 0.25);
    add(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8), dark, side * 1.55, 0.35, 0.3).rotation.z = side * 1.08;
    add(new RoundedBoxGeometry(0.1, 0.62, 1.1, 2, 0.04), white, side * 0.35, 0.72, 0.25);
    // legs and wheels
    add(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 8), dark, side * 0.78, -0.75, 0.55).rotation.z = side * 0.55;
    add(new THREE.TorusGeometry(0.2, 0.1, 10, 20).rotateY(Math.PI / 2), dark, side * 1.06, -1.12, 0.55);
    add(new RoundedBoxGeometry(1.7, 0.09, 0.8, 2, 0.04), white, side * 0.95, 0.16, -3.4);
  }
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), dark, 0, -0.8, 1.9);
  add(new THREE.TorusGeometry(0.15, 0.08, 10, 18).rotateY(Math.PI / 2), dark, 0, -1.2, 1.9);
  add(new RoundedBoxGeometry(0.1, 1.55, 0.9, 2, 0.04), red, 0, 0.95, -3.45).rotation.x = -0.3;
  add(new RoundedBoxGeometry(0.06, 0.18, 4.2, 2, 0.03), red, 0.62, -0.05, 0);
  add(new RoundedBoxGeometry(0.06, 0.18, 4.2, 2, 0.03), red, -0.62, -0.05, 0);
  const prop = new THREE.Group();
  prop.position.set(0, 0, 2.72);
  add(new THREE.ConeGeometry(0.2, 0.42, 18).rotateX(Math.PI / 2), red, 0, 0, 0.1, prop);
  add(new THREE.BoxGeometry(0.14, 2.2, 0.04), dark, 0, 0, 0, prop);
  const blur = add(new THREE.CircleGeometry(1.12, 36), new THREE.MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0.01, prop);
  blur.castShadow = false;
  root.add(prop);
  return { root, prop, canopy, gear: 1.32 };
}

function boatModel() {
  const root = new THREE.Group(), add = builder(root);
  const white = paintJob(0xf4f4f0), blue = paintJob(0x1363c9), wood = std({ color: 0x8a5a34, roughness: 0.55 }), dark = std({ color: 0x17191c, roughness: 0.5, metalness: 0.5 });
  const outline = new THREE.Shape();
  outline.moveTo(-1.25, -2.7); outline.lineTo(1.25, -2.7); outline.quadraticCurveTo(1.45, 0.9, 0, 3.4); outline.quadraticCurveTo(-1.45, 0.9, -1.25, -2.7);
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 0.75, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.14, bevelSegments: 3, curveSegments: 18 }).rotateX(Math.PI / 2);
  add(hull, blue, 0, 0.62, 0);
  add(new THREE.ShapeGeometry(outline, 18).rotateX(Math.PI / 2).scale(0.97, 1, 0.97), new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.6, side: THREE.DoubleSide }), 0, 0.77, 0);
  add(new RoundedBoxGeometry(1.9, 0.12, 2.4, 2, 0.05), wood, 0, 0.8, -0.9);
  add(new RoundedBoxGeometry(1.7, 0.45, 0.55, 3, 0.14), white, 0, 1.05, -1.55);
  const shield = add(new RoundedBoxGeometry(1.8, 0.55, 0.07, 2, 0.03), new THREE.MeshPhysicalMaterial({ color: 0x14222e, metalness: 0.8, roughness: 0.05, transparent: true, opacity: 0.6 }), 0, 1.15, 0.45);
  shield.rotation.x = -0.45;
  add(new RoundedBoxGeometry(0.7, 0.75, 0.55, 3, 0.18), dark, 0, 0.95, -2.9);
  add(new THREE.TorusGeometry(0.22, 0.035, 8, 22), dark, 0.4, 1.12, 0.0).rotation.x = -0.4;
  return { root, canopy: shield, gear: 0 };
}

/** kind: plane | heli | boat. buildings: [{x, z, w, d, h, y}] */
export function createCraft(scene, kind, buildings, home) {
  const model = kind === 'plane' ? planeModel() : kind === 'boat' ? boatModel() : heliModel();
  const { root } = model;
  scene.add(root);
  const s = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, vx: 0, vy: 0, vz: 0, throttle: 0, ground: true, spin: 0 };
  const stand = kind === 'heli' ? 1.62 : kind === 'plane' ? model.gear : 0;
  const floor = (x, z) => kind === 'boat' ? 0 : Math.max(0, heightAt(x, z)) + stand;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function place() {
    root.position.set(s.x, s.y, s.z);
    euler.set(-s.pitch, s.yaw, s.roll);
    root.quaternion.setFromEuler(euler);
  }
  function spawn(at = home) {
    Object.assign(s, { x: at.x, z: at.z, y: floor(at.x, at.z), yaw: at.yaw ?? 0, pitch: 0, roll: 0, v: 0, vx: 0, vy: 0, vz: 0, throttle: 0, ground: true });
    place();
  }
  const hits = (x, y, z) => buildings.some(b => Math.abs(x - b.x) < b.w / 2 + 1.2 && Math.abs(z - b.z) < b.d / 2 + 1.2 && y < b.y + b.h + 0.8 && y > b.y - 3);

  function plane(dt, c) {
    s.throttle = clamp(s.throttle + (c.up - c.down) * dt * 0.55, 0, 1);
    if (s.ground) {
      const brake = c.down && s.throttle < 0.05 ? 9 : 0;
      s.v = Math.max(0, s.v + (s.throttle * 12.5 - 0.0042 * s.v * s.v - (s.v > 0.2 ? 0.9 + brake : 0)) * dt);
      s.yaw -= c.steer * dt * clamp(s.v / 8, 0, 1) * 0.85;
      s.roll = damp(s.roll, 0, 6, dt);
      s.pitch = damp(s.pitch, c.climb && s.v > 22 ? 0.2 : 0, 3, dt);
      if (s.v > 28 && s.pitch > 0.07) { s.ground = false; s.y += 0.15; }
    } else {
      s.roll = damp(s.roll, c.steer * 0.85, 2.2, dt);
      const lift = clamp((s.v - 20) / 14, 0, 1);
      s.pitch += ((c.climb ? 0.55 : 0) - (c.dive ? 0.6 : 0)) * dt * (0.35 + lift);
      if (!c.climb && !c.dive) s.pitch = damp(s.pitch, 0, 0.7, dt);
      if (s.v < 25) s.pitch -= (25 - s.v) * 0.02 * dt * 2;   // stall: the nose drops
      s.pitch = clamp(s.pitch, -0.9, 0.7);
      s.yaw -= G * Math.tan(s.roll) / Math.max(24, s.v) * dt * 1.5;
      s.v = Math.max(8, s.v + (s.throttle * 13.5 - 0.0046 * s.v * s.v - G * Math.sin(s.pitch)) * dt);
    }
    const flat = Math.cos(s.pitch) * s.v, sink = s.ground ? 0 : Math.max(0, 28 - s.v) * 0.7;
    s.vx = Math.sin(s.yaw) * flat; s.vz = Math.cos(s.yaw) * flat; s.vy = s.ground ? 0 : Math.sin(s.pitch) * s.v - sink;
  }

  function heli(dt, c) {
    s.spin = damp(s.spin, 1, 0.9, dt);
    const lift = (c.climb ? 11 : 0) - (c.dive ? 9 : 0);
    s.vy = damp(s.vy, s.spin > 0.8 ? lift : -3, 1.8, dt);
    if (!s.ground) s.yaw -= c.steer * dt * 1.35;
    const drive = s.ground ? 0 : (c.up - c.down) * 15;
    s.vx += Math.sin(s.yaw) * drive * dt; s.vz += Math.cos(s.yaw) * drive * dt;
    const drag = s.ground ? 5 : 0.42;
    s.vx -= s.vx * drag * dt; s.vz -= s.vz * drag * dt;
    // sideways speed dies faster than forward speed
    const side = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
    s.vx -= Math.cos(s.yaw) * side * dt * 1.2; s.vz += Math.sin(s.yaw) * side * dt * 1.2;
    s.v = Math.hypot(s.vx, s.vz);
    const forward = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
    s.pitch = damp(s.pitch, s.ground ? 0 : -forward * 0.007 - (c.up - c.down) * 0.1, 3, dt);
    s.roll = damp(s.roll, s.ground ? 0 : c.steer * Math.min(0.35, s.v * 0.01 + 0.08), 3, dt);
    s.ground = s.ground && s.vy <= 0.4;
  }

  function boat(dt, c, time) {
    const engine = c.up * 13 - c.down * (s.v > 0 ? 12 : 5);
    s.v = clamp(s.v + (engine * (c.boost ? 1.4 : 1) - s.v * Math.abs(s.v) * 0.012 - s.v * 0.12) * dt, -8, 38);
    s.yaw -= c.steer * dt * clamp(s.v / 7, -1, 1) * 1.15;
    s.roll = damp(s.roll, c.steer * clamp(s.v / 30, 0, 1) * 0.35, 3, dt);
    s.pitch = damp(s.pitch, clamp(s.v / 38, 0, 1) * 0.1 + Math.sin(time * 6 + s.x * 0.3) * 0.02 * clamp(s.v / 10, 0, 1), 4, dt);
    s.vx = Math.sin(s.yaw) * s.v; s.vz = Math.cos(s.yaw) * s.v; s.vy = 0;
  }

  let time = 0;
  spawn();
  return {
    kind, root, state: s, spawn, home,
    canopy: model.canopy,
    /** c: { up, down, steer, climb, dive, boost }, idle when nobody sits in it. Returns 'crash' | 'splash' | null. */
    update(dt, c, driven) {
      time += dt;
      if (!driven) {
        s.spin = damp(s.spin, 0, 0.8, dt);
        if (kind === 'boat') s.y = Math.sin(time * 1.4 + s.x) * 0.06;
        if (model.rotor) { model.rotor.rotation.y += dt * 31 * s.spin; model.tail.rotation.x += dt * 47 * s.spin; }
        place();
        return null;
      }
      if (kind === 'plane') plane(dt, c); else if (kind === 'heli') heli(dt, c); else boat(dt, c, time);
      const x = s.x + s.vx * dt, z = s.z + s.vz * dt;
      let y = s.y + s.vy * dt, event = null;
      if (kind === 'boat') {
        const bow = Math.sign(s.v) * 3;
        if (insideness(x + Math.sin(s.yaw) * bow, z + Math.cos(s.yaw) * bow) > -1.5) { if (Math.abs(s.v) > 17) event = 'crash'; s.v *= -0.25; }
        else { s.x = x; s.z = z; }
        s.y = Math.sin(time * 2.2 + s.x * 0.2) * 0.09;
      } else {
        const ground = floor(x, z), wet = insideness(x, z) < -3 && heightAt(x, z) < 0.3;
        if (hits(x, y, z)) event = 'crash';
        else if (y <= ground) {
          if (wet) event = 'splash';
          else if (!s.ground && (s.vy < (kind === 'heli' ? -7 : -8.5) || Math.abs(s.roll) > 0.45 || s.pitch < -0.28 || (kind === 'heli' && s.v > 11))) event = 'crash';
          y = ground; s.vy = Math.max(0, s.vy); s.ground = true;
        } else if (kind === 'plane' && s.ground && y - ground > 0.8) s.ground = false;
        if (kind === 'plane' && s.ground) { y = ground; if (wet) event = 'splash'; }
        s.x = clamp(x, -900, 1900); s.z = clamp(z, -800, 1400); s.y = Math.min(y, 420);
      }
      if (model.prop) model.prop.rotation.z += dt * (6 + s.throttle * 60);
      if (model.rotor) { model.rotor.rotation.y += dt * 31 * s.spin; model.tail.rotation.x += dt * 47 * s.spin; }
      place();
      return event;
    },
    /** Where the camera sits. view: 0 close, 1 far, 2 inside */
    camera(view, position, look) {
      const far = view === 1 ? 1.8 : 1, flatX = Math.sin(s.yaw), flatZ = Math.cos(s.yaw);
      if (view === 2) {
        position.set(0, kind === 'plane' ? 0.78 : kind === 'heli' ? 0.5 : 1.55, kind === 'plane' ? 0.45 : kind === 'heli' ? 1.55 : -0.5).applyQuaternion(root.quaternion).add(root.position);
        look.set(0, kind === 'plane' ? 0.6 : kind === 'heli' ? 0.2 : 1.1, 14).applyQuaternion(root.quaternion).add(root.position);
        return;
      }
      const back = (kind === 'plane' ? 13 : kind === 'heli' ? 13 : 9) * far, up = (kind === 'boat' ? 3.4 : 3.8) * far - (kind === 'plane' ? s.pitch * 5 : 0);
      position.set(s.x - flatX * back, Math.max(s.y + up, Math.max(0, heightAt(s.x - flatX * back, s.z - flatZ * back)) + 1.5), s.z - flatZ * back);
      look.set(s.x + flatX * 5, s.y + 0.8 + (kind === 'plane' ? s.pitch * 4 : 0), s.z + flatZ * 5);
    },
    info() { return { speed: Math.hypot(s.v, kind === 'heli' ? s.vy : 0) * 3.6, altitude: Math.max(0, s.y - floor(s.x, s.z)), throttle: s.throttle }; },
  };
}
