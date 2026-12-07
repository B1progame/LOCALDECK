// The map of the island (small round one and big one) and the instruments.
import { BOUNDS, COASTS, DISTRICTS, EDGES, PADS, HEISTS, HIDEOUT, heightAt } from './map.js';
// TEST: Night Pursuit wanted level and navigation
import { objectiveColor } from './wantedObjective.js';

const W = BOUNDS.x1 - BOUNDS.x0, H = BOUNDS.z1 - BOUNDS.z0;

/** The island drawn once, one pixel per metre. North on the map is +z in the world, so both axes are mirrored. */
export function drawIsland(buildings) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const X = x => BOUNDS.x1 - x, Y = z => BOUNDS.z1 - z;
  g.fillStyle = '#10283d'; g.fillRect(0, 0, W, H);
  g.beginPath();
  for (const coast of COASTS) { coast.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.closePath(); }
  g.strokeStyle = '#1c4a63'; g.lineWidth = 34; g.stroke();
  g.strokeStyle = '#8d7c58'; g.lineWidth = 12; g.stroke();
  g.fillStyle = '#2e4130'; g.fill();
  g.save(); g.clip();
  for (let x = BOUNDS.x0; x < BOUNDS.x1; x += 10) for (let z = BOUNDS.z0; z < BOUNDS.z1; z += 10) {
    const h = heightAt(x + 5, z + 5);
    if (h > 5) { g.fillStyle = `rgba(190,180,140,${Math.min(0.42, (h - 5) / 60)})`; g.fillRect(X(x + 10), Y(z + 10), 10, 10); }
  }
  g.restore();
  for (const [, x, z, w, d] of PADS) { g.fillStyle = '#4a4f57'; g.fillRect(X(x + w / 2), Y(z + d / 2), w, d); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.setLineDash([9, 7]); g.strokeStyle = '#a98a5c'; g.lineWidth = 5;
  for (const edge of EDGES) if (edge.dirt) { g.beginPath(); edge.points.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.stroke(); }
  g.setLineDash([]);
  for (const [color, extra] of [['#1d222a', 6], ['#aab3c2', 0]]) {
    g.strokeStyle = color;
    for (const edge of EDGES) {
      if (edge.dirt) continue;
      g.lineWidth = edge.width * 0.82 + extra;
      g.beginPath(); edge.points.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.stroke();
    }
  }
  g.fillStyle = '#6d7684';
  for (const b of buildings) { if (b.kind === 'container') continue; g.fillRect(X(b.x + b.w / 2), Y(b.z + b.d / 2), b.w, b.d); }
  return { canvas, X, Y, toWorld: (px, py) => ({ x: BOUNDS.x1 - px, z: BOUNDS.z1 - py }) };
}

const line = (g, points, X, Y) => { g.beginPath(); points.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.stroke(); };
const dot = (g, x, y, color, r) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

/** state: { x, z, yaw, route, target, cops, helis, heists (which are open), loot, time } */
export function drawMini(g, size, island, state, zoom) {
  const { X, Y } = island;
  g.clearRect(0, 0, size, size);
  g.save();
  g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, 7); g.clip();
  g.fillStyle = '#10283d'; g.fillRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  g.rotate(state.yaw);
  g.scale(zoom, zoom);
  g.translate(-X(state.x), -Y(state.z));
  g.drawImage(island.canvas, 0, 0);
  if (state.route?.length > 1) { g.strokeStyle = objectiveColor(state.target); g.lineWidth = 5 / zoom; g.lineCap = 'round'; g.lineJoin = 'round'; line(g, state.route, X, Y); }
  const clampTo = (x, z) => {
    let px = X(x) - X(state.x), py = Y(z) - Y(state.z);
    const d = Math.hypot(px, py), max = (size / 2 - 9) / zoom;
    if (d > max) { px *= max / d; py *= max / d; }
    return [X(state.x) + px, Y(state.z) + py];
  };
  for (const h of state.heists) if (Math.hypot(h.x - state.x, h.z - state.z) < 420) dot(g, ...clampTo(h.x, h.z), '#ffc21f', 5 / zoom);
  for (const m of state.marks ?? []) dot(g, ...clampTo(m.x, m.z), m.color, 6 / zoom);
  dot(g, ...clampTo(HIDEOUT.x, HIDEOUT.z), '#35e07a', 6 / zoom);
  if (state.target) { const [px, py] = clampTo(state.target.x, state.target.z); g.strokeStyle = '#fff'; g.lineWidth = 2 / zoom; g.beginPath(); g.arc(px, py, 8 / zoom, 0, 7); g.stroke(); }
  for (const cop of state.cops) dot(g, X(cop.x), Y(cop.z), Math.floor(state.time * 5) % 2 ? '#ff3b30' : '#3d8bff', 4.8 / zoom);
  for (const heli of state.helis) { dot(g, ...clampTo(heli.x, heli.z), '#ffffff', 4.5 / zoom); }
  g.restore();
  g.fillStyle = '#fff'; g.strokeStyle = '#10141c'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(size / 2, size / 2 - 11); g.lineTo(size / 2 + 8, size / 2 + 9); g.lineTo(size / 2, size / 2 + 4); g.lineTo(size / 2 - 8, size / 2 + 9); g.closePath(); g.stroke(); g.fill();
}

export function drawBig(canvas, island, state, de) {
  const s = W / 1280;
  const g = canvas.getContext('2d'), { X, Y } = island;
  canvas.width = W; canvas.height = H;
  g.drawImage(island.canvas, 0, 0);
  if (state.route?.length > 1) { g.strokeStyle = objectiveColor(state.target); g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round'; line(g, state.route, X, Y); }
  g.textAlign = 'center';
  g.font = `italic 900 ${Math.round(30 * s)}px system-ui, sans-serif`; g.fillStyle = 'rgba(255,255,255,.4)';
  for (const d of DISTRICTS) g.fillText((de ? d.de : d.en).toUpperCase(), X(d.x), Y(d.z));
  g.font = `700 ${Math.round(17 * s)}px system-ui, sans-serif`;
  const place = (x, z, color, text) => {
    dot(g, X(x), Y(z), color, 9 * s);
    g.lineWidth = 5; g.strokeStyle = 'rgba(8,12,20,.85)'; g.strokeText(text, X(x), Y(z) - 15 * s);
    g.fillStyle = '#fff'; g.fillText(text, X(x), Y(z) - 15 * s);
  };
  for (const m of state.marks ?? []) place(m.x, m.z, m.color, m.name);
  for (const h of HEISTS) if (state.heists.includes(h)) place(h.x, h.z, '#ffc21f', `${de ? h.de : h.en}  $${h.loot / 1000}k`);
  place(HIDEOUT.x, HIDEOUT.z, '#35e07a', de ? 'Werkstatt (Geld sichern)' : 'Garage (bank money)');
  if (state.target) { g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(X(state.target.x), Y(state.target.z), 20, 0, 7); g.stroke(); }
  for (const cop of state.cops) dot(g, X(cop.x), Y(cop.z), '#3d8bff', 8);
  g.save(); g.translate(X(state.x), Y(state.z)); g.rotate(-state.yaw);
  g.fillStyle = '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -20); g.lineTo(13, 15); g.lineTo(0, 7); g.lineTo(-13, 15); g.closePath(); g.stroke(); g.fill();
  g.restore();
}

/** Tachometer ring with speed and gear in the middle. */
export function drawDash(g, w, h, { rpm, speed, gear, boost, manual }) {
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2 + 8, r = Math.min(w, h) / 2 - 12, from = Math.PI * 0.75, span = Math.PI * 1.5;
  g.fillStyle = 'rgba(9,13,22,.66)'; g.beginPath(); g.arc(cx, cy, r + 10, 0, 7); g.fill();
  g.lineCap = 'butt';
  g.lineWidth = 9; g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(cx, cy, r, from, from + span); g.stroke();
  g.strokeStyle = 'rgba(255,64,48,.55)'; g.beginPath(); g.arc(cx, cy, r, from + span * 0.855, from + span); g.stroke();
  const level = Math.min(1, rpm / 7600);
  g.strokeStyle = level > 0.855 ? '#ff4030' : '#7fd8ff'; g.beginPath(); g.arc(cx, cy, r, from, from + span * level); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0; k <= 7; k++) {
    const a = from + span * (k * 1000 / 7600), s = Math.sin(a), c = Math.cos(a);
    g.fillRect(cx + c * (r - 10) - 1, cy + s * (r - 10) - 1, 2, 2);
    g.fillText(k, cx + c * (r - 20), cy + s * (r - 20));
  }
  g.fillStyle = '#fff'; g.font = 'italic 800 38px system-ui, sans-serif'; g.fillText(Math.round(speed), cx, cy - 4);
  g.font = '700 10px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText('KM/H', cx, cy + 20);
  g.font = '800 18px system-ui, sans-serif'; g.fillStyle = '#ffbf2f'; g.fillText(gear, cx, cy + 40);
  if (manual) { g.font = '700 9px system-ui, sans-serif'; g.fillText('MANUAL', cx, cy + 54); }
  g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(cx, cy, r + 7, Math.PI * 0.25, Math.PI * 0.75); g.stroke();
  g.strokeStyle = '#35c9ff'; g.beginPath(); g.arc(cx, cy, r + 7, Math.PI * 0.75 - Math.PI * 0.5 * boost, Math.PI * 0.75); g.stroke();
}

/** The car from above: which parts are crumpled, which tyres are flat, how the engine is doing. */
export function drawCar(g, w, h, { zones, flat, health, de }) {
  g.clearRect(0, 0, w, h);
  const color = damage => damage > 0.6 ? '#ff3b30' : damage > 0.3 ? '#ff9d2e' : damage > 0.08 ? '#ffd84a' : '#cfd8e6';
  const cx = w / 2;
  g.lineWidth = 7; g.lineCap = 'round';
  const stroke = (points, damage) => { g.strokeStyle = color(damage); g.beginPath(); points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
  stroke([[cx - 24, 18], [cx - 14, 10], [cx + 14, 10], [cx + 24, 18]], zones.front);
  stroke([[cx - 24, 92], [cx - 14, 99], [cx + 14, 99], [cx + 24, 92]], zones.rear);
  stroke([[cx - 27, 30], [cx - 27, 80]], zones.left);
  stroke([[cx + 27, 30], [cx + 27, 80]], zones.right);
  g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.roundRect(cx - 17, 40, 34, 32, 7); g.fill();
  [[-39, 28], [33, 28], [-39, 72], [33, 72]].forEach(([x, y], i) => {
    g.fillStyle = flat[i] ? '#ff3b30' : '#8d97a8';
    g.beginPath(); g.roundRect(cx + x, flat[i] ? y + 4 : y, flat[i] ? 8 : 6, flat[i] ? 12 : 18, 3); g.fill();
  });
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 10px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,.65)'; g.fillText(de ? 'MOTOR' : 'ENGINE', cx, h - 24);
  g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(cx - 34, h - 14, 68, 7);
  g.fillStyle = health > 55 ? '#4ade80' : health > 25 ? '#ffb02e' : '#ff3b30'; g.fillRect(cx - 34, h - 14, 68 * Math.max(0, health) / 100, 7);
}
