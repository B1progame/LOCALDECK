// Mountain bike and rider: wheels, crank and fork move, legs and arms follow with two-bone IK.
import * as THREE from 'three';
import { loadModel } from '../shared/models.js';
import parts from '../models/bike.json';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
const HEAD = v(0.40, 0.85, 0), STEER_AXIS = v(-0.316, 0.949, 0);
const REAR = v(-0.6, 0.36, 0), FRONT = v(0.63, 0.35, 0), BB = v(-0.12, 0.34, 0);

/** A limb part between two points; thicker at the start than at the end. */
function limb(r0, r1, material, segments = 7) {
  const geometry = new THREE.CylinderGeometry(r1, r0, 1, segments, 1, true);
  geometry.translate(0, 0.5, 0);
  const group = new THREE.Group();
  const tube = new THREE.Mesh(geometry, material);
  const a = new THREE.Mesh(new THREE.IcosahedronGeometry(r0, 1), material), b = new THREE.Mesh(new THREE.IcosahedronGeometry(r1, 1), material);
  for (const mesh of [tube, a, b]) { mesh.castShadow = true; group.add(mesh); }
  const dir = v(0, 0, 0);
  group.set = (from, to) => {
    dir.subVectors(to, from);
    const length = dir.length() || 1e-4;
    tube.position.copy(from); tube.scale.set(1, length, 1);
    tube.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / length));
    a.position.copy(from); b.position.copy(to);
  };
  return group;
}

/** Knee or elbow between root and target; `bend` says to which side the joint points. */
const reach = new THREE.Vector3(), side = new THREE.Vector3();
function joint(root, target, upper, lower, bend, out) {
  reach.subVectors(target, root);
  const distance = Math.min(reach.length(), upper + lower - 1e-3);
  reach.normalize();
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  side.copy(bend).addScaledVector(reach, -bend.dot(reach)).normalize();
  return out.copy(root).addScaledVector(reach, along).addScaledVector(side, height);
}

export function createBike(colors = {}) {
  const model = loadModel(parts, (material, name) => { if (name === "paint" && colors.frame !== undefined) material.color.set(colors.frame); });
  const root = new THREE.Group();           // origin on the ground under the middle of the bike, +Z forward
  const body = new THREE.Group();           // model space: +X forward
  body.rotation.y = -Math.PI / 2;
  body.position.y = 0.016;
  root.add(body);
  body.add(model.frame);

  const rear = model.wheel; rear.position.copy(REAR); body.add(rear);
  const steer = new THREE.Group(); steer.position.copy(HEAD); body.add(steer);
  model.fork.position.copy(HEAD).negate(); steer.add(model.fork);
  const front = model.wheel.clone(); front.position.subVectors(FRONT, HEAD); steer.add(front);
  const crank = model.crank; crank.position.copy(BB); body.add(crank);
  const pedals = [model.pedal, model.pedal.clone()];
  pedals.forEach(pedal => body.add(pedal));

  // Rider
  const flat = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
  const jersey = flat(colors.jersey ?? 0x1565d8), jersey2 = flat(colors.accent ?? 0xffd22e), pants = flat(0x1d2230);
  const skin = flat(0xd89a72), glove = flat(0x15161a), shoe = flat(0xf2f2f4), helmetColor = flat(colors.helmet ?? 0xff5a1f, 0.35);
  const rider = new THREE.Group(); body.add(rider);
  const add = object => { rider.add(object); return object; };
  const torso = add(limb(0.12, 0.165, jersey, 8)), hips = add(limb(0.115, 0.105, pants));
  const stripe = add(limb(0.152, 0.17, jersey2, 8));
  const neck = add(limb(0.05, 0.045, skin));
  const legs = [-1, 1].map(() => ({ thigh: add(limb(0.095, 0.062, pants)), shin: add(limb(0.062, 0.04, skin)), sock: add(limb(0.047, 0.043, jersey2)), foot: add(limb(0.052, 0.042, shoe)) }));
  const arms = [-1, 1].map(() => ({ upper: add(limb(0.068, 0.047, jersey)), lower: add(limb(0.047, 0.032, skin)), hand: add(limb(0.04, 0.036, glove)) }));

  const head = add(new THREE.Group());
  const part = (geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = true; head.add(mesh); return mesh;
  };
  part(new THREE.IcosahedronGeometry(0.105, 1), skin, 0, 0, 0);
  part(new THREE.SphereGeometry(0.135, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetColor, -0.012, 0.022, 0, 1.14, 1, 1);
  part(new THREE.BoxGeometry(0.1, 0.014, 0.19), helmetColor, 0.13, 0.062, 0).rotation.z = 0.16;
  part(new THREE.BoxGeometry(0.05, 0.05, 0.2), new THREE.MeshStandardMaterial({ color: 0x20e0ff, metalness: 0.9, roughness: 0.08 }), 0.095, 0.012, 0);
  part(new THREE.BoxGeometry(0.2, 0.02, 0.03), jersey2, -0.02, 0.155, 0);
  const pack = add(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.22), flat(0x20252f)));
  pack.castShadow = true;

  const hip = v(0, 0, 0), chest = v(0, 0, 0), a = v(0, 0, 0), b = v(0, 0, 0), foot = v(0, 0, 0), hand = v(0, 0, 0);
  const dirUp = v(0, 0, 0);
  let crankAngle = 0.35, wheelAngle = 0;

  /** speed m/s, pedal 0..1, turn -1..1, crouch 0..1, stand 0..1 (descending), air 0..1, shift -1 (weight back) .. 1 (forward) */
  function update(dt, { speed = 0, pedal = 0, turn = 0, crouch = 0, stand = 1, air = 0, shift = 0 } = {}) {
    wheelAngle -= speed * dt / 0.38;
    rear.rotation.z = front.rotation.z = wheelAngle;
    crankAngle -= pedal * dt * 7.5;
    if (pedal < 0.05) crankAngle += Math.atan2(Math.sin(-crankAngle), Math.cos(-crankAngle)) * Math.min(1, dt * 4); // level pedals when coasting
    crank.rotation.z = crankAngle;
    steer.quaternion.setFromAxisAngle(STEER_AXIS, -turn * 0.32);

    const lift = stand * (1 - pedal * 0.6) * 0.07 + air * 0.05 - crouch * 0.13;
    hip.set(-0.3 + stand * 0.06 - air * 0.04 + shift * (shift < 0 ? 0.2 : 0.14), 1.03 + lift + Math.min(0, shift) * 0.09, turn * 0.05);
    chest.set(0.09 + crouch * 0.05 + shift * 0.13, 1.37 + lift * 0.7 - crouch * 0.05 - Math.max(0, shift) * 0.07, turn * 0.09);
    torso.set(hip, chest);
    stripe.set(a.lerpVectors(hip, chest, 0.52), b.lerpVectors(hip, chest, 0.68));
    hips.set(a.set(hip.x - 0.04, hip.y - 0.04, hip.z), b.lerpVectors(hip, chest, 0.2));
    dirUp.subVectors(chest, hip).normalize();
    pack.position.lerpVectors(hip, chest, 0.62).add(v(-dirUp.y * 0.17, dirUp.x * 0.17, 0));
    pack.rotation.z = -Math.atan2(dirUp.x, dirUp.y);
    head.position.set(chest.x + 0.13, chest.y + 0.19, chest.z * 1.2);
    head.rotation.set(0, -turn * 0.35, -0.08);
    neck.set(chest, a.set(head.position.x - 0.02, head.position.y - 0.06, head.position.z));

    [-1, 1].forEach((side, i) => {
      const angle = crankAngle + (side > 0 ? Math.PI : 0);   // side -1 = right leg at +x of the crank
      foot.set(BB.x + Math.cos(angle) * 0.17, BB.y + Math.sin(angle) * 0.17, side * 0.13);
      pedals[i].position.copy(foot);
      const leg = legs[i];
      const ankle = a.set(foot.x - 0.06, foot.y + 0.085, side * 0.125);
      const top = v(hip.x, hip.y - 0.02, hip.z + side * 0.095);
      const knee = joint(top, ankle, 0.46, 0.46, v(1, 0.35, side * 0.12), b);
      leg.thigh.set(top, knee); leg.shin.set(knee, ankle);
      leg.sock.set(v(0, 0, 0).lerpVectors(knee, ankle, 0.72), ankle);
      leg.foot.set(v(foot.x - 0.075, foot.y + 0.055, side * 0.125), v(foot.x + 0.085, foot.y + 0.035, side * 0.125));

      const arm = arms[i];
      hand.set(0.405, 1.055, side * 0.31).sub(HEAD).applyQuaternion(steer.quaternion).add(HEAD);
      const shoulder = v(chest.x - 0.01, chest.y - 0.02, chest.z + side * 0.18);
      const elbow = joint(shoulder, hand, 0.29, 0.28, v(-0.25, 0.1, side), a);
      arm.upper.set(shoulder, elbow); arm.lower.set(elbow, hand);
      arm.hand.set(v(hand.x - 0.035, hand.y + 0.015, hand.z), v(hand.x + 0.03, hand.y, hand.z));
    });
  }
  update(0);
  return { root, update, rider, body };
}
