// Every surface of the island, painted on canvases. Each material gets colour, relief and shine where it matters.
import * as THREE from 'three';
import { random, noise, clamp } from '../shared/util.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function texture(c, { srgb = true, repeat = true, anisotropy = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}
/** A normal map from the brightness of a canvas: bright is high. */
export function normalFrom(source, strength = 2) {
  const { width: w, height: h } = source, data = source.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h), out = g.createImageData(w, h);
  const at = (x, y) => data[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, length = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    out.data[i] = (dx / length) * 127 + 128; out.data[i + 1] = (dy / length) * 127 + 128; out.data[i + 2] = (1 / length) * 127 + 128; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return texture(c, { srgb: false });
}
function speckle(g, w, h, count, colors, size, r) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    const s = size * (0.5 + r());
    g.fillRect(r() * w, r() * h, s, s);
  }
}
/** Soft cloudy patches that tile. */
function blotches(g, w, h, count, color, radius, r) {
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, s = radius * (0.4 + r());
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const gradient = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
      gradient.addColorStop(0, color); gradient.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = gradient; g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
    }
  }
}

function asphaltBase(w, h, r, tone = 62) {
  const [c, g] = canvas(w, h);
  g.fillStyle = `rgb(${tone},${tone + 1},${tone + 4})`; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 40, 'rgba(0,0,0,.16)', w * 0.12, r);
  blotches(g, w, h, 25, 'rgba(150,150,160,.07)', w * 0.1, r);
  speckle(g, w, h, w * h / 18, ['#2c2d31', '#5b5c62', '#76767b', '#38393e', '#8d8b86'], 1.4, r);
  return [c, g];
}
function relief(w, h, r, count, size) {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, count, ['#404040', '#c0c0c0', '#a0a0a0', '#606060'], size, r);
  return c;
}
function cracks(g, w, h, count, r) {
  g.strokeStyle = 'rgba(12,12,14,.55)';
  for (let i = 0; i < count; i++) {
    let x = r() * w, y = r() * h;
    g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 26; y += r() * 22; g.lineTo(x, y); }
    g.stroke();
  }
}

/** A street seen from above: across is u, along is v (16 metres per repeat). */
function street(lanes, r) {
  const [c, g] = asphaltBase(512, 512, r, 58);
  // darker tracks where the tyres run
  for (let lane = 0; lane < lanes; lane++) for (const side of [0.28, 0.72]) {
    const x = (lane + side) / lanes * 512;
    const gradient = g.createLinearGradient(x - 22, 0, x + 22, 0);
    gradient.addColorStop(0, 'rgba(10,10,12,0)'); gradient.addColorStop(0.5, 'rgba(10,10,12,.26)'); gradient.addColorStop(1, 'rgba(10,10,12,0)');
    g.fillStyle = gradient; g.fillRect(x - 22, 0, 44, 512);
  }
  cracks(g, 512, 512, 9, r);
  const line = (u, color, dashed, width = 7) => {
    g.fillStyle = color;
    if (dashed) for (let y = 0; y < 512; y += 256) g.fillRect(u * 512 - width / 2, y + 40, width, 130);
    else g.fillRect(u * 512 - width / 2, 0, width, 512);
  };
  line(0.035, '#d9d9d2'); line(0.965, '#d9d9d2');
  if (lanes === 4) { line(0.487, '#e5b53a', false, 5); line(0.513, '#e5b53a', false, 5); line(0.26, '#d9d9d2', true); line(0.74, '#d9d9d2', true); } else line(0.5, '#e5b53a', true, 8);
  // worn paint
  speckle(g, 512, 512, 2600, ['rgba(58,59,63,.7)'], 2, r);
  return texture(c);
}

function facade(style, r) {
  // one tile = 8 floors high and 8 windows wide
  const [c, g] = canvas(512, 512), [e, eg] = canvas(512, 512), [m, mg] = canvas(512, 512);
  const glass = style < 2;
  g.fillStyle = ['#43525f', '#2d3b45', '#b9b2a6', '#9c5f48'][style]; g.fillRect(0, 0, 512, 512);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 512);
  mg.fillStyle = glass ? '#8a8a8a' : '#e0e0e0'; mg.fillRect(0, 0, 512, 512);
  if (style === 3) { for (let y = 0; y < 512; y += 7) for (let x = (y / 7 % 2) * 9; x < 512; x += 18) { g.fillStyle = `rgb(${140 + r() * 40},${80 + r() * 25},${62 + r() * 18})`; g.fillRect(x, y, 16, 5); } } else if (!glass) speckle(g, 512, 512, 6000, ['#c6bfb2', '#a8a196', '#b3ac9f'], 2, r);
  for (let floor = 0; floor < 8; floor++) for (let k = 0; k < 8; k++) {
    const x = k * 64, y = floor * 64;
    const w = glass ? 60 : 34, h = glass ? 52 : 40, px = x + (64 - w) / 2, py = y + (glass ? 4 : 12);
    const sky = g.createLinearGradient(px, py, px + w, py + h);
    const base = glass ? [[92, 128, 158], [70, 110, 130]][style] : [58, 70, 84];
    const shade = 0.75 + r() * 0.45;
    sky.addColorStop(0, `rgb(${base.map(v => clamp(v * shade * 1.35, 0, 255) | 0)})`); sky.addColorStop(1, `rgb(${base.map(v => (v * shade * 0.65) | 0)})`);
    g.fillStyle = sky; g.fillRect(px, py, w, h);
    mg.fillStyle = '#3c3c3c'; mg.fillRect(px, py, w, h);
    if (r() < (glass ? 0.2 : 0.3)) {
      const warm = r() < 0.7;
      const light = eg.createLinearGradient(px, py, px, py + h);
      light.addColorStop(0, warm ? '#ffd9a0' : '#d7ebff'); light.addColorStop(1, warm ? '#a8662c' : '#6f8cb0');
      eg.fillStyle = light; eg.fillRect(px, py, w, h);
      eg.fillStyle = 'rgba(0,0,0,.55)'; eg.fillRect(px + w * r() * 0.6, py + h * 0.55, w * 0.3, h * 0.45);
      if (r() < 0.4) { eg.fillStyle = 'rgba(0,0,0,.6)'; eg.fillRect(px, py, w, h * r() * 0.6); }
    }
    g.strokeStyle = glass ? '#1c262e' : '#6b655c'; g.lineWidth = glass ? 2 : 3; g.strokeRect(px, py, w, h);
    g.beginPath(); g.moveTo(px + w / 2, py); g.lineTo(px + w / 2, py + h); g.stroke();
    if (!glass) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(px - 3, py + h, w + 6, 4); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(px - 3, py + h + 4, w + 6, 3); }
  }
  if (glass) { g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 56; y < 512; y += 64) g.fillRect(0, y, 512, 8); }
  const bumps = glass ? null : normalFrom(m, 1.4);
  return { map: texture(c), emissive: texture(e), roughness: texture(m, { srgb: false }), normal: bumps };
}

export function makeTextures() {
  const r = random(11);
  const asphalt = asphaltBase(512, 512, r)[0];
  const grain = relief(256, 256, r, 9000, 2);

  const [grass, gg] = canvas(512, 512);
  gg.fillStyle = '#9a9a9a'; gg.fillRect(0, 0, 512, 512);
  blotches(gg, 512, 512, 90, 'rgba(60,60,60,.28)', 70, r);
  blotches(gg, 512, 512, 90, 'rgba(255,255,255,.22)', 55, r);
  for (let i = 0; i < 9000; i++) {
    const x = r() * 512, y = r() * 512, v = 90 + r() * 140;
    gg.strokeStyle = `rgb(${v},${v},${v})`; gg.lineWidth = 1.2;
    gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x + (r() - 0.5) * 5, y - 3 - r() * 6); gg.stroke();
  }

  const [concrete, cg] = canvas(256, 256);
  cg.fillStyle = '#9b9893'; cg.fillRect(0, 0, 256, 256);
  blotches(cg, 256, 256, 30, 'rgba(60,55,50,.14)', 40, r);
  speckle(cg, 256, 256, 3500, ['#86837e', '#b0ada7', '#767470'], 1.5, r);
  cg.strokeStyle = 'rgba(55,52,48,.55)'; cg.lineWidth = 2;
  for (let k = 0; k <= 256; k += 128) { cg.beginPath(); cg.moveTo(k, 0); cg.lineTo(k, 256); cg.moveTo(0, k); cg.lineTo(256, k); cg.stroke(); }

  const [metal, mg] = canvas(256, 256);
  for (let x = 0; x < 256; x++) { const v = 190 + Math.sin(x / 256 * Math.PI * 2 * 16) * 55; mg.fillStyle = `rgb(${v},${v},${v})`; mg.fillRect(x, 0, 1, 256); }
  const metalNormal = normalFrom(metal, 5);
  speckle(mg, 256, 256, 700, ['rgba(90,55,35,.5)', 'rgba(60,60,60,.4)'], 3, r);

  const [wood, wg] = canvas(256, 256);
  for (let y = 0; y < 256; y += 32) { wg.fillStyle = `rgb(${125 + r() * 30},${90 + r() * 22},${55 + r() * 15})`; wg.fillRect(0, y, 256, 30); wg.fillStyle = '#3c2a1a'; wg.fillRect(0, y + 30, 256, 2); }
  for (let i = 0; i < 700; i++) { wg.fillStyle = 'rgba(50,30,15,.3)'; wg.fillRect(r() * 256, r() * 256, 8 + r() * 30, 1); }

  const [roof, rg] = canvas(256, 256);
  rg.fillStyle = '#7a3b2a'; rg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 20) for (let x = (y / 20 % 2) * 12 - 12; x < 256; x += 24) {
    const gradient = rg.createLinearGradient(x, y, x, y + 20);
    const v = 0.8 + r() * 0.35;
    gradient.addColorStop(0, `rgb(${90 * v},${42 * v},${30 * v})`); gradient.addColorStop(1, `rgb(${185 * v},${90 * v},${60 * v})`);
    rg.fillStyle = gradient; rg.beginPath(); rg.roundRect(x + 1, y, 22, 20, [0, 0, 11, 11]); rg.fill();
  }

  const [plaster, pg] = canvas(256, 256);
  pg.fillStyle = '#e8e4dc'; pg.fillRect(0, 0, 256, 256);
  speckle(pg, 256, 256, 4000, ['#d8d3ca', '#f2efe9', '#cfcabf'], 1.6, r);

  const [house, hg] = canvas(256, 256);   // one floor, two windows
  hg.drawImage(plaster, 0, 0);
  const [houseLight, hl] = canvas(256, 256);
  hl.fillStyle = '#000'; hl.fillRect(0, 0, 256, 256);
  for (const x of [30, 158]) {
    const lit = x > 100;
    hg.fillStyle = '#f4f1ea'; hg.fillRect(x - 7, 53, 82, 112);
    const glass = hg.createLinearGradient(x, 60, x + 68, 158); glass.addColorStop(0, '#8fa9bd'); glass.addColorStop(1, '#26323d');
    hg.fillStyle = glass; hg.fillRect(x, 60, 68, 98);
    hg.fillStyle = '#e9e5dd'; hg.fillRect(x + 31, 60, 6, 98); hg.fillRect(x, 104, 68, 5);
    hg.fillStyle = 'rgba(0,0,0,.25)'; hg.fillRect(x - 9, 166, 86, 7);
    if (lit) { hl.fillStyle = '#d9a05a'; hl.fillRect(x + 2, 62, 28, 40); hl.fillRect(x + 38, 111, 28, 45); }
  }

  const sign = (text, color, background, font = 'bold 150px Georgia, serif') => {
    const [c, g] = canvas(1024, 256);
    if (background) { g.fillStyle = background; g.fillRect(0, 0, 1024, 256); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 34; g.fillStyle = color;
    g.fillText(text, 512, 134, 960); g.shadowBlur = 0; g.fillText(text, 512, 134, 960);
    return texture(c, { repeat: false });
  };

  const [leaves, lg] = canvas(256, 256);
  for (let i = 0; i < 520; i++) {
    const a = r() * 7, d = Math.sqrt(r()) * 108, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, v = 0.55 + r() * 0.65;
    lg.fillStyle = `rgb(${62 * v},${(108 + r() * 30) * v},${40 * v})`;
    lg.save(); lg.translate(x, y); lg.rotate(r() * 7); lg.beginPath(); lg.ellipse(0, 0, 13, 6, 0, 0, 7); lg.fill(); lg.restore();
  }
  const [needles, ng] = canvas(256, 256);
  for (let i = 0; i < 260; i++) {
    const y = 20 + r() * 220, spread = (y / 240) * 118, x = 128 + (r() - 0.5) * spread * 2, v = 0.5 + r() * 0.7;
    ng.strokeStyle = `rgb(${38 * v},${82 * v},${48 * v})`; ng.lineWidth = 2;
    for (let k = -3; k <= 3; k++) { ng.beginPath(); ng.moveTo(x, y); ng.lineTo(x + k * 6, y + 12 + r() * 6); ng.stroke(); }
  }
  const [blades, bl] = canvas(128, 128);
  for (let i = 0; i < 70; i++) {
    const x = 20 + r() * 88, lean = (r() - 0.5) * 50, v = 0.75 + r() * 0.5;
    bl.strokeStyle = `rgb(${118 * v},${142 * v},${62 * v})`; bl.lineWidth = 2 + r() * 2;
    bl.beginPath(); bl.moveTo(x, 128); bl.quadraticCurveTo(x + lean * 0.3, 70, x + lean, 10 + r() * 70); bl.stroke();
  }
  const [frond, fg] = canvas(128, 512);
  fg.strokeStyle = '#6f7d34'; fg.lineWidth = 7; fg.beginPath(); fg.moveTo(64, 512); fg.lineTo(64, 20); fg.stroke();
  for (let y = 490; y > 16; y -= 11) {
    const t = 1 - y / 512, reach = 62 * Math.sin(Math.PI * clamp(t * 0.88 + 0.1)), v = 0.75 + r() * 0.45;
    fg.strokeStyle = `rgb(${72 * v},${120 * v},${44 * v})`; fg.lineWidth = 8;
    for (const side of [-1, 1]) { fg.beginPath(); fg.moveTo(64, y); fg.quadraticCurveTo(64 + side * reach * 0.6, y - 12, 64 + side * reach, y - 38); fg.stroke(); }
  }
  const [bark, bg] = canvas(128, 256);
  bg.fillStyle = '#6b5843'; bg.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 700; i++) { bg.fillStyle = r() > 0.5 ? 'rgba(30,22,14,.4)' : 'rgba(170,150,120,.28)'; bg.fillRect(r() * 128, r() * 256, 2 + r() * 3, 6 + r() * 26); }

  const [water, wag] = canvas(256, 256);
  const img = wag.createImageData(256, 256);
  const wave = (x, y) => { const a = x / 256 * Math.PI * 2, b = y / 256 * Math.PI * 2; return Math.sin(a * 3 + b * 2) * 0.35 + Math.sin(a * 7 - b * 5 + 2) * 0.2 + Math.sin(a * 2 - b * 9 + 4) * 0.15 + Math.sin(a * 17 + b * 13) * 0.07 + noise(x / 9, y / 9) * 0.12; };
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const v = clamp(wave(x, y) * 0.55 + 0.5) * 255, i = (y * 256 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  wag.putImageData(img, 0, 0);

  const [pool, plg] = canvas(128, 128);
  const glow = plg.createRadialGradient(64, 64, 4, 64, 64, 62);
  glow.addColorStop(0, 'rgba(255,214,150,.85)'); glow.addColorStop(0.45, 'rgba(255,190,110,.3)'); glow.addColorStop(1, 'rgba(255,170,80,0)');
  plg.fillStyle = glow; plg.fillRect(0, 0, 128, 128);

  return {
    street2: street(2, random(5)), street4: street(4, random(6)),
    asphalt: texture(asphalt), grain: normalFrom(grain, 1.6),
    grass: texture(grass), grassNormal: normalFrom(grass, 2.4),
    concrete: texture(concrete), concreteNormal: normalFrom(concrete, 1),
    metal: texture(metal), metalNormal,
    wood: texture(wood), roof: texture(roof), roofNormal: normalFrom(roof, 3), plaster: texture(plaster),
    house: texture(house), houseLight: texture(houseLight),
    facades: [0, 1, 2, 3].map(i => facade(i, random(40 + i))),
    leaves: texture(leaves, { repeat: false }), needles: texture(needles, { repeat: false }), frond: texture(frond, { repeat: false }), blades: texture(blades, { repeat: false }), bark: texture(bark),
    water: normalFrom(water, 3.5),
    pool: texture(pool, { repeat: false }),
    sign,
  };
}
