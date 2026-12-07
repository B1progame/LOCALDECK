// Time of day and weather: sky, light, fog, wet streets, rain and lightning.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { clamp, damp, random } from '../shared/util.js';

const TIMES = {
  day: { elevation: 38, azimuth: -58, sun: 0xfff1da, power: 3.1, sky: [2.6, 1.1, 0.002, 0.72], fog: 0xb4c6dc, density: 0.00042, ambient: [0xbcd6ff, 0x5a4a36, 0.85], exposure: 0.5, env: 0.9, lights: 0.15 },
  evening: { elevation: 9.5, azimuth: -72, sun: 0xffc58a, power: 2.5, sky: [3.2, 1.8, 0.0022, 0.72], fog: 0x97a6bd, density: 0.00062, ambient: [0xb4c8ff, 0x6a5444, 1.2], exposure: 0.66, env: 0.9, lights: 1 },
  night: { elevation: 46, azimuth: 35, sun: 0x9db8ff, power: 1.25, sky: null, fog: 0x1b2748, density: 0.0009, ambient: [0x6d86d8, 0x3a2c3c, 1.9], exposure: 1.12, env: 0.95, lights: 1.7 },
};
const WEATHER = {
  clear: { clouds: 0.18, grey: 0, density: 1, sun: 1, wet: 0, rain: 0 },
  cloudy: { clouds: 0.72, grey: 0.45, density: 1.6, sun: 0.55, wet: 0, rain: 0 },
  rain: { clouds: 0.95, grey: 0.75, density: 4.2, sun: 0.28, wet: 1, rain: 0.65 },
  storm: { clouds: 1, grey: 0.9, density: 5.5, sun: 0.15, wet: 1, rain: 1 },
  fog: { clouds: 0.6, grey: 0.7, density: 13, sun: 0.35, wet: 0.35, rain: 0 },
};
const AUTO = ['clear', 'clear', 'cloudy', 'rain', 'storm', 'cloudy', 'clear', 'fog'];

export function createWeather({ scene, renderer, world, phone, onThunder }) {
  const r = random(9);
  const generator = new THREE.PMREMGenerator(renderer);
  const uniforms = world.sky.material.uniforms;
  const room = new THREE.Scene(), copy = new Sky(), floor = new THREE.Mesh(new THREE.CircleGeometry(500, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x24241f }));
  copy.scale.setScalar(900); floor.position.y = -12;
  room.add(copy, floor);
  let environment = null;

  // stars for the night
  const starPositions = new Float32Array(1400 * 3);
  for (let i = 0; i < 1400; i++) {
    const a = r() * Math.PI * 2, e = Math.asin(0.06 + r() * 0.94);
    starPositions.set([Math.cos(a) * Math.cos(e) * 6000, Math.sin(e) * 6000, Math.sin(a) * Math.cos(e) * 6000], i * 3);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(starPositions, 3)), new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true }));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.6, 1.8), fog: false }));
  stars.visible = moon.visible = false;
  scene.add(stars, moon);

  // rain: streaks in a box that travels with the camera
  const DROPS = phone ? 900 : 2600;
  const rainPositions = new Float32Array(DROPS * 6), drops = Array.from({ length: DROPS }, () => ({ x: (r() - 0.5) * 44, y: r() * 24, z: (r() - 0.5) * 44, speed: 19 + r() * 8 }));
  const rainGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rain = new THREE.LineSegments(rainGeometry, new THREE.LineBasicMaterial({ color: 0xaec4de, transparent: true, opacity: 0.34, depthWrite: false }));
  rain.frustumCulled = false; rain.visible = false;
  scene.add(rain);

  const now = { time: 'evening', kind: 'clear', setting: 'auto', exposure: 0.58, rain: 0, wet: 0, flash: 0, next: 90, step: 0, bolt: 6 };
  const grey = new THREE.Color();

  function apply() {
    const t = TIMES[now.time], w = WEATHER[now.kind];
    const night = !t.sky;
    world.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - t.elevation), THREE.MathUtils.degToRad(t.azimuth));
    const overcast = w.grey;
    scene.fog.color.set(t.fog).lerp(grey.set(night ? 0x20283c : 0x8b919b), overcast);
    scene.fog.density = t.density * w.density;
    world.sun.color.set(t.sun).lerp(grey.set(0xc9d2e0), overcast);
    world.sun.intensity = t.power * w.sun;
    world.ambient.color.set(t.ambient[0]).lerp(grey.set(night ? 0x7a88ae : 0xc3ccd8), overcast);
    world.ambient.groundColor.set(t.ambient[1]);
    world.ambient.intensity = t.ambient[2] * (1 + overcast * 0.35);
    const flatSky = night || overcast > 0.6;
    world.sky.visible = !flatSky;
    scene.background = flatSky ? scene.fog.color.clone().multiplyScalar(night ? 0.8 : 1) : null;
    if (t.sky) {
      [uniforms.turbidity.value, uniforms.rayleigh.value, uniforms.mieCoefficient.value, uniforms.mieDirectionalG.value] = t.sky;
      uniforms.turbidity.value += overcast * 8;
      uniforms.sunPosition.value.copy(world.sunDir);
      if (uniforms.cloudCoverage) uniforms.cloudCoverage.value = w.clouds;
    }
    stars.visible = moon.visible = night && w.clouds < 0.7;
    moon.position.copy(world.sunDir).multiplyScalar(5500);
    for (const key of Object.keys(uniforms)) copy.material.uniforms[key].value = uniforms[key].value?.clone?.() ?? uniforms[key].value;
    if (copy.material.uniforms.showSunDisc) copy.material.uniforms.showSunDisc.value = 0;
    copy.visible = !flatSky;
    room.background = flatSky ? new THREE.Color(night ? 0x2a3866 : 0x9aa2ad) : null;
    environment?.dispose();
    environment = generator.fromScene(room, 0, 0.1, 2000);
    scene.environment = environment.texture;
    scene.environmentIntensity = t.env * (1 - overcast * 0.2);
    now.exposure = t.exposure * (1 + overcast * 0.08);
    now.rain = w.rain; now.wet = w.wet;
    rain.visible = w.rain > 0;
    rainGeometry.setDrawRange(0, Math.round(DROPS * w.rain) * 2);
    if (world.water.material.uniforms) {
      world.water.material.uniforms.sunDirection.value.copy(world.sunDir);
      world.water.material.uniforms.sunColor.value.set(night ? 0x39476a : 0x7a5a3c).multiplyScalar(w.sun);
    }
    // streets: dull when dry, mirror like when wet
    for (const material of world.streets) {
      material.roughness = w.wet ? material.userData.dry * (1 - w.wet * 0.72) : material.userData.dry;
      material.metalness = w.wet * 0.35;
      material.envMapIntensity = 1 + w.wet * 0.7;
    }
    for (const material of world.lit) material.emissiveIntensity = material.userData.glow * t.lights * (1 + overcast * 0.2);
    world.pools.material.opacity = clamp(0.42 * t.lights, 0.05, 0.8);
  }

  return {
    state: now,
    /** time: day | evening | night. weather: auto | clear | cloudy | rain | storm | fog */
    set(time, weather) {
      now.time = TIMES[time] ? time : 'evening';
      now.setting = weather;
      now.kind = weather === 'auto' ? AUTO[now.step % AUTO.length] : WEATHER[weather] ? weather : 'clear';
      apply();
    },
    /** How much the tyres still hold, 1 when dry. */
    get grip() { return 1 - now.wet * 0.14; },
    update(dt, camera) {
      if (now.setting === 'auto') {
        now.next -= dt;
        if (now.next <= 0) { now.next = 80 + r() * 70; now.step++; now.kind = AUTO[now.step % AUTO.length]; apply(); }
      }
      stars.position.copy(camera.position);
      if (rain.visible) {
        for (let i = 0; i < DROPS * now.rain; i++) {
          const d = drops[i];
          d.y -= d.speed * dt;
          if (d.y < 0) d.y += 24;
          const x = camera.position.x + d.x, y = camera.position.y - 8 + d.y, z = camera.position.z + d.z;
          rainPositions.set([x, y, z, x + 0.06, y + 0.7, z + 0.03], i * 6);
        }
        rainGeometry.attributes.position.needsUpdate = true;
      }
      // lightning
      now.flash = damp(now.flash, 0, 9, dt);
      if (now.kind === 'storm') {
        now.bolt -= dt;
        if (now.bolt <= 0) { now.bolt = 5 + r() * 12; now.flash = 1; onThunder?.(0.3 + r() * 1.8); }
      }
      const t = TIMES[now.time], w = WEATHER[now.kind];
      world.ambient.intensity = t.ambient[2] * (1 + w.grey * 0.35) + now.flash * 3.5;
    },
  };
}
