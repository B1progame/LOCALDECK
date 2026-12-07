// The seven trails: where they run, how steep they are, what lies on them and how they look.
// Pure numbers and height functions, so that the riding physics can be tested without graphics.
import { clamp, smooth, fbm, noise } from '../shared/util.js';

/** Grip and rolling resistance of every kind of ground. */
export const SURFACES = {
  dirt: { grip: 0.88, roll: 0.022, dust: 0xb98d62 }, grass: { grip: 0.64, roll: 0.065, dust: 0x9fbf72 },
  snow: { grip: 0.52, roll: 0.042, dust: 0xffffff }, ice: { grip: 0.24, roll: 0.01, dust: 0xdff4ff },
  sand: { grip: 0.6, roll: 0.075, dust: 0xe8cc8e }, rock: { grip: 0.8, roll: 0.03, dust: 0xc2a58c },
  ash: { grip: 0.7, roll: 0.045, dust: 0x6a6468 }, cobble: { grip: 0.8, roll: 0.018, dust: 0xbdb6aa },
};

const FOREST = {
  snow: 0xe9f1ff, snowShade: 0xcbdcf6, grass: 0x6fae3f, grass2: 0x8cc24a, moss: 0x4f8a37, dry: 0xb7b14e,
  dirt: 0xb57a45, dirt2: 0x9d6436, rock: 0x8b8f99, rock2: 0x6f737f, cobble: 0xa9a39a,
};
const DAY = {
  top: 0x2f74d0, horizon: 0xbfdcf5, warm: 0xffe2b8, sunDir: [-0.5, 0.62, 0.6], sun: 0xffedcc, sunPower: 2.7,
  skyLight: 0xcfe6ff, groundLight: 0x64533a, ambient: 1.15, fog: [70, 330], exposure: 0.9, peaks: [0x536f95, 0x7f9cc4], peakSnow: 0.66, clouds: 0xffffff, cloudGlow: 0x6b7f9c,
};

export const TRACKS = [
  {
    id: 'summit', name: ['Gipfelweg', 'Summit Line'], text: ['Vom Schnee durch den Wald ins Dorf. Der Klassiker.', 'From the snow through the forest to the village. The classic.'],
    level: 1, length: 2300, slope: 0.2, waves: [[5, 0.013], [2.2, 0.037]], curves: [[30, 0.0105, 0], [15, 0.027, 1.3], [5, 0.061, 0.4]],
    gates: [400, 800, 1200, 1600, 2000], jumps: [150, 330, 520, 690, 910, 1090, 1310, 1500, 1730, 1890, 2110, 2200], logs: [1180, 1660], rollers: [[760, 5], [1950, 5]], drops: [[1420, 1.3]],
    medals: [150, 170, 200], ground: 'dirt', side: 'grass', snow: [210, 430], hills: 9, valley: 0.34, trees: [['snowPine', 1, 0, 380], ['pine', 0.72, 380, 9999], ['oak', 0.2, 900, 9999], ['birch', 0.08, 900, 9999]], density: 1,
    finish: 'village', weather: 'snow', colors: FOREST, sky: DAY,
  },
  {
    id: 'woods', name: ['Herbstwald', 'Amber Woods'], text: ['Enge Kurven, Wurzeln und umgestürzte Bäume. Spring drüber.', 'Tight turns, roots and fallen trees. Hop them.'],
    level: 2, length: 1700, slope: 0.15, waves: [[3, 0.019], [1.4, 0.051]], curves: [[18, 0.019, 0.5], [11, 0.043, 2.1], [4, 0.09, 1]],
    gates: [340, 680, 1020, 1360], jumps: [260, 610, 1120, 1530], logs: [150, 420, 505, 790, 905, 990, 1230, 1420], rollers: [[330, 6], [1290, 6]], drops: [[710, 1.2], [1180, 1.5]],
    medals: [133, 150, 175], ground: 'dirt', side: 'grass', hills: 6, valley: 0.28, trees: [['birch', 0.42, 0, 9999], ['maple', 0.36, 0, 9999], ['pine', 0.22, 0, 9999]], density: 1.5,
    finish: 'camp', weather: 'leaves',
    colors: { ...FOREST, grass: 0xa88a32, grass2: 0xc9a23c, moss: 0x7d7a30, dry: 0xc07a2c, dirt: 0x8a5a36, dirt2: 0x74482a },
    sky: { ...DAY, top: 0x5b86b8, horizon: 0xf2d9b4, warm: 0xffc57a, sunDir: [-0.65, 0.42, 0.5], sun: 0xffd29a, sunPower: 2.9, groundLight: 0x7a5526, fog: [45, 240], peaks: [0x7d6a78, 0xb29aa0] },
  },
  {
    id: 'canyon', name: ['Roter Canyon', 'Red Canyon'], text: ['Weite Sprünge und tiefe Stufen zwischen roten Felswänden.', 'Big jumps and deep steps between red walls.'],
    level: 3, length: 2100, slope: 0.21, waves: [[6, 0.011], [2, 0.031]], curves: [[34, 0.0088, 1], [12, 0.022, 0.2]],
    gates: [420, 840, 1260, 1680], jumps: [140, 300, 470, 640, 800, 980, 1150, 1330, 1520, 1700, 1860, 1990], logs: [], rollers: [[880, 6]], drops: [[400, 1.8], [1060, 2], [1430, 1.8], [1780, 2.2]],
    medals: [120, 135, 160], ground: 'dirt', side: 'sand', hills: 4, valley: 0.2, walls: 26, trees: [['cactus', 0.45, 0, 9999], ['bush', 0.55, 0, 9999]], density: 0.45,
    finish: 'camp', weather: 'dust',
    colors: { ...FOREST, grass: 0xd8955a, grass2: 0xe7ad6c, moss: 0xbf7442, dry: 0xeebd7e, dirt: 0x9c4a2c, dirt2: 0x84391f, rock: 0xc05a36, rock2: 0x9c4130, cobble: 0xc9956a },
    sky: { ...DAY, top: 0x3c6fb4, horizon: 0xf6c49a, warm: 0xff9c55, sunDir: [-0.72, 0.3, 0.55], sun: 0xffb673, sunPower: 3.1, skyLight: 0xffdcc0, groundLight: 0x8a4326, ambient: 1, fog: [80, 320], peaks: [0xa2523f, 0xc98468], peakSnow: 9, clouds: 0xffd9c4, cloudGlow: 0x8a5a60 },
  },
  {
    id: 'glacier', name: ['Gletscher', 'Glacier Run'], text: ['Sehr schnell. Auf Eis lenkst du fast gar nicht.', 'Very fast. On ice you can barely steer.'],
    level: 3, length: 2500, slope: 0.23, waves: [[6, 0.012], [2.5, 0.029]], curves: [[36, 0.0072, 0], [14, 0.019, 2]],
    gates: [500, 1000, 1500, 2000], jumps: [230, 540, 860, 1240, 1610, 1950, 2280], logs: [], rollers: [[1000, 6], [1760, 6]], drops: [[1380, 1.8]],
    medals: [132, 148, 175], ground: 'snow', side: 'snow', snow: [9000, 9900], ice: true, hills: 11, valley: 0.4, trees: [['snowPine', 1, 0, 9999]], density: 0.28,
    finish: 'camp', weather: 'snow',
    colors: { ...FOREST, dirt: 0xc8ddf6, dirt2: 0xb7d0f0, rock: 0x7b89a4, rock2: 0x5f6d8a },
    sky: { ...DAY, top: 0x1d5fc4, horizon: 0xd8ecff, warm: 0xfff2d8, sunDir: [-0.4, 0.7, 0.55], sunPower: 2.4, skyLight: 0xd8ecff, groundLight: 0x9ab0d0, exposure: 0.8, fog: [80, 330], peaks: [0x6482ae, 0x92aed4], peakSnow: 0.4 },
  },
  {
    id: 'coast', name: ['Steilküste', 'Sea Cliffs'], text: ['Am Abgrund entlang, das Meer tief unter dir.', 'Along the edge with the sea far below.'],
    level: 2, length: 2000, slope: 0.12, waves: [[4, 0.015], [1.8, 0.041]], curves: [[24, 0.0125, 2], [12, 0.031, 0.6], [4, 0.07, 0]],
    gates: [400, 800, 1200, 1600], jumps: [210, 460, 760, 1060, 1390, 1710], logs: [620, 1540], rollers: [[330, 5], [880, 7], [1220, 5]], drops: [[1000, 1.2]],
    medals: [138, 155, 182], ground: 'dirt', side: 'grass', sea: true, hills: 5, valley: 0.3, trees: [['palm', 0.3, 900, 9999], ['pine', 0.5, 0, 9999], ['bush', 0.4, 0, 9999]], density: 0.7,
    finish: 'village', weather: null,
    colors: { ...FOREST, grass: 0x7bb248, grass2: 0xa5c65a, dry: 0xd8c274, dirt: 0xd6a86a, dirt2: 0xc29255, rock: 0xcdbd9c, rock2: 0xa89678 },
    sky: { ...DAY, top: 0x1f7fd6, horizon: 0xc4ecf8, sunDir: [-0.55, 0.55, 0.45], sunPower: 2.8, groundLight: 0x8a7a52, fog: [90, 340], peaks: [0x5d86a8, 0x8db4d0], peakSnow: 9 },
  },
  {
    id: 'volcano', name: ['Aschehang', 'Ash Slope'], text: ['Schwarzer Vulkansand, Lavaspalten und Glut in der Luft.', 'Black volcanic sand, lava cracks and embers in the air.'],
    level: 4, length: 1900, slope: 0.24, waves: [[5, 0.014], [2.4, 0.043]], curves: [[26, 0.012, 3], [14, 0.029, 1], [6, 0.068, 2]],
    gates: [380, 760, 1140, 1520], jumps: [170, 390, 590, 820, 1040, 1270, 1490, 1730], logs: [300, 940, 1380], rollers: [[670, 5], [1560, 5]], drops: [[500, 1.6], [1160, 2], [1650, 1.6]],
    medals: [129, 145, 170], ground: 'ash', side: 'ash', lava: true, hills: 10, valley: 0.38, trees: [['dead', 1, 0, 9999]], density: 0.5,
    finish: 'camp', weather: 'embers',
    colors: { ...FOREST, grass: 0x3a3438, grass2: 0x4b4246, moss: 0x2a2528, dry: 0x5c3f36, dirt: 0x6b5a52, dirt2: 0x5a4a44, rock: 0x35303a, rock2: 0x241f28, cobble: 0x6a5f5a },
    sky: { ...DAY, top: 0x2a1c34, horizon: 0xc8643c, warm: 0xff8a3c, sunDir: [-0.6, 0.25, 0.65], sun: 0xff9a5c, sunPower: 2.4, skyLight: 0xd08a78, groundLight: 0x3a1c14, ambient: 1.1, fog: [55, 270], exposure: 0.95, peaks: [0x3a2030, 0x6a3438], peakSnow: 9, clouds: 0x6a4a52, cloudGlow: 0x4a1c18 },
  },
  {
    id: 'night', name: ['Nachtfahrt', 'Night Ridge'], text: ['Nur deine Lampe, Laternen und Glühwürmchen.', 'Just your lamp, a few lanterns and fireflies.'],
    level: 4, length: 1800, slope: 0.17, waves: [[4, 0.016], [2, 0.045]], curves: [[22, 0.014, 1.6], [13, 0.033, 0], [5, 0.075, 3]],
    gates: [360, 720, 1080, 1440], jumps: [200, 480, 750, 1020, 1330, 1600], logs: [340, 640, 1190, 1480], rollers: [[560, 5], [900, 5]], drops: [[1100, 1.4]],
    medals: [130, 146, 172], ground: 'dirt', side: 'grass', hills: 8, valley: 0.34, lanterns: true, trees: [['pine', 0.8, 0, 9999], ['oak', 0.2, 0, 9999]], density: 1.1,
    finish: 'village', weather: 'fireflies', night: true,
    colors: { ...FOREST, grass: 0x3f6a4a, grass2: 0x4d7c50, moss: 0x2c503a, dry: 0x55704a, dirt: 0x8a6c50, dirt2: 0x765a42 },
    sky: { ...DAY, top: 0x050a1e, horizon: 0x1c2c54, warm: 0x33406e, sunDir: [-0.45, 0.6, 0.65], sun: 0x9db8ff, sunPower: 1.15, skyLight: 0x5a72b0, groundLight: 0x182030, ambient: 0.85, fog: [30, 200], exposure: 1, peaks: [0x0e1834, 0x1c2a50], peakSnow: 0.7, clouds: 0x2a3860, cloudGlow: 0x0c1228 },
  },
  {
    id: 'devil', name: ['Teufelskante', 'Devil Drop'], text: ['Steil, riesige Stufen und Sprünge ohne Pause. Nur für Könner.', 'Steep, huge steps and one jump after another. Experts only.'],
    level: 5, length: 2400, slope: 0.29, waves: [[6, 0.012], [2.2, 0.033]], curves: [[30, 0.0098, 2], [13, 0.027, 0.7], [4, 0.066, 1]],
    gates: [480, 960, 1440, 1920], jumps: [130, 270, 420, 560, 720, 880, 1040, 1200, 1360, 1540, 1700, 1870, 2040, 2200], logs: [], rollers: [[630, 5], [1620, 5]], drops: [[350, 2.2], [800, 2.6], [1120, 2.4], [1450, 2.8], [1780, 2.4], [2120, 2.2]],
    medals: [120, 135, 160], ground: 'rock', side: 'sand', hills: 5, valley: 0.24, walls: 30, trees: [['cactus', 0.3, 0, 9999], ['dead', 0.3, 0, 9999], ['bush', 0.4, 0, 9999]], density: 0.5,
    finish: 'camp', weather: 'dust',
    colors: { ...FOREST, grass: 0x8a4a3a, grass2: 0xa55e48, moss: 0x6e3428, dry: 0xb87a58, dirt: 0x5e2c24, dirt2: 0x4a201c, rock: 0x7a342c, rock2: 0x5a2422, cobble: 0x96685a },
    sky: { ...DAY, top: 0x241a4a, horizon: 0xe8744a, warm: 0xff7a3c, sunDir: [-0.75, 0.2, 0.5], sun: 0xff8a4c, sunPower: 3, skyLight: 0xd89ab0, groundLight: 0x4a201c, ambient: 1.1, fog: [80, 330], peaks: [0x4a2248, 0x8a4660], peakSnow: 9, clouds: 0xff9a7a, cloudGlow: 0x5a2048 },
  },
  {
    id: 'serpent', name: ['Schlangengrat', 'Serpent Ridge'], text: ['Kurve an Kurve direkt am Abgrund. Bremse oder flieg.', 'Corner after corner at the edge. Brake or fly.'],
    level: 5, length: 2100, slope: 0.19, waves: [[3, 0.017], [1.5, 0.047]], curves: [[20, 0.021, 1], [12, 0.045, 0.3], [4, 0.092, 2]],
    gates: [420, 840, 1260, 1680], jumps: [240, 640, 1070, 1480, 1880], logs: [350, 760, 930, 1310, 1650], rollers: [[470, 6], [1160, 7], [1760, 5]], drops: [[560, 1.6], [1390, 1.8]],
    medals: [138, 155, 182], ground: 'dirt', side: 'grass', sea: true, hills: 8, valley: 0.34, trees: [['pine', 0.6, 0, 9999], ['bush', 0.4, 0, 9999]], density: 0.9,
    finish: 'village', weather: 'leaves',
    colors: { ...FOREST, grass: 0x4f7a56, grass2: 0x67905e, moss: 0x35604a, dry: 0x8a9a62, dirt: 0x8c6a4c, dirt2: 0x73543a, rock: 0x6c7482, rock2: 0x505867 },
    sky: { ...DAY, top: 0x39506e, horizon: 0xaebfcc, warm: 0xd8d2c4, sunDir: [-0.5, 0.45, 0.55], sun: 0xe4e8ee, sunPower: 1.9, skyLight: 0xc2d2e4, groundLight: 0x44503a, ambient: 1.25, fog: [45, 250], peaks: [0x46586e, 0x74889c], peakSnow: 0.7, clouds: 0xb8c4d2, cloudGlow: 0x56667a },
  },
  {
    id: 'blizzard', name: ['Eisnacht', 'Black Ice'], text: ['Nachts im Schneesturm, Eisplatten und Baumstämme. Das Schwerste hier.', 'A snowstorm at night, sheet ice and logs. The hardest of all.'],
    level: 5, length: 2200, slope: 0.22, waves: [[5, 0.013], [2.2, 0.035]], curves: [[28, 0.0115, 0.4], [13, 0.029, 1.8], [4, 0.07, 0]],
    gates: [440, 880, 1320, 1760], jumps: [220, 500, 800, 1130, 1450, 1760, 2030], logs: [360, 960, 1290, 1610, 1900], rollers: [[650, 5], [1010, 5]], drops: [[560, 1.5], [1560, 1.8]],
    medals: [135, 152, 180], ground: 'snow', side: 'snow', snow: [9000, 9900], ice: true, hills: 10, valley: 0.4, lanterns: true, trees: [['snowPine', 1, 0, 9999]], density: 0.6,
    finish: 'village', weather: 'snow', night: true,
    colors: { ...FOREST, dirt: 0x9fb6de, dirt2: 0x8ca4d0, rock: 0x4a5678, rock2: 0x353f5e },
    sky: { ...DAY, top: 0x04081a, horizon: 0x24345e, warm: 0x3c4c7e, sunDir: [-0.45, 0.6, 0.65], sun: 0xa8c0ff, sunPower: 1.3, skyLight: 0x6a82c0, groundLight: 0x2a3452, ambient: 1, fog: [25, 180], exposure: 1, peaks: [0x121c3a, 0x24325a], peakSnow: 0.4, clouds: 0x303e68, cloudGlow: 0x0c1228 },
  },
];

/** Height, surface and features of one track. */
export function makeTerrain(track) {
  const L = track.length;
  const trailX = z => {
    const calm = 1 - smooth(L - 90, L + 20, z);
    let x = 0;
    for (const [a, f, p] of track.curves) x += a * Math.sin(z * f + p);
    return x * calm * smooth(0, 60, z);
  };
  const slope = q => {
    let h = -q * track.slope;
    for (const [a, f] of track.waves) h -= a * Math.sin(q * f);
    for (const [at, depth] of track.drops) h -= depth * smooth(at, at + 1.1, q);
    return h;
  };
  const base = z => {
    if (z < L - 60) return slope(z);
    return slope(L - 60) - 12 * (1 - Math.exp(-(z - L + 60) / 55));
  };
  const village = (x, z) => smooth(L - 80, L + 10, z) * (1 - smooth(55, 95, Math.abs(x)));
  // the water runs down with the trail, so that it stays in sight all the way
  const seaAt = z => base(clamp(z, -60, L + 60)) - 15;

  function ground(x, z) {
    const center = trailX(z), off = x - center, d = Math.abs(off), flat = village(x, z);
    let h = base(z);
    h += smooth(3.5, 34, d) * (1 - flat) * (fbm(x * 0.021 + 3, z * 0.021) * track.hills + track.hills * 0.18);
    h += smooth(2.4, 9, d) * (1 - flat) * noise(x * 0.14, z * 0.14) * 0.45;
    h += noise(x * 0.5, z * 0.5) * 0.04 * (1 - flat);
    h += Math.max(0, d - 55) * track.valley * (1 - flat) * (0.7 + 0.5 * noise(x * 0.01, z * 0.006));
    if (track.walls) {
      const wall = smooth(10, 19, d + noise(z * 0.05, off > 0 ? 9 : 3) * 4) * (1 - flat);
      const tier = noise(x * 0.04, z * 0.025);
      h += wall * (track.walls * (0.65 + 0.5 * tier) + Math.floor(noise(x * 0.12, z * 0.12) * 3) * 1.7);
    }
    // banked turns: the outer edge of a tight curve is raised
    if (d < 5.5 && z > 20 && z < L - 80) {
      const bend = trailX(z + 7) - 2 * center + trailX(z - 7);
      const outer = off * -Math.sign(bend);
      if (outer > 0) h += smooth(0.6, 3.2, outer) * (1 - smooth(3.6, 5.5, outer)) * clamp((Math.abs(bend) - 0.35) * 0.55) * 0.9;
    }
    // rollers to pump through
    if (d < 4) for (const [from, count] of track.rollers) {
      const q = z - from;
      if (q > 0 && q < count * 7) h += (1 - Math.cos(q / 7 * Math.PI * 2)) * 0.17 * (1 - smooth(2.4, 4, d));
    }
    if (z < -6) h += Math.min(26, (-6 - z) * 0.5);
    if (track.sea && z > -30) {
      const fall = smooth(8.5, 19, -off + noise(z * 0.06, 2) * 4) * (1 - smooth(L - 120, L - 40, z) * (1 - smooth(60, 100, -off)));
      if (fall > 0) h += (Math.min(h, seaAt(z) - 4 + noise(x * 0.1, z * 0.1) * 2) - h) * fall;
    }
    return h;
  }
  /** Wooden kickers on the trail: extra height for riding, drawn as their own meshes. */
  function ramp(x, z) {
    for (const j of track.jumps) {
      const q = z - (j - 6);
      if (q < 0 || q > 6) continue;
      const side = Math.abs(x - trailX(z));
      if (side < 2.4) return Math.max(0, base(j - 6) - base(z) + Math.pow(q / 6, 1.7) * 1.35 + 0.02) * (1 - smooth(1.8, 2.4, side));
    }
    return 0;
  }
  const height = (x, z) => ground(x, z) + ramp(x, z);
  const snowAt = z => (track.snow ? 1 - smooth(track.snow[0], track.snow[1], z) : 0);

  function surface(x, z) {
    const d = Math.abs(x - trailX(z));
    if (ramp(x, z) > 0) return SURFACES.rock;
    if (village(x, z) > 0.5 && d < 11) return SURFACES.cobble;
    if (track.ice && noise(x * 0.16 + 7, z * 0.045) > 0.34 && z > 60 && z < L - 100) return SURFACES.ice;
    if (snowAt(z) > 0.5) return SURFACES.snow;
    return SURFACES[d < 2.5 ? track.ground : track.side];
  }
  const logs = track.logs.map(z => ({ z, x: trailX(z), top: ground(trailX(z), z) + 0.34, half: 2.3 }));

  return { track, length: L, trailX, base, ground, ramp, height, village, surface, snowAt, logs, seaAt };
}
