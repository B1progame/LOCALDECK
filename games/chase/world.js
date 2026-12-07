// Draws the island from map.js and gives it a body in the physics world.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, smooth, noise, random } from '../shared/util.js';
import { BOUNDS, CELL, COLS, ROWS, GRID, EDGES, NODES, NX, NZ, PADS, RAMPS, HEISTS, HIDEOUT, heightAt, insideness, nearRoad, inPad, layout, district } from './map.js';
import { SIGNALS, light } from './traffic.js';
import { makeTextures } from './textures.js';
import { parkedParts } from './car.js';

const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
const place = (x, y, z, turn = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(sx, sy, sz));

/** A box whose texture repeats every `u` metres sideways and `v` metres up. */
function box(w, h, d, u = 4, v = u) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const across = Math.abs(n.getX(i)) > 0.5 ? d : w, up = Math.abs(n.getY(i)) > 0.5 ? d : h;
    uv.setXY(i, uv.getX(i) * across / u, uv.getY(i) * up / v);
  }
  return g;
}
/** Collects pieces and joins them per material and map square, so thousands of parts cost few draw calls. */
function batcher(scene) {
  const bins = new Map();
  return {
    add(material, geometry, x, y, z, turn = 0, options) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      g.applyMatrix4(place(x, y, z, turn));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const key = `${material.uuid}:${Math.floor(x / 220)}:${Math.floor(z / 220)}`;
      if (!bins.has(key)) bins.set(key, { material, list: [], options });
      bins.get(key).list.push(g);
    },
    finish() {
      for (const { material, list, options = {} } of bins.values()) {
        const mesh = new THREE.Mesh(mergeGeometries(list), material);
        mesh.castShadow = options.cast ?? true; mesh.receiveShadow = options.receive ?? true;
        if (options.layer) mesh.layers.set(options.layer);
        if (options.order) mesh.renderOrder = options.order;
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        for (const g of list) g.dispose();
      }
      bins.clear();
    },
  };
}

export function createWorld({ scene, renderer, RAPIER, physics, phone }) {
  const T = makeTextures();
  const L = layout();
  const batch = batcher(scene);
  const ground = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const fixed = (desc, friction = 0.6) => physics.createCollider(desc.setFriction(friction), ground);
  const wall = (x, y, z, w, h, d, turn = 0) => fixed(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y + h / 2, z).setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }), 0.25);

  const standard = options => new THREE.MeshStandardMaterial(options);
  const repeat = (map, x, y = x) => { const t = map.clone(); t.repeat.set(x, y); t.needsUpdate = true; return t; };

  // ---------- sky, sun, reflections ----------
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 9.5), THREE.MathUtils.degToRad(-72));
  const sky = new Sky();
  sky.scale.setScalar(9000);
  const uniforms = sky.material.uniforms;
  // little haze around the sun: looking into it must not wash the picture out
  uniforms.turbidity.value = 3.2; uniforms.rayleigh.value = 1.8; uniforms.mieCoefficient.value = 0.0022; uniforms.mieDirectionalG.value = 0.72;
  uniforms.sunPosition.value.copy(sunDir);
  // the disc itself is thousands of times brighter than anything else and would flood the picture through the glow
  if (uniforms.showSunDisc) uniforms.showSunDisc.value = 0;
  if (uniforms.cloudCoverage) { uniforms.cloudCoverage.value = 0.38; uniforms.cloudDensity.value = 0.5; uniforms.cloudElevation.value = 0.55; }
  scene.add(sky);
  {
    const room = new THREE.Scene(), copy = new Sky();
    copy.scale.setScalar(900);
    for (const key of Object.keys(uniforms)) copy.material.uniforms[key].value = uniforms[key].value?.clone?.() ?? uniforms[key].value;
    if (copy.material.uniforms.showSunDisc) copy.material.uniforms.showSunDisc.value = 0;
    room.add(copy);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(500, 24), new THREE.MeshBasicMaterial({ color: 0x24241f }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -12; room.add(floor);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0, 0.1, 2000).texture;
    scene.environmentIntensity = 0.85;
  }
  scene.fog = new THREE.FogExp2(0x97a6bd, 0.00085);
  const ambient = new THREE.HemisphereLight(0x9fbcff, 0x4a3a2c, 0.75);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffc58a, 2.5);
  sun.castShadow = true;
  const shadowSize = phone ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 10, far: 420 });
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);

  // ---------- sea ----------
  const seaGeometry = new THREE.PlaneGeometry(9000, 9000, 1, 1);
  let water;
  if (phone) {
    const wave = repeat(T.water, 360);
    water = new THREE.Mesh(seaGeometry, standard({ color: 0x14384a, roughness: 0.12, metalness: 0.55, normalMap: wave, normalScale: new THREE.Vector2(0.55, 0.55) }));
    water.userData.wave = wave;
  } else {
    water = new Water(seaGeometry, { textureWidth: 512, textureHeight: 512, waterNormals: T.water, sunDirection: sunDir.clone(), sunColor: 0x7a5a3c, waterColor: 0x0d4152, distortionScale: 2.6, fog: true });
    water.material.uniforms.size.value = 2.4;
  }
  water.rotation.x = -Math.PI / 2;
  scene.add(water);

  // ---------- terrain ----------
  {
    const positions = new Float32Array(COLS * ROWS * 3), colors = new Float32Array(COLS * ROWS * 3), uvs = new Float32Array(COLS * ROWS * 2);
    const grassA = new THREE.Color(0x56703a), grassB = new THREE.Color(0x8a8747), sand = new THREE.Color(0xd9bd8a), rock = new THREE.Color(0x7d746a), wet = new THREE.Color(0x6a5f4a), dirt = new THREE.Color(0x7a6348), sandy = new THREE.Color(0xc2a06a), city = new THREE.Color(0x565a63), c = new THREE.Color();
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
      const i = r * COLS + k, x = BOUNDS.x0 + k * CELL, z = BOUNDS.z0 + r * CELL, y = GRID[i];
      positions.set([x, y, z], i * 3); uvs.set([x / 9, z / 9], i * 2);
      const d = insideness(x, z);
      const slope = Math.hypot((GRID[i + (k < COLS - 1 ? 1 : 0)] - y) / CELL, (GRID[i + (r < ROWS - 1 ? COLS : 0)] - y) / CELL);
      c.copy(grassA).lerp(grassB, clamp(noise(x * 0.02, z * 0.02) * 0.9 + 0.5));
      c.lerp(dirt, clamp(noise(x * 0.05 + 9, z * 0.05) * 1.6 - 0.5) * 0.6);
      c.lerp(rock, smooth(0.45, 0.85, slope) + smooth(24, 34, y) * 0.35);
      const area = district(x, z);
      if (area === 'sunset') c.lerp(sandy, 0.55 + noise(x * 0.015, z * 0.015) * 0.35);
      // the city floor: paving between the towers
      if (area === 'neon') c.lerp(city, smooth(60, 20, Math.max(Math.abs(x - 1140) - 250, Math.abs(z) - 250)));
      const beach = z < -270 || z > 960 ? 46 : 26;
      c.lerp(sand, smooth(beach + 8, beach - 6, d + noise(x * 0.06, z * 0.06) * 7));
      c.lerp(wet, smooth(0.55, -0.3, y));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const index = new Uint32Array((COLS - 1) * (ROWS - 1) * 6);
    let at = 0;
    for (let r = 0; r < ROWS - 1; r++) for (let k = 0; k < COLS - 1; k++) {
      const a = r * COLS + k;
      index.set([a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1], at); at += 6;
    }
    fixed(RAPIER.ColliderDesc.trimesh(positions.slice(), index.slice(), RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES), 0.9);
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    whole.setIndex(new THREE.BufferAttribute(index, 1));
    whole.computeVertexNormals();
    const normals = whole.attributes.normal.array;
    const material = standard({ vertexColors: true, map: T.grass, normalMap: T.grassNormal, normalScale: new THREE.Vector2(0.22, 0.22), roughness: 1, envMapIntensity: 0.55, color: new THREE.Color(1.55, 1.55, 1.55) });
    // in squares of 40 cells, so that only what is in view gets drawn
    const N = 40;
    for (let r0 = 0; r0 < ROWS - 1; r0 += N) for (let c0 = 0; c0 < COLS - 1; c0 += N) {
      const rows = Math.min(N, ROWS - 1 - r0) + 1, cols = Math.min(N, COLS - 1 - c0) + 1;
      const p = new Float32Array(rows * cols * 3), n = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3), u = new Float32Array(rows * cols * 2), idx = [];
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const i = (r0 + r) * COLS + c0 + k, j = r * cols + k;
        p.set(positions.subarray(i * 3, i * 3 + 3), j * 3); n.set(normals.subarray(i * 3, i * 3 + 3), j * 3); col.set(colors.subarray(i * 3, i * 3 + 3), j * 3); u.set(uvs.subarray(i * 2, i * 2 + 2), j * 2);
        if (r < rows - 1 && k < cols - 1) idx.push(j, j + cols, j + 1, j + 1, j + cols, j + cols + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, material);
      mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
  }

  // ---------- streets ----------
  const paved = (map, extra = {}) => standard({ map, normalMap: T.grain, normalScale: new THREE.Vector2(0.18, 0.18), roughness: 0.8, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, ...extra });
  const road2 = paved(T.street2), road4 = paved(T.street4);
  const plain = paved(T.asphalt, { polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
  const walk = standard({ map: T.concrete, normalMap: T.concreteNormal, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
  /** A strip that lies on the ground along a line, between two distances from its middle. */
  function strip(material, points, from, to, lift, across, along, start = 0) {
    const pos = [], uv = [], idx = [], n = [];
    let length = start;
    const parts = Math.max(1, Math.ceil((to - from) / 3.5));
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i], [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)];
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      if (i) length += Math.hypot(x - ax, z - az);
      for (let k = 0; k <= parts; k++) {
        const off = from + (to - from) * k / parts, px = x + rx * off, pz = z + rz * off;
        pos.push(px, heightAt(px, pz) + lift, pz); n.push(0, 1, 0);
        uv.push(across ? (off - from) / (to - from) : (off - from) / along, length / along);
        if (i && k) { const a = (i - 1) * (parts + 1) + k - 1, b = i * (parts + 1) + k - 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mid = points[points.length >> 1];
    const flat = g.toNonIndexed();
    // already in world coordinates
    flat.translate(-mid[0], 0, -mid[1]);
    batch.add(material, flat, mid[0], 0, mid[1], 0, { cast: false });
  }
  const townEdge = e => /^[gsnt]/.test(e.a.name) && /^[gsnt]/.test(e.b.name);
  const track = standard({ map: T.concrete, normalMap: T.grain, color: 0x9c7a4e, roughness: 1, polygonOffset: true, polygonOffsetFactor: -0.8, polygonOffsetUnits: -1.5 });
  for (const edge of EDGES) {
    if (edge.dirt) { strip(track, edge.points, -edge.width / 2, edge.width / 2, 0.06, false, 5); continue; }
    strip(edge.width >= 15 ? road4 : road2, edge.points, -edge.width / 2, edge.width / 2, 0.07, true, 16);
    if (townEdge(edge)) {
      const trimmed = edge.points.filter(([x, z]) => Math.hypot(x - edge.a.x, z - edge.a.z) > 13 && Math.hypot(x - edge.b.x, z - edge.b.z) > 13);
      if (trimmed.length > 1) for (const side of [-1, 1]) strip(walk, trimmed, side > 0 ? edge.width / 2 : -edge.width / 2 - 3.2, side > 0 ? edge.width / 2 + 3.2 : -edge.width / 2, 0.09, false, 3);
    }
  }
  /** A flat patch that follows the ground. */
  function patch(material, x, z, w, d, lift, tile = 6, options = { cast: false }) {
    const sx = Math.max(1, Math.round(w / 4)), sz = Math.max(1, Math.round(d / 4));
    const g = new THREE.PlaneGeometry(w, d, sx, sz).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + lift);
      if (tile) uv.setXY(i, (x + p.getX(i)) / tile, (z + p.getZ(i)) / tile);
    }
    g.computeVertexNormals();
    batch.add(material, g, x, 0, z, 0, options);
  }
  const white = standard({ color: 0xd8d8d0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -8 });
  const yellow = standard({ color: 0xd9a826, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -8 });
  const mark = (material, x, z, w, d, turn = 0) => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    batch.add(material, g, x, heightAt(x, z) + 0.115, z, turn, { cast: false });
  };
  for (const node of NODES) {
    const width = Math.max(...node.links.map(l => l.edge.width));
    if (node.links.length < 2) continue;
    if (node.links.every(l => l.edge.dirt)) continue;
    const grid = node.signal;
    if (grid) patch(plain, node.x, node.z, width + 0.4, width + 0.4, 0.095, 6);
    else {
      const g = new THREE.CircleGeometry(width / 2 + 0.6, 28).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { p.setY(i, heightAt(node.x + p.getX(i), node.z + p.getZ(i)) + 0.095); uv.setXY(i, p.getX(i) / 6, p.getZ(i) / 6); }
      batch.add(plain, g, node.x, 0, node.z, 0, { cast: false });
    }
    if (grid) for (const { to } of node.links) {
      // zebra crossings on every arm
      const dx = Math.sign(Math.round((to.x - node.x) / 40)), dz = Math.sign(Math.round((to.z - node.z) / 40));
      if (dx && dz) continue;
      for (let k = -6; k <= 6; k += 2) mark(white, node.x + dx * (width / 2 + 2.6) + dz * k, node.z + dz * (width / 2 + 2.6) + dx * k, dx ? 3 : 0.7, dx ? 0.7 : 3);
    }
  }

  // ---------- paved places ----------
  const lot = paved(T.asphalt, { color: 0xb8b8bc });
  const slab = standard({ map: T.concrete, normalMap: T.concreteNormal, roughness: 0.86, color: 0xd6d2ca, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1 });
  // the pavement between the downtown streets
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) patch(slab, -60 + i * 120, -100 + j * 120, 103, 103, 0.04, 6);
  const paving = standard({ map: T.concrete, normalMap: T.concreteNormal, roughness: 0.55, metalness: 0.15, color: 0x6c7080, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1 });
  for (let i = 0; i < NX.length - 1; i++) for (let j = 0; j < NZ.length - 1; j++) patch(paving, NX[i] + 60, NZ[j] + 60, 103, 103, 0.04, 6);
  for (const [name, x, z, w, d, kind] of PADS) {
    patch(kind === 'forecourt' || kind === 'gas' ? slab : lot, x, z, w, d, 0.065, 6);
    if (kind === 'parking') {
      for (let row = -d / 2 + 6; row <= d / 2 - 6; row += 17) {
        for (let k = -w / 2 + 2.3; k <= w / 2 - 2.3; k += 3.4) mark(white, x + k, z + row, 0.16, 5.4);
        mark(white, x, z + row - 2.7, w - 4.4, 0.16);
      }
    }
    if (kind === 'runway') {
      for (let k = -w / 2 + 6; k < w / 2 - 6; k += 9) mark(yellow, x + k, z, 4.5, 0.5);
      for (const side of [-d / 2 + 1.5, d / 2 - 1.5]) mark(white, x, z + side, w - 4, 0.45);
    }
    if (kind === 'yard') for (let k = -w / 2 + 3; k < w / 2; k += 12) mark(yellow, x + k, z, 0.3, d - 8);
    if (name === 'hideout') { mark(yellow, x, z + 2, 12, 0.4); mark(yellow, x, z - 14, 12, 0.4); }
  }

  // ---------- buildings ----------
  const facades = T.facades.map((f, i) => standard({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.25, roughnessMap: f.roughness, roughness: 1, metalness: i < 2 ? 0.3 : 0.02, normalMap: f.normal }));
  const roofFlat = standard({ map: T.concrete, color: 0x77736e, roughness: 0.95 });
  const trim = standard({ color: 0xd9d4ca, roughness: 0.75 });
  const dark = standard({ color: 0x23262b, roughness: 0.6, metalness: 0.4 });
  const steel = standard({ color: 0xa9b0b8, roughness: 0.35, metalness: 0.85 });
  const gold = standard({ color: 0xd8ae55, roughness: 0.25, metalness: 0.9 });
  const house = [0xf3efe6, 0xe9c99b, 0xb9cbd2, 0xd9a58c].map(color => standard({ map: T.plaster, color, roughness: 0.92 }));
  const glassLit = standard({ color: 0x2a2016, emissive: 0xffb866, emissiveIntensity: 0.85, roughness: 0.15 });
  const roofs = [0xffffff, 0x9fb0c4, 0xc9c0b0, 0xffd9c0].map(color => standard({ map: T.roof, normalMap: T.roofNormal, color, roughness: 0.85 }));
  const stucco = standard({ map: T.plaster, color: 0xf4eee2, roughness: 0.9 });
  const wood = standard({ map: T.wood, roughness: 0.85 });
  const corrugated = standard({ map: T.metal, normalMap: T.metalNormal, color: 0x9aa6ae, roughness: 0.5, metalness: 0.65 });
  const containers = [0xa8382c, 0x2c5f8f, 0x3f7a52, 0xc98a22, 0x8d9096, 0x6c3f7a].map(color => standard({ map: T.metal, normalMap: T.metalNormal, color, roughness: 0.55, metalness: 0.5 }));
  const glow = (color, strength = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });
  const neonPink = glow(0xff3d8a), neonBlue = glow(0x35c9ff), warm = glow(0xffc47a, 1.05);
  const pane = standard({ color: 0x1b2a3a, roughness: 0.08, metalness: 0.85 });
  const signBoard = (text, color, background, x, y, z, w, turn = 0) => {
    const key = `${text}${color}${background}`;
    if (!boards.has(key)) boards.set(key, new THREE.MeshBasicMaterial({ map: T.sign(text, color, background), transparent: !background, color: new THREE.Color(1.6, 1.6, 1.6) }));
    const material = boards.get(key);
    batch.add(material, new THREE.PlaneGeometry(w, w / 4), x, y, z, turn, { cast: false, receive: false });
  };
  const column = new THREE.CylinderGeometry(0.62, 0.72, 9, 18);
  const neons = [neonPink, neonBlue, glow(0x9b5cff), glow(0x39ffb0, 1.7), glow(0xffb02e, 1.8), glow(0xff4040, 2)];
  const adobe = [0xf1c9a0, 0xe59a7a, 0xf3e1b5, 0x9ccfc4, 0xd7b3d9, 0xf4efe4].map(color => standard({ map: T.plaster, color, roughness: 0.95 }));
  const awnings = [0xc9462f, 0x2b7f8c, 0xe0a02c, 0x5b6bb5].map(color => standard({ color, roughness: 0.8 }));
  const SIGNS = [['KABUKI NOODLES', '#ff4f9a', '#190814'], ['SYNTH BAR', '#5fe0ff', '#06121c'], ['ORBIT HOTEL', '#ffd27a', '#1a1206'], ['NOVA ARCADE', '#7dffa8', '#06170d'], ['VOLT MOTORS', '#ffe14a', '#171405'], ['LUMEN', '#c9a0ff', '#10081c'], ['24H PHARMA', '#ff6a6a', '#1a0707'], ['AIRTIME', '#ffffff', '#0a2a6a']];
  const boards = new Map();

  /** A window with a frame, a cross bar and a sill, set on a wall that faces `turn`. */
  function frame(add, x, y, z, w, h, turn, lit) {
    const nx = Math.sin(turn), nz = Math.cos(turn);
    const at = (out, dy) => [x + nx * out, y + dy, z + nz * out];
    add(lit ? glassLit : pane, new THREE.PlaneGeometry(w, h), ...at(0.035, 0), turn, { cast: false });
    for (const side of [-1, 1]) {
      add(trim, box(w + 0.2, 0.1, 0.12, 2), ...at(0.06, side * (h / 2 + 0.05)), turn);
      add(trim, box(0.1, h, 0.12, 2), x + nx * 0.06 + nz * side * (w / 2 + 0.05), y, z + nz * 0.06 - nx * side * (w / 2 + 0.05), turn);
    }
    add(trim, box(0.05, h, 0.05, 2), ...at(0.05, 0), turn, { cast: false });
    add(trim, box(w + 0.36, 0.09, 0.26, 2), ...at(0.11, -h / 2 - 0.12), turn);
  }
  /** Windows all round a box shaped building. */
  function windows(add, w, d, h, r, { floor = 2.8, every = 3, door = null } = {}) {
    for (let level = 0; level * floor + 2.4 <= h; level++) {
      for (let side = 0; side < 4; side++) {
        const turn = side * Math.PI / 2, length = side % 2 ? d : w, out = side % 2 ? w / 2 : d / 2;
        const count = Math.max(1, Math.floor((length - 1.2) / every));
        for (let i = 0; i < count; i++) {
          const along = (i - (count - 1) / 2) * every;
          if (!level && side === 0 && door !== null && Math.abs(along - door) < 1.5) continue;
          frame(add, Math.sin(turn) * out + Math.cos(turn) * along, level * floor + 1.5, Math.cos(turn) * out - Math.sin(turn) * along, 1.15, 1.35, turn, r() < 0.2);
        }
      }
    }
  }

  const footing = standard({ color: 0x8e897f, roughness: 0.95 });
  for (const b of L.buildings) {
    const { x, y, z, w, d, h, kind, style } = b;
    const add = (material, g, dx, dy, dz, turn = 0, options) => batch.add(material, g, x + dx, y + dy, z + dz, turn, options);
    // a foundation below the walls closes the gap on slopes; it must not stick out as a ledge
    if (kind !== 'container') add(footing, box(w + 0.04, 4, d + 0.04, 4), 0, -2.02, 0);
    if (kind !== 'container' || y < heightAt(x, z) + 1) wall(x, y - 1, z, w, h * (kind === 'container' ? 1 : 1) + 1, d);
    else wall(x, y, z, w, h, d);
    if (kind === 'tower' || kind === 'block') {
      const material = facades[kind === 'tower' ? style % 2 : 2 + style % 2];
      const setback = kind === 'tower' && h > 45;
      const base = setback ? h * 0.68 : h;
      add(material, box(w, base, d, 25.6, 27.2), 0, base / 2, 0);
      add(roofFlat, box(w + 0.5, 0.9, d + 0.5, 4), 0, base + 0.45, 0);
      if (setback) { add(material, box(w * 0.72, h - base, d * 0.72, 25.6, 27.2), 0, base + (h - base) / 2, 0); add(roofFlat, box(w * 0.72 + 0.4, 0.7, d * 0.72 + 0.4, 4), 0, h + 0.35, 0); }
      const top = h + 0.9, r = random(Math.round(x * 31 + z));
      for (let k = 0; k < 4; k++) add(steel, box(1.5 + r() * 3, 1 + r() * 1.4, 1.5 + r() * 3, 3), (r() - 0.5) * w * 0.5, top, (r() - 0.5) * d * 0.5);
      if (h > 55) { add(steel, new THREE.CylinderGeometry(0.12, 0.2, 11, 6), 0, h + 6, 0); add(glow(0xff2a1a, 3), new THREE.SphereGeometry(0.35, 8, 6), 0, h + 11.6, 0, 0, { cast: false }); }
      // shop fronts at street level
      add(dark, box(w + 0.3, 3.4, d + 0.3, 4), 0, 1.7, 0);
      add(style % 2 ? neonBlue : warm, box(w + 0.36, 0.16, d + 0.36, 4), 0, 3.5, 0, 0, { cast: false });
      for (let k = -w / 2 + 3; k < w / 2 - 2; k += 4.5) for (const side of [-1, 1]) add(warm, new THREE.PlaneGeometry(3, 2.2), k, 1.35, side * (d / 2 + 0.18), side > 0 ? 0 : Math.PI, { cast: false });
    } else if (kind === 'house' || kind === 'villa') {
      const material = kind === 'villa' ? stucco : house[style];
      add(material, box(w, h, d, 5, 5), 0, h / 2, 0);
      const r = random(Math.round(x * 17 + z * 3));
      if (kind === 'house') {
        const along = w >= d, span = along ? d : w, length = along ? w : d;
        const gable = new THREE.CylinderGeometry(span * 0.62, span * 0.62, length + 0.7, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
        gable.scale(1, 0.62, 1);
        add(roofs[style], gable, 0, h + span * 0.62 * 0.31, 0, along ? 0 : Math.PI / 2);
        add(dark, box(0.8, 2.2, 0.8, 2), w * 0.28, h + 1.8, d * 0.1);
        add(wood, box(1.2, 2.2, 0.14, 2), -w * 0.12, 1.1, d / 2 + 0.05);
        add(trim, box(1.7, 0.12, 0.8, 2), -w * 0.12, 2.42, d / 2 + 0.4);
        add(roofFlat, box(1.8, 0.16, 0.9, 2), -w * 0.12, 0.06, d / 2 + 0.45);
        windows(add, w, d, h, r, { door: -w * 0.12 });
      } else {
        add(trim, box(w + 0.9, 0.35, d + 0.9, 4), 0, h + 0.17, 0);
        add(wood, box(1.8, 2.6, 0.14, 2), 0, 1.3, -d / 2 - 0.05);
        // tall glass on the garden side, framed
        for (let k = -w / 2 + 2.4; k < w / 2 - 1; k += 3.2) for (let level = 0; level < 2; level++) {
          if (!level && Math.abs(k) < 2.2) continue;
          frame(add, k, 1.7 + level * 3.1, -d / 2, 2.2, 2.2, Math.PI, r() < 0.3);
        }
        for (let side = 1; side < 4; side++) for (let k = -1; k <= 1; k++) {
          if (side === 2) { frame(add, k * w * 0.3, 2, d / 2, 2, 1.6, 0, r() < 0.2); continue; }
          const sx = side === 1 ? 1 : -1;
          frame(add, sx * w / 2, 2, k * d * 0.28, 1.6, 1.6, sx * Math.PI / 2, r() < 0.2);
        }
        add(trim, box(w * 0.42, 0.28, 3, 4), 0, 3.15, -d / 2 - 1.5);
        for (const k of [-w * 0.19, w * 0.19]) { add(trim, box(0.22, 3.1, 0.22, 2), k, 1.55, -d / 2 - 2.8); wall(x + k, y, z - d / 2 - 2.8, 0.22, 3.1, 0.22); }
        add(roofFlat, box(w * 0.45, 0.14, 3.2, 3), 0, 0.05, -d / 2 - 1.6);
      }
    } else if (kind === 'hotel') {
      add(stucco, box(w, h, d, 6), 0, h / 2, 0);
      add(roofFlat, box(w + 0.6, 0.6, d + 0.6, 4), 0, h + 0.3, 0);
      for (let floor = 3; floor < h - 1; floor += 3.2) for (const side of [-1, 1]) {
        add(trim, box(w * 0.92, 0.22, 1.2, 4), 0, floor, side * (d / 2 + 0.6));
        add(dark, box(w * 0.92, 0.9, 0.08, 4), 0, floor + 0.55, side * (d / 2 + 1.18));
        for (let k = -w / 2 + 2; k < w / 2 - 1; k += 3) add((Math.round(k * 3 + floor * 7 + x)) % 3 ? pane : warm, new THREE.PlaneGeometry(1.8, 2.1), k, floor + 1.3, side * (d / 2 + 0.02), side > 0 ? 0 : Math.PI, { cast: false });
        for (let k = -d / 2 + 2; k < d / 2 - 1; k += 3) add((Math.round(k * 5 + floor * 3 + z)) % 4 ? pane : warm, new THREE.PlaneGeometry(1.8, 2.1), side * (w / 2 + 0.02), floor + 1.3, k, side * Math.PI / 2, { cast: false });
      }
    } else if (kind === 'bank') {
      add(stucco, box(w, h, d, 6), 0, h / 2, 0);
      for (let k = -18; k <= 18; k += 6) { add(trim, column.clone(), k, 4.5, d / 2 + 3); wall(x + k, y, z + d / 2 + 3, 1.3, 9, 1.3); }
      add(trim, box(44, 1.4, 8, 6), 0, 9.7, d / 2 + 2);
      const pediment = new THREE.CylinderGeometry(24, 24, 7, 3).rotateX(-Math.PI / 2); pediment.scale(1, 0.2, 1);
      add(trim, pediment, 0, 12.8, d / 2 + 2);
      add(gold, box(w + 1, 0.8, d + 1, 6), 0, h + 0.4, 0);
      for (let k = -18; k <= 18; k += 7.2) add(warm, new THREE.PlaneGeometry(2.4, 4), k, 3.2, d / 2 + 0.03, 0, { cast: false });
      for (let step = 0; step < 3; step++) add(trim, box(44 - step * 1.5, 0.12, 9 - step * 1.4, 4), 0, 0.1 + step * 0.1, d / 2 + 3);
      signBoard('ZENTRALBANK', '#ffd27a', null, x, y + 9.7, z + d / 2 + 6.05, 22);
    } else if (kind === 'jeweller') {
      add(dark, box(w, h, d, 6), 0, h / 2, 0);
      add(gold, box(w + 0.4, 0.5, d + 0.4, 4), 0, h + 0.25, 0);
      for (let k = -12; k <= 12; k += 8) add(warm, new THREE.PlaneGeometry(6, 3.2), k, 2.2, d / 2 + 0.03, 0, { cast: false });
      signBoard('JUWELIER', '#9fe8ff', null, x, y + 6.4, z + d / 2 + 0.1, 22);
    } else if (kind === 'casino') {
      add(facades[1], box(w, h, d, 25.6, 27.2), 0, h / 2, 0);
      add(gold, box(w + 1, 1, d + 1, 6), 0, h + 0.5, 0);
      add(dark, box(30, 0.8, 7, 4), 0, 5, -d / 2 - 3.5);
      for (const k of [-14, -5, 5, 14]) { add(gold, new THREE.CylinderGeometry(0.35, 0.35, 5, 10), k, 2.5, -d / 2 - 6.4); wall(x + k, y, z - d / 2 - 6.4, 0.7, 5, 0.7); }
      for (let k = -w / 2; k <= w / 2; k += 3.1) add(Math.round(k) % 2 ? neonPink : neonBlue, box(0.35, h, 0.2, 4), k, h / 2, -d / 2 - 0.1, 0, { cast: false });
      for (let k = -14; k <= 14; k += 2) add(warm, new THREE.SphereGeometry(0.2, 6, 5), k, 4.5, -d / 2 - 7, 0, { cast: false });
      signBoard('CASINO ROYAL BAY', '#ff4f9a', '#1a0b16', x, y + h + 4, z - d / 2 + 1, 34, Math.PI);
    } else if (kind === 'shop') {
      add(stucco, box(w, h, d, 4), 0, h / 2, 0);
      add(dark, box(w + 0.8, 0.6, d + 0.8, 4), 0, h + 0.3, 0);
      for (let k = -w / 2 + 3; k < w / 2 - 2; k += 5) add(warm, new THREE.PlaneGeometry(3.6, 2.6), k, 1.6, -d / 2 - 0.03, Math.PI, { cast: false });
      signBoard('BAY FUEL', '#ffffff', '#b3261e', x, y + h + 1.7, z - d / 2, 11, Math.PI);
      // the canopy over the pumps
      for (const k of [-8, 8]) { add(steel, new THREE.CylinderGeometry(0.28, 0.28, 5, 10), k, 2.5, -19); wall(x + k, y, z - 19, 0.6, 5, 0.6); }
      add(trim, box(24, 0.9, 11, 4), 0, 5.4, -19);
      add(neonBlue, box(24.1, 0.2, 11.1, 4), 0, 4.95, -19, 0, { cast: false });
      for (const k of [-4, 4]) { add(dark, box(0.8, 1.9, 0.6, 2), k, 0.95, -19); add(warm, new THREE.PlaneGeometry(0.55, 0.4), k, 1.45, -19.31, Math.PI, { cast: false }); wall(x + k, y, z - 19, 0.8, 1.9, 0.6); }
    } else if (kind === 'neon') {
      const r = random(Math.round(x * 13 + z * 7)), trimLight = neons[style % neons.length], other = neons[(style + 2) % neons.length];
      const material = facades[style % 2];
      const base = h > 60 ? h * (0.55 + r() * 0.2) : h;
      add(dark, box(w + 0.3, 4, d + 0.3, 4), 0, 2, 0);
      add(material, box(w, base - 4, d, 25.6, 27.2), 0, 4 + (base - 4) / 2, 0);
      add(dark, box(w + 0.5, 0.7, d + 0.5, 4), 0, base + 0.35, 0);
      if (base < h) { add(material, box(w * 0.66, h - base, d * 0.66, 25.6, 27.2), 0, base + (h - base) / 2, 0); add(dark, box(w * 0.7, 0.5, d * 0.7, 4), 0, h + 0.25, 0); add(trimLight, box(w * 0.7 + 0.05, 0.14, d * 0.7 + 0.05, 4), 0, h + 0.56, 0, 0, { cast: false }); }
      // tubes of light up the corners and round the floors
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (r() < 0.5) add(trimLight, box(0.18, base - 4, 0.18, 2), sx * (w / 2 + 0.04), 4 + (base - 4) / 2, sz * (d / 2 + 0.04), 0, { cast: false });
      for (let k = 1; k < 3; k++) add(k % 2 ? trimLight : other, box(w + 0.2, 0.12, d + 0.2, 4), 0, 4 + (base - 4) * k / 3, 0, 0, { cast: false });
      add(other, box(w + 0.4, 0.2, d + 0.4, 4), 0, 4.1, 0, 0, { cast: false });
      for (let k = -w / 2 + 3; k < w / 2 - 2; k += 4.5) for (const side of [-1, 1]) add(r() < 0.5 ? warm : other, new THREE.PlaneGeometry(3, 2.4), k, 1.5, side * (d / 2 + 0.18), side > 0 ? 0 : Math.PI, { cast: false });
      // big signs on the faces that look at the street
      for (let side = 0; side < 4; side++) {
        if (r() > 0.34) continue;
        const turn = side * Math.PI / 2, out = (side % 2 ? w : d) / 2 + 0.25, sy = 7 + r() * Math.max(4, base - 16);
        signBoard(...SIGNS[Math.floor(r() * SIGNS.length)], x + Math.sin(turn) * out, y + sy, z + Math.cos(turn) * out, Math.min(15, (side % 2 ? d : w) * 0.7), turn);
      }
      for (let k = 0; k < 3; k++) add(steel, box(1.5 + r() * 3, 1 + r() * 1.4, 1.5 + r() * 3, 3), (r() - 0.5) * w * 0.4, h + 0.9, (r() - 0.5) * d * 0.4);
      if (h > 90) { add(steel, new THREE.CylinderGeometry(0.15, 0.3, 18, 6), 0, h + 9, 0); add(glow(0xff2a1a, 3), new THREE.SphereGeometry(0.5, 8, 6), 0, h + 18.4, 0, 0, { cast: false }); }
    } else if (kind === 'club') {
      add(dark, box(w, h, d, 6), 0, h / 2, 0);
      for (let k = -w / 2; k <= w / 2; k += 2.2) add(neons[Math.abs(Math.round(k)) % neons.length], box(0.2, h - 5, 0.15, 4), k, 5 + (h - 5) / 2, -d / 2 - 0.08, 0, { cast: false });
      add(neonPink, box(w + 0.4, 0.3, d + 0.4, 4), 0, 4.4, 0, 0, { cast: false });
      add(warm, new THREE.PlaneGeometry(8, 3.4), 0, 1.7, -d / 2 - 0.05, Math.PI, { cast: false });
      signBoard('PULSE', '#ff3df0', '#12061a', x, y + h + 3, z - d / 2 + 1, 24, Math.PI);
    } else if (kind === 'tech') {
      add(facades[1], box(w, h, d, 25.6, 27.2), 0, h / 2, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(neonBlue, box(0.35, h, 0.35, 4), sx * w / 2, h / 2, sz * d / 2, 0, { cast: false });
      for (let k = 10; k < h; k += 11) add(neonBlue, box(w + 0.2, 0.16, d + 0.2, 4), 0, k, 0, 0, { cast: false });
      add(steel, new THREE.CylinderGeometry(0.2, 0.6, 22, 8), 0, h + 11, 0);
      signBoard('HELIX DATA', '#8ff4ff', null, x, y + 8, z - d / 2 - 0.2, 24, Math.PI);
    } else if (kind === 'adobe') {
      const r = random(Math.round(x * 5 + z * 11));
      add(adobe[style % adobe.length], box(w, h, d, 5), 0, h / 2, 0);
      add(trim, box(w + 0.4, 0.4, d + 0.4, 4), 0, h + 0.2, 0);
      add(wood, box(1.2, 2.2, 0.14, 2), -w * 0.2, 1.1, d / 2 + 0.05);
      add(awnings[style % awnings.length], box(w * 0.8, 0.1, 1.5, 2).rotateX(0.18), 0, 2.7, d / 2 + 0.7);
      windows(add, w, d, h, r, { door: -w * 0.2, every: 3.2, floor: 3 });
    } else if (kind === 'motel') {
      add(adobe[1], box(w, h, d, 5), 0, h / 2, 0);
      add(awnings[0], box(w + 0.6, 0.4, d + 0.6, 4), 0, h + 0.2, 0);
      add(trim, box(w, 0.18, 2, 4), 0, 3.4, -d / 2 - 1);
      for (let k = -w / 2 + 3; k < w / 2 - 1; k += 5) for (let level = 0; level < 2; level++) {
        add(wood, box(1.1, 2.2, 0.12, 2), k, 1.1 + level * 3.45, -d / 2 - 0.05);
        frame(add, k + 2.2, 1.7 + level * 3.45, -d / 2, 1.5, 1.2, Math.PI, (k + level) % 3 === 0);
      }
      for (let k = -w / 2; k <= w / 2; k += 10) add(trim, box(0.16, 3.4, 0.16, 2), k, 1.7, -d / 2 - 1.9);
      signBoard('SUNSET MOTEL', '#ffb066', '#241028', x, y + h + 2.4, z - d / 2 + 1, 26, Math.PI);
    } else if (kind === 'warehouse' || kind === 'depot') {
      add(corrugated, box(w, h, d, 4), 0, h / 2, 0);
      const roof = new THREE.CylinderGeometry(w / 2, w / 2, d, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2); roof.scale(1, 0.28, 1);
      add(corrugated, roof, 0, h, 0);
      for (let k = -d / 2 + 5; k < d / 2 - 3; k += 9) add(dark, box(0.2, 4.4, 5, 2), -w / 2 - 0.05, 2.2, k);
      if (kind === 'depot') signBoard('HAFENLAGER 7', '#ffe08a', '#20242a', x - w / 2 - 0.12, y + 6.6, z, 20, -Math.PI / 2);
    } else if (kind === 'container') {
      add(containers[style], box(w, h - 0.08, d, 4, 4), 0, h / 2, 0);
      add(dark, box(w + 0.06, 0.14, d + 0.06, 4), 0, h - 0.1, 0);
    } else if (kind === 'hideout') {
      add(wood, box(w, h, d, 4), 0, h / 2, 0);
      const gable = new THREE.CylinderGeometry(d * 0.62, d * 0.62, w + 1, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2); gable.scale(1, 0.45, 1);
      add(roofs[2], gable, 0, h + d * 0.62 * 0.22, 0);
      add(dark, box(9, 4.2, 0.3, 4), 0, 2.1, d / 2 + 0.05);
      signBoard('WERKSTATT', '#7dffa8', null, x, y + 5.3, z + d / 2 + 0.2, 12);
    } else if (kind === 'hangar') {
      const shell = new THREE.CylinderGeometry(w / 2, w / 2, d, 28, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2); shell.scale(1, h / (w / 2), 1);
      const material = corrugated.clone(); material.side = THREE.DoubleSide;
      add(material, shell, 0, 0, 0);
      add(dark, box(w - 3, h * 0.62, 0.5, 4), 0, h * 0.31, d / 2 - 1);
    }
  }

  // ---------- harbour, pier, lighthouse, islands ----------
  {
    // two cranes over the quay
    for (const z of [-215, -120]) {
      const x = 540, y = heightAt(x, z);
      for (const dx of [-5, 5]) for (const dz of [-4, 4]) { batch.add(yellow, box(0.9, 22, 0.9, 2), x + dx, y + 11, z + dz); wall(x + dx, y, z + dz, 0.9, 22, 0.9); }
      batch.add(yellow, box(52, 1.4, 2.2, 3), x + 12, y + 22, z);
      batch.add(dark, box(5, 3.4, 4.5, 3), x - 3, y + 20, z);
      batch.add(dark, box(0.12, 12, 0.12, 1), x + 30, y + 15.5, z);
      batch.add(containers[0], box(2.9, 2.8, 8, 4), x + 30, y + 8.2, z);
    }
    // moored ships
    for (const [x, z, turn, color] of [[600, -165, 0.05, 0], [612, -40, -0.08, 1]]) {
      const hull = new THREE.CylinderGeometry(9, 6, 62, 4, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 4); hull.scale(1, 0.55, 1);
      batch.add(containers[color], hull, x, 1.6, z, turn);
      batch.add(trim, box(10, 9, 11, 3), x, 8, z - 22, turn);
      batch.add(dark, new THREE.CylinderGeometry(1.4, 1.6, 6, 12), x, 15, z - 24, turn);
    }
    // a wooden pier at the beach
    for (let z = -470; z > -540; z -= 6) {
      batch.add(wood, box(7, 0.35, 6, 3), 40, 1.7, z);
      for (const dx of [-3, 3]) batch.add(wood, new THREE.CylinderGeometry(0.28, 0.28, 5, 8), 40 + dx, -0.7, z);
    }
    // the lighthouse on the south west point
    const x = -505, z = -355, y = Math.max(0.5, heightAt(x, z));
    batch.add(stucco, new THREE.CylinderGeometry(3, 4.4, 24, 24), x, y + 12, z);
    for (const level of [6, 15]) batch.add(containers[0], new THREE.CylinderGeometry(3.95 - level * 0.055, 4.05 - level * 0.055, 3.5, 24, 1, true), x, y + level, z);
    batch.add(dark, new THREE.CylinderGeometry(3.8, 3.8, 0.6, 24), x, y + 24.2, z);
    batch.add(warm, new THREE.CylinderGeometry(2, 2, 2.8, 16), x, y + 25.8, z);
    batch.add(containers[0], new THREE.ConeGeometry(2.8, 2.6, 16), x, y + 28.4, z);
    wall(x, y, z, 7, 24, 7);
    // hazy islands on the horizon
    const far = new THREE.MeshBasicMaterial({ color: 0x5a6078, fog: false });
    const r = random(77);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + 0.4, g = new THREE.ConeGeometry(160 + r() * 220, 45 + r() * 80, 14, 4), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + noise(k * 3.1, i) * 38), p.setY(k, p.getY(k) + noise(k * 1.7, i + 5) * 12);
      const hill = new THREE.Mesh(g, far);
      hill.position.set(Math.sin(a) * 2300, 8, Math.cos(a) * 2300);
      scene.add(hill);
    }
  }

  // ---------- ramps ----------
  const rampWood = standard({ map: T.wood, color: 0xd8c3a0, roughness: 0.7 });
  for (const [x, z, turn, w, length, h] of RAMPS) {
    const hw = w / 2, hl = length / 2;
    const pts = [[-hw, -0.4, -hl], [hw, -0.4, -hl], [-hw, 0.05, -hl], [hw, 0.05, -hl], [-hw, -0.4, hl], [hw, -0.4, hl], [-hw, h, hl], [hw, h, hl]];
    const tri = [[2, 6, 3], [3, 6, 7], [0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]];
    const pos = [], uv = [];
    for (const t of tri) for (const i of t) { pos.push(...pts[i]); uv.push(pts[i][0] / 3, pts[i][2] / 3 + pts[i][1] / 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const y = heightAt(x, z);
    batch.add(rampWood, g, x, y, z, turn);
    for (const side of [-hw, hw]) batch.add(yellow, box(0.18, 0.12, Math.hypot(length, h), 2).rotateX(-Math.atan2(h, length)), x + Math.cos(turn) * side, y + h / 2 + 0.07, z - Math.sin(turn) * side, turn);
    const hull = new Float32Array(pts.flat());
    fixed(RAPIER.ColliderDesc.convexHull(hull).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }), 0.8);
  }

  // ---------- guard rails ----------
  for (const rail of L.rails) {
    batch.add(steel, box(0.09, 0.34, rail.length, 2), rail.x, rail.y + 0.62, rail.z, rail.turn);
    batch.add(dark, box(0.1, 0.75, 0.1, 1), rail.x, rail.y + 0.36, rail.z, rail.turn);
    wall(rail.x, rail.y, rail.z, 0.14, 0.85, rail.length, rail.turn);
  }

  // ---------- trees ----------
  {
    const card = (w, h, x, y, z, ry, rx = 0, rz = 0) => new THREE.PlaneGeometry(w, h).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
    const r = random(91);
    const trunkMaterial = standard({ map: T.bark, roughness: 1 });
    // thin leaves are lit from behind as well, so the back faces must not turn their normals away
    const leafy = options => {
      const material = standard({ alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x6a8438, emissiveMap: options.map, ...options });
      material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif'); };
      return material;
    };
    const foliage = map => leafy({ map, color: 0xe8f0d8 });
    // leaves: a ball of leaf cards; their normals point outwards so the crown is lit like one body
    const outward = (g, cx, cy, cz) => {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { V.set(p.getX(i) - cx, p.getY(i) - cy + 0.6, p.getZ(i) - cz).normalize(); n.setXYZ(i, V.x, V.y, V.z); }
      return g;
    };
    const crown = [];
    for (let i = 0; i < 64; i++) {
      const a = r() * 7, e = Math.acos(2 * r() - 1), d = 0.6 + r() * 0.4;
      crown.push(card(1.7, 1.7, Math.sin(e) * Math.cos(a) * 2.3 * d, 4.4 + Math.cos(e) * 1.8 * d, Math.sin(e) * Math.sin(a) * 2.3 * d, r() * 7, r() * 2 - 1, r() * 7));
    }
    const pine = [];
    for (let tier = 0; tier < 7; tier++) {
      const y = 2 + tier * 0.95, size = 4.2 - tier * 0.48;
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * Math.PI * 2 + tier * 0.7 + r() * 0.5, s = size * (0.75 + r() * 0.4);
        const g = new THREE.PlaneGeometry(s * 0.7, s * 0.85).translate(0, -s * 0.36, 0).rotateX(-0.7 - r() * 0.55).translate(0, 0.35, 0).rotateY(a);
        pine.push(g.translate(0, y + r() * 0.5, 0));
      }
    }
    const palm = [];
    for (let k = 0; k < 11; k++) {
      const g = new THREE.PlaneGeometry(1.5, 4.4, 1, 8).translate(0, 2.2, 0).rotateX(Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = p.getZ(i) / 4.4; p.setY(i, Math.sin(t * 2.2) * 1.1 - t * t * 1.7 - Math.abs(p.getX(i)) * 0.35); }
      g.computeVertexNormals();
      palm.push(g.rotateX((r() - 0.5) * 0.4).rotateY(k / 11 * Math.PI * 2 + r() * 0.3).translate(0.9, 7.4, 0));
    }
    const palmTrunk = new THREE.CylinderGeometry(0.16, 0.34, 7.6, 9, 8).translate(0, 3.8, 0);
    { const p = palmTrunk.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 7.6; p.setX(i, p.getX(i) + t * t * 0.9); const ring = 1 + (Math.round(p.getY(i) * 1.05) % 2) * 0.06; p.setX(i, p.getX(i) * ring); p.setZ(i, p.getZ(i) * ring); } palmTrunk.computeVertexNormals(); }
    const kinds = {
      leaf: [new THREE.CylinderGeometry(0.2, 0.36, 4.2, 8).translate(0, 2.1, 0), outward(mergeGeometries(crown), 0, 4.4, 0), foliage(T.leaves)],
      pine: [new THREE.CylinderGeometry(0.14, 0.32, 7, 7).translate(0, 3.5, 0), outward(mergeGeometries(pine), 0, 4.5, 0), foliage(T.needles)],
      palm: [palmTrunk, mergeGeometries(palm), foliage(T.frond)],
    };
    const squares = new Map();
    for (const tree of L.trees) {
      const key = `${tree.kind}:${Math.floor(tree.x / 240)}:${Math.floor(tree.z / 240)}`;
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key).push(tree);
      fixed(RAPIER.ColliderDesc.cylinder(2, 0.32 * tree.size).setTranslation(tree.x, tree.y + 2, tree.z), 0.3);
    }
    for (const [key, list] of squares) {
      const [trunkGeometry, leafGeometry, leafMaterial] = kinds[key.split(':')[0]];
      for (const [geometry, material] of [[trunkGeometry, trunkMaterial], [leafGeometry, leafMaterial]]) {
        const mesh = new THREE.InstancedMesh(geometry, material, list.length);
        list.forEach((t, i) => mesh.setMatrixAt(i, place(t.x, t.y - 0.1, t.z, t.turn, t.size)));
        mesh.castShadow = true; mesh.receiveShadow = geometry === trunkGeometry;
        if (geometry === leafGeometry) mesh.layers.set(1);
        scene.add(mesh);
      }
    }
    // tufts of grass and flowers beside the roads
    const tuft = mergeGeometries([card(0.9, 0.55, 0, 0.26, 0, 0), card(0.9, 0.55, 0, 0.26, 0, 2.1), card(0.9, 0.55, 0, 0.26, 0, 4.2)]);
    outward(tuft, 0, -0.4, 0);
    const spots = [];
    for (let i = 0; i < 26000 && spots.length < (phone ? 2500 : 7000); i++) {
      const x = -560 + r() * 1120, z = -440 + r() * 870, d = insideness(x, z);
      if (d < 30 || inPad(x, z, 1) || (x > -130 && x < 250 && z > -170 && z < 90)) continue;
      const road = nearRoad(x, z);
      if (road.edge && road.distance < road.edge.width / 2 + 0.8) continue;
      spots.push(place(x, heightAt(x, z) - 0.06, z, r() * 7, 0.6 + r() * 0.9));
    }
    const tufts = new THREE.InstancedMesh(tuft, leafy({ map: T.blades, alphaTest: 0.4, color: 0xffffff }), spots.length);
    spots.forEach((m, i) => tufts.setMatrixAt(i, m));
    tufts.layers.set(1); tufts.receiveShadow = true;
    scene.add(tufts);
    // rocks on the hill and along the shore
    const stone = new THREE.IcosahedronGeometry(1, 1), p = stone.attributes.position;
    for (let i = 0; i < p.count; i++) { V.set(p.getX(i), p.getY(i), p.getZ(i)); V.multiplyScalar(1 + noise(V.x * 2.7 + V.z, V.y * 2.7) * 0.4); p.setXYZ(i, V.x, V.y * 0.65, V.z); }
    stone.computeVertexNormals();
    const rocks = [];
    for (let i = 0; i < 4000 && rocks.length < 340; i++) {
      const x = -580 + r() * 1160, z = -460 + r() * 900, d = insideness(x, z), y = heightAt(x, z);
      const shore = d < 8 && d > -10 && z > -250, high = y > 9;
      if (!shore && !high) continue;
      const road = nearRoad(x, z);
      if ((road.edge && road.distance < road.edge.width / 2 + 3.5) || inPad(x, z, 3)) continue;
      const size = 0.4 + r() * r() * 2.4;
      rocks.push(place(x, y + size * 0.15, z, r() * 7, size));
      if (size > 1) fixed(RAPIER.ColliderDesc.ball(size * 0.8).setTranslation(x, y + size * 0.15, z), 0.4);
    }
    const boulders = new THREE.InstancedMesh(stone, standard({ map: T.concrete, color: 0x8c8378, roughness: 1, flatShading: true }), rocks.length);
    rocks.forEach((m, i) => boulders.setMatrixAt(i, m));
    boulders.castShadow = boulders.receiveShadow = true;
    scene.add(boulders);
  }

  // ---------- things that can be knocked over ----------
  const loose = [], poles = [], groups = [];
  /** parts: [geometry, material]; the body sits at the middle of its height. Only items near the camera are drawn (and cast shadows). */
  function movable(parts, items, { half, mass, collider, onWake, anchored, reach = 150 } = {}) {
    const meshes = parts.map(([geometry, material]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      scene.add(mesh);
      return mesh;
    });
    const group = { meshes, entries: [], reach, seen: new THREE.Vector3(1e9, 0, 1e9), paint: [] };
    groups.push(group);
    items.forEach((item, i) => {
      const y = item.y + half + 0.02;
      // anchored things stand like a wall until something hits them hard enough to shear them off
      const body = physics.createRigidBody((anchored ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(item.x, y, item.z).setRotation({ x: 0, y: Math.sin(item.turn / 2), z: 0, w: Math.cos(item.turn / 2) }).setSleeping(true).setLinearDamping(0.15).setAngularDamping(0.5));
      physics.createCollider(collider().setMass(mass).setFriction(0.6), body);
      const entry = { body, meshes, i, home: { x: item.x, y, z: item.z, turn: item.turn }, onWake, woke: false, anchored, slot: -1, group, matrix: place(item.x, y, item.z, item.turn), color: null };
      group.entries.push(entry);
      loose.push(entry);
      if (anchored) poles.push(entry);
    });
    return group;
  }
  /** Packs the entries that are close to the focus into the first instance slots of each mesh. */
  function cullGroups(focus, force) {
    for (const group of groups) {
      if (!force && Math.hypot(focus.x - group.seen.x, focus.z - group.seen.z) < 12) continue;
      group.seen.set(focus.x, 0, focus.z);
      const r2 = group.reach * group.reach;
      let n = 0;
      for (const entry of group.entries) {
        const dx = (entry.live ? entry.live.x : entry.home.x) - focus.x, dz = (entry.live ? entry.live.z : entry.home.z) - focus.z;
        if (dx * dx + dz * dz > r2) { entry.slot = -1; continue; }
        entry.slot = n++;
        for (const mesh of group.meshes) mesh.setMatrixAt(entry.slot, entry.matrix);
        for (const k of group.paint) if (entry.color) group.meshes[k].setColorAt(entry.slot, entry.color);
      }
      for (const mesh of group.meshes) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    }
  }
  const painted = (color, extra = {}) => standard({ color, roughness: 0.45, metalness: 0.5, ...extra });
  // street lamps: pole, arm, head
  const poolGeometry = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeometry, new THREE.MeshBasicMaterial({ map: T.pool, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 }), L.lamps.length);
  L.lamps.forEach((lamp, i) => pools.setMatrixAt(i, place(lamp.x + Math.sin(lamp.turn + Math.PI / 2) * 1.6, lamp.y + 0.16, lamp.z + Math.cos(lamp.turn + Math.PI / 2) * 1.6)));
  pools.frustumCulled = false;
  scene.add(pools);
  {
    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.15, 6.4, 10).toNonIndexed(),
      new THREE.CylinderGeometry(0.24, 0.28, 0.5, 10).translate(0, -2.95, 0).toNonIndexed(),
      new THREE.CylinderGeometry(0.065, 0.065, 1.7, 8).rotateZ(Math.PI / 2 + 0.16).translate(0.8, 3.28, 0).toNonIndexed(),
      new THREE.BoxGeometry(0.75, 0.2, 0.4).translate(1.72, 3.4, 0).toNonIndexed(),
    ]);
    const bulb = new THREE.BoxGeometry(0.55, 0.08, 0.3).translate(1.74, 3.28, 0);
    // the lamp heads point toward the street
    const items = L.lamps.map(l => ({ x: l.x, y: l.y, z: l.z, turn: l.turn }));
    const off = place(0, -500, 0);
    movable([[pole, painted(0x3b4046)], [bulb, glow(0xffdcaa, 3.4)]], items, {
      half: 3.2, mass: 170, anchored: true, collider: () => RAPIER.ColliderDesc.cylinder(3.2, 0.14),
      onWake: i => { pools.setMatrixAt(i, off); pools.instanceMatrix.needsUpdate = true; },
    });
  }
  const props = kind => L.props.filter(p => p.kind === kind);
  movable([[mergeGeometries([new THREE.CylinderGeometry(0.17, 0.2, 0.7, 12), new THREE.SphereGeometry(0.18, 12, 8).translate(0, 0.36, 0), new THREE.CylinderGeometry(0.08, 0.08, 0.52, 8).rotateZ(Math.PI / 2).translate(0, 0.1, 0)]), painted(0xc3261c)]], props('hydrant'), { half: 0.36, mass: 60, collider: () => RAPIER.ColliderDesc.cylinder(0.36, 0.2) });
  movable([[new THREE.CylinderGeometry(0.34, 0.28, 1, 14), painted(0x3f5a45)], [new THREE.CylinderGeometry(0.37, 0.37, 0.12, 14).translate(0, 0.54, 0), painted(0x22282c)]], props('bin'), { half: 0.55, mass: 28, collider: () => RAPIER.ColliderDesc.cylinder(0.55, 0.34) });
  movable([[mergeGeometries([new THREE.BoxGeometry(0.5, 0.08, 1.8), new THREE.BoxGeometry(0.08, 0.45, 1.8).translate(-0.27, 0.33, 0)]), standard({ map: T.wood, roughness: 0.8 })], [mergeGeometries([new THREE.BoxGeometry(0.5, 0.45, 0.07).translate(0, -0.24, 0.75), new THREE.BoxGeometry(0.5, 0.45, 0.07).translate(0, -0.24, -0.75)]), painted(0x2b2f33)]], props('bench'), { half: 0.48, mass: 45, collider: () => RAPIER.ColliderDesc.cuboid(0.3, 0.48, 0.92) });
  movable([[new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), painted(0x9aa0a6)], [new THREE.CylinderGeometry(0.38, 0.38, 0.05, 20).rotateZ(Math.PI / 2).translate(0, 1.2, 0), standard({ map: T.sign('50', '#101010', '#f2f2f2', 'bold 200px Arial'), roughness: 0.4 })]], props('sign'), { half: 1.3, mass: 22, collider: () => RAPIER.ColliderDesc.cylinder(1.3, 0.1) });
  movable([[mergeGeometries([new THREE.ConeGeometry(0.2, 0.7, 14, 1, true), new THREE.BoxGeometry(0.46, 0.05, 0.46).translate(0, -0.35, 0)]), painted(0xff6a14, { metalness: 0, roughness: 0.6 })], [new THREE.CylinderGeometry(0.095, 0.128, 0.14, 14, 1, true).translate(0, 0.02, 0), standard({ color: 0xf5f5f0, roughness: 0.5 })]], props('cone'), { half: 0.38, mass: 5, collider: () => RAPIER.ColliderDesc.cone(0.36, 0.22) });
  movable([[new THREE.CylinderGeometry(0.42, 0.42, 1.1, 18), standard({ map: T.metal, color: 0xb5452e, roughness: 0.5, metalness: 0.6 })], [mergeGeometries([new THREE.TorusGeometry(0.42, 0.025, 6, 20).rotateX(Math.PI / 2).translate(0, 0.25, 0), new THREE.TorusGeometry(0.42, 0.025, 6, 20).rotateX(Math.PI / 2).translate(0, -0.25, 0)]), painted(0x3a2b24)]], props('barrel'), { half: 0.55, mass: 40, collider: () => RAPIER.ColliderDesc.cylinder(0.55, 0.42) });
  // parked cars: real bodies you can shove around
  {
    const parts = parkedParts();
    const colors = [0xb7352c, 0x1f3f73, 0xd9d9d9, 0x17181b, 0x6b7076, 0x2f5d45, 0xc89a2e, 0x7a8fa6].map(c => new THREE.Color(c));
    const group = movable(parts.map(p => [p.geometry, p.material]), L.parked.map(p => ({ ...p, y: p.y })), { half: 0.66, mass: 1250, reach: 170, collider: () => RAPIER.ColliderDesc.roundCuboid(0.8, 0.52, 2.05, 0.1).setTranslation(0, -0.04, 0) });
    for (const mesh of group.meshes) mesh.layers.set(1);
    parts.forEach((part, k) => { if (part.paint) { group.paint.push(k); group.meshes[k].setColorAt(0, colors[0]); } });
    L.parked.forEach((car, i) => { group.entries[i].color = colors[car.color]; });
  }

  function syncLoose() {
    const touched = new Set();
    for (const item of loose) {
      if (item.body.isSleeping() || item.body.isFixed()) continue;
      const p = item.body.translation(), q = item.body.rotation();
      M.compose(V.set(p.x, p.y, p.z), Q.set(q.x, q.y, q.z, q.w), S);
      item.matrix.copy(M); item.live = { x: p.x, z: p.z };
      if (item.slot >= 0) for (const mesh of item.meshes) { mesh.setMatrixAt(item.slot, M); touched.add(mesh); }
      if (!item.woke && Math.hypot(p.x - item.home.x, p.z - item.home.z) > 0.25) { item.woke = true; item.onWake?.(item.i); }
    }
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
  }
  /** Everything back where it was. */
  function restore() {
    for (const item of loose) {
      const h = item.home;
      item.body.setTranslation({ x: h.x, y: h.y, z: h.z }, false);
      item.body.setRotation({ x: 0, y: Math.sin(h.turn / 2), z: 0, w: Math.cos(h.turn / 2) }, false);
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, false); item.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      if (item.anchored) item.body.setBodyType(RAPIER.RigidBodyType.Fixed, false); else item.body.sleep();
      item.matrix = place(h.x, h.y, h.z, h.turn); item.live = null;
      item.woke = false;
    }
    L.lamps.forEach((lamp, i) => pools.setMatrixAt(i, place(lamp.x + Math.sin(lamp.turn + Math.PI / 2) * 1.6, lamp.y + 0.16, lamp.z + Math.cos(lamp.turn + Math.PI / 2) * 1.6)));
    pools.instanceMatrix.needsUpdate = true;
    cullGroups(lastFocus, true);
  }

  // ---------- on the beach ----------
  {
    const cloth = [0xe0443a, 0x2f8fd0, 0xf2c230, 0x38a86a, 0xf0f0ea].map(color => standard({ color, roughness: 0.85, side: THREE.DoubleSide }));
    const towel = new THREE.BoxGeometry(0.9, 0.06, 2);
    for (const b of L.beach) {
      if (b.kind === 'net') {
        for (const side of [-4, 4]) batch.add(wood, new THREE.CylinderGeometry(0.07, 0.07, 2.6, 8), b.x + Math.cos(b.turn) * side, b.y + 1.3, b.z - Math.sin(b.turn) * side);
        batch.add(cloth[4], new THREE.PlaneGeometry(8, 0.8, 24, 3), b.x, b.y + 2.1, b.z, b.turn, { cast: false });
        continue;
      }
      batch.add(trim, new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8), b.x, b.y + 1.1, b.z);
      batch.add(cloth[b.color], new THREE.ConeGeometry(1.5, 0.55, 10, 1, true), b.x, b.y + 2.25, b.z);
      for (const side of [-1.15, 1.15]) batch.add(cloth[(b.color + 2) % 5], towel, b.x + Math.cos(b.turn) * side, b.y + 0.08, b.z - Math.sin(b.turn) * side, b.turn);
    }
  }

  // ---------- traffic lights ----------
  const lamps3 = [];
  {
    const arms = [];
    for (const node of SIGNALS) for (const { to, edge } of node.links) {
      const dx = to.x - node.x, dz = to.z - node.z, axis = Math.abs(dx) > Math.abs(dz) ? 0 : 1;
      const ux = axis ? 0 : Math.sign(dx), uz = axis ? Math.sign(dz) : 0, out = edge.width / 2 + 1.2;
      // on the right hand side of whoever drives in from this arm
      const x = node.x + ux * (edge.width / 2 + 2) + uz * out, z = node.z + uz * (edge.width / 2 + 2) - ux * out;
      arms.push({ node, axis, x, z, y: heightAt(x, z), turn: Math.atan2(ux, uz) });
    }
    for (const arm of arms) {
      batch.add(dark, new THREE.CylinderGeometry(0.09, 0.11, 4.2, 8), arm.x, arm.y + 2.1, arm.z);
      batch.add(dark, box(0.42, 1.15, 0.34, 2), arm.x, arm.y + 4.55, arm.z, arm.turn);
    }
    const lamp = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 12), new THREE.MeshBasicMaterial(), arms.length);
    const colours = { red: new THREE.Color(4, 0.12, 0.06), yellow: new THREE.Color(3.2, 1.8, 0.1), green: new THREE.Color(0.15, 3, 0.9) };
    const height = { red: 4.9, yellow: 4.55, green: 4.2 };
    arms.forEach(arm => lamps3.push(arm));
    let last = '';
    lamps3.update = time => {
      const key = String(Math.floor(time * 3));
      if (key === last) return;
      last = key;
      arms.forEach((arm, i) => {
        const state = light(arm.node, arm.axis, time);
        lamp.setMatrixAt(i, place(arm.x + Math.sin(arm.turn) * 0.19, arm.y + height[state], arm.z + Math.cos(arm.turn) * 0.19, arm.turn));
        lamp.setColorAt(i, colours[state]);
      });
      lamp.instanceMatrix.needsUpdate = true; if (lamp.instanceColor) lamp.instanceColor.needsUpdate = true;
    };
    lamp.frustumCulled = false;
    scene.add(lamp);
    lamps3.update(0);
  }

  // ---------- glowing markers for the places to rob ----------
  function marker(color) {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.7), transparent: true, opacity: 0.8, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.4, 5, 48).rotateX(-Math.PI / 2), material);
    const wallMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.7, 4.7, 2.2, 40, 1, true), wallMaterial);
    beam.position.y = 1.1;
    ring.position.y = 0.2;
    group.add(ring, beam);
    scene.add(group);
    return group;
  }
  const markers = HEISTS.map(h => { const m = marker(0xffc21f); m.position.set(h.x, heightAt(h.x, h.z), h.z); return m; });
  const home = marker(0x35e07a);
  home.position.set(HIDEOUT.x, heightAt(HIDEOUT.x, HIDEOUT.z), HIDEOUT.z);

  // ---------- gulls ----------
  const wing = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -1.2, 0, -0.15, 0, 0, -0.2, 0, 0, 0.3, 0, 0, -0.2, 1.2, 0, -0.15], 3));
  wing.computeVertexNormals();
  const gullMaterial = new THREE.MeshBasicMaterial({ color: 0xe9e9ec, side: THREE.DoubleSide });
  const gulls = Array.from({ length: 22 }, (_, i) => { const mesh = new THREE.Mesh(wing, gullMaterial); mesh.userData = { r: 30 + (i % 6) * 18, a: i * 2.4, y: 20 + (i % 5) * 7, at: [[520, -150], [40, -480], [-505, -355]][i % 3] }; scene.add(mesh); return mesh; });

  batch.finish();

  let time = 0, lastFocus = { x: 0, z: 0 };
  cullGroups(lastFocus, true);
  return {
    ambient, sun, sunDir, water, pools,
    streets: [road2, road4, plain, walk, lot].map(m => { m.userData.dry = m.roughness; return m; }),
    lit: [...facades, glassLit].map(m => { m.userData.glow = m.emissiveIntensity; return m; }), markers, home, layout: L, loose, poles, sky, marker,
    get time() { return time; },
    /** Shears a lamp post off its foot. */
    knock(item, velocity) {
      item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      item.body.setLinvel({ x: velocity.x * 0.8, y: 2.5, z: velocity.z * 0.8 }, true);
      item.body.setAngvel({ x: velocity.z * 0.12, y: (Math.random() - 0.5) * 3, z: -velocity.x * 0.12 }, true);
    },
    restore,
    update(dt, focus) {
      time += dt;
      lastFocus = focus;
      cullGroups(focus, false);
      syncLoose();
      if (water.material.uniforms) water.material.uniforms.time.value += dt * 0.55;
      else water.userData.wave.offset.set(time * 0.004, time * 0.0025);
      sun.position.set(focus.x + sunDir.x * 200, focus.y + sunDir.y * 200 + 20, focus.z + sunDir.z * 200);
      sun.target.position.set(focus.x, focus.y, focus.z);
      for (const gull of gulls) {
        const u = gull.userData, a = u.a + time * (6 / u.r);
        gull.position.set(u.at[0] + Math.sin(a) * u.r, u.y + Math.sin(time + u.a) * 1.5, u.at[1] + Math.cos(a) * u.r);
        gull.rotation.set(0, a + Math.PI / 2, Math.sin(time * 5 + u.a) * 0.45);
      }
      for (let i = 0; i < markers.length; i++) markers[i].children[0].scale.setScalar(1 + Math.sin(time * 3 + i) * 0.06);
      lamps3.update(time);
    },
  };
}
