// The world: Cobalt Island, the Neon City next to it and Sunset Beach in the north, joined by causeways.
// Coast, streets, lots and places are laid out by hand here, so it is the same map every time.
// No graphics in here: heights, roads and routes only.
import { clamp, lerp, smooth, noise, random } from '../shared/util.js';

export const BOUNDS = { x0: -640, x1: 1640, z0: -540, z1: 1140 };
export const CELL = 5;

export const COAST = [
  [-535, -335], [-430, -425], [-250, -455], [-90, -450], [100, -468], [290, -430], [440, -325], [545, -200], [585, 30],
  [548, 195], [500, 315], [385, 385], [235, 432], [10, 448], [-190, 432], [-365, 440], [-482, 345], [-560, 205], [-578, 0], [-572, -195],
];
const NEON = [[772, -285], [850, -395], [1100, -425], [1360, -400], [1500, -330], [1570, -90], [1575, 130], [1495, 345], [1350, 405], [1060, 420], [850, 385], [775, 260], [750, 40]];
const SUNSET = [[-505, 700], [-390, 635], [-170, 620], [60, 628], [300, 640], [480, 710], [520, 860], [430, 1000], [230, 1078], [-60, 1100], [-300, 1068], [-460, 960], [-540, 830]];
export const COASTS = [COAST, NEON, SUNSET];
export const DISTRICTS = [
  { de: 'Cobalt Island', en: 'Cobalt Island', x: 0, z: 150 },
  { de: 'Neon City', en: 'Neon City', x: 1140, z: 60 },
  { de: 'Sunset Beach', en: 'Sunset Beach', x: 0, z: 910 },
];
export const district = (x, z) => x > 700 ? 'neon' : z > 540 ? 'sunset' : 'cobalt';
const HILLS = [[-262, 228, 185, 30], [-455, 55, 95, 9], [95, 305, 105, 8], [-420, -210, 100, 6], [-390, 880, 130, 22], [330, 880, 110, 11], [1480, 250, 90, 9]];

const N = {};
const node = (name, x, z) => (N[name] = { name, x, z, links: [], signal: /^[gn]/.test(name) });
const XS = [-120, 0, 120, 240], ZS = [-160, -40, 80];
XS.forEach((x, i) => ZS.forEach((z, j) => node(`g${i}${j}`, x, z)));
for (const [name, x, z] of [
  ['r1', -452, -292], ['r2', -212, -388], ['r3', 60, -402], ['r4', 322, -345], ['r5', 468, -185], ['r6', 502, 42],
  ['r7', 434, 252], ['r8', 212, 362], ['r9', -58, 388], ['r10', -318, 378], ['r11', -482, 198], ['r12', -502, -72],
  ['s1', -312, -72], ['s2', -312, -232], ['s3', -204, -232], ['s4', -204, -72], ['s5', -258, -72], ['s6', -312, -127],
  ['d1', 362, -40], ['d2', 372, -190], ['a1', 262, 202], ['a2', 404, 172],
  ['h0', -262, 62], ['h1', -382, 168], ['h2', -318, 282], ['h3', -178, 262], ['h4', -252, 196],
]) node(name, x, z);
export const NX = [900, 1020, 1140, 1260, 1380], NZ = [-240, -120, 0, 120, 240];
NX.forEach((x, i) => NZ.forEach((z, j) => node(`n${i}${j}`, x, z)));
for (const [name, x, z] of [
  ['q1', 842, -326], ['q2', 1140, -358], ['q3', 1448, -322], ['q4', 1508, 6], ['q5', 1442, 320], ['q6', 1140, 352], ['q7', 842, 322],
]) node(name, x, z);
export const TX = [-240, -120, 0, 120, 240], TZ = [720, 830];
TX.forEach((x, i) => TZ.forEach((z, j) => node(`t${i}${j}`, x, z)));
for (const [name, x, z] of [
  ['o1', -420, 742], ['o2', -430, 900], ['o3', -270, 1000], ['o4', 0, 1016], ['o5', 270, 975], ['o6', 430, 830], ['o7', 400, 724],
]) node(name, x, z);

/** [from, to, width, ...points the road bends through] */
const ROADS = [
  ...[0, 1, 2].flatMap(j => [0, 1, 2].map(i => [`g${i}${j}`, `g${i + 1}${j}`, 16])),
  ...[0, 1, 2, 3].flatMap(i => [0, 1].map(j => [`g${i}${j}`, `g${i}${j + 1}`, 16])),
  ['r1', 'r2', 14, [-380, -368], [-300, -396]], ['r2', 'r3', 14, [-90, -392], [-20, -408]], ['r3', 'r4', 14, [190, -402]],
  ['r4', 'r5', 14, [412, -282]], ['r5', 'r6', 14, [512, -78]], ['r6', 'r7', 14, [494, 160]], ['r7', 'r8', 14, [382, 328], [295, 352]],
  ['r8', 'r9', 14, [80, 392]], ['r9', 'r10', 14, [-188, 392]], ['r10', 'r11', 14, [-420, 328]], ['r11', 'r12', 14, [-522, 70]], ['r12', 'r1', 14, [-506, -200]],
  ['s1', 's6', 11], ['s6', 's2', 11], ['s2', 's3', 11], ['s3', 's4', 11], ['s4', 's5', 11], ['s5', 's1', 11],
  // the lane past your garage
  ['s5', 's6', 9, [-258, -110], [-272, -127]],
  ['s3', 'g00', 11, [-160, -196]], ['s4', 'g01', 11, [-160, -50]], ['s2', 'r1', 11, [-390, -262]], ['s1', 'r12', 11, [-410, -80]],
  ['g00', 'r2', 14, [-138, -262], [-196, -318]], ['g10', 'r3', 14, [6, -268], [42, -326]], ['g30', 'r4', 14, [262, -262]],
  ['g31', 'd1', 14], ['d1', 'd2', 13, [388, -108]], ['d2', 'r5', 13], ['d1', 'r6', 13, [438, -8]],
  ['g32', 'a1', 14, [238, 142]], ['a1', 'r8', 13, [232, 288]], ['a1', 'a2', 13, [332, 174]], ['a2', 'r7', 13, [434, 200]], ['a2', 'r6', 13, [462, 118]],
  ['g12', 'r9', 12, [-8, 180], [34, 260], [-12, 330]], ['g02', 'h0', 12, [-178, 76]], ['h0', 'r11', 12, [-360, 92], [-428, 160]],
  ['h0', 'h1', 10, [-330, 96], [-374, 128]], ['h1', 'h2', 10, [-388, 228], [-362, 268]], ['h2', 'h3', 10, [-260, 300], [-208, 292]],
  ['h3', 'h4', 10, [-176, 214], [-210, 188]], ['h3', 'r9', 10, [-124, 302], [-92, 350]],
  // ---- Neon City ----
  ...[0, 1, 2, 3, 4].flatMap(j => [0, 1, 2, 3].map(i => [`n${i}${j}`, `n${i + 1}${j}`, 16])),
  ...[0, 1, 2, 3, 4].flatMap(i => [0, 1, 2, 3].map(j => [`n${i}${j}`, `n${i}${j + 1}`, 16])),
  ['q1', 'q2', 14, [980, -362]], ['q2', 'q3', 14, [1310, -362]], ['q3', 'q4', 14, [1512, -200]], ['q4', 'q5', 14, [1514, 190]],
  ['q5', 'q6', 14, [1310, 360]], ['q6', 'q7', 14, [980, 360]], ['q7', 'q1', 14, [804, 180], [806, -200]],
  ['n00', 'q1', 12], ['n20', 'q2', 12], ['n40', 'q3', 12], ['n42', 'q4', 14], ['n44', 'q5', 12], ['n24', 'q6', 12], ['n04', 'q7', 12],
  // ---- Sunset Beach ----
  ...[0, 1].flatMap(j => [0, 1, 2, 3].map(i => [`t${i}${j}`, `t${i + 1}${j}`, 12])),
  ...[0, 1, 2, 3, 4].map(i => [`t${i}0`, `t${i}1`, 12]),
  ['t00', 'o1', 12], ['o1', 'o2', 12, [-478, 810]], ['o2', 'o3', 12, [-380, 980]], ['o3', 'o4', 12, [-140, 1030]], ['o4', 'o5', 12, [140, 1030]],
  ['o5', 'o6', 12, [390, 930]], ['o6', 'o7', 12, [455, 770]], ['o7', 't40', 12], ['t21', 'o4', 12], ['t01', 'o3', 11, [-266, 900]], ['t41', 'o5', 11, [262, 900]],
  // ---- causeways between the three ----
  ['r6', 'n02', 15, [610, 42], [760, 6]], ['r5', 'n01', 14, [600, -196], [760, -150]],
  ['r9', 't20', 14, [-40, 500], [6, 610]], ['q7', 'o7', 13, [740, 440], [560, 650]],
];
/** Dirt tracks that cut corners. Ordinary drivers stay away from them. */
const TRACKS = [
  ['h4', 'r10', 6, [-282, 262], [-330, 330]], ['s2', 'r2', 6, [-300, -312], [-262, -362]], ['a1', 'r7', 6, [330, 236], [420, 244]],
  ['h0', 'r12', 6, [-340, 20], [-432, -40]], ['r4', 'd2', 6, [352, -300], [368, -240]], ['r11', 'r10', 6, [-448, 256], [-390, 344]],
  ['o1', 't01', 6, [-380, 808], [-300, 856]], ['o2', 'o4', 6, [-240, 940], [-110, 966]], ['t40', 'o6', 6, [330, 790]],
  ['q4', 'q6', 6, [1470, 150], [1330, 300]], ['t00', 'r9', 6, [-200, 640], [-110, 520], [-100, 430]],
];

/** Flat paved places: [name, x, z, width, depth, kind] */
export const PADS = [
  ['plaza', 180, -100, 92, 90, 'parking'], ['market', -60, 20, 90, 88, 'parking'], ['bank', 60, -66, 64, 32, 'forecourt'],
  ['jeweller', 180, 52, 64, 30, 'forecourt'], ['casino', -78, -346, 96, 54, 'forecourt'], ['beachlot', 150, -366, 96, 40, 'parking'],
  ['depot', 436, -112, 56, 74, 'yard'], ['harbour', 436, -208, 40, 60, 'yard'], ['hideout', -258, -150, 52, 46, 'forecourt'],
  ['gas1', -258, -300, 44, 34, 'gas'], ['gas2', 316, 108, 46, 36, 'gas'], ['gas3', -462, 118, 36, 30, 'gas'],
  ['airfield', 356, 262, 118, 46, 'runway'], ['summit', -262, 232, 44, 40, 'forecourt'],
  ['neonplaza', 1080, 60, 92, 90, 'parking'], ['club', 1200, -86, 60, 30, 'forecourt'], ['tech', 1320, 158, 60, 30, 'forecourt'],
  ['helipad', 960, 180, 70, 70, 'yard'], ['neongas', 848, -222, 40, 34, 'gas'], ['neonlot', 1320, -180, 90, 88, 'parking'],
  ['motel', -60, 766, 84, 56, 'forecourt'], ['sunlot', 180, 776, 84, 70, 'parking'], ['sungas', -330, 706, 40, 32, 'gas'], ['pier', 150, 1048, 50, 28, 'forecourt'],
];

export const HIDEOUT = { x: -258, z: -150 };
export const HEISTS = [
  { id: 'bank', de: 'Zentralbank', en: 'Central Bank', x: 60, z: -72, loot: 40000, seconds: 5 },
  { id: 'jeweller', de: 'Juwelier', en: 'Jeweller', x: 180, z: 50, loot: 22000, seconds: 4 },
  { id: 'casino', de: 'Casino', en: 'Casino', x: -78, z: -352, loot: 65000, seconds: 6 },
  { id: 'depot', de: 'Hafenlager', en: 'Harbour depot', x: 430, z: -112, loot: 30000, seconds: 5 },
  { id: 'summit', de: 'Villa am Berg', en: 'Hill villa', x: -262, z: 232, loot: 35000, seconds: 5 },
  { id: 'gas1', de: 'Tankstelle Süd', en: 'South gas station', x: -258, z: -300, loot: 6000, seconds: 3 },
  { id: 'gas2', de: 'Tankstelle West', en: 'West gas station', x: 316, z: 108, loot: 7000, seconds: 3 },
  { id: 'gas3', de: 'Tankstelle Ost', en: 'East gas station', x: -462, z: 118, loot: 5000, seconds: 3 },
  { id: 'club', de: 'Nachtclub Pulse', en: 'Pulse nightclub', x: 1200, z: -88, loot: 55000, seconds: 5 },
  { id: 'tech', de: 'Datentresor', en: 'Data vault', x: 1320, z: 156, loot: 90000, seconds: 7 },
  { id: 'neongas', de: 'Tankstelle Neon', en: 'Neon gas station', x: 848, z: -222, loot: 8000, seconds: 3 },
  { id: 'motel', de: 'Motel-Kasse', en: 'Motel safe', x: -60, z: 768, loot: 14000, seconds: 4 },
  { id: 'sungas', de: 'Tankstelle Sunset', en: 'Sunset gas station', x: -330, z: 706, loot: 6000, seconds: 3 },
];
/** Where passengers and parcels go. */
export const PLACES = [
  ['Zentralbank', 'Central Bank', 60, -40], ['Juwelier', 'Jeweller', 180, 80], ['Casino', 'Casino', -78, -388], ['Südstrand', 'South beach', 150, -366],
  ['Flugplatz', 'Airfield', 296, 262], ['Hafen', 'Harbour', 436, -208], ['Villa am Berg', 'Hill villa', -262, 232], ['Marktplatz', 'Market square', -60, 20],
  ['Wohnviertel', 'Suburbs', -312, -150], ['Neon-Platz', 'Neon plaza', 1080, 60], ['Nachtclub', 'Nightclub', 1200, -90], ['Datentresor', 'Data vault', 1320, 156],
  ['Helipad', 'Helipad', 960, 180], ['Neon Süd', 'Neon south', 1140, -358], ['Motel', 'Motel', -60, 768], ['Strandsteg', 'Beach pier', 150, 1042],
  ['Sunset-Parkplatz', 'Sunset car park', 180, 776], ['Dünen', 'Dunes', -430, 900],
].map(([de, en, x, z]) => ({ de, en, x, z }));
/** Wooden and steel kickers: [x, z, heading, width, length, height] */
export const RAMPS = [
  [360, 262, Math.PI / 2, 8, 12, 2.6], [436, 262, -Math.PI / 2, 8, 12, 2.2], [418, -165, Math.PI, 7, 10, 2.1],
  [-60, 12, 0, 6, 9, 1.7], [180, -128, 0, 6, 9, 1.9], [-262, 216, Math.PI, 7, 11, 2.2],
];

// ---------- terrain ----------
const boxes = COASTS.map(c => [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))]);
function insideness(x, z) {
  let best = -1e9;
  for (let i = 0; i < COASTS.length; i++) {
    // a coast far away cannot be the nearest one
    const [x0, z0, x1, z1] = boxes[i], away = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
    if (away > 0 && -away <= best) continue;
    best = Math.max(best, within(COASTS[i], x, z));
  }
  return best;
}
function within(coast, x, z) {
  let inside = false, near = 1e9;
  for (let i = 0, j = coast.length - 1; i < coast.length; j = i++) {
    const [ax, az] = coast[i], [bx, bz] = coast[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return inside ? near : -near;
}
function natural(x, z) {
  const d = insideness(x, z) + noise(x * 0.03, z * 0.03) * 7;
  let h = d < 0 ? Math.max(-9, d * 0.22) - 0.5 : -0.5 + smooth(0, 34, d) * 3.7;
  const land = smooth(10, 60, d);
  for (const [hx, hz, r, top] of HILLS) h += smooth(1, 0, Math.hypot(x - hx, z - hz) / r) * top * land;
  h += (noise(x * 0.018 + 7, z * 0.018) * 1.4 + noise(x * 0.06, z * 0.06) * 0.35) * smooth(40, 90, d);
  return h;
}

// ---------- roads ----------
function smoothLine(points) {
  let line = points;
  for (let round = 0; round < 3; round++) {
    if (line.length < 3) break;
    const next = [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      next.push([lerp(ax, bx, 0.25), lerp(az, bz, 0.25)], [lerp(ax, bx, 0.75), lerp(az, bz, 0.75)]);
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  // even steps of about five metres
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  const step = total / Math.max(1, Math.round(total / 5));
  const out = [line[0]];
  let walked = 0, next = step;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], length = Math.hypot(bx - ax, bz - az);
    for (; next <= walked + length && next < total - 0.5; next += step) out.push([lerp(ax, bx, (next - walked) / length), lerp(az, bz, (next - walked) / length)]);
    walked += length;
  }
  out.push(line[line.length - 1]);
  return out;
}

export const EDGES = [...ROADS.map(r => [r, false]), ...TRACKS.map(r => [r, true])].map(([[a, b, width, ...mids], dirt]) => {
  const from = N[a], to = N[b];
  const points = smoothLine([[from.x, from.z], ...mids, [to.x, to.z]]);
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const edge = { a: from, b: to, width, points, length, dirt, bridge: points.some(([x, z]) => insideness(x, z) < -6) };
  from.links.push({ to, edge, forward: true });
  to.links.push({ to: from, edge, forward: false });
  return edge;
});
export const NODES = Object.values(N);

// road height: the natural ground, smoothed along each street, meeting at the crossings
for (const node of NODES) node.y = Math.max(2.4, natural(node.x, node.z));
for (const edge of EDGES) {
  let heights = edge.points.map(([x, z]) => Math.max(2.4, natural(x, z)));
  for (let round = 0; round < 40; round++) {
    heights = heights.map((h, i) => i === 0 ? edge.a.y : i === heights.length - 1 ? edge.b.y : (heights[i - 1] + h + heights[i + 1]) / 3);
  }
  edge.heights = heights;
}

const bucket = (x, z) => `${Math.floor(x / 32)},${Math.floor(z / 32)}`;
const samples = new Map();
for (const edge of EDGES) edge.points.forEach(([x, z], i) => {
  const key = bucket(x, z);
  if (!samples.has(key)) samples.set(key, []);
  samples.get(key).push({ x, z, y: edge.heights[i], edge, i });
});

/** How far a point is from the street segment next to a sample, and the street height there. */
function project(x, z, edge, i) {
  let distance = 1e9, y = 0, px = 0, pz = 0;
  for (const j of [i - 1, i]) {
    if (j < 0 || j >= edge.points.length - 1) continue;
    const [ax, az] = edge.points[j], [bx, bz] = edge.points[j + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < distance) { distance = d; y = lerp(edge.heights[j], edge.heights[j + 1], t); px = ax + dx * t; pz = az + dz * t; }
  }
  return { distance, y, x: px, z: pz, edge, i };
}
function nearSamples(x, z, reach) {
  const best = new Map(), bx = Math.floor(x / 32), bz = Math.floor(z / 32);
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    for (const s of samples.get(`${bx + i},${bz + j}`) ?? []) {
      const d = Math.hypot(x - s.x, z - s.z), known = best.get(s.edge);
      if (!known || d < known.d) best.set(s.edge, { d, i: s.i });
    }
  }
  return [...best].map(([edge, { i }]) => project(x, z, edge, i));
}

/** The closest piece of street: { distance to its middle, y, x, z, edge, i } */
export function nearRoad(x, z, reach = 1) {
  let best = { distance: 1e9 };
  for (const s of nearSamples(x, z, reach)) if (s.distance < best.distance) best = s;
  return best;
}

export const inPad = (x, z, margin = 0) => PADS.find(([, px, pz, w, d]) => Math.abs(x - px) <= w / 2 + margin && Math.abs(z - pz) <= d / 2 + margin);
const padHeight = new Map(PADS.map(pad => {
  const [, x, z] = pad, road = nearRoad(x, z, 3);
  return [pad, road.distance < 90 ? road.y : Math.max(2.4, natural(x, z))];
}));

function shaped(x, z) {
  let h = natural(x, z);
  for (const pad of PADS) {
    const [, px, pz, w, d] = pad;
    const out = Math.hypot(Math.max(0, Math.abs(x - px) - w / 2), Math.max(0, Math.abs(z - pz) - d / 2));
    if (out < 16) h = lerp(padHeight.get(pad), h, smooth(1, 16, out));
  }
  const roads = nearSamples(x, z, 1);
  if (roads.length) {
    let total = 0, level = 0, near = 1e9, width = 0;
    for (const road of roads) {
      const weight = 1 / (road.distance * road.distance + 4) ** 2;
      total += weight; level += road.y * weight;
      if (road.distance < near) { near = road.distance; width = road.edge.width; }
    }
    if (near < 30) h = lerp(level / total, h, smooth(width / 2 + 4.5, width / 2 + 20, near));
  }
  return h;
}

export const COLS = (BOUNDS.x1 - BOUNDS.x0) / CELL + 1;
export const ROWS = (BOUNDS.z1 - BOUNDS.z0) / CELL + 1;
export const GRID = new Float32Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) GRID[r * COLS + c] = shaped(BOUNDS.x0 + c * CELL, BOUNDS.z0 + r * CELL);

/** Ground height, exactly on the triangles that are drawn and collided with. */
export function heightAt(x, z) {
  const fx = clamp((x - BOUNDS.x0) / CELL, 0, COLS - 1.001), fz = clamp((z - BOUNDS.z0) / CELL, 0, ROWS - 1.001);
  const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, v = fz - r, at = r * COLS + c;
  const a = GRID[at], b = GRID[at + 1], d = GRID[at + COLS], e = GRID[at + COLS + 1];
  return u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
}

// ---------- routes ----------
export function nearestNode(x, z) {
  let best = NODES[0], distance = 1e9;
  for (const n of NODES) { const d = Math.hypot(n.x - x, n.z - z); if (d < distance) { distance = d; best = n; } }
  return best;
}
/** Where on the street network is this point? Returns the edge and the index along it. */
export function onNetwork(x, z) {
  const road = nearRoad(x, z, 4);
  if (road.edge) return road;
  const n = nearestNode(x, z), link = n.links[0];
  return { edge: link.edge, i: link.forward ? 0 : link.edge.points.length - 1, distance: Math.hypot(n.x - x, n.z - z) };
}

function dijkstra(start, goalA, goalB) {
  const cost = new Map(start), back = new Map(), open = new Set(cost.keys());
  while (open.size) {
    let current = null;
    for (const n of open) if (!current || cost.get(n) < cost.get(current)) current = n;
    open.delete(current);
    if (current === goalA && (!goalB || back.has(goalB) || cost.has(goalB))) break;
    for (const { to, edge } of current.links) {
      const next = cost.get(current) + edge.length * (edge.dirt ? 1.35 : 1);
      if (next < (cost.get(to) ?? 1e12)) { cost.set(to, next); back.set(to, current); open.add(to); }
    }
  }
  return { cost, back };
}

/** Points to drive along from one place to another, over the streets. */
export function route(fromX, fromZ, toX, toZ) {
  const from = onNetwork(fromX, fromZ), to = onNetwork(toX, toZ);
  const slice = (edge, i, j) => i <= j ? edge.points.slice(i, j + 1) : edge.points.slice(j, i + 1).reverse();
  if (from.edge === to.edge) return [...slice(from.edge, from.i, to.i), [toX, toZ]];
  const start = [[from.edge.a, from.i * 5], [from.edge.b, (from.edge.points.length - 1 - from.i) * 5]];
  const { cost, back } = dijkstra(start, to.edge.a, to.edge.b);
  const viaA = (cost.get(to.edge.a) ?? 1e12) + to.i * 5, viaB = (cost.get(to.edge.b) ?? 1e12) + (to.edge.points.length - 1 - to.i) * 5;
  const nodes = [viaA <= viaB ? to.edge.a : to.edge.b];
  while (back.has(nodes[0])) nodes.unshift(back.get(nodes[0]));
  const out = slice(from.edge, from.i, nodes[0] === from.edge.a ? 0 : from.edge.points.length - 1);
  for (let k = 0; k < nodes.length - 1; k++) {
    const link = nodes[k].links.find(l => l.to === nodes[k + 1]);
    out.push(...slice(link.edge, link.forward ? 0 : link.edge.points.length - 1, link.forward ? link.edge.points.length - 1 : 0).slice(1));
  }
  const last = nodes[nodes.length - 1];
  out.push(...slice(to.edge, last === to.edge.a ? 0 : to.edge.points.length - 1, to.i).slice(1), [toX, toZ]);
  return out;
}

// ---------- what stands where ----------
export function layout() {
  const r = random(2026), buildings = [], trees = [], lamps = [], props = [], parked = [], rails = [], beach = [];
  const taken = [];
  const free = (x, z, w, d, margin = 2) => {
    if (inPad(x, z, Math.max(w, d) / 2 + 2)) return false;
    for (const [ox, oz] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, -d / 2], [0, d / 2], [-w / 2, 0], [w / 2, 0]]) {
      const road = nearRoad(x + ox, z + oz);
      if (road.distance < (road.edge?.width ?? 0) / 2 + 4.5) return false;
    }
    if (insideness(x, z) < Math.max(w, d) / 2 + 12) return false;
    return !taken.some(t => Math.abs(t[0] - x) < (t[2] + w) / 2 + margin && Math.abs(t[1] - z) < (t[3] + d) / 2 + margin);
  };
  const build = (kind, x, z, w, d, h, turn = 0, style = 0) => {
    const [ww, dd] = Math.abs(Math.sin(turn)) > 0.7 ? [d, w] : [w, d];
    if (!free(x, z, ww, dd)) return false;
    taken.push([x, z, ww, dd]);
    buildings.push({ kind, x, z, w: ww, d: dd, h, style, y: heightAt(x, z) });
    return true;
  };

  // landmark buildings behind their forecourts (placed by hand, so they skip the test)
  const mark = (kind, x, z, w, d, h) => { taken.push([x, z, w, d]); buildings.push({ kind, x, z, w, d, h, style: 0, y: heightAt(x, z) }); };
  mark('bank', 60, -98, 46, 24, 16); mark('jeweller', 180, 26, 36, 18, 9); mark('casino', -78, -308, 62, 16, 15);
  mark('depot', 478, -112, 22, 52, 9); mark('hideout', -258, -183, 30, 16, 6.5); mark('villa', -262, 262, 26, 14, 7);
  mark('shop', -258, -324, 22, 9, 4.5); mark('shop', 316, 134, 22, 9, 4.5); mark('shop', -462, 140, 20, 9, 4.5);
  mark('hangar', 356, 304, 40, 24, 11);
  mark('club', 1200, -58, 44, 20, 12); mark('tech', 1320, 186, 30, 24, 74); mark('shop', 848, -246, 22, 9, 4.5);
  mark('motel', -60, 804, 70, 12, 7); mark('shop', -330, 684, 20, 9, 4.5);

  // Neon City: sixteen blocks of towers, with an alley through the middle of each
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const cx = NX[i] + 60, cz = NZ[j] + 60, core = Math.abs(i - 1.5) < 1 && Math.abs(j - 1.5) < 1;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      if (!u && !v) continue;
      const w = 23 + r() * 8, d = 23 + r() * 8;
      build('neon', cx + u * 33, cz + v * 33, w, d, core ? 48 + r() * r() * 90 : 20 + r() * 34, 0, Math.floor(r() * 6));
    }
  }
  // Sunset Beach: low painted houses along the streets
  for (const edge of EDGES) {
    if (!/^[to]/.test(edge.a.name) || !/^[to]/.test(edge.b.name) || edge.dirt) continue;
    for (let i = 3; i < edge.points.length - 3; i += 4) {
      const [x, z] = edge.points[i], [nx, nz] = edge.points[i + 1], turn = Math.atan2(nx - x, nz - z);
      for (const side of [-1, 1]) {
        const off = edge.width / 2 + 12 + r() * 4;
        if (r() < 0.8) build('adobe', x + Math.cos(turn) * off * side, z - Math.sin(turn) * off * side, 9 + r() * 5, 8 + r() * 3, r() < 0.3 ? 7 : 4, turn, Math.floor(r() * 6));
      }
    }
  }

  // downtown: six blocks between the grid streets
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const cx = XS[i] + 60, cz = ZS[j] + 60, tall = i === 1 || (i === 0 && j === 0);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      if (!u && !v) continue;
      const w = 24 + r() * 8, d = 24 + r() * 8;
      build(tall ? 'tower' : 'block', cx + u * 33, cz + v * 33, w, d, tall ? 30 + r() * r() * 62 : 11 + r() * 13, 0, Math.floor(r() * 4));
    }
  }
  // houses along the quiet streets
  for (const edge of EDGES) {
    const quiet = [edge.a, edge.b].some(n => n.name.startsWith('s')) || ['g00', 'g01', 'g02'].includes(edge.a.name) && edge.b.name.startsWith('h');
    const ring = edge.a.name.startsWith('r') && edge.b.name.startsWith('r');
    if (!quiet && !ring) continue;
    for (let i = 3; i < edge.points.length - 3; i += quiet ? 4 : 11) {
      const [x, z] = edge.points[i], [nx, nz] = edge.points[i + 1];
      const turn = Math.atan2(nx - x, nz - z);
      for (const side of [-1, 1]) {
        if (ring && r() < 0.5) continue;
        const off = edge.width / 2 + 13 + r() * 3;
        const px = x + Math.cos(turn) * off * side, pz = z - Math.sin(turn) * off * side;
        if (ring && z < -300) build('hotel', px, pz, 18, 14, 12 + r() * 12, turn, Math.floor(r() * 4));
        else build('house', px, pz, 10 + r() * 3, 9 + r() * 2, 5 + r() * 2, turn, Math.floor(r() * 4));
      }
    }
  }
  // harbour: warehouses and stacks of containers
  for (let z = -250; z <= -40; z += 40) build('warehouse', 505, z, 26, 30, 8 + r() * 3);
  for (let x = 400; x <= 500; x += 9) for (let z = -290; z <= -40; z += 16) {
    if (r() > 0.34 || !free(x, z, 3, 13, 1)) continue;
    taken.push([x, z, 3, 13]);
    const stack = 1 + Math.floor(r() * 3);
    for (let k = 0; k < stack; k++) buildings.push({ kind: 'container', x, z, w: 2.9, d: 12, h: 2.8, style: Math.floor(r() * 6), y: heightAt(x, z) + k * 2.8 });
  }

  // trees: palms near the beach and in town, leaves and pines inland
  for (let i = 0; i < 26000 && trees.length < 1700; i++) {
    const x = lerp(-570, 1570, r()), z = lerp(-460, 1100, r());
    if (Math.abs(x - 60) < 190 && Math.abs(z + 40) < 125) continue;
    if (x > 870 && x < 1410 && z > -270 && z < 270) continue;
    if (!free(x, z, 3, 3, 1)) continue;
    const d = insideness(x, z), h = heightAt(x, z);
    if (z > 560 && x < 700 && r() < 0.55) continue;
    const kind = d < 65 || z < -340 || z > 560 ? 'palm' : h > 12 || noise(x * 0.012, z * 0.012) > 0.12 ? 'pine' : 'leaf';
    trees.push({ kind, x, z, y: h, size: 0.8 + r() * 0.6, turn: r() * 7 });
    taken.push([x, z, 1.2, 1.2]);
  }

  // street furniture along the town streets, lamps along all of them
  for (const edge of EDGES) {
    if (edge.dirt) continue;
    const town = /^[gsnt]/.test(edge.a.name) && /^[gsnt]/.test(edge.b.name);
    const hill = edge.a.name.startsWith('h') && edge.b.name !== 'r11';
    let side = 1;
    for (let i = 4; i < edge.points.length - 3; i += town ? 5 : 8) {
      const [x, z] = edge.points[i], [nx, nz] = edge.points[i + 1], turn = Math.atan2(nx - x, nz - z);
      side = -side;
      const at = (off, s = side) => [x + Math.cos(turn) * off * s, z - Math.sin(turn) * off * s];
      const [lx, lz] = at(edge.width / 2 + 1.5);
      if (!inPad(lx, lz) && nearRoad(lx, lz).distance > edge.width / 2) lamps.push({ x: lx, z: lz, y: heightAt(lx, lz), turn: turn + (side > 0 ? Math.PI : 0) });
      if (town && r() < 0.75) {
        const [px, pz] = at(edge.width / 2 + 2.4, -side);
        if (!inPad(px, pz) && nearRoad(px, pz).distance > edge.width / 2 + 1) props.push({ kind: ['hydrant', 'bin', 'bench', 'sign', 'bin'][Math.floor(r() * 5)], x: px, z: pz, y: heightAt(px, pz), turn });
      }
    }
    // guard rails on the mountain
    if (hill) for (let i = 1; i < edge.points.length - 2; i += 1) {
      const [x, z] = edge.points[i], [nx, nz] = edge.points[i + 1], turn = Math.atan2(nx - x, nz - z), length = Math.hypot(nx - x, nz - z);
      for (const s of [-1, 1]) {
        const off = edge.width / 2 + 1.1, px = (x + nx) / 2 + Math.cos(turn) * off * s, pz = (z + nz) / 2 - Math.sin(turn) * off * s;
        if (nearRoad(px, pz).distance > edge.width / 2 + 0.6 && !inPad(px, pz, 1) && heightAt(px, pz) > 6) rails.push({ x: px, z: pz, y: heightAt(px, pz), turn, length: length + 0.4 });
      }
    }
    // and along the causeways, over the water
    if (edge.bridge) for (let i = 0; i < edge.points.length - 1; i++) {
      const [x, z] = edge.points[i], [nx, nz] = edge.points[i + 1], turn = Math.atan2(nx - x, nz - z), length = Math.hypot(nx - x, nz - z);
      if (insideness((x + nx) / 2, (z + nz) / 2) > 4) continue;
      for (const s of [-1, 1]) {
        const off = edge.width / 2 + 1.4, px = (x + nx) / 2 + Math.cos(turn) * off * s, pz = (z + nz) / 2 - Math.sin(turn) * off * s;
        if (nearRoad(px, pz, 2).distance > edge.width / 2 + 0.6) rails.push({ x: px, z: pz, y: heightAt(px, pz), turn, length: length + 0.4 });
      }
    }
  }

  // parked cars in the lots, in rows with aisles to drive through
  for (const [name, x, z, w, d, kind] of PADS) {
    if (kind !== 'parking') continue;
    for (let row = -d / 2 + 6; row <= d / 2 - 6; row += 17) for (let k = -w / 2 + 4; k <= w / 2 - 4; k += 3.4) {
      if (r() > 0.55 || RAMPS.some(m => Math.hypot(m[0] - x - k, m[1] - z - row) < 12)) continue;
      parked.push({ x: x + k, z: z + row, y: heightAt(x + k, z + row), turn: (r() > 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.06, color: Math.floor(r() * 8), name });
    }
    for (const sx of [-w / 2 + 1, w / 2 - 1]) for (const sz of [-d / 2 + 1, d / 2 - 1]) lamps.push({ x: x + sx, z: z + sz, y: heightAt(x + sx, z + sz), turn: Math.atan2(sz, -sx) });
  }
  // cones and barrels around the yards and the runway
  for (let k = 0; k < 22; k++) props.push({ kind: 'cone', x: 300 + k * 5.2, z: 246 + (k % 2) * 1.5, y: heightAt(300 + k * 5.2, 246), turn: 0 });
  for (let k = 0; k < 14; k++) { const x = 424 + (k % 4) * 1.1, z = -86 + Math.floor(k / 4) * 1.1; props.push({ kind: 'barrel', x, z, y: heightAt(x, z), turn: 0 }); }

  // beach life: umbrellas, loungers and a couple of nets
  const sands = [[-260, 80, -448, -398], [-230, 300, 1046, 1088]];
  for (const [x0, x1, z0, z1] of sands) for (let i = 0; i < 700; i++) {
    const x = lerp(x0, x1, r()), z = lerp(z0, z1, r()), d = insideness(x, z);
    if (d < 6 || d > 34 || nearRoad(x, z).distance < 12 || inPad(x, z, 3) || beach.some(b => Math.hypot(b.x - x, b.z - z) < 7)) continue;
    beach.push({ x, z, y: heightAt(x, z), turn: r() * 7, color: Math.floor(r() * 5), kind: r() < 0.06 ? 'net' : 'umbrella' });
  }

  return { buildings, trees, lamps, props, parked, rails, beach };
}
export { insideness };
