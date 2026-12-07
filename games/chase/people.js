// People on the pavements and the beaches. They stroll, and they get out of the way of cars in time.
// Also the figure you control when you get out.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, angleDiff, random } from '../shared/util.js';
import { EDGES, heightAt, insideness } from './map.js';

const SKIN = [0xf1c7a3, 0xd89c74, 0xa86f4b, 0x7a4a30, 0xf6d6bd];
const SHIRT = [0xd9463b, 0x2f6fb0, 0xf0f0ec, 0x2f8f62, 0xe8b33a, 0x7a4fb0, 0x20232a, 0x38b6c4, 0xe9779a];
const TROUSERS = [0x2a3550, 0x1d1f24, 0x6b5a45, 0x41607a, 0xb9ad97];
const HAIR = [0x1c120c, 0x4a2c17, 0x9a6a2f, 0x2b2b2b, 0xc9a15a];

/** The parts of a figure, each pivoting where a joint would be. Height 1.75 m. */
const tint = (geometry, r, g, b) => {
  const n = geometry.attributes.position.count, colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
};
const merge = list => mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)));
const parts = () => ({
  torso: merge([new RoundedBoxGeometry(0.42, 0.58, 0.25, 3, 0.1).translate(0, 1.2, 0), new RoundedBoxGeometry(0.5, 0.17, 0.24, 3, 0.07).translate(0, 1.43, 0)]),
  hips: new RoundedBoxGeometry(0.36, 0.2, 0.22, 2, 0.07).translate(0, 0.87, 0),
  head: merge([new THREE.SphereGeometry(0.125, 18, 14).scale(1, 1.18, 1.05).translate(0, 1.68, 0.01), new THREE.CylinderGeometry(0.052, 0.06, 0.12, 10).translate(0, 1.54, 0)]),
  hair: new THREE.SphereGeometry(0.138, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.15, 1.08).translate(0, 1.7, -0.02),
  // trousers with a dark shoe on the end (vertex colours: white keeps the trouser colour)
  leg: merge([tint(new RoundedBoxGeometry(0.15, 0.82, 0.17, 2, 0.06).translate(0, -0.41, 0), 1, 1, 1), tint(new RoundedBoxGeometry(0.16, 0.1, 0.3, 2, 0.045).translate(0, -0.83, 0.06), 0.16, 0.16, 0.18)]),
  arm: merge([tint(new RoundedBoxGeometry(0.1, 0.5, 0.11, 2, 0.045).translate(0, -0.25, 0), 1, 1, 1), tint(new THREE.SphereGeometry(0.052, 10, 8).translate(0, -0.56, 0), 0.92, 0.72, 0.58)]),
});
const JOINTS = { legL: ['leg', 0.1, 0.88], legR: ['leg', -0.1, 0.88], armL: ['arm', 0.285, 1.47], armR: ['arm', -0.285, 1.47] };

/** One figure as ordinary meshes, for the player. */
export function createFigure(scene, { shirt = 0xb85a34, trousers = 0x2a3550, skin = 0xd89c74, hair = 0x2a1a0e } = {}) {
  const P = parts(), root = new THREE.Group();
  const mat = (color, vertexColors = false) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, vertexColors });
  const colours = { torso: mat(shirt), hips: mat(trousers), head: mat(skin), hair: mat(hair), leg: mat(trousers, true), arm: mat(shirt, true) };
  const add = (name, x = 0, y = 0) => { const m = new THREE.Mesh(P[name], colours[name]); m.position.set(x, y, 0); m.castShadow = true; root.add(m); return m; };
  for (const name of ['torso', 'hips', 'head', 'hair']) add(name);
  const limbs = Object.fromEntries(Object.entries(JOINTS).map(([key, [name, x, y]]) => [key, add(name, x, y)]));
  scene.add(root);
  let step = 0;
  return {
    root,
    set(x, y, z, yaw, speed, dt) {
      root.position.set(x, y, z); root.rotation.y = yaw;
      step += speed * dt * 2.3;
      const swing = Math.sin(step) * clamp(speed / 3, 0, 1) * 0.75;
      limbs.legL.rotation.x = swing; limbs.legR.rotation.x = -swing; limbs.armL.rotation.x = -swing * 0.8; limbs.armR.rotation.x = swing * 0.8;
    },
  };
}

export function createCrowd(scene, count, beach) {
  const P = parts(), r = random(321);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const limbMaterial = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true });
  const names = ['torso', 'hips', 'head', 'hair', 'legL', 'legR', 'armL', 'armR'];
  const meshes = Object.fromEntries(names.map(name => {
    const mesh = new THREE.InstancedMesh(P[JOINTS[name]?.[0] ?? name], JOINTS[name] ? limbMaterial : material, count);
    mesh.frustumCulled = false; mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return [name, mesh];
  }));
  const sidewalks = EDGES.filter(e => !e.dirt && /^[gsnt]/.test(e.a.name) && /^[gsnt]/.test(e.b.name));
  const color = new THREE.Color(), pick = list => list[Math.floor(r() * list.length)];
  const people = Array.from({ length: count }, (_, i) => {
    const skin = pick(SKIN), shirt = pick(SHIRT), trousers = pick(TROUSERS), hair = pick(HAIR);
    const colours = { torso: shirt, hips: trousers, head: skin, hair, legL: trousers, legR: trousers, armL: shirt, armR: shirt };
    for (const name of names) meshes[name].setColorAt(i, color.set(colours[name]));
    return { x: 0, z: 0, yaw: 0, pace: 1 + r() * 0.7, step: r() * 7, size: 0.92 + r() * 0.16, edge: null, i: 0, way: 1, side: 1, home: null, jump: 0, jx: 0, jz: 0, scared: 0, placed: false, lane: 1.2 + r() * 1.9 };
  });

  /** Somewhere to be, between `from` and `to` metres from the focus. */
  function relocate(p, focus, from, to) {
    for (let tries = 0; tries < 25; tries++) {
      if (r() < 0.22 && beach.length) {
        const spot = beach[Math.floor(r() * beach.length)], d = Math.hypot(spot.x - focus.x, spot.z - focus.z);
        if (d < from || d > to) continue;
        Object.assign(p, { x: spot.x + (r() - 0.5) * 6, z: spot.z + (r() - 0.5) * 6, edge: null, home: spot, yaw: r() * 7, placed: true, scared: 0, jump: 0 });
        return;
      }
      const edge = sidewalks[Math.floor(r() * sidewalks.length)], i = 2 + Math.floor(r() * Math.max(1, edge.points.length - 4));
      const [x, z] = edge.points[i] ?? edge.points[0], d = Math.hypot(x - focus.x, z - focus.z);
      if (d < from || d > to) continue;
      Object.assign(p, { edge, i, way: r() < 0.5 ? 1 : -1, side: r() < 0.5 ? 1 : -1, home: null, x, z, placed: true, scared: 0, jump: 0 });
      const target = walkTarget(p);
      p.x = target[0]; p.z = target[1];
      return;
    }
    p.placed = false;
  }
  function walkTarget(p) {
    const points = p.edge.points, i = clamp(p.i, 0, points.length - 1);
    const [x, z] = points[i], [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az) || 1, off = (p.edge.width / 2 + p.lane) * p.side;
    return [x - (bz - az) / l * off, z + (bx - ax) / l * off];
  }

  const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), scale = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    people,
    scatter(focus) { for (const p of people) relocate(p, focus, 8, 170); },
    /** cars: [{ x, z, vx, vz }]; horn: true when the player honks at `focus`. */
    update(dt, focus, cars, horn) {
      people.forEach((p, i) => {
        if (!p.placed || Math.hypot(p.x - focus.x, p.z - focus.z) > 200) relocate(p, focus, 70, 180);
        if (!p.placed) { for (const name of names) meshes[name].setMatrixAt(i, hidden); return; }
        // a car coming this way?
        if (p.jump <= 0) for (const car of cars) {
          const dx = p.x - car.x, dz = p.z - car.z;
          if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
          const speed = Math.hypot(car.vx, car.vz), d = Math.hypot(dx, dz);
          if (speed < 2.5 && d > 2) continue;
          const along = speed > 0.1 ? (dx * car.vx + dz * car.vz) / speed : 0, across = speed > 0.1 ? (dx * car.vz - dz * car.vx) / speed : 0;
          if (d < 2.2 || (along > 0 && along < speed * 0.75 + 4 && Math.abs(across) < 2.4)) {
            const away = across >= 0 ? 1 : -1;
            p.jx = (speed > 0.1 ? car.vz / speed : dx / (d || 1)) * away; p.jz = (speed > 0.1 ? -car.vx / speed : dz / (d || 1)) * away;
            p.jump = 0.5; p.scared = 3;
            break;
          }
        }
        if (horn && p.jump <= 0 && Math.hypot(p.x - focus.x, p.z - focus.z) < 14) { const d = Math.hypot(p.x - focus.x, p.z - focus.z) || 1; p.jx = (p.x - focus.x) / d; p.jz = (p.z - focus.z) / d; p.jump = 0.35; p.scared = 2; }

        let speed = 0, hop = 0;
        p.scared = Math.max(0, p.scared - dt);
        if (p.jump > 0) {
          p.jump -= dt;
          const nx = p.x + p.jx * 9 * dt, nz = p.z + p.jz * 9 * dt;
          if (insideness(nx, nz) > 1) { p.x = nx; p.z = nz; }
          hop = Math.sin(clamp(p.jump / 0.5, 0, 1) * Math.PI) * 0.5;
          p.yaw = Math.atan2(p.jx, p.jz); speed = 6;
        } else if (p.edge) {
          const [tx, tz] = walkTarget(p), d = Math.hypot(tx - p.x, tz - p.z);
          if (d < 1.2) {
            p.i += p.way;
            if (p.i <= 1 || p.i >= p.edge.points.length - 2) p.way *= -1;
          }
          speed = p.scared ? 4.2 : p.pace;
          p.yaw += angleDiff(Math.atan2(tx - p.x, tz - p.z), p.yaw) * Math.min(1, dt * 7);
          p.x += Math.sin(p.yaw) * speed * dt; p.z += Math.cos(p.yaw) * speed * dt;
        } else {
          // on the beach: wander a few steps, stand and look at the sea
          const d = Math.hypot(p.home.x - p.x, p.home.z - p.z);
          speed = Math.sin(p.step * 0.13 + i) > 0.1 || d > 5 ? p.pace * 0.7 : 0;
          if (d > 5) p.yaw += angleDiff(Math.atan2(p.home.x - p.x, p.home.z - p.z), p.yaw) * Math.min(1, dt * 3);
          else p.yaw += Math.sin(p.step * 0.2 + i * 3) * dt;
          p.x += Math.sin(p.yaw) * speed * dt; p.z += Math.cos(p.yaw) * speed * dt;
        }
        p.step += dt * (speed ? speed * 3.4 : 1);
        const swing = speed ? Math.sin(p.step) * clamp(speed / 3, 0.35, 1) * 0.7 : 0;
        matrix.compose(v.set(p.x, heightAt(p.x, p.z) + 0.1 + hop, p.z), q.setFromAxisAngle(UP, p.yaw), scale.setScalar(p.size));
        for (const name of names) {
          const joint = JOINTS[name];
          if (!joint) { meshes[name].setMatrixAt(i, matrix); continue; }
          const angle = name === 'legL' || name === 'armR' ? swing : -swing;
          local.makeRotationAxis(X, name.startsWith('arm') && p.scared ? angle - 2.2 : angle).setPosition(joint[1], joint[2], 0);
          meshes[name].setMatrixAt(i, local.premultiply(matrix));
        }
      });
      for (const name of names) meshes[name].instanceMatrix.needsUpdate = true;
    },
    set visible(on) { for (const name of names) meshes[name].count = on ? count : 0; },
    /** Shows only the first `share` (0..1) of the crowd. */
    density(share) { for (const name of names) meshes[name].count = Math.round(count * share); },
  };
}
