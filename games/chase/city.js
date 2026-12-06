// The night city: an endless grid of streets. Every block is built from its own seed, so it looks the same again.
import * as THREE from 'three';
import { clamp, noise, random, paint, soft } from '../shared/util.js';

export const BLOCK = 80;
export const ROAD = 8;   // half of the road width
const WALK = 12;         // where the sidewalk ends

const glowColors = ['#ffd9a0', '#ffc977', '#bfe0ff', '#fff2d0', '#9fd8ff'];

/** A wall of windows, and the same picture with only the lit windows for the glow. */
function facade(seed, wall, frame, columns, rows, lit) {
  const r = random(seed), spots = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) spots.push([i, j, r() < lit ? glowColors[Math.floor(r() * glowColors.length)] : null, r()]);
  const w = 256 / columns, h = 256 / rows;
  const draw = glow => g => {
    g.fillStyle = glow ? '#000' : wall; g.fillRect(0, 0, 256, 256);
    if (!glow) {
      const n = random(seed + 1);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${n() > 0.5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(n() * 256, n() * 256, 3, 3); }
      for (let j = 0; j < rows; j++) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, j * h + h - 4, 256, 4); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, j * h, 256, 2); }
    }
    for (const [i, j, color, blind] of spots) {
      const x = i * w + w * 0.18, y = j * h + h * 0.2, ww = w * 0.64, wh = h * 0.6;
      if (!glow) { g.fillStyle = frame; g.fillRect(x - 2, y - 2, ww + 4, wh + 4); g.fillStyle = '#141c2e'; g.fillRect(x, y, ww, wh); }
      if (color) {
        g.fillStyle = color; g.globalAlpha = 0.55 + blind * 0.45; g.fillRect(x, y, ww, wh);
        g.globalAlpha = 0.45; g.fillStyle = '#000'; g.fillRect(x, y, ww, wh * blind * 0.6); g.globalAlpha = 1;
      } else if (!glow) { g.fillStyle = 'rgba(120,160,220,.18)'; g.fillRect(x, y, ww, wh * 0.4); }
      if (!glow) { g.fillStyle = frame; g.fillRect(x + ww / 2 - 1, y, 2, wh); }
    }
  };
  const map = paint(256, 256, draw(false), { repeat: true }), glow = paint(256, 256, draw(true), { repeat: true });
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.75, metalness: 0.1 });
}

function storefront(seed) {
  const draw = glow => g => {
    const r = random(seed);
    g.fillStyle = glow ? '#000' : '#20222c'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 3; i++) {
      const x = 8 + i * 84, color = ['#ffcf87', '#8fe3ff', '#ff9ec4', '#d7ffb0'][Math.floor(r() * 4)];
      const light = g.createLinearGradient(0, 30, 0, 118);
      light.addColorStop(0, color); light.addColorStop(1, '#3a2d28');
      g.fillStyle = light; g.globalAlpha = glow ? 0.75 : 1; g.fillRect(x, 28, 72, 92); g.globalAlpha = 1;
      g.fillStyle = '#10121a'; for (let k = 0; k < 6; k++) g.fillRect(x + 4 + k * 11 + r() * 4, 80 + r() * 20, 7, 40);
      g.fillRect(x + 34, 28, 4, 92); g.fillRect(x, 54, 72, 3);
    }
  };
  const map = paint(256, 128, draw(false), { repeat: true }), glow = paint(256, 128, draw(true), { repeat: true });
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.4 });
}

function groundTexture(kind) {
  const S = 1024 / BLOCK;
  const road = (g, x, z, w, h) => g.fillRect(x * S, z * S, w * S, h * S);
  const draw = rough => g => {
    const r = random(kind.length * 31 + 7);
    const fill = (color, roughness) => { g.fillStyle = rough ? roughness : color; };
    fill('#1b1e27', '#4a4a4a'); g.fillRect(0, 0, 1024, 1024);
    // sidewalks
    fill('#444854', '#a8a8a8'); road(g, ROAD, ROAD, BLOCK - 2 * ROAD, BLOCK - 2 * ROAD);
    if (!rough) {
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.5;
      for (let v = ROAD; v <= BLOCK - ROAD; v += 2) { g.beginPath(); g.moveTo(v * S, ROAD * S); g.lineTo(v * S, (BLOCK - ROAD) * S); g.moveTo(ROAD * S, v * S); g.lineTo((BLOCK - ROAD) * S, v * S); g.stroke(); }
    }
    // inside the block
    fill(kind === 'city' ? '#2b2e38' : '#1f3a2a', kind === 'city' ? '#909090' : '#e0e0e0'); road(g, WALK, WALK, BLOCK - 2 * WALK, BLOCK - 2 * WALK);
    if (kind === 'park') { fill('#4b4a50', '#999999'); road(g, 36, WALK, 8, BLOCK - 2 * WALK); road(g, WALK, 36, BLOCK - 2 * WALK, 8); g.beginPath(); g.arc(512, 512, 13 * S, 0, 7); g.fill(); }
    // curbs
    if (!rough) { g.strokeStyle = '#8d93a3'; g.lineWidth = 4; g.strokeRect(ROAD * S, ROAD * S, (BLOCK - 2 * ROAD) * S, (BLOCK - 2 * ROAD) * S); }
    // grain and puddles
    for (let i = 0; i < (rough ? 0 : 5200); i++) { g.fillStyle = `rgba(${r() > 0.5 ? '210,220,255' : '0,0,0'},.07)`; g.fillRect(r() * 1024, r() * 1024, 2 + r() * 2, 2 + r() * 2); }
    if (rough) for (let i = 0; i < 46; i++) {
      const along = r() * 1024, across = r() * ROAD * S * 0.9, side = Math.floor(r() * 4);
      const x = side === 0 ? across : side === 1 ? 1024 - across : along, y = side === 2 ? across : side === 3 ? 1024 - across : along;
      const radius = 12 + r() * 40, wet = g.createRadialGradient(x, y, 0, x, y, radius);
      wet.addColorStop(0, 'rgba(0,0,0,.95)'); wet.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = wet; g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    if (rough) return;
    // markings: each tile holds half of every road around it
    g.fillStyle = '#e0a82e';
    for (const edge of [0, BLOCK - 0.16]) { road(g, edge, WALK, 0.16, BLOCK - 2 * WALK); road(g, WALK, edge, BLOCK - 2 * WALK, 0.16); }
    g.fillStyle = 'rgba(225,230,245,.75)';
    for (let v = WALK + 1; v < BLOCK - WALK - 3; v += 7) for (const edge of [4, BLOCK - 4]) { road(g, edge - 0.08, v, 0.16, 3); road(g, v, edge - 0.08, 3, 0.16); }
    for (let k = 0.7; k < ROAD - 0.5; k += 1.5) for (const [a, b] of [[k, ROAD + 0.6], [k, BLOCK - ROAD - 3.6], [BLOCK - k - 0.8, ROAD + 0.6], [BLOCK - k - 0.8, BLOCK - ROAD - 3.6]]) { road(g, a, b, 0.8, 3); road(g, b, a, 3, 0.8); }
  };
  const map = paint(1024, 1024, draw(false)), rough = paint(1024, 1024, draw(true));
  rough.colorSpace = THREE.NoColorSpace;
  map.anisotropy = rough.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0.15, envMapIntensity: 1.3 });
}

function neon(text, color) {
  const map = paint(512, 128, g => {
    g.font = '900 78px system-ui, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 26; g.strokeStyle = color; g.lineWidth = 7;
    g.strokeRect(14, 14, 484, 100);
    g.fillStyle = color; g.fillText(text, 256, 68);
    g.shadowBlur = 6; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(text, 256, 68);
  });
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: new THREE.Color(1.7, 1.7, 1.7) });
}

/** Collects boxes and planes per material, so that one block is only a few draw calls. */
function builder() {
  const parts = new Map();
  const add = (material, geometry) => {
    let list = parts.get(material);
    if (!list) parts.set(material, list = { p: [], n: [], u: [] });
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    list.p.push(g.attributes.position.array); list.n.push(g.attributes.normal.array); list.u.push(g.attributes.uv.array);
  };
  const join = arrays => { const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0)); let at = 0; for (const a of arrays) { out.set(a, at); at += a.length; } return out; };
  return {
    add,
    /** A box standing on y. `tile` is how many metres one picture covers. */
    box(material, w, h, d, x, y, z, tile) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (tile) {
        const uv = g.attributes.uv, sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let i = 0; i < 24; i++) { const [su, sv] = sizes[i >> 2]; uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(su / tile[0])), uv.getY(i) * Math.max(1, Math.round(sv / tile[1]))); }
      }
      add(material, g.translate(x, y + h / 2, z));
    },
    meshes(group, shadows) {
      for (const [material, list] of parts) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(join(list.p), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(join(list.n), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(join(list.u), 2));
        const mesh = new THREE.Mesh(g, material);
        mesh.castShadow = shadows(material); mesh.receiveShadow = !material.transparent;
        group.add(mesh);
      }
    },
  };
}

export function createCity(scene, { detail = 1 } = {}) {
  const std = (color, roughness = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const facades = [
    facade(11, '#2c3350', '#0f1424', 4, 4, 0.42), facade(23, '#4a3030', '#1c1214', 4, 4, 0.3),
    facade(37, '#1f3342', '#0a141c', 6, 4, 0.5), facade(41, '#3d3a44', '#17151b', 3, 4, 0.34), facade(59, '#55473a', '#211b15', 4, 4, 0.38),
  ];
  const homes = [facade(71, '#8a7b6a', '#e9e2d4', 3, 2, 0.5), facade(73, '#5d6d7c', '#e4e9ef', 3, 2, 0.45), facade(79, '#7c5750', '#f0ddd6', 3, 2, 0.55)];
  const shops = [storefront(5), storefront(9), storefront(13)];
  const signs = [['DINER', '#ff4fa3'], ['HOTEL', '#4fd6ff'], ['PIZZA', '#ffb02e'], ['BAR 24', '#9b7bff'], ['RAMEN', '#ff5a47'], ['KINO', '#4dff9e'], ['MOTEL', '#ff7ae6'], ['GARAGE', '#ffe14d']].map(([t, c]) => neon(t, c));
  const grounds = { city: groundTexture('city'), green: groundTexture('green'), park: groundTexture('park') };
  const roof = std(0x1b1e28, 0.9), trim = std(0x6c7284, 0.6), tiles = [std(0x5a2a26, 0.8), std(0x262c3a, 0.75), std(0x3d2a22, 0.85)];
  const pole = std(0x2a2f3a, 0.4, { metalness: 0.7 }), bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 1.9) });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.15, 0.1) });
  const bark = std(0x3a281c), leaves = [std(0x1d4a32, 0.9, { flatShading: true }), std(0x285a35, 0.9, { flatShading: true })];
  const white = std(0xd9dde6, 0.5), hedge = std(0x1e4030, 0.95), water = std(0x1a3c66, 0.05, { metalness: 0.6 });
  const awnings = [std(0xb8283c), std(0x1f6f8b), std(0xc8861c), std(0x3f7d46)];
  const canopy = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 2.6) }), pumpRed = std(0xd9312e, 0.35, { metalness: 0.3 });
  const poolTexture = soft('255,186,110');
  const pool = new THREE.MeshBasicMaterial({ map: poolTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.34, polygonOffset: true, polygonOffsetFactor: -2, fog: true });
  const halo = new THREE.PointsMaterial({ map: poolTexture, size: 3.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
  const shadowless = new Set([bulb, red, pool, canopy, water, ...signs]);
  const plane = new THREE.PlaneGeometry(BLOCK, BLOCK).rotateX(-Math.PI / 2);
  const chunks = new Map();

  const kindOf = (i, j) => {
    const r = random((i * 92821) ^ (j * 68917) ^ 1234)();
    if (i === 0 && j === 0) return 'gas';
    const downtown = noise(i * 0.31 + 4, j * 0.31);
    if (r < 0.1) return 'park';
    if (r < 0.16) return 'gas';
    if (downtown > 0.12) return r < 0.7 ? 'towers' : 'shops';
    if (downtown < -0.18) return 'homes';
    return r < 0.55 ? 'shops' : r < 0.8 ? 'homes' : 'towers';
  };

  function build(i, j) {
    const group = new THREE.Group(), walls = [], posts = [], b = builder(), glows = [];
    const r = random((i * 73856093) ^ (j * 19349663) ^ 99);
    const x0 = i * BLOCK, z0 = j * BLOCK, kind = kindOf(i, j);
    const floor = new THREE.Mesh(plane, grounds[kind === 'park' ? 'park' : kind === 'homes' ? 'green' : 'city']);
    floor.position.set(x0 + BLOCK / 2, 0, z0 + BLOCK / 2); floor.receiveShadow = true; group.add(floor);
    const wall = (x, z, w, d) => walls.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);

    const sign = (x, y, z, turn, w = 7) => b.add(signs[Math.floor(r() * signs.length)], new THREE.PlaneGeometry(w, w / 4).rotateY(turn).translate(x, y, z));
    const tree = (x, z, size = 1) => {
      b.add(bark, new THREE.CylinderGeometry(0.22 * size, 0.32 * size, 2.4 * size, 6).translate(x, 1.2 * size, z));
      const crown = new THREE.IcosahedronGeometry(1.8 * size, 0).rotateY(r() * 6).translate(x, 3.4 * size, z);
      b.add(leaves[r() > 0.5 ? 1 : 0], crown);
      b.add(leaves[0], new THREE.IcosahedronGeometry(1.1 * size, 0).translate(x + 0.5 * size, 4.6 * size, z - 0.3 * size));
      posts.push([x, z, 0.45 * size]);
    };
    const tower = (x, z, w, d, h, shopfront) => {
      const material = facades[Math.floor(r() * facades.length)];
      const base = shopfront ? 4.2 : 0;
      b.box(material, w, h - base, d, x, base, z, [12, 12]);
      if (shopfront) {
        b.box(shops[Math.floor(r() * shops.length)], w + 0.3, base, d + 0.3, x, 0, z, [12, 4.2]);
        const awning = awnings[Math.floor(r() * awnings.length)];
        b.box(awning, w + 1.4, 0.18, d + 1.4, x, base - 0.5, z);
        // a sign towards each street the building touches
        if (r() < 0.8) sign(x, base + 1.2, z - d / 2 - 0.25, Math.PI, Math.min(9, w - 1));
        if (r() < 0.8) sign(x, base + 1.2, z + d / 2 + 0.25, 0, Math.min(9, w - 1));
        if (r() < 0.6) sign(x - w / 2 - 0.25, base + 1.2, z, -Math.PI / 2, Math.min(9, d - 1));
        if (r() < 0.6) sign(x + w / 2 + 0.25, base + 1.2, z, Math.PI / 2, Math.min(9, d - 1));
      }
      b.box(roof, w + 0.5, 0.7, d + 0.5, x, h, z);
      for (let k = 0; k < 3; k++) b.box(trim, 1.2 + r() * 2.5, 0.8 + r() * 1.4, 1.2 + r() * 2.5, x + (r() - 0.5) * (w - 4), h + 0.7, z + (r() - 0.5) * (d - 4));
      if (h > 34) { b.add(pole, new THREE.CylinderGeometry(0.12, 0.2, 7, 5).translate(x, h + 4, z)); b.add(red, new THREE.SphereGeometry(0.32, 6, 4).translate(x, h + 7.7, z)); }
      wall(x, z, w + 0.4, d + 0.4);
    };

    if (kind === 'towers' || kind === 'shops') {
      const tall = kind === 'towers';
      // four buildings with alleys between them, wide enough for a car
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const w = 21 + r() * 4, d = 21 + r() * 4;
        const x = x0 + (u ? BLOCK - WALK - 1 - w / 2 : WALK + 1 + w / 2), z = z0 + (v ? BLOCK - WALK - 1 - d / 2 : WALK + 1 + d / 2);
        if (r() < 0.08) { for (let k = 0; k < 4; k++) tree(x + (r() - 0.5) * 14, z + (r() - 0.5) * 14); continue; }
        tower(x, z, w, d, tall ? 24 + r() * r() * 44 : 11 + r() * 9, !tall || r() < 0.4);
      }
    } else if (kind === 'homes') {
      for (const [u, v] of [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2], [0, 1], [2, 1]]) {
        const x = x0 + 20 + u * 20 + (r() - 0.5) * 3, z = z0 + 20 + v * 20 + (r() - 0.5) * 3;
        const w = 9 + r() * 3, d = 8 + r() * 3, h = 4.6 + r() * 2.2, turn = v === 1 ? Math.PI / 2 : 0;
        const [ww, dd] = turn ? [d, w] : [w, d];
        b.box(homes[Math.floor(r() * homes.length)], ww, h, dd, x, 0, z, [9, 6]);
        const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.6, 0), new THREE.Vector2(d / 2 + 0.6, 0), new THREE.Vector2(0, 2.8)]);
        const prism = new THREE.ExtrudeGeometry(shape, { depth: w + 0.8, bevelEnabled: false }).translate(0, 0, -(w + 0.8) / 2);
        b.add(tiles[Math.floor(r() * tiles.length)], prism.rotateY(turn ? 0 : Math.PI / 2).translate(x, h, z));
        b.box(trim, 0.7, 1.8, 0.7, x + ww * 0.2, h + 0.8, z + dd * 0.1);
        b.add(bulb, new THREE.SphereGeometry(0.13, 5, 4).translate(x + ww / 2 + 0.1, 2.6, z));
        wall(x, z, ww, dd);
        if (r() < 0.7) tree(x + (r() > 0.5 ? 8.4 : -8.4), z + (r() - 0.5) * 6, 0.7 + r() * 0.3);
      }
      for (let v = 15; v <= 65; v += 5) if (Math.abs(v - 40) > 7) { b.box(hedge, 4, 1, 0.9, x0 + v, 0, z0 + 13); b.box(hedge, 4, 1, 0.9, x0 + v, 0, z0 + 67); }
    } else if (kind === 'park') {
      for (let k = 0; k < 26 * detail; k++) {
        const x = x0 + 15 + r() * 50, z = z0 + 15 + r() * 50;
        if (Math.abs(x - x0 - 40) > 7 && Math.abs(z - z0 - 40) > 7) tree(x, z, 0.8 + r() * 0.7);
      }
      b.add(white, new THREE.CylinderGeometry(5, 5.4, 0.9, 16).translate(x0 + 40, 0.45, z0 + 40));
      b.add(water, new THREE.CircleGeometry(4.5, 24).rotateX(-Math.PI / 2).translate(x0 + 40, 0.92, z0 + 40));
      b.add(white, new THREE.CylinderGeometry(0.5, 0.8, 3, 8).translate(x0 + 40, 2.2, z0 + 40));
      posts.push([x0 + 40, z0 + 40, 5.4]);
      glows.push(x0 + 40, 4, z0 + 40);
    } else {
      // gas station with a bright canopy and a shop behind it
      b.box(white, 26, 0.8, 16, x0 + 40, 5.6, z0 + 32);
      b.add(canopy, new THREE.PlaneGeometry(24, 14).rotateX(Math.PI / 2).translate(x0 + 40, 5.58, z0 + 32));
      b.box(pumpRed, 26.2, 0.3, 16.2, x0 + 40, 5.9, z0 + 32);
      for (const dx of [-8, 8]) {
        b.box(white, 0.5, 5.6, 0.5, x0 + 40 + dx, 0, z0 + 32); posts.push([x0 + 40 + dx, z0 + 32, 0.45]);
        for (const dz of [-3.4, 3.4]) { b.box(pumpRed, 0.9, 1.9, 0.6, x0 + 40 + dx, 0, z0 + 32 + dz); b.box(canopy, 0.5, 0.3, 0.64, x0 + 40 + dx, 1.4, z0 + 32 + dz); wall(x0 + 40 + dx, z0 + 32 + dz, 0.9, 0.6); }
      }
      tower(x0 + 40, z0 + 56, 30, 12, 6.5, true);
      sign(x0 + 40, 7.4, z0 + 24, Math.PI, 10);
      b.box(pole, 0.3, 11, 0.3, x0 + 62, 0, z0 + 18); posts.push([x0 + 62, z0 + 18, 0.3]);
      sign(x0 + 62, 12, z0 + 18, Math.PI, 8); sign(x0 + 62, 12, z0 + 18.05, 0, 8);
      for (let k = 0; k < 3; k++) tree(x0 + 17, z0 + 20 + k * 18, 0.9);
    }

    // street lamps on all four sides
    for (let v = 22; v <= 60; v += 18) for (const [x, z, dx, dz] of [[ROAD + 0.9, v, -1, 0], [BLOCK - ROAD - 0.9, v, 1, 0], [v, ROAD + 0.9, 0, -1], [v, BLOCK - ROAD - 0.9, 0, 1]]) {
      const px = x0 + x, pz = z0 + z, hx = px + dx * 1.9, hz = pz + dz * 1.9;
      b.add(pole, new THREE.CylinderGeometry(0.1, 0.16, 6.4, 6).translate(px, 3.2, pz));
      b.box(pole, dx ? 2.1 : 0.14, 0.14, dz ? 2.1 : 0.14, px + dx, 6.3, pz + dz);
      b.box(bulb, 0.5, 0.14, 0.5, hx, 6.16, hz);
      b.add(pool, new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(hx + dx * 0.6, 0.03, hz + dz * 0.6));
      glows.push(hx, 6.15, hz);
      posts.push([px, pz, 0.22]);
    }
    b.meshes(group, material => !shadowless.has(material));
    const points = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glows, 3)), halo);
    group.add(points);
    scene.add(group);
    return { group, walls, posts, kind };
  }

  const key = (i, j) => `${i},${j}`;
  const chunkAt = (x, z) => chunks.get(key(Math.floor(x / BLOCK), Math.floor(z / BLOCK)));
  return {
    kindOf,
    /** Builds the blocks around a point. `budget` limits the work per frame. */
    update(x, z, budget = 1) {
      const ci = Math.floor(x / BLOCK), cj = Math.floor(z / BLOCK), far = detail > 0.8 ? 3 : 2;
      const wanted = [];
      for (let a = -far; a <= far; a++) for (let b = -far; b <= far; b++) wanted.push([ci + a, cj + b, Math.hypot(a, b)]);
      wanted.sort((p, q) => p[2] - q[2]);
      for (const [a, b] of wanted) if (budget > 0 && !chunks.has(key(a, b))) { chunks.set(key(a, b), build(a, b)); budget--; }
      for (const [name, chunk] of chunks) {
        const [a, b] = name.split(',').map(Number);
        if (Math.abs(a - ci) > far + 1 || Math.abs(b - cj) > far + 1) {
          scene.remove(chunk.group);
          chunk.group.traverse(o => { if (o.geometry && o.geometry !== plane) o.geometry.dispose(); });
          chunks.delete(name);
        }
      }
      return wanted.every(([a, b]) => chunks.has(key(a, b)));
    },
    chunkAt,
    /** Is there a building at this point? */
    solid(x, z, margin = 0) {
      const chunk = chunkAt(x, z);
      return Boolean(chunk) && chunk.walls.some(w => x > w[0] - margin && x < w[2] + margin && z > w[1] - margin && z < w[3] + margin);
    },
    /** Can one point see the other past the buildings? */
    sees(ax, az, bx, bz) {
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
      for (let s = 1; s < steps; s++) if (this.solid(ax + (bx - ax) * s / steps, az + (bz - az) * s / steps, 1)) return false;
      return true;
    },
  };
}
