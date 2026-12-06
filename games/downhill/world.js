// The mountain: an endless height field with a trail, forest, jumps, gates and a village at the bottom.
import * as THREE from 'three';
import { clamp, smooth, lerp, fbm, noise, random, merge, paint } from '../shared/util.js';

export const FINISH = 2300;
export const GATES = [400, 800, 1200, 1600, 2000];
export const JUMPS = [150, 330, 520, 690, 910, 1090, 1310, 1500, 1730, 1890, 2110, 2200];
const CHUNK = 64;

export const trailX = z => {
  const calm = 1 - smooth(FINISH - 90, FINISH + 20, z);
  return (30 * Math.sin(z * 0.0105) + 15 * Math.sin(z * 0.027 + 1.3) + 5 * Math.sin(z * 0.061 + 0.4)) * calm * smooth(0, 60, z);
};
const base = z => {
  const slope = q => -q * 0.2 - 5 * Math.sin(q * 0.013) - 2.2 * Math.sin(q * 0.037);
  if (z < FINISH - 60) return slope(z);
  const at = FINISH - 60;
  return slope(at) - 12 * (1 - Math.exp(-(z - at) / 55));
};
/** How much of the village ground is at this place: 0 mountain, 1 flat. */
const village = (x, z) => smooth(FINISH - 80, FINISH + 10, z) * (1 - smooth(55, 95, Math.abs(x)));

export function ground(x, z) {
  const d = Math.abs(x - trailX(z)), flat = village(x, z);
  let h = base(z);
  const wild = smooth(3.5, 34, d) * (1 - flat);
  h += wild * (fbm(x * 0.021 + 3, z * 0.021) * 9 + 1.6);
  h += smooth(2.4, 9, d) * (1 - flat) * noise(x * 0.14, z * 0.14) * 0.45;
  h += noise(x * 0.5, z * 0.5) * 0.05 * (1 - flat);
  h += Math.max(0, d - 55) * 0.34 * (1 - flat) * (0.7 + 0.5 * noise(x * 0.01, z * 0.006));
  // behind the start the summit rises
  if (z < -6) h += Math.min(26, (-6 - z) * 0.5);
  return h;
}
/** Wooden kickers on the trail: extra height for riding, drawn as their own meshes. */
export function ramp(x, z) {
  for (const j of JUMPS) {
    const q = z - (j - 6);
    if (q >= 0 && q <= 6 && Math.abs(x - trailX(j)) < 1.9) return base(j - 6) - base(z) + Math.pow(q / 6, 1.7) * 1.5 + 0.02;
  }
  return 0;
}
export const height = (x, z) => ground(x, z) + ramp(x, z);

export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 0.8;
  return out.set(ground(x - e, z) - ground(x + e, z), e * 2, ground(x, z - e) - ground(x, z + e)).normalize();
}

const C = Object.fromEntries(Object.entries({
  snow: 0xe9f1ff, snowShade: 0xcbdcf6, grass: 0x6fae3f, grass2: 0x8cc24a, moss: 0x4f8a37, dry: 0xb7b14e,
  dirt: 0xb57a45, dirt2: 0x9d6436, rock: 0x8b8f99, rock2: 0x6f737f, cobble: 0xa9a39a, field: 0xd3b44c,
}).map(([k, v]) => [k, new THREE.Color(v)]));

function colorAt(x, z, steep, out) {
  const d = Math.abs(x - trailX(z)) + noise(x * 0.35, z * 0.35) * 0.7;
  const patch = noise(x * 0.045 + 11, z * 0.045), fine = noise(x * 0.9, z * 0.9);
  out.copy(C.grass).lerp(C.grass2, clamp(patch * 1.6)).lerp(C.moss, clamp(-patch * 1.8));
  if (noise(x * 0.018, z * 0.018 + 40) > 0.45) out.lerp(C.dry, 0.7);
  const flat = village(x, z);
  if (flat > 0.5 && d < 11) {
    const stone = noise(x * 1.9 + 5, z * 1.9);
    out.copy(C.cobble).offsetHSL(stone > 0.25 ? -0.02 : 0, stone > 0.25 ? 0.05 : 0, stone * 0.11);
    if (Math.abs(d - 5.6) < 0.7) out.multiplyScalar(0.72);
  }
  if (steep < 0.8) out.copy(C.rock).lerp(C.rock2, clamp(fine + 0.4));
  const snow = 1 - smooth(210, 430, z + patch * 90);
  if (snow > 0.02) out.lerp(fine > 0.15 ? C.snowShade : C.snow, steep < 0.7 ? snow * 0.5 : snow);
  if (d < 2.3 && !(flat > 0.5)) out.copy(fine > 0 ? C.dirt : C.dirt2).lerp(C.snow, snow * 0.2);
  else if (d < 3.1 && !(flat > 0.5)) out.lerp(C.dirt2, 0.35);
  out.offsetHSL(0, 0, fine * 0.022);
  return out;
}

function terrain(cx, cz, step, material) {
  const n = Math.round(CHUNK / step), positions = new Float32Array(n * n * 18), colors = new Float32Array(n * n * 18);
  const x0 = cx * CHUNK, z0 = cz * CHUNK, s = CHUNK / n;
  const points = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + i * s, z = z0 + j * s;
    // jitter inside the chunk, never on its border, so neighbours still meet
    const jx = i > 0 && i < n ? noise(x * 3.1, z * 2.7) * s * 0.28 : 0, jz = j > 0 && j < n ? noise(x * 2.3 + 7, z * 3.3) * s * 0.28 : 0;
    points.push([x + jx, ground(x + jx, z + jz), z + jz]);
  }
  let k = 0;
  const color = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const face = (p, q, r) => {
    a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]); a.cross(b).normalize();
    colorAt((p[0] + q[0] + r[0]) / 3, (p[2] + q[2] + r[2]) / 3, a.y, color);
    for (const point of [p, q, r]) { positions.set(point, k); colors.set([color.r, color.g, color.b], k); k += 3; }
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = points[j * (n + 1) + i], q = points[j * (n + 1) + i + 1], r = points[(j + 1) * (n + 1) + i], t = points[(j + 1) * (n + 1) + i + 1];
    if ((i + j) % 2) { face(p, r, q); face(q, r, t); } else { face(p, r, t); face(p, t, q); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- plants and rocks ----------
function pine(snowy) {
  const list = [[new THREE.CylinderGeometry(0.16, 0.26, 1.5, 6).translate(0, 0.75, 0), 0x6b4426]];
  const tiers = [[1.75, 2.2, 1.9], [1.4, 1.95, 3.05], [1.05, 1.75, 4.15], [0.68, 1.45, 5.15]];
  tiers.forEach(([r, h, y], i) => {
    list.push([new THREE.ConeGeometry(r, h, 7).rotateY(i * 0.7).translate(0, y, 0), [0x1f6b45, 0x257a4b, 0x2d8a52, 0x37995a][i]]);
    if (snowy) list.push([new THREE.ConeGeometry(r * 0.62, h * 0.5, 7).rotateY(i * 0.7).translate(0, y + h * 0.27, 0), 0xf1f6ff]);
  });
  return merge(list);
}
function leafy(color, color2) {
  return merge([
    [new THREE.CylinderGeometry(0.17, 0.25, 2.1, 6).translate(0, 1.05, 0), 0x7a5232],
    [new THREE.IcosahedronGeometry(1.45, 0).translate(0, 2.9, 0), color],
    [new THREE.IcosahedronGeometry(1.0, 0).rotateY(1).translate(0.8, 3.5, 0.3), color2],
    [new THREE.IcosahedronGeometry(0.85, 0).rotateX(1).translate(-0.7, 3.4, -0.4), color],
  ]);
}
function boulder(color) {
  const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.72 + noise(p.getX(i) * 3, p.getY(i) * 3 + p.getZ(i)) * 0.35;
    p.setXYZ(i, p.getX(i) * k * 1.15, p.getY(i) * k * 0.82, p.getZ(i) * k);
  }
  return merge([[g.translate(0, 0.28, 0), color]]);
}
const tuft = () => merge([-0.16, 0, 0.17].map((x, i) => [new THREE.ConeGeometry(0.07, 0.4 + i * 0.07, 3).translate(x, 0.2, i * 0.09 - 0.09), [0x7dbb45, 0x93cc50, 0x6aa83c][i]]));
const flower = petal => merge([
  [new THREE.CylinderGeometry(0.012, 0.012, 0.28, 3).translate(0, 0.14, 0), 0x4c8c36],
  [new THREE.OctahedronGeometry(0.085, 0).scale(1, 0.5, 1).translate(0, 0.3, 0), petal],
  [new THREE.OctahedronGeometry(0.035, 0).translate(0, 0.34, 0), 0xffd83a],
]);

// ---------- buildings ----------
function wallTexture(plaster, wood, seed) {
  return paint(256, 256, g => {
    const r = random(seed);
    g.fillStyle = plaster; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '90,70,50'},.06)`; g.fillRect(r() * 256, r() * 256, 3, 3); }
    g.fillStyle = wood; g.fillRect(0, 0, 256, 104);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
    for (let x = 0; x < 256; x += 17) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 104); g.stroke(); }
    g.fillStyle = '#4a2e1c'; g.fillRect(0, 100, 256, 10);
    const window = (x, y) => {
      g.fillStyle = '#f6efe2'; g.fillRect(x - 4, y - 4, 48, 56);
      const sky = g.createLinearGradient(x, y, x + 40, y + 48);
      sky.addColorStop(0, '#9cc9f0'); sky.addColorStop(0.5, '#2e5578'); sky.addColorStop(1, '#ffd58a');
      g.fillStyle = sky; g.fillRect(x, y, 40, 48);
      g.fillStyle = '#f6efe2'; g.fillRect(x + 18, y, 4, 48); g.fillRect(x, y + 22, 40, 4);
      g.fillStyle = '#2f6b45'; g.fillRect(x - 18, y - 2, 13, 52); g.fillRect(x + 45, y - 2, 13, 52);
      g.fillStyle = '#5a3a22'; g.fillRect(x - 6, y + 52, 52, 10);
      for (let i = 0; i < 9; i++) { g.fillStyle = r() > 0.5 ? '#e8324a' : '#ff7a9c'; g.beginPath(); g.arc(x - 2 + i * 5.4, y + 52 - r() * 3, 3.6, 0, 7); g.fill(); }
    };
    window(40, 30); window(176, 30); window(30, 148); window(188, 148);
    g.fillStyle = '#5b3820'; g.fillRect(106, 146, 48, 110);
    g.strokeStyle = '#3c2414'; g.lineWidth = 4; g.strokeRect(112, 154, 36, 98);
    g.fillStyle = '#ffcf5c'; g.beginPath(); g.arc(143, 202, 4, 0, 7); g.fill();
  });
}
function roofTexture(color, dark) {
  return paint(128, 128, g => {
    g.fillStyle = color; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) for (let x = (y / 16 % 2) * 8 - 8; x < 128; x += 16) {
      g.fillStyle = (x * 7 + y * 3) % 5 === 0 ? dark : color; g.fillRect(x + 1, y + 1, 14, 14);
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y + 13, 16, 3);
    }
  }, { repeat: true });
}
function gable(width, depth, rise, material, wallMaterial) {
  const group = new THREE.Group(), half = width / 2 + 0.7, length = Math.hypot(half, rise);
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(length, 0.22, depth + 1.2), material);
    slab.position.set(side * half / 2, rise / 2, 0); slab.rotation.z = -side * Math.atan2(rise, half); slab.castShadow = true;
    group.add(slab);
  }
  const shape = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, rise * (width / 2) / half + 0.1)]);
  for (const z of [-depth / 2 + 0.02, depth / 2 - 0.02]) { const end = new THREE.Mesh(new THREE.ShapeGeometry(shape), wallMaterial); end.position.z = z; if (z < 0) end.rotation.y = Math.PI; group.add(end); }
  return group;
}

function buildVillage(scene) {
  const group = new THREE.Group(), obstacles = [];
  const walls = [['#f3e6cc', '#7b4a2b'], ['#f7d7b5', '#6a3f26'], ['#e9eef2', '#8a5a36'], ['#ffd9d2', '#5e3a28'], ['#dff0d8', '#70492f']]
    .map(([p, w], i) => new THREE.MeshStandardMaterial({ map: wallTexture(p, w, i + 3), roughness: 0.85 }));
  const roofs = [['#b4432e', '#8e2f20'], ['#4a5568', '#343c4c'], ['#7a3b2c', '#5d2a20']].map(([c, d]) => {
    const map = roofTexture(c, d); map.repeat.set(2, 3);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
  });
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.95, flatShading: true });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6d4328, roughness: 0.9 });
  const block = (w, h, d, material, x, y, z, parent = group) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const r = random(99);
  const house = (x, z, turn, w, h, d, i) => {
    const y = ground(x, z), home = new THREE.Group();
    home.position.set(x, y, z); home.rotation.y = turn; group.add(home);
    block(w + 0.3, 1.2, d + 0.3, stone, 0, 0, 0, home);
    block(w, h, d, walls[i % walls.length], 0, h / 2 + 0.5, 0, home);
    const roof = gable(w, d, w * 0.36, roofs[i % roofs.length], walls[i % walls.length]);
    roof.position.y = h + 0.5; home.add(roof);
    block(0.55, 1.5, 0.55, stone, w * 0.24, h + w * 0.28 + 0.7, d * 0.2, home);
    block(w * 0.9, 0.12, 0.9, wood, 0, h * 0.55, d / 2 + 0.45, home);
    for (let k = 0; k <= 8; k++) block(0.08, 0.8, 0.08, wood, -w * 0.45 + k * w * 0.9 / 8, h * 0.55 + 0.45, d / 2 + 0.85, home);
    block(w * 0.9, 0.1, 0.1, wood, 0, h * 0.55 + 0.85, d / 2 + 0.85, home);
    obstacles.push({ x, z, r: Math.max(w, d) * 0.56 });
  };
  let i = 0;
  for (let z = FINISH - 20; z < FINISH + 190; z += 22) for (const side of [-1, 1]) {
    const x = side * (14.5 + r() * 4);
    house(x, z + r() * 6, side < 0 ? Math.PI / 2 : -Math.PI / 2, 7 + r() * 2.5, 4.6 + r() * 1.6, 6 + r() * 2, i++);
    if (r() > 0.35) house(side * (32 + r() * 14), z + r() * 12, r() * Math.PI * 2, 6 + r() * 2, 4 + r() * 1.5, 6, i++);
  }
  // church at the end of the street
  const cz = FINISH + 215, cy = ground(0, cz), white = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.8 });
  block(11, 9, 18, white, 0, cy + 4.5, cz + 6);
  const nave = gable(11, 18, 5, roofs[0], white); nave.position.set(0, cy + 9, cz + 6); group.add(nave);
  block(6, 21, 6, white, 0, cy + 10.5, cz - 5);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 12, 4), roofs[1]); spire.position.set(0, cy + 27, cz - 5); spire.rotation.y = Math.PI / 4; spire.castShadow = true; group.add(spire);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffd04a, metalness: 1, roughness: 0.25, emissive: 0x5a3b00 });
  block(0.16, 2, 0.16, gold, 0, cy + 34, cz - 5); block(0.9, 0.16, 0.16, gold, 0, cy + 34.4, cz - 5);
  const face = paint(128, 128, g => {
    g.fillStyle = '#fbf6e8'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
    g.strokeStyle = '#3b2c18'; g.lineWidth = 6; g.stroke();
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.beginPath(); g.moveTo(64 + Math.sin(a) * 46, 64 - Math.cos(a) * 46); g.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); g.stroke(); }
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 26); g.moveTo(64, 64); g.lineTo(92, 76); g.stroke();
  });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshBasicMaterial({ map: face }));
  clock.position.set(0, cy + 17.5, cz - 8.02); clock.rotation.y = Math.PI; group.add(clock);
  obstacles.push({ x: 0, z: cz - 5, r: 4.2 }, { x: 0, z: cz + 6, r: 8 });
  // fountain, lamps, bunting
  const fy = ground(-7, FINISH + 60);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.8, 10), stone); basin.position.set(-7, fy + 0.4, FINISH + 60); basin.castShadow = true; group.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.9, 10), new THREE.MeshStandardMaterial({ color: 0x4fb8e8, roughness: 0.08, metalness: 0.5 }));
  water.rotation.x = -Math.PI / 2; water.position.set(-7, fy + 0.82, FINISH + 60); group.add(water);
  block(0.4, 2, 0.4, stone, -7, fy + 1.4, FINISH + 60);
  obstacles.push({ x: -7, z: FINISH + 60, r: 2.5 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffc45a, emissiveIntensity: 1.4 });
  for (let z = FINISH + 8; z < FINISH + 190; z += 26) for (const x of [-9.8, 9.8]) {
    const y = ground(x, z);
    block(0.16, 3.6, 0.16, wood, x, y + 1.8, z); block(0.42, 0.5, 0.42, glow, x, y + 3.8, z); block(0.6, 0.12, 0.6, wood, x, y + 4.12, z);
    obstacles.push({ x, z, r: 0.25 });
  }
  const flags = [0xff4d4d, 0xffd23f, 0x35c46a, 0x38a3ff, 0xffffff].map(c => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.8 }));
  const pennant = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.3, 0, 0), new THREE.Vector3(0.3, 0, 0), new THREE.Vector3(0, -0.6, 0)]);
  pennant.computeVertexNormals();
  for (let z = FINISH + 34; z < FINISH + 180; z += 26) {
    const y = ground(0, z) + 5.2;
    for (let k = 0; k <= 24; k++) { const m = new THREE.Mesh(pennant, flags[k % flags.length]); m.position.set(-12 + k, y - Math.sin(k / 24 * Math.PI) * 0.9, z); group.add(m); }
  }
  scene.add(group);
  return obstacles;
}

function banner(text, color) {
  return paint(512, 96, g => {
    g.fillStyle = color; g.fillRect(0, 0, 512, 96);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#14161d'; g.fillRect(i * 12, j * 16, 12, 16); g.fillRect(440 + i * 12, j * 16, 12, 16); }
    g.fillStyle = '#fff'; g.font = '900 italic 58px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50);
  });
}
function arch(z, text, color) {
  const group = new THREE.Group(), x = trailX(z), y = ground(x, z);
  const pole = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  for (const side of [-3.6, 3.6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 5.4, 8), pole); p.position.set(x + side, ground(x + side, z) + 2.5, z); p.castShadow = true; group.add(p); }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.35), new THREE.MeshStandardMaterial({ map: banner(text, `#${color.toString(16).padStart(6, '0')}`), side: THREE.FrontSide, roughness: 0.6 }));
  sign.position.set(x, y + 4.5, z); sign.rotation.y = Math.PI; sign.castShadow = true;
  const back = sign.clone(); back.rotation.y = 0; back.position.z += 0.02;
  group.add(sign, back);
  return group;
}

export function createWorld(scene, { detail = 1, words }) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const plant = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const kinds = {
    pine: pine(false), snowPine: pine(true), oak: leafy(0x5faa3c, 0x7cc246), birch: leafy(0xe8a52e, 0xf2c13c),
    rock: boulder(0x8d929c), snowRock: boulder(0xc9d3e4), tuft: tuft(), red: flower(0xff4f6d), blue: flower(0x6aa8ff), white: flower(0xffffff),
  };
  const woodMaterial = new THREE.MeshStandardMaterial({ color: 0xb5814c, roughness: 0.85, flatShading: true });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x6f4a2b, roughness: 0.9, flatShading: true });
  const arrow = paint(128, 128, g => {
    g.fillStyle = '#ffcf24'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#17181d'; g.lineWidth = 18; g.lineJoin = 'miter';
    for (const x of [26, 68]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + 36, 64); g.lineTo(x, 106); g.stroke(); }
  });
  const arrowMaterial = new THREE.MeshStandardMaterial({ map: arrow, side: THREE.DoubleSide, roughness: 0.6 });
  const poleRed = new THREE.MeshStandardMaterial({ color: 0xff3b30, roughness: 0.6 }), poleBlue = new THREE.MeshStandardMaterial({ color: 0x1d6bff, roughness: 0.6 });
  const chunks = new Map(), grid = new Map();

  // fixed things
  const obstacles = buildVillage(scene);
  scene.add(arch(2, words.start, 0x2563eb), arch(FINISH, words.finish, 0xe0361f));
  GATES.forEach((z, i) => scene.add(arch(z, `${words.gate} ${i + 1}`, 0xf08a12)));
  for (const j of JUMPS) {
    const group = new THREE.Group(), x = trailX(j), y0 = base(j - 6);
    for (let k = 0; k < 12; k++) {
      const q0 = k / 12 * 6, q1 = (k + 1) / 12 * 6, h0 = Math.pow(q0 / 6, 1.7) * 1.5, h1 = Math.pow(q1 / 6, 1.7) * 1.5;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, Math.hypot(q1 - q0, h1 - h0) * 0.93), k % 2 ? woodMaterial : darkWood);
      plank.position.set(x, y0 + (h0 + h1) / 2 - 0.05, j - 6 + (q0 + q1) / 2); plank.rotation.x = -Math.atan2(h1 - h0, q1 - q0); plank.castShadow = plank.receiveShadow = true;
      group.add(plank);
    }
    for (const side of [-1.7, 1.7]) for (const q of [3.4, 5.7]) {
      const top = y0 + Math.pow(q / 6, 1.7) * 1.5, bottom = ground(x + side, j - 6 + q) - 0.2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, Math.max(0.2, top - bottom), 0.2), darkWood);
      post.position.set(x + side, (top + bottom) / 2, j - 6 + q); group.add(post);
    }
    scene.add(group);
  }
  const add = (list, o) => { const key = `${Math.floor(o.x / 8)},${Math.floor(o.z / 8)}`; let cell = grid.get(key); if (!cell) grid.set(key, cell = []); cell.push(o); list?.push(key); };
  obstacles.forEach(o => add(null, o));

  function build(cx, cz) {
    const group = new THREE.Group(), keys = [];
    group.add(terrain(cx, cz, detail > 0.8 ? 2 : 3.2, material));
    const r = random((cx * 73856093) ^ (cz * 19349663) ^ 5);
    const spots = Object.fromEntries(Object.keys(kinds).map(k => [k, []]));
    const place = (kind, x, z, size, radius) => {
      spots[kind].push({ x, y: ground(x, z) - 0.1, z, size, turn: r() * Math.PI * 2 });
      if (radius) add(keys, { x, z, r: radius * size, top: ground(x, z) + (kind.endsWith('ock') ? size * 0.8 : 6 * size) });
    };
    const spot = () => [(cx + r()) * CHUNK, (cz + r()) * CHUNK];
    const clear = (x, z, margin) => Math.abs(x - trailX(z)) > margin && village(x, z) < 0.2 && !(z < 12 && z > -14 && Math.abs(x) < 14);
    for (let i = 0; i < 130 * detail; i++) {
      const [x, z] = spot();
      const forest = noise(x * 0.016 + 31, z * 0.016);
      if (!clear(x, z, 5.5) || forest < -0.12 || r() > 0.35 + forest) continue;
      const kind = z < 300 + r() * 120 ? 'snowPine' : r() < 0.72 || z < 900 ? 'pine' : r() < 0.75 ? 'oak' : 'birch';
      place(kind, x, z, 0.7 + r() * 0.75, 0.32);
    }
    for (let i = 0; i < 16; i++) { const [x, z] = spot(); if (clear(x, z, 4)) { const size = 0.35 + r() * r() * 1.9; place(z < 330 ? 'snowRock' : 'rock', x, z, size, size > 0.55 ? 0.85 : 0); } }
    if (cz * CHUNK > 260) {
      for (let i = 0; i < 260 * detail; i++) {
        const z = (cz + r()) * CHUNK, x = trailX(z) + (r() > 0.5 ? 1 : -1) * (2.7 + r() * r() * 22);
        if (x >= cx * CHUNK && x < (cx + 1) * CHUNK && village(x, z) < 0.2) place('tuft', x, z, 0.7 + r() * 0.8, 0);
      }
      for (let p = 0; p < 4; p++) {
        const [px, pz] = spot(), kind = ['red', 'blue', 'white'][Math.floor(r() * 3)];
        for (let i = 0; i < 22 * detail; i++) { const x = px + (r() - 0.5) * 7, z = pz + (r() - 0.5) * 7; if (clear(x, z, 2.8)) place(kind, x, z, 0.8 + r() * 0.6, 0); }
      }
    }
    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(spots)) {
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(kinds[kind], plant, list.length);
      list.forEach((s, i) => { dummy.position.set(s.x, s.y, s.z); dummy.rotation.y = s.turn; dummy.scale.setScalar(s.size); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
      mesh.castShadow = !['tuft', 'red', 'blue', 'white'].includes(kind);
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    // marker poles show the way through the snow
    for (let z = cz * CHUNK; z < (cz + 1) * CHUNK; z += 12) {
      if (z < 12 || z > 420) continue;
      for (const side of [-3.1, 3.1]) {
        const x = trailX(z) + side;
        if (x < cx * CHUNK || x >= (cx + 1) * CHUNK) continue;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6), side < 0 ? poleRed : poleBlue);
        pole.position.set(x, ground(x, z) + 0.7, z); pole.castShadow = true; group.add(pole);
      }
    }
    // fences and arrow signs at the curves of the trail
    for (let z = cz * CHUNK; z < (cz + 1) * CHUNK; z += 3) {
      if (z < 20 || z > FINISH - 60) continue;
      const x = trailX(z), bend = trailX(z + 8) - 2 * x + trailX(z - 8);
      const edge = x + (bend > 0 ? -3.4 : 3.4);
      if (Math.abs(bend) < 0.55 || edge < cx * CHUNK || edge >= (cx + 1) * CHUNK) continue;
      const y = ground(edge, z), next = trailX(z + 3) + (bend > 0 ? -3.4 : 3.4);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), darkWood);
      post.position.set(edge, y + 0.5, z); post.castShadow = true; group.add(post);
      for (const up of [0.5, 0.9]) {
        const from = new THREE.Vector3(edge, y + up, z), to = new THREE.Vector3(next, ground(next, z + 3) + up, z + 3);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, from.distanceTo(to)), woodMaterial);
        rail.position.lerpVectors(from, to, 0.5); rail.lookAt(to); rail.castShadow = true; group.add(rail);
      }
      add(keys, { x: edge, z, r: 0.2, top: y + 1.1 });
      if (z % 15 === 0) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), arrowMaterial);
        sign.position.set(edge, y + 1.7, z); sign.rotation.y = Math.PI; sign.scale.x = bend > 0 ? -1 : 1; group.add(sign);
      }
    }
    scene.add(group);
    return { group, keys };
  }

  function drop(chunk) {
    scene.remove(chunk.group);
    chunk.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
    for (const key of chunk.keys) { const cell = grid.get(key); if (cell) { cell.pop(); if (!cell.length) grid.delete(key); } }
  }

  return {
    /** Builds what is near the rider and removes what is far. `budget` limits the work per frame. */
    update(x, z, budget = 1) {
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), ahead = detail > 0.8 ? 5 : 3, wide = detail > 0.8 ? 2 : 1;
      const wanted = [];
      for (let dz = -1; dz <= ahead; dz++) for (let dx = -wide - (dz > 2 ? 1 : 0); dx <= wide + (dz > 2 ? 1 : 0); dx++) wanted.push([cx + dx, cz + dz, Math.abs(dx) + Math.abs(dz - 0.5)]);
      wanted.sort((a, b) => a[2] - b[2]);
      for (const [a, b] of wanted) {
        const key = `${a},${b}`;
        if (!chunks.has(key) && budget > 0) { chunks.set(key, build(a, b)); budget--; }
      }
      for (const [key, chunk] of chunks) {
        const [a, b] = key.split(',').map(Number);
        if (Math.abs(a - cx) > wide + 2 || b < cz - 2 || b > cz + ahead + 1) { drop(chunk); chunks.delete(key); }
      }
      return wanted.every(([a, b]) => chunks.has(`${a},${b}`));
    },
    /** Trees, rocks, posts and houses near a point. */
    near(x, z) {
      const found = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const cell = grid.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`); if (cell) found.push(...cell); }
      return found;
    },
  };
}

// ---------- sky, far mountains, clouds, birds ----------
/** Two rings of ragged peaks: ridges, a broken snow line and haze towards the valley. */
function mountains(r, horizon) {
  const group = new THREE.Group();
  const rock = new THREE.Color(), snow = new THREE.Color(0xf3f7ff), shade = new THREE.Color(0xd3e0f5), color = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let ring = 0; ring < 2; ring++) {
    const positions = [], colors = [];
    rock.set(ring ? 0x7f9cc4 : 0x536f95);
    for (let i = 0; i < 24; i++) {
      const turn = i / 24 * Math.PI * 2 + r() * 0.2, distance = 520 + ring * 150 + r() * 60;
      const h = 100 + r() * r() * 170 + ring * 55, w = 95 + r() * 85, seed = r() * 90;
      const cone = new THREE.ConeGeometry(w, h, 13, 8, true), p = cone.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v), y = p.getY(v), z = p.getZ(v), up = y / h + 0.5;
        if (up > 0.99) continue;
        const angle = Math.atan2(z, x);
        // a few strong ridges plus small breaks
        const k = 1 + 0.34 * noise(Math.cos(angle) * 2.2 + seed, Math.sin(angle) * 2.2) + 0.2 * noise(angle * 5 + seed, up * 7);
        p.setXYZ(v, x * k, y + noise(x * 0.06 + seed, z * 0.06) * h * 0.07, z * k);
      }
      cone.rotateY(r() * 6).translate(Math.sin(turn) * distance, h / 2 - 130, Math.cos(turn) * distance);
      const flat = cone.toNonIndexed(), q = flat.attributes.position;
      for (let v = 0; v < q.count; v += 3) {
        a.fromBufferAttribute(q, v); b.fromBufferAttribute(q, v + 1); c.fromBufferAttribute(q, v + 2);
        const up = ((a.y + b.y + c.y) / 3 + 130) / h, jag = noise(a.x * 0.045 + seed, a.z * 0.045);
        if (up + jag * 0.2 > 0.66) color.copy(jag > 0.2 ? shade : snow);
        else color.copy(rock).offsetHSL(0, 0, noise(c.x * 0.08, c.y * 0.08) * 0.05);
        color.lerp(horizon, clamp(0.75 - up) * (ring ? 0.9 : 0.65));
        for (const point of [a, b, c]) { positions.push(point.x, point.y, point.z); colors.push(color.r, color.g, color.b); }
      }
      cone.dispose(); flat.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: ring ? 0x3a5070 : 0x1b2940 })));
  }
  return group;
}

export function createSky(scene) {
  const horizon = new THREE.Color(0xbfdcf5), top = new THREE.Color(0x2f74d0), sunDir = new THREE.Vector3(-0.5, 0.62, 0.6).normalize();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { horizon: { value: horizon }, top: { value: top }, warm: { value: new THREE.Color(0xffe2b8) }, sunDir: { value: sunDir } },
    vertexShader: 'varying vec3 dir; void main(){ dir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 dir; uniform vec3 horizon, top, warm, sunDir;
      void main(){ vec3 d = normalize(dir); float h = max(d.y, 0.);
        vec3 c = mix(horizon, top, pow(h, .55));
        float s = max(dot(d, sunDir), 0.);
        c = mix(c, warm, pow(s, 5.) * .55 * (1. - h));
        c += vec3(1., .92, .72) * (smoothstep(.9992, .9996, s) * 2.2 + pow(s, 420.) * .8 + pow(s, 40.) * .18);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  const r = random(7);
  const far = mountains(r, horizon);
  const clouds = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6b7f9c, flatShading: true, fog: false });
  const puff = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 16; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(puff, white); const s = 8 + r() * 12; m.scale.set(s * 1.5, s * 0.6, s); m.position.set(k * 11 - 28 + r() * 8, r() * 5, r() * 14); cloud.add(m); }
    const a = r() * Math.PI * 2;
    cloud.position.set(Math.sin(a) * (250 + r() * 220), 70 + r() * 110, Math.cos(a) * (250 + r() * 220));
    cloud.lookAt(0, cloud.position.y, 0);
    clouds.add(cloud);
  }
  const birds = new THREE.Group();
  const wing = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.25), new THREE.Vector3(1.1, 0, -0.15), new THREE.Vector3(0, 0, -0.2)]);
  const ink = new THREE.MeshBasicMaterial({ color: 0x243040, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const bird = new THREE.Group(), left = new THREE.Mesh(wing, ink), right = new THREE.Mesh(wing, ink);
    right.scale.x = -1; bird.add(left, right); bird.userData = { a: r() * 6, radius: 25 + r() * 40, h: 18 + r() * 18, speed: 0.12 + r() * 0.12, left, right };
    birds.add(bird);
  }
  scene.add(dome, far, clouds, birds);
  scene.fog = new THREE.Fog(horizon, 70, 330);
  return {
    sunDir, horizon,
    update(time, focus) {
      dome.position.copy(focus); far.position.copy(focus); clouds.position.copy(focus); clouds.rotation.y = time * 0.004; birds.position.set(focus.x, focus.y, focus.z + 45);
      for (const bird of birds.children) {
        const u = bird.userData, a = u.a + time * u.speed;
        bird.position.set(Math.sin(a) * u.radius, u.h + Math.sin(time + u.a) * 2, Math.cos(a) * u.radius);
        bird.rotation.y = a + Math.PI / 2;
        u.left.rotation.z = Math.sin(time * 7 + u.a) * 0.55; u.right.rotation.z = -u.left.rotation.z;
      }
    },
  };
}
