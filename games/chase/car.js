// Cars modelled in code: a smooth body built from cross sections, cut into panels that dent and fall off,
// a glass house with pillars, lamps, mirrors and spoked wheels.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, hash, noise, paint as canvasTexture, random } from '../shared/util.js';
import { WHEELS, RADIUS } from './vehicle.js';

const GROUND = -0.645, HUB = GROUND + RADIUS, ARCH = 0.435;

/** Smooth curve through [z, value] points. */
function curve(points) {
  return z => {
    if (z <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      if (z > points[i][0]) continue;
      const [az, a] = points[i - 1], [bz, b] = points[i], before = points[i - 2] ?? points[i - 1], after = points[i + 1] ?? points[i];
      const span = bz - az, t = (z - az) / span, t2 = t * t, t3 = t2 * t;
      const ma = (b - before[1]) / (bz - before[0] || 1) * span, mb = (after[1] - a) / (after[0] - az || 1) * span;
      return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
    }
    return points[points.length - 1][1];
  };
}

const SHAPES = {
  sport: {
    length: 2.25,
    bottom: [[-2.25, -0.2], [-2.0, -0.41], [2.0, -0.43], [2.25, -0.36]],
    belt: [[-2.25, 0.18], [-1.6, 0.25], [-0.6, 0.18], [0.7, 0.14], [1.5, 0.08], [2.05, -0.05], [2.25, -0.15]],
    top: [[-2.25, 0.25], [-1.9, 0.33], [-1.35, 0.31], [0, 0.25], [0.8, 0.23], [1.5, 0.14], [2.05, 0.02], [2.25, -0.11]],
    width: [[-2.25, 0.8], [-2.0, 0.93], [-1.4, 0.975], [-0.45, 0.9], [0.5, 0.9], [1.4, 0.965], [2.0, 0.88], [2.25, 0.66]],
    cabin: [-1.45, 0.86], roof: [[-1.45, 0.3], [-0.8, 0.62], [-0.35, 0.69], [0.05, 0.66], [0.86, 0.22]], glass: [-0.8, 0.06], pillar: -0.38,
    front: 2.25, rear: -2.25,
  },
  sedan: {
    length: 2.3,
    bottom: [[-2.3, -0.2], [-2.05, -0.4], [2.05, -0.4], [2.3, -0.3]],
    belt: [[-2.3, 0.22], [-1.5, 0.27], [0, 0.22], [1.0, 0.19], [2.0, 0.08], [2.3, -0.06]],
    top: [[-2.3, 0.3], [-1.5, 0.35], [0.9, 0.29], [1.55, 0.23], [2.1, 0.12], [2.3, -0.01]],
    width: [[-2.3, 0.82], [-2.0, 0.93], [-1.4, 0.955], [0, 0.93], [1.4, 0.95], [2.05, 0.9], [2.3, 0.72]],
    cabin: [-1.55, 1.0], roof: [[-1.55, 0.34], [-0.95, 0.76], [-0.3, 0.83], [0.2, 0.79], [1.0, 0.28]], glass: [-0.92, 0.2], pillar: -0.34,
    front: 2.3, rear: -2.3,
  },
  suv: {
    length: 2.25,
    bottom: [[-2.25, -0.15], [-2.0, -0.38], [2.0, -0.38], [2.25, -0.28]],
    belt: [[-2.25, 0.34], [0, 0.31], [1.0, 0.28], [2.0, 0.18], [2.25, 0.04]],
    top: [[-2.25, 0.42], [0.9, 0.39], [1.6, 0.34], [2.1, 0.24], [2.25, 0.08]],
    width: [[-2.25, 0.88], [-1.9, 0.96], [1.7, 0.96], [2.25, 0.76]],
    cabin: [-2.18, 1.0], roof: [[-2.18, 0.42], [-1.95, 0.96], [-0.4, 1.05], [0.2, 1.0], [1.0, 0.38]], glass: [-1.8, 0.2], pillar: -0.5,
    front: 2.25, rear: -2.25,
  },
  // short hatchback
  compact: {
    length: 2.02,
    bottom: [[-2.02, -0.18], [-1.8, -0.39], [1.8, -0.39], [2.02, -0.28]],
    belt: [[-2.02, 0.3], [0, 0.27], [0.9, 0.24], [1.7, 0.14], [2.02, -0.02]],
    top: [[-2.02, 0.38], [0.8, 0.34], [1.4, 0.28], [1.82, 0.18], [2.02, 0.03]],
    width: [[-2.02, 0.84], [-1.75, 0.93], [1.5, 0.93], [1.85, 0.86], [2.02, 0.68]],
    cabin: [-1.95, 0.95], roof: [[-1.95, 0.38], [-1.65, 0.86], [-0.4, 0.96], [0.15, 0.9], [0.95, 0.34]], glass: [-1.55, 0.18], pillar: -0.5,
    front: 2.02, rear: -2.02,
  },
  // long bonnet, low roof set far back
  muscle: {
    length: 2.35,
    bottom: [[-2.35, -0.2], [-2.1, -0.41], [2.1, -0.41], [2.35, -0.32]],
    belt: [[-2.35, 0.22], [-1.5, 0.28], [-0.4, 0.2], [1.2, 0.2], [2.1, 0.16], [2.35, 0.02]],
    top: [[-2.35, 0.3], [-1.55, 0.38], [0.6, 0.31], [1.2, 0.34], [2.1, 0.27], [2.35, 0.07]],
    width: [[-2.35, 0.86], [-1.9, 0.99], [-0.5, 0.93], [1.4, 0.97], [2.1, 0.94], [2.35, 0.84]],
    cabin: [-1.5, 0.5], roof: [[-1.5, 0.36], [-0.95, 0.68], [-0.45, 0.74], [-0.05, 0.7], [0.5, 0.3]], glass: [-0.95, -0.08], pillar: -0.52,
    front: 2.35, rear: -2.35,
  },
  // flat wedge
  super: {
    length: 2.25,
    bottom: [[-2.25, -0.22], [-2.0, -0.44], [2.0, -0.45], [2.25, -0.4]],
    belt: [[-2.25, 0.2], [-1.4, 0.24], [-0.4, 0.13], [0.8, 0.06], [1.5, 0.05], [2.25, -0.24]],
    top: [[-2.25, 0.27], [-1.45, 0.34], [0, 0.17], [0.9, 0.13], [1.5, 0.1], [2.25, -0.19]],
    width: [[-2.25, 0.88], [-1.4, 1.01], [-0.4, 0.88], [0.5, 0.89], [1.4, 0.99], [2.0, 0.9], [2.25, 0.74]],
    cabin: [-1.2, 1.15], roof: [[-1.2, 0.27], [-0.55, 0.54], [-0.1, 0.6], [0.35, 0.54], [1.15, 0.12]], glass: [-0.55, 0.3], pillar: -0.12,
    front: 2.25, rear: -2.25,
  },
  // double cab with a flat bed behind
  pickup: {
    length: 2.38,
    bottom: [[-2.38, -0.14], [-2.15, -0.35], [2.15, -0.35], [2.38, -0.24]],
    belt: [[-2.38, 0.34], [-1.0, 0.34], [1.1, 0.32], [2.1, 0.26], [2.38, 0.08]],
    top: [[-2.38, 0.4], [-0.9, 0.4], [1.1, 0.42], [2.1, 0.34], [2.38, 0.14]],
    width: [[-2.38, 0.92], [-2.1, 0.97], [2.0, 0.97], [2.38, 0.84]],
    cabin: [-0.75, 1.12], roof: [[-0.75, 0.4], [-0.62, 1.04], [0.1, 1.1], [0.45, 1.04], [1.12, 0.42]], glass: [-0.58, 0.38], pillar: -0.06,
    front: 2.38, rear: -2.38,
  },
};
for (const s of Object.values(SHAPES)) for (const key of ['bottom', 'belt', 'top', 'width', 'roof']) s[key] = curve(s[key]);

const arch = z => {
  for (const wz of [WHEELS[0][1], WHEELS[2][1]]) {
    const d = Math.abs(z - wz);
    if (d < ARCH) return [HUB + Math.sqrt(ARCH * ARCH - d * d), 1 - d / ARCH];
  }
  return [-9, 0];
};

/** Half of a cross section of the lower body: from the middle of the floor round to the middle of the lid. */
function section(shape, z) {
  const b = shape.bottom(z), belt = shape.belt(z), top = shape.top(z), w = shape.width(z);
  const control = [[0, b], [w * 0.8, b], [w * 0.965, b + 0.07], [w, b + (belt - b) * 0.52], [w * 0.99, belt - 0.09], [w * 0.935, belt - 0.005], [w * 0.77, belt + (top - belt) * 0.55 + 0.018], [w * 0.45, top - 0.002], [0, top + 0.008]];
  const out = [], [lift, near] = arch(z);
  for (let k = 0; k <= 20; k++) {
    const at = k / 20 * (control.length - 1), i = Math.min(control.length - 2, Math.floor(at)), t = at - i;
    const p0 = control[Math.max(0, i - 1)], p1 = control[i], p2 = control[i + 1], p3 = control[Math.min(control.length - 1, i + 2)];
    // a sharper catmull rom: keeps the shoulder line crisp
    const q = [0, 1].map(a => { const m1 = (p2[a] - p0[a]) * 0.36, m2 = (p3[a] - p1[a]) * 0.36, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[a] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[a] + (t3 - t2) * m2; });
    let [x, y] = q;
    if (k === 0 || k === 20) x = 0;
    if (x > 0.56 && y < lift) y = lift;
    if (near && x > 0.7) x *= 1 + Math.sin(near * Math.PI / 2) * 0.028;
    out.push([x, y]);
  }
  return out;
}

/** Quads of a loft, given rings of points, with a name for every quad. */
function loft(rings, nameOf) {
  const R = rings.length, N = rings[0].length;
  const positions = new Float32Array(R * N * 3), uv = new Float32Array(R * N * 2);
  rings.forEach((ring, i) => ring.forEach(([x, y, z], j) => { positions.set([x, y, z], (i * N + j) * 3); uv.set([(z + x * 0.7) * 0.6, (y * 1.5 + x * 0.55)], (i * N + j) * 2); }));
  const index = [], names = [];
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < N - 1; j++) {
    const a = i * N + j, b = a + N;
    index.push(a, a + 1, b, b, a + 1, b + 1);
    names.push(nameOf((rings[i][j][2] + rings[i + 1][j][2]) / 2, j, (rings[i][j][0] + rings[i][j + 1][0]) / 2));
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  whole.setIndex(index);
  whole.computeVertexNormals();
  return { positions, normals: whole.attributes.normal.array, uv, index, names };
}
/** The quads with one name as their own geometry (same normals as the whole, so the seams stay smooth). */
function part(data, name) {
  const remap = new Map(), p = [], n = [], u = [], index = [];
  data.names.forEach((owner, q) => {
    if (owner !== name) return;
    for (let k = q * 6; k < q * 6 + 6; k++) {
      const v = data.index[k];
      if (!remap.has(v)) {
        remap.set(v, p.length / 3);
        p.push(...data.positions.subarray(v * 3, v * 3 + 3)); n.push(...data.normals.subarray(v * 3, v * 3 + 3)); u.push(data.uv[v * 2], data.uv[v * 2 + 1]);
      }
      index.push(remap.get(v));
    }
  });
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setIndex(index);
  return g;
}
/** Dark lines where one panel meets another. */
function seams(data, name) {
  const edges = new Map(), out = [];
  data.names.forEach((owner, q) => {
    const k = q * 6, corners = [data.index[k], data.index[k + 1], data.index[k + 5], data.index[k + 2]];
    for (let e = 0; e < 4; e++) {
      const a = corners[e], b = corners[(e + 1) % 4], key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (!edges.has(key)) edges.set(key, [a, b, owner]);
      else if (edges.get(key)[2] !== owner && (owner === name || edges.get(key)[2] === name)) out.push(a, b);
    }
  });
  const p = [];
  for (const v of out) for (let a = 0; a < 3; a++) p.push(data.positions[v * 3 + a] + data.normals[v * 3 + a] * 0.004);
  return p.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)) : null;
}

const PANELS = ['fbumper', 'rbumper', 'hood', 'trunk', 'doorL', 'doorR'];
const cache = new Map();
function bodyGeometry(kind, stations) {
  const key = `${kind}:${stations}`;
  if (cache.has(key)) return cache.get(key);
  const shape = SHAPES[kind], L = shape.length, rings = [];
  const ringAt = (z, shrink = 1, push = 0) => {
    const half = section(shape, z), middle = (shape.bottom(z) + shape.top(z)) / 2;
    const full = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    return full.map(([x, y]) => [x * shrink, middle + (y - middle) * shrink, z + push]);
  };
  // rounded nose and tail
  rings.push(ringAt(-L, 0.02, -0.075), ringAt(-L, 0.62, -0.065), ringAt(-L, 0.9, -0.04));
  for (let i = 0; i <= stations; i++) rings.push(ringAt(-L + i / stations * L * 2));
  rings.push(ringAt(L, 0.9, 0.04), ringAt(L, 0.62, 0.065), ringAt(L, 0.02, 0.075));
  const lid = shape.cabin;
  const data = loft(rings, (z, j, x) => {
    const k = j < 20 ? j : 39 - j;   // 0 floor ... 19 lid
    if (z > L - 0.34) return 'fbumper';
    if (z < -L + 0.34) return 'rbumper';
    if (k >= 13 && z > lid[1] - 0.06) return 'hood';
    if (k >= 13 && z < lid[0] + 0.02) return 'trunk';
    if (z > -0.62 && z < 0.74 && k >= 3 && k < 13) return x < 0 ? 'doorR' : 'doorL';
    return 'shell';
  });
  // the loft runs round the ring in one direction; make sure the faces look outwards
  const probe = (data.names.length / 2 | 0) * 6;
  const out = new THREE.Vector3().fromArray(data.normals, data.index[probe] * 3);
  const at = new THREE.Vector3().fromArray(data.positions, data.index[probe] * 3);
  if (out.dot(new THREE.Vector3(at.x, at.y, 0)) < 0) {
    for (let i = 0; i < data.index.length; i += 3) [data.index[i + 1], data.index[i + 2]] = [data.index[i + 2], data.index[i + 1]];
    for (let i = 0; i < data.normals.length; i++) data.normals[i] *= -1;
  }
  const result = {};
  for (const name of ['shell', ...PANELS]) result[name] = { geometry: part(data, name), seams: name === 'shell' ? null : seams(data, name) };
  result.whole = part({ ...data, names: data.names.map(() => 'all') }, 'all');
  cache.set(key, result);
  return result;
}

function cabinGeometry(kind, stations) {
  const key = `cabin:${kind}:${stations}`;
  if (cache.has(key)) return cache.get(key);
  const shape = SHAPES[kind], [z0, z1] = shape.cabin, [rear, front] = shape.glass, rings = [];
  for (let i = 0; i <= stations; i++) {
    const z = z0 + (z1 - z0) * i / stations;
    const base = shape.top(z) - 0.055, roof = Math.max(shape.roof(z), base + 0.002), h = roof - base;
    const bw = shape.width(z) * 0.86, rw = bw - 0.27 * clamp(h / 0.45);
    const control = [[bw, base], [bw - 0.045, base + h * 0.4], [rw + 0.045, roof - h * 0.14], [rw - 0.05, roof - h * 0.02], [rw * 0.55, roof + 0.008], [0, roof + 0.018]];
    const half = [];
    for (let k = 0; k < control.length - 1; k++) for (let t = 0; t < 3; t++) half.push([control[k][0] + (control[k + 1][0] - control[k][0]) * t / 3, control[k][1] + (control[k + 1][1] - control[k][1]) * t / 3]);
    half.push(control[control.length - 1]);
    rings.push([...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]));
  }
  const data = loft(rings, (z, j) => {
    const k = j < 15 ? j : 29 - j;   // 0 belt ... 14 roof
    if (z > front) return k >= 9 ? 'windshield' : k >= 6 ? 'paint' : 'side';
    if (z < rear) return k >= 9 ? 'back' : 'paint';
    if (k >= 6) return 'roof';
    return Math.abs(z - shape.pillar) < 0.06 ? 'paint' : 'side';
  });
  const probe = (data.names.length / 2 | 0) * 6;
  const out = new THREE.Vector3().fromArray(data.normals, data.index[probe] * 3), at = new THREE.Vector3().fromArray(data.positions, data.index[probe] * 3);
  if (out.dot(new THREE.Vector3(at.x, at.y - 0.2, 0)) < 0) {
    for (let i = 0; i < data.index.length; i += 3) [data.index[i + 1], data.index[i + 2]] = [data.index[i + 2], data.index[i + 1]];
    for (let i = 0; i < data.normals.length; i++) data.normals[i] *= -1;
  }
  const result = {};
  for (const name of ['windshield', 'side', 'back', 'roof', 'paint']) result[name] = part(data, name);
  cache.set(key, result);
  return result;
}

// ---------- materials ----------
let shared;
function materials() {
  if (shared) return shared;
  const std = options => new THREE.MeshStandardMaterial(options);
  const crack = canvasTexture(256, 256, g => {
    g.fillStyle = '#0c1218'; g.fillRect(0, 0, 256, 256);
    const r = random(8);
    for (const [cx, cy] of [[70, 90], [185, 170], [150, 40]]) {
      g.strokeStyle = 'rgba(215,230,240,.75)';
      for (let i = 0; i < 17; i++) {
        let a = i / 17 * 7 + r() * 0.3, x = cx, y = cy;
        g.lineWidth = 0.8 + r(); g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * (10 + r() * 16); y += Math.sin(a) * (10 + r() * 16); g.lineTo(x, y); }
        g.stroke();
      }
      for (const ring of [9, 22, 39]) { g.lineWidth = 0.7; g.beginPath(); for (let a = 0; a <= 7; a += 0.45) { const d = ring * (0.8 + r() * 0.4); g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); } g.stroke(); }
    }
  }, { repeat: true });
  shared = {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1016, metalness: 0.85, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.5, side: THREE.DoubleSide }),
    cracked: new THREE.MeshPhysicalMaterial({ map: crack, metalness: 0.5, roughness: 0.2, side: THREE.DoubleSide }),
    trim: std({ color: 0x121316, roughness: 0.55, metalness: 0.3 }),
    inside: std({ color: 0x0b0b0d, roughness: 1, side: THREE.DoubleSide }),
    chrome: std({ color: 0xdfe3ea, roughness: 0.12, metalness: 1 }),
    alloy: std({ color: 0xc9ccd4, roughness: 0.28, metalness: 0.95 }),
    rimDark: std({ color: 0x2a2d33, roughness: 0.4, metalness: 0.9 }),
    rubber: std({ color: 0x16171a, roughness: 0.93 }),
    disc: std({ color: 0x8b8f96, roughness: 0.5, metalness: 0.9 }),
    caliper: std({ color: 0xc41f14, roughness: 0.4, metalness: 0.4 }),
    seam: new THREE.LineBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0.8 }),
    plate: std({ map: canvasTexture(256, 64, g => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#17408a'; g.fillRect(0, 0, 26, 64); g.fillStyle = '#111'; g.font = 'bold 42px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CB · 2077', 140, 34); }), roughness: 0.4 }),
    police: new THREE.MeshBasicMaterial({ map: canvasTexture(512, 128, g => { g.clearRect(0, 0, 512, 128); g.fillStyle = '#10213f'; g.font = 'italic 900 92px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE', 256, 62); g.fillStyle = '#1f5fd0'; g.fillRect(36, 112, 440, 10); }), transparent: true, toneMapped: true, color: 0x999999 }),
    bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.5, 2.2) }),
  };
  return shared;
}
export const carPaint = (color, metalness = 0.55) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });

// ---------- wheels ----------
const profile = [[0.236, -0.125], [0.285, -0.137], [0.335, -0.128], [0.356, -0.103], [0.361, -0.06], [0.354, -0.052], [0.354, -0.04], [0.362, -0.032], [0.362, 0.032], [0.354, 0.04], [0.354, 0.052], [0.361, 0.06], [0.356, 0.103], [0.335, 0.128], [0.285, 0.137], [0.236, 0.125]];
let wheelGeometry;
function wheels() {
  if (wheelGeometry) return wheelGeometry;
  const tyre = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateZ(Math.PI / 2);
  const flat = tyre.clone(), p = flat.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y >= -0.2) continue;
    const squash = clamp((-0.2 - y) / 0.16);
    p.setY(i, Math.max(y, -0.272 + noise(p.getZ(i) * 30, p.getX(i) * 30) * 0.006));
    p.setX(i, p.getX(i) * (1 + squash * 0.32));
  }
  flat.computeVertexNormals();
  // the face of the rim looks towards +x
  const bright = [], dark = [];
  bright.push(new THREE.TorusGeometry(0.234, 0.017, 8, 40).rotateY(Math.PI / 2).translate(0.108, 0, 0));
  for (let i = 0; i < 5; i++) {
    for (const tilt of [-0.17, 0.17]) {
      const spoke = new RoundedBoxGeometry(0.034, 0.185, 0.034, 1, 0.01).translate(0, 0.135, 0).rotateX(tilt).rotateX(i / 5 * Math.PI * 2);
      bright.push(spoke.translate(0.098, 0, 0));
    }
    bright.push(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6).rotateZ(Math.PI / 2).translate(0.13, Math.cos(i / 5 * 6.283 + 0.6) * 0.045, Math.sin(i / 5 * 6.283 + 0.6) * 0.045));
  }
  bright.push(new THREE.CylinderGeometry(0.068, 0.082, 0.05, 20).rotateZ(-Math.PI / 2).translate(0.102, 0, 0));
  dark.push(new THREE.CylinderGeometry(0.232, 0.232, 0.22, 36, 1, true).rotateZ(Math.PI / 2));
  dark.push(new THREE.CircleGeometry(0.232, 36).rotateY(Math.PI / 2).translate(-0.04, 0, 0));
  const clean = list => mergeGeometries(list.map(g => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
  wheelGeometry = {
    tyre, flat,
    bright: clean(bright), dark: clean(dark),
    disc: new THREE.CylinderGeometry(0.18, 0.18, 0.028, 32).rotateZ(Math.PI / 2).translate(0.035, 0, 0),
    caliper: new RoundedBoxGeometry(0.07, 0.11, 0.17, 2, 0.025).translate(0.045, 0.115, -0.1),
    well: new THREE.CylinderGeometry(ARCH, ARCH, 0.34, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2),
    lip: new THREE.TorusGeometry(ARCH + 0.004, 0.016, 6, 28, Math.PI).rotateY(Math.PI / 2),
  };
  return wheelGeometry;
}

const mesh = (geometry, material, x = 0, y = 0, z = 0, shadow = true) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = shadow; return m; };

/**
 * kind: sport | sedan | suv | compact | muscle | super | pickup. detail false makes a lighter car for traffic.
 * police adds the white doors and roof, the lettering, the light bar and the bull bar.
 */
export function createCarModel(kind, color, { police = false, detail = true } = {}) {
  const M = materials(), W = wheels(), shape = SHAPES[kind];
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const paint = carPaint(color, police ? 0.35 : 0.6);
  const second = police ? carPaint(0xf1f3f5, 0.25) : paint;
  const data = bodyGeometry(kind, detail ? 110 : 48);
  const panels = {}, soft = [], glass = [], lamps = { head: [], tail: [] };

  const add = (geometry, material, parent = body, deform = true) => {
    const m = mesh(geometry, material);
    parent.add(m);
    if (deform) soft.push(m);
    return m;
  };
  if (detail) {
    add(data.shell.geometry, paint);
    for (const name of PANELS) {
      if (!data[name].geometry) continue;   // an estate has no boot lid
      const panel = add(data[name].geometry, name.startsWith('door') ? second : paint);
      if (data[name].seams) { const lines = new THREE.LineSegments(data[name].seams, M.seam); panel.add(lines); soft.push(lines); }
      panel.geometry.computeBoundingBox();
      panels[name] = { mesh: panel, damage: 0, off: false, size: panel.geometry.boundingBox.getSize(new THREE.Vector3()), center: panel.geometry.boundingBox.getCenter(new THREE.Vector3()) };
    }
  } else add(data.whole, paint);

  const cabin = cabinGeometry(kind, detail ? 44 : 20);
  for (const name of ['windshield', 'side', 'back']) if (cabin[name]) glass.push(add(cabin[name], M.glass));
  add(cabin.roof, second);
  add(cabin.paint, paint);

  /** A small part that moves with dents. */
  const piece = (geometry, material, x, y, z, parent = body) => {
    const m = mesh(geometry, material, x, y, z);
    m.userData.home = m.position.clone();
    parent.add(m);
    soft.push(m);
    return m;
  };
  const nose = shape.front + 0.03, tail = shape.rear - 0.03;
  const lensWhite = () => new THREE.MeshStandardMaterial({ color: 0x59636f, emissive: 0xfff2d8, emissiveIntensity: 0.4, roughness: 0.06, metalness: 0.9 });
  const lensRed = () => new THREE.MeshStandardMaterial({ color: 0x5c0a08, emissive: 0xff1608, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const hy = shape.belt(shape.front - 0.18) - 0.02;
    const head = piece(new RoundedBoxGeometry(0.36, 0.08, 0.14, 3, 0.028), lensWhite(), side * 0.55, hy, shape.front - 0.05);
    head.rotation.y = side * 0.26;
    // the two projectors and the strip of day lights inside the lamp
    if (detail) {
      for (const dx of [-0.08, 0.07]) head.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), M.bulb, dx, 0.004, 0.064, false));
      head.add(mesh(new THREE.BoxGeometry(0.3, 0.012, 0.012), M.bulb, 0, -0.03, 0.07, false));
    }
    lamps.head.push({ mesh: head, side, dead: false });
    const back = piece(new RoundedBoxGeometry(0.42, 0.095, 0.08, 3, 0.03), lensRed(), side * 0.55, shape.belt(shape.rear + 0.05) - 0.03, tail - 0.02);
    lamps.tail.push({ mesh: back, side, dead: false });
  }
  if (detail) {
    piece(new RoundedBoxGeometry(0.86, 0.17, 0.08, 3, 0.04), M.trim, 0, shape.bottom(shape.front) + 0.17, nose + 0.01);
    for (let k = -1; k <= 1; k++) piece(new THREE.BoxGeometry(0.8, 0.012, 0.02), M.chrome, 0, shape.bottom(shape.front) + 0.17 + k * 0.045, nose + 0.055);
    piece(new RoundedBoxGeometry(1.45, 0.06, 0.3, 2, 0.02), M.trim, 0, shape.bottom(shape.front) - 0.01, nose - 0.14);
    piece(new RoundedBoxGeometry(1.4, 0.13, 0.22, 2, 0.03), M.trim, 0, shape.bottom(shape.rear) + 0.01, tail + 0.12);
    piece(new THREE.BoxGeometry(1.05, 0.035, 0.03), lamps.tail[0].mesh.material, 0, shape.belt(shape.rear + 0.05) - 0.025, tail - 0.045);
    const plate = new THREE.PlaneGeometry(0.46, 0.115);
    piece(plate, M.plate, 0, shape.bottom(shape.front) + 0.17, nose + 0.075);
    piece(plate, M.plate, 0, shape.belt(shape.rear) - 0.19, tail - 0.056).rotation.y = Math.PI;
    for (const side of [-1, 1]) {
      piece(new THREE.CylinderGeometry(0.062, 0.066, 0.16, 16).rotateX(Math.PI / 2), M.chrome, side * 0.52, shape.bottom(shape.rear) + 0.02, tail);
      piece(new THREE.CircleGeometry(0.048, 16).rotateY(Math.PI), M.inside, side * 0.52, shape.bottom(shape.rear) + 0.02, tail - 0.083);
      piece(new RoundedBoxGeometry(0.09, 0.09, 1.9, 2, 0.03), M.trim, side * 0.875, -0.41, 0.03);
      // mirrors
      const mirror = new THREE.Group();
      mirror.position.set(side * (shape.width(0.72) * 0.9), shape.top(0.7) + 0.08, 0.66);
      const shell = mesh(new RoundedBoxGeometry(0.17, 0.11, 0.2, 3, 0.045), second, side * 0.17, 0.02, -0.02);
      const stalk = mesh(new THREE.BoxGeometry(0.16, 0.03, 0.07), M.trim, side * 0.06, -0.02, 0);
      const face = mesh(new THREE.PlaneGeometry(0.14, 0.08).rotateY(Math.PI), M.chrome, side * 0.17, 0.02, -0.125);
      mirror.add(shell, stalk, face);
      body.add(mirror);
      panels[side > 0 ? 'mirrorL' : 'mirrorR'] = { mesh: mirror, damage: 0, off: false, size: new THREE.Vector3(0.2, 0.12, 0.2), center: mirror.position.clone(), own: true };
      // door handle
      piece(new RoundedBoxGeometry(0.03, 0.035, 0.17, 2, 0.012), M.chrome, side * (shape.width(-0.3) * 0.992), shape.belt(-0.3) - 0.07, -0.35, panels[side > 0 ? 'doorL' : 'doorR'].mesh);
    }
    // what shows when a lid or a door is gone
    add(new THREE.BoxGeometry(1.5, 0.25, 2.1).translate(0, -0.22, -0.25), M.inside, body, false);
    for (const side of [-0.38, 0.38]) add(new RoundedBoxGeometry(0.45, 0.62, 0.18, 2, 0.07).translate(side, 0.0, -0.45), M.inside, body, false);
    add(new THREE.BoxGeometry(1.2, 0.22, 0.85).translate(0, -0.18, 1.45), M.rimDark, body, false);
    add(new RoundedBoxGeometry(0.62, 0.14, 0.55, 2, 0.04).translate(0, -0.05, 1.42), M.alloy, body, false);
    if (kind === 'pickup') for (const side of [-1, 1]) {
      piece(new RoundedBoxGeometry(0.09, 0.26, 1.5, 2, 0.03), second, side * 0.86, shape.top(-1.6) + 0.1, -1.55);
      piece(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 8), M.trim, side * 0.72, shape.top(-0.9) + 0.3, -0.9);
    }
    if ((kind === 'sport' || kind === 'super') && !police) {
      const wing = new THREE.Group();
      wing.position.set(0, shape.top(-1.98) + 0.14, -2.0);
      wing.add(mesh(new RoundedBoxGeometry(1.55, 0.04, 0.3, 2, 0.018), paint), mesh(new THREE.BoxGeometry(0.05, 0.14, 0.1), M.trim, -0.55, -0.08, 0.02), mesh(new THREE.BoxGeometry(0.05, 0.14, 0.1), M.trim, 0.55, -0.08, 0.02));
      for (const side of [-1, 1]) wing.add(mesh(new RoundedBoxGeometry(0.035, 0.11, 0.34, 2, 0.015), M.trim, side * 0.79, 0.01, 0));
      body.add(wing);
      panels.spoiler = { mesh: wing, damage: 0, off: false, size: new THREE.Vector3(1.6, 0.18, 0.34), center: wing.position.clone(), own: true };
    }
  }
  let bar = null;
  if (police) {
    const roof = shape.roof(-0.2) + 0.065;
    piece(new RoundedBoxGeometry(1.2, 0.07, 0.34, 2, 0.025), M.trim, 0, roof - 0.015, -0.2);
    const red = new THREE.MeshBasicMaterial({ color: 0x300000 }), blue = new THREE.MeshBasicMaterial({ color: 0x000a30 });
    piece(new RoundedBoxGeometry(0.46, 0.11, 0.28, 3, 0.045), red, -0.33, roof + 0.07, -0.2);
    piece(new RoundedBoxGeometry(0.46, 0.11, 0.28, 3, 0.045), blue, 0.33, roof + 0.07, -0.2);
    piece(new RoundedBoxGeometry(0.17, 0.09, 0.26, 2, 0.03), M.chrome, 0, roof + 0.06, -0.2);
    bar = { red, blue };
    for (const side of [-1, 1]) {
      const text = piece(new THREE.PlaneGeometry(0.95, 0.24), M.police, side * (shape.width(0.05) + 0.006), shape.belt(0) - 0.2, 0.06, detail ? panels[side > 0 ? 'doorL' : 'doorR'].mesh : body);
      text.rotation.y = side * Math.PI / 2;
      piece(new THREE.CylinderGeometry(0.035, 0.035, 0.46, 8), M.trim, side * 0.4, shape.bottom(shape.front) + 0.17, nose + 0.12);
    }
    for (const y of [0.09, 0.25]) piece(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 8).rotateZ(Math.PI / 2), M.trim, 0, shape.bottom(shape.front) + y, nose + 0.13);
  }

  // wheels and their arches
  const wheelList = WHEELS.map(([x, z]) => {
    const side = Math.sign(x), hub = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group();
    hub.position.set(x, HUB, z);
    const tyre = mesh(W.tyre, M.rubber);
    face.add(mesh(W.bright, police ? M.rimDark : M.alloy), mesh(W.dark, M.rimDark));
    face.rotation.y = side > 0 ? 0 : Math.PI;
    spin.add(face);
    hub.add(tyre, spin);
    if (detail) {
      const brake = new THREE.Group();
      brake.add(mesh(W.disc, M.disc, 0, 0, 0, false), mesh(W.caliper, M.caliper, 0, 0, 0, false));
      brake.rotation.y = side > 0 ? 0 : Math.PI;
      hub.add(brake);
      root.add(mesh(W.well, M.inside, side * 0.74, HUB, z, false));
      add(W.lip.clone(), M.trim, body).position.set(side * (shape.width(z) * 1.022), HUB, z);
    }
    root.add(hub);
    return { hub, spin, tyre, x, z, angle: 0 };
  });

  function own(m) {
    if (!m.userData.own) {
      m.userData.base = m.geometry;
      m.geometry = m.geometry.clone();
      m.userData.own = true;
    }
    return m.geometry;
  }
  const V = new THREE.Vector3();

  return {
    root, body, panels, lamps, shape, kind,
    wheels: wheelList,
    /** Matches the picture to the physics vehicle. */
    follow(vehicle, dt, { brake = 0, lights = true } = {}) {
      const p = vehicle.body.translation(), q = vehicle.body.rotation(), c = vehicle.controller;
      root.position.set(p.x, p.y, p.z);
      root.quaternion.set(q.x, q.y, q.z, q.w);
      wheelList.forEach((wheel, i) => {
        const length = c.wheelSuspensionLength(i);
        wheel.hub.position.y = -0.02 - (length ?? 0.265);
        wheel.hub.rotation.y = c.wheelSteering(i) ?? 0;
        const locked = vehicle.state.handbrake && i > 1;
        if (!locked) wheel.angle += vehicle.state.forward / (vehicle.state.flat[i] ? 0.27 : RADIUS) * dt;
        wheel.spin.rotation.x = wheel.angle;
        const flat = vehicle.state.flat[i];
        wheel.tyre.geometry = flat ? W.flat : W.tyre;
        wheel.spin.scale.setScalar(1);
      });
      this.lights(brake, lights);
    },
    /** For cars without suspension (traffic). */
    roll(speed, dt) { for (const wheel of wheelList) { wheel.angle += speed / RADIUS * dt; wheel.spin.rotation.x = wheel.angle; } },
    lights(brake, on) {
      for (const l of lamps.head) { l.mesh.material.emissiveIntensity = l.dead ? 0 : on ? 0.55 : 0.04; for (const child of l.mesh.children) child.visible = on && !l.dead; }
      for (const l of lamps.tail) l.mesh.material.emissiveIntensity = l.dead ? 0 : brake > 0.1 ? 3.4 : on ? 0.9 : 0.15;
    },
    bar(time, on) {
      if (!bar) return;
      const phase = Math.floor(time * 9) % 4;
      bar.red.color.setRGB(on && phase < 2 ? (phase ? 2 : 6) : 0.12, 0, 0);
      bar.blue.color.setRGB(0, on && phase > 1 ? 0.5 : 0.01, on && phase > 1 ? (phase === 2 ? 7 : 2.5) : 0.15);
    },
    /**
     * Crumples the body. point and direction are in car coordinates, direction points into the car.
     * Returns the names of the panels that have had enough.
     */
    dent(point, direction, depth, radius = 0.95) {
      for (const m of soft) {
        if (!m.parent) continue;
        if (m.userData.home) {
          const d = m.userData.home.distanceTo(point);
          if (d < radius && m.parent === body) { const f = (1 - d / radius) ** 1.5; m.position.addScaledVector(direction, depth * f); m.rotation.x += (hash(d * 997, 1) - 0.5) * f * depth * 1.5; m.rotation.z += (hash(d * 991, 2) - 0.5) * f * depth * 2; }
          continue;
        }
        const g = m.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        V.copy(g.boundingSphere.center).add(m.position);
        if (V.distanceTo(point) > g.boundingSphere.radius + radius) continue;
        const p = own(m).attributes.position, base = m.userData.base.attributes.position;
        for (let i = 0; i < p.count; i++) {
          V.set(p.getX(i), p.getY(i), p.getZ(i)).add(m.position);
          const d = V.distanceTo(point);
          if (d >= radius) continue;
          const f = (1 - d / radius) ** 1.6;
          // crumpled metal: not a smooth bowl but folds
          const fold = 1 + noise(V.x * 9 + V.y * 5, V.z * 9 - V.y * 4) * 0.85;
          V.set(p.getX(i), p.getY(i), p.getZ(i)).addScaledVector(direction, depth * f * fold);
          V.y += noise(V.z * 11, V.x * 11) * depth * f * 0.28;
          // never further than half a metre from where it was
          const dx = V.x - base.getX(i), dy = V.y - base.getY(i), dz = V.z - base.getZ(i), far = Math.hypot(dx, dy, dz);
          if (far > 0.5) V.set(base.getX(i) + dx / far * 0.5, base.getY(i) + dy / far * 0.5, base.getZ(i) + dz / far * 0.5);
          p.setXYZ(i, V.x, V.y, V.z);
        }
        p.needsUpdate = true;
        if (m.isMesh) m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
      }
      const broken = [];
      for (const [name, panel] of Object.entries(panels)) {
        if (panel.off) continue;
        const half = panel.size;
        const dx = Math.max(0, Math.abs(point.x - panel.center.x) - half.x / 2), dy = Math.max(0, Math.abs(point.y - panel.center.y) - half.y / 2), dz = Math.max(0, Math.abs(point.z - panel.center.z) - half.z / 2);
        const d = Math.hypot(dx, dy, dz);
        if (d > radius * 0.6) continue;
        panel.damage += depth * (1 - d / radius);
        const limit = name.startsWith('mirror') ? 0.1 : name === 'spoiler' ? 0.2 : name.endsWith('bumper') ? 0.3 : name === 'hood' ? 0.4 : 0.5;
        if (panel.damage > limit) broken.push(name);
      }
      for (const lamp of [...lamps.head, ...lamps.tail]) if (!lamp.dead && lamp.mesh.userData.home.distanceTo(point) < radius * 0.8 && depth > 0.09) { lamp.dead = true; lamp.mesh.material.color.set(0x1a1d22); lamp.mesh.material.emissive.set(0); }
      return broken;
    },
    crack(which) {
      const m = glass[which ?? Math.floor(Math.random() * glass.length)];
      if (m) m.material = M.cracked;
    },
    /** Takes a panel off the car and returns it as its own object, with size and place, for a loose body. */
    detach(name) {
      const panel = panels[name];
      if (!panel || panel.off) return null;
      panel.off = true;
      const holder = new THREE.Group(), m = panel.mesh;
      root.updateWorldMatrix(true, false);
      holder.position.copy(panel.center).applyMatrix4(root.matrixWorld);
      holder.quaternion.copy(root.quaternion);
      body.remove(m);
      if (panel.own) m.position.set(0, 0, 0); else m.position.copy(panel.center).negate();
      holder.add(m);
      return { object: holder, size: panel.size, name };
    },
    repair() {
      for (const panel of Object.values(panels)) {
        panel.damage = 0;
        if (!panel.off) continue;
        panel.off = false;
        panel.mesh.parent?.parent?.remove(panel.mesh.parent);
        body.add(panel.mesh);
        panel.mesh.position.copy(panel.own ? panel.center : new THREE.Vector3());
        panel.mesh.rotation.set(0, 0, 0);
      }
      for (const m of soft) {
        if (m.userData.home) { m.position.copy(m.userData.home); m.rotation.x = 0; m.rotation.z = 0; }
        if (m.userData.own) { m.geometry.dispose(); m.geometry = m.userData.base; m.userData.own = false; }
      }
      for (const m of glass) m.material = M.glass;
      for (const lamp of lamps.head) { lamp.dead = false; lamp.mesh.material.color.set(0xdfe8f5); lamp.mesh.material.emissive.set(0xfff2d8); }
      for (const lamp of lamps.tail) { lamp.dead = false; lamp.mesh.material.color.set(0x5c0a08); lamp.mesh.material.emissive.set(0xff1608); }
    },
    paint,
    dispose() { for (const m of soft) if (m.userData.own) m.geometry.dispose(); paint.dispose(); },
  };
}

/** A simple whole car for the parked ones, drawn many times at once. */
export function parkedParts() {
  const M = materials(), W = wheels();
  const data = bodyGeometry('sedan', 28), cabin = cabinGeometry('sedan', 14);
  const bare = g => { const n = (g.index ? g.toNonIndexed() : g.clone()); for (const name of Object.keys(n.attributes)) if (!['position', 'normal'].includes(name)) n.deleteAttribute(name); return n; };
  const tyres = [], rims = [];
  // coarse wheels: there are a hundred and fifty of these cars
  for (const [x, z] of WHEELS) {
    tyres.push(bare(new THREE.CylinderGeometry(RADIUS, RADIUS, 0.26, 14).rotateZ(Math.PI / 2)).translate(x, HUB, z));
    rims.push(bare(new THREE.CylinderGeometry(0.22, 0.22, 0.29, 10).rotateZ(Math.PI / 2)).translate(x, HUB, z));
  }
  return [
    { geometry: mergeGeometries([bare(data.whole), bare(cabin.roof), bare(cabin.paint)]), material: carPaint(0xffffff, 0.45), paint: true },
    { geometry: mergeGeometries([bare(cabin.windshield), bare(cabin.side), bare(cabin.back)]), material: M.glass },
    { geometry: mergeGeometries(tyres), material: M.rubber },
    { geometry: mergeGeometries(rims), material: M.alloy },
  ];
}
