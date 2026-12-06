import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), u), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v) * 2 - 1;
}
export const fbm = (x, y) => noise(x, y) * 0.62 + noise(x * 2.1 + 5.2, y * 2.1 + 1.3) * 0.26 + noise(x * 4.3 + 9.1, y * 4.3 + 4.7) * 0.12;

/** A texture painted on a canvas. */
export function paint(width, height, draw, { repeat = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
export const soft = (color = '255,255,255') => paint(64, 64, g => {
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, `rgba(${color},1)`); gradient.addColorStop(0.5, `rgba(${color},.5)`); gradient.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gradient; g.fillRect(0, 0, 64, 64);
});

/** Joins geometries into one, each in its own colour (vertex colours, flat shaded). */
export function merge(list) {
  const positions = [], colors = [], color = new THREE.Color();
  for (const [geometry, hex] of list) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    color.set(hex);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { positions.push(p.getX(i), p.getY(i), p.getZ(i)); colors.push(color.r, color.g, color.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  out.computeVertexNormals();
  return out;
}

/** A pool of round particles. */
export function particles(count, { size = 0.5, color = '255,255,255', additive = false, gravity = -4, drag = 1.5 } = {}) {
  const positions = new Float32Array(count * 3).fill(-9999), velocity = new Float32Array(count * 3), life = new Float32Array(count), colors = new Float32Array(count * 3).fill(1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({ size, map: soft(color), transparent: true, depthWrite: false, vertexColors: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: 0.85 });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  let next = 0;
  const tint = new THREE.Color();
  return {
    points,
    emit(x, y, z, vx, vy, vz, seconds = 1, hex = 0xffffff) {
      const i = next; next = (next + 1) % count;
      positions.set([x, y, z], i * 3); velocity.set([vx, vy, vz], i * 3); life[i] = seconds;
      tint.set(hex); colors.set([tint.r, tint.g, tint.b], i * 3);
    },
    update(dt) {
      const slow = Math.exp(-drag * dt);
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { positions[i * 3 + 1] = -9999; continue; }
        velocity[i * 3] *= slow; velocity[i * 3 + 2] *= slow; velocity[i * 3 + 1] = velocity[i * 3 + 1] * slow + gravity * dt;
        for (let a = 0; a < 3; a++) positions[i * 3 + a] += velocity[i * 3 + a] * dt;
      }
      geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true;
    },
  };
}
